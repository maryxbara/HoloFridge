/**
 * One kept recipe in the streak sheet: photo, title, "Unlocked on day N" and a
 * chevron, or a blurred photo with a lock and the day it opens.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
// 3 Dec 2026: expo-image — disk-cached and decoded off the main thread (Android scroll).
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { LOCK_ICON } from '@/streak/palette';
import type { StreakRecipe } from '@/streak/useStreakRecipes';

export const LOCKED_BLUR = 14;

export interface StreakRecipeRowProps {
  day: number;
  recipeId: string;
  recipe: StreakRecipe | undefined;
  locked: boolean;
  onPress?: () => void;
  last?: boolean;
  testID?: string;
}

export const StreakRecipeRow: React.FC<StreakRecipeRowProps> = ({ day, recipeId, recipe, locked, onPress, last = false, testID }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const title = recipe?.title ?? '';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={locked || !onPress}
      activeOpacity={0.8}
      accessibilityRole={locked ? undefined : 'button'}
      accessibilityLabel={locked ? `${title}, ${t('streak.day_n', { day })}` : `${title}, ${t('streak.unlocked_on', { day })}`}
      style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider }]}
      testID={testID}
    >
      <View style={styles.thumb}>
        <Image cachePolicy="memory-disk" source={recipe?.image ?? getHoloChefImage(recipeId)} style={StyleSheet.absoluteFill} blurRadius={locked ? LOCKED_BLUR : 0} />
        {locked ? (
          <View style={styles.lock}>
            <Ionicons name="lock-closed" size={18} color={LOCK_ICON} />
          </View>
        ) : null}
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: locked ? colors.textTertiary : colors.text }]} numberOfLines={2}>{title}</Text>
        {!locked ? <Text style={[styles.sub, { color: colors.textTertiary }]}>{t('streak.unlocked_on', { day })}</Text> : null}
      </View>
      {locked ? (
        <Text style={[styles.day, { color: colors.textTertiary }]}>{t('streak.day_n', { day })}</Text>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md },
  thumb: { width: 60, height: 60, borderRadius: borderRadius.medium, overflow: 'hidden' },
  lock: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, marginHorizontal: spacing.md },
  title: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: 2 },
  day: { ...textStyles.caption },
});
