/**
 * Guided Tour — scroll host registration
 *
 * Render `<TourScrollHost pageId="…" scrollRef={scrollViewRef} />` once in a
 * screen that owns a vertical ScrollView, passing the screen's EXISTING ref.
 * It renders nothing and has zero impact outside the tour; it only lets the
 * overlay auto-scroll an off-screen tour target into view before showing the
 * glow and card together.
 */

import { useEffect } from 'react';
import type React from 'react';
import type { ScrollView } from 'react-native';
import { registerScrollHost, unregisterScrollHost } from './anchorRegistry';
import type { TourPageId } from './types';

interface TourScrollHostProps {
  pageId: TourPageId;
  /** The screen's existing ScrollView ref — not created by the tour. */
  scrollRef: React.RefObject<ScrollView | null>;
}

export const TourScrollHost: React.FC<TourScrollHostProps> = ({
  pageId,
  scrollRef,
}) => {
  useEffect(() => {
    registerScrollHost(pageId, scrollRef);
    return () => unregisterScrollHost(pageId, scrollRef);
  }, [pageId, scrollRef]);

  return null;
};
