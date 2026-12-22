/**
 * The streak recipes' own sections on the recipe page (mockup approved
 * 20 Oct 2026, docs/mockups/streak-recipe-detail): prep, cook and total time;
 * nutrition per 100 g, per serving and for the whole recipe; the allergens;
 * a servings stepper. Every figure comes from what the library serves for the
 * recipe (per-serving values computed from its ingredients, and the estimated
 * finished weight); nothing here estimates.
 */

import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { STREAK_RECIPE_IDS } from '@/streak/rewards';
import { intlLocale } from '@/i18n/intlLocale';

const STREAK_IDS: ReadonlySet<string> = new Set(STREAK_RECIPE_IDS);

export function isStreakRecipe(id: string | null | undefined): boolean {
  return !!id && STREAK_IDS.has(id);
}

export type NutritionView = 'per100g' | 'perServing' | 'whole';

export interface NutritionFigures {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Grams of finished dish the figures are for; null when the weight is unknown. */
  grams: number | null;
}

interface NutritionSource {
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fats?: number | null;
  servings?: number | null;
  total_weight_g?: number | null;
}

const macro = (n: number) => Math.round(n * 10) / 10;

/**
 * The three views from the per-serving values. Per 100 g divides the whole
 * recipe by its finished weight, the same formula the server uses; the whole
 * recipe follows the servings the reader picked.
 */
export function streakNutritionViews(
  recipe: NutritionSource,
  servings: number,
): { perServing: NutritionFigures; per100g: NutritionFigures | null; whole: NutritionFigures } | null {
  const kcal = Number(recipe.calories);
  const own = Number(recipe.servings);
  if (!Number.isFinite(kcal) || kcal <= 0 || !Number.isFinite(own) || own <= 0) return null;
  const serving = { kcal, protein: Number(recipe.protein) || 0, carbs: Number(recipe.carbs) || 0, fat: Number(recipe.fats) || 0 };
  const weight = Number(recipe.total_weight_g);
  const servingGrams = Number.isFinite(weight) && weight > 0 ? weight / own : null;
  const scale = (factor: number, grams: number | null): NutritionFigures => ({
    kcal: Math.round(serving.kcal * factor),
    protein: macro(serving.protein * factor),
    carbs: macro(serving.carbs * factor),
    fat: macro(serving.fat * factor),
    grams: grams == null ? null : Math.round(grams),
  });
  return {
    perServing: scale(1, servingGrams),
    per100g: servingGrams ? scale(100 / servingGrams, 100) : null,
    whole: scale(servings, servingGrams == null ? null : servingGrams * servings),
  };
}

const ALLERGEN_KEYS: Record<string, string> = {
  dairy: 'dairy', milk: 'dairy', eggs: 'eggs', egg: 'eggs', gluten: 'gluten', wheat: 'wheat', fish: 'fish',
  shellfish: 'shellfish', soy: 'soy', peanuts: 'peanuts', 'tree nuts': 'treeNuts', tree_nuts: 'treeNuts',
  sesame: 'sesame', mustard: 'mustard', sulfites: 'sulfites', sulphites: 'sulfites', celery: 'celery', lupin: 'lupin',
};

/** The served allergen label in the reader's language; unknown ones as served. */
export function allergenLabelKey(label: string): string | null {
  const key = ALLERGEN_KEYS[label.trim().toLowerCase()];
  return key ? `profile.allergiesList.${key}` : null;
}

/**
 * "1 serving" / "2 servings". Android builds it as a plain string because
 * i18next's count plural drops the word there; the plural form is picked from
 * the locale's rules, not left at "servings" for every number.
 */
export function servingsText(t: (k: string, o?: any) => string, count: number, language?: string): string {
  if (Platform.OS !== 'android') return t('recipeDetailScreen.servingsCount', { count });
  let form = 'other';
  try {
    form = new Intl.PluralRules(intlLocale(language)).select(count);
  } catch {
    // no plural rules for this locale: the "other" form
  }
  const tpl = t(`recipeDetailScreen.servingsCount_${form}`, { defaultValue: '' }) || t('recipeDetailScreen.servingsCount_other', { defaultValue: '' });
  return tpl.includes('{{count}}') ? tpl.replace('{{count}}', String(count)) : `${count} ${t('recipeDetailScreen.servings', 'servings')}`;
}

