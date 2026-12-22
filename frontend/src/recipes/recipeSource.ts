/**
 * 26 Nov 2026 (Mariia: "a storage for my recipes, filter by meal, kcal, source"):
 * where one of the person's own recipes came from, for the Yours filter.
 */
export type RecipeSource = 'instagram' | 'tiktok' | 'youtube' | 'web' | 'holo';

export const RECIPE_SOURCES: RecipeSource[] = ['instagram', 'tiktok', 'youtube', 'web', 'holo'];

export function recipeSourceOf(r: { source_url?: string | null; tags?: readonly string[] | null; original_recipe_snapshot?: { url?: string } | null }): RecipeSource {
  const url = (r.original_recipe_snapshot?.url || r.source_url || '').toLowerCase();
  const imported = !!url || (r.tags ?? []).includes('imported');
  if (!imported) return 'holo';
  if (/instagram\.com|instagr\.am/.test(url)) return 'instagram';
  if (/tiktok\.com/.test(url)) return 'tiktok';
  if (/youtube\.com|youtu\.be/.test(url)) return 'youtube';
  return 'web';
}

/** The sources present in a list, in a fixed order, with their counts. */
export function sourceCounts(list: readonly Parameters<typeof recipeSourceOf>[0][]): { key: RecipeSource; count: number }[] {
  const n = new Map<RecipeSource, number>();
  for (const r of list) {
    const k = recipeSourceOf(r);
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return RECIPE_SOURCES.filter((k) => n.has(k)).map((key) => ({ key, count: n.get(key)! }));
}
