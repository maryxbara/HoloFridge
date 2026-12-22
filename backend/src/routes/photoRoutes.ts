/**
 * Photo meal routes (Holo upgrade S6b, B4.6), mounted on /api/meals:
 *
 *   POST /photo/upload-url   Premium            {} → { path, token, bucket }
 *        Signed upload URL for `meal-photos/{uid}/{uuid}.jpg` (private bucket).
 *   POST /photo/analyze      Premium + AI consent + quota   { path, language?, include_family? } →
 *        { preview_id, items, totals, kcal_low, kcal_high, is_estimate: true, expires_in }
 *        422 NOT_FOOD · 429 AI_LIMIT_REACHED · 503 PROVIDER_UNAVAILABLE · 403 AI_CONSENT_REQUIRED
 *   POST /photo/confirm      Premium, Idempotency-Key   { preview_id, slot, items } → { meal }
 *        409 PREVIEW_EXPIRED · 422 ITEM_UNMATCHED · 409 KEY_REUSED (middleware)
 *
 * Quota is reserved before the model call and released when nothing confirmable
 * came back. The same confirm key twice returns the stored meal and costs nothing.
 * The photo never goes to the model twice: confirm recomputes from the database
 * values, not from the image. A row no database had ('ai') is counted from the
 * checked per-100 g estimate stored with the preview — never from the client —
 * and saved as db_source 'user' with db_ref 'ai' so it stays recognisable. A
 * typed-meal row counted with the user's own label kcal is saved the same way
 * with db_ref 'label'.
 */

import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { resolveHouseholdId } from '../household/resolve.js';
import { previewStore as defaultPreviewStore } from '../photo/previewStore.js';
import { analyzeMealPhoto, PHOTO_BUCKET, type PhotoPipelineDeps } from '../photo/pipeline.js';
import { mealTotal, roundKcal } from '../nutrition/math.js';
import { GroundingUnavailable, ItemUnmatched, groundItems, ITEM_COLUMNS, MEAL_COLUMNS, per100, type Item } from './mealRoutes.js';

export { PHOTO_BUCKET } from '../photo/pipeline.js';

/** Same seams as the pipeline: the route only adds the HTTP layer. */
export type PhotoRouteDeps = PhotoPipelineDeps;

const analyzeSchema = z.object({
  path: z.string().min(1).max(200),
  /** App language: item names come back in it. Unknown or absent → English. */
  language: z.string().trim().max(10).optional(),
  /** The app shows family items: plate items may link to a family member's fridge items too. */
  include_family: z.boolean().optional(),
});

const confirmItem = z
  .object({
    idx: z.number().int().min(0).max(11),
    grams: z.number().positive().max(5000),
    /**
     * Set when the user picked a match (FoodSearch) for an unmatched or wrong
     * row. 'user' is the user's own product: their name and per-100 g values
     * replace the row and the server does the arithmetic (same as a manual meal).
     */
    db_source: z.enum(['fatsecret', 'off', 'catalog', 'user']).optional(),
    db_ref: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(80).optional(),
    per_100g: per100.optional(),
    inventory_item_id: z.string().uuid().nullable().optional(),
  })
  .refine((i) => i.db_source !== 'user' || (!!i.per_100g && !!i.name), { message: 'own product needs name and per_100g' });

const confirmSchema = z.object({
  preview_id: z.string().uuid(),
  slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  eaten_at: z.string().datetime().optional(),
  items: z.array(confirmItem).min(1).max(12),
});