export const StreakTimesCard: React.FC<{ prepMinutes: number; cookMinutes: number; style?: StyleProp<ViewStyle> }> = ({ prepMinutes, cookMinutes, style }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const min = t('recipeDetailScreen.units.min');
  const tiles = [
    { key: 'prep', label: t('recipeDetailScreen.streak.prep'), value: `${prepMinutes} ${min}` },
    { key: 'cook', label: t('recipeDetailScreen.streak.cook'), value: cookMinutes > 0 ? `${cookMinutes} ${min}` : t('recipeDetailScreen.streak.noCooking') },
    { key: 'total', label: t('recipeDetailScreen.streak.total'), value: `${prepMinutes + cookMinutes} ${min}` },
  ];
  return (
    <Card style={style} padding={spacing.lg}>
      <View style={styles.tiles} testID="streak-times">
        {tiles.map((tile) => (
          <View key={tile.key} style={[styles.tile, { borderColor: colors.divider }]} testID={`streak-time-${tile.key}`}>
            <Text style={[styles.tileLabel, { color: colors.textTertiary }]}>{tile.label}</Text>
            <Text style={[styles.tileValue, { color: colors.text }]}>{tile.value}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
};

export const ServingsStepper: React.FC<{ value: number; onChange: (next: number) => void }> = ({ value, onChange }) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const canDecrement = value > 1;
  return (
    <View style={[styles.stepper, { borderColor: colors.divider }]} testID="streak-servings-stepper">
      <TouchableOpacity
        onPress={() => canDecrement && onChange(Math.max(1, Math.round(value) - 1))}
        disabled={!canDecrement}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={t('recipeDetailScreen.streak.fewerServings')}
        testID="streak-servings-minus"
      >
        <Ionicons name="remove" size={18} color={canDecrement ? colors.text : colors.textTertiary} />
      </TouchableOpacity>
      <Text style={[styles.stepperValue, { color: colors.text }]} testID="streak-servings-value">{servingsText(t, value, i18n?.language)}</Text>
      <TouchableOpacity
        onPress={() => onChange(Math.round(value) + 1)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={t('recipeDetailScreen.streak.moreServings')}
        testID="streak-servings-plus"
      >
        <Ionicons name="add" size={18} color={colors.text} />
      </TouchableOpacity>
    </View>
  );
};

export const StreakNutritionCard: React.FC<{
  recipe: NutritionSource;
  servings: number;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
}> = ({ recipe, servings, style, titleStyle }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [view, setView] = useState<NutritionView>('per100g');
  const views = streakNutritionViews(recipe, servings);
  if (!views) return null;
  const current: NutritionView = view === 'per100g' && !views.per100g ? 'perServing' : view;
  const shown = views[current] ?? views.perServing;
  const g = t('recipeDetailScreen.units.gShort');
  const caption =
    current === 'per100g'
      ? t('recipeDetailScreen.streak.per100gCaption')
      : shown.grams == null
        ? null
        : `${t(current === 'whole' ? 'recipeDetailScreen.streak.wholeAbout' : 'recipeDetailScreen.streak.servingAbout')} ${shown.grams}\u00A0${g}`;
  const segments: { key: NutritionView; label: string }[] = [
    ...(views.per100g ? [{ key: 'per100g' as const, label: t('recipeDetailScreen.streak.per100g') }] : []),
    { key: 'perServing', label: t('recipeDetailScreen.streak.perServing') },
    { key: 'whole', label: t('recipeDetailScreen.streak.wholeRecipe') },
  ];
  const macros = [
    { key: 'protein', label: t('recipeDetailScreen.nutritionLabels.protein'), value: shown.protein },
    { key: 'carbs', label: t('recipeDetailScreen.nutritionLabels.carbs'), value: shown.carbs },
    { key: 'fat', label: t('recipeDetailScreen.nutritionLabels.fats'), value: shown.fat },
  ];
  return (
    <Card style={style} padding={spacing['2xl']}>
      <Text style={titleStyle}>{t('recipeDetailScreen.streak.nutrition')}</Text>
      <View style={[styles.segments, { borderColor: colors.divider }]} accessibilityRole="tablist">
        {segments.map((s) => {
          const active = s.key === current;
          return (
            <TouchableOpacity
              key={s.key}
              onPress={() => setView(s.key)}
              style={[styles.segment, active && { backgroundColor: colors.text + '14' }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              testID={`streak-nutrition-${s.key}`}
            >
              <Text numberOfLines={1} style={[styles.segmentText, { color: active ? colors.text : colors.textTertiary }, active && styles.segmentTextActive]}>
                {s.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.kcalRow}>
        <Text style={[styles.kcalValue, { color: colors.text }]} testID="streak-nutrition-kcal">{shown.kcal}</Text>
        <Text style={[styles.kcalUnit, { color: colors.textTertiary }]}>{t('recipeDetailScreen.units.kcal')}</Text>
      </View>
      {caption ? <Text style={[styles.caption, { color: colors.textTertiary }]} testID="streak-nutrition-caption">{caption}</Text> : null}
      <View style={styles.tiles}>
        {macros.map((m) => (
          <View key={m.key} style={[styles.tile, { borderColor: colors.divider }]} testID={`streak-nutrition-${m.key}`}>
            <Text style={[styles.tileLabel, { color: colors.textTertiary }]}>{m.label}</Text>
            <Text style={[styles.tileValue, { color: colors.text }]}>{`${m.value}\u00A0${g}`}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.note, { color: colors.textTertiary }]}>{t('recipeDetailScreen.streak.estimatedNote')}</Text>
    </Card>
  );
};

export const StreakAllergensCard: React.FC<{
  allergens: readonly string[] | null | undefined;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
}> = ({ allergens, style, titleStyle }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const list = (allergens ?? []).filter((a) => typeof a === 'string' && a.trim());
  return (
    <Card style={style} padding={spacing['2xl']}>
      <Text style={titleStyle}>{t('recipeDetailScreen.streak.allergens')}</Text>
      {list.length === 0 ? (
        <Text style={[styles.note, { color: colors.textTertiary, marginTop: 0 }]}>{t('recipeDetailScreen.streak.noAllergens')}</Text>
      ) : (
        <View style={styles.chips} testID="streak-allergens">
          {list.map((a) => {
            const key = allergenLabelKey(a);
            return (
              <View key={a} style={[styles.chip, { borderColor: colors.critical + '66', backgroundColor: colors.critical + '14' }]}>
                <Text style={[styles.chipText, { color: colors.critical }]}>{key ? t(key, a) : a}</Text>
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  tileLabel: {
    ...textStyles.caption,
    fontSize: 11,
    marginBottom: 2,
  },
  tileValue: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  stepperValue: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
  },
  segments: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
    marginBottom: spacing.lg,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 9,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  segmentText: {
    ...textStyles.caption,
    fontSize: 12,
  },
  segmentTextActive: {
    fontWeight: '700',
  },
  kcalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  kcalValue: {
    ...textStyles.h2,
    fontSize: 30,
  },
  kcalUnit: {
    ...textStyles.caption,
    fontSize: 13,
  },
  caption: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  note: {
    ...textStyles.caption,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: spacing.md,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
  },
  chipText: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
  },
});
