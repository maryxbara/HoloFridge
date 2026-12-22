/**
 * useScrollArrows — shared scroll-position tracking for the floating up/down
 * chevrons (`ScrollArrows`), extracted from the Holo chat screens so every
 * scrollable page behaves identically.
 *
 * Visibility rules are the chat's:
 *   - Up chevron shows unless we're already at the top.
 *   - Down chevron shows unless we're already at the bottom.
 *   - Both hide when the content is shorter than one screen.
 *
 * The chat only ever recomputed on `onScroll`, which is enough there because it
 * auto-scrolls to the newest message on mount. A static page never emits a
 * scroll event until the user drags, so the metrics are also refreshed from
 * `onContentSizeChange` / `onLayout` — same predicates, just evaluated as soon
 * as the sizes are known.
 *
 * Android often skips `onScroll` during programmatic `scrollTo` / `scrollToEnd`
 * (and flings can stall mid-update), so we also refresh on drag start, drag end
 * and momentum end, and sync metrics after imperative scrolls — otherwise some
 * pages only ever show the down chevron. If a drag produces no scroll sample at
 * all we stop trusting the offset and show both chevrons, so the user is never
 * left without a way back up.
 *
 * The same callbacks also report scroll activity (see `scrollActivity.ts`), so
 * the Holo holograms rest while any page that uses these props is moving.
 */

import React from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { withScrollActivity } from '@/hooks/scrollActivity';

const THRESHOLD = 24;

/**
 * Native scroll events are delivered far more often than the chevrons can
 * meaningfully change. 16ms keeps Android flings in sync; 32ms was dropping
 * updates enough that `visibleUp` never flipped on some screens.
 */
const SCROLL_EVENT_THROTTLE = 16;

/** Anything with the imperative scroll API of a ScrollView or a FlatList. */
type ScrollableNode = {
  scrollTo?: (opts: { y?: number; animated?: boolean }) => void;
  scrollToOffset?: (opts: { offset: number; animated?: boolean }) => void;
  scrollToEnd?: (opts?: { animated?: boolean }) => void;
  getScrollResponder?: () => ScrollableNode | null | undefined;
};

export interface ScrollArrowsController<T> {
  /** Attach to the scrollable. */
  scrollRef: React.RefObject<T | null>;
  showScrollUp: boolean;
  showScrollDown: boolean;
  scrollToTop: () => void;
  scrollToBottom: () => void;
  /** Spread onto the scrollable to feed the arrows. */
  scrollProps: {
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    scrollEventThrottle: number;
    onContentSizeChange: (width: number, height: number) => void;
    onLayout: (event: LayoutChangeEvent) => void;
    onScrollBeginDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    onMomentumScrollBegin: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    onTouchMove: () => void;
  };
  /** Spread onto `<ScrollArrows />`. */
  arrowProps: {
    visibleUp: boolean;
    visibleDown: boolean;
    onUp: () => void;
    onDown: () => void;
  };
  /** Recompute after an imperative content change. */
  refresh: () => void;
}

