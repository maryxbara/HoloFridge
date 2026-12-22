/**
 * Product Base Search Service
 *
 * Holo's own product base — 2.66 M packaged products with per-100 g nutrition
 * and names in the app's 15 languages — through `GET /api/products/base`.
 * Open to every plan: no paid provider sits behind it, unlike the kcal
 * screen's `/api/foods/search` (FatSecret, Standard+).
 *
 * This is the branded half of what a person types: "Nutella", "Alpro soya",
 * "Activia". The canonical foods ("milk", "leek") come from
 * `ingredientSearchService`; the two merge in the Add manually and shopping
 * grids through `mergeProductSearchResults`, and `lookupNutritionByName`
 * asks here when the generic `products` table has no confident match.
 */

import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import type { ProductSuggestion } from '@/data/manualAddSuggestions';

/** One row as `GET /api/products/base` returns it. Numbers per 100 g / 100 ml. */
export interface BaseProduct {
  code: string;
  /** The name that matched, in the user's language when the base has one. */
  name: string;
  product_name: string | null;
  brands: string | null;
  quantity: string | null;
  /** Open Food Facts category tags, most specific last ("en:yogurts"). */
  categories: string[] | null;
  emoji: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  holo_grade: 'A' | 'B' | 'C' | 'D' | 'E' | null;
}

/**
 * Marks a suggestion as a product-base row. Like `ingredients.`, the key does
 * not exist in the i18n resources, so `t(nameKey, defaultName)` falls through
 * to the name the base returned, which is already in the user's language.
 */
export const BASE_NAME_KEY_PREFIX = 'base.';

export const isBaseProductSuggestion = (product: ProductSuggestion): boolean =>
  product.nameKey.startsWith(BASE_NAME_KEY_PREFIX);

/**
 * Search the product base in the given language.
 *
 * Returns [] on any failure — offline, server down, a malformed response — so
 * a grid degrades to its curated and catalog results and never shows an error.
 */
export async function searchProductBase(
  query: string,
  language: string,
  limit: number = 20,
): Promise<BaseProduct[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const response = await apiClient.get<{ products: BaseProduct[]; count: number }>(
      `/api/products/base?q=${encodeURIComponent(q)}` +
        `&lang=${encodeURIComponent(language)}&limit=${limit}`,
      useAuthStore.getState().session?.access_token,
    );
    if (!response.success || !response.data) return [];
    const products = response.data.products;
    return Array.isArray(products) ? products : [];
  } catch {
    return [];
  }
}

type InventoryCategory = (typeof INVENTORY_CATEGORIES)[keyof typeof INVENTORY_CATEGORIES];

/**
 * Open Food Facts category tag → fridge category. Checked against the most
 * specific tag first; within a tag the first rule wins. Every word is anchored
 * to the start of a hyphen-separated word, so "peanut-butters" is not dairy and
 * "eggplants" are not eggs. Anything unrecognised files under "other", as the
 * ingredient catalog does.
 */
const rule = (words: string): RegExp => new RegExp(`(?:^|-)(?:${words})`);
const CATEGORY_RULES: Array<[RegExp, InventoryCategory]> = [
  [rule('ice-cream|frozen-dessert|sorbet'), INVENTORY_CATEGORIES.SWEETS_SNACKS],
  [rule('peanut|nut-butter|jams?(?:$|-)|honey|syrup|chocolate-spread|sweet-spread|hazelnut-spread'), INVENTORY_CATEGORIES.BAKING],
  [rule('eggplant|aubergine|peach|fruit|vegetable|salad|mushroom|berr|tomato|potato'), INVENTORY_CATEGORIES.VEGETABLES_FRUITS],
  [rule('dair|chees|yog|milk|egg|butter|cream|kefir'), INVENTORY_CATEGORIES.DAIRY_EGGS],
  [rule('meat|fish|seafood|poultr|chicken|beef|pork|sausage|ham(?:$|-|s)|charcuterie|tofu'), INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN],
  [rule('beverage|drink|water|juice|soda|beer|wine|coffee|tea(?:$|-|s)'), INVENTORY_CATEGORIES.DRINKS],
  [rule('chocolate|cand|confection|biscuit|cookie|snack|chips|crisps|dessert|sweet'), INVENTORY_CATEGORIES.SWEETS_SNACKS],
  [rule('bread|bakery|pastr|cake|croissant'), INVENTORY_CATEGORIES.GRAINS_BAKERY],
  [rule('pasta|rice|cereal|grain|flour|noodle|oat'), INVENTORY_CATEGORIES.GRAINS_PASTA],
  [rule('legume|bean|lentil|chickpea|peas?(?:$|-)'), INVENTORY_CATEGORIES.LEGUMES_BEANS],
  [rule('spice|seasoning|salt|herb'), INVENTORY_CATEGORIES.SPICES_SEASONINGS],
  [rule('oil|vinegar|sauce|condiment|dressing|mustard|ketchup|mayonnaise'), INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES],
  [rule('canned|jar|preserve|pickle'), INVENTORY_CATEGORIES.CANNED_GOODS_JARS],
  [rule('meal|dish|pizza|soup|ready'), INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS],
  [rule('baking|sugar|yeast'), INVENTORY_CATEGORIES.BAKING],
  [rule('fat'), INVENTORY_CATEGORIES.FATS_OILS],
];

/** Categories that live in the fridge by default; everything else → pantry. Same set as the ingredient catalog. */
const FRIDGE_CATEGORIES = new Set<string>([
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
  INVENTORY_CATEGORIES.DRINKS,
]);

export function inventoryCategoryForOff(categories: string[] | null): InventoryCategory {
  for (const tag of [...(categories ?? [])].reverse()) {
    const words = tag.replace(/^[a-z]{2}:/, '').toLowerCase();
    for (const [rule, category] of CATEGORY_RULES) {
      if (rule.test(words)) return category;
    }
  }
  return INVENTORY_CATEGORIES.OTHER;
}

const isFrozen = (categories: string[] | null): boolean =>
  (categories ?? []).some((tag) => /frozen|ice-cream/.test(tag));

/**
 * Convert a product-base row into the ProductSuggestion shape the grids render,
 * so base products flow through the same selection → review → addItem pipeline
 * as curated and catalog ones.
 *
 * `defaultName` is the matched name: for a packaged product the name on the
 * pack, in the user's language when the base has it, is what the person calls
 * it and what should be written to the fridge or the list.
 */
export function baseProductToSuggestion(product: BaseProduct): ProductSuggestion {
  const category = inventoryCategoryForOff(product.categories);
  const name = product.name.trim() || product.product_name?.trim() || product.code;
  return {
    id: `base-${product.code}`,
    emoji: product.emoji || resolveProductEmoji(product.product_name || name, category),
    nameKey: `${BASE_NAME_KEY_PREFIX}${product.code}`,
    defaultName: name,
    localizedName: name,
    defaultUnit: 'pcs',
    defaultLocation: isFrozen(product.categories) ? 'freezer' : FRIDGE_CATEGORIES.has(category) ? 'fridge' : 'pantry',
    defaultCategory: category,
    popularityRank: 200000,
    kcalPer100g: product.kcal_per_100g,
    proteinPer100g: product.protein_per_100g,
    fatPer100g: product.fat_per_100g,
    carbsPer100g: product.carbs_per_100g,
  };
}
