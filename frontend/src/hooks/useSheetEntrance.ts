/**
 * Sheet Entrance
 *
 * Spring-driven arrival for modal cards and sheets. Returns a style rather than
 * a wrapper component so it can be applied to the card node that already
 * exists — wrapping a sized card in another view would change its layout.
 *
 * Opacity runs on its own timing curve rather than off the spring, so the
 * spring's small overshoot can never push opacity past 1 and clip.
 */

import { useEffect } from 'react';
import {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import {
  REDUCED_TIMING,
  SCREEN_IN_TIMING,
  SHEET_RISE_DISTANCE,
  SHEET_SPRING,
} from '@/theme/motion';

export function useSheetEntrance() {
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(0);
  const travel = useSharedValue(1);

  useEffect(() => {
    opacity.value = withTiming(1, reduceMotion ? REDUCED_TIMING : SCREEN_IN_TIMING);
    travel.value = reduceMotion ? 0 : withSpring(0, SHEET_SPRING);
  }, [reduceMotion]);

  return useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateY: travel.value * SHEET_RISE_DISTANCE },
      { scale: 1 - travel.value * 0.02 },
    ],
  }), [reduceMotion]);
}
