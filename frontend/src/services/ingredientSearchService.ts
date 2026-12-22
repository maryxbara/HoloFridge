/**
 * Ingredient Search Service
 *
 * Searches `ingredient_catalog` — one row per canonical food with a clean name
 * in all 15 supported languages — for the "Include ingredients" screen.
 *
 * This replaces searching the raw `products` table for that screen. That table
 * is a food-science catalog: it stores English only, its names carry lab
 * qualifiers ("Leeks, (bulb and lower leaf-portion), cooked, boiled, drained,
 * with salt"), and four rows of the same vegetable read as four identical
 * tiles. It is still the nutrition source (see `lookupNutritionByName`), just
 * not the thing a user picks from.
 */

import { apiClient } from './api';
import { useAuthStore } from '@/store/useAuthStore';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { INVENTORY_CATEGORIES, ESSENTIALS_CATEGORY } from '@/config/constants';
import { PRODUCT_SUGGESTIONS, type ProductSuggestion } from '@/data/manualAddSuggestions';
import { normalizeIngredientText } from '@/utils/ingredientSearchText';

export interface RemoteIngredient {
  canonical_key: string;
  /** Already resolved to the requested language by the backend. */
  name: string;
  name_en: string;
  category: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
}

/** Categories that live in the fridge by default; everything else → pantry. */
const FRIDGE_CATEGORIES = new Set<string>([
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
  INVENTORY_CATEGORIES.DRINKS,
]);

const KNOWN_CATEGORIES = new Set<string>(Object.values(INVENTORY_CATEGORIES));

/**
 * Marks a suggestion as an `ingredient_catalog` row. The key deliberately does
 * not exist in the i18n resources, so `t(nameKey, defaultName)` falls through
 * to the English canonical name; `productDisplayName` is what shows the
 * localized one.
 */
export const CATALOG_NAME_KEY_PREFIX = 'ingredients.';

/**
 * Canonical keys of household non-food products — detergent, toothpaste,
 * batteries. The catalog is seeded from the app's whole product dictionary,
 * which covers these because they belong on a shopping list, so the caller
 * needs to be able to leave them out of a fridge inventory search the same way
 * it already leaves the curated ones out. The categorization lives in the
 * curated catalog rather than in the database rows, so it is read from there.
 */
const ESSENTIALS_KEYS: Set<string> = new Set(
  PRODUCT_SUGGESTIONS.filter((product) => product.defaultCategory === ESSENTIALS_CATEGORY).map(
    (product) => product.nameKey.replace(/^products\./, ''),
  ),
);

/** True when a catalog row is a household non-food product. */
export function isEssentialIngredient(product: ProductSuggestion): boolean {
  if (product.defaultCategory === ESSENTIALS_CATEGORY) return true;
  if (!product.nameKey.startsWith(CATALOG_NAME_KEY_PREFIX)) return false;
  return ESSENTIALS_KEYS.has(product.nameKey.slice(CATALOG_NAME_KEY_PREFIX.length));
}

/**
 * Search the ingredient catalog in the given language.
 *
 * Returns [] on any failure — offline, server down, a malformed response. The
 * search box degrades to the curated local results and, at worst, to "no
 * products found"; it can never leave the screen in an error state.
 */
export async function searchIngredients(
  query: string,
  language: string,
  limit: number = 30,
): Promise<RemoteIngredient[]> {
  if (normalizeIngredientText(query).length < 2) return [];

  try {
    const response = await apiClient.get<{ ingredients: RemoteIngredient[]; count: number }>(
      `/api/ingredients/search?q=${encodeURIComponent(query.trim())}` +
        `&lang=${encodeURIComponent(language)}&limit=${limit}`,
      useAuthStore.getState().session?.access_token,
    );
    if (!response.success || !response.data) return [];
    const ingredients = response.data.ingredients;
    return Array.isArray(ingredients) ? ingredients : [];
  } catch {
    return [];
  }
}

/**
 * Convert a catalog row into the ProductSuggestion shape the grid renders, so
 * catalog results flow through the same selection → review → addItem pipeline
 * as curated ones.
 *
 * `defaultName` stays the canonical English name, exactly as curated products
 * do: it is what gets written to inventory, what nutrition lookup queries, and
 * what recipe matching compares against. `localizedName` is the display half.
 */
export function ingredientToSuggestion(ingredient: RemoteIngredient): ProductSuggestion {
  const category =
    ingredient.category && KNOWN_CATEGORIES.has(ingredient.category)
      ? ingredient.category
      : INVENTORY_CATEGORIES.OTHER;

  return {
    id: `ing-${ingredient.canonical_key}`,
    emoji: resolveProductEmoji(ingredient.name_en, category),
    nameKey: `${CATALOG_NAME_KEY_PREFIX}${ingredient.canonical_key}`,
    defaultName: ingredient.name_en,
    localizedName: ingredient.name?.trim() || ingredient.name_en,
    defaultUnit: 'pcs',
    defaultLocation: FRIDGE_CATEGORIES.has(category) ? 'fridge' : 'pantry',
    defaultCategory: category,
    popularityRank: 100000,
    kcalPer100g: ingredient.kcal_per_100g,
    proteinPer100g: ingredient.protein_per_100g,
    fatPer100g: ingredient.fat_per_100g,
    carbsPer100g: ingredient.carbs_per_100g,
  };
}
