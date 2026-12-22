/**
 * Holo upgrade S18: Shopping v2 helpers (C6, A10).
 *
 *   GET  /api/shopping/essentials            products bought ≥ 3 times in 90 days
 *   GET  /api/shopping/habits?currency=EUR   essentials + favourites + a weekly budget suggestion,
 *                                            all derived from what the user actually did (8 Oct)
 *   POST /api/shopping/budget-preview        cheaper swaps for an over-budget list (no write)
 *
 * "Bought" is a checked-off line or an item that entered the fridge
 * (`inventory_items` / `deleted_inventory_items`), counted once per day per
 * product. "Used" is a `stock_events` consume row (meal, recipe, manual). The
 * weekly budget suggestion is the median of the last eight weeks' spend from
 * `daily_user_rollups.spend_base` (USD base), converted to the asked currency.
 * Nothing here is written. The budget preview prices the list with the
 * existing resolver, pairs lines with the editorial `substitution_rules`, and
 * returns the swaps that save the most — nothing is written; the client
 * applies them line by line after the user taps Apply.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { requireFeature } from '../middlewares/entitlementMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { estimateShoppingList as defaultEstimate, type EstimateItemInput, type EstimateResult } from '../services/priceResolverService.js';
import { normalizeIngredient } from '../services/holoIngredientMatch.js';
import { resolveHouseholdId } from '../household/resolve.js';
import { getRate } from '../services/fxRateService.js';

export interface ShoppingDeps {
  supabase?: any;
  estimate?: (items: EstimateItemInput[], country: string, currency: string, userId?: string) => Promise<EstimateResult>;
  now?: () => Date;
}

export const ESSENTIALS_WINDOW_DAYS = 90;
export const ESSENTIALS_MIN_TIMES = 3;
export const MAX_BUDGET_SWAPS = 3;

// ─── Essentials ──────────────────────────────────────────────────────────────

export interface CheckedRow {
  name: string;
  updated_at: string;
}

export interface Essential {
  name: string;
  times: number;
}

/** Distinct products checked off ≥ 3 times in the window, most bought first. */
export function deriveEssentials(rows: CheckedRow[], now: Date, windowDays = ESSENTIALS_WINDOW_DAYS, minTimes = ESSENTIALS_MIN_TIMES): Essential[] {
  const since = now.getTime() - windowDays * 86_400_000;
  const counts = new Map<string, { name: string; times: number }>();
  for (const r of rows) {
    const t = Date.parse(r.updated_at);
    if (Number.isNaN(t) || t < since) continue;
    const key = normalizeIngredient(r.name);
    if (!key) continue;
    const cur = counts.get(key) ?? { name: r.name.trim(), times: 0 };
    cur.times += 1;
    counts.set(key, cur);
  }
  return [...counts.values()].filter((e) => e.times >= minTimes).sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
}

// ─── Habits (8 Oct): essentials, favourites, budget suggestion from behaviour ─

export interface HabitRow {
  name: string;
  /** ISO timestamp of the action. */
  at: string;
}

export const FAVOURITES_MIN_DAYS = 2;
export const BUDGET_WEEKS = 8;

/** Distinct products with ≥ `minDays` distinct action days in the window, most active first. */
export function deriveByDays(rows: HabitRow[], now: Date, minDays: number, windowDays = ESSENTIALS_WINDOW_DAYS): Essential[] {
  const since = now.getTime() - windowDays * 86_400_000;
  const days = new Map<string, { name: string; days: Set<string> }>();
  for (const r of rows) {
    const t = Date.parse(r.at);
    if (Number.isNaN(t) || t < since) continue;
    const key = normalizeIngredient(r.name);
    if (!key) continue;
    const cur = days.get(key) ?? { name: r.name.trim(), days: new Set<string>() };
    cur.days.add(new Date(t).toISOString().slice(0, 10));
    days.set(key, cur);
  }
  return [...days.values()]
    .map((e) => ({ name: e.name, times: e.days.size }))
    .filter((e) => e.times >= minDays)
    .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));
}

/**
 * Median weekly spend over the last `weeks` weeks, from daily totals; weeks
 * without spend are skipped and at least two spending weeks are needed.
 * Returns major units, rounded up to the nearest 5, or null.
 */
