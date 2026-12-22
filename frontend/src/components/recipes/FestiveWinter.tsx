/**
 * The winter table's festive dress. 24 Nov 2026 (Mariia picked "Pine velvet" A1):
 * the card and the hero are deep pine green in BOTH themes, with a gold hairline,
 * a soft gold glow, a whole gold-outlined tree with warm lights, six velvet-red
 * baubles and a red velvet bow on top. Slow sparse snow (off with Reduce Motion).
 * Holo in his scarf stays the hero. `festiveColors` still themes the page around it.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useReduceMotion } from '@/hooks/useReduceMotion';

export const XMAS = {
  red: '#9E2B2B',
  redSoft: '#C2453D',
  pine: '#1E4D3A',
  pineDeep: '#0E1F18',
  gold: '#D9C08A',
  goldSoft: '#EBD9B0',
  ivory: '#FFFDF8',
} as const;

export function festiveColors(dark: boolean) {
  return dark
    ? { bg: ['#2C6B50', '#173A2B', XMAS.pineDeep] as const, border: 'rgba(217,192,138,0.5)', accent: XMAS.gold, accentSoft: XMAS.goldSoft, ink: '#F6F1E6', muted: 'rgba(246,241,230,0.72)', pillBg: 'rgba(217,192,138,0.10)', pillBorder: 'rgba(217,192,138,0.55)', flake: '#FFFFFF' }
    : { bg: ['#FFFDF8', '#F6EFE6', '#EFE3D6'] as const, border: 'rgba(158,43,43,0.28)', accent: XMAS.red, accentSoft: XMAS.red, ink: '#141615', muted: 'rgba(20,22,21,0.6)', pillBg: 'rgba(255,255,255,0.78)', pillBorder: 'rgba(158,43,43,0.4)', flake: '#C9D9D6' };
}

/** Pine velvet: the card / hero palette, the same in light and dark. */
export const VELVET = {
  bg: ['#2F7A5A', '#1E4D3A', '#0E1F18'] as const,
  border: 'rgba(217,192,138,0.5)',
  accent: XMAS.gold,
  accentSoft: XMAS.goldSoft,
  ink: '#F6F1E6',
  muted: 'rgba(246,241,230,0.72)',
  pillBg: 'rgba(14,31,24,0.45)',
  pillBorder: 'rgba(217,192,138,0.55)',
  flake: '#FFFFFF',
} as const;

/** Green velvet, gold glow behind the tree, snow; the tree is placed by the caller. */
export function VelvetBackdrop({ height, glow }: { height: number; glow?: { left: number; top: number; size: number } }) {
  return (
    <>
      <LinearGradient colors={[...VELVET.bg]} start={{ x: 0.85, y: 0.85 }} end={{ x: 0.1, y: 0 }} style={StyleSheet.absoluteFill} />
      {glow ? (
        <Svg pointerEvents="none" style={{ position: 'absolute', left: glow.left, top: glow.top }} width={glow.size} height={glow.size}>
          <Defs>
            <RadialGradient id="vglow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#EBD9B0" stopOpacity={0.32} />
              <Stop offset="1" stopColor="#EBD9B0" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={glow.size / 2} cy={glow.size / 2} r={glow.size / 2} fill="url(#vglow)" />
        </Svg>
      ) : null}
      <Snow height={height} color={VELVET.flake} />
    </>
  );
}

const TREE = require('@/assets/holo/xmas_tree_gifts.png');
const TREE_RATIO = 640 / 1014;

/** The real lux tree with warm lights and red gifts (Flow, 9 Dec 2026). Height = size * 1.45, keeps the old footprint. */
export function GoldTree({ size, style }: { size: number; style?: object }) {
  const h = Math.round(size * 1.45);
  return (
    <Image
      pointerEvents="none"
      source={TREE}
      style={[{ position: 'absolute', width: Math.round(h * TREE_RATIO), height: h }, style]}
      contentFit="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

/** Background, glow, ribbon and snow; children render on top. */
export function FestiveBackdrop({ dark, height, ribbonTop = 0.4 }: { dark: boolean; height: number; ribbonTop?: number }) {
  const c = festiveColors(dark);
  return (
    <>
      <LinearGradient colors={[...c.bg]} start={{ x: 0.9, y: 0 }} end={{ x: 0.1, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* satin ribbon: one vertical band near the right edge, one horizontal band below the title */}
      <View pointerEvents="none" style={[styles.ribbonV, { backgroundColor: dark ? XMAS.redSoft : XMAS.redSoft, opacity: dark ? 0.85 : 0.9 }]} />
      <View pointerEvents="none" style={[styles.ribbonH, { top: Math.round(height * ribbonTop), backgroundColor: XMAS.redSoft, opacity: dark ? 0.85 : 0.9 }]} />
      <Snow height={height} color={c.flake} />
    </>
  );
}

function Snow({ height, color }: { height: number; color: string }) {
  const reduceMotion = useReduceMotion();
  const flakes = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const r = (n: number) => ((Math.sin(i * 97.13 + n * 13.7) + 1) / 2);
        return { left: `${Math.round(r(1) * 96)}%` as const, size: 2 + Math.round(r(2) * 3), duration: 7000 + Math.round(r(3) * 8000), delay: Math.round(r(4) * 7000), opacity: 0.35 + r(5) * 0.5 };
      }),
    [],
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flakes.map((f, i) => (
        <Flake key={i} {...f} height={height} color={color} still={reduceMotion} />
      ))}
    </View>
  );
}

function Flake({ left, size, duration, delay, opacity, height, color, still }: { left: `${number}%`; size: number; duration: number; delay: number; opacity: number; height: number; color: string; still: boolean }) {
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.timing(y, { toValue: 1, duration, delay, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [y, duration, delay, still]);
  const translateY = y.interpolate({ inputRange: [0, 1], outputRange: [-12, height + 12] });
  const staticTop = (delay / 7000) * height;
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left,
        top: still ? staticTop : 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity,
        transform: still ? [] : [{ translateY }],
      }}
    />
  );
}

const styles = StyleSheet.create({
  ribbonV: { position: 'absolute', top: 0, bottom: 0, right: '13%', width: 11 },
  ribbonH: { position: 'absolute', left: 0, right: 0, height: 11 },
});
