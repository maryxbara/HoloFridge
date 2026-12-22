/**
 * Meal routes (Holo upgrade S4, B4.6). Standard and up; every write carries an
 * Idempotency-Key and is replayed from `action_commits` on retry.
 *
 *   POST   /api/meals                 {slot, source, recipe_key|recipe_id, portion, items, eaten_at?}
 *                                     → 201 {meal}         403, 400 INVALID_MEAL, 404 RECIPE_NOT_ELIGIBLE,
 *                                                          503 PROVIDER_UNAVAILABLE
 *   GET    /api/meals?date=YYYY-MM-DD&offset=<minutes>
 *                                     → {meals, totals, target, remaining, date}
 *   GET    /api/meals/week?start=YYYY-MM-DD&offset=<minutes>
 *                                     → {start, days[7]{date,kcal,protein_g,carbs_g,fat_g,meals}, target}  (S16)
 *   GET    /api/meals/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&offset=<minutes>
 *                                     → {from, to, days, logged_days, meals, totals{kcal,protein_g,carbs_g,fat_g},
 *                                        per_day{…} | null, daily[{date,kcal,meals}], target}  (Analytics, ≤ 92 days, inclusive)
 *   PATCH  /api/meals/:id             {slot?, portion? (recipe), items? [{id, grams}] (others: the rows to keep)}
 *                                     → {meal}             400 INVALID_MEAL, 404, 404 RECIPE_NOT_ELIGIBLE
 *   DELETE /api/meals/:id             → 204 | 404
 *   GET    /api/meals/recipes?q=&lang= → eligible recipes_core rows; titles in `lang`
 *                                     from recipes_core_translations. `q` matches
 *                                     English and translated titles across the library.
 *
 * Nutrition is always recomputed here from database values (nutrition/math.ts):
 *   recipe  → recipes_core per-serving × portion (½ / 1 / 1½); only
 *             nutrition_source in ('db_computed','editorial') is eligible
 *   product → each item is re-grounded by (db_source, db_ref) — FatSecret id,
 *             OFF barcode or ingredient_catalog key — and its macros come from
 *             the grounded per-100 g values
 *   manual  → db_source 'user' with the user's own per-100 g numbers
 *   edit    → a recipe meal re-reads its per-serving values for the new portion;
 *             any other meal scales each kept item's stored values to its new
 *             grams (scaleMacros) and sums them again (mealTotal). The fridge is
 *             never touched by an edit.
 * Client-sent kcal fields are ignored. Food names and bodies are never logged.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireTier } from '../entitlements/tier.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { resolveHouseholdId } from '../household/resolve.js';
import { getCatalogFood } from '../nutrition/catalog.js';
import { fatsecretConfigured } from '../nutrition/config.js';
import * as fatsecret from '../nutrition/fatsecret.js';
import { groundByBarcode, readFoodsCache } from '../nutrition/ground.js';
import { PORTIONS, itemMacros, mealTotal, roundKcal, roundMacro, scaleMacros, servingFromRecipe, type Macros, type MealItemInput } from '../nutrition/math.js';
import { isGrounded, type Food } from '../nutrition/types.js';
import { normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

export const mealRoutes = Router();

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const MEAL_COLUMNS = 'id, user_id, slot, eaten_at, kcal, protein_g, carbs_g, fat_g, kcal_low, kcal_high, source, recipe_key, inventory_updated, created_at';
export const ITEM_COLUMNS = 'id, meal_id, name, grams, input_amount, input_unit, conversion_source, confidence, db_source, db_ref, inventory_item_id, kcal, protein_g, carbs_g, fat_g';
const RECIPE_COLUMNS = 'id, recipe_key, title, servings, kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, nutrition_source, image_url';

// ─── Validation ──────────────────────────────────────────────────────────────

export const per100 = z.object({
  kcal_100g: z.number().min(0).max(900),
  protein_100g: z.number().min(0).max(100),
  carbs_100g: z.number().min(0).max(100),
  fat_100g: z.number().min(0).max(100),
});

const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  grams: z.number().positive().max(5000),
  db_source: z.enum(['fatsecret', 'off', 'catalog', 'user']),
  db_ref: z.string().trim().min(1).max(64).optional(),
  input_amount: z.number().positive().max(100000).optional(),
  input_unit: z.enum(['g', 'ml', 'pcs', 'cup', 'tbsp', 'tsp', 'slice', 'serving']).default('g'),
  conversion_source: z.enum(['db_serving', 'user_weight', 'density_table']).optional(),
  inventory_item_id: z.string().uuid().optional(),
  /** Only honoured for db_source 'user'; ignored otherwise (server re-grounds). */
  per_100g: per100.optional(),
});

