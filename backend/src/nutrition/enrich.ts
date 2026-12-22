/**
 * Nutrition for products in the fridge: fills empty per-100 values on
 * inventory_items, the same way for every add flow.
 *
 * Per product, in order:
 *   1. a row with any value of its own is never touched (what the user typed,
 *      a scanned pack, an earlier lookup); the database trigger flags values
 *      that look wrong, nothing here replaces them
 *   2. the databases by the name as typed, then by a cleaned name
 *      (nutrition/ground.ts: cache, FatSecret, catalog, Holo product base),
 *      each hit checked by `matchProblem`
 *        -> nutrition_source 'database'; 'estimated' when the only hit is a
 *           fuzzy pick among branded packs
 *   3. Premium with AI allowed and budget left (Mariia, 20 Oct 2026): the
 *      model names the product in English and the closest everyday food; the
 *      databases are asked again with those names
 *        -> 'database' for the same product, 'estimated' for the closest food
 *           or a branded pack, either only when it roughly agrees with the
 *           model's own per-100 figure
 *      otherwise that figure, when it passes the Atwater check with the
 *      database trigger's fibre allowance (kcalAgreesWithMacros); during a
 *      provider outage too
 *        -> 'estimated', ref 'model'
 *   4. nothing reliable -> 'unavailable' with no values, asked again after
 *      UNAVAILABLE_RETRY_DAYS; a name the model calls ambiguous ends here
 *      too, so no precise number is ever invented for it
 *
 * A provider outage is not "unavailable": the row is left as it was and the
 * next request asks again.
 *
 * Values are per 100 g, or per 100 ml for products sold by volume (the
 * databases report drinks per 100 ml).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import { INVENTORY_NUTRITION_MAX_ITEMS, type InventoryNutritionOutput } from '../ai/schemas/inventoryNutrition.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { logger } from '../utils/logger.js';
import { checkAiCostCap, getUserPlan, planCanUsePaidAi } from '../utils/userTier.js';
import { cleanIngredientName } from './backfill.js';
import { fatsecretConfigured } from './config.js';
import { ground, normalizeName } from './ground.js';
import type { GroundOutcome, GroundRequest, GroundedFood } from './types.js';

export const ENRICH_MAX_IDS = INVENTORY_NUTRITION_MAX_ITEMS;
export const UNAVAILABLE_RETRY_DAYS = 7;
export const ENRICH_FEATURE_KEY = 'inventory.nutrition';
const LOOKUP_CONCURRENCY = 4;

export const INVENTORY_NUTRITION_COLUMNS =
  'id, user_id, name, category, calories_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, nutrition_source, nutrition_ref, nutrition_checked_at, nutrition_flags';

export interface InventoryNutritionRow {
  id: string;
  user_id: string;
  name: string;
  category?: string | null;
  calories_per_100g: number | string | null;
  protein_per_100g: number | string | null;
  carbs_per_100g: number | string | null;
  fat_per_100g: number | string | null;
  nutrition_source: string | null;
  nutrition_ref: string | null;
  nutrition_checked_at: string | null;
  nutrition_flags?: string[] | null;
}

export interface Per100Values {
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
}

export type EnrichDecision =
  | { kind: 'kept' }
  | { kind: 'too_soon' }
  | { kind: 'filled'; source: 'database' | 'estimated'; ref: string; values: Per100Values }
  | { kind: 'unavailable' }
  | { kind: 'retry_later' };

export type EnrichStatus = EnrichDecision['kind'] | 'not_found' | 'changed';

export interface EnrichItemResult {
  id: string;
  status: EnrichStatus;
  item: InventoryNutritionRow | null;
}

type AiCaller = <T>(task: 'inventory_nutrition', payload: AiCallPayload) => Promise<AiCallResult<T>>;

export interface EnrichDeps {
  supabase?: any;
  ground?: (req: GroundRequest) => Promise<GroundOutcome>;
  ai?: AiCaller;
  /** Whether this user's misses may go to the model; Premium + AI consent + budget by default. */
  canUseModel?: (userId: string) => Promise<boolean>;
  now?: () => Date;
}

