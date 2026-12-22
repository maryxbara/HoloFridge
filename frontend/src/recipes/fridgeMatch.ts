/**
 * One fridge-match engine for every recipe surface (8 Oct).
 *
 * The recipe page decides "In Fridge" / "To Get" with cleanIngredientName +
 * mergeRecipeIngredients + isSameOrVariantProduct. The For-you rail, the hero,
 * the Home widget and the entry card used to quote the server's looser word
 * match instead, so a card said "2 missing" and the page listed three. Every
 * badge now runs this function over the recipe's ingredient names, so the
 * number on the card is the number on the page.
 *
 * Products the user marked "always at home" in Product rules (13 Oct) count as
 * in the fridge on every surface too, for the same reason: water or salt must
 * not be "1 missing" on the card and "In your kitchen" on the page.
 */

import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { mergeRecipeIngredients } from '@/utils/mergeRecipeIngredients';
import { isSameOrVariantProduct } from '@/utils/productDetection';
import { getAlwaysHaveProductNames } from '@/utils/productSizeInfo';

export interface FridgeMatch {
  matched: number;
  total: number;
  /** Cleaned names of the ingredients the fridge does not cover, in recipe order. */
  missing: string[];
}

/** An ingredient the user's always-at-home rules cover, matched the way fridge products are. */
export function isAlwaysAtHome(ingredientName: string, alwaysHaveNames: readonly string[] = getAlwaysHaveProductNames()): boolean {
  return alwaysHaveNames.some((have) => isSameOrVariantProduct(have, ingredientName));
}

/** Match a recipe's ingredient names against product names in the fridge, the recipe page's way. */
export function fridgeMatch(ingredientNames: readonly string[], fridgeNames: readonly string[]): FridgeMatch {
  const merged = mergeRecipeIngredients(ingredientNames.map((name) => ({ name })));
  const alwaysHave = getAlwaysHaveProductNames();
  let matched = 0;
  let total = 0;
  const missing: string[] = [];
  for (const ing of merged) {
    const name = cleanIngredientName(ing.name);
    if (!name) continue;
    total += 1;
    if (fridgeNames.some((have) => isSameOrVariantProduct(have, name)) || isAlwaysAtHome(name, alwaysHave)) matched += 1;
    else missing.push(name);
  }
  return { matched, total, missing };
}

/**
 * "From your fridge" tolerates a couple of things to buy: for a 26-item fridge
 * the library held 5 recipes covered completely and 51 within two ingredients,
 * and a card that says 0 helps nobody. The entry card, its filter and the
 * server pool all use this bound.
 */
export const FRIDGE_MAX_MISSING = 2;

/** The fridge covers the recipe, or leaves at most FRIDGE_MAX_MISSING ingredients to buy. */
export function isFromFridge(m: Pick<FridgeMatch, 'matched' | 'total'>): boolean {
  return m.total > 0 && m.total - m.matched <= FRIDGE_MAX_MISSING;
}

/** Ingredient names from a recipe's `ingredients` in any of the shapes the app holds. */
export function ingredientNamesOf(ingredients: unknown): string[] {
  if (!Array.isArray(ingredients)) return [];
  const out: string[] = [];
  for (const ing of ingredients) {
    const name = typeof ing === 'string' ? ing : ing && typeof ing === 'object' ? String((ing as { name?: unknown }).name ?? '') : '';
    if (name.trim()) out.push(name.trim());
  }
  return out;
}
