/**
 * A right answer's moment (board A1): a soft turquoise glow and sparkles
 * around what was answered, once, in about 600 ms. One tween drives it all;
 * under Reduce Motion the glow is simply on and there are no sparkles.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius } from '@/theme';

const BURST_MS = 600;

/** Angle (deg), dash or dot: spread around the box, slightly uneven like the board. */
const SPARKS: readonly { a: number; dash: boolean }[] = [
  { a: -100, dash: true },
  { a: -62, dash: false },
  { a: -28, dash: true },
  { a: 8, dash: false },
  { a: 38, dash: true },
  { a: 74, dash: false },
  { a: 104, dash: true },
  { a: 140, dash: false },
  { a: 170, dash: true },
  { a: 206, dash: false },
  { a: 236, dash: true },
  { a: 262, dash: false },
];

export function AnswerBurst({ play, reduceMotion, glow = true, style, children }: { play: string | null; reduceMotion: boolean; glow?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { colors } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const p = useSharedValue(play ? 1 : 0);
  useEffect(() => {
    if (!play) {
      p.value = 0;
      return;
    }
    if (reduceMotion) {
      p.value = 1;
      return;
    }
    p.value = 0;
    p.value = withTiming(1, { duration: BURST_MS, easing: Easing.out(Easing.cubic) });
  }, [play, reduceMotion, p]);
  const lit = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 0.3, 1], [0, 1, 0.7]) }));
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((b) => (Math.abs(b.w - width) < 1 && Math.abs(b.h - height) < 1 ? b : { w: width, h: height }));
  };

  return (
    <View onLayout={onLayout} style={style}>
      {children}
      {play ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="academy-answer-burst">
          {glow ? <Animated.View style={[styles.glow, { borderColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise }, lit]} /> : null}
          {!reduceMotion && box.w > 0 ? SPARKS.map((s, i) => <Spark key={i} a={s.a} dash={s.dash} w={box.w} h={box.h} p={p} color={i % 2 ? colors.glowTurquoise : colors.deepTurquoise} />) : null}
        </View>
      ) : null}
    </View>
  );
}

function Spark({ a, dash, w, h, p, color }: { a: number; dash: boolean; w: number; h: number; p: SharedValue<number>; color: string }) {
  const rad = (a * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 + 6;
  const ry = h / 2 + 6;
  const style = useAnimatedStyle(() => {
    const k = interpolate(p.value, [0, 1], [0.9, 1.14]);
    return {
      opacity: interpolate(p.value, [0, 0.2, 1], [0, 1, 0]),
      transform: [{ translateX: cx + Math.cos(rad) * rx * k }, { translateY: cy + Math.sin(rad) * ry * k }, { rotate: `${a}deg` }],
    };
  });
  return <Animated.View style={[styles.spark, dash ? styles.dash : styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: 1, borderRadius: borderRadius.large, shadowOpacity: 0.9, shadowRadius: 22, shadowOffset: { width: 0, height: 0 } },
  spark: { position: 'absolute', left: 0, top: 0 },
  dot: { width: 4, height: 4, borderRadius: 2, marginLeft: -2, marginTop: -2 },
  dash: { width: 10, height: 2, borderRadius: 1, marginLeft: -5, marginTop: -1 },
});
