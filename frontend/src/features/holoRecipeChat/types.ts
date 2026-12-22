/**
 * Holo Recipe Chat — shared types
 *
 * A `RecipeChatAttachment` is a compact, serializable snapshot of the recipe the
 * user tapped the Holo hologram on. It is handed to `RecipeChatPanel`, which
 * renders it as an attachment card and sends the structured recipe with every
 * message so Holo answers about THIS exact recipe.
 */

export interface RecipeChatAttachment {
  /** Recipe id — used for the deterministic Holo-chef thumbnail fallback. */
  recipeId: string;
  /** Localized recipe title shown on the attachment card. */
  title: string;
  /** Remote image URL for the thumbnail, or null to fall back to a Holo-chef image. */
  imageUrl?: string | null;
  /**
   * Structured, already-localized recipe details rendered in the expandable
   * "full recipe" view (title, ingredients with quantities, step-by-step
   * instructions, time, servings). Optional so existing call sites keep working.
   */
  details?: RecipeChatDetails;
}

/** Already-localized structured recipe data for the expandable full-recipe view. */
export interface RecipeChatDetails {
  servings?: number | null;
  /** Total time in minutes (prep + cook). */
  timeMinutes?: number | null;
  /** Calories as shown on the recipe (kcal). */
  calories?: number | null;
  /** Formatted ingredient lines, e.g. "Rice (160 g)". */
  ingredients: string[];
  /** Step-by-step instruction lines (leading numbering stripped). */
  steps: string[];
}

/** Raw data used to build the recipe context block. All strings are already localized. */
export interface RecipeChatContextInput {
  title: string;
  servings?: number | null;
  /** Calories as shown on the recipe (kcal). */
  calories?: number | null;
  /** Total time in minutes (prep + cook). */
  timeMinutes?: number | null;
  /** Formatted ingredient lines, e.g. "Rice (160 g)". */
  ingredients: string[];
  /** Step-by-step instruction lines. */
  steps?: string[];
}
