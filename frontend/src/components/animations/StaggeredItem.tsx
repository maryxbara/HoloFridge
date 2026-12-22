/**
 * Staggered Item
 *
 * Entrance for rows in a product list. Only the first few rows are staggered —
 * past that the delay would be felt as lag rather than polish, so later rows
 * (and every row of a long scroll) appear immediately.
 */

import React, { useEffect } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import {
  CARD_RISE_DISTANCE,
  REDUCED_TIMING,
  SCREEN_IN_TIMING,
  getStaggerDelay,
  isStaggered,
} from '@/theme/motion';

interface StaggeredItemProps {
  index: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Transforms don't affect layout, so measurements taken here stay accurate. */
  onLayout?: (event: LayoutChangeEvent) => void;
}

export const StaggeredItem: React.FC<StaggeredItemProps> = React.memo(({
  index,
  children,
  style,
  onLayout,
}) => {
  const reduceMotion = useReduceMotion();
  const animates = isStaggered(index);
  const progress = useSharedValue(animates ? 0 : 1);

  useEffect(() => {
    if (!animates) {
      progress.value = 1;
      return;
    }
    progress.value = withDelay(
      getStaggerDelay(index),
      withTiming(1, reduceMotion ? REDUCED_TIMING : SCREEN_IN_TIMING),
    );
  }, [animates, index, reduceMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: reduceMotion ? 0 : (1 - progress.value) * CARD_RISE_DISTANCE },
    ],
  }), [reduceMotion]);

  return (
    <Animated.View style={[style, animatedStyle]} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
});

StaggeredItem.displayName = 'StaggeredItem';
