/**
 * Coach space lux pieces (handoff/coach-space/lux): the exercise photo card,
 * rings, the exercise bar, week dots, the weight line and the stats row.
 * Existing tokens only; turquoise stays on rings, progress and primary actions.
 *
 * Photos: Legram's start and end photos cross-fade in a slow loop while the
 * screen is focused and Reduce Motion is off; otherwise the start photo stands
 * still. Without photos (the contract carries none yet) Legram stands in.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { poseArt } from '@/academy/poses';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { CoachPhotos } from '@/coach/types';

export const PHOTO_FADE_MS = 900;
export const PHOTO_HOLD_MS = 1400;

type LegramPose = 'happy' | 'proud' | 'encouraging' | 'waiting' | 'thinking';
export const legram = (pose: LegramPose): number => poseArt('legram', pose);

/** Start → end → start, forever, while `run`; otherwise the start photo. */
export function CrossFade({ photos, run, style }: { photos: CoachPhotos; run: boolean; style?: object }) {
  const end = useSharedValue(0);
  useEffect(() => {
    if (!run) {
      cancelAnimation(end);
      end.value = 0;
      return;
    }
    const fade = { duration: PHOTO_FADE_MS, easing: Easing.inOut(Easing.quad) };
    end.value = withRepeat(withSequence(withDelay(PHOTO_HOLD_MS, withTiming(1, fade)), withDelay(PHOTO_HOLD_MS, withTiming(0, fade))), -1, false);
    return () => cancelAnimation(end);
  }, [run, end]);
  const endStyle = useAnimatedStyle(() => ({ opacity: end.value }));
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Image source={photos.start} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      <Animated.View style={[StyleSheet.absoluteFill, endStyle]}>
        <Image source={photos.end} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      </Animated.View>
    </View>
  );
}

