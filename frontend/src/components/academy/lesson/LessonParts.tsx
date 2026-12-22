/**
 * Shared lesson shell pieces (spec 7, screens 05–07 and 11): close, a 4 px
 * turquoise progress bar with its count, the eyebrow and title, Holo's line,
 * option rows and the feedback panel with its source line.
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { getProductIcon } from '@/utils/productIcons';
import type { SourceLine } from '@/academy/lesson';
import { useAnnounce } from '@/academy/useAnnounce';
import { COMBO_DOTS, COMBO_LABEL_FROM } from '@/academy/answers';
import { LEGRAM_AVATAR, type Teacher } from '@/academy/poses';
import { LineIcon, type LineIconName } from '@/components/lux/LineIcon';

/** deepTurquoise at the strengths the Academy mockups use for a selected glass card. */
export const TURQUOISE_TINT = 'rgba(50, 192, 181, 0.10)';
export const TURQUOISE_BORDER = 'rgba(50, 192, 181, 0.55)';
/** The `warning` amber at the strengths the streak pill uses: "ends soon", gifts and money only. */
export const AMBER_TINT = 'rgba(245, 193, 86, 0.14)';
export const AMBER_BORDER = 'rgba(245, 193, 86, 0.4)';

const HOLO = require('@/assets/holo/holo.png');

