/**
 * Product Search Service
 *
 * Per-100g nutrition lookup against the full `products` database (Open Food
 * Facts + USDA FDC generic foods), plus the ranking that merges curated local
 * suggestions with ingredient-catalog results for the "Add manually" grid.
 *
 * Ingredient search itself lives in `ingredientSearchService`: `products` holds
 * English-only food-science descriptors, which is what nutrition needs and the
 * opposite of what a person picking food out of their fridge needs.
 */

import { getI18n } from 'react-i18next';
import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import type { ProductSuggestion } from '@/data/manualAddSuggestions';
import { detectProduct } from '@/utils/productDetection';
import { searchProductBase, type BaseProduct } from './productBaseSearchService';

export interface RemoteProduct {
  id: string;
  name: string;
  category: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  source: 'off' | 'usda' | 'internal';
}

/** Same normalization as the curated local search (lowercase + strip diacritics). */
function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Query the full products table on the server. Returns [] on any failure
 * (offline, server down) so callers can fall back to local results only.
 */
export async function searchProductsRemote(
  query: string,
  limit: number = 30,
): Promise<RemoteProduct[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    const response = await apiClient.get<{ products: RemoteProduct[]; count: number }>(
      `/api/products/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      useAuthStore.getState().session?.access_token,
    );
    if (!response.success || !response.data) return [];
    return response.data.products ?? [];
  } catch {
    return [];
  }
}

// Localizing a database row by translating its comma-separated segments —
// `exactLocalizedName` / `localizeCatalogTitle` / `englishSearchFallback` /
// `formatProductTitle` — used to live here. That is what produced "Lapte,
// Filled, Fluid" and "Praz, (Bulb and Lower Leaf-portion)", and what made a
// Romanian "lau" reach leeks via the German "Lauch". Ingredient names now come
// already translated from `ingredient_catalog`; see `ingredientSearchService`.
// What remains in this module is the nutrition lookup, which still queries the
// `products` table by canonical English name.

/**
 * The name to show for a search result, in the current app language.
 *
 * Curated entries carry a real i18n key and resolve through it. Rows from
 * `ingredient_catalog` arrive with their translation already chosen by the
 * server and carry it in `localizedName`.
 */
export function productDisplayName(
  product: ProductSuggestion,
  translate: (key: string, fallback: string) => string,
): string {
  if (product.localizedName) return product.localizedName;
  return translate(product.nameKey, product.defaultName);
}

export interface NutritionPer100g {
  kcal: number;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

/**
 * Name qualifiers that mark a processed or atypical variant of a product.
 * A generic query like "Tomatoes" must not match "Tomatoes, sun-dried"
 * (258 kcal/100g vs 18 for fresh) and "Milk" must not match "Milk, sheep,
 * fluid" — such candidates are disqualified unless the query itself contains
 * the keyword (e.g. the user's product is literally "Dried apricots").
 */
const PROCESSED_NAME_KEYWORDS = [
  'dried', 'dehydrated', 'canned', 'cooked', 'stewed', 'crushed', 'pickled',
  'candied', 'sweetened', 'juice', 'paste', 'sauce', 'powder', 'concentrate',
  'fried', 'smoked', 'roasted', 'breaded', 'glazed', 'deli', 'rotisserie',
  'sauteed', 'frozen', 'imitation', 'shake', 'shakes', 'bar', 'bars',
  'chocolate', 'fast food', 'sheep', 'goat', 'buffalo', 'egg yolk',
  'egg white', 'nectar', 'orange peel', 'lemon peel', 'lemon grass',
  'seeds', 'sprouted', 'flour', 'minced', 'toasted',
];

const hasKeyword = (text: string, keyword: string): boolean =>
  new RegExp(`\\b${keyword}\\b`).test(text);

/**
 * Household product names that differ from the database's (USDA) naming, so a
 * prefix search can never find them: "Bell Peppers" is stored as "Peppers,
 * sweet, red, raw", "Salmon" as "Fish, salmon, …". The alias query is tried
 * first; the product's own name stays as a fallback attempt.
 */
const NAME_ALIASES: Array<{ match: string; query: string; exact?: boolean }> = [
  { match: 'bell pepper', query: 'peppers, sweet' },
  { match: 'kiwi', query: 'kiwifruit' },
  { match: 'zucchini', query: 'squash, summer, zucchini' },
  { match: 'green onion', query: 'onions, spring' },
  { match: 'spring onion', query: 'onions, spring' },
  { match: 'scallion', query: 'onions, spring' },
  { match: 'red onion', query: 'onions, red' },
  { match: 'salmon', query: 'fish, salmon' },
  { match: 'tuna', query: 'fish, tuna' },
  { match: 'cod', query: 'fish, cod' },
  { match: 'shrimp', query: 'crustaceans, shrimp' },
  { match: 'ground beef', query: 'beef, ground' },
  { match: 'minced beef', query: 'beef, ground' },
  { match: 'chicken breast', query: 'chicken, broilers or fryers, breast' },
  { match: 'chicken thigh', query: 'chicken, broilers or fryers, thigh' },
  { match: 'chia', query: 'seeds, chia seeds, dried' },
  { match: 'flax seed', query: 'seeds, flaxseed' },
  { match: 'flaxseed', query: 'seeds, flaxseed' },
  { match: 'sesame seed', query: 'seeds, sesame seeds, whole, dried' },
  { match: 'sunflower seed', query: 'seeds, sunflower seed kernels, dried' },
  { match: 'pumpkin seed', query: 'seeds, pumpkin and squash seed kernels, dried' },
  { match: 'walnut', query: 'nuts, walnuts' },
  // Exact so "Oat milk" never resolves to oatmeal nutrition.
  { match: 'oats', query: 'cereals, oats, regular and quick', exact: true },
  // Exact so compound names ("Coconut Water", "Sugar snap peas") keep their own lookup.
  { match: 'water', query: 'water, bottled, generic', exact: true },
  { match: 'sugar', query: 'sugars, granulated', exact: true },
  // Spices: USDA stores them as "Spices, …" which a prefix search can't reach,
  // and plain queries land on pastries ("Cinnamon buns") instead.
  { match: 'cinnamon', query: 'spices, cinnamon, ground' },
  { match: 'black pepper', query: 'spices, pepper, black' },
  { match: 'cumin', query: 'spices, cumin seed' },
  { match: 'turmeric', query: 'spices, turmeric, ground' },
  { match: 'cardamom', query: 'spices, cardamom' },
  { match: 'curry powder', query: 'spices, curry powder' },
  { match: 'cilantro', query: 'coriander' },
  // Oils, dairy, grains, legumes.
  { match: 'olive oil', query: 'oil, olive' },
  { match: 'coconut oil', query: 'oil, coconut' },
  { match: 'sunflower oil', query: 'oil, sunflower' },
  { match: 'sesame oil', query: 'oil, sesame' },
  { match: 'coconut milk', query: 'nuts, coconut milk, raw' },
  { match: 'whole milk', query: 'milk, whole' },
  { match: 'greek yogurt', query: 'yogurt greek' },
  { match: 'egg white', query: 'egg, white, raw, fresh' },
  { match: 'brie', query: 'cheese, brie' },
  { match: 'mozzarella', query: 'cheese, mozzarella, whole milk' },
  { match: 'cheddar', query: 'cheese, cheddar' },
  { match: 'feta', query: 'cheese, feta' },
  { match: 'cottage cheese', query: 'cheese, cottage, creamed, large or small curd' },
  { match: 'basmati rice', query: 'rice, white, long-grain, regular, raw, enriched' },
  { match: 'white rice', query: 'rice, white, long-grain, regular, raw, enriched' },
  { match: 'rye bread', query: 'bread, rye' },
  { match: 'frozen peas', query: 'peas, green, frozen, unprepared' },
  { match: 'black bean', query: 'beans, black, mature seeds, raw' },
  { match: 'black tea', query: 'beverages, tea, black, brewed, prepared with tap water' },
  { match: 'chickpea', query: 'chickpeas (garbanzo beans, bengal gram), mature seeds, raw' },
  { match: 'avocado', query: 'avocados, raw, all commercial varieties' },
  { match: 'paprika', query: 'spices, paprika', exact: true },
  { match: 'coconut', query: 'nuts, coconut meat, raw', exact: true },
  { match: 'bread', query: 'bread, white, commercially prepared', exact: true },
  { match: 'cream', query: 'cream, fluid, heavy whipping', exact: true },
  { match: 'pork', query: 'pork, fresh, loin, whole, separable lean and fat, raw', exact: true },
  { match: 'ham', query: 'ham, sliced, regular', exact: true },
];

interface NutritionLookupAttempt {
  nutrition: NutritionPer100g | null;
  /** True when the match was exact or an unprocessed variant of the product. */
  confident: boolean;
}

async function lookupNutritionOnce(query: string): Promise<NutritionLookupAttempt> {
  const results = await searchProductsRemote(query, 10);
  const normalizedQuery = normalizeForSearch(query);

  // Word boundary required after the query: "Milk" must not match
  // "Milka galette choco", nor "Butter" match "Butterbur".
  const candidates = results.filter((p) => {
    if (p.kcal_per_100g == null) return false;
    const normalizedName = normalizeForSearch(p.name);
    return (
      normalizedName === normalizedQuery ||
      (normalizedName.startsWith(normalizedQuery) &&
        /^\W/.test(normalizedName.slice(normalizedQuery.length)))
    );
  });
  if (candidates.length === 0) return { nutrition: null, confident: false };

  const exact = candidates.find((p) => normalizeForSearch(p.name) === normalizedQuery);

  const unprocessed = candidates.filter((p) => {
    const normalizedName = normalizeForSearch(p.name);
    return !PROCESSED_NAME_KEYWORDS.some(
      (keyword) => hasKeyword(normalizedName, keyword) && !hasKeyword(normalizedQuery, keyword),
    );
  });
  const pool = unprocessed.length > 0 ? unprocessed : candidates;

  // Prefer explicitly raw variants, then the least-qualified (shortest) name;
  // the backend's own ranking breaks any remaining ties.
  const match =
    exact ??
    [...pool].sort((a, b) => {
      const aRaw = /\braw\b/.test(normalizeForSearch(a.name)) ? 0 : 1;
      const bRaw = /\braw\b/.test(normalizeForSearch(b.name)) ? 0 : 1;
      if (aRaw !== bRaw) return aRaw - bRaw;
      return a.name.length - b.name.length;
    })[0];


  return {
    nutrition: {
      kcal: match.kcal_per_100g as number,
      protein: match.protein_per_100g,
      fat: match.fat_per_100g,
      carbs: match.carbs_per_100g,
    },
    confident: !!exact || unprocessed.length > 0,
  };
}

/**
 * Best-effort per-100g nutrition lookup by product name in the full products
 * database. Used to enrich curated quick-add products (which carry no
 * nutrition of their own) and to backfill existing inventory items. Only a
 * confident match is accepted: a result whose normalized name equals or
 * starts with the queried name (at a word boundary), preferring the
 * unprocessed/raw variant. Database names may use the other grammatical
 * number ("Eggs" vs "Egg, whole, raw, fresh"; "Peach" vs "Peaches, yellow,
 * raw"), so the other form is retried when the first attempt isn't confident.
 * A name the generic table cannot place is then tried, exactly, against Holo's
 * product base (`lookupNutritionInBase`) for packaged products.
 * Returns null when offline or no confident match exists — no data is better
 * than a processed variant's numbers (sun-dried vs fresh tomatoes).
 */
export async function lookupNutritionByName(name: string): Promise<NutritionPer100g | null> {
  const query = name.trim();
  if (query.length < 2) return null;

  // Items are stored in whatever language they were added in ("Paprikos"),
  // while the products database is English-only — also try the English name
  // resolved by the product detection engine.
  const baseNames = [query];
  const englishName = detectProduct(query).englishName;
  if (englishName && normalizeForSearch(englishName) !== normalizeForSearch(query)) {
    baseNames.push(englishName);
  }

  const attempts: string[] = [];
  for (const base of baseNames) {
    const normalized = normalizeForSearch(base);
    const alias = NAME_ALIASES.find((a) =>
      a.exact
        ? normalized === a.match || normalized === `${a.match}s`
        : new RegExp(`\\b${a.match}s?\\b`).test(normalized),
    );
    if (alias) attempts.push(alias.query);
    attempts.push(base);
    if (/s$/i.test(base) && base.length > 3) {
      attempts.push(base.slice(0, -1));
    } else {
      attempts.push(`${base}s`, `${base}es`);
    }
  }


  const seen = new Set<string>();
  for (const attempt of attempts) {
    const key = normalizeForSearch(attempt);
    if (seen.has(key)) continue;
    seen.add(key);
    const result = await lookupNutritionOnce(attempt);
    if (result.confident) return result.nutrition;
  }
  return lookupNutritionInBase(baseNames);
}

/** Per-100 g values of a product-base row, when it carries kcal. */
function baseNutrition(product: BaseProduct): NutritionPer100g | null {
  if (product.kcal_per_100g == null) return null;
  return {
    kcal: product.kcal_per_100g,
    protein: product.protein_per_100g,
    fat: product.fat_per_100g,
    carbs: product.carbs_per_100g,
  };
}

/**
 * Packaged products — "Nutella", "Alpro soya", "Activia" — are not in the
 * generic table, so when it has no confident match the name is tried against
 * Holo's product base, in the app's language. Only an exact name is accepted
 * here: the base is branded, and "Butter" starting "Butter croissant" is not
 * butter. When several packs share the name, the base's first (best-ranked) wins.
 */
export async function lookupNutritionInBase(names: string[]): Promise<NutritionPer100g | null> {
  const language = getI18n()?.language || 'en';
  for (const name of names) {
    const wanted = normalizeForSearch(name);
    if (wanted.length < 2) continue;
    const products = await searchProductBase(name, language, 10);
    const exact = products
      .filter((p) => normalizeForSearch(p.name) === wanted || (p.product_name != null && normalizeForSearch(p.product_name) === wanted))
      .map(baseNutrition)
      .filter((n): n is NutritionPer100g => n !== null);
    if (exact.length > 0) return exact[0];
  }
  return null;
}

/** Match-quality score used to keep the combined list globally ranked. */
function matchScore(candidate: string, query: string): number {
  if (!candidate) return 0;
  if (candidate === query) return 3;
  if (candidate.startsWith(query)) return 2;
  if (candidate.includes(query)) return 1;
  return 0;
}

/**
 * Merge curated local results with ingredient-catalog results into one list
 * ranked exact match > starts-with > contains, with every product appearing
 * once.
 *
 * Deduplication is by the name the user actually reads, not by id or by
 * English name. Two rows can be different foods in English and the same word
 * in the user's language — the catalog has 44 such pairs in Romanian alone
 * ("Eggplant" and "Aubergine" are both "Vânătă") — and two identical tiles is
 * the bug regardless of how distinct the rows are underneath. The English name
 * is deduped too, so a curated entry and a catalog row for the same food
 * collapse; the curated one survives, since it has synonyms and tuned defaults.
 */
export function mergeProductSearchResults(
  localResults: ProductSuggestion[],
  remoteResults: ProductSuggestion[],
  query: string,
  translateName?: (product: ProductSuggestion) => string,
): ProductSuggestion[] {
  const normalizedQuery = normalizeForSearch(query);

  // Both halves are scored against the localized name as well as the English
  // one, so a query typed in the app's language ranks by what the user reads
  // rather than sinking below every English match.
  const scoreOf = (product: ProductSuggestion): number =>
    Math.max(
      matchScore(normalizeForSearch(product.defaultName), normalizedQuery),
      translateName ? matchScore(normalizeForSearch(translateName(product)), normalizedQuery) : 0,
    );

  const scored = [
    ...localResults.map((product, index) => ({
      product,
      index,
      score: scoreOf(product),
      isLocal: 1,
    })),
    ...remoteResults.map((product, index) => ({
      product,
      index,
      score: scoreOf(product),
      isLocal: 0,
    })),
  ];

  // Rank: match quality first; within the same tier curated results come
  // before database rows, each preserving their original (already ranked) order.
  const ranked = scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.isLocal !== a.isLocal) return b.isLocal - a.isLocal;
    return a.index - b.index;
  });

  const seen = new Set<string>();
  const deduped: ProductSuggestion[] = [];
  for (const { product } of ranked) {
    const displayed = translateName ? normalizeForSearch(translateName(product)) : '';
    const english = normalizeForSearch(product.defaultName);
    if ((displayed && seen.has(displayed)) || seen.has(english)) continue;
    if (displayed) seen.add(displayed);
    seen.add(english);
    deduped.push(product);
  }

  return deduped;
}