export function hasAnyValue(row: Pick<InventoryNutritionRow, 'calories_per_100g' | 'protein_per_100g' | 'carbs_per_100g' | 'fat_per_100g'>): boolean {
  return [row.calories_per_100g, row.protein_per_100g, row.carbs_per_100g, row.fat_per_100g].some((v) => v !== null && v !== undefined);
}

/** Whether a row should be looked up now. */
export function needsLookup(row: InventoryNutritionRow, now: Date): EnrichDecision | null {
  if (hasAnyValue(row)) return { kind: 'kept' };
  // The user cleared the values on the Edit screen, which stamps the check
  // time; a manual row without one was mislabelled by an older app version.
  if (row.nutrition_source === 'manual' && row.nutrition_checked_at) return { kind: 'kept' };
  if (row.nutrition_source === 'unavailable' && row.nutrition_checked_at) {
    const age = now.getTime() - new Date(row.nutrition_checked_at).getTime();
    if (Number.isFinite(age) && age < UNAVAILABLE_RETRY_DAYS * 86_400_000) return { kind: 'too_soon' };
  }
  return null;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function valuesFromFood(food: GroundedFood): Per100Values {
  return {
    calories_per_100g: round2(food.kcal_100g),
    protein_per_100g: round2(food.protein_100g),
    carbs_per_100g: round2(food.carbs_100g),
    fat_per_100g: round2(food.fat_100g),
  };
}

export function refForFood(food: GroundedFood): string {
  return `${food.db_source}:${food.db_ref}`.slice(0, 200);
}

/** A miss worth asking again soon rather than recording as "nothing found". */
function transientMiss(outcome: GroundOutcome): boolean {
  if (outcome.status === 'matched') return false;
  if (outcome.reason === 'rate_limited') return true;
  return outcome.reason === 'provider_unavailable' && fatsecretConfigured();
}

// ── Match quality ────────────────────────────────────────────────────────────
// A database hit is a product someone else entered, picked by name. These
// checks turn the ones that cannot be the user's product into misses.

const W = '\\p{L}\\p{N}';
const word = (terms: string) => new RegExp(`(?<![${W}])(?:${terms})(?![${W}])`, 'u');
const stem = (terms: string) => new RegExp(`(?<![${W}])(?:${terms})`, 'u');

/** Foods whose honest value is zero (or close to it). */
const ZERO_FOOD = word(
  'water|salt|vinegar|tea|coffee|espresso|sweetener|stevia|baking soda|diet|zero|вода|сіль|соль|оцет|уксус|чай|кава|кофе|' +
    'vanduo|druska|actas|arbata|kava|woda|sól|ocet|herbata|kawa|wasser|salz|essig|agua|sal|vinagre|acqua|sale|aceto|eau|sel|' +
    'vinaigre|apă|sare|oțet|vatten|vand|vesi|suola|água',
);

const ALCOHOL = stem(
  'wine|beer|lager|ale(?![\\p{L}])|cider|vodka|rum(?![\\p{L}])|whisk|gin(?![\\p{L}])|brandy|cognac|liqueur|tequila|prosecco|champagne|' +
    'vino(?![\\p{L}])|vin(?![\\p{L}])|bier|piwo|alus|vynas|degtin|пиво|вино(?!град)|горілк|водк|коньяк|лікер|ликер|ром(?![\\p{L}])|віскі|виски',
);

/** Produce that is legitimately energy-dense. */
const DENSE_PRODUCE = stem('dried|dehydrated|chips|coconut|avocado|olive|nut|сушен|сухофрукт|кокос|авокадо|олив|горіх|орех|džiovint|kokos|avokad|alyv|riešut');

/** Drinks that are legitimately energy-dense per 100 ml. */
const DENSE_DRINK = stem('smoothie|milkshake|shake|syrup|cocoa|powder|concentrate|protein|сироп|какао|порошок|концентрат|sirup|kakava|milteliai|koncentrat');

const LIGHTER = /light|lite|low[- ]fat|fat[- ]free|reduced[- ]fat|skim|(?<![\d.,])0\s?%|diet|zero|лайт|знежирен|обезжирен|nugriebt|liesa|beztłuszcz|odtłuszcz|mager|fettarm|desnatad|ligera|leggero|allégé|écrémé|degresat|lätt|mager|rasvaton|kevyt|halfvol|magere|magro/u;

const DAIRY_WITH_FAT_LABEL = stem('milk|yog|jogurt|joghurt|kefir|cream|skyr|молок|йогурт|кефір|кефир|вершк|сливк|сметан|ряжанк|pien|grietin|mlek|śmietan|milch|sahne|leche|nata(?![\\p{L}])|latte(?![\\p{L}])|panna(?![\\p{L}])|lait(?![\\p{L}])|crème|yaourt|lapte|iaurt|smântân|mjölk|grädde|mælk|fløde|maito|kerma|melk|leite');

/**
 * kcal against 4/4/9 Atwater, as the database trigger judges it: 25 % or
 * 25 kcal either way, and up to 2 kcal per gram of carbs lower for fibre
 * (dried herbs and spices carry most of their carbs as fibre).
 */
export function kcalAgreesWithMacros(kcal: number, p: number, c: number, f: number): boolean {
  if (kcal > 900 || p + c + f > 100.5) return false;
  const atwater = 4 * p + 4 * c + 9 * f;
  const tolerance = Math.max(25, kcal * 0.25);
  return kcal - atwater <= tolerance && atwater - kcal <= tolerance + 2 * Math.max(c, 0);
}

/**
 * Why a database food cannot stand for the product the user named, or null.
 * The same checks as the database trigger's quality flags, plus a ceiling for
 * fresh produce and soft drinks and the light/full-fat variant check.
 */
export function matchProblem(typedName: string, category: string | null | undefined, food: GroundedFood): string | null {
  const name = normalizeName(typedName);
  const { kcal_100g: kcal, protein_100g: p, carbs_100g: c, fat_100g: f } = food;
  const alcohol = ALCOHOL.test(name);
  if (kcal === 0 && p === 0 && c === 0 && f === 0) return ZERO_FOOD.test(name) ? null : 'zero_placeholder';
  if (alcohol) {
    if (p > 3 || f > 3 || kcal > 400) return 'not_a_drink';
  } else if (!kcalAgreesWithMacros(kcal, p, c, f)) {
    return 'macros_disagree_with_kcal';
  }
  if (category === 'vegetables_fruits' && kcal > 200 && !DENSE_PRODUCE.test(name)) return 'too_dense_for_produce';
  if (category === 'drinks' && !alcohol && kcal > 120 && !DENSE_DRINK.test(name)) return 'too_dense_for_drink';
  if (LIGHTER.test(name) && !LIGHTER.test(normalizeName(food.name))) return 'not_the_light_variant';
  const pct = DAIRY_WITH_FAT_LABEL.test(name) ? name.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/) : null;
  if (pct) {
    const label = Number(pct[1].replace(',', '.'));
    if (label <= 40 && Math.abs(f - label) > Math.max(1.5, label * 0.5)) return 'fat_label_mismatch';
  }
  return null;
}

