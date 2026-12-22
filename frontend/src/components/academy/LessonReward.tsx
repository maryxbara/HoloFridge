/**
 * The reward screen after any lesson (25 Nov 2026, Mariia: "like after the
 * challenge cook day, after every lesson — Challenge and Academy"). Holo in the
 * glowing ring, what was finished, the XP in a big card, the rank and how far to
 * the next one, and Holo's line about what comes next. Used by Knowledge games
 * and Academy track lessons; the Challenge keeps its own AcademyDoneScreen.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import { levelProgress } from '@/achievements/catalog';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { holoOutfitForDay } from '@/academy/outfit';
import { HoloLine, TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { AnswerBurst } from '@/components/academy/lesson/AnswerBurst';
import { RingGlow } from '@/components/academy/RingGlow';

export interface RewardLine {
  label: string;
  xp: number;
}

export const LessonReward: React.FC<{
  eyebrow: string;
  title: string;
  sub?: string | null;
  /** XP paid now; null while it is being sent, 0 when the lesson had paid before. */
  xp: number | null;
  lines?: RewardLine[];
  holo?: string | null;
  cta: string;
  onCta: () => void;
  secondary?: { label: string; onPress: () => void } | null;
  extra?: React.ReactNode;
  /** The big number's own words, when the screen has them (Knowledge: "+16 XP"). */
  xpText?: string;
  xpTestID?: string;
  testID?: string;
}> = ({ eyebrow, title, sub, xp, lines = [], holo, cta, onCta, secondary, extra, xpText, xpTestID, testID = 'lesson-reward' }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const achievements = useAchievementsV2((s) => s.data);
  const fetchedAt = useAchievementsV2((s) => s.fetchedAt);
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    void useAchievementsV2.getState().fetch(true);
  }, []);

  const paid = xp ?? 0;
  const totalXp = achievements ? achievements.summary.totalXp + (fetchedAt >= openedAt ? 0 : paid) : null;
  const num = new Intl.NumberFormat(intlLocale(i18n.language));
  const rank = totalXp === null ? null : levelProgress(totalXp);
  const rankTo =
    rank && rank.nextRank && rank.nextRankAt
      ? t('academy.done.rank_to', { have: num.format(totalXp ?? 0), need: num.format(rank.nextRankAt), rank: t(`achievementsV2.ranks.${rank.nextRank.key}.name`) })
      : null;
  const share = rank && rank.nextRankAt ? Math.min(1, (totalXp ?? 0) / rank.nextRankAt) : 1;
  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.delay(120 + i * 110).duration(420));

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']} testID={testID}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.hero}>
            <AnswerBurst play="done" reduceMotion={reduceMotion} glow={false}>
              <RingGlow reduceMotion={reduceMotion} style={[styles.ring, { borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}>
                <Image source={holoOutfitForDay(1)} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
              </RingGlow>
            </AnswerBurst>
          </View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{eyebrow.toUpperCase()}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID={`${testID}-title`}>
            {title}
          </Text>
          {sub ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text> : null}

          <Animated.View entering={enter(1)} style={[styles.xpCard, { backgroundColor: colors.card, borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]} testID={`${testID}-xp`}>
            <Text style={[styles.xpBig, { color: colors.glowTurquoise }]} testID={xpTestID} adjustsFontSizeToFit numberOfLines={1}>
              {xp === null ? '…' : paid > 0 ? xpText ?? t('academy.answer.xp', { n: paid }) : t('academy.game.xp_already')}
            </Text>
            {lines.map((l) => (
              <View key={l.label} style={styles.line}>
                <Text style={[styles.lineText, { color: colors.textSecondary }]}>{l.label}</Text>
                <Text style={[styles.lineText, { color: colors.textSecondary }]}>{`+${l.xp}`}</Text>
              </View>
            ))}
          </Animated.View>

          {rank ? (
            <Animated.View entering={enter(2)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID={`${testID}-rank`}>
              <View style={styles.cardTop}>
                <Text style={[styles.cardName, { color: colors.text }]}>{t(`achievementsV2.ranks.${rank.rank.key}.name`)}</Text>
                {rankTo ? <Text style={[styles.cardMeta, { color: colors.textSecondary }]}>{rankTo}</Text> : null}
              </View>
              <View style={[styles.bar, { backgroundColor: colors.divider }]}>
                <View style={[styles.fill, { width: `${Math.round(share * 100)}%`, backgroundColor: colors.deepTurquoise }]} />
              </View>
            </Animated.View>
          ) : null}

          {extra}
          {holo ? <HoloLine text={holo} /> : null}
        </ScrollView>
        <View style={styles.footer}>
          <Button title={cta} onPress={onCta} />
          {secondary ? <Button title={secondary.label} variant="ghost" onPress={secondary.onPress} /> : null}
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const RING = 200;
const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.35, shadowRadius: 32, shadowOffset: { width: 0, height: 0 } },
  holo: { width: RING * 0.62, height: RING * 0.62 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textAlign: 'center' },
  title: { ...textStyles.h1, textAlign: 'center', marginTop: spacing.xs },
  sub: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  xpCard: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, marginTop: spacing.xl, shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 0 } },
  xpBig: { ...textStyles.h1, fontSize: 52, lineHeight: 60, fontWeight: '800', textAlign: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  lineText: { ...textStyles.body },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginTop: spacing.base },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
  cardName: { ...textStyles.bodyLarge, fontWeight: '600', flexShrink: 1 },
  cardMeta: { ...textStyles.caption, flexShrink: 1, textAlign: 'right' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm, gap: spacing.xs },
});
