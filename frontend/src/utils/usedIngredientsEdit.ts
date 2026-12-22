/**
 * Helpers for the "Used Ingredients" preview: editing the amounts it shows, and
 * working out how much of a stored product a recipe actually consumes.
 *
 * The preview card renders `recipeQuantity`/`recipeUnit` when present, and the
 * deduction consumes that same amount converted into the unit the product is
 * stored in. To keep the preview and the submitted payload in sync, an edit must
 * write the new amount/unit into BOTH places, which is what `applyQuantityEdit`
 * does.
 */

import { amountInItemUnit } from './unitSize';
import { JUST_USED_EPSILON } from './justUsedFormula';

export interface EditableMatchedItem {
  inventoryItem: { quantity: number; unit?: string; [key: string]: any };
  recipeQuantity?: number;
  recipeUnit?: string;
  [key: string]: any;
}

/**
 * Normalizes a raw quantity string (supporting both "," and "." decimal
 * separators) and validates it. Returns the parsed positive number, or `null`
 * when the input is empty, non-numeric, zero or negative.
 */
export function normalizeQuantityInput(input: string): number | null {
  if (input == null) return null;
  const parsed = parseFloat(String(input).replace(',', '.'));
  if (isNaN(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Applies an edited amount/unit to the matched item at `index`, writing the
 * value to both the preview-bound fields (`recipeQuantity`/`recipeUnit`) and the
 * deduction-bound fields (`inventoryItem.quantity`/`unit`). Returns a NEW array
 * (and new item) so React re-renders; returns `null` when the input is invalid
 * (empty/0/negative), leaving the caller to keep the previous value.
 */
export function applyQuantityEdit<T extends EditableMatchedItem>(
  items: T[],
  index: number,
  rawQuantity: string,
  unit: string
): T[] | null {
  const parsed = normalizeQuantityInput(rawQuantity);
  if (parsed === null) return null;
  if (index < 0 || index >= items.length) return null;

  return items.map((item, i) =>
    i !== index
      ? item
      : {
          ...item,
          recipeQuantity: parsed,
          recipeUnit: unit,
          inventoryItem: { ...item.inventoryItem, quantity: parsed, unit },
        }
  );
}

export interface RecipeConsumption {
  /** How much to take, already in the product's stored unit. */
  usedQuantity: number;
  /** What is left afterwards, never negative. */
  remaining: number;
  /** True when the recipe uses up everything left, so the row may go. */
  emptiesItem: boolean;
  /** False when the recipe amount could not be expressed in the stored unit. */
  converted: boolean;
}

/**
 * How much of a stored product one recipe consumes.
 *
 * A recipe names its own amount and unit ("120 g") which is frequently not the
 * unit the fridge holds the product in ("3 pcs"). The amount is brought into the
 * stored unit — through the product's own piece or package size when the two
 * belong to different families — and capped at what is actually in stock, so a
 * recipe asking for more than there is empties the product instead of driving it
 * negative.
 *
 * When the two units cannot be related at all — an ingredient carrying no
 * amount at all, or a unit that says nothing about how much of this particular
 * product it is — there is no safe number to subtract. Nothing is taken and
 * `converted` is false, because the alternative is reading "no amount" as "all
 * of it" and emptying a product the recipe used a spoonful of.
 */
export function resolveRecipeConsumption(input: {
  recipeQuantity?: number | null;
  recipeUnit?: string | null;
  itemName?: string | null;
  itemUnit: string;
  availableQuantity: number;
}): RecipeConsumption {
  const available = Number.isFinite(input.availableQuantity)
    ? Math.max(input.availableQuantity, 0)
    : 0;

  const asked =
    input.recipeQuantity != null && input.recipeQuantity > 0
      ? amountInItemUnit(input.recipeQuantity, input.recipeUnit ?? 'pcs', {
          name: input.itemName,
          unit: input.itemUnit,
        })
      : null;

  const converted = asked != null && asked > 0;
  const usedQuantity = converted ? Math.min(asked, available) : 0;
  const remaining = Math.max(available - usedQuantity, 0);

  return {
    usedQuantity,
    remaining,
    emptiesItem: remaining < JUST_USED_EPSILON,
    converted,
  };
}
