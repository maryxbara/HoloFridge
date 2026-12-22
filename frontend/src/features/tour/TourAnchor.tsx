/**
 * Guided Tour — invisible anchor
 *
 * Drop `<TourAnchor id="…" />` INSIDE any element you want the tour to be
 * able to highlight. It renders as an absolutely-positioned, zero-impact,
 * non-interactive view that fills its parent, so it measures exactly the
 * parent's on-screen rect. It never affects layout, drawing or touches.
 */

import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { registerAnchor, unregisterAnchor } from './anchorRegistry';

interface TourAnchorProps {
  /** Target id referenced by tour steps (see steps.ts). */
  id: string;
}

export const TourAnchor: React.FC<TourAnchorProps> = ({ id }) => {
  const viewRef = useRef<View>(null);

  useEffect(() => {
    const view = viewRef.current;
    if (view) registerAnchor(id, view);
    return () => {
      if (view) unregisterAnchor(id, view);
    };
  }, [id]);

  return (
    <View
      ref={viewRef}
      pointerEvents="none"
      // collapsable=false keeps the native view alive so it can be measured.
      collapsable={false}
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
};
