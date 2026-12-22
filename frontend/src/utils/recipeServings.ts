/**
 * How many portions a recipe is actually being cooked at, and the factor its
 * stored ingredient amounts have to be multiplied by to get there.
 *
 * A recipe's ingredient amounts are stored for `recipe.servings` portions, so
 * anything that shows or *buys* those amounts has to scale them first —
 * otherwise a plan cooked for 6 sends a shopping list sized for 4.
 *
 * Resolution order is most-specific intent first: a servings value carried by
 * the plan entry (or a manual change on the recipe page), then the user's
 * Default Servings setting, then the recipe's own servings.
 *
 * Every input is treated as untrusted — recipes arrive from AI generation and
 * from a jsonb snapshot, so `servings` can be 0, a string, or missing. A bad
 * value degrades to a multiplier of 1 rather than producing NaN/Infinity
 * quantities that would reach the shopping list.
 */

/** Recipes with no usable servings of their own are treated as 4-portion. */
const FALLBACK_SERVINGS = 4;

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function resolveEffectiveServings(
  override?: number | null,
  defaultServings?: number | null,
  recipeServings?: number | null,
): number {
  return (
    positive(override) ??
    positive(defaultServings) ??
    positive(recipeServings) ??
    FALLBACK_SERVINGS
  );
}

/** The factor taking amounts written for `base` servings up/down to `effective`. */
export function servingsMultiplier(effective: number, base?: number | null): number {
  const from = positive(base);
  const to = positive(effective);
  if (!from || !to) return 1;
  return to / from;
}

/**
 * An ingredient amount scaled to the chosen servings, or undefined when the
 * ingredient carries no amount at all (callers apply their own fallback).
 */
export function scaleIngredientQuantity(
  quantity: number | null | undefined,
  multiplier: number,
): number | undefined {
  const qty = positive(quantity);
  if (qty === null) return undefined;
  const factor = positive(multiplier) ?? 1;
  return Math.round(qty * factor * 100) / 100;
}
