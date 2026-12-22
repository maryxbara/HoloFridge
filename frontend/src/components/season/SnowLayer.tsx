/**
 * Quiet background snow (25 Nov 2026): 16 small flakes drifting down for
 * 16–28 s each, behind everything and never touchable. With Reduce Motion the
 * flakes stand still.
 */

import React, { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { isDarkColor } from '@/season/winter';

const COUNT = 16;
/** Light theme (27 Nov 2026, Mariia: "white, not blue", then "soft lux"): fewer, softer white flakes with a diffuse halo, a few larger ones drifting slower. */
const COUNT_LIGHT = 22;



/** Deterministic pseudo-random so the snow looks the same on every render. */
const rand = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * 3 Dec 2026 (Android users: "stuck and slow"): every screen draws its own snow
 * and screens under the current one stay mounted, so the flakes of five screens
 * were all animating at once. Snow now runs only on the screen in front, and
 * Android draws half the flakes.
 */
function useScreenFocused(): boolean {
  const nav = React.useContext(NavigationContext);
  const [focused, setFocused] = React.useState(() => (nav ? nav.isFocused() : true));
  useEffect(() => {
    if (!nav) return;
    setFocused(nav.isFocused());
    const a = nav.addListener('focus', () => setFocused(true));
    const b = nav.addListener('blur', () => setFocused(false));
    return () => {
      a();
      b();
    };
  }, [nav]);
  return focused;
}

const ANDROID = Platform.OS === 'android';
/**
 * 4 Dec 2026 (Mariia: on Android widgets and pages would not open, only scrolling worked): every
 * Reanimated frame on Android (new architecture) is a UI commit that holds back taps and navigation.
 * On Android the flakes now stand still, scattered over the screen; iOS keeps them falling.
 */
const STILL_ON_ANDROID = ANDROID;

export const SnowLayer: React.FC<{ testID?: string }> = ({ testID = 'winter-snow' }) => {
  const focused = useScreenFocused();
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();
  const dark = isDarkColor(String(colors.background));
  const still = useReduceMotion();
  const flakes = useMemo(() => Array.from({ length: Math.round((dark ? COUNT : COUNT_LIGHT) * (ANDROID ? 0.5 : 1)) }, (_, i) => i), [dark]);
  if (!focused) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID={testID}>
      {flakes.map((i) => (
        <LoopFlake key={i} i={i} w={width} h={height} dark={dark} still={still || STILL_ON_ANDROID} />
      ))}
    </View>
  );
};

/** A flake that loops forever: first fall from its random start, then full falls. */
const LoopFlake: React.FC<{ i: number; w: number; h: number; dark: boolean; still: boolean }> = ({ i, w, h, dark, still }) => {
  const size = dark ? 1.6 + rand(i, 1) * 2.6 : 2 + Math.pow(rand(i, 1), 2) * 5;
  const x = rand(i, 2) * w;
  const drift = (rand(i, 3) - 0.5) * 30;
  const duration = (16000 + rand(i, 4) * 12000) * (dark ? 1 : 1.25);
  const start = rand(i, 5);
  const p = useSharedValue(start);
  useEffect(() => {
    if (still) return;
    p.value = start;
    p.value = withTiming(1, { duration: duration * (1 - start), easing: Easing.linear }, (done) => {
      'worklet';
      if (!done) return;
      p.value = 0;
      p.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false);
    });
  }, [still, duration, start, p]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -10 + p.value * (h + 20) }, { translateX: p.value * drift }],
  }));
  return (
    <Animated.View
      style={[
        styles.flake,
        { left: x, width: size, height: size, borderRadius: size / 2, opacity: dark ? 0.35 + rand(i, 6) * 0.45 : 0.55 + rand(i, 6) * 0.35, backgroundColor: '#FFFFFF' },
        !dark && !ANDROID && styles.lightFlake,
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  flake: { position: 'absolute', top: 0 },
  lightFlake: { shadowColor: '#7F9C98', shadowOpacity: 0.28, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
});
