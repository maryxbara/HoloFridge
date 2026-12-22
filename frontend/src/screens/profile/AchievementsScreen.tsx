/**
 * Achievements (references `docs/mockups/files/ach-05-season.jpg` and
 * `ach-06-rank-detail.jpg`): "YOUR KITCHEN · Achievements", the rank summary
 * card (Holo with the ring, "LINE COOK · LEVEL 5", "6 of 24 badges · 1 rare",
 * a thin bar), then Badges · Ranks · Season.
 *
 *   Badges  the 24 medals by family (22 on Free), earned with their rim,
 *           locked with a dashed rim; a tap opens the badge sheet.
 *   Ranks   the kitchen brigade; the title reads "Ranks" and a sentence says
 *           what a rank changes; a tap opens the rank sheet.
 *   Season  this season's badge and the two before it.
 *
 * Numbers come from `GET /api/achievements/v2/progress`; the Rhythm badges
 * read the device streak. Nothing here writes XP.
 */

import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { HoloAvatar } from '@/components/achievements/HoloAvatar';
import { BadgeMedal } from '@/components/achievements/BadgeMedal';
import { RanksList } from '@/components/achievements/RanksList';
import { RankDetailSheet } from '@/components/achievements/RankDetailSheet';
import { BadgeDetailSheet, type BadgeSheetItem } from '@/components/achievements/BadgeDetailSheet';
import { SeasonCard, formatUntil } from '@/components/achievements/SeasonCard';
import { GroupEyebrow } from '@/components/profile/ProfileGroup';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { BADGE_FAMILIES, levelProgress, RANK_RING, RARITY_RIM, type BadgeAction, type Rank } from '@/achievements/catalog';
import { badgeViews, earnedCount, EMPTY_V2, weeksToRank, type BadgeView } from '@/achievements/progress';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { openBadgeAction } from '@/achievements/navigate';
import { useBadgeCopy } from '@/achievements/copy';
import { useSavingsCurrency } from '@/achievements/useSavingsCurrency';
import { useStreakStore } from '@/streak/useStreakStore';
import { useAuthStore } from '@/store/useAuthStore';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';
import { useTourRecheck } from '@/features/tour/useTourRecheck';

type Tab = 'badges' | 'ranks' | 'season';

