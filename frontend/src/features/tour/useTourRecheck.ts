import { useEffect, useRef } from 'react';
import { navigationRef } from '@/navigation/navigationRef';
import { ROUTE_TO_PAGE } from './steps';
import { useTourStore } from './useTourStore';
import type { TourPageId } from './types';

const RECHECK_DELAY_MS = 650;

/**
 * Steps whose anchors only mount after an in-screen change (a tab, a
 * collapsed section) are skipped when the chapter starts. Call this with the
 * value that reveals them; when it changes, the page is offered its unseen
 * steps again, once the new anchors have laid out.
 */
export function useTourRecheck(pageId: TourPageId, key: unknown): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      if (!route || ROUTE_TO_PAGE[route] !== pageId) return;
      useTourStore.getState().maybeStartChapter(pageId);
    }, RECHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pageId, key]);
}
