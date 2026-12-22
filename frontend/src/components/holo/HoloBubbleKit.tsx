/**
 * The one way Holo speaks (references `shopping/07`, `shopping/08`; Mariia,
 * 9 Oct: "all bubbles, messages and suggestions from Holo in this style"):
 * a frosted backdrop, Holo sharp above it, three shrinking dots, then glass
 * bubbles that spring out one after another. Each bubble is a tile, a small
 * coloured eyebrow, one sentence and a round action.
 *
 * Shared by the Shopping List bubbles and the widget suggestion bubbles.
 */

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/hooks/useTheme';
import { glowBubbleText } from './GlowBubble';
import { borderRadius, spacing } from '@/theme';

export const BUBBLE_STAGGER_MS = 60;
// Positions measured on the 07/08 references (393 pt wide).
export const BUBBLE_STACK_LEFT = 46;
export const BUBBLE_STACK_RIGHT = 18;
export const BUBBLE_STEP_INSET = 7;
export const BUBBLE_GAP_BELOW_HOLO = 42;

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(!!v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return reduce;
}

/** Springs each child in from the Holo icon, one after another. */
export const FlyIn: React.FC<{ index: number; reduce: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ index, reduce, children, style }) => {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    const anim = Animated.spring(v, { toValue: 1, delay: index * BUBBLE_STAGGER_MS, damping: 16, stiffness: 220, mass: 0.8, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [v, index, reduce]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * The three shrinking dots that lead from the Holo icon to the first bubble.
 * Light theme uses the deep turquoise at near-full opacity: the mint dots were
 * barely visible on the pale frosted backdrop (Mariia, 9 Oct).
 */
export const Trail: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <View style={[styles.trail, style]} pointerEvents="none" testID="holo-trail">
      {[6, 5, 4].map((size, i) => (
        <View
          key={size}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: isLight ? colors.deepTurquoise : colors.mintTeal,
            opacity: isLight ? 1 - i * 0.12 : 0.9 - i * 0.2,
            marginTop: i === 0 ? 0 : 7,
            marginRight: i * 3,
          }}
        />
      ))}
    </View>
  );
};

/** Frosted backdrop behind the bubbles (sharp on Android, where the blur is unavailable). */
export const BubbleBackdrop: React.FC = () => {
  const colors = useTheme().colors;
  return (
    <>
      {Platform.OS === 'ios' ? <BlurView intensity={55} tint={colors.scheme === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? 'rgba(0, 0, 0, 0.30)' : 'rgba(0, 0, 0, 0.55)' }]} />
    </>
  );
};

export interface BubbleFrameProps {
  /** What sits in the tinted tile (a HoloEmoji or an icon). */
  tile: React.ReactNode;
  eyebrow: string;
  /** Eyebrow colour; mint by default, amber for "running low" style warnings. */
  eyebrowTone?: 'teal' | 'warning';
  text: string;
  /** One small line under the sentence (the exact recipe Holo means). */
  detail?: string | null;
  /** The round control on the right. */
  action?: React.ReactNode;
}

export const BubbleFrame: React.FC<BubbleFrameProps> = ({ tile, eyebrow, eyebrowTone = 'teal', text, detail, action }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.tile,
          {
            backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)',
            borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)',
          },
        ]}
      >
        {tile}
      </View>
      <View style={styles.textBlock}>
        <Text style={[styles.eyebrow, { color: eyebrowTone === 'warning' ? colors.warning : colors.mintTeal }]} numberOfLines={1}>
          {eyebrow}
        </Text>
        <Text style={[styles.body, { color: colors.text }]}>{text}</Text>
        {detail ? (
          <Text style={[styles.detail, { color: colors.mintTeal }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
};

export const bubbleKitStyles = StyleSheet.create({
  content: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  roundAction: { width: 30, height: 30, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12, lineHeight: 16, alignSelf: 'center', marginTop: spacing.md },
});

const styles = StyleSheet.create({
  trail: { position: 'absolute', alignItems: 'flex-end' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  tile: { width: 34, height: 34, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  textBlock: { flex: 1, marginRight: spacing.sm },
  eyebrow: { fontSize: 10, lineHeight: 13, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase' },
  body: { ...glowBubbleText, fontSize: 14, lineHeight: 19, marginTop: 1 },
  detail: { fontSize: 12, lineHeight: 16, fontWeight: '600', marginTop: 2 },
});
