/**
 * Guided Tour — anchor registry
 *
 * TourAnchor components register their native view here so the overlay can
 * measure the on-screen rectangle of a tour target without changing any
 * existing component tree or styles.
 */

import type React from 'react';
import type { ScrollView, View } from 'react-native';
import type { TourPageId, TourTargetRect } from './types';

type AnchorEntry = { view: View };

const anchors = new Map<string, AnchorEntry>();
const listeners = new Set<() => void>();

/**
 * Per-page scroll containers registered by <TourScrollHost/>, so the overlay
 * can bring an off-screen target into view before showing glow + card.
 */
const scrollHosts = new Map<TourPageId, React.RefObject<ScrollView | null>>();

export function registerScrollHost(
  pageId: TourPageId,
  ref: React.RefObject<ScrollView | null>,
): void {
  scrollHosts.set(pageId, ref);
}

export function unregisterScrollHost(
  pageId: TourPageId,
  ref: React.RefObject<ScrollView | null>,
): void {
  if (scrollHosts.get(pageId) === ref) scrollHosts.delete(pageId);
}

export function hasScrollHost(pageId: TourPageId): boolean {
  return !!scrollHosts.get(pageId)?.current;
}

/**
 * Scroll the page's registered container so the anchor sits comfortably
 * inside the viewport (roughly one third from the top). Resolves true when a
 * scroll was issued — callers should wait for the scroll to settle and then
 * re-measure. No-op (false) when the page has no host or measuring fails.
 */
export function scrollAnchorIntoView(
  pageId: TourPageId,
  anchorId: string,
  targetOffsetFromTop: number,
): Promise<boolean> {
  const host = scrollHosts.get(pageId)?.current;
  const entry = anchors.get(anchorId);
  if (!host || !entry) return Promise.resolve(false);

  // measureLayout needs a REF to the scroll content's native component.
  // Passing the numeric node handle is rejected on new-architecture RN
  // ("ref.measureLayout must be called with a ref to a native component"),
  // which silently broke auto-scroll. Prefer the inner-view ref; fall back
  // to the legacy node handle for hosts that only expose that.
  type ScrollHostLike = {
    getInnerViewRef?: () => unknown;
    getInnerViewNode?: () => number;
    getNode?: () => ScrollHostLike;
    scrollTo?: (opts: { x?: number; y?: number; animated?: boolean }) => void;
  };
  let hostLike = host as unknown as ScrollHostLike;
  if (!hostLike.getInnerViewRef && !hostLike.getInnerViewNode && hostLike.getNode) {
    // Animated wrappers (Reanimated/RN Animated) may hide the ScrollView
    // instance behind getNode().
    try {
      hostLike = hostLike.getNode() ?? hostLike;
    } catch {
      /* keep original */
    }
  }
  const inner = hostLike.getInnerViewRef?.() ?? hostLike.getInnerViewNode?.();
  if (inner == null) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const timeout = setTimeout(() => finish(false), 300);
    try {
      // Position relative to the scroll content — independent of the current
      // scroll offset, so no offset tracking is needed. The cast covers both
      // shapes measureLayout accepts (native-component ref or legacy handle).
      entry.view.measureLayout(
        inner as unknown as number,
        (_x, y) => {
          clearTimeout(timeout);
          try {
            (hostLike.scrollTo ?? host.scrollTo).call(hostLike.scrollTo ? hostLike : host, {
              y: Math.max(0, y - targetOffsetFromTop),
              animated: true,
            });
            finish(true);
          } catch {
            finish(false);
          }
        },
        () => {
          clearTimeout(timeout);
          finish(false);
        },
      );
    } catch {
      clearTimeout(timeout);
      finish(false);
    }
  });
}

export function registerAnchor(id: string, view: View): void {
  anchors.set(id, { view });
  listeners.forEach((l) => l());
}

export function unregisterAnchor(id: string, view: View): void {
  const entry = anchors.get(id);
  // Only remove if it is still the same view (a remount may have re-registered).
  if (entry && entry.view === view) {
    anchors.delete(id);
    listeners.forEach((l) => l());
  }
}

export function hasAnchor(id: string): boolean {
  return anchors.has(id);
}

/** Notifies when the set of registered anchors changes. */
export function subscribeAnchors(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Measure an anchor's window rect. Resolves null when the anchor is not
 * registered or cannot be measured (unmounted, zero-size, off-screen).
 */
export function measureAnchor(id: string): Promise<TourTargetRect | null> {
  const entry = anchors.get(id);
  if (!entry) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (rect: TourTargetRect | null) => {
      if (!settled) {
        settled = true;
        resolve(rect);
      }
    };
    // measureInWindow never calls back for detached views — guard with a timeout.
    const timeout = setTimeout(() => finish(null), 300);
    try {
      entry.view.measureInWindow((x, y, width, height) => {
        clearTimeout(timeout);
        if (
          typeof x !== 'number' ||
          typeof y !== 'number' ||
          !width ||
          !height ||
          Number.isNaN(x) ||
          Number.isNaN(y)
        ) {
          finish(null);
        } else {
          finish({ x, y, width, height });
        }
      });
    } catch {
      clearTimeout(timeout);
      finish(null);
    }
  });
}
