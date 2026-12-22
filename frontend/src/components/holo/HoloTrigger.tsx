/**
 * The small round Holo button (S14, Part C2). Sits in a widget's top-right
 * corner (opens that widget's bubbles) or in the Home header (opens the
 * "Here's what I'd do now" sheet). A red dot means a suggestion the user has
 * not opened yet. Renders the hologram itself, no ring — the same Holo as the
 * tab bar (Mariia, 7 Oct: "everywhere where Holo, the hologram without the
 * turquoise frame").
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View, type LayoutRectangle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, textStyles } from '@/theme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useReduceMotion } from '@/hooks/useReduceMotion';

export interface HoloTriggerProps {
  /** Diameter in pt. Widgets use 32, the header 46. */
  size?: number;
  hasNew?: boolean;
  /** A small amber dot instead of the red one: Holo has an urgent line the person has not seen. */
  alert?: boolean;
  /** Receives the button's window frame so bubbles can anchor to it; `auto` when `autoOpen` opened it. */
  onPress: (anchor: LayoutRectangle, info?: { auto: boolean }) => void;
  /** Opens by itself (as if tapped) shortly after this turns true, once layout has settled. */
  autoOpen?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: object;
  /** That area's Holo (fridge, dieting, …); the default Holo without it. */
  imageSource?: number;
  /** When set, renders a TourAnchor with this id over the button. */
  tourAnchorId?: string;
  /** The hologram's glow: colour, strength (0.8 by default) and greyed-out art. Only the Home header sets them (Holo's mood). */
  glowColor?: string;
  glowIntensity?: number;
  desaturate?: boolean;
  /** A one-off move, played again for every new `id`: `wave` (−6° → 6° → 0, 0.6 s) or `bounce` (up 6 pt and back). */
  reaction?: { kind: HoloReaction; id: number } | null;
  /**
   * Held for half a second (a pat). True plays it: he squishes and five hearts rise until the
   * finger lifts, then `onPatEnd`. False makes the hold an ordinary tap.
   */
  onLongPress?: () => boolean;
  onPatEnd?: (anchor: LayoutRectangle) => void;
  /** Night (Holo's day): a small "z z" floats by him. Turning false cross-fades the sleeping look into the new one (he wakes). */
  asleep?: boolean;
}

export type HoloReaction = 'wave' | 'bounce';

export const WAVE_MS = 600;
const SOFT = Easing.inOut(Easing.quad);

export const AUTO_OPEN_DELAY_MS = 700;

export const PAT_HOLD_MS = 500;
const SQUISH_MS = 200;
const HEARTS_MS = 800;
const HEART_X = [-16, -8, 0, 8, 16];

/** He wakes: the glow fades in over this long, then he answers. */
export const WAKE_MS = 600;
const SNORE_MS = 2400;
const SNORE_Z = 'z';

/** One z of the two; `phase` offsets it, so they drift up by turns. */
const Z: React.FC<{ drift: SharedValue<number>; phase: number; reduce: boolean; color: string; big?: boolean }> = ({ drift, phase, reduce, color, big }) => {
  const style = useAnimatedStyle(() => {
    if (reduce) return { opacity: 0.8 };
    const p = (drift.value + phase) % 1;
    return { opacity: p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7, transform: [{ translateY: -p * 8 }] };
  });
  return <Animated.Text style={[styles.z, big ? styles.zBig : null, { color }, style]}>{SNORE_Z}</Animated.Text>;
};

