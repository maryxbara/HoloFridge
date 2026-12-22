/**
 * Meal plan widget (Premium; S15 Part C2 — reference `home-widgets.jpg`):
 * today's three slots — breakfast, lunch, dinner — with the current slot
 * highlighted by the local hour and a "+" on empty slots. Reads
 * `useMealPlanStore.currentPlan` (the plan the generator saved); with
 * `meal_plan_v2` (S21) it reads today's slots from `usePlanWidgetData` instead:
 * kcal only when the server grounded the dish ("—" otherwise), a check on a
 * logged slot. Without a v2 plan for today it shows the recipes planned for
 * today in Recipes → Plan (`cookingPlanSlots`, 8 Oct) and opens Recipes; those
 * slots carry − (remove, toast to undo) and ⇄ (ReplaceMealSheet) in place of the
 * kcal line, which the planner never has. With neither it is the empty state
 * with "Plan my week".
 * Opens the plan on the Recipes page (`WIDGET_LINKS.meal_plan`, 10 Oct); a dish
 * opens its recipe; "Plan my week" opens Holo's week picker.
 * Below Premium (Mariia, 2 Nov: Holo fills it, so it is Premium) it is the
 * blurred locked frame: the three example slots without "+", a lock and one
 * line, and the whole card opens Pricing for Premium. Standard plans its own
 * week on the Recipes page.
 */

import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useMealPlanStore, type Meal } from '@/store/useMealPlanStore';
import { PLAN_DAYS, useCookingPlanStore } from '@/store/useCookingPlanStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature } from '@/features/subscription/entitlements';
import { isFeatureEnabled } from '@/services/featureFlags';
import { kcalLabel, slotStatus } from '@/plan/helpers';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { useExampleRecipeImages, useLocalizedRecipeTitles } from '@/widgets/data/recipes';
import { cookingPlanSlots, usePlanWidgetData, type PlannerMeal } from '../data/plan';
import type { PlanMeal } from '@/plan/types';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame, type WidgetFrameProps, type WidgetStatus } from '../WidgetFrame';
import { WIDGET_ACTIONS, WIDGET_LINKS } from '../links';
import { ReplaceMealSheet } from '../ReplaceMealSheet';
import { BASE_RECIPE_PHOTOS } from '../baseRecipePhotos';
import type { WidgetSize } from '../registry';
import { recipeTitle } from '@/utils/recipeTitle';
import { TourAnchor } from '@/features/tour/TourAnchor';

export type PlanSlot = 'breakfast' | 'lunch' | 'dinner';
export const PLAN_SLOTS: readonly PlanSlot[] = ['breakfast', 'lunch', 'dinner'];

/** Which slot is "now": breakfast before 11, lunch before 16, dinner after. */
export function currentSlot(hour: number): PlanSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  return 'dinner';
}