export function suggestWeeklyBudget(daily: { date: string; spend: number }[], now: Date, weeks = BUDGET_WEEKS): number | null {
  const start = now.getTime() - weeks * 7 * 86_400_000;
  const byWeek = new Map<number, number>();
  for (const d of daily) {
    const t = Date.parse(d.date);
    if (Number.isNaN(t) || t < start || t > now.getTime()) continue;
    const week = Math.floor((now.getTime() - t) / (7 * 86_400_000));
    byWeek.set(week, (byWeek.get(week) ?? 0) + (Number(d.spend) || 0));
  }
  const spent = [...byWeek.values()].filter((v) => v > 0).sort((a, b) => a - b);
  if (spent.length < 2) return null;
  const mid = Math.floor(spent.length / 2);
  const median = spent.length % 2 ? spent[mid] : (spent[mid - 1] + spent[mid]) / 2;
  return Math.ceil(median / 5) * 5;
}

// ─── Budget preview ──────────────────────────────────────────────────────────

const previewItem = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().max(10_000).default(1),
  unit: z.string().max(40).default('pieces'),
});

const previewBody = z.object({
  items: z.array(previewItem).min(1).max(100),
  country: z.string().min(2).max(3),
  currency: z.string().min(3).max(3),
  /** Weekly budget in major units (same currency). */
  budget: z.number().positive().max(1_000_000),
});

export interface SwapCandidate {
  item_id: string;
  from: string;
  to: string;
  from_minor: number;
  to_minor: number;
  ratio: number;
}

export interface BudgetSwap extends SwapCandidate {
  save_minor: number;
}