/** `branded`: a fuzzy pick among packs for a name that may be generic, so an estimate. */
type DbLookup = { kind: 'matched'; food: GroundedFood; branded: boolean } | { kind: 'miss' } | { kind: 'transient' };

function filledFrom(found: Extract<DbLookup, { kind: 'matched' }>, closest = false): EnrichDecision {
  const source = closest || found.branded ? 'estimated' : 'database';
  return { kind: 'filled', source, ref: refForFood(found.food), values: valuesFromFood(found.food) };
}

/**
 * The first usable database food for any of the names. A fuzzy pick among
 * branded packs ('holo_db') only wins when no other source matches any of the
 * names, so "fresh basil" is the catalog's basil rather than some brand's, and
 * it is stored as an estimate: one brand's values for what may be a generic name.
 */
async function lookupNames(
  names: string[],
  groundFn: NonNullable<EnrichDeps['ground']>,
  base: Omit<GroundRequest, 'name'>,
  check: { typedName: string; category?: string | null },
  alreadyTried: readonly string[] = [],
): Promise<DbLookup> {
  let transient = false;
  let branded: GroundedFood | null = null;
  const tried = new Set(alreadyTried.map((n) => normalizeName(n)));
  for (const raw of names) {
    const name = normalizeName(raw ?? '');
    if (name.length < 2 || tried.has(name)) continue;
    tried.add(name);
    const outcome = await groundFn({ ...base, name, barcode: null });
    if (outcome.status === 'matched') {
      if (matchProblem(check.typedName, check.category, outcome.food)) continue;
      if (outcome.via !== 'holo_db') return { kind: 'matched', food: outcome.food, branded: false };
      branded ??= outcome.food;
    } else if (transientMiss(outcome)) {
      transient = true;
    }
  }
  if (branded) return { kind: 'matched', food: branded, branded: true };
  return transient ? { kind: 'transient' } : { kind: 'miss' };
}

