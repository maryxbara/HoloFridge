/**
 * "Holo's recipes" row on the Profile (reference
 * `docs/mockups/profile/profile-tabs-01-progress.jpg`): flame, "Holo's
 * recipes", "2 unlocked by your streak · next on day 14", chevron. Opens
 * Holo's recipes.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { FlameCircle } from '@/components/streak/StreakFlame';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { useFlameColors } from '@/streak/palette';
import { nextLockedReward } from '@/streak/view';
import { TourAnchor } from '@/features/tour/TourAnchor';

export interface StreakProfileRowProps {
  count: number;
  unlocked: readonly number[];
  onPress: () => void;
  /** Guided-tour target id; renders a TourAnchor over the row. */
  tourAnchorId?: string;
}

export const StreakProfileRow: React.FC<StreakProfileRowProps> = ({ count, unlocked, onPress, tourAnchorId }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const next = nextLockedReward(count, unlocked);
  const parts: string[] = [];
  if (unlocked.length > 0) parts.push(t('streak.profile.unlocked_by_streak', { count: unlocked.length }));
  if (next) parts.push(unlocked.length > 0 ? t('streak.profile.next_on', { day: next.day }) : t('streak.profile.first_on', { day: next.day }));
  const title = t('streak.screen.title');
  const sub = parts.join(' · ');
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={[title, sub].filter(Boolean).join(', ')}
      style={[styles.card, { backgroundColor: colors.card, borderColor: flame.border }]}
      testID="profile-streak"
    >
      <FlameCircle size={40} />
      <View style={styles.text}>
        <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</FitText>
        {sub ? <Text style={[styles.sub, { color: colors.textTertiary }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginBottom: spacing.xl },
  text: { flex: 1, minWidth: 0, marginHorizontal: spacing.md },
  title: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: 2 },
});