const mealBody = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('recipe'),
    slot: z.enum(SLOTS),
    recipe_key: z.string().trim().min(1).max(120).optional(),
    recipe_id: z.string().uuid().optional(),
    portion: z.union([z.literal(0.5), z.literal(1), z.literal(1.5)]).default(1),
    eaten_at: z.string().datetime().optional(),
  }),
  z.object({
    source: z.literal('product'),
    slot: z.enum(SLOTS),
    items: z.array(itemSchema).min(1).max(30),
    eaten_at: z.string().datetime().optional(),
  }),
  z.object({
    source: z.literal('manual'),
    slot: z.enum(SLOTS),
    items: z.array(itemSchema.extend({ db_source: z.literal('user'), per_100g: per100 })).min(1).max(30),
    eaten_at: z.string().datetime().optional(),
  }),
]);

export type Item = z.infer<typeof itemSchema> & { confidence?: 'low' | 'med' | 'high' };

/** PATCH: at least one of slot / portion / items. `items` is the full list of rows to keep, with their new grams. */
const updateBody = z
  .object({
    slot: z.enum(SLOTS).optional(),
    portion: z.union([z.literal(0.5), z.literal(1), z.literal(1.5)]).optional(),
    items: z.array(z.object({ id: z.string().uuid(), grams: z.number().positive().max(5000) })).min(1).max(30).optional(),
  })
  .refine((b) => b.slot !== undefined || b.portion !== undefined || b.items !== undefined, { message: 'empty', path: ['body'] });

// ─── Grounding of product items ───────────────────────────────────────────────

export interface GroundedItem extends MealItemInput {
  name: string;
  grams: number;
  input_amount: number | null;
  input_unit: string;
  conversion_source: string | null;
  db_source: 'fatsecret' | 'off' | 'catalog' | 'user';
  db_ref: string | null;
  inventory_item_id: string | null;
}

export class GroundingUnavailable extends Error {}
export class ItemUnmatched extends Error {
  constructor(public readonly itemName: string) {
    super('unmatched');
  }
}

async function foodFor(item: Item, db: any, now: Date): Promise<Food | null> {
  if (item.db_source === 'user') {
    if (!item.per_100g) return null;
    return { db_source: 'fatsecret', db_ref: 'user', name: item.name, brand: null, ...item.per_100g, serving_g: null, serving_label: null, barcode: null };
  }
  if (!item.db_ref) return null;
  if (item.db_source === 'catalog') return getCatalogFood(item.db_ref, { supabase: db });
  const cached = await readFoodsCache(db, item.db_source, item.db_ref, now).catch(() => null);
  if (cached && isGrounded(cached)) return cached;
  if (item.db_source === 'off') {
    const outcome = await groundByBarcode({ barcode: item.db_ref }, { supabase: db });
    if (outcome.status === 'matched') return outcome.food;
    if (outcome.reason === 'provider_unavailable' || outcome.reason === 'rate_limited') throw new GroundingUnavailable();
    return null;
  }
  if (!fatsecretConfigured()) throw new GroundingUnavailable();
  try {
    return await fatsecret.getFood(item.db_ref);
  } catch {
    throw new GroundingUnavailable();
  }
}

export async function groundItems(items: Item[], db: any, now: Date = new Date()): Promise<GroundedItem[]> {
  const out: GroundedItem[] = [];
  for (const item of items) {
    const food = await foodFor(item, db, now);
    if (!food || !isGrounded(food)) throw new ItemUnmatched(item.name);
    const macros = itemMacros(food, item.grams);
    out.push({
      ...macros,
      confidence: item.confidence ?? (item.db_source === 'user' ? 'med' : 'high'),
      name: item.name,
      grams: item.grams,
      input_amount: item.input_amount ?? null,
      input_unit: item.input_unit,
      conversion_source: item.input_unit === 'g' ? null : (item.conversion_source ?? null),
      db_source: item.db_source,
      db_ref: item.db_source === 'user' ? null : (item.db_ref ?? null),
      inventory_item_id: item.inventory_item_id ?? null,
    });
  }
  return out;
}