export async function defaultCanUseModel(userId: string): Promise<boolean> {
  try {
    const plan = await getUserPlan(userId);
    if (!planCanUsePaidAi(plan)) return false;
    if (!(await hasAiConsent(userId))) return false;
    const cap = await checkAiCostCap(userId, plan);
    return cap.allowed;
  } catch {
    return false;
  }
}

export function buildModelPrompt(names: readonly string[]): { system: string; user: string } {
  return {
    system:
      'You identify grocery products from the names people give them in a fridge app; return JSON matching the schema. ' +
      'Names may be in any language. One item per numbered name, same idx. ' +
      'identifiable: true only when the name says which food it is; false for vague names (sauce, snack, food, leftovers, mix), ' +
      'a bare brand, several foods in one name, or something that is not food. ' +
      'name_en: the same product in plain English with its state (frozen, dried, canned, smoked, cooked), no brand. ' +
      'name_generic: the closest everyday food a nutrition database surely lists, 1-3 English words. ' +
      'basis: ml for drinks and liquids sold by volume, else g. ' +
      'per_100: typical values per 100 g or 100 ml of the product as sold, used only when no database lists it; ' +
      'all zeros when identifiable is false.',
    user: names.map((name, idx) => `${idx}: ${name.replace(/\s+/g, ' ').slice(0, 80)}`).join('\n'),
  };
}

/** The model's per-100 figure, when it can be real food. */
export function plausibleModelValues(p: InventoryNutritionOutput['items'][number]['per_100']): Per100Values | null {
  const values = [p.kcal, p.protein_g, p.carbs_g, p.fat_g];
  if (values.some((v) => !Number.isFinite(v) || v < 0) || values.every((v) => v === 0)) return null;
  if (!kcalAgreesWithMacros(p.kcal, p.protein_g, p.carbs_g, p.fat_g)) return null;
  return {
    calories_per_100g: round2(p.kcal),
    protein_per_100g: round2(p.protein_g),
    carbs_per_100g: round2(p.carbs_g),
    fat_per_100g: round2(p.fat_g),
  };
}

function modelEstimate(
  row: InventoryNutritionRow,
  item: InventoryNutritionOutput['items'][number],
): Extract<EnrichDecision, { kind: 'filled' }> | null {
  const own = plausibleModelValues(item.per_100);
  if (!own) return null;
  const asFood: GroundedFood = {
    db_source: 'catalog',
    db_ref: 'model',
    name: item.name_en,
    brand: null,
    kcal_100g: own.calories_per_100g,
    protein_100g: own.protein_per_100g,
    carbs_100g: own.carbs_per_100g,
    fat_100g: own.fat_per_100g,
    serving_g: null,
    serving_label: null,
    barcode: null,
  };
  if (matchProblem(row.name, row.category, asFood)) return null;
  return { kind: 'filled', source: 'estimated', ref: 'model', values: own };
}

