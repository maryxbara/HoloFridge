/**
 * Skills (screen 02, spec 9.3, 9.4): the Profile rank card, then Chef score,
 * products learned (opens the Atlas) and ≈ saved, then one row per track
 * with its level and progress. Chef score explains itself on tap.
 */

import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { LevelCard } from '@/components/profile/LevelCard';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { levelProgress } from '@/achievements/catalog';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { useSavingsCurrency } from '@/achievements/useSavingsCurrency';
import { useStreakStore } from '@/streak/useStreakStore';
import { useJar } from '@/jar/useJar';
import { useAuthStore } from '@/store/useAuthStore';
import { formatPrice } from '@/utils/currencyConversion';
import { localDate } from '@/academy/lesson';
import { chefScore, trackRows, type Track } from '@/academy/skills';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { AMBER_BORDER, AMBER_TINT, TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';

const TRACK_ICON: Record<Track, keyof typeof Ionicons.glyphMap> = {
  kitchen: 'flame-outline',
  fridge: 'snow-outline',
  market: 'cart-outline',
  save: 'leaf-outline',
  nutrition: 'heart-outline',
  plan: 'calendar-outline',
};

export const AcademySkillsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const state = useAcademyStore((s) => s.state);
  const pending = useAcademyStore((s) => s.pending);
  const totalXp = useAchievementsV2((s) => s.data?.summary?.totalXp ?? 0);
  const streak = useStreakStore((s) => s.count);
  const currency = useSavingsCurrency();
  const focused = useIsFocused();
  const jar = useJar(focused, currency);
  const user = useAuthStore((s) => s.user);
  const [info, setInfo] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void useAcademyStore.getState().refresh();
    }, []),
  );

  const completions = [...(state?.completions ?? []), ...pending];
  const progress = levelProgress(totalXp);
  const rows = trackRows(completions);
  const score = chefScore(state?.completions ?? [], localDate());
  const saved = jar.status === 'ready' && jar.current.keptPriced > 0 ? jar.current.kept : null;
  const name = (user?.user_metadata?.full_name as string | undefined)?.trim() || user?.email?.split('@')[0] || t('academy.title');

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.head}>
            <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('academy.card.back')} style={[styles.round, { borderColor: colors.cardBorder }]} testID="academy-skills-back">
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.title').toUpperCase()}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('academy.skills.title')}
          </Text>

          <LevelCard
            name={name}
            progress={progress}
            rankName={t(`achievementsV2.ranks.${progress.rank.key}.name`)}
            nextRankName={progress.nextRank ? t(`achievementsV2.ranks.${progress.nextRank.key}.name`) : null}
            streak={streak}
            onPress={() => navigation.navigate('Achievements')}
            testID="academy-skills-rank"
          />

          <View style={styles.stats}>
            <TouchableOpacity
              onPress={() => setInfo((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={`${t('academy.skills.score')}: ${score}`}
              accessibilityHint={t('academy.score.info')}
              style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              testID="academy-skills-score"
            >
              <Text style={[styles.statValue, { color: colors.text }]}>{score}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('academy.skills.score')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate('AcademyAtlas')}
              accessibilityRole="button"
              accessibilityLabel={`${state?.atlas.learned ?? 0} ${t('academy.skills.learned')}`}
              accessibilityHint={t('academy.skills.open_atlas')}
              style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              testID="academy-skills-atlas"
            >
              <Text style={[styles.statValue, { color: colors.text }]}>{state?.atlas.learned ?? 0}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('academy.skills.learned')}</Text>
            </TouchableOpacity>
            {saved !== null ? (
              <View
                style={[styles.stat, { backgroundColor: AMBER_TINT, borderColor: AMBER_BORDER }]}
                accessible
                accessibilityLabel={t('academy.done.a11y_stat', { label: t('academy.done.saved'), value: `≈ ${formatPrice(saved, currency)}` })}
                testID="academy-skills-saved"
              >
                <Text style={[styles.statValue, { color: colors.warning }]} numberOfLines={1} adjustsFontSizeToFit>
                  {`≈ ${formatPrice(saved, currency)}`}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('academy.done.saved')}</Text>
              </View>
            ) : null}
          </View>
          {info ? (
            <Text style={[styles.info, { color: colors.textSecondary }]} testID="academy-skills-info" accessibilityLiveRegion="polite">
              {t('academy.score.info')}
            </Text>
          ) : null}

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            {rows.map((r) => {
              const right = r.isNew || !r.level ? t('academy.skills.new') : t('academy.skills.level_of', { level: t(`academy.level.${r.level}`), n: r.done, total: r.total });
              return (
                <View key={r.track} style={styles.track} accessible accessibilityLabel={`${t(`academy.track.${r.track}`)}, ${right}`} testID={`academy-skills-track-${r.track}`}>
                  <View style={[styles.icon, { borderColor: TURQUOISE_BORDER }]}>
                    <Ionicons name={TRACK_ICON[r.track]} size={18} color={colors.deepTurquoise} />
                  </View>
                  <View style={styles.trackBody}>
                    <View style={styles.trackTop}>
                      <Text style={[styles.trackName, { color: colors.text }]}>{t(`academy.track.${r.track}`)}</Text>
                      <Text style={[styles.trackLevel, { color: colors.textSecondary }]}>{right}</Text>
                    </View>
                    <View style={[styles.bar, { backgroundColor: colors.divider }]}>
                      <View style={[styles.fill, { width: `${r.total ? Math.round((r.done / r.total) * 100) : 0}%`, backgroundColor: colors.deepTurquoise }]} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing['3xl'] },
  head: { flexDirection: 'row', paddingTop: spacing.sm, marginBottom: spacing.base },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs, marginBottom: spacing.base },
  stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.base },
  stat: { flex: 1, borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, minHeight: 88 },
  statValue: { ...textStyles.h2 },
  statLabel: { ...textStyles.caption, marginTop: 2 },
  info: { ...textStyles.caption, marginTop: spacing.sm },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginTop: spacing.base, gap: spacing.base },
  track: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 40, height: 40, borderRadius: borderRadius.medium, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  trackBody: { flex: 1 },
  trackTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.xs },
  trackName: { ...textStyles.bodyLarge, fontWeight: '600' },
  trackLevel: { ...textStyles.caption },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
});