export function PhotoChip({ label, dot, testID }: { label: string; dot?: boolean; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[v.chip, { borderColor: colors.cardBorder, backgroundColor: `${colors.luxuryBlack}B3` }]} testID={testID}>
      {dot ? <View style={[v.dot, { backgroundColor: colors.deepTurquoise }]} /> : null}
      <Text style={[v.chipText, { color: colors.text }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

/**
 * The exercise or workout photo with its title. `fallback` is Legram's pose
 * when there are no photos.
 */
export function PhotoCard({
  photos,
  fallback = 'happy',
  height = 220,
  title,
  sub,
  chipLeft,
  chipRight,
  testID,
}: {
  photos?: CoachPhotos | null;
  fallback?: LegramPose;
  height?: number;
  title: string;
  sub?: string | null;
  chipLeft?: React.ReactNode;
  chipRight?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const focused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  return (
    <View style={[v.photoCard, { height, borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID={testID}>
      {photos ? (
        <CrossFade photos={photos} run={focused && !reduceMotion} />
      ) : (
        <Image source={legram(fallback)} style={[v.fallback, { height: height * 0.72, width: height * 0.72 }]} contentFit="contain" accessible={false} testID={testID ? `${testID}-legram` : undefined} />
      )}
      <LinearGradient colors={['transparent', `${colors.luxuryBlack}E6`]} style={v.scrim} pointerEvents="none" />
      <View style={v.chips}>
        <View>{chipLeft}</View>
        <View>{chipRight}</View>
      </View>
      <View style={v.photoText}>
        <Text style={[v.photoTitle, { color: colors.text }]} numberOfLines={2} accessibilityRole="header">
          {title}
        </Text>
        {sub ? (
          <Text style={[v.photoSub, { color: colors.textTertiary }]} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A small square: the start photo, or Legram. */
export function PhotoThumb({ photos, fallback = 'happy', size = 72, testID }: { photos?: CoachPhotos | null; fallback?: LegramPose; size?: number; testID?: string }) {
  const { colors } = useTheme();
  const source: ImageSourcePropType = photos ? photos.start : legram(fallback);
  return (
    <View style={[v.thumb, { width: size, height: size, borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID={testID}>
      <Image source={source} style={photos ? StyleSheet.absoluteFill : v.thumbLegram} contentFit={photos ? 'cover' : 'contain'} accessible={false} />
    </View>
  );
}

/** The same drawing as BudgetRing / KcalRing, with anything in the middle. */
export function CoachRing({ share, size, stroke, children, testID }: { share: number; size: number; stroke: number; children?: React.ReactNode; testID?: string }) {
  const { colors } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const s = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
  return (
    <View style={{ width: size, height: size }} testID={testID}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.cardBorder} strokeWidth={stroke} fill="none" />
        {s > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={colors.deepTurquoise}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - s)}
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        ) : null}
      </Svg>
      <View style={v.ringCenter} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

/** One segment per exercise; `progress` is exercises done, fractions fill the current one. */
export function SegmentBar({ total, progress, testID }: { total: number; progress: number; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={v.segments} testID={testID}>
      {Array.from({ length: Math.max(1, total) }, (_, i) => {
        const fill = Math.max(0, Math.min(1, progress - i));
        return (
          <View key={i} style={[v.segment, { backgroundColor: colors.cardBorder }]}>
            {fill > 0 ? <View style={[v.segmentFill, { width: `${fill * 100}%`, backgroundColor: colors.deepTurquoise }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

export function WeekDots({ days, testID }: { days: { date: string; label: string; done: boolean; today: boolean }[]; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={v.dots} testID={testID}>
      {days.map((d) => (
        <View
          key={d.date}
          style={[v.weekDot, d.done ? { backgroundColor: colors.deepTurquoise } : { borderWidth: 1, borderColor: d.today ? colors.deepTurquoise : colors.cardBorder }]}
          accessible
          accessibilityLabel={d.label}
          accessibilityState={{ checked: d.done, selected: d.today }}
          testID={`${testID}-${d.date}${d.done ? '-done' : ''}`}
        >
          {d.done ? (
            <Ionicons name="checkmark" size={16} color={colors.luxuryBlack} />
          ) : (
            <Text style={[v.weekDotText, { color: d.today ? colors.text : colors.textTertiary }]}>{d.label.slice(0, 1).toUpperCase()}</Text>
          )}
        </View>
      ))}
    </View>
  );
}

/** Weekly weigh-ins as a line with a soft fill under it; `slots` is how many weeks the x axis spans. */
export function WeightChart({ points, slots, labels, height = 120, testID }: { points: { index: number; kg: number }[]; slots: number; labels: [string, string, string]; height?: number; testID?: string }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const pad = 6;
  const kgs = points.map((p) => p.kg);
  const first = points[0];
  const last = points[points.length - 1];
  // One point keeps the fixed axis; two or more span the full width from the first weigh-in shown.
  const many = points.length > 1;
  const breathe = many ? Math.max((Math.max(...kgs) - Math.min(...kgs)) * 0.1, 0.5) : 0;
  const lo = Math.min(...kgs) - breathe;
  const hi = Math.max(...kgs) + breathe;
  const span = hi - lo || 1;
  const from = many ? first.index : 0;
  const steps = many ? last.index - first.index : Math.max(1, slots - 1);
  const x = (i: number) => pad + ((i - from) / steps) * (width - pad * 2);
  const y = (kg: number) => pad + (1 - (kg - lo) / span) * (height - pad * 2);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.index).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const area = first && last ? `${line} L${x(last.index).toFixed(1)},${height} L${x(first.index).toFixed(1)},${height} Z` : '';
  return (
    <View testID={testID}>
      <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && last ? (
          <Svg width={width} height={height}>
            <Defs>
              <SvgGradient id="coachWeightFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.textSecondary} stopOpacity={0.08} />
                <Stop offset="1" stopColor={colors.textSecondary} stopOpacity={0} />
              </SvgGradient>
            </Defs>
            {points.length > 1 ? <Path d={area} fill="url(#coachWeightFill)" /> : null}
            {points.length > 1 ? <Path d={line} stroke={colors.textSecondary} strokeOpacity={0.7} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
            <Circle cx={x(last.index)} cy={y(last.kg)} r={5} stroke={colors.deepTurquoise} strokeWidth={2.5} fill={colors.background} />
          </Svg>
        ) : null}
      </View>
      <View style={v.axis}>
        {labels.map((l, i) => (
          <Text key={i} style={[v.axisText, { color: colors.textTertiary }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Legram beside one or two lines: rest day, no plan, the week after Done. */
export function LegramNote({ pose, title, sub, size = 56, testID }: { pose: LegramPose; title: string; sub?: string | null; size?: number; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={v.note} testID={testID}>
      <Image source={legram(pose)} style={{ width: size, height: size }} contentFit="contain" accessible={false} testID={testID ? `${testID}-${pose}` : undefined} />
      <View style={v.noteBody}>
        <Text style={[v.noteTitle, { color: colors.text }]}>{title}</Text>
        {sub ? <Text style={[v.noteSub, { color: colors.textSecondary }]}>{sub}</Text> : null}
      </View>
    </View>
  );
}

/** Columns of a number over a small label, split by hairlines. Columns without a value are left out. */
export function StatRow({ stats, testID }: { stats: { key: string; value: string | null; label: string }[]; testID?: string }) {
  const { colors } = useTheme();
  const shown = stats.filter((s) => s.value != null);
  if (!shown.length) return null;
  return (
    <View style={[v.stats, { borderColor: colors.cardBorder, backgroundColor: colors.card }]} testID={testID}>
      {shown.map((s, i) => (
        <View key={s.key} style={[v.stat, i ? { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.cardBorder } : null]} testID={`${testID}-${s.key}`}>
          <Text style={[v.statValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {s.value}
          </Text>
          <Text style={[v.statLabel, { color: colors.textTertiary }]}>{s.label.toUpperCase()}</Text>
        </View>
      ))}
    </View>
  );
}

export const v = StyleSheet.create({
  photoCard: { borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden', marginBottom: spacing.base },
  fallback: { position: 'absolute', right: spacing.base, top: spacing['2xl'] },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '60%' },
  chips: { position: 'absolute', top: spacing.md, left: spacing.md, right: spacing.md, flexDirection: 'row', justifyContent: 'space-between' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 3 },
  chipText: { ...textStyles.micro, fontWeight: '700', letterSpacing: 1 },
  photoText: { position: 'absolute', left: spacing.base, right: spacing.base, bottom: spacing.base },
  photoTitle: { ...textStyles.h2, fontWeight: '700' },
  photoSub: { ...textStyles.caption, marginTop: 2 },
  thumb: { borderRadius: borderRadius.medium, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbLegram: { width: '78%', height: '78%' },
  ringCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  segments: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 4, borderRadius: borderRadius.round, overflow: 'hidden' },
  segmentFill: { height: 4, borderRadius: borderRadius.round },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  weekDotText: { ...textStyles.caption, fontWeight: '600' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  axisText: { ...textStyles.micro },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  noteBody: { flex: 1 },
  noteTitle: { ...textStyles.cardTitle },
  noteSub: { ...textStyles.caption, marginTop: 2 },
  stats: { flexDirection: 'row', borderWidth: 1, borderRadius: borderRadius.large, paddingVertical: spacing.base, marginBottom: spacing.base },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: spacing.sm },
  statValue: { ...textStyles.h2, fontWeight: '700' },
  statLabel: { ...textStyles.micro, letterSpacing: 1, marginTop: 2 },
});