export function createPhotoRoutes(deps: PhotoRouteDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const store = () => deps.previewStore ?? defaultPreviewStore();
  const idem = { supabase: deps.supabase };
  const now = deps.now ?? (() => new Date());

  const router = Router();

  // ---- upload url -----------------------------------------------------------
  router.post('/photo/upload-url', requireTier('photo_meal'), async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const path = `${userId}/${randomUUID()}.jpg`;
    const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      logger.error({ code: (error as any)?.statusCode }, 'meal photo signed upload failed');
      return res.status(503).json({ success: false, code: 'STORAGE_UNAVAILABLE', message: 'Try again in a minute.' });
    }
    return res.json({ success: true, data: { bucket: PHOTO_BUCKET, path, token: data.token } });
  });

  // ---- analyze --------------------------------------------------------------
  router.post('/photo/analyze', requireTier('photo_meal'), async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, code: 'INVALID_PATH', message: 'path must be your own meal-photos object' });
    }

    const result = await analyzeMealPhoto({ userId, path: parsed.data.path, language: parsed.data.language ?? null, includeFamily: parsed.data.include_family === true }, deps);
    if (result.status === 'refused') return res.status(result.http).json(result.body);

    const { preview, totals, estimate } = result;
    return res.json({
      success: true,
      data: {
        preview_id: preview.preview_id,
        items: preview.items,
        totals: { kcal: totals.kcal, protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g },
        kcal_low: totals.kcal_low,
        kcal_high: totals.kcal_high,
        range: estimate ? { kcal_min: estimate.kcal_min, kcal_max: estimate.kcal_max } : null,
        recommended: estimate?.recommended ?? null,
        is_estimate: true,
        expires_in: result.expires_in,
      },
    });
  });

  // ---- confirm --------------------------------------------------------------
  router.post('/photo/confirm', requireTier('photo_meal'), idempotent('meal_confirm', idem), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_CONFIRM', message: 'preview_id, slot and items are required' });
    const body = parsed.data;

    const preview = await store().load(userId, body.preview_id);
    if (!preview) return res.status(409).json({ success: false, code: 'PREVIEW_EXPIRED', message: 'That preview expired, take a fresh look.' });

    const byIdx = new Map(preview.items.map((i) => [i.idx, i]));
    const toGround: Item[] = [];
    /** Rows counted from the preview's own per_100g, by position: 'ai' or 'label'. */
    const ownRows = new Map<number, 'ai' | 'label'>();
    for (const row of body.items) {
      const p = byIdx.get(row.idx);
      if (!p) return res.status(400).json({ success: false, code: 'INVALID_CONFIRM', message: 'Unknown item' });
      const inventoryItemId = row.inventory_item_id === undefined ? p.inventory_item_id ?? undefined : row.inventory_item_id ?? undefined;
      // The user replaced the row with their own product: their values, their name.
      if (row.db_source === 'user' && row.per_100g && row.name) {
        toGround.push({ name: row.name, grams: row.grams, db_source: 'user', per_100g: row.per_100g, input_unit: 'g', inventory_item_id: inventoryItemId, confidence: 'med' });
        continue;
      }
      if ((p.db_source === 'ai' || p.from_label) && !row.db_source && p.per_100g) {
        ownRows.set(toGround.length, p.db_source === 'ai' ? 'ai' : 'label');
        toGround.push({ name: p.name, grams: row.grams, db_source: 'user', per_100g: p.per_100g, input_unit: 'g', inventory_item_id: inventoryItemId, confidence: p.db_source === 'ai' ? 'low' : p.confidence });
        continue;
      }
      const source = row.db_source ?? (p.db_source === 'unmatched' || p.db_source === 'ai' ? null : p.db_source);
      const ref = row.db_ref ?? (row.db_source ? null : p.db_ref);
      if (!source || !ref) return res.status(422).json({ success: false, code: 'ITEM_UNMATCHED', message: 'Pick a match for every item', item: p.name });
      toGround.push({
        name: p.name,
        grams: row.grams,
        db_source: source,
        db_ref: ref,
        input_unit: 'g',
        inventory_item_id: inventoryItemId,
        confidence: p.confidence,
      });
    }

    let items;
    try {
      items = await groundItems(toGround, db(), now());
    } catch (err) {
      if (err instanceof ItemUnmatched) return res.status(422).json({ success: false, code: 'ITEM_UNMATCHED', message: 'Pick a match for every item', item: err.itemName });
      if (err instanceof GroundingUnavailable) return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
      throw err;
    }

    const totals = mealTotal(items);
    const householdId = await resolveHouseholdId(userId, db());
    const mealRow = {
      user_id: userId,
      household_id: householdId,
      slot: body.slot,
      eaten_at: body.eaten_at ?? now().toISOString(),
      photo_path: preview.photo_path,
      kcal: roundKcal(totals.kcal),
      protein_g: totals.protein_g,
      carbs_g: totals.carbs_g,
      fat_g: totals.fat_g,
      kcal_low: totals.kcal_low,
      kcal_high: totals.kcal_high,
      // A preview without a picture came from a meal typed out in chat: the
      // same grounded items, logged as products rather than as a photo.
      source: preview.photo_path ? 'photo' : 'product',
      recipe_key: null,
    };
    const { data: meal, error: mealError } = await db().from('meals').insert(mealRow).select(MEAL_COLUMNS).single();
    if (mealError || !meal) {
      logger.error({ code: mealError?.code }, 'meals.write failed (photo)');
      return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
    }
    const itemRows = items.map((i, n) => ({
      meal_id: meal.id,
      user_id: userId,
      name: i.name,
      grams: i.grams,
      input_amount: i.input_amount,
      input_unit: i.input_unit,
      conversion_source: i.conversion_source,
      confidence: i.confidence,
      db_source: i.db_source,
      db_ref: ownRows.get(n) ?? i.db_ref,
      inventory_item_id: i.inventory_item_id,
      kcal: i.kcal,
      protein_g: i.protein_g,
      carbs_g: i.carbs_g,
      fat_g: i.fat_g,
    }));
    const { data: savedItems, error: itemsError } = await db().from('meal_items').insert(itemRows).select(ITEM_COLUMNS);
    if (itemsError) {
      logger.error({ code: itemsError.code }, 'meal_items.write failed (photo)');
      await db().from('meals').delete().eq('id', meal.id);
      return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
    }

    await store().remove(userId, body.preview_id);
    const hasInventory = (savedItems ?? []).some((i: any) => i.inventory_item_id);
    return commitIdempotent(req, res, 201, { success: true, data: { meal: { ...meal, items: savedItems ?? [] }, offer_fridge_update: hasInventory } }, idem);
  });

  return router;
}

export const photoRoutes = createPhotoRoutes();