/** Largest savings first, one swap per line, stop once the list fits or at the cap. */
export function pickBudgetSwaps(candidates: SwapCandidate[], overMinor: number, max = MAX_BUDGET_SWAPS): BudgetSwap[] {
  const saving = candidates
    .map((c) => ({ ...c, save_minor: c.from_minor - c.to_minor }))
    .filter((c) => c.save_minor > 0)
    .sort((a, b) => b.save_minor - a.save_minor);
  const out: BudgetSwap[] = [];
  const used = new Set<string>();
  let left = overMinor;
  for (const s of saving) {
    if (out.length >= max || left <= 0) break;
    if (used.has(s.item_id)) continue;
    used.add(s.item_id);
    out.push(s);
    left -= s.save_minor;
  }
  return out;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

export function createShoppingRoutes(deps: ShoppingDeps = {}) {
  const db = () => deps.supabase ?? defaultSupabase;
  const estimate = deps.estimate ?? defaultEstimate;
  const now = deps.now ?? (() => new Date());
  const router = Router();

  /** Checked-off lines of the user's lists in the window (items carry no user_id; go through the lists). */
  async function checkedLines(userId: string, since: string): Promise<{ data: CheckedRow[] | null; error: any }> {
    const lists = await db().from('shopping_lists').select('id').eq('user_id', userId).limit(1000);
    if (lists.error) return { data: null, error: lists.error };
    const ids = (lists.data ?? []).map((l: { id: string }) => l.id);
    if (ids.length === 0) return { data: [], error: null };
    const items = await db()
      .from('shopping_list_items')
      .select('name, updated_at')
      .in('shopping_list_id', ids)
      .eq('is_checked', true)
      .gte('updated_at', since)
      .limit(2000);
    return { data: (items.data ?? []) as CheckedRow[], error: items.error };
  }

  router.get('/essentials', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const since = new Date(now().getTime() - ESSENTIALS_WINDOW_DAYS * 86_400_000).toISOString();
    const { data, error } = await checkedLines(userId, since);
    if (error) {
      logger.warn({ code: error.code }, 'essentials query failed');
      return res.status(503).json({ success: false, code: 'ESSENTIALS_UNAVAILABLE' });
    }
    return res.json({ success: true, items: deriveEssentials(data ?? [], now()) });
  });

  router.get('/habits', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const currency = String(req.query.currency ?? 'USD').toUpperCase().slice(0, 3);
    const since = new Date(now().getTime() - ESSENTIALS_WINDOW_DAYS * 86_400_000).toISOString();
    const budgetSince = new Date(now().getTime() - BUDGET_WEEKS * 7 * 86_400_000).toISOString().slice(0, 10);
    try {
      const householdId = await resolveHouseholdId(userId, db());
      const [checked, stocked, gone, consumed, rollups] = await Promise.all([
        checkedLines(userId, since),
        db().from('inventory_items').select('name, created_at').eq('user_id', userId).gte('created_at', since).limit(2000),
        db().from('deleted_inventory_items').select('name, deleted_at').eq('user_id', userId).gte('deleted_at', since).limit(2000),
        db().from('stock_events').select('item_name_snapshot, created_at').eq('household_id', householdId).eq('kind', 'consume').gte('created_at', since).limit(2000),
        db().from('daily_user_rollups').select('date, spend_base').eq('user_id', userId).gte('date', budgetSince).limit(100),
      ]);
      const bought: HabitRow[] = [
        ...(checked.data ?? []).map((r) => ({ name: r.name, at: r.updated_at })),
        ...((stocked.data ?? []) as { name: string; created_at: string }[]).map((r) => ({ name: r.name, at: r.created_at })),
        ...((gone.data ?? []) as { name: string; deleted_at: string }[]).map((r) => ({ name: r.name, at: r.deleted_at })),
      ];
      const used: HabitRow[] = ((consumed.data ?? []) as { item_name_snapshot: string | null; created_at: string }[])
        .filter((r) => r.item_name_snapshot)
        .map((r) => ({ name: r.item_name_snapshot as string, at: r.created_at }));
      const rate = await getRate('USD', currency);
      const daily = ((rollups.data ?? []) as { date: string; spend_base: number | string | null }[]).map((r) => ({ date: r.date, spend: (Number(r.spend_base) || 0) * rate }));
      return res.json({
        success: true,
        essentials: deriveByDays(bought, now(), ESSENTIALS_MIN_TIMES),
        favourites: deriveByDays(used, now(), FAVOURITES_MIN_DAYS),
        weekly_budget_suggestion: suggestWeeklyBudget(daily, now()),
        currency,
      });
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'habits query failed');
      return res.status(503).json({ success: false, code: 'HABITS_UNAVAILABLE' });
    }
  });

  router.post('/budget-preview', requireFeature('shopping.budget_price_counting', { skipIncrement: true }), async (req: AuthRequest, res: Response) => {
    const parsed = previewBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_PREVIEW', message: 'items, country, currency and budget are required' });
    const { items, country, currency, budget } = parsed.data;
    const userId = req.user!.id;

    let priced: EstimateResult;
    try {
      priced = await estimate(items.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })), country, currency, userId);
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'budget preview estimate failed');
      return res.status(503).json({ success: false, code: 'PRICES_UNAVAILABLE' });
    }
    const budgetMinor = Math.round(budget * 100);
    const overMinor = priced.totalMinor - budgetMinor;
    const base = { success: true, currency: priced.currency, total_minor: priced.totalMinor, budget_minor: budgetMinor, over_minor: Math.max(0, overMinor) };
    if (overMinor <= 0) return res.json({ ...base, swaps: [], after_minor: priced.totalMinor });

    // Line prices by position (the resolver answers in input order).
    const lineMinor = items.map((_, idx) => priced.lines[idx]?.lineTotalMinor ?? 0);

    const keys = [...new Set(items.map((i) => normalizeIngredient(i.name)).filter(Boolean))];
    const { data: rules } = await db().from('substitution_rules').select('from_name, to_name, ratio').eq('active', true).in('from_name', keys).limit(200);
    const byFrom = new Map<string, { to_name: string; ratio: number }[]>();
    for (const r of rules ?? []) {
      const k = normalizeIngredient(String(r.from_name));
      byFrom.set(k, [...(byFrom.get(k) ?? []), { to_name: String(r.to_name), ratio: Number(r.ratio) || 1 }]);
    }

    // Price every replacement in one call, same quantity scaled by the rule ratio.
    const probes: { item_id: string; from: string; to: string; from_minor: number; ratio: number; input: EstimateItemInput }[] = [];
    items.forEach((it, idx) => {
      for (const alt of byFrom.get(normalizeIngredient(it.name)) ?? []) {
        probes.push({ item_id: it.id, from: it.name, to: alt.to_name, from_minor: lineMinor[idx], ratio: alt.ratio, input: { name: alt.to_name, quantity: it.quantity * alt.ratio, unit: it.unit } });
      }
    });
    let candidates: SwapCandidate[] = [];
    if (probes.length) {
      try {
        const altPriced = await estimate(probes.map((p) => p.input), country, currency, userId);
        candidates = probes.map((p, idx) => ({ item_id: p.item_id, from: p.from, to: p.to, from_minor: p.from_minor, to_minor: altPriced.lines[idx]?.lineTotalMinor ?? p.from_minor, ratio: p.ratio }));
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'budget preview swap pricing failed');
      }
    }
    const swaps = pickBudgetSwaps(candidates, overMinor);
    const afterMinor = priced.totalMinor - swaps.reduce((s, x) => s + x.save_minor, 0);
    return res.json({ ...base, swaps, after_minor: afterMinor });
  });

  return router;
}

export const shoppingRoutes = createShoppingRoutes();
