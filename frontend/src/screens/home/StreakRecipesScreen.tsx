/**
 * Holo's recipes (reference `docs/mockups/streak-holo-recipe/streak-03-holo-recipes.jpg`):
 * every recipe Holo keeps for the streak on a timeline of days. Unlocked ones
 * open the recipe page; the next one says how many days are left; the rest
 * stay blurred. Read-only.
 */

import React, { useRef } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { FlamePill } from '@/components/streak/StreakFlame';
import { LOCKED_BLUR } from '@/components/streak/StreakRecipeRow';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { LOCK_ICON, useFlameColors } from '@/streak/palette';
import { rewardRecipeId, safeAlternativeId } from '@/streak/rewards';
import { currentCount, dayKey, useStreakStore } from '@/streak/useStreakStore';
import { useStreakRecipes } from '@/streak/useStreakRecipes';
import { rewardTimeline, type RewardState } from '@/streak/view';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { recipeTitle } from '@/utils/recipeTitle';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';

const CIRCLE = 52;

export const StreakRecipesScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const light = colors.scheme === 'light';
  const lastDay = useStreakStore((s) => s.lastDay);
  const storedCount = useStreakStore((s) => s.count);
  const restWeek = useStreakStore((s) => s.restWeek);
  const unlocked = useStreakStore((s) => s.unlocked);
  const count = currentCount({ lastDay, count: storedCount, restWeek }, dayKey(new Date()));
  const { byId, avoided } = useStreakRecipes();
  const timeline = rewardTimeline(count, unlocked);
  const scrollRef = useRef<ScrollView>(null);

  const circleLook = (state: RewardState) =>
    state === 'unlocked'
      ? { box: { backgroundColor: flame.flame, borderColor: flame.flame }, text: flame.ink }
      : state === 'next'
      ? { box: { backgroundColor: flame.tint, borderColor: flame.border }, text: flame.flame }
      : { box: light ? { backgroundColor: colors.background, borderColor: colors.divider } : { backgroundColor: colors.card, borderColor: colors.cardBorder }, text: colors.textTertiary };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="streak-recipes-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('streak.screen.eyebrow')}</Text>
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{t('streak.screen.title')}</FitText>
          </View>
          {count > 0 ? <FlamePill count={count} size="medium" accessibilityLabel={t('streak.days_in_row', { count })} testID="streak-recipes-pill" /> : null}
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="streak-recipes">
          <TourScrollHost pageId="streakRecipes" scrollRef={scrollRef} />
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('streak.screen.subtitle')}</Text>

          {timeline.map(({ reward, state, inDays }, i) => {
            const id = rewardRecipeId(reward, avoided);
            const recipe = byId[id];
            const altId = safeAlternativeId(reward, avoided);
            const alt = altId ? byId[altId]?.title : null;
            const look = circleLook(state);
            const following = timeline[i + 1];
            const open = state === 'unlocked';
            const status =
              state === 'unlocked' ? t('streak.screen.status_open') : state === 'next' ? t('streak.screen.in_days', { count: inDays }) : t('streak.screen.locked');
            const statusColor = state === 'unlocked' ? colors.deepTurquoise : state === 'next' ? flame.flame : colors.textTertiary;
            return (
              <View key={reward.day} style={styles.row} testID={`streak-recipes-${reward.day}-${state}`}>
                <View style={styles.rail}>
                  {following ? (
                    <View style={[styles.line, { backgroundColor: following.state === 'locked' ? colors.divider : flame.flame }]} />
                  ) : null}
                  <View style={[styles.circle, look.box]}>
                    <Text style={[styles.circleDay, { color: look.text }]}>{reward.day}</Text>
                    <Text style={[styles.circleLabel, { color: look.text }]}>{t('streak.screen.day_label')}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  disabled={!open}
                  onPress={() => navigation.navigate('RecipeDetail', { recipeId: id })}
                  activeOpacity={0.85}
                  accessibilityRole={open ? 'button' : undefined}
                  accessibilityLabel={[recipe?.title, status].filter(Boolean).join(', ')}
                  style={[styles.card, { backgroundColor: colors.card, borderColor: state === 'next' ? flame.border : colors.cardBorder }]}
                  testID={`streak-recipes-card-${reward.day}`}
                >
                  <View style={styles.photo}>
                    <Image source={recipe?.image ?? getHoloChefImage(id)} style={StyleSheet.absoluteFill} blurRadius={open ? 0 : LOCKED_BLUR} />
                    {!open ? (
                      <View style={styles.lock}>
                        <Ionicons name="lock-closed" size={20} color={LOCK_ICON} />
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.cardText}>
                    <Text style={[styles.recipeTitle, { color: state === 'locked' ? colors.textTertiary : colors.text }]} numberOfLines={2}>
                      {recipeTitle(recipe?.title)}
                    </Text>
                    {alt ? (
                      <Text style={[styles.alt, { color: colors.textTertiary }]} numberOfLines={2}>
                        {t('streak.screen.safe_alternative', { title: alt })}
                      </Text>
                    ) : null}
                    <Text style={[styles.status, { color: statusColor }]}>
                      {status}
                      {open ? ' ›' : ''}
                    </Text>
                  </View>
                  {i === 0 ? <TourAnchor id="streakRecipes.firstCard" /> : null}
                </TouchableOpacity>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  content: { paddingHorizontal: layout.screenPadding, paddingBottom: 140 },
  subtitle: { ...textStyles.caption, marginTop: spacing.md, marginBottom: spacing.xl },
  row: { flexDirection: 'row', marginBottom: spacing.base },
  rail: { width: CIRCLE, alignItems: 'center' },
  line: { position: 'absolute', top: CIRCLE, bottom: -spacing.base, width: 2 },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  circleDay: { ...textStyles.body, fontWeight: '600', lineHeight: 20 },
  circleLabel: { ...textStyles.micro, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', lineHeight: 12 },
  card: { flex: 1, flexDirection: 'row', marginLeft: spacing.md, borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.md },
  photo: { width: 84, height: 84, borderRadius: borderRadius.medium, overflow: 'hidden' },
  lock: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, marginLeft: spacing.md, justifyContent: 'center' },
  recipeTitle: { ...textStyles.cardTitle },
  alt: { ...textStyles.caption, marginTop: 2 },
  status: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.sm },
});