export function localDateKey(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** Today's meal per slot; a date is matched on its calendar day only. */
export function todaySlots(meals: readonly Meal[] | undefined, now: Date = new Date()): Record<PlanSlot, Meal | null> {
  const key = localDateKey(now);
  const out: Record<PlanSlot, Meal | null> = { breakfast: null, lunch: null, dinner: null };
  for (const m of meals ?? []) {
    if (!m.date || m.date.slice(0, 10) !== key) continue;
    if (m.mealType === 'breakfast' || m.mealType === 'lunch' || m.mealType === 'dinner') out[m.mealType] = out[m.mealType] ?? m;
  }
  return out;
}

/**
 * The slot's picture (8 Oct): the recipe's own photo, or the Holo chef
 * picture keyed by the recipe — the same picture RecipeDetail shows.
 */
export function slotImage(meal: { recipeKey: string; image_url?: string | null }): ImageSourcePropType {
  return meal.image_url ? { uri: getFullImageUrl(meal.image_url, 200) } : getHoloChefImage(meal.recipeKey);
}

export interface MealPlanWidgetProps {
  size: WidgetSize;
  locked?: boolean;
  onSeePlans?: () => void;
  holo?: WidgetFrameProps['holo'];
  /** Test seam: the local hour used to highlight the current slot. */
  hour?: number;
}

/** Holo filling the day is Premium; below it the widget is locked whatever Home passes. */
function useHoloPlansDay(): boolean {
  const planId = useSubscriptionStore((s) => s.planId);
  return canUseFeature(planId, 'mealplan.personal_generate').allowed;
}

export const MealPlanWidget: React.FC<MealPlanWidgetProps> = (props) => {
  if (isFeatureEnabled('meal_plan_v2')) return <MealPlanWidgetV2 {...props} />;
  return <MealPlanWidgetLegacy {...props} />;
};

/** S21: today's slots from the v2 plan. */
const MealPlanWidgetV2: React.FC<MealPlanWidgetProps> = ({ size, locked, holo, hour }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const data = usePlanWidgetData();
  const examples = useExampleRecipeImages(true, 3);
  const holoPlansDay = useHoloPlansDay();
  const active = currentSlot(hour ?? new Date().getHours());
  const planned = useCookingPlanStore((s) => s.plannedRecipes);
  const fromRecipes = useMemo(() => (data.status === 'empty' ? cookingPlanSlots(planned, new Date(), active) : null), [data.status, planned, active]);
  // Planner entries keep the English title they were planned with; show the app language (8 Oct).
  // Library dishes of a server plan too (13 Oct): the plan stores the title it was written with and
  // `/today` localises on read, but a `today` persisted before a language change, or a backend
  // without that step, hands back English — so the widget asks the library by `recipe_id` as well.
  const serverSlots = 'slots' in data ? data.slots : null;
  const plannerEntries = useMemo(() => {
    if (fromRecipes) return PLAN_SLOTS.map((s) => fromRecipes[s]).filter((m): m is PlanMeal => !!m).map((m) => ({ id: m.recipeKey, title: m.recipeTitle }));
    if (serverSlots) return PLAN_SLOTS.map((s) => serverSlots[s]).filter((m): m is PlanMeal & { recipe_id: string } => !!m?.recipe_id).map((m) => ({ id: m.recipe_id, title: m.recipeTitle }));
    return [];
  }, [fromRecipes, serverSlots]);
  const titles = useLocalizedRecipeTitles(plannerEntries);
  const titleOf = (meal: PlanMeal) => titles[fromRecipes ? meal.recipeKey : meal.recipe_id ?? ''] ?? meal.recipeTitle;

  // No plan is not an empty card: the three slots show a picture with "+" (Mariia, 8 Oct, first impression).
  // The registry lets every tier place this widget, so the lock comes from the plan or from `/plan/today`, not the prop.
  const isLocked = !!locked || !holoPlansDay || data.status === 'locked';
  const status: WidgetStatus = isLocked ? 'locked' : fromRecipes || data.status === 'empty' ? 'data' : data.status;
  const slots = isLocked ? null : 'slots' in data ? data.slots : fromRecipes;
  const seePremium = () => WIDGET_ACTIONS.seePlans(navigation, 'premium', 'meal_plan');
  // Either way the plan on the Recipes page (10 Oct).
  const open = isLocked ? seePremium : () => WIDGET_LINKS.meal_plan(navigation);
  // Tapping a dish opens its recipe (8 Oct; 10 Oct for the week Holo picks from the library, by `recipe_id`); a dish without a library id opens the plan.
  const openMeal = (meal: PlanMeal) => {
    if (fromRecipes) return navigation.navigate('RecipeDetail', { recipeId: meal.recipeKey });
    if (meal.recipe_id) return navigation.navigate('RecipeDetail', { recipeId: meal.recipe_id, source: 'meal_plan' });
    return open();
  };

  const today = PLAN_DAYS[(new Date().getDay() + 6) % 7];
  // `meal` set: the ⇄ replace sheet for that entry; unset: the add sheet for an empty slot.
  const [replacing, setReplacing] = useState<{ slot: PlanSlot; meal?: PlannerMeal } | null>(null);
  // The "+" on an empty slot really adds (Mariia, 15 Oct) when the day is the
  // device planner's to fill: no server plan for today and nothing locked.
  // A server (Holo) plan keeps its empty slots on the plan page.
  const addForSlot = !isLocked && !serverSlots ? (slot: PlanSlot) => setReplacing({ slot }) : null;
  const removeMeal = (slot: PlanSlot, meal: PlannerMeal) => {
    const entry = useCookingPlanStore.getState().plannedRecipes.find((e) => e.entryId === meal.entryId);
    if (!entry) return;
    useCookingPlanStore.getState().removeEntry(entry.entryId);
    holoToast.success(t('widgets.meal_plan.undo'), {
      title: t(`widgets.meal_plan.removed.${slot}`),
      onPress: () => {
        if (!useCookingPlanStore.getState().addToPlan(entry.recipe, entry.day, entry.mealSlot ?? slot)) return;
        const back = useCookingPlanStore.getState().plannedRecipes.find((e) => e.recipeId === entry.recipeId && e.day === entry.day);
        if (back && typeof entry.servings === 'number') useCookingPlanStore.getState().setEntryServings(back.entryId, entry.servings);
      },
    });
  };

  return (
    <WidgetFrame
      widgetKey="meal_plan"
      size={size}
      status={status}
      updatedAt={!isLocked && 'updatedAt' in data ? data.updatedAt : null}
      empty={{ title: t('widgets.meal_plan.empty_title'), text: t('widgets.meal_plan.empty_line'), actionLabel: t('widgets.meal_plan.plan'), onAction: () => WIDGET_ACTIONS.planWeek(navigation), image: examples[0] }}
      locked={{ requiredPlan: 'premium', onSeePlans: seePremium, line: t('widgets.meal_plan.locked_line') }}
      onPress={open}
      holo={isLocked ? undefined : holo}
      testID="widget-meal_plan"
    >
      <View style={styles.slots}>
        {PLAN_SLOTS.map((slot) => {
          const meal = slots?.[slot] ?? null;
          const isActive = slot === active;
          const state = slotStatus(meal, slot, active);
          return (
            <View
              key={slot}
              style={[styles.slot, { borderColor: isActive ? colors.deepTurquoise : colors.cardBorder, backgroundColor: colors.card }]}
              testID={`widget-meal_plan-${slot}${isActive ? '-active' : ''}`}
              accessibilityLabel={`${t(`kcal.slot.${slot}`)}, ${t(`mealPlanV2.status.${state}`)}`}
            >
              <Text style={[styles.slotLabel, { color: isActive ? colors.deepTurquoise : colors.textTertiary }]}>{t(`kcal.slot.${slot}`).toUpperCase()}</Text>
              {meal ? (
                <TouchableOpacity onPress={() => openMeal(meal)} accessibilityRole="button" accessibilityLabel={titleOf(meal)} testID={`widget-meal_plan-${slot}-open`}>
                  <Image source={slotImage(meal)} style={[styles.slotImage, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`widget-meal_plan-${slot}-photo`} />
                  <FitText style={[styles.slotTitle, { color: colors.text }]} numberOfLines={2}>
                    {recipeTitle(titleOf(meal))}
                  </FitText>
                  {fromRecipes ? null : (
                    <Text style={[styles.slotMeta, { color: colors.textSecondary }]} testID={`widget-meal_plan-${slot}-kcal`}>
                      {kcalLabel(meal, (k) => t('widgets.meal_plan.kcal', { count: k }))}
                      {state === 'logged' ? ` · ${t('mealPlanV2.status.logged')}` : ''}
                    </Text>
                  )}
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={addForSlot ? () => addForSlot(slot) : open}
                  accessibilityRole="button"
                  accessibilityLabel={t('widgets.meal_plan.add_slot', { slot: t(`kcal.slot.${slot}`) })}
                  style={styles.add}
                  testID={`widget-meal_plan-${slot}-add`}
                >
                  <Image source={examples[PLAN_SLOTS.indexOf(slot)] ?? BASE_RECIPE_PHOTOS[slot]} style={[styles.slotImage, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`widget-meal_plan-${slot}-example`} />
                  {isLocked ? null : (
                    <View style={[styles.addBadge, { backgroundColor: colors.deepTurquoise, borderColor: colors.card }]}>
                      <Ionicons name="add" size={14} color="#FFFFFF" />
                    </View>
                  )}
                </TouchableOpacity>
              )}
              {meal && fromRecipes && (meal as PlannerMeal).entryId ? (
                <View style={styles.slotActions}>
                  <TouchableOpacity
                    onPress={() => removeMeal(slot, meal as PlannerMeal)}
                    style={[styles.slotAction, { borderColor: colors.cardBorder }]}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('widgets.meal_plan.remove')}
                    testID={`widget-meal_plan-${slot}-remove`}
                  >
                    <Ionicons name="remove" size={14} color={colors.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setReplacing({ slot, meal: meal as PlannerMeal })}
                    style={[styles.slotAction, { borderColor: colors.cardBorder }]}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('widgets.meal_plan.replace')}
                    testID={`widget-meal_plan-${slot}-replace`}
                  >
                    <Ionicons name="swap-horizontal" size={14} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })}
        <TourAnchor id="home.mealPlanSlots" />
      </View>
      {replacing && (!replacing.meal || replacing.meal.entryId) ? (
        <ReplaceMealSheet
          visible
          slot={replacing.slot}
          day={today}
          entryId={replacing.meal?.entryId}
          currentTitle={replacing.meal ? titleOf(replacing.meal) : undefined}
          onClose={() => setReplacing(null)}
        />
      ) : null}
    </WidgetFrame>
  );
};

const MealPlanWidgetLegacy: React.FC<MealPlanWidgetProps> = ({ size, locked, holo, hour }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const plan = useMealPlanStore((s) => s.currentPlan);
  const isLoading = useMealPlanStore((s) => s.isLoading);
  const examples = useExampleRecipeImages(true, 3);
  const isLocked = !!locked || !useHoloPlansDay();

  const slots = useMemo(() => todaySlots(isLocked ? undefined : plan?.meals), [isLocked, plan]);
  const active = currentSlot(hour ?? new Date().getHours());
  const seePremium = () => WIDGET_ACTIONS.seePlans(navigation, 'premium', 'meal_plan');
  const open = isLocked ? seePremium : () => WIDGET_LINKS.meal_plan(navigation);

  // No plan is not an empty card: the slots show a picture with "+" (Mariia, 8 Oct).
  let status: WidgetStatus = isLocked ? 'locked' : 'data';
  if (!isLocked && isLoading && !plan) status = 'loading';

  return (
    <WidgetFrame
      widgetKey="meal_plan"
      size={size}
      status={status}
      empty={{ title: t('widgets.meal_plan.empty_title'), text: t('widgets.meal_plan.empty_line'), actionLabel: t('widgets.meal_plan.plan'), onAction: () => WIDGET_LINKS.meal_plan(navigation), image: examples[0] }}
      locked={{ requiredPlan: 'premium', onSeePlans: seePremium, line: t('widgets.meal_plan.locked_line') }}
      onPress={open}
      holo={isLocked ? undefined : holo}
      testID="widget-meal_plan"
    >
      <View style={styles.slots}>
        {PLAN_SLOTS.map((slot) => {
          const meal = slots[slot];
          const isActive = slot === active;
          return (
            <View
              key={slot}
              style={[styles.slot, { borderColor: isActive ? colors.deepTurquoise : colors.cardBorder, backgroundColor: colors.card }]}
              testID={`widget-meal_plan-${slot}${isActive ? '-active' : ''}`}
            >
              <Text style={[styles.slotLabel, { color: isActive ? colors.deepTurquoise : colors.textTertiary }]}>{t(`kcal.slot.${slot}`).toUpperCase()}</Text>
              {meal ? (
                <>
                  <Image source={slotImage({ recipeKey: meal.recipeId ?? meal.recipeTitle })} style={[styles.slotImage, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`widget-meal_plan-${slot}-photo`} />
                  <FitText style={[styles.slotTitle, { color: colors.text }]} numberOfLines={2}>
                    {recipeTitle(meal.recipeTitle)}
                  </FitText>
                  {meal.calories > 0 ? <Text style={[styles.slotMeta, { color: colors.textSecondary }]}>{t('widgets.meal_plan.kcal', { count: Math.round(meal.calories) })}</Text> : null}
                </>
              ) : (
                <TouchableOpacity
                  onPress={open}
                  accessibilityRole="button"
                  accessibilityLabel={t('widgets.meal_plan.add_slot', { slot: t(`kcal.slot.${slot}`) })}
                  style={styles.add}
                  testID={`widget-meal_plan-${slot}-add`}
                >
                  <Image source={examples[PLAN_SLOTS.indexOf(slot)] ?? BASE_RECIPE_PHOTOS[slot]} style={[styles.slotImage, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`widget-meal_plan-${slot}-example`} />
                  {isLocked ? null : (
                    <View style={[styles.addBadge, { backgroundColor: colors.deepTurquoise, borderColor: colors.card }]}>
                      <Ionicons name="add" size={14} color="#FFFFFF" />
                    </View>
                  )}
                </TouchableOpacity>
              )}
            </View>
          );
        })}
        <TourAnchor id="home.mealPlanSlots" />
      </View>
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  slots: { flexDirection: 'row' },
  slot: { flex: 1, borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.sm, marginRight: spacing.sm, minHeight: 76 },
  slotLabel: { ...textStyles.micro, letterSpacing: 1 },
  slotImage: { width: '100%', height: 48, borderRadius: borderRadius.small, marginTop: spacing.xs },
  // 13 Oct: 14 px (between caption 13 and body 16) so the title is readable on a small card.
  slotTitle: { fontSize: 14, lineHeight: 18, fontWeight: '600', marginTop: spacing.xs },
  slotMeta: { ...textStyles.micro, marginTop: 2 },
  slotActions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  slotAction: { width: 24, height: 24, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  add: { flex: 1 },
  addBadge: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
