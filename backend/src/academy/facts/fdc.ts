/**
 * USDA FoodData Central (SR Legacy 2018-04, Foundation 2026-04 and 2026-10,
 * public domain) → product_facts rows: fdc_ref, fibre, sugars, compare_group.
 *
 * A catalog row's kcal/protein/fat/carbs were copied from one USDA food, so the
 * link back is exact:
 *   1. the FDC id named for that row in
 *      supabase/migrations/20261020150000_ingredient_catalog_usda_fill.sql,
 *      when the row still holds that food's values (the fill skipped rows
 *      that already had values), or
 *   2. the FDC foods whose four values equal the row's, kept only when every
 *      word of the row's name (or of one of its English search aliases) is in
 *      the FDC description.
 * Several survivors with the same fibre and sugars, or the same food in two
 * datasets, resolve to the plainest one (SR Legacy, newest release, shortest
 * description). Anything else is left out: no source, no fact.
 *
 * `plain` is false when the FDC description adds a form the catalog name does
 * not have (fat free, topping, sun-dried, cooked, ...): the numbers are true
 * for that FDC food, but not for the product a user means by the name.
 */
import type { FactRowDraft } from './foodkeeper.js';

export const FDC_SOURCE = 'usda_fdc';

export interface FdcFood {
  id: number;
  description: string;
  category: string | null;
  dataset: 'sr_legacy' | 'foundation';
  release: string;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  fibre: number | null;
  sugars: number | null;
}

export interface CatalogEntry {
  canonical_key: string;
  name_en: string;
  search_en: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
}

export type FdcMatch = 'explicit' | 'unique' | 'tied_same_values' | 'same_food_two_datasets';
export type FdcMiss =
  | 'no_values'
  | 'explicit_not_in_fdc'
  | 'no_value_match'
  | 'name_mismatch'
  | 'ambiguous';

const NUTRIENT = { kcal: ['208'], protein: ['203'], fat: ['204'], carbs: ['205'], fibre: ['291'], sugars: ['269', '269.3'] };

export function parseFdc(json: unknown, dataset: FdcFood['dataset'], release: string): FdcFood[] {
  const list = (json as Record<string, unknown[]>)[dataset === 'sr_legacy' ? 'SRLegacyFoods' : 'FoundationFoods'] ?? [];
  const out: FdcFood[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as {
      fdcId: number;
      description: string;
      foodCategory?: { description?: string } | null;
      foodNutrients?: ({ amount?: number | null; nutrient?: { number?: string } | null } | null)[] | null;
    };
    const amounts = new Map<string, number>();
    for (const n of f.foodNutrients ?? []) {
      const num = n?.nutrient?.number;
      if (num && typeof n?.amount === 'number' && !amounts.has(num)) amounts.set(num, n.amount);
    }
    const pick = (nums: string[]) => nums.map((n) => amounts.get(n)).find((v) => v !== undefined) ?? null;
    out.push({
      id: f.fdcId,
      description: String(f.description ?? '').trim(),
      category: f.foodCategory?.description?.trim() || null,
      dataset,
      release,
      kcal: pick(NUTRIENT.kcal),
      protein: pick(NUTRIENT.protein),
      fat: pick(NUTRIENT.fat),
      carbs: pick(NUTRIENT.carbs),
      fibre: pick(NUTRIENT.fibre),
      sugars: pick(NUTRIENT.sugars),
    });
  }
  return out;
}

/** `('amaranth', 371, …), -- FDC 170682: Amaranth grain, uncooked` → amaranth → 170682 */
export function explicitFdcIds(sql: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of sql.matchAll(/\('(\w+)',[^)]*\),?\s*-- FDC (\d+):/g)) out.set(m[1], Number(m[2]));
  return out;
}

/**
 * The fill migration copied full-precision API values (13.56); the bulk files
 * publish three significant figures (13.6).
 */
export function sameAt3Figures(precise: number | null, published: number | null): boolean {
  if (precise === null || published === null) return false;
  const p = Number(precise);
  const tolerance = published === 0 ? 0.005 : 0.5 * 10 ** (Math.floor(Math.log10(Math.abs(published))) - 2);
  return Math.abs(p - published) <= tolerance + 1e-9;
}

const valueKey = (v: (number | null)[]) => (v.some((x) => x === null) ? null : v.map((x) => (x as number).toFixed(2)).join('|'));

export function buildIndex(foods: readonly FdcFood[]) {
  const byValues = new Map<string, FdcFood[]>();
  const byId = new Map<number, FdcFood[]>();
  for (const f of foods) {
    const k = valueKey([f.kcal, f.protein, f.fat, f.carbs]);
    if (k) byValues.set(k, [...(byValues.get(k) ?? []), f]);
    byId.set(f.id, [...(byId.get(f.id) ?? []), f]);
  }
  return { byValues, byId };
}

/** berry/berries and cookie/cookies share one stem ("berri", "cooki"). */
function singular(t: string): string {
  if (t.endsWith('ies') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('ie') && t.length > 4) return t.slice(0, -1);
  if (t.endsWith('y') && t.length > 3) return `${t.slice(0, -1)}i`;
  if (t.endsWith('oes') && t.length > 5) return t.slice(0, -2);
  if (/(ches|shes|sses|xes)$/.test(t)) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss') && t.length > 3) return t.slice(0, -1);
  return t;
}