export function LessonTop({ done, total, onClose, reduceMotion }: { done: number; total: number; onClose: () => void; reduceMotion: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const progress = useSharedValue(total ? done / total : 0);
  useEffect(() => {
    const to = total ? done / total : 0;
    progress.value = reduceMotion ? to : withTiming(to, { duration: 320 });
  }, [done, total, reduceMotion, progress]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.round(progress.value * 1000) / 10}%` }));
  return (
    <View style={styles.top}>
      <TouchableOpacity
        onPress={onClose}
        style={[styles.close, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
        accessibilityRole="button"
        accessibilityLabel={t('academy.lesson.close')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        testID="academy-lesson-close"
      >
        <Ionicons name="close" size={20} color={colors.textSecondary} />
      </TouchableOpacity>
      <View
        style={[styles.track, { backgroundColor: colors.divider }]}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: total, now: done }}
        testID="academy-lesson-progress"
      >
        <Animated.View style={[styles.fill, { backgroundColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise }, fill]} />
      </View>
      <Text style={[styles.count, { color: colors.textTertiary }]} testID="academy-lesson-count">
        {t('academy.lesson.count', { n: Math.min(done + 1, total), total })}
      </Text>
    </View>
  );
}

export function LessonHeading({ track, level, title, eyebrow: own }: { track: string; level: string; title: string; eyebrow?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const eyebrow = (own ?? t('academy.lesson.eyebrow', { track: t(`academy.track.${track}`), level: t(`academy.level.${level}`) })).toUpperCase();
  return (
    <View style={styles.heading}>
      <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{eyebrow}</Text>
      <Text style={[styles.title, { color: colors.text }]} numberOfLines={3} accessibilityRole="header" testID="academy-lesson-title">
        {title}
      </Text>
    </View>
  );
}

/** The teacher's line; Legram teaches the V3 nutrition and sport tracks. */
export function HoloLine({ text, teacher = 'holo' }: { text: string; teacher?: Teacher }) {
  const { colors } = useTheme();
  return (
    <View style={styles.holo} testID="academy-holo-line">
      <View style={[styles.holoDisc, { backgroundColor: colors.deepTurquoise }]}>
        <Image source={teacher === 'legram' ? LEGRAM_AVATAR : HOLO} style={styles.holoImg} contentFit="contain" accessibilityIgnoresInvertColors testID={`academy-teacher-${teacher}`} />
      </View>
      <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <Text style={[styles.bubbleText, { color: colors.textSecondary }]}>{text}</Text>
      </View>
    </View>
  );
}

export function ProductDisc({ name, size = 72 }: { name: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.card, borderColor: colors.cardBorder }]} accessible={false}>
      <HoloEmoji emoji={getProductIcon(name)} name={name} size={Math.round(size * 0.56)} />
    </View>
  );
}

export type OptionState = 'idle' | 'right' | 'chosen_wrong' | 'answer';

/** An answer row; `icon` (Academy N5) draws a calm turquoise line icon in a soft round tile before the text. */
export function OptionRow({ label, state, disabled, onPress, testID, icon }: { label: string; state: OptionState; disabled: boolean; onPress: () => void; testID?: string; icon?: LineIconName | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const lit = state === 'right' || state === 'answer';
  const hint = state === 'right' || state === 'chosen_wrong' ? t('academy.lesson.chosen') : state === 'answer' ? t('academy.lesson.correct_answer') : undefined;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      style={[styles.option, { backgroundColor: lit ? TURQUOISE_TINT : colors.card, borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder }]}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ disabled, selected: state !== 'idle' }}
      testID={testID}
    >
      {icon ? (
        <View style={[styles.optionIcon, { borderColor: TURQUOISE_BORDER, backgroundColor: TURQUOISE_TINT }]} testID={testID ? `${testID}-icon` : undefined}>
          <LineIcon name={icon} size={20} color={colors.deepTurquoise} strokeWidth={1.5} />
        </View>
      ) : null}
      <Text style={[styles.optionText, icon ? styles.optionTextIcon : null, { color: colors.text }]}>{label}</Text>
      {lit ? <Ionicons name="checkmark" size={18} color={colors.deepTurquoise} /> : null}
    </TouchableOpacity>
  );
}

export type FeedbackTone = 'right' | 'wrong' | 'neutral';

/**
 * The answer band (board A1–A2). Right: turquoise check, the XP the server
 * pays for it and the combo. Wrong and the L7 in-place retry: a calm white
 * band with the place's icon, no red and no amber. Then the fact and its source.
 */
export function FeedbackPanel({
  tone,
  verdict,
  sub,
  why,
  source,
  icon = 'bulb-outline',
  xp = 0,
  combo = 0,
}: {
  tone: FeedbackTone;
  verdict: string;
  sub?: string | null;
  why?: string | null;
  source: string | null;
  icon?: keyof typeof Ionicons.glyphMap;
  xp?: number;
  combo?: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const right = tone === 'right';
  const comboText = right && combo >= COMBO_LABEL_FROM ? t('academy.answer.combo', { n: combo }) : null;
  const xpText = right && xp > 0 ? t('academy.answer.xp', { n: xp }) : null;
  useAnnounce([verdict, xpText, comboText, sub, why].filter(Boolean).join(' '));
  return (
    <View
      style={[styles.feedback, right ? { backgroundColor: TURQUOISE_TINT, borderColor: TURQUOISE_BORDER } : { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
      accessibilityLiveRegion="polite"
      testID="academy-feedback"
    >
      <View style={styles.band}>
        <View style={[styles.mark, right ? { backgroundColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise, shadowOpacity: 0.6 } : { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderWidth: 1 }]}>
          <Ionicons name={right ? 'checkmark' : icon} size={right ? 24 : 20} color={right ? colors.luxuryBlack : colors.text} />
        </View>
        <View style={styles.bandText}>
          <Text style={[styles.verdict, { color: colors.text }]} testID="academy-feedback-verdict">
            {verdict}
          </Text>
          {right && combo > 0 ? (
            <View style={styles.comboRow} testID="academy-combo">
              {Array.from({ length: COMBO_DOTS }, (_, i) => (
                <View key={i} style={[styles.comboDot, { backgroundColor: i < Math.min(combo, COMBO_DOTS) ? colors.deepTurquoise : colors.divider }]} testID={i < combo ? 'academy-combo-on' : undefined} />
              ))}
              {comboText ? <Text style={[styles.comboText, { color: colors.deepTurquoise }]}>{comboText}</Text> : null}
            </View>
          ) : null}
          {sub ? (
            <Text style={[styles.sub, { color: colors.textTertiary }]} testID="academy-feedback-sub">
              {sub}
            </Text>
          ) : null}
        </View>
        {xpText ? (
          <View style={[styles.xpChip, { backgroundColor: colors.deepTurquoise }]} testID="academy-answer-xp">
            <Text style={[styles.xpText, { color: colors.luxuryBlack }]}>{xpText}</Text>
          </View>
        ) : null}
      </View>
      {why ? <Text style={[styles.why, { color: colors.textSecondary }]}>{why}</Text> : null}
      {source ? (
        <Text style={[styles.source, { color: colors.textTertiary }]} testID="academy-source">
          {source}
        </Text>
      ) : null}
    </View>
  );
}

/** The source line under the feedback: the template's line, plus "Common product" on own-product days. */
export function useSourceText() {
  const { t } = useTranslation();
  return (source: SourceLine, common: boolean) => [t(source.key), common ? t('academy.source.common') : null].filter(Boolean).join(' · ');
}

/** An i18n sentence only when the key exists: a missing note is not shown (no invented copy). */
export function useOptionalText() {
  const { t, i18n } = useTranslation();
  return (key: string | null | undefined, opts?: Record<string, unknown>) => (key && i18n.exists(key) ? t(key, opts) : null);
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  close: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 4, borderRadius: borderRadius.round, overflow: 'visible' },
  fill: { height: 4, borderRadius: borderRadius.round, shadowOpacity: 0.6, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  count: { ...textStyles.caption, minWidth: 32, textAlign: 'right' },
  heading: { marginTop: spacing.xl },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, fontSize: 28, lineHeight: 34, fontWeight: '700', marginTop: spacing.xs },
  holo: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginTop: spacing.base },
  holoDisc: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  holoImg: { width: 34, height: 34 },
  bubble: { flexShrink: 1, borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  bubbleText: { ...textStyles.body },
  disc: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64, borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.lg, paddingVertical: spacing.base },
  optionText: { ...textStyles.bodyLarge, flexShrink: 1 },
  optionIcon: { width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  optionTextIcon: { flex: 1 },
  feedback: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.lg },
  band: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  mark: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  bandText: { flex: 1 },
  verdict: { ...textStyles.h3, fontWeight: '700' },
  comboRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  comboDot: { width: 8, height: 8, borderRadius: 4 },
  comboText: { ...textStyles.caption, marginLeft: spacing.xs },
  sub: { ...textStyles.caption, marginTop: 2 },
  xpChip: { borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  xpText: { ...textStyles.caption, fontWeight: '700' },
  why: { ...textStyles.body, marginTop: spacing.md },
  source: { ...textStyles.micro, marginTop: spacing.md },
});