// ─── Recipe lookup ───────────────────────────────────────────────────────────

interface ResolvedRecipe {
  recipe: { title: string; recipe_key: string | null; id: string };
  perServing: Macros;
}

/**
 * The grounded per-serving values behind a recipe meal. `recipe_key` with a
 * `#<swap_hash>` is an adapted variant (S10) whose nutrition was recomputed
 * from database values when it was saved; otherwise `recipes_core`, and only
 * rows whose nutrition_source is db_computed / editorial count. Null when the
 * recipe has no grounded nutrition.
 */
async function resolveRecipe(userId: string, ref: { recipe_key?: string | null; recipe_id?: string | null }): Promise<ResolvedRecipe | null> {
  const hashAt = ref.recipe_key?.indexOf('#') ?? -1;
  if (ref.recipe_key && hashAt > 0) {
    const { data: variant } = await supabase.from('recipe_adaptations').select('id, recipe_key, payload').eq('user_id', userId).eq('recipe_key', ref.recipe_key.slice(0, hashAt)).eq('swap_hash', ref.recipe_key.slice(hashAt + 1)).maybeSingle();
    const adapted = variant?.payload?.nutrition?.adapted_per_serving;
    if (!variant || !adapted || adapted.kcal == null) return null;
    return {
      recipe: { title: String(variant.payload.title ?? ''), recipe_key: ref.recipe_key, id: variant.id },
      perServing: { kcal: Number(adapted.kcal), protein_g: Number(adapted.protein_g ?? 0), carbs_g: Number(adapted.carbs_g ?? 0), fat_g: Number(adapted.fat_g ?? 0) },
    };
  }
  let q = supabase.from('recipes_core').select(RECIPE_COLUMNS).in('nutrition_source', ['db_computed', 'editorial']).not('kcal_per_serving', 'is', null).limit(1);
  q = ref.recipe_id ? q.eq('id', ref.recipe_id) : q.eq('recipe_key', ref.recipe_key!);
  const { data, error } = await q;
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) return null;
  return {
    recipe: row,
    perServing: {
      kcal: Number(row.kcal_per_serving),
      protein_g: Number(row.protein_g_per_serving ?? 0),
      carbs_g: Number(row.carbs_g_per_serving ?? 0),
      fat_g: Number(row.fat_g_per_serving ?? 0),
    },
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── Day range ────────────────────────────────────────────────────────────────

/** [start, end) in UTC for a civil date in a zone given as minutes west of UTC (JS getTimezoneOffset). */
export function dayRange(date: string, offsetMinutes: number): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const civil = new Date(Date.UTC(y, mo - 1, d));
  // Date.UTC silently rolls over 2026-13-06 → 2027-01-06; reject anything that does not round-trip.
  if (civil.getUTCFullYear() !== y || civil.getUTCMonth() !== mo - 1 || civil.getUTCDate() !== d) return null;
  const startUtc = civil.getTime() + offsetMinutes * 60_000;
  return { start: new Date(startUtc).toISOString(), end: new Date(startUtc + 86_400_000).toISOString() };
}

// ─── Routes ──────────────────────────────────────────────────────────────────

/** Titles in `lang` from `recipes_core_translations`; English rows stay as they are. */
async function localizedTitles(ids: string[], lang?: string): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  const language = normalizeRecipeLanguageCode(lang ?? 'en');
  if (language === 'en' || !ids.length) return titles;
  const { data } = await supabase.from('recipes_core_translations').select('recipe_id, title').in('recipe_id', ids).eq('language_code', language);
  for (const t of (data ?? []) as { recipe_id: string; title?: string | null }[]) if (t.title) titles.set(t.recipe_id, t.title);
  return titles;
}

function presentEligible(row: Record<string, unknown>, title: string) {
  return { ...row, title };
}

