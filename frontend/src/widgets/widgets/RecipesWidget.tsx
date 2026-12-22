/**
 * Recipes widget (A4, Premium; S15 Part C2 — reference `home-widgets.jpg`):
 * today's pick as a row — photo, title, "N% of ingredients in your fridge ·
 * N min", and "Cook" on large. Since 8 Oct the pick is the hero row of the
 * For-you rail (`useRecipesWidgetData`): a library recipe with its own photo,
 * the same one the Recipes page shows in "Let's cook this today". Tapping the
 * pick opens RecipeDetail and marks the recipe seen; tapping the frame opens
 * the Recipes tab.
 */

import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { markSeen } from '@/recipes/rotation';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';
import { useExampleRecipeImages, useRecipesWidgetData } from '../data/recipes';
import { recipeTitle } from '@/utils/recipeTitle';
import { TourAnchor } from '@/features/tour/TourAnchor';

export interface RecipesWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
}

export const RecipesWidget: React.FC<RecipesWidgetProps> = ({ size, locked, onSeePlans, holo }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const examples = useExampleRecipeImages(true, 1);
  const colors = useTheme().colors;
  const data = useRecipesWidgetData(!locked);

  let status: WidgetStatus = data.status;
  if (locked) status = 'locked';

  const openPick = () => {
    if ('item' in data) {
      void markSeen(data.item.recipe_key);
      navigation.navigate('RecipeDetail', { recipeId: data.item.id });
    } else {
      WIDGET_LINKS.recipes(navigation);
    }
  };

  const ready = 'title' in data && data.ready != null ? data.ready : null;
  const minutes = 'item' in data && data.item.minutes ? t('widgets.recipes.minutes', { count: data.item.minutes }) : null;
  const kcal = 'item' in data
    ? (data.item.kcal_per_100g
      ? `${data.item.kcal_per_100g} ${t('recipeDetailScreen.units.kcalPer100g')}`
      : data.item.kcal_per_serving
        ? t('recipesV2.hero.kcal', { count: data.item.kcal_per_serving })
        : null)
    : null;
  const timeKcal = [minutes, kcal].filter(Boolean).join(' · ');

  // The same picture RecipeDetail shows: the recipe's own photo, or the Holo
  // chef picture keyed by the recipe id.
  const image = 'item' in data ? (data.item.image_url ? { uri: getFullImageUrl(data.item.image_url, 200) } : getHoloChefImage(data.item.id)) : null;

  return (
    <WidgetFrame
      widgetKey="recipes"
      size={size}
      status={status}
      updatedAt={'updatedAt' in data ? data.updatedAt : null}
      empty={{ title: t('widgets.recipes.empty_title'), text: t('widgets.recipes.empty_line'), actionLabel: t('widgets.recipes.browse'), onAction: () => WIDGET_LINKS.recipes(navigation), image: examples[0] }}
      locked={{ requiredPlan: 'premium', onSeePlans: onSeePlans ?? (() => {}) }}
      onPress={() => WIDGET_LINKS.recipes(navigation)}
      holo={holo}
      loadingBody={
        <View testID="widget-recipes-skeleton">
          <Text style={[styles.label, { color: colors.textTertiary }]}>{t('widgets.recipes.today').toUpperCase()}</Text>
          <View style={[styles.photo, { backgroundColor: colors.surface }]} />
          <View style={styles.titleLine}>
            <View style={[styles.bar, styles.barTitle, { backgroundColor: colors.surface }]} />
          </View>
          <View style={styles.metaLine}>
            <View style={[styles.bar, styles.barMeta, { backgroundColor: colors.surface }]} />
          </View>
        </View>
      }
      testID="widget-recipes"
    >
      {'title' in data ? (
        <TouchableOpacity onPress={openPick} accessibilityRole="button" testID="widget-recipes-pick">
          <Text style={[styles.label, { color: colors.textTertiary }]}>{t('widgets.recipes.today').toUpperCase()}</Text>
          {/* Same shape as a Meal plan slot (Mariia, 8 Oct): the photo carries the card, the text under it stays small. */}
          {image ? <Image source={image} style={[styles.photo, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID="widget-recipes-photo" /> : null}
          <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {recipeTitle(data.title)}
          </FitText>
          {/* "✓ 4 · 24 min": ingredients you have (icon + number, every language) and the time; spoken form as the a11y label. */}
          {ready != null || timeKcal ? (
            <View style={styles.metaRow} accessibilityLabel={ready != null ? t('widgets.recipes.ready', { count: ready }) : undefined} testID="widget-recipes-ready">
              {ready != null ? <Ionicons name="checkmark" size={12} color={colors.deepTurquoise} /> : null}
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {ready != null ? String(ready) : ''}
                {ready != null && timeKcal ? ' · ' : ''}
                {timeKcal}
              </Text>
            </View>
          ) : null}
          {size === 'large' ? <Text style={[styles.action, { color: colors.deepTurquoise }]}>{t('widgets.recipes.cook')}</Text> : null}
          <TourAnchor id="home.recipePick" />
        </TouchableOpacity>
      ) : null}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  label: { ...textStyles.micro, letterSpacing: 1 },
  // Meal plan slot proportions: full-width photo, caption title, micro meta.
  photo: { width: '100%', height: 64, borderRadius: borderRadius.small, marginTop: spacing.xs },
  // 13 Oct: 14 px (between caption 13 and body 16) so the title is readable.
  title: { fontSize: 14, lineHeight: 18, fontWeight: '600', marginTop: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  meta: { ...textStyles.micro, marginLeft: 2, flexShrink: 1 },
  action: { ...textStyles.action, marginTop: spacing.sm },
  // Skeleton lines: the loaded title and meta line heights, so nothing moves when the pick arrives.
  titleLine: { height: 18, marginTop: spacing.xs, justifyContent: 'center' },
  metaLine: { height: textStyles.micro.lineHeight, marginTop: 2, justifyContent: 'center' },
  bar: { height: 10, borderRadius: 5 },
  barTitle: { width: '80%' },
  barMeta: { width: '50%' },
});