export const AchievementsScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const data = useAchievementsV2((s) => s.data) ?? EMPTY_V2;
  const fetchV2 = useAchievementsV2((s) => s.fetch);
  const streakBest = useStreakStore((s) => s.best);
  const currency = useSavingsCurrency();
  const accountCreatedAt = useAuthStore((s) => s.user?.created_at ?? null);
  const copy = useBadgeCopy(currency);
  const [tab, setTab] = useState<Tab>('badges');
  const [rank, setRank] = useState<Rank | null>(null);
  const [badge, setBadge] = useState<BadgeSheetItem | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  useTourRecheck('achievements', tab);

  useFocusEffect(
    useCallback(() => {
      void fetchV2();
    }, [fetchV2])
  );

  const progress = levelProgress(data.summary.totalXp);
  const views = badgeViews(data, streakBest, currency);
  const counts = earnedCount(views);
  const firstFamily = BADGE_FAMILIES.find((family) => views.some((v) => v.badge.family === family));
  const rankName = t(`achievementsV2.ranks.${progress.rank.key}.name`);

  const act = (action: BadgeAction) => {
    setBadge(null);
    openBadgeAction(navigation, action);
  };

  const openBadge = (v: BadgeView) => setBadge({ badge: v.badge, value: v.value, target: v.target, earned: v.earned, hidden: v.hidden });

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="achievements-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('achievementsV2.screen.eyebrow')}</Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit testID="achievements-title">
              {tab === 'ranks' ? t('achievementsV2.screen.ranks') : t('achievements.title')}
            </Text>
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="achievements-screen">
          <TourScrollHost pageId="achievements" scrollRef={scrollRef} />
          {tab === 'ranks' ? (
            <Text style={[styles.subtitle, { color: colors.textTertiary }]}>{t('achievementsV2.ranks_screen.subtitle')}</Text>
          ) : (
            <TouchableOpacity
              onPress={() => setRank(progress.rank)}
              activeOpacity={0.85}
              accessibilityRole="button"
              style={[styles.summary, { backgroundColor: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(50, 192, 181, 0.07)', borderColor: light ? 'rgba(50, 192, 181, 0.35)' : 'rgba(50, 192, 181, 0.3)' }]}
              testID="achievements-summary"
            >
              <HoloAvatar size={52} progress={progress.share} ringColor={RANK_RING[progress.rank.accessory]} rank={progress.rank.key} />
              <View style={styles.summaryText}>
                <FitText style={[styles.summaryRank, { color: colors.deepTurquoise }]} numberOfLines={1} testID="achievements-summary-rank">
                  {t('achievementsV2.screen.rank_line', { rank: rankName, level: progress.level })}
                </FitText>
                <FitText style={[styles.summaryCount, { color: colors.text }]} numberOfLines={1} testID="achievements-summary-count">
                  {counts.rare > 0
                    ? `${t('achievementsV2.screen.badges_of', { earned: counts.earned, total: counts.total })} · ${t('achievementsV2.screen.rare', { count: counts.rare })}`
                    : t('achievementsV2.screen.badges_of', { earned: counts.earned, total: counts.total })}
                </FitText>
                <View style={[styles.bar, { backgroundColor: light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)' }]}>
                  <View style={[styles.fill, { width: `${counts.total > 0 ? Math.round((counts.earned / counts.total) * 100) : 0}%`, backgroundColor: colors.deepTurquoise }]} />
                </View>
              </View>
              <TourAnchor id="achievements.rank" />
            </TouchableOpacity>
          )}

          <View style={styles.tabs}>
            <SegmentedTabs<Tab>
              tabs={[
                { key: 'badges', label: t('achievementsV2.tabs.badges') },
                { key: 'ranks', label: t('achievementsV2.tabs.ranks') },
                { key: 'season', label: t('achievementsV2.tabs.season') },
              ]}
              value={tab}
              onChange={setTab}
              testID="achievements-tabs"
            />
            <TourAnchor id="achievements.tabs" />
          </View>

          {tab === 'badges'
            ? BADGE_FAMILIES.map((family) => {
                const inFamily = views.filter((v) => v.badge.family === family);
                if (inFamily.length === 0) return null;
                const earned = inFamily.filter((v) => v.earned).length;
                return (
                  <View key={family} style={styles.family} testID={`achievements-family-${family}`}>
                    <GroupEyebrow label={family === 'secret' ? t('achievementsV2.families.secret') : `${t(`achievementsV2.families.${family}`)} · ${t('achievementsV2.screen.of', { earned, total: inFamily.length })}`} />
                    <View style={styles.grid}>
                      {inFamily.map((v) => (
                        <BadgeMedal
                          key={v.badge.key}
                          size={64}
                          icon={v.badge.icon}
                          rim={RARITY_RIM[v.badge.rarity]}
                          earned={v.earned}
                          hidden={v.hidden}
                          label={v.hidden ? t('achievementsV2.secret.title') : copy(v.badge, 'title')}
                          onPress={() => openBadge(v)}
                          style={styles.medal}
                          testID={`achievements-badge-${v.badge.key}`}
                        />
                      ))}
                      {Array.from({ length: (4 - (inFamily.length % 4)) % 4 }, (_, i) => (
                        <View key={`pad-${i}`} style={styles.medal} />
                      ))}
                    </View>
                    {family === firstFamily ? <TourAnchor id="achievements.badges" /> : null}
                  </View>
                );
              })
            : null}

          {tab === 'ranks' ? <RanksList level={progress.level} onRank={setRank} /> : null}

          {tab === 'season' ? (
            <SeasonCard
              season={data.season}
              pastSeasons={data.pastSeasons}
              accountCreatedAt={accountCreatedAt}
              onAction={act}
              onPast={(b, earned) => setBadge({ season: b, value: earned ? b.target : 0, target: b.target, earned })}
            />
          ) : null}
        </ScrollView>

        <RankDetailSheet rank={rank} progress={progress} weeksAtPace={rank && progress.level < rank.from ? weeksToRank(progress.totalXp, rank, data.week) : null} onClose={() => setRank(null)} />
        <BadgeDetailSheet item={badge ? { ...badge, until: badge.season ? formatUntil(data.season.until, i18n.language) : undefined } : null} currency={currency} onAction={act} onClose={() => setBadge(null)} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.base, paddingBottom: 140 },
  subtitle: { ...textStyles.caption, marginBottom: spacing.base },
  summary: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base },
  summaryText: { flex: 1, minWidth: 0, marginLeft: spacing.md },
  summaryRank: { ...textStyles.micro, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase' },
  summaryCount: { ...textStyles.cardTitle, marginTop: 2 },
  bar: { height: 4, borderRadius: borderRadius.round, overflow: 'hidden', marginTop: spacing.sm, width: '60%' },
  fill: { height: '100%', borderRadius: borderRadius.round },
  tabs: { marginTop: spacing.base, marginBottom: spacing.xl },
  family: { marginBottom: spacing.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.base },
  medal: { width: '25%' },
});