/** Loose agreement: kcal within 25 or 30 %, each macro within 5 g or 50 %. */
export function roughlyAgrees(food: GroundedFood, v: Per100Values): boolean {
  const near = (a: number, b: number, abs: number, rel: number) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(a, b));
  return (
    near(food.kcal_100g, v.calories_per_100g, 25, 0.3) &&
    near(food.protein_100g, v.protein_per_100g, 5, 0.5) &&
    near(food.carbs_100g, v.carbs_per_100g, 5, 0.5) &&
    near(food.fat_100g, v.fat_per_100g, 5, 0.5)
  );
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Decisions for rows that need a lookup. Pure apart from the lookups it is
 * given, so the backfill and the endpoint decide the same way.
 */
export async function decideRows(
  rows: readonly InventoryNutritionRow[],
  ctx: { userId: string; language?: string | null },
  deps: EnrichDeps = {},
): Promise<Map<string, EnrichDecision>> {
  const groundFn = deps.ground ?? ((req: GroundRequest) => ground(req, { supabase: deps.supabase }));
  const base = { userId: ctx.userId, language: ctx.language ?? null, region: null };
  const decisions = new Map<string, EnrichDecision>();

  const lookups = await mapLimit(rows, LOOKUP_CONCURRENCY, (row) =>
    lookupNames([row.name, cleanIngredientName(row.name)], groundFn, base, { typedName: row.name, category: row.category }),
  );

  // A miss during a provider outage may still be resolved by the model's
  // names; when it is not, it is asked again later rather than closed.
  const misses: InventoryNutritionRow[] = [];
  const outage = new Set<string>();
  rows.forEach((row, i) => {
    const found = lookups[i];
    if (found.kind === 'matched') {
      decisions.set(row.id, filledFrom(found));
      return;
    }
    if (found.kind === 'transient') outage.add(row.id);
    misses.push(row);
  });
  const closed = (row: InventoryNutritionRow): EnrichDecision => (outage.has(row.id) ? { kind: 'retry_later' } : { kind: 'unavailable' });

  if (misses.length === 0) return decisions;
  const canUseModel = deps.canUseModel ?? defaultCanUseModel;
  if (!(await canUseModel(ctx.userId))) {
    for (const row of misses) decisions.set(row.id, closed(row));
    return decisions;
  }

  const call = deps.ai ?? (aiCall as AiCaller);
  for (let start = 0; start < misses.length; start += INVENTORY_NUTRITION_MAX_ITEMS) {
    const batch = misses.slice(start, start + INVENTORY_NUTRITION_MAX_ITEMS);
    let answer: InventoryNutritionOutput | null = null;
    try {
      const prompt = buildModelPrompt(batch.map((r) => r.name));
      const result = await call<InventoryNutritionOutput>('inventory_nutrition', {
        ...prompt,
        temperature: 0,
        attribution: { userId: ctx.userId, featureKey: ENRICH_FEATURE_KEY },
      });
      answer = result.data;
    } catch (err) {
      logger.warn({ task: 'inventory_nutrition', code: (err as { code?: string })?.code }, 'inventory nutrition model call failed');
    }
    if (!answer) {
      for (const row of batch) decisions.set(row.id, { kind: 'retry_later' });
      continue;
    }

    const byIdx = new Map(answer.items.map((item) => [item.idx, item]));
    const resolved = await mapLimit(batch.map((_, idx) => idx), LOOKUP_CONCURRENCY, async (idx): Promise<EnrichDecision> => {
      const item = byIdx.get(idx);
      if (!item || !item.identifiable) return { kind: 'unavailable' };
      const row = batch[idx];
      const typed = [row.name, cleanIngredientName(row.name)];
      const check = { typedName: row.name, category: row.category };
      const own = modelEstimate(row, item);
      // A brand's pack or a nearby food stands in for this product only when
      // it agrees with what the product typically is.
      const standsIn = (found: DbLookup): found is Extract<DbLookup, { kind: 'matched' }> =>
        found.kind === 'matched' && (!own || roughlyAgrees(found.food, own.values));
      const same = await lookupNames([item.name_en], groundFn, { ...base, language: 'en' }, check, typed);
      if (same.kind === 'matched' && (!same.branded || standsIn(same))) return filledFrom(same);
      const close = await lookupNames([item.name_generic], groundFn, { ...base, language: 'en' }, check, [...typed, item.name_en]);
      if (standsIn(close)) return filledFrom(close, true);
      if (own) return own;
      if (same.kind === 'transient' || close.kind === 'transient') return { kind: 'retry_later' };
      return { kind: 'unavailable' };
    });
    batch.forEach((row, i) => decisions.set(row.id, resolved[i].kind === 'unavailable' ? closed(row) : resolved[i]));
  }
  return decisions;
}

