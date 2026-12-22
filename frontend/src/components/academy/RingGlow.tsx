/**
 * Holo's ring on the brief and Done screens: the turquoise glow breathes
 * slowly (its strength 1 → 0.6 → 1 over 3 s, ease in/out). Reduce Motion keeps
 * it still at full strength, the same pixels as the static ring.
 */

import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

/**
 * The ring's resting shadowOpacity; the pulse scales it, never above.
 * Reduce Motion: parents pass their useReduceMotion() as `reduceMotion`.
 */
export const RING_GLOW_OPACITY = 0.35;
export const RING_PULSE_LOW = 0.6;
export const RING_PULSE_HALF_MS = 1500;

export const RingGlow: React.FC<{ reduceMotion: boolean; style: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ reduceMotion, style, children }) => {
  const strength = useSharedValue(1);

  useEffect(() => {
    // 4 Dec 2026: no endless pulse on Android, where each frame holds back taps and navigation.
    if (reduceMotion || Platform.OS === 'android') {
      cancelAnimation(strength);
      strength.value = 1;
      return;
    }
    strength.value = withRepeat(withTiming(RING_PULSE_LOW, { duration: RING_PULSE_HALF_MS, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(strength);
  }, [reduceMotion, strength]);

  const glow = useAnimatedStyle(() => ({ shadowOpacity: RING_GLOW_OPACITY * strength.value }));

  return (
    <Animated.View style={[style, glow]} testID="academy-ring">
      {children}
    </Animated.View>
  );
};
