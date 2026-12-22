/**
 * Scroll activity — one app-wide flag for "a scroll view is moving right now",
 * fed by the scroll view's own drag / momentum callbacks and read by things
 * that animate continuously (the Holo holograms) so they can rest while the
 * page moves (13 Oct: Home scroll stuttered on the phone).
 *
 * Why: every frame of a native-driven `Animated` loop is a synchronous update
 * of that layer on the main thread (Fabric re-resolves the layer: border,
 * shadow path, background). Home shows eight breathing Holos plus the tab
 * bar's, six animated layers each, at 120 Hz — that work alone can overrun the
 * frame budget while the scroll view is also compositing. Pausing the loops
 * for the duration of a scroll hands the frame back to the scroll.
 *
 * The flag is set on drag start and momentum start, cleared on momentum end;
 * a drag that ends without momentum clears it after a short settle window
 * (momentum, when there is any, begins inside that window). A safety timeout
 * clears it on its own in case a scroll view unmounts mid-fling and its end
 * event never arrives, so nothing stays frozen.
 *
 * No React state here: subscribers start and stop their loops imperatively,
 * so a scroll does not re-render anything.
 */

type Listener = (scrolling: boolean) => void;

/** A drag that ends without momentum: momentum, if any, begins well inside this window. */
export const SCROLL_SETTLE_MS = 100;
/** Longest a momentum phase may hold the flag without an end event. A long
 *  fling decelerates for close to 3 s; a shorter window restarted all the
 *  holograms mid-fling, which is the stutter it exists to prevent. */
export const SCROLL_SAFETY_MS = 3000;
/** A finger on the page always ends with onScrollEndDrag unless the view
 *  unmounts under it, so a slow drag must not time out at the fling window. */
export const DRAG_SAFETY_MS = 10_000;

const listeners = new Set<Listener>();
let scrolling = false;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (settleTimer) {
    clearTimeout(settleTimer);
    settleTimer = null;
  }
  if (safetyTimer) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
}

function set(next: boolean): void {
  if (scrolling === next) return;
  scrolling = next;
  listeners.forEach((l) => l(next));
}

/** A drag or a momentum phase started. */
export function scrollBegan(phase: 'drag' | 'momentum' = 'momentum'): void {
  clearTimers();
  set(true);
  safetyTimer = setTimeout(() => {
    safetyTimer = null;
    set(false);
  }, phase === 'drag' ? DRAG_SAFETY_MS : SCROLL_SAFETY_MS);
}

const dragBegan = (): void => scrollBegan('drag');
const momentumBegan = (): void => scrollBegan('momentum');

/** The scroll view came to rest. */
export function scrollEnded(): void {
  clearTimers();
  set(false);
}

/** The finger lifted; unless momentum begins within the settle window the scroll is over. */
export function dragEnded(): void {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = null;
    scrollEnded();
  }, SCROLL_SETTLE_MS);
}

export function isScrolling(): boolean {
  return scrolling;
}

/** Hears every change of the flag; returns the unsubscribe. */
export function subscribeScrollActivity(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Spread onto a ScrollView / FlatList whose movement should pause continuous motion. */
export const scrollActivityProps = {
  onScrollBeginDrag: dragBegan,
  onScrollEndDrag: dragEnded,
  onMomentumScrollBegin: momentumBegan,
  onMomentumScrollEnd: scrollEnded,
} as const;

type ScrollHandler<E> = (event: E) => void;

export interface ScrollPhaseHandlers<E> {
  onScrollBeginDrag?: ScrollHandler<E>;
  onScrollEndDrag?: ScrollHandler<E>;
  onMomentumScrollBegin?: ScrollHandler<E>;
  onMomentumScrollEnd?: ScrollHandler<E>;
}

/**
 * For a scroll view that already listens to these phases: the returned handlers
 * report the activity first, then call the view's own. Memoise the result where
 * the identities matter.
 */
export function withScrollActivity<E>(
  handlers: ScrollPhaseHandlers<E>,
): Required<ScrollPhaseHandlers<E>> {
  return {
    onScrollBeginDrag: (event) => {
      scrollBegan('drag');
      handlers.onScrollBeginDrag?.(event);
    },
    onScrollEndDrag: (event) => {
      dragEnded();
      handlers.onScrollEndDrag?.(event);
    },
    onMomentumScrollBegin: (event) => {
      scrollBegan('momentum');
      handlers.onMomentumScrollBegin?.(event);
    },
    onMomentumScrollEnd: (event) => {
      scrollEnded();
      handlers.onMomentumScrollEnd?.(event);
    },
  };
}

/** Test hook. */
export function resetScrollActivity(): void {
  clearTimers();
  scrolling = false;
  listeners.clear();
  appStateSub?.remove();
  appStateSub = null;
}

type AppStateLike = { addEventListener: (type: 'change', fn: (next: string) => void) => { remove: () => void } };

let appStateSub: { remove: () => void } | null = null;

/**
 * Clears the flag when the app leaves the foreground. A scroll view that
 * unmounts mid-fling (tab change, sheet, OS overlay) never fires end, and
 * without this the holograms stayed frozen until the safety timeout.
 * Installed once from App.tsx; idempotent.
 */
export function installScrollActivityGuard(AppState: AppStateLike = require('react-native').AppState): () => void {
  if (appStateSub) return () => {};
  appStateSub = AppState.addEventListener('change', (next) => {
    if (next !== 'active') scrollEnded();
  });
  return () => {
    appStateSub?.remove();
    appStateSub = null;
  };
}