/** A small "z z" by sleeping Holo; reduce motion leaves it still. */
const Snore: React.FC<{ color: string; reduce: boolean; testID?: string }> = ({ color, reduce, testID }) => {
  const drift = useSharedValue(0);
  useEffect(() => {
    // 4 Dec 2026: no endless drift on Android, where each frame holds back taps and navigation.
    if (reduce || Platform.OS === 'android') return;
    drift.value = withRepeat(withTiming(1, { duration: SNORE_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(drift);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  return (
    <View pointerEvents="none" style={styles.snore} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={testID}>
      <Z drift={drift} phase={0} reduce={reduce} color={color} />
      <Z drift={drift} phase={0.5} reduce={reduce} color={color} big />
    </View>
  );
};

const Heart: React.FC<{ x: number; index: number; run: SharedValue<number>; color: string }> = ({ x, index, run, color }) => {
  const style = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, (run.value - index * 0.06) / 0.76));
    return { opacity: p <= 0 ? 0 : p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75, transform: [{ translateX: x * (1 + p * 0.3) }, { translateY: -p * 28 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.heart, style]}>
      <Ionicons name="heart-outline" size={10} color={color} />
    </Animated.View>
  );
};

export const HoloTrigger: React.FC<HoloTriggerProps> = ({ size = 32, hasNew = false, alert = false, onPress, autoOpen = false, accessibilityLabel, testID, style, imageSource, tourAnchorId, glowColor, glowIntensity = 0.8, desaturate, reaction, onLongPress, onPatEnd, asleep = false }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const ref = useRef<View>(null);
  const reduce = useReduceMotion();
  const turn = useSharedValue(0);
  const lift = useSharedValue(0);
  const squishX = useSharedValue(1);
  const squishY = useSharedValue(1);
  const hearts = useSharedValue(0);
  const [patId, setPatId] = useState(0);
  const patting = useRef(false);
  // Waking: the sleeping look stays on top and fades out, so the new glow fades in.
  const sleptLook = useRef<{ glowColor?: string; glowIntensity: number; desaturate?: boolean } | null>(null);
  const [waking, setWaking] = useState<{ glowColor?: string; glowIntensity: number; desaturate?: boolean } | null>(null);
  const wake = useSharedValue(0);
  useEffect(() => {
    if (asleep) {
      sleptLook.current = { glowColor, glowIntensity, desaturate };
      return;
    }
    const from = sleptLook.current;
    sleptLook.current = null;
    if (from && !reduce) setWaking(from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asleep]);
  useEffect(() => {
    if (!waking) return;
    wake.value = 1;
    wake.value = withTiming(0, { duration: WAKE_MS, easing: SOFT });
    const timer = setTimeout(() => setWaking(null), WAKE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waking]);
  const fadeOut = useAnimatedStyle(() => ({ opacity: wake.value }));
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }, { rotate: `${turn.value}deg` }, { scaleX: squishX.value }, { scaleY: squishY.value }] }));

  // Reduce motion shows the end state, which is Holo at rest.
  useEffect(() => {
    if (!reaction || reduce) return;
    if (reaction.kind === 'wave') {
      turn.value = withSequence(withTiming(-6, { duration: WAVE_MS / 4, easing: SOFT }), withTiming(6, { duration: WAVE_MS / 2, easing: SOFT }), withTiming(0, { duration: WAVE_MS / 4, easing: SOFT }));
    } else {
      lift.value = withSequence(withTiming(-6, { duration: 200, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 300, easing: Easing.out(Easing.back(1.4)) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reaction?.id]);

  const measure = useCallback(
    (done: (anchor: LayoutRectangle) => void) => {
      const node = ref.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((x, y, width, height) => done({ x: x ?? 0, y: y ?? 0, width: width ?? size, height: height ?? size }));
      } else {
        done({ x: 0, y: 0, width: size, height: size });
      }
    },
    [size],
  );
  const press = useCallback(() => measure((anchor) => onPress(anchor)), [measure, onPress]);
  const autoPress = useCallback(() => measure((anchor) => onPress(anchor, { auto: true })), [measure, onPress]);

  // A pat: reduce motion keeps Holo still and leaves the hearts out; the release still thanks.
  const longPress = useCallback(() => {
    if (!onLongPress?.()) {
      press();
      return;
    }
    patting.current = true;
    if (reduce) return;
    squishX.value = withTiming(1.04, { duration: SQUISH_MS, easing: SOFT });
    squishY.value = withTiming(0.96, { duration: SQUISH_MS, easing: SOFT });
    hearts.value = 0;
    hearts.value = withDelay(60, withTiming(1, { duration: HEARTS_MS - 60, easing: Easing.out(Easing.quad) }));
    setPatId((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onLongPress, press, reduce]);
  const pressOut = useCallback(() => {
    if (!patting.current) return;
    patting.current = false;
    squishX.value = withTiming(1, { duration: SQUISH_MS, easing: SOFT });
    squishY.value = withTiming(1, { duration: SQUISH_MS, easing: SOFT });
    if (onPatEnd) measure(onPatEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, onPatEnd]);

  const pressRef = useRef(autoPress);
  pressRef.current = autoPress;
  useEffect(() => {
    if (!autoOpen) return;
    const timer = setTimeout(() => pressRef.current(), AUTO_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [autoOpen]);

  const dot = Math.max(8, Math.round(size / 4));

  return (
    <TouchableOpacity
      onPress={press}
      onLongPress={onLongPress ? longPress : undefined}
      delayLongPress={PAT_HOLD_MS}
      onPressOut={onLongPress ? pressOut : undefined}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? t('guide.trigger_a11y')}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      testID={testID}
      style={style}
    >
      <View ref={ref} collapsable={false} testID={testID ? `${testID}-ring` : undefined} style={[styles.ring, { width: size, height: size }]}>
        <Animated.View style={move}>
          <HoloHologram size={Math.round(size * 0.9)} intensity={glowIntensity} interactive={false} animationState="idle" imageSource={imageSource} glowColor={glowColor} desaturate={desaturate} />
          {waking ? (
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, fadeOut]} testID={testID ? `${testID}-waking` : undefined}>
              <HoloHologram size={Math.round(size * 0.9)} intensity={waking.glowIntensity} interactive={false} animationState="idle" imageSource={imageSource} glowColor={waking.glowColor} desaturate={waking.desaturate} />
            </Animated.View>
          ) : null}
        </Animated.View>
        {asleep ? <Snore color={colors.textSecondary} reduce={reduce} testID={testID ? `${testID}-snore` : undefined} /> : null}
        {patId > 0 && !reduce ? (
          <View pointerEvents="none" style={[styles.hearts, { left: size / 2 - 5 }]} testID={testID ? `${testID}-hearts` : undefined}>
            {HEART_X.map((x, i) => (
              <Heart key={x} x={x} index={i} run={hearts} color={colors.glowTurquoise} />
            ))}
          </View>
        ) : null}
        {alert ? (
          <View style={[styles.dot, styles.alertDot, { backgroundColor: colors.warning }]} testID={testID ? `${testID}-alert` : undefined} />
        ) : hasNew ? <View style={[styles.dot, { width: dot, height: dot, backgroundColor: colors.critical, borderColor: colors.background }]} testID={testID ? `${testID}-dot` : undefined} /> : null}
      </View>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  ring: { borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  dot: { position: 'absolute', top: -1, right: -1, borderRadius: borderRadius.round, borderWidth: 1.5 },
  alertDot: { width: 8, height: 8, borderWidth: 0 },
  hearts: { position: 'absolute', top: -4, width: 10, height: 10 },
  center: { alignItems: 'center', justifyContent: 'center' },
  snore: { position: 'absolute', top: -10, right: -8, flexDirection: 'row', alignItems: 'flex-end' },
  z: { ...textStyles.caption, fontSize: 10, lineHeight: 12, fontWeight: '600' },
  zBig: { fontSize: 13, lineHeight: 15, marginLeft: 1, marginBottom: 4 },
  heart: { position: 'absolute', top: 0, left: 0 },
});
