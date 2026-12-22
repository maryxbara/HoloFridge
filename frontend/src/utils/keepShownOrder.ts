/**
 * Pagination that does not reshuffle what the user has already seen.
 *
 * The Recipes list is re-ranked (ingredient match + diversity) over everything
 * loaded, so a "Discover more" page can rank above recipes already on screen
 * and push them out of view. This keeps the previously shown recipes first, in
 * the order they were shown, and fills the rest of the page from the ranked
 * list. Shown ids that are no longer in the ranked list are dropped.
 */
export function keepShownOrder<T extends { id: string }>(
  ranked: readonly T[],
  shownIds: readonly string[],
  count: number,
): T[] {
  const byId = new Map<string, T>();
  for (const item of ranked) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }

  const seen = new Set<string>();
  const result: T[] = [];
  for (const id of shownIds) {
    if (result.length >= count) break;
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      seen.add(id);
      result.push(item);
    }
  }
  for (const item of ranked) {
    if (result.length >= count) break;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
}