export function words(s: string): Set<string> {
  const plain = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return new Set((plain.match(/[a-z]+/g) ?? []).filter((t) => t.length >= 3).map(singular));
}

/** Every word of `name` appears in `description` (a 4+ letter word may sit inside a longer one). */
export function nameCovers(name: string, description: string): boolean {
  const a = words(name);
  const b = [...words(description)];
  return a.size > 0 && [...a].every((x) => b.some((y) => x === y || (x.length >= 4 && y.includes(x))));
}

const plainest = (a: FdcFood, b: FdcFood) =>
  Number(a.dataset !== 'sr_legacy') - Number(b.dataset !== 'sr_legacy') ||
  b.release.localeCompare(a.release) ||
  a.description.length - b.description.length ||
  a.id - b.id;

export function matchCatalog(
  entry: CatalogEntry,
  index: ReturnType<typeof buildIndex>,
  explicit: ReadonlyMap<string, number>,
): { food: FdcFood; match: FdcMatch } | { miss: FdcMiss } {
  const values = valueKey([entry.kcal_per_100g, entry.protein_per_100g, entry.fat_per_100g, entry.carbs_per_100g].map((v) => (v === null ? null : Number(v))));
  const explicitId = explicit.get(entry.canonical_key);
  if (explicitId !== undefined) {
    const candidates = index.byId.get(explicitId) ?? [];
    if (!candidates.length) return { miss: 'explicit_not_in_fdc' };
    const own = [entry.kcal_per_100g, entry.protein_per_100g, entry.fat_per_100g, entry.carbs_per_100g];
    const same = candidates.filter((f) => [f.kcal, f.protein, f.fat, f.carbs].every((v, i) => sameAt3Figures(own[i], v)));
    if (same.length) return { food: [...same].sort(plainest)[0], match: 'explicit' };
  }
  if (!values) return { miss: 'no_values' };
  const hits = index.byValues.get(values) ?? [];
  if (!hits.length) return { miss: 'no_value_match' };
  const names = [entry.name_en, ...(entry.search_en ?? '').split('|')].map((n) => n.trim()).filter(Boolean);
  const named = hits.filter((f) => names.some((n) => nameCovers(n, f.description)));
  if (!named.length) return { miss: 'name_mismatch' };
  if (named.length === 1) return { food: named[0], match: 'unique' };
  const sorted = [...named].sort(plainest);
  if (new Set(named.map((f) => `${f.fibre}|${f.sugars}`)).size === 1) return { food: sorted[0], match: 'tied_same_values' };
  if (new Set(named.map((f) => f.description.toLowerCase())).size === 1) return { food: sorted[0], match: 'same_food_two_datasets' };
  return { miss: 'ambiguous' };
}

/** Words that change what the food is. Parenthesised notes are ignored. */
export const FORM_WORDS = [
  'topping', 'roll', 'fat free', 'nonfat', 'low fat', 'lowfat', 'reduced fat', 'reduced sugar', 'reduced calorie',
  'low calorie', 'lite', 'low sodium', 'sugar free', 'diet', 'dried', 'dehydrated', 'powder', 'concentrate',
  'prepared', 'cooked', 'roasted', 'fried', 'baked', 'boiled', 'steamed', 'braised', 'grilled', 'broiled',
  'microwaved', 'stewed', 'simmered', 'canned', 'frozen', 'smoked', 'breaded', 'battered', 'sliced',
  'prepackaged', 'imitation', 'substitute', 'sweetened', 'mix',
] as const;

export function formWords(name: string, description: string): string[] {
  const desc = ` ${description.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z]+/g, ' ')} `;
  const own = [...words(name)];
  const samePrefix = (a: string, b: string) => {
    const n = Math.min(5, a.length, b.length);
    return a.slice(0, n) === b.slice(0, n);
  };
  return FORM_WORDS.filter((w) => desc.includes(` ${w} `) && !own.some((t) => samePrefix(t, w.split(' ')[0])));
}

export function slug(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

/** Catalog rows whose FDC food is one variety of what the name means, with no form word to show it. */
export const NOT_PLAIN: Readonly<Record<string, string>> = {
  cookie: 'gingersnaps',
};

export function fdcFacts(entry: CatalogEntry, food: FdcFood, match: FdcMatch): FactRowDraft[] {
  const form = formWords(entry.name_en, food.description);
  const plain = form.length === 0 && !(entry.canonical_key in NOT_PLAIN);
  const base = { product_key: entry.canonical_key, source: FDC_SOURCE as typeof FDC_SOURCE, source_ref: `fdc:${food.id}` };
  const ref = { fdc_id: food.id, dataset: food.dataset, release: food.release, plain };
  const out: FactRowDraft[] = [
    {
      ...base,
      fact_key: 'fdc_ref',
      value_json: {
        ...ref,
        description: food.description,
        per_100g: { kcal: food.kcal, protein_g: food.protein, fat_g: food.fat, carbs_g: food.carbs },
        form_words: form,
        match,
      },
    },
  ];
  if (food.fibre !== null) out.push({ ...base, fact_key: 'fibre', value_json: { ...ref, g_per_100g: food.fibre } });
  if (food.sugars !== null) out.push({ ...base, fact_key: 'sugars', value_json: { ...ref, g_per_100g: food.sugars } });
  if (food.category) {
    out.push({ ...base, fact_key: 'compare_group', value_json: { ...ref, group: slug(food.category), fdc_category: food.category } });
  }
  return out;
}
