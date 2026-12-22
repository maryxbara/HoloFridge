/**
 * Pure helpers for the per-product "remove expiry date" control on the
 * product preview / "Check products" screens (manual add, scan/voice results,
 * shopping-list transfer).
 *
 * They keep the removal strictly per-product and one-time: clearing one item's
 * expiry never touches any other item, and the set of "explicitly removed" ids
 * lets the screen tell "this product never had a date" (auto-estimate allowed)
 * apart from "the user removed the date" (persist no expiry at all). None of
 * this touches the global expiry setting.
 */

export interface ExpiryItem {
  id: string;
  expirationDate: string | null;
}

/** Clear the expiry date for exactly one item; every other item is untouched. */
export function clearExpiryForItem<T extends ExpiryItem>(
  items: readonly T[],
  id: string,
): T[] {
  return items.map((item) =>
    item.id === id ? { ...item, expirationDate: null } : item,
  );
}

/** Remove a whole product row from the preview list (product-remove "×"). */
export function removeItemById<T extends { id: string }>(
  items: readonly T[],
  id: string,
): T[] {
  return items.filter((item) => item.id !== id);
}

/** Mark a product's expiry as explicitly removed by the user. */
export function markExpiryRemoved(
  removed: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(removed);
  next.add(id);
  return next;
}

/** Undo the "removed" mark (e.g. the user set a date again via the editor). */
export function unmarkExpiryRemoved(
  removed: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(removed);
  next.delete(id);
  return next;
}

/**
 * Whether saving this product should skip the automatic expiry estimate.
 * True only when the user explicitly removed the date and it is still empty,
 * so the product is saved with no expiry (and gets no expiring-soon alerts).
 */
export function shouldSkipExpiryEstimate(
  removed: ReadonlySet<string>,
  id: string,
  expirationDate: string | null,
): boolean {
  return expirationDate == null && removed.has(id);
}
