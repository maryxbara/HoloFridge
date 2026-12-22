/**
 * Cuisine filtering helpers for the Recipes list.
 *
 * These are pure, synchronous functions over already-loaded recipe data — they
 * never hit the network. The Recipes screen derives the list of selectable
 * cuisines from recipe metadata (never a hardcoded list) and applies the
 * session-level cuisine selection BEFORE the existing ingredient-match ranking
 * and diversity pass, so ordering logic stays untouched.
 */

/** Minimal shape we need off a recipe to filter by cuisine. */
export interface CuisineLike {
  cuisine?: string | null;
}

export interface CuisineOption {
  /** Normalized cuisine key (e.g. "middle_eastern"). */
  key: string;
  /** How many loaded recipes belong to this cuisine. */
  count: number;
}

/**
 * Normalize a raw cuisine string into a stable key: lowercase, trimmed, with
 * spaces/hyphens collapsed to underscores. Matches the key convention used by
 * the existing i18n `recipes.filters.cuisineOptions.*` and `CUISINE_THEMES`.
 */
export function normalizeCuisineKey(cuisine?: string | null): string {
  return (cuisine || '')
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .trim();
}

/**
 * Derive the distinct cuisines present in the given recipes, with a count of
 * how many recipes fall under each. Sorted by frequency (desc), then key.
 * The list is derived purely from recipe metadata — nothing is hardcoded.
 */
export function deriveAvailableCuisines(
  recipes: readonly CuisineLike[],
): CuisineOption[] {
  const counts = new Map<string, number>();
  for (const recipe of recipes) {
    const key = normalizeCuisineKey(recipe.cuisine);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * Keep only recipes whose cuisine matches ANY of the selected cuisines
 * (OR within the cuisine group). Input order is preserved so a downstream
 * ranking/diversity pass fully governs the final order.
 *
 * An empty (or missing) selection returns all recipes unchanged, so the filter
 * combines with search and other filters via simple AND composition.
 */
export function filterRecipesByCuisines<T extends CuisineLike>(
  recipes: readonly T[],
  selectedKeys: readonly string[],
): T[] {
  if (!selectedKeys || selectedKeys.length === 0) {
    return [...recipes];
  }
  const selected = new Set(
    selectedKeys.map(normalizeCuisineKey).filter(Boolean),
  );
  if (selected.size === 0) {
    return [...recipes];
  }
  return recipes.filter((recipe) => {
    const key = normalizeCuisineKey(recipe.cuisine);
    if (!key) return false;
    if (selected.has(key)) return true;
    // Tolerate partial matches (e.g. "italian_rustic" vs "italian"), mirroring
    // the existing single-cuisine filter behaviour on the Recipes screen.
    for (const sel of selected) {
      if (key.includes(sel) || sel.includes(key)) return true;
    }
    return false;
  });
}