/**
 * Write one decision. Only a row whose four values are still empty is
 * written, so a value the user saves while the lookup runs always wins.
 * Returns the row as stored, or null when the guard kept it unchanged.
 */
export async function writeDecision(db: any, row: InventoryNutritionRow, decision: EnrichDecision, now: Date): Promise<InventoryNutritionRow | null> {
  let patch: Record<string, unknown>;
  if (decision.kind === 'filled') {
    patch = { ...decision.values, nutrition_source: decision.source, nutrition_ref: decision.ref, nutrition_checked_at: now.toISOString() };
  } else if (decision.kind === 'unavailable') {
    patch = { nutrition_source: 'unavailable', nutrition_ref: null, nutrition_checked_at: now.toISOString() };
  } else {
    return null;
  }
  const { data, error } = await db
    .from('inventory_items')
    .update(patch)
    .eq('id', row.id)
    .eq('user_id', row.user_id)
    .is('calories_per_100g', null)
    .is('protein_per_100g', null)
    .is('carbs_per_100g', null)
    .is('fat_per_100g', null)
    .select(INVENTORY_NUTRITION_COLUMNS);
  if (error) throw error;
  return (data as InventoryNutritionRow[] | null)?.[0] ?? null;
}

/** The endpoint: the caller's own rows only, at most ENRICH_MAX_IDS. */
export async function enrichInventoryItems(
  input: { userId: string; ids: readonly string[]; language?: string | null },
  deps: EnrichDeps = {},
): Promise<EnrichItemResult[]> {
  const db = deps.supabase ?? defaultSupabase;
  const now = (deps.now ?? (() => new Date()))();
  const ids = [...new Set(input.ids)].slice(0, ENRICH_MAX_IDS);
  if (ids.length === 0) return [];

  const { data, error } = await db.from('inventory_items').select(INVENTORY_NUTRITION_COLUMNS).eq('user_id', input.userId).in('id', ids);
  if (error) throw error;
  const rows = new Map(((data as InventoryNutritionRow[] | null) ?? []).map((r) => [r.id, r]));

  const early = new Map<string, EnrichDecision>();
  const toLookUp: InventoryNutritionRow[] = [];
  for (const row of rows.values()) {
    const skip = needsLookup(row, now);
    if (skip) early.set(row.id, skip);
    else toLookUp.push(row);
  }

  const decided = await decideRows(toLookUp, { userId: input.userId, language: input.language }, deps);

  const results: EnrichItemResult[] = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (!row) {
      results.push({ id, status: 'not_found', item: null });
      continue;
    }
    const decision = early.get(id) ?? decided.get(id) ?? { kind: 'retry_later' as const };
    if (decision.kind !== 'filled' && decision.kind !== 'unavailable') {
      results.push({ id, status: decision.kind, item: row });
      continue;
    }
    const written = await writeDecision(db, row, decision, now);
    if (written) {
      results.push({ id, status: decision.kind, item: written });
    } else {
      const { data: current } = await db.from('inventory_items').select(INVENTORY_NUTRITION_COLUMNS).eq('id', id).eq('user_id', input.userId).maybeSingle();
      results.push({ id, status: 'changed', item: (current as InventoryNutritionRow | null) ?? row });
    }
  }

  const counts = results.reduce<Record<string, number>>((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
  logger.info({ counts }, 'inventory nutrition enriched');
  return results;
}
