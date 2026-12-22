/**
 * When a product fact can become an L1, L2 or L3 question (spec 7 and 15.1,
 * decisions 1 and 10). Pure functions over product_facts rows, shared by the
 * content check and the generators.
 */
import type { ProductFactKey, ProductFactSource } from '../types.js';
import { EVERYDAY, LINK_IS_OTHER_FOOD, PART_OF, WHOLE, type Use } from './everyday.js';

export interface FactRow {
  product_key: string;
  fact_key: ProductFactKey;
  value_json: Record<string, unknown>;
  source: ProductFactSource;
  source_ref: string;
}

export type Facts = Partial<Record<ProductFactKey, FactRow>>;

export function groupFacts(rows: readonly FactRow[]): Map<string, Facts> {
  const out = new Map<string, Facts>();
  for (const r of rows) {
    const facts = out.get(r.product_key) ?? {};
    facts[r.fact_key] = r;
    out.set(r.product_key, facts);
  }
  return out;
}

export type Level = 'easy' | 'medium' | 'hard' | 'pro';
export type Rejected<R extends string> = { ok: false; reason: R };

// ── L1 · fridge or counter ──────────────────────────────────────────────────

/** Storage differs by country (spec 7, L1): shell eggs, butter. FoodKeeper ids. */
export const STORAGE_AMBIGUOUS: Readonly<Record<number, string>> = { 1: 'butter', 21: 'eggs' };

export type L1Answer = 'fridge' | 'counter' | 'freezer';
export type L1Reason = 'no_storage_place' | 'either' | 'ambiguous' | 'freezer_below_medium';

const foodkeeperId = (ref: string) => Number(/^foodkeeper:v\d+:(\d+)$/.exec(ref)?.[1] ?? NaN);

/** Pantry counts as Counter; Freezer is an answer from Medium up. */
export function l1(facts: Facts, level: Level): { ok: true; answer: L1Answer; source_ref: string; hasNote: boolean } | Rejected<L1Reason> {
  const row = facts.storage_place;
  if (!row) return { ok: false, reason: 'no_storage_place' };
  if (foodkeeperId(row.source_ref) in STORAGE_AMBIGUOUS) return { ok: false, reason: 'ambiguous' };
  const place = row.value_json.place;
  if (place === 'either') return { ok: false, reason: 'either' };
  if (place === 'freezer' && level === 'easy') return { ok: false, reason: 'freezer_below_medium' };
  const answer: L1Answer = place === 'pantry' ? 'counter' : (place as 'fridge' | 'freezer');
  return { ok: true, answer, source_ref: row.source_ref, hasNote: Boolean(facts.storage_note) };
}

// ── L2 · guess the shelf life ───────────────────────────────────────────────

/**
 * academy.shelf.bucket_*, shortest first; a FoodKeeper range is asked only
 * when it is one of these exactly. 2–3 days, 3–5 days, 1–2 weeks, 2–3 weeks
 * and 6 months approved 9 Nov (L2 was 35 questions on the spec set).
 */
export const L2_BUCKETS = [
  { id: 'd1', min: 1, max: 1 },
  { id: 'd1_2', min: 1, max: 2 },
  { id: 'd2_3', min: 2, max: 3 },
  { id: 'd3_4', min: 3, max: 4 },
  { id: 'd3_5', min: 3, max: 5 },
  { id: 'd7', min: 7, max: 7 },
  { id: 'w1_2', min: 7, max: 14 },
  { id: 'w2', min: 14, max: 14 },
  { id: 'w2_3', min: 14, max: 21 },
  { id: 'm1', min: 30, max: 30 },
  { id: 'm3', min: 90, max: 90 },
  { id: 'm6', min: 180, max: 180 },
] as const;
export type L2Bucket = (typeof L2_BUCKETS)[number]['id'];
export type L2Reason = 'no_fridge_window' | 'not_a_range' | 'tip_changes_meaning' | 'no_bucket';

export function l2(facts: Facts): { ok: true; bucket: L2Bucket; distractors: L2Bucket[]; source_ref: string } | Rejected<L2Reason> {
  const row = facts.shelf_fridge;
  if (!row) return { ok: false, reason: 'no_fridge_window' };
  const v = row.value_json;
  if (v.status !== 'range') return { ok: false, reason: 'not_a_range' };
  if (v.qualified) return { ok: false, reason: 'tip_changes_meaning' };
  const i = L2_BUCKETS.findIndex((b) => b.min === v.min_days && b.max === v.max_days);
  if (i < 0) return { ok: false, reason: 'no_bucket' };
  // Buckets overlap (3–4 and 3–5 days), so each wrong option must also stay clear of the ones already picked.
  const apart = (a: (typeof L2_BUCKETS)[number], b: (typeof L2_BUCKETS)[number]) => a.max < b.min || a.min > b.max;
  const picked: (typeof L2_BUCKETS)[number][] = [];
  for (const { b } of L2_BUCKETS.map((b, j) => ({ b, d: Math.abs(j - i) })).sort((a, z) => a.d - z.d)) {
    if (picked.length < 3 && apart(b, L2_BUCKETS[i]) && picked.every((p) => apart(p, b))) picked.push(b);
  }
  return { ok: true, bucket: L2_BUCKETS[i].id, distractors: picked.map((b) => b.id), source_ref: row.source_ref };
}

// ── L3 · which has more {nutrient}? ─────────────────────────────────────────

export const L3_NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs', 'fibre', 'sugars'] as const;
export type Nutrient = (typeof L3_NUTRIENTS)[number];

