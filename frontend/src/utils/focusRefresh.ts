/**
 * Focus-refresh window for tab screens. Kept free of store imports so a screen
 * can use it without pulling the prefetch module (and every store behind it).
 */

/**
 * How old a tab's data may be before coming back to the tab reloads it. Tab
 * screens never unmount, and every mutation already updates the stores, so a
 * focus inside this window has nothing new to fetch; without it each switch
 * re-ran the tab's whole load (inventory, lists, insights, achievements…),
 * and every list that arrived re-rendered all five tabs. Pull-to-refresh and
 * mutations do not go through this window.
 */
export const FOCUS_REFRESH_MAX_AGE_MS = 30_000;

/**
 * Per-tab "last refreshed" clock for screens whose focus load is a batch of
 * store actions. `shouldRefreshOnFocus(key)` answers once per window and
 * records the answer, so the batch runs at most once per `maxAgeMs`.
 */
const lastFocusRefreshAt: Record<string, number> = {};

export function shouldRefreshOnFocus(key: string, maxAgeMs: number = FOCUS_REFRESH_MAX_AGE_MS): boolean {
  const now = Date.now();
  if (now - (lastFocusRefreshAt[key] ?? 0) < maxAgeMs) return false;
  lastFocusRefreshAt[key] = now;
  return true;
}

/** Forget every window (sign-out: the next account must load fresh). */
export function resetFocusRefresh(): void {
  Object.keys(lastFocusRefreshAt).forEach((key) => delete lastFocusRefreshAt[key]);
}