mealRoutes.get('/recipes', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const lang = typeof req.query.lang === 'string' ? req.query.lang : undefined;
  const language = normalizeRecipeLanguageCode(lang ?? 'en');

  const eligible = () =>
    supabase.from('recipes_core').select(RECIPE_COLUMNS).in('nutrition_source', ['db_computed', 'editorial']).not('kcal_per_serving', 'is', null);

  let rows: Record<string, any>[] = [];
  if (q.length >= 2) {
    const term = q.replace(/[%_]/g, '');
    const [{ data: byTitle, error: titleError }, { data: byTranslation, error: transError }] = await Promise.all([
      eligible().ilike('title', `%${term}%`).limit(limit),
      language === 'en'
        ? Promise.resolve({ data: [] as { recipe_id: string }[], error: null })
        : supabase.from('recipes_core_translations').select('recipe_id').eq('language_code', language).ilike('title', `%${term}%`).limit(limit),
    ]);
    if (titleError || transError) {
      logger.error({ code: (titleError ?? transError)?.code }, 'meals.recipes search failed');
      return res.status(500).json({ success: false, code: 'RECIPES_READ_FAILED' });
    }
    const found = new Map<string, Record<string, any>>();
    for (const r of byTitle ?? []) found.set(r.id, r);
    const extraIds = [...new Set((byTranslation ?? []).map((t) => t.recipe_id).filter((id) => !found.has(id)))];
    if (extraIds.length) {
      const { data: extra, error: extraError } = await eligible().in('id', extraIds);
      if (extraError) {
        logger.error({ code: extraError.code }, 'meals.recipes search failed');
        return res.status(500).json({ success: false, code: 'RECIPES_READ_FAILED' });
      }
      for (const r of extra ?? []) found.set(r.id, r);
    }
    rows = [...found.values()].slice(0, limit);
  } else {
    const { data, error } = await eligible().order('title', { ascending: true }).limit(limit);
    if (error) {
      logger.error({ code: error.code }, 'meals.recipes read failed');
      return res.status(500).json({ success: false, code: 'RECIPES_READ_FAILED' });
    }
    rows = data ?? [];
  }

  const titles = await localizedTitles(rows.map((r) => r.id), lang);
  const recipes = rows
    .map((r) => presentEligible(r, titles.get(r.id) ?? r.title))
    .sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return res.json({ success: true, data: { recipes } });
});

// ─── Week (S16, Part C4) ──────────────────────────────────────────────────────

/** Civil YYYY-MM-DD of an ISO instant in a zone given as minutes west of UTC. */
export function civilDate(iso: string, offsetMinutes: number): string {
  return new Date(new Date(iso).getTime() - offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export function weekDates(start: string): string[] | null {
  const first = dayRange(start, 0);
  if (!first) return null;
  const t0 = Date.parse(first.start);
  return Array.from({ length: 7 }, (_, i) => new Date(t0 + i * 86_400_000).toISOString().slice(0, 10));
}

/** Seven civil days from `start`: per-day totals summed from the stored meal rows. */
export function aggregateWeek(dates: string[], meals: { eaten_at: string; kcal: number | string; protein_g: number | string; carbs_g: number | string; fat_g: number | string }[], offsetMinutes: number) {
  const byDate = new Map(dates.map((d) => [d, { date: d, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: 0 }]));
  for (const m of meals) {
    const day = byDate.get(civilDate(m.eaten_at, offsetMinutes));
    if (!day) continue;
    day.kcal += Number(m.kcal);
    day.protein_g += Number(m.protein_g);
    day.carbs_g += Number(m.carbs_g);
    day.fat_g += Number(m.fat_g);
    day.meals += 1;
  }
  return dates.map((d) => {
    const day = byDate.get(d)!;
    return { ...day, kcal: roundKcal(day.kcal), protein_g: roundMacro(day.protein_g), carbs_g: roundMacro(day.carbs_g), fat_g: roundMacro(day.fat_g) };
  });
}

mealRoutes.get('/week', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const start = typeof req.query.start === 'string' ? req.query.start : '';
  const offsetRaw = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetRaw) ? Math.max(-840, Math.min(840, offsetRaw)) : 0;
  const dates = weekDates(start);
  if (!dates) return res.status(400).json({ success: false, code: 'INVALID_DATE' });
  const first = dayRange(dates[0], offset)!;
  const last = dayRange(dates[6], offset)!;

  const [{ data: meals, error: mealsError }, { data: goal }] = await Promise.all([
    supabase.from('meals').select('eaten_at, kcal, protein_g, carbs_g, fat_g').eq('user_id', userId).gte('eaten_at', first.start).lt('eaten_at', last.end),
    supabase.from('user_nutrition_goal').select('kcal_target').eq('user_id', userId).maybeSingle(),
  ]);
  if (mealsError) {
    logger.error({ code: mealsError.code }, 'meals.week read failed');
    return res.status(500).json({ success: false, code: 'MEALS_READ_FAILED' });
  }
  return res.json({ success: true, data: { start: dates[0], days: aggregateWeek(dates, (meals ?? []) as any[], offset), target: goal?.kcal_target ?? null } });
});

