/**
 * PulseGlow Component
 *
 * A reusable animated glow effect that pulses behind content.
 * Uses a radial gradient image tinted to the specified color,
 * with animated opacity and scale for a breathing effect.
 * Runs entirely on the native thread (useNativeDriver: true).
 *
 * Two modes:
 * 1. Fixed dimensions: provide contentWidth and contentHeight
 * 2. Dynamic dimensions: omit dimensions, component measures children
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Animated, StyleSheet, View, ViewStyle, StyleProp, LayoutChangeEvent } from 'react-native';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useReduceMotion } from '@/hooks/useReduceMotion';

// The shared radial glow asset (white, fades from center to edge)
const radialGlowSource = require('@/assets/images/radial-glow.png');

export interface PulseGlowProps {
  /** The color to tint the glow */
  glowColor: string;
  /** Width of the content being wrapped (optional - measured if not provided) */
  contentWidth?: number;
  /** Height of the content being wrapped (optional - measured if not provided) */
  contentHeight?: number;
  /** Minimum glow radius (at animation start) */
  minRadius: number;
  /** Maximum glow radius (at animation peak) */
  maxRadius: number;
  /** Minimum opacity (at animation start) */
  minOpacity: number;
  /** Maximum opacity (at animation peak) */
  maxOpacity: number;
  /** Duration of one animation leg in ms (default 2000) */
  duration?: number;
  /** The content to render with the glow behind it */
  children: React.ReactNode;
  /** Optional style for the container */
  style?: StyleProp<ViewStyle>;
}

export const PulseGlow: React.FC<PulseGlowProps> = React.memo(({
  glowColor,
  contentWidth: providedWidth,
  contentHeight: providedHeight,
  minRadius,
  maxRadius,
  minOpacity,
  maxOpacity,
  duration = 2000,
  children,
  style,
}) => {
  const animValue = useRef(new Animated.Value(0)).current;
  const isFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);

  // Use provided dimensions or measured dimensions
  const contentWidth = providedWidth ?? measuredSize?.width ?? 0;
  const contentHeight = providedHeight ?? measuredSize?.height ?? 0;
  const hasDimensions = contentWidth > 0 && contentHeight > 0;

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    if (providedWidth === undefined || providedHeight === undefined) {
      const { width, height } = event.nativeEvent.layout;
      setMeasuredSize({ width, height });
    }
  }, [providedWidth, providedHeight]);

  // Under Reduce Motion the glow rests at its smallest, faintest frame.
  useEffect(() => {
    if (!isFocused || reduceMotion) return;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(animValue, {
          toValue: 1,
          duration,
          useNativeDriver: true,
        }),
        Animated.timing(animValue, {
          toValue: 0,
          duration,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [animValue, duration, isFocused, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) animValue.setValue(0);
  }, [animValue, reduceMotion]);

  // Calculate sizes
  // Glow extends maxRadius beyond content on each side
  const glowWidth = contentWidth + 2 * maxRadius;
  const glowHeight = contentHeight + 2 * maxRadius;
  
  // Scale animates uniformly - use the larger dimension to compute scale factor
  // so the glow shrinks proportionally from max to min radius
  const contentSize = Math.max(contentWidth, contentHeight);
  const glowSizeAtMax = contentSize + 2 * maxRadius;
  const glowSizeAtMin = contentSize + 2 * minRadius;
  const minScale = glowSizeAtMax > 0 ? glowSizeAtMin / glowSizeAtMax : 0.5;
  const maxScale = 1.0;

  // Interpolate opacity and scale
  const animatedOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [minOpacity, maxOpacity],
  });

  const animatedScale = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [minScale, maxScale],
  });

  return (
    <View style={[styles.container, style]} onLayout={onLayout}>
      {/* Glow layer - positioned behind content, only render when we have dimensions */}
      {hasDimensions && (
        <Animated.Image
          source={radialGlowSource}
          style={[
            styles.glowImage,
            {
              width: glowWidth,
              height: glowHeight,
              // Position so centre of glow coincides with centre of content
              top: -maxRadius,
              left: -maxRadius,
              tintColor: glowColor,
              opacity: animatedOpacity,
              transform: [{ scale: animatedScale }],
            },
          ]}
          resizeMode="stretch"
        />
      )}
      {/* Content layer */}
      <View style={styles.content}>
        {children}
      </View>
    </View>
  );
});

PulseGlow.displayName = 'PulseGlow';

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowImage: {
    position: 'absolute',
    pointerEvents: 'none',
  },
  content: {
    position: 'relative',
  },
});
