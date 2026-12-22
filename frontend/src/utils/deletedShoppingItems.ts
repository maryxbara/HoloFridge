/**
 * Deleted Shopping Item Registry
 * Remembers shopping_list_items rows this device just removed.
 *
 * A delete and a list refresh easily overlap on a real connection: the refresh
 * (tab focus, family sync, returning from an add flow) reads the rows before the
 * delete reaches the database, and its response lands seconds later and puts the
 * rows back on screen. Row ids are never reused, so every fetch can safely drop
 * the ids the user already deleted.
 */

const REMEMBER_MS = 2 * 60 * 1000;

const deletedAt = new Map<string, number>();

function prune(): void {
  const cutoff = Date.now() - REMEMBER_MS;
  Array.from(deletedAt.entries()).forEach(([id, at]) => {
    if (at < cutoff) deletedAt.delete(id);
  });
}

export function markShoppingItemsDeleted(ids: Array<string | null | undefined>): void {
  const now = Date.now();
  ids.forEach((id) => {
    if (id) deletedAt.set(id, now);
  });
  prune();
}

/**
 * Drops rows that were deleted locally from a freshly fetched list.
 */
export function withoutDeletedShoppingItems<T extends { id?: string | null }>(items: T[]): T[] {
  prune();
  if (deletedAt.size === 0) return items;
  return items.filter((item) => !item.id || !deletedAt.has(item.id));
}
