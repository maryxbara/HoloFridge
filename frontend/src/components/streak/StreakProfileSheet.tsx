/**
 * The streak sheet opened from the Profile level card's flame (reference
 * `docs/mockups/files/profile-05-streak-sheet.jpg`): "12 days in a row", "One
 * rest day a week keeps it safe.", this week Monday to Sunday, the next kept
 * recipe with a lock and how many days are left, and one button to Holo's
 * recipes. Read-only.
 */

import React from 'react';
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { FlameCircle } from '@/components/streak/StreakFlame';
import { LOCKED_BLUR } from '@/components/streak/StreakRecipeRow';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { useFlameColors } from '@/streak/palette';
import { rewardRecipeId } from '@/streak/rewards';
import { useStreakRecipes } from '@/streak/useStreakRecipes';
import { nextLockedReward, weekRow } from '@/streak/view';
import { getHoloChefImage } from '@/utils/holoChefImages';

export interface StreakProfileSheetProps {
  visible: boolean;
  count: number;
  best: number;
  days: readonly string[];
  unlocked: readonly number[];
  today: string;
  onOpenRecipes: () => void;
  onClose: () => void;
}

export const StreakProfileSheet: React.FC<StreakProfileSheetProps> = ({ visible, count, best, days, unlocked, today, onOpenRecipes, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const { byId, avoided } = useStreakRecipes();
  if (!visible) return null;

  const week = weekRow(days, today);
  const next = nextLockedReward(count, unlocked);
  const nextId = next ? rewardRecipeId(next, avoided) : null;
  const nextRecipe = nextId ? byId[nextId] : undefined;
  const subtitle = count <= 1 && best > 1 ? t('streak.sheet.reset') : t('streak.sheet.rest_day');

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={t('streak.unlock.later')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="streak-profile-sheet">
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <View style={styles.header}>
            <FlameCircle size={56} />
            <View style={styles.headerText}>
              <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit testID="streak-profile-sheet-title">
                {t('streak.days_in_row', { count })}
              </FitText>
              <Text style={[styles.subtitle, { color: colors.textTertiary }]} testID="streak-profile-sheet-subtitle">
                {subtitle}
              </Text>
            </View>
          </View>

          <View style={styles.week} testID="streak-profile-week">
            {week.map((d) => (
              <View key={d.day} style={styles.weekDay}>
                <FlameCircle size={40} variant={d.state === 'today' ? 'solid' : d.state === 'done' ? 'tinted' : d.state === 'future' ? 'dashed' : 'muted'} testID={`streak-profile-week-${d.weekday}-${d.state}`} />
                <Text style={[styles.weekLabel, { color: colors.textSecondary }]}>{t(`recipesScreen.mealPlan.daysShort.${d.weekday}`)}</Text>
              </View>
            ))}
          </View>

          {next && nextId ? (
            <View style={[styles.nextCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="streak-profile-next">
              <View style={styles.thumb}>
                <Image source={nextRecipe?.image ?? getHoloChefImage(nextId)} style={StyleSheet.absoluteFill} blurRadius={LOCKED_BLUR} />
              </View>
              <View style={styles.nextText}>
                <FitText style={[styles.nextTitle, { color: colors.text }]} numberOfLines={1}>
                  {t('streak.sheet.next_on_day', { day: next.day })}
                </FitText>
                <Text style={[styles.nextSub, { color: colors.textTertiary }]} numberOfLines={1}>
                  {[t('streak.sheet.days_to_go', { count: next.day - count }), nextRecipe?.title].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Ionicons name="lock-closed" size={16} color={flame.flame} />
            </View>
          ) : (
            <View style={[styles.nextCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="streak-profile-next">
              <Text style={[styles.nextTitle, { color: colors.text }]}>{t('streak.sheet.all_open')}</Text>
            </View>
          )}

          <TouchableOpacity
            onPress={onOpenRecipes}
            activeOpacity={0.8}
            accessibilityRole="button"
            style={[styles.button, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
            testID="streak-profile-sheet-recipes"
          >
            <Text style={[styles.buttonText, { color: colors.text }]}>
              {unlocked.length > 0 ? t('streak.sheet.recipes_unlocked', { count: unlocked.length }) : t('streak.screen.title')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerText: { flex: 1, marginLeft: spacing.base },
  title: { ...textStyles.h2, fontWeight: '700' },
  subtitle: { ...textStyles.caption, marginTop: 2 },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xl },
  weekDay: { alignItems: 'center' },
  weekLabel: { ...textStyles.caption, marginTop: spacing.xs },
  nextCard: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.medium, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, marginTop: spacing.xl },
  thumb: { width: 40, height: 40, borderRadius: 10, overflow: 'hidden' },
  nextText: { flex: 1, minWidth: 0, marginHorizontal: spacing.md },
  nextTitle: { ...textStyles.cardTitle },
  nextSub: { ...textStyles.caption, marginTop: 2 },
  button: { height: 48, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: spacing.base },
  buttonText: { ...textStyles.action },
});
