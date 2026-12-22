/**
 * Hide-on-scroll for the "+" button: it steps aside while the page moves down
 * and comes back on any move up, at the top or the end of the page, and as soon
 * as the page comes to rest (the same app-wide flag that rests the holograms,
 * see `scrollActivity.ts`).
 *
 * The screen feeds `onScroll`; the button reads `controller` with
 * `useHiddenByScroll`, so only the button re-renders when it toggles — the
 * screen never does. Tab screens never unmount, so an unfocused screen ignores
 * scroll events and every focus change starts visible.
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { subscribeScrollActivity } from '@/hooks/scrollActivity';

/** Points moved in one direction before the button toggles, so jitters do not. */
export const HIDE_ON_SCROLL_THRESHOLD = 12;
/** Within this distance of the top or the end the button always shows. */
const EDGE = 8;

export interface HideOnScrollController {
  isHidden: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

export interface HideOnScroll {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  controller: HideOnScrollController;
}

export function useHideOnScroll(focused: boolean): HideOnScroll {
  const hiddenRef = useRef(false);
  const listeners = useRef(new Set<() => void>());
  const lastY = useRef(0);
  const travel = useRef(0);
  const focusedRef = useRef(focused);

  const setHidden = useCallback((next: boolean) => {
    if (hiddenRef.current === next) return;
    hiddenRef.current = next;
    listeners.current.forEach((l) => l());
  }, []);

  useEffect(() => {
    focusedRef.current = focused;
    travel.current = 0;
    setHidden(false);
  }, [focused, setHidden]);

  useEffect(
    () =>
      subscribeScrollActivity((scrolling) => {
        if (!scrolling) {
          travel.current = 0;
          setHidden(false);
        }
      }),
    [setHidden],
  );

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!focusedRef.current) return;
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const y = Math.max(0, contentOffset.y);
      const dy = y - lastY.current;
      lastY.current = y;
      if (y <= EDGE || y >= contentSize.height - layoutMeasurement.height - EDGE) {
        travel.current = 0;
        setHidden(false);
        return;
      }
      if (dy === 0) return;
      if (Math.sign(dy) !== Math.sign(travel.current)) travel.current = 0;
      travel.current += dy;
      if (travel.current > HIDE_ON_SCROLL_THRESHOLD) setHidden(true);
      else if (travel.current < -HIDE_ON_SCROLL_THRESHOLD) setHidden(false);
    },
    [setHidden],
  );

  const controller = useMemo<HideOnScrollController>(
    () => ({
      isHidden: () => hiddenRef.current,
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
    }),
    [],
  );

  return { onScroll, controller };
}

const NEVER: HideOnScrollController = { isHidden: () => false, subscribe: () => () => {} };

export function useHiddenByScroll(controller?: HideOnScrollController): boolean {
  const c = controller ?? NEVER;
  return useSyncExternalStore(c.subscribe, c.isHidden, c.isHidden);
}