// ─── Summary (Analytics) ──────────────────────────────────────────────────────

export const SUMMARY_MAX_DAYS = 92;

/** Inclusive civil days from `from` to `to`; null when either is malformed, reversed or the span is over the cap. */
export function summaryDates(from: string, to: string): string[] | null {
  const a = dayRange(from, 0);
  const b = dayRange(to, 0);
  if (!a || !b) return null;
  const days = Math.round((Date.parse(b.start) - Date.parse(a.start)) / 86_400_000) + 1;
  if (days < 1 || days > SUMMARY_MAX_DAYS) return null;
  return Array.from({ length: days }, (_, i) => new Date(Date.parse(a.start) + i * 86_400_000).toISOString().slice(0, 10));
}

/**
 * Totals of the stored meal rows over a period, and the average over the days
 * that have at least one meal (days with nothing logged would drag it to zero).
 */
export function summarizeMeals(dates: string[], meals: { eaten_at: string; kcal: number | string; protein_g: number | string; carbs_g: number | string; fat_g: number | string }[], offsetMinutes: number) {
  const days = aggregateWeek(dates, meals, offsetMinutes);
  const logged = days.filter((d) => d.meals > 0);
  const sum = logged.reduce((t, d) => ({ kcal: t.kcal + d.kcal, protein_g: t.protein_g + d.protein_g, carbs_g: t.carbs_g + d.carbs_g, fat_g: t.fat_g + d.fat_g }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const n = logged.length;
  return {
    from: dates[0],
    to: dates[dates.length - 1],
    days: dates.length,
    logged_days: n,
    meals: logged.reduce((t, d) => t + d.meals, 0),
    totals: { kcal: roundKcal(sum.kcal), protein_g: roundMacro(sum.protein_g), carbs_g: roundMacro(sum.carbs_g), fat_g: roundMacro(sum.fat_g) },
    per_day: n === 0 ? null : { kcal: roundKcal(sum.kcal / n), protein_g: roundMacro(sum.protein_g / n), carbs_g: roundMacro(sum.carbs_g / n), fat_g: roundMacro(sum.fat_g / n) },
    daily: days.map((d) => ({ date: d.date, kcal: d.kcal, meals: d.meals })),
  };
}

mealRoutes.get('/summary', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  const offsetRaw = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetRaw) ? Math.max(-840, Math.min(840, offsetRaw)) : 0;
  const dates = summaryDates(from, to);
  if (!dates) return res.status(400).json({ success: false, code: 'INVALID_DATE' });
  const first = dayRange(dates[0], offset)!;
  const last = dayRange(dates[dates.length - 1], offset)!;

  const [{ data: meals, error }, { data: goal }] = await Promise.all([
    supabase.from('meals').select('eaten_at, kcal, protein_g, carbs_g, fat_g').eq('user_id', userId).gte('eaten_at', first.start).lt('eaten_at', last.end),
    supabase.from('user_nutrition_goal').select('kcal_target').eq('user_id', userId).maybeSingle(),
  ]);
  if (error) {
    logger.error({ code: error.code }, 'meals.summary read failed');
    return res.status(500).json({ success: false, code: 'MEALS_READ_FAILED' });
  }
  return res.json({ success: true, data: { ...summarizeMeals(dates, (meals ?? []) as any[], offset), target: goal?.kcal_target ?? null } });
});

/** `<recipe_key>#<swap_hash>` (adapted variants) → the library key. */
function baseKey(key: unknown): string {
  if (typeof key !== 'string' || !key) return '';
  const hash = key.indexOf('#');
  return hash > 0 ? key.slice(0, hash) : key;
}

