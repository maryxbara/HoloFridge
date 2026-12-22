/**
 * The Chef's Table (17 Nov 2026, Mariia): twelve restaurant plates, Premium.
 *
 * Content is static (data/chefsTable.json, EN + UA; other languages fall back
 * to EN until Mariia's translations land). Nothing is invented at run time:
 * - nutrition per serving was summed from USDA SR Legacy rows in Holo's
 *   `products` table, raw weights (each ingredient line names its row);
 * - the budget is read from `product_prices` for the user's country at
 *   request time, only for lines that have a price key; the rest are counted
 *   as unpriced and the total says so.
 */

// The compiled server needs `with { type: 'json' }`; tsconfig.test.json reports it as TS2823 (as in academy/content/v3/load.ts).
// @ts-ignore
import data from './data/chefsTable.json' with { type: 'json' };

export type Loc = { en: string; ua: string } & Record<string, string>;

export interface ChefIngredient {
  key: string;
  grams: number;
  pieces?: number;
  name: Loc;
  usda: string;
  price_key: string | null;
}

export interface ChefPart {
  id: 'base' | 'sauce' | 'garnish';
  minutes: number;
  title: Loc;
  steps: Loc[];
  technique?: { name: Loc; text: Loc };
}

export interface ChefDish {
  id: string;
  n: number;
  category: 'meat' | 'fish' | 'vegetarian' | 'dessert';
  level: 'intermediate' | 'advanced';
  photo: string;
  serves: number;
  minutes: { prep: number; cook: number; total: number };
  title: Loc;
  line: Loc;
  note?: Loc;
  safety?: { text: Loc; source: { title: string; url: string } };
  ingredients: ChefIngredient[];
  parts: ChefPart[];
  plating: Loc[];
  nutrition: { kcal: number; protein_g: number; fat_g: number; carbs_g: number; source: string; counted: number; of: number; basis: Loc };
}

export const CHEFS_TABLE = data as unknown as { version: number; collection: { title: Loc; line: Loc }; dishes: ChefDish[] };

export const pick = (v: Loc | undefined, lang: string): string => (v ? v[lang === 'uk' ? 'ua' : lang] ?? v.en : '');

export function findDish(id: string): ChefDish | null {
  return CHEFS_TABLE.dishes.find((d) => d.id === id) ?? null;
}

/** What the collection list shows to everyone: no steps, no quantities. */
export function cardOf(d: ChefDish, lang: string) {
  return {
    id: d.id,
    n: d.n,
    category: d.category,
    level: d.level,
    photo: d.photo,
    serves: d.serves,
    minutes: d.minutes,
    parts: d.parts.length,
    title: pick(d.title, lang),
    line: pick(d.line, lang),
    kcal: d.nutrition.kcal,
  };
}

export function dishFor(d: ChefDish, lang: string) {
  return {
    ...cardOf(d, lang),
    note: d.note ? pick(d.note, lang) : null,
    safety: d.safety ? { text: pick(d.safety.text, lang), source: d.safety.source } : null,
    ingredients: d.ingredients.map((i) => ({ key: i.key, grams: i.grams, pieces: i.pieces ?? null, name: pick(i.name, lang), usda: i.usda })),
    parts: d.parts.map((p) => ({
      id: p.id,
      minutes: p.minutes,
      title: pick(p.title, lang),
      steps: p.steps.map((s) => pick(s, lang)),
      technique: p.technique ? { name: pick(p.technique.name, lang), text: pick(p.technique.text, lang) } : null,
    })),
    plating: d.plating.map((s) => pick(s, lang)),
    nutrition: { ...d.nutrition, basis: pick(d.nutrition.basis, lang) },
  };
}

export interface PriceRow {
  product_key: string;
  unit_type: 'kg' | 'liter' | 'piece';
  price_minor: number;
  currency_code: string;
}

export interface Budget {
  country: string;
  currency: string;
  /** What the priced lines cost to buy, in minor units. */
  shop_minor: number;
  per_serving_minor: number;
  priced: number;
  of: number;
  source: string;
}

/** kg and litre lines cost their share; a piece line (a bunch, a jar, a bottle) costs one piece, as you buy it. */
export function budgetOf(d: ChefDish, rows: PriceRow[], country: string): Budget | null {
  const byKey = new Map(rows.map((r) => [r.product_key, r]));
  let total = 0;
  let priced = 0;
  let currency: string | null = null;
  for (const i of d.ingredients) {
    const row = i.price_key ? byKey.get(i.price_key) : undefined;
    if (!row) continue;
    currency = currency ?? row.currency_code;
    total += row.unit_type === 'piece' ? row.price_minor * (i.pieces ?? 1) : (row.price_minor * i.grams) / 1000;
    priced++;
  }
  if (!priced || !currency) return null;
  const shop = Math.round(total);
  return {
    country,
    currency,
    shop_minor: shop,
    per_serving_minor: Math.round(shop / d.serves),
    priced,
    of: d.ingredients.length,
    source: 'Holo price book, country averages (product_prices)',
  };
}

export function priceKeys(d: ChefDish): string[] {
  return [...new Set(d.ingredients.map((i) => i.price_key).filter((k): k is string => !!k))];
}
