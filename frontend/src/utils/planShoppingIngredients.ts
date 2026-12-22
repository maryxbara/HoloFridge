/**
 * Aggregate the ingredients required by a set of planned recipes (a single day
 * or the whole week) and return only the ones the user is missing.
 *
 * Steps:
 *  1. Collect every ingredient from the given recipes, scaling each recipe's
 *     amounts to the servings that recipe is planned for. Scaling happens per
 *     recipe and *before* the merge below, since two recipes sharing a product
 *     can be planned for different servings.
 *  2. Merge duplicates across recipes into one row each, summing compatible
 *     amounts (`mergeRecipeIngredients` uses the app's canonical product key so
 *     cross-language / singular-plural variants combine too).
 *  3. Drop anything already in the user's inventory (or family inventory when
 *     shared items are shown), matched across languages.
 *
 * The result is what should be offered to the shopping list. `addItem` on the
 * shopping-list store further merges by name, so this never creates duplicate
 * shopping-list rows.
 */
import type { Recipe } from '@/store/useRecipeStore';
import { mergeRecipeIngredients } from '@/utils/mergeRecipeIngredients';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import {
  resolveEffectiveServings,
  servingsMultiplier,
  scaleIngredientQuantity,
} from '@/utils/recipeServings';
import { matchesAcrossLanguages } from '@/hooks/useProductTranslation';

export interface PlanShoppingIngredient {
  name: string;
  quantity?: number;
  unit?: string;
  /** Id of the recipe this ingredient was first taken from (for shopping-list attribution). */
  recipeId?: string;
  /** Title snapshot of that recipe, used as a fallback label. */
  recipeName?: string;
}

/** A planned recipe together with the servings the user wants it cooked at. */
export interface PlanShoppingEntry {
  recipe?: Recipe | null;
  /** Servings chosen for this entry; null/undefined falls back to the default. */
  servings?: number | null;
}

/** Name, amount and unit of one ingredient, wherever the amount is stored. */
function readIngredient(ing: unknown): { rawName: string; quantity?: number; unit?: string } {
  if (ing && typeof ing === 'object') {
    const obj = ing as { name?: string; quantity?: number; unit?: string };
    return { rawName: obj.name || String(ing), quantity: obj.quantity, unit: obj.unit };
  }
  // Plan entries loaded from the cloud hand back their recipe snapshot verbatim,
  // so an ingredient can still be a plain string with the amount inside it
  // ("Chickpeas (400 g)"). Parsing it keeps such entries scalable instead of
  // silently losing the amount.
  const rawName = String(ing ?? '');
  const parsed = parseIngredientAmount(rawName);
  return {
    rawName,
    quantity: parsed.quantity > 0 ? parsed.quantity : undefined,
    unit: parsed.unit || undefined,
  };
}

export function collectMissingPlanIngredients(
  entries: Array<PlanShoppingEntry | undefined | null>,
  inventoryNames: string[],
  familyNames: string[] = [],
  defaultServings?: number | null,
): PlanShoppingIngredient[] {
  const all: PlanShoppingIngredient[] = [];

  for (const entry of entries) {
    const recipe = entry?.recipe;
    const source = recipe?.ingredients;
    if (!source || !Array.isArray(source)) continue;

    const effectiveServings = resolveEffectiveServings(
      entry?.servings,
      defaultServings,
      recipe?.servings
    );
    const multiplier = servingsMultiplier(effectiveServings, recipe?.servings);

    for (const ing of source as unknown[]) {
      const { rawName, quantity, unit } = readIngredient(ing);
      const cleaned = cleanIngredientName(rawName);
      if (!cleaned) continue;
      all.push({
        name: cleaned,
        quantity: scaleIngredientQuantity(quantity, multiplier),
        unit,
        // Keep the source recipe so the shopping-list row can link back to it.
        // When the same product appears in several recipes, mergeRecipeIngredients
        // keeps the first occurrence's fields, so it maps to the first recipe.
        recipeId: recipe?.id,
        recipeName: recipe?.title,
      });
    }
  }

  const merged = mergeRecipeIngredients(all);

  return merged.filter((ing) => {
    const name = cleanIngredientName(ing.name);
    if (!name) return false;
    const inInventory = inventoryNames.some((invName) =>
      matchesAcrossLanguages(invName, name)
    );
    if (inInventory) return false;
    const inFamily = familyNames.some((famName) =>
      matchesAcrossLanguages(famName, name)
    );
    return !inFamily;
  });
}