/**
 * The library recipe behind each recipe meal — id, title in the app language,
 * photo — so the journal can show the dish with its picture (Mariia, 8 Oct).
 * Keys are `recipe_key` or, for rows without one, the id. Nothing nutritional
 * comes from here; the stored meal rows stay the only source of numbers.
 */
async function recipeCards(meals: { source?: string; recipe_key?: string | null }[], lang?: string): Promise<Map<string, { id: string; title: string; image_url: string | null }>> {
  const out = new Map<string, { id: string; title: string; image_url: string | null }>();
  const keys = [...new Set(meals.filter((m) => m.source === 'recipe').map((m) => baseKey(m.recipe_key)).filter(Boolean))];
  if (!keys.length) return out;
  const cols = 'id, recipe_key, title, image_url';
  const [{ data: byKey }, { data: byId }] = await Promise.all([
    supabase.from('recipes_core').select(cols).in('recipe_key', keys),
    supabase.from('recipes_core').select(cols).in('id', keys),
  ]);
  const rows = [...((byKey ?? []) as any[]), ...((byId ?? []) as any[])];
  const titles = await localizedTitles(rows.map((r) => r.id), lang);
  for (const r of rows) {
    const card = { id: r.id, title: titles.get(r.id) ?? r.title, image_url: r.image_url ?? null };
    if (r.recipe_key && keys.includes(r.recipe_key)) out.set(r.recipe_key, card);
    if (keys.includes(r.id)) out.set(r.id, card);
  }
  return out;
}

mealRoutes.get('/', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const date = typeof req.query.date === 'string' ? req.query.date : new Date().toISOString().slice(0, 10);
  const offset = Number(req.query.offset ?? 0);
  const range = dayRange(date, Number.isFinite(offset) ? Math.max(-840, Math.min(840, offset)) : 0);
  if (!range) return res.status(400).json({ success: false, code: 'INVALID_DATE' });

  const [{ data: meals, error: mealsError }, { data: goal }] = await Promise.all([
    supabase.from('meals').select(MEAL_COLUMNS).eq('user_id', userId).gte('eaten_at', range.start).lt('eaten_at', range.end).order('eaten_at', { ascending: true }),
    supabase.from('user_nutrition_goal').select('kcal_target, protein_g, carbs_g, fat_g').eq('user_id', userId).maybeSingle(),
  ]);
  if (mealsError) {
    logger.error({ code: mealsError.code }, 'meals.read failed');
    return res.status(500).json({ success: false, code: 'MEALS_READ_FAILED' });
  }
  const list = (meals ?? []) as any[];
  let items: any[] = [];
  if (list.length > 0) {
    const { data } = await supabase.from('meal_items').select(ITEM_COLUMNS).in('meal_id', list.map((m) => m.id));
    items = data ?? [];
  }
  const recipes = await recipeCards(list, typeof req.query.lang === 'string' ? req.query.lang : undefined);
  const withItems = list.map((m) => ({ ...m, items: items.filter((i) => i.meal_id === m.id), recipe: recipes.get(baseKey(m.recipe_key)) ?? null }));
  const totals = {
    kcal: list.reduce((t, m) => t + Number(m.kcal), 0),
    protein_g: roundMacro(list.reduce((t, m) => t + Number(m.protein_g), 0)),
    carbs_g: roundMacro(list.reduce((t, m) => t + Number(m.carbs_g), 0)),
    fat_g: roundMacro(list.reduce((t, m) => t + Number(m.fat_g), 0)),
  };
  const target = goal?.kcal_target ?? null;
  return res.json({
    success: true,
    data: {
      date,
      meals: withItems,
      totals,
      target,
      remaining: target == null ? null : Math.max(0, target - totals.kcal),
      goal: goal ?? null,
    },
  });
});