export interface L3Product {
  product_key: string;
  fdc_id: number;
  group: string;
  use: Use;
  values: Record<Nutrient, number | null>;
}

/** FDC categories (slugged) never compared: not home-kitchen food (approved 9 Nov). */
export const L3_EXCLUDED_GROUPS: ReadonlySet<string> = new Set([
  'american_indian_alaska_native_foods',
  'baby_foods',
  'fast_foods',
  'restaurant_foods',
  'meals_entrees_and_side_dishes',
  'snacks',
]);

/** FDC files these under American Indian/Alaska Native foods; they are ordinary fruit (approved 9 Nov). */
const GROUP_OVERRIDE: Readonly<Record<string, string>> = { blueberries: 'fruits_and_fruit_juices' };

/** Distinct users whose fridge must hold a product for it to count as common. */
export const L3_COMMON_MIN_FRIDGES = 3;

/** The everyday allowlist plus products in at least 3 users' fridges. */
export function commonKeys(fridgesByKey: ReadonlyMap<string, number>): Set<string> {
  const out = new Set(Object.keys(EVERYDAY));
  for (const [key, n] of fridgesByKey) if (n >= L3_COMMON_MIN_FRIDGES) out.add(key);
  return out;
}

export type L3ProductReason =
  | 'no_fdc_link'
  | 'not_plain'
  | 'no_compare_group'
  | 'excluded_group'
  | 'not_common'
  | 'link_is_other_food'
  | 'no_use';

/**
 * Only plain FDC links take part (approved 9 Nov): the food the name means,
 * with no form word. `common` comes from commonKeys; a common product still
 * needs a use from everyday.ts.
 */
export function l3Product(productKey: string, facts: Facts, common: ReadonlySet<string>): { ok: true; product: L3Product } | Rejected<L3ProductReason> {
  const ref = facts.fdc_ref;
  if (!ref) return { ok: false, reason: 'no_fdc_link' };
  if (ref.value_json.plain !== true) return { ok: false, reason: 'not_plain' };
  const group = GROUP_OVERRIDE[productKey] ?? facts.compare_group?.value_json.group;
  if (typeof group !== 'string' || !group) return { ok: false, reason: 'no_compare_group' };
  if (L3_EXCLUDED_GROUPS.has(group)) return { ok: false, reason: 'excluded_group' };
  if (!common.has(productKey)) return { ok: false, reason: 'not_common' };
  if (productKey in LINK_IS_OTHER_FOOD) return { ok: false, reason: 'link_is_other_food' };
  const use = EVERYDAY[productKey];
  if (!use) return { ok: false, reason: 'no_use' };
  const per = (ref.value_json.per_100g ?? {}) as Record<string, number | null>;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return {
    ok: true,
    product: {
      product_key: productKey,
      fdc_id: Number(ref.value_json.fdc_id),
      group,
      use,
      values: {
        kcal: num(per.kcal),
        protein: num(per.protein_g),
        fat: num(per.fat_g),
        carbs: num(per.carbs_g),
        fibre: num(facts.fibre?.value_json.g_per_100g),
        sugars: num(facts.sugars?.value_json.g_per_100g),
      },
    },
  };
}

export type L3Wording = { key: 'academy.compare.pct' | 'academy.compare.almost' | 'academy.compare.times'; n: number };

/**
 * Decision 10: "N % more" below 2×, "N times" within 0.05 of N, "almost N
 * times" within 0.15 below N. Anything else has no honest wording.
 */
export function l3Wording(ratio: number): L3Wording | null {
  const n = Math.round(ratio);
  if (n >= 2 && Math.abs(ratio - n) <= 0.05) return { key: 'academy.compare.times', n };
  if (ratio < 2) return { key: 'academy.compare.pct', n: Math.floor((ratio - 1) * 100 + 1e-9) };
  const up = Math.ceil(ratio);
  if (up - ratio <= 0.15) return { key: 'academy.compare.almost', n: up };
  return null;
}

export type L3PairReason = 'same_food' | 'different_use' | 'part_of_other_food' | 'missing_value' | 'zero_value' | 'difference_too_small' | 'no_wording';

/** Same group and use; at least 30 % and 1 g (20 kcal) apart, so the answer is clear. */
export function l3Pair(a: L3Product, b: L3Product, nutrient: Nutrient):
  | { ok: true; more: string; ratio: number; wording: L3Wording }
  | Rejected<L3PairReason> {
  if (a.fdc_id === b.fdc_id) return { ok: false, reason: 'same_food' };
  if (a.use !== b.use) return { ok: false, reason: 'different_use' };
  const part = PART_OF[a.product_key] ?? PART_OF[b.product_key];
  const family = (k: string) => PART_OF[k] ?? WHOLE[k];
  if (part && family(a.product_key) !== family(b.product_key)) return { ok: false, reason: 'part_of_other_food' };
  const x = a.values[nutrient];
  const y = b.values[nutrient];
  if (x === null || y === null) return { ok: false, reason: 'missing_value' };
  const [hi, lo, more] = x >= y ? [x, y, a.product_key] : [y, x, b.product_key];
  if (lo <= 0) return { ok: false, reason: 'zero_value' };
  const minGap = nutrient === 'kcal' ? 20 : 1;
  const ratio = hi / lo;
  if (ratio < 1.3 || hi - lo < minGap) return { ok: false, reason: 'difference_too_small' };
  const wording = l3Wording(ratio);
  if (!wording) return { ok: false, reason: 'no_wording' };
  return { ok: true, more, ratio, wording };
}