export function useScrollArrows<T = any>(): ScrollArrowsController<T> {
  const scrollRef = React.useRef<T>(null);
  const [showScrollUp, setShowScrollUp] = React.useState(false);
  const [showScrollDown, setShowScrollDown] = React.useState(false);

  const metrics = React.useRef({ contentHeight: 0, layoutHeight: 0, offsetY: 0 });
  // Mirrors the rendered state so a scroll event can decide whether a React
  // update is needed without going through setState at all.
  const visibility = React.useRef({ up: false, down: false });
  // On some Android builds no scroll callback ever reaches JS, which pins the
  // offset at 0 and leaves the up chevron hidden for good. These two let us
  // notice that and offer both chevrons instead.
  const hasPosition = React.useRef(false);
  const positionUntrackable = React.useRef(false);
  const unknownPositionTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (unknownPositionTimer.current) clearTimeout(unknownPositionTimer.current);
    };
  }, []);

  const apply = React.useCallback(() => {
    if (!mountedRef.current) return;

    const { contentHeight, layoutHeight, offsetY } = metrics.current;
    const canScroll = contentHeight > layoutHeight + THRESHOLD;
    const atTop = offsetY <= THRESHOLD;
    const atBottom = offsetY >= contentHeight - layoutHeight - THRESHOLD;
    // The user is scrolling but no offset ever arrived: we cannot tell where we
    // are, so offer both directions rather than stranding them at the bottom.
    // Needs a measured viewport, otherwise `canScroll` is guesswork and short
    // pages would sprout chevrons they never had.
    const positionUnknown = positionUntrackable.current && layoutHeight > 0;

    const nextUp = canScroll && (positionUnknown || !atTop);
    const nextDown = canScroll && (positionUnknown || !atBottom);

    // The overwhelming majority of scroll events land on the same visibility
    // as the previous one. Bailing out here keeps a fast flick from queueing
    // dozens of no-op renders on screens with heavy content.
    if (nextUp === visibility.current.up && nextDown === visibility.current.down) return;

    visibility.current = { up: nextUp, down: nextDown };
    setShowScrollUp(nextUp);
    setShowScrollDown(nextDown);
  }, []);

  const ingestScrollEvent = React.useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      metrics.current = {
        contentHeight: contentSize.height,
        layoutHeight: layoutMeasurement.height,
        // Android overscroll can report negative Y; clamp so "at top" stays true.
        offsetY: Math.max(0, contentOffset.y),
      };
      hasPosition.current = true;
      apply();
    },
    [apply],
  );

  /**
   * Touch events reach us even when the scroll callbacks don't, so a drag with
   * no scroll sample behind it is how we notice the position is untrackable.
   * Deferred so a healthy scroll event wins the race and nothing flickers.
   */
  const handleTouchMove = React.useCallback(() => {
    if (hasPosition.current || positionUntrackable.current || unknownPositionTimer.current) return;
    unknownPositionTimer.current = setTimeout(() => {
      unknownPositionTimer.current = null;
      if (hasPosition.current) return;
      positionUntrackable.current = true;
      apply();
    }, 350);
  }, [apply]);

  const handleContentSizeChange = React.useCallback(
    (_width: number, height: number) => {
      metrics.current.contentHeight = height;
      apply();
    },
    [apply],
  );

  const handleLayout = React.useCallback(
    (event: LayoutChangeEvent) => {
      metrics.current.layoutHeight = event.nativeEvent.layout.height;
      apply();
    },
    [apply],
  );

  const resolveNode = React.useCallback((): ScrollableNode | null => {
    const node = scrollRef.current as ScrollableNode | null;
    if (!node) return null;
    if (node.scrollTo || node.scrollToOffset || node.scrollToEnd) return node;
    return node.getScrollResponder?.() ?? null;
  }, []);

  const scrollToTop = React.useCallback(() => {
    const node = resolveNode();
    if (!node) return;
    if (node.scrollTo) node.scrollTo({ y: 0, animated: true });
    else node.scrollToOffset?.({ offset: 0, animated: true });
    // Android often skips onScroll for imperative scrolls — sync immediately.
    metrics.current.offsetY = 0;
    apply();
  }, [resolveNode, apply]);

  const scrollToBottom = React.useCallback(() => {
    const node = resolveNode();
    if (!node) return;
    const maxY = Math.max(0, metrics.current.contentHeight - metrics.current.layoutHeight);
    // Prefer an explicit Y on Android — scrollToEnd alone sometimes won't emit
    // scroll events, leaving the up chevron stuck hidden.
    if (maxY > 0) {
      if (node.scrollTo) node.scrollTo({ y: maxY, animated: true });
      else if (node.scrollToOffset) node.scrollToOffset({ offset: maxY, animated: true });
      else node.scrollToEnd?.({ animated: true });
      metrics.current.offsetY = maxY;
      apply();
    } else {
      node.scrollToEnd?.({ animated: true });
    }
  }, [resolveNode, apply]);

  // Stable identities so spreading these onto a scrollable (or a memoized
  // <ScrollArrows />) does not invalidate it on every parent render.
  const scrollProps = React.useMemo(
    () => ({
      onScroll: ingestScrollEvent,
      scrollEventThrottle: SCROLL_EVENT_THROTTLE,
      onContentSizeChange: handleContentSizeChange,
      onLayout: handleLayout,
      // Momentum start only reports activity; the arrows did not listen to it
      // before and the next `onScroll` sample refreshes them anyway.
      ...withScrollActivity<NativeSyntheticEvent<NativeScrollEvent>>({
        onScrollBeginDrag: ingestScrollEvent,
        onScrollEndDrag: ingestScrollEvent,
        onMomentumScrollEnd: ingestScrollEvent,
      }),
      onTouchMove: handleTouchMove,
    }),
    [ingestScrollEvent, handleTouchMove, handleContentSizeChange, handleLayout],
  );

  const arrowProps = React.useMemo(
    () => ({
      visibleUp: showScrollUp,
      visibleDown: showScrollDown,
      onUp: scrollToTop,
      onDown: scrollToBottom,
    }),
    [showScrollUp, showScrollDown, scrollToTop, scrollToBottom],
  );

  return {
    scrollRef,
    showScrollUp,
    showScrollDown,
    scrollToTop,
    scrollToBottom,
    scrollProps,
    arrowProps,
    refresh: apply,
  };
}

export default useScrollArrows;