mealRoutes.post('/', requireTier('kcal'), idempotent('meal_create'), async (req: IdempotentRequest, res: Response) => {
  const userId = req.user!.id;
  const parsed = mealBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  }
  const body = parsed.data;

  let totals: Macros & { kcal_low?: number | null; kcal_high?: number | null };
  let items: GroundedItem[] = [];
  let recipeKey: string | null = null;

  if (body.source === 'recipe') {
    if (!body.recipe_key && !body.recipe_id) return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: ['recipe_key'] });
    const found = await resolveRecipe(userId, body);
    if (!found) return res.status(404).json({ success: false, code: 'RECIPE_NOT_ELIGIBLE', message: 'This recipe has no grounded nutrition yet.' });
    const { recipe, perServing } = found;
    const portion = (PORTIONS as readonly number[]).includes(body.portion) ? body.portion : 1;
    totals = servingFromRecipe(perServing, portion);
    recipeKey = recipe.recipe_key ?? recipe.id;
    items = [
      {
        ...totals,
        confidence: 'high',
        name: recipe.title,
        grams: 1,
        input_amount: portion,
        input_unit: 'serving',
        conversion_source: 'db_serving',
        db_source: 'user',
        db_ref: null,
        inventory_item_id: null,
      },
    ];
  } else {
    try {
      items = await groundItems(body.items, supabase);
    } catch (err) {
      if (err instanceof ItemUnmatched) return res.status(422).json({ success: false, code: 'ITEM_UNMATCHED', message: 'Pick a match for every item.' });
      if (err instanceof GroundingUnavailable) return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
      throw err;
    }
    const t = mealTotal(items);
    totals = { kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g, kcal_low: t.kcal_low, kcal_high: t.kcal_high };
  }

  const householdId = await resolveHouseholdId(userId, supabase);
  const mealRow = {
    user_id: userId,
    household_id: householdId,
    slot: body.slot,
    eaten_at: body.eaten_at ?? new Date().toISOString(),
    kcal: roundKcal(totals.kcal),
    protein_g: totals.protein_g,
    carbs_g: totals.carbs_g,
    fat_g: totals.fat_g,
    kcal_low: totals.kcal_low ?? null,
    kcal_high: totals.kcal_high ?? null,
    source: body.source,
    recipe_key: recipeKey,
  };
  const { data: meal, error: mealError } = await supabase.from('meals').insert(mealRow).select(MEAL_COLUMNS).single();
  if (mealError || !meal) {
    logger.error({ code: mealError?.code }, 'meals.write failed');
    return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
  }
  const itemRows = items.map((i) => ({
    meal_id: meal.id,
    user_id: userId,
    name: i.name,
    grams: i.grams,
    input_amount: i.input_amount,
    input_unit: i.input_unit,
    conversion_source: i.conversion_source,
    confidence: i.confidence,
    db_source: i.db_source,
    db_ref: i.db_ref,
    inventory_item_id: i.inventory_item_id,
    kcal: i.kcal,
    protein_g: i.protein_g,
    carbs_g: i.carbs_g,
    fat_g: i.fat_g,
  }));
  const { data: savedItems, error: itemsError } = await supabase.from('meal_items').insert(itemRows).select(ITEM_COLUMNS);
  if (itemsError) {
    logger.error({ code: itemsError.code }, 'meal_items.write failed');
    await supabase.from('meals').delete().eq('id', meal.id);
    return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
  }
  return commitIdempotent(req, res, 201, { success: true, data: { meal: { ...meal, items: savedItems ?? [] } } });
});

