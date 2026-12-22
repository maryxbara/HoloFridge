/**
 * Aisle order for in-store mode (reference `shopping/03-in-store.jpg`): one
 * aisle at a time, in list order. "Skip aisle" sends the aisle to the back of
 * the queue; it comes round again once every other aisle is done.
 */

export interface AisleState {
  key: string;
  /** Lines still to pick: not in the cart and not marked not found. */
  remaining: number;
}

/** First aisle with something left that was not skipped, then skipped ones in the order they were skipped. */
export function pickAisle(aisles: AisleState[], skipped: string[]): string | null {
  const open = aisles.filter((a) => a.remaining > 0);
  const fresh = open.find((a) => !skipped.includes(a.key));
  if (fresh) return fresh.key;
  for (const key of skipped) {
    if (open.some((a) => a.key === key)) return key;
  }
  return null;
}

export function skipAisle(skipped: string[], key: string): string[] {
  return [...skipped.filter((k) => k !== key), key];
}

/** The aisle after `current`: what Skip (or finishing `current`) moves to. */
export function nextAisle(aisles: AisleState[], skipped: string[], current: string): string | null {
  return pickAisle(
    aisles.filter((a) => a.key !== current),
    skipAisle(skipped, current),
  );
}
