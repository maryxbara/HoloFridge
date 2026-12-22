/**
 * How much of the Recipes grid stays mounted. FlatList counts these in rows
 * (two cards each): four rows on the first frame, six more per batch, and
 * four screens above and below the one in view (27 Nov 2026: with two, a quick
 * scroll ran ahead of the cards and showed blank screens).
 */
export const RECIPE_GRID_WINDOW = {
  initialNumToRender: 4,
  maxToRenderPerBatch: 6,
  windowSize: 9,
} as const;

/** Cards on the first frame: the first rows load their own photos. */
export const FIRST_CARDS = RECIPE_GRID_WINDOW.initialNumToRender * 2;
/** Photos fetched ahead of the cards in view: about one screenful (four rows). */
export const PREFETCH_AHEAD = 8;

/** Photo URLs of the screenful after card `from`, skipping ones already fetched. */
export function nextScreenful(recipes: readonly { image_url?: string | null }[], from: number, done: ReadonlySet<string>): string[] {
  return recipes
    .slice(from, from + PREFETCH_AHEAD)
    .map((r) => r.image_url)
    .filter((u): u is string => !!u && !done.has(u));
}
