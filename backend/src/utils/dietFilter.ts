/**
 * The diet a member set in their profile, spelled as one diet goal key.
 *
 * The profile screen stores camelCase picker keys ("glutenFree") and older rows
 * hold capitalised words ('None', 'Gluten-free'); the absence of a diet is
 * stored as a word ("none") rather than as an absence — so a profile value
 * handed straight to a diet_type filter silently matched nothing at all.
 *
 * The value returned here is a goal key (`gluten_free`, `gaps`, …). The library
 * decides how to honour it: five diets map onto `recipes_core.diet_type`
 * (see `libraryDietLabel`), every other one is decided from the ingredient
 * list by `applyDietToRecipes`.
 */

import { goalFromDietType } from '../recipes/diets.js';

/**
 * The values that mean "no diet", not a diet named none.
 *
 * A member who never opened the diet setting has one of these, so this is the
 * majority case rather than an edge.
 */
const DIET_NONE = new Set(['', 'none', 'any', 'no', 'regular', 'standard', 'omnivore', 'balanced']);

/**
 * The diet to filter the base by, or '' for no filter.
 *
 * Lowercased first, which also folds the capitalised values older rows still
 * hold. Unknown free-text values pass through unchanged.
 */
export function libraryDietFilter(diet: string | null | undefined): string {
  const value = String(diet || '').trim().toLowerCase();
  if (DIET_NONE.has(value)) return '';
  return goalFromDietType(value) || value;
}
