/**
 * Stock routes (Holo upgrade S6a, B4.6).
 *
 *   POST /api/meals/:id/inventory-preview     Premium   → { items: PreviewRow[] }
 *   POST /api/meals/:id/inventory-apply       Premium, Idempotency-Key
 *        body { apply: [{ inventory_item_id, version, decrement }] }
 *        200 { events, items } · 409 VERSION_CONFLICT { items } · 422 NEGATIVE_STOCK
 *        403 FAMILY_PERMISSION_DENIED · 503 STOCK_RPC_UNAVAILABLE
 *   GET  /api/meals/:id/stock-events                    → { events: [{ ...event, reversed }] }
 *   POST /api/stock-events/:id/reverse        household member, Idempotency-Key
 *        200 { event, item } · 409 ALREADY_REVERSED · 422 INCONSISTENT_STOCK
 *   POST /api/stock/consume                   Idempotency-Key (Update inventory)
 *        body { mode: keep|remove, meal_id?, items: [{ inventory_item_id, version, used,
 *               unit_size?, micro_use?, just_used?: { inventory_item_id, version } }] }
 *        200 { events, items, created, deleted, shelf_moved } · 409 · 422 · 403 · 503
 *
 * Nothing here changes the fridge without the user's tap on Save / Undo: the
 * preview is read-only and the apply body is exactly the rows the user kept.
 * The family rule (R-answers): consuming another member's item needs the same
 * permission as deleting it — group owner, or members_can_delete_products.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { resolveHouseholdId } from '../household/resolve.js';
import { canModifyOthersProduct as defaultCanModify } from '../services/familyInventoryService.js';
import { applyStockEvents, reverseStockEvent, type ApplyItem, type ApplyOutcome, type StockEventRow, type StockItemState } from '../stock/events.js';
import { buildPreview } from '../stock/preview.js';
import { planConsume, type ConsumeStep } from '../stock/consume.js';
import { JUST_USED_EPSILON } from '../utils/justUsedFormula.js';

export interface StockRouteDeps {
  supabase?: any;
  canModifyOthersProduct?: (actorId: string, ownerId: string) => Promise<boolean>;
}

const ITEM_SELECT = 'id, user_id, name, quantity, unit, version';
const MEAL_ITEM_SELECT = 'inventory_item_id, name, grams, input_amount, input_unit';

const applySchema = z.object({
  apply: z
    .array(
      z.object({
        inventory_item_id: z.string().uuid(),
        version: z.number().int().min(0),
        decrement: z.number().positive().max(100000),
      }),
    )
    .min(1)
    .max(50),
});

const CONSUME_ITEM_SELECT =
  'id, user_id, name, quantity, unit, version, category, location, unit_size, expiration_date, price_per_unit, emoji, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, nutrition_source';

// version is what the user's screen showed; without it the row's current
// version is used, and the amounts are still capped at what is there.
const rowRef = z.object({ inventory_item_id: z.string().uuid(), version: z.number().int().min(0).optional() });

const consumeSchema = z.object({
  mode: z.enum(['keep', 'remove']),
  meal_id: z.string().uuid().optional(),
  items: z
    .array(
      rowRef.extend({
        used: z.number().positive().max(100000),
        unit_size: z.number().positive().max(100000).nullable().optional(),
        micro_use: z.boolean().optional(),
        just_used: rowRef.nullable().optional(),
      }),
    )
    .min(1)
    .max(50),
});

const sameUnit = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

function uuidOk(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export function createStockRouters(deps: StockRouteDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const canModify = deps.canModifyOthersProduct ?? defaultCanModify;
  const idem = { supabase: deps.supabase };

  const mealStockRoutes = Router();
  const stockEventRoutes = Router();
  const stockConsumeRoutes = Router();

  async function loadOwnMeal(mealId: string, userId: string) {
    if (!uuidOk(mealId)) return null;
    const { data } = await db().from('meals').select('id, user_id, household_id, inventory_updated').eq('id', mealId).eq('user_id', userId).maybeSingle();
    return data ?? null;
  }

  // ---- preview ------------------------------------------------------------
  mealStockRoutes.post('/:id/inventory-preview', requireTier('photo_meal'), async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const meal = await loadOwnMeal(req.params.id, userId);
    if (!meal) return res.status(404).json({ success: false, code: 'MEAL_NOT_FOUND', message: 'Meal not found' });

    const { data: mealItems, error } = await db().from('meal_items').select(MEAL_ITEM_SELECT).eq('meal_id', meal.id);
    if (error) return res.status(500).json({ success: false, code: 'DB_ERROR', message: 'Could not read meal items' });

    const ids = [...new Set((mealItems ?? []).map((m: any) => m.inventory_item_id).filter(Boolean))];
    if (ids.length === 0) return res.json({ success: true, data: { items: [] } });

    const { data: rows, error: rowsErr } = await db().from('inventory_items').select(ITEM_SELECT).in('id', ids);
    if (rowsErr) return res.status(500).json({ success: false, code: 'DB_ERROR', message: 'Could not read inventory' });

    return res.json({ success: true, data: { items: buildPreview(mealItems ?? [], rows ?? []) } });
  });

  // ---- apply --------------------------------------------------------------
  mealStockRoutes.post('/:id/inventory-apply', requireTier('photo_meal'), idempotent('inventory_apply', idem), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const meal = await loadOwnMeal(req.params.id, userId);
    if (!meal) return res.status(404).json({ success: false, code: 'MEAL_NOT_FOUND', message: 'Meal not found' });

    const parsed = applySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_APPLY', message: 'apply must list inventory_item_id, version and a positive decrement' });

    const ids = parsed.data.apply.map((a) => a.inventory_item_id);
    if (new Set(ids).size !== ids.length) return res.status(400).json({ success: false, code: 'INVALID_APPLY', message: 'Each inventory item may appear once' });

    const { data: rows, error: rowsErr } = await db().from('inventory_items').select(ITEM_SELECT).in('id', ids);
    if (rowsErr) return res.status(500).json({ success: false, code: 'DB_ERROR', message: 'Could not read inventory' });
    const byId = new Map<string, any>((rows ?? []).map((r: any) => [r.id, r]));
    const missing = ids.find((id) => !byId.has(id));
    if (missing) return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'An item is no longer in the fridge', inventory_item_id: missing });

    for (const row of byId.values()) {
      if (row.user_id !== userId && !(await canModify(userId, row.user_id))) {
        return res.status(403).json({ success: false, code: 'FAMILY_PERMISSION_DENIED', message: 'You cannot change this family member’s item', inventory_item_id: row.id });
      }
    }

    const outcome = await applyStockEvents(
      {
        actorId: userId,
        householdId: meal.household_id ?? (await resolveHouseholdId(userId, db())),
        items: parsed.data.apply.map((a) => ({ inventory_item_id: a.inventory_item_id, version: a.version, delta: -a.decrement })),
        kind: 'consume',
        sourceKind: 'meal',
        sourceId: meal.id,
        actionId: null,
      },
      db(),
    );

    switch (outcome.status) {
      case 'applied': {
        const { error: upErr } = await db().from('meals').update({ inventory_updated: true }).eq('id', meal.id);
        if (upErr) logger.warn({ code: upErr.code }, 'meals.inventory_updated not set');
        return commitIdempotent(req, res, 200, { success: true, data: { events: outcome.events, items: outcome.items } }, idem);
      }
      case 'conflict':
        return res.status(409).json({ success: false, code: 'VERSION_CONFLICT', message: 'The fridge changed, here are the current numbers', items: outcome.items });
      case 'negative_stock':
        return res.status(422).json({ success: false, code: 'NEGATIVE_STOCK', message: 'The fridge has less than that', item: outcome.item });
      case 'not_found':
        return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'An item is no longer in the fridge', inventory_item_id: outcome.inventory_item_id });
      case 'invalid':
        return res.status(400).json({ success: false, code: outcome.code, message: 'Invalid stock change' });
      case 'unavailable':
        return res.status(503).json({ success: false, code: 'STOCK_RPC_UNAVAILABLE', message: 'Fridge updates are not available right now' });
      default:
        return res.status(500).json({ success: false, code: 'STOCK_APPLY_FAILED', message: 'Could not update the fridge' });
    }
  });

  // ---- events of a meal (for Undo) -----------------------------------------
  mealStockRoutes.get('/:id/stock-events', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const meal = await loadOwnMeal(req.params.id, userId);
    if (!meal) return res.status(404).json({ success: false, code: 'MEAL_NOT_FOUND', message: 'Meal not found' });
    const { data: events, error } = await db().from('stock_events').select('*').eq('source_id', meal.id).order('created_at');
    if (error) return res.status(500).json({ success: false, code: 'DB_ERROR', message: 'Could not read stock events' });
    const reversed = new Set((events ?? []).filter((e: any) => e.reverses_event_id).map((e: any) => e.reverses_event_id));
    const list = (events ?? []).filter((e: any) => e.kind !== 'reversal').map((e: any) => ({ ...e, reversed: reversed.has(e.id) }));
    return res.json({ success: true, data: { events: list } });
  });

  // ---- reverse ------------------------------------------------------------
  stockEventRoutes.post('/:id/reverse', idempotent('stock_reverse', idem), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const eventId = req.params.id;
    if (!uuidOk(eventId)) return res.status(404).json({ success: false, code: 'EVENT_NOT_FOUND', message: 'Event not found' });

    const { data: event } = await db().from('stock_events').select('id, household_id, actor_id, inventory_item_id, kind, source_kind, source_id').eq('id', eventId).maybeSingle();
    if (!event) return res.status(404).json({ success: false, code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    if (event.kind === 'reversal') return res.status(400).json({ success: false, code: 'NOT_REVERSIBLE', message: 'A reversal cannot be reversed' });

    const household = await resolveHouseholdId(userId, db());
    if (event.actor_id !== userId && event.household_id !== household) {
      return res.status(403).json({ success: false, code: 'NOT_HOUSEHOLD_MEMBER', message: 'This fridge is not yours' });
    }

    const outcome = await reverseStockEvent({ eventId, actorId: userId, actionId: null }, db());
    switch (outcome.status) {
      case 'reversed': {
        if (event.source_kind === 'meal' && event.source_id) {
          const { data: remaining } = await db().from('stock_events').select('id, kind, reverses_event_id').eq('source_id', event.source_id);
          const reversedIds = new Set((remaining ?? []).filter((e: any) => e.reverses_event_id).map((e: any) => e.reverses_event_id));
          const live = (remaining ?? []).some((e: any) => e.kind !== 'reversal' && !reversedIds.has(e.id));
          if (!live) {
            const { error: upErr } = await db().from('meals').update({ inventory_updated: false }).eq('id', event.source_id);
            if (upErr) logger.warn({ code: upErr.code }, 'meals.inventory_updated not cleared');
          }
        }
        return commitIdempotent(req, res, 200, { success: true, data: { event: outcome.event, item: outcome.item } }, idem);
      }
      case 'already_reversed':
        return res.status(409).json({ success: false, code: 'ALREADY_REVERSED', message: 'This change was already undone' });
      case 'inconsistent':
        return res.status(422).json({ success: false, code: 'INCONSISTENT_STOCK', message: 'The fridge moved on, this change cannot be undone', detail: outcome.detail });
      case 'not_found':
        return res.status(404).json({ success: false, code: 'EVENT_NOT_FOUND', message: 'Event not found' });
      case 'invalid':
        return res.status(400).json({ success: false, code: outcome.code, message: 'Invalid reversal' });
      case 'unavailable':
        return res.status(503).json({ success: false, code: 'STOCK_RPC_UNAVAILABLE', message: 'Fridge updates are not available right now' });
      default:
        return res.status(500).json({ success: false, code: 'STOCK_REVERSE_FAILED', message: 'Could not undo the change' });
    }
  });

  // ---- consume (Update inventory / Used Ingredients) ------------------------
  stockConsumeRoutes.post('/consume', idempotent('stock_consume', idem), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = consumeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_CONSUME', message: 'items must list inventory_item_id, version and a positive used amount' });
    const body = parsed.data;

    const meal = body.meal_id ? await loadOwnMeal(body.meal_id, userId) : null;
    if (body.meal_id && !meal) return res.status(404).json({ success: false, code: 'MEAL_NOT_FOUND', message: 'Meal not found' });

    const clientVersion = new Map<string, number>();
    for (const it of body.items) {
      if (it.version != null) clientVersion.set(it.inventory_item_id, it.version);
      if (it.just_used?.version != null) clientVersion.set(it.just_used.inventory_item_id, it.just_used.version);
    }
    const ids = body.items.flatMap((it) => [it.inventory_item_id, ...(it.just_used ? [it.just_used.inventory_item_id] : [])]);
    if (new Set(ids).size !== ids.length) return res.status(400).json({ success: false, code: 'INVALID_CONSUME', message: 'Each inventory item may appear once' });

    const { data: rows, error: rowsErr } = await db().from('inventory_items').select(CONSUME_ITEM_SELECT).in('id', ids);
    if (rowsErr) return res.status(500).json({ success: false, code: 'DB_ERROR', message: 'Could not read inventory' });
    const byId = new Map<string, any>((rows ?? []).map((r: any) => [r.id, r]));
    const missing = ids.find((id) => !byId.has(id));
    if (missing) return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'An item is no longer in the fridge', inventory_item_id: missing });

    const allowed = new Map<string, boolean>();
    for (const row of byId.values()) {
      if (row.user_id === userId) continue;
      if (!allowed.has(row.user_id)) allowed.set(row.user_id, await canModify(userId, row.user_id));
      if (!allowed.get(row.user_id)) {
        return res.status(403).json({ success: false, code: 'FAMILY_PERMISSION_DENIED', message: 'You cannot change this family member’s item', inventory_item_id: row.id });
      }
    }

    for (const it of body.items) {
      if (!it.just_used) continue;
      const item = byId.get(it.inventory_item_id);
      const open = byId.get(it.just_used.inventory_item_id);
      if (open.category !== 'just_used' || open.user_id !== item.user_id || !sameUnit(open.unit, item.unit)) {
        return res.status(400).json({ success: false, code: 'INVALID_CONSUME', message: 'just_used must be the same product on the Just Used shelf', inventory_item_id: open.id });
      }
    }

    const steps: ConsumeStep[] = body.items.map((it) =>
      planConsume(
        {
          item: byId.get(it.inventory_item_id),
          justUsed: it.just_used ? byId.get(it.just_used.inventory_item_id) : null,
          used: it.used,
          unitSize: it.unit_size ?? (Number(byId.get(it.inventory_item_id).unit_size) || null),
          microUse: it.micro_use === true,
        },
        body.mode,
      ),
    );

    const householdId = meal?.household_id ?? (await resolveHouseholdId(userId, db()));
    const events: StockEventRow[] = [];
    const state = new Map<string, StockItemState>();
    const versionOf = (id: string) => state.get(id)?.version ?? clientVersion.get(id) ?? Number(byId.get(id)?.version ?? 0);
    const run = async (items: ApplyItem[], kind: 'consume' | 'correct' | 'discard'): Promise<ApplyOutcome> => {
      const out = await applyStockEvents(
        { actorId: userId, householdId, items, kind, sourceKind: meal ? 'meal' : 'manual', sourceId: meal?.id ?? null, actionId: null },
        db(),
      );
      if (out.status === 'applied') {
        events.push(...out.events);
        for (const s of out.items) state.set(s.inventory_item_id, s);
      }
      return out;
    };

    // 1) The used amount leaves the fridge. Everything after this is the shelf
    // move, best effort: if it fails the totals are still right.
    const consumeItems: ApplyItem[] = [];
    for (const s of steps) {
      if (s.consumeItem > 0) consumeItems.push({ inventory_item_id: s.itemId, version: versionOf(s.itemId), delta: -s.consumeItem });
      if (s.consumeOpen > 0 && s.justUsedId) consumeItems.push({ inventory_item_id: s.justUsedId, version: versionOf(s.justUsedId), delta: -s.consumeOpen });
    }
    if (consumeItems.length > 0) {
      const out = await run(consumeItems, 'consume');
      if (out.status !== 'applied') return stockFailure(res, out);
    }

    let shelfMoved = true;
    const created: string[] = [];

    // 2) Keep: the rest of the opened units moves onto Just Used.
    const moveItems: ApplyItem[] = [];
    for (const s of steps.filter((x) => x.moveToOpen > 0)) {
      let openId = s.justUsedId;
      let openVersion = openId ? versionOf(openId) : 0;
      if (!openId) {
        const src = byId.get(s.itemId);
        const { data: inserted, error: insErr } = await db()
          .from('inventory_items')
          .insert({
            user_id: src.user_id,
            name: src.name,
            category: 'just_used',
            location: 'fridge',
            quantity: 0,
            unit: src.unit,
            unit_size: src.unit_size ?? null,
            is_open: true,
            expiration_date: src.expiration_date ?? null,
            price_per_unit: src.price_per_unit ?? null,
            emoji: src.emoji ?? null,
            calories_per_100g: src.calories_per_100g ?? null,
            protein_per_100g: src.protein_per_100g ?? null,
            fat_per_100g: src.fat_per_100g ?? null,
            carbs_per_100g: src.carbs_per_100g ?? null,
            nutrition_source: src.nutrition_source ?? null,
          })
          .select('id, version')
          .single();
        if (insErr || !inserted) {
          logger.warn({ code: insErr?.code }, 'Just Used row not created');
          shelfMoved = false;
          continue;
        }
        openId = inserted.id as string;
        openVersion = Number(inserted.version) || 0;
        created.push(openId);
        byId.set(openId, { ...src, id: openId, category: 'just_used', quantity: 0, version: openVersion });
      }
      moveItems.push({ inventory_item_id: s.itemId, version: versionOf(s.itemId), delta: -s.moveToOpen });
      moveItems.push({ inventory_item_id: openId, version: openVersion, delta: s.moveToOpen });
    }
    if (moveItems.length > 0) {
      const out = await run(moveItems, 'correct');
      if (out.status !== 'applied') {
        logger.warn({ status: out.status }, 'Just Used move not applied');
        shelfMoved = false;
      }
    }

    // 3) Remove: the open remainder is thrown away.
    const discardItems: ApplyItem[] = steps
      .filter((s) => s.discardOpen > 0)
      .map((s) => {
        const id = s.justUsedId ?? s.itemId;
        return { inventory_item_id: id, version: versionOf(id), delta: -s.discardOpen };
      });
    if (discardItems.length > 0) {
      const out = await run(discardItems, 'discard');
      if (out.status !== 'applied') {
        logger.warn({ status: out.status }, 'Just Used discard not applied');
        shelfMoved = false;
      }
    }

    // 4) Rows that ended at zero leave the fridge; their events stay.
    const touched = [...ids, ...created];
    const empty = touched.filter((id) => Number(state.get(id)?.current ?? byId.get(id)?.quantity ?? 0) < JUST_USED_EPSILON);
    let deleted: string[] = [];
    if (empty.length > 0) {
      const { error: delErr } = await db().from('inventory_items').delete().in('id', empty).lt('quantity', JUST_USED_EPSILON);
      if (delErr) logger.warn({ code: delErr.code }, 'empty inventory rows not removed');
      else deleted = empty;
    }

    if (meal) {
      const { error: upErr } = await db().from('meals').update({ inventory_updated: true }).eq('id', meal.id);
      if (upErr) logger.warn({ code: upErr.code }, 'meals.inventory_updated not set');
    }

    return commitIdempotent(
      req,
      res,
      200,
      { success: true, data: { events, items: [...state.values()], created, deleted, shelf_moved: shelfMoved } },
      idem,
    );
  });

  return { mealStockRoutes, stockEventRoutes, stockConsumeRoutes };
}

function stockFailure(res: Response, outcome: ApplyOutcome) {
  switch (outcome.status) {
    case 'conflict':
      return res.status(409).json({ success: false, code: 'VERSION_CONFLICT', message: 'The fridge changed, here are the current numbers', items: outcome.items });
    case 'negative_stock':
      return res.status(422).json({ success: false, code: 'NEGATIVE_STOCK', message: 'The fridge has less than that', item: outcome.item });
    case 'not_found':
      return res.status(404).json({ success: false, code: 'ITEM_NOT_FOUND', message: 'An item is no longer in the fridge', inventory_item_id: outcome.inventory_item_id });
    case 'invalid':
      return res.status(400).json({ success: false, code: outcome.code, message: 'Invalid stock change' });
    case 'unavailable':
      return res.status(503).json({ success: false, code: 'STOCK_RPC_UNAVAILABLE', message: 'Fridge updates are not available right now' });
    default:
      return res.status(500).json({ success: false, code: 'STOCK_APPLY_FAILED', message: 'Could not update the fridge' });
  }
}

export const { mealStockRoutes, stockEventRoutes, stockConsumeRoutes } = createStockRouters();