mealRoutes.patch('/:id', requireTier('kcal'), idempotent('meal_update'), async (req: IdempotentRequest, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  if (!UUID_RE.test(id)) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  const parsed = updateBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  }
  const body = parsed.data;

  const { data: meal, error: mealError } = await supabase.from('meals').select(MEAL_COLUMNS).eq('id', id).eq('user_id', userId).maybeSingle();
  if (mealError) {
    logger.error({ code: mealError.code }, 'meals.read failed');
    return res.status(500).json({ success: false, code: 'MEALS_READ_FAILED' });
  }
  if (!meal) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  const { data: stored } = await supabase.from('meal_items').select(ITEM_COLUMNS).eq('meal_id', id);
  const current = (stored ?? []) as any[];
  const isRecipe = meal.source === 'recipe';
  if (isRecipe && body.items !== undefined) return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: ['items'] });
  if (!isRecipe && body.portion !== undefined) return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: ['portion'] });

  const mealPatch: Record<string, unknown> = {};
  if (body.slot !== undefined) mealPatch.slot = body.slot;

  if (isRecipe && body.portion !== undefined) {
    const row = current[0];
    if (!row) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
    const oldPortion = Number(row.input_amount) > 0 ? Number(row.input_amount) : 1;
    // The recipe's own per-serving values when it is still in the library; otherwise the
    // stored figures at the old portion stand in for them (they came from the same place).
    const found = await resolveRecipe(userId, UUID_RE.test(String(meal.recipe_key ?? '')) ? { recipe_id: meal.recipe_key } : { recipe_key: meal.recipe_key });
    const totals = found ? servingFromRecipe(found.perServing, body.portion) : scaleMacros({ kcal: Number(row.kcal), protein_g: Number(row.protein_g), carbs_g: Number(row.carbs_g), fat_g: Number(row.fat_g) }, oldPortion, body.portion);
    const { error } = await supabase.from('meal_items').update({ ...totals, input_amount: body.portion }).eq('id', row.id).eq('meal_id', id);
    if (error) {
      logger.error({ code: error.code }, 'meal_items.update failed');
      return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
    }
    Object.assign(mealPatch, { kcal: roundKcal(totals.kcal), protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g, kcal_low: null, kcal_high: null });
  } else if (!isRecipe && body.items !== undefined) {
    const byId = new Map(current.map((i) => [String(i.id), i]));
    if (body.items.some((i) => !byId.has(i.id)) || new Set(body.items.map((i) => i.id)).size !== body.items.length) {
      return res.status(400).json({ success: false, code: 'INVALID_MEAL', issues: ['items'] });
    }
    const kept: (Macros & { confidence: 'low' | 'med' | 'high' })[] = [];
    for (const next of body.items) {
      const row = byId.get(next.id)!;
      const oldGrams = Number(row.grams);
      const changed = Math.abs(oldGrams - next.grams) > 1e-9;
      const macros = changed ? scaleMacros({ kcal: Number(row.kcal), protein_g: Number(row.protein_g), carbs_g: Number(row.carbs_g), fat_g: Number(row.fat_g) }, oldGrams, next.grams) : { kcal: Number(row.kcal), protein_g: Number(row.protein_g), carbs_g: Number(row.carbs_g), fat_g: Number(row.fat_g) };
      kept.push({ ...macros, confidence: row.confidence ?? 'high' });
      if (!changed) continue;
      // A typed weight replaces whatever unit the row was entered in.
      const { error } = await supabase.from('meal_items').update({ ...macros, grams: next.grams, input_amount: next.grams, input_unit: 'g', conversion_source: null }).eq('id', next.id).eq('meal_id', id);
      if (error) {
        logger.error({ code: error.code }, 'meal_items.update failed');
        return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
      }
    }
    const keepIds = new Set(body.items.map((i) => i.id));
    const dropped = current.filter((i) => !keepIds.has(String(i.id))).map((i) => String(i.id));
    if (dropped.length > 0) {
      const { error } = await supabase.from('meal_items').delete().in('id', dropped).eq('meal_id', id);
      if (error) {
        logger.error({ code: error.code }, 'meal_items.delete failed');
        return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
      }
    }
    const totals = mealTotal(kept);
    Object.assign(mealPatch, { kcal: roundKcal(totals.kcal), protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g, kcal_low: totals.kcal_low, kcal_high: totals.kcal_high });
  }

  const { data: updated, error: updateError } = await supabase.from('meals').update(mealPatch).eq('id', id).eq('user_id', userId).select(MEAL_COLUMNS).single();
  if (updateError || !updated) {
    logger.error({ code: updateError?.code }, 'meals.update failed');
    return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
  }
  const { data: items } = await supabase.from('meal_items').select(ITEM_COLUMNS).eq('meal_id', id);
  const recipes = await recipeCards([updated], typeof req.query.lang === 'string' ? req.query.lang : undefined);
  return commitIdempotent(req, res, 200, { success: true, data: { meal: { ...updated, items: items ?? [], recipe: recipes.get(baseKey(updated.recipe_key)) ?? null } } });
});

mealRoutes.delete('/:id', requireTier('kcal'), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  const { data, error } = await supabase.from('meals').delete().eq('id', id).eq('user_id', userId).select('id');
  if (error) {
    logger.error({ code: error.code }, 'meals.delete failed');
    return res.status(500).json({ success: false, code: 'MEAL_DELETE_FAILED' });
  }
  if (!data || data.length === 0) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
  return res.status(204).end();
});
