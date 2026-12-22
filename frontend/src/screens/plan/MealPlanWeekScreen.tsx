/**
 * Meal plan week (S21, Part C8/C9; Premium): seven day columns × breakfast /
 * lunch / dinner from the v2 plan, "Plan my week" when there is none. A slot
 * opens its sheet: ingredients, the database nutrition line ("—" when the
 * server could not ground the dish), "Log meal" and "Add missing to shopping
 * list" with a preview the user confirms first. Nothing changes the fridge,
 * the shopping list or the journal without a tap.
 *
 * Since 10 Oct the week is picked from the recipe library, so every slot has
 * the recipe's photo and opens its recipe page; Holo introduces the week on
 * his disc, the same card the chats open with. The week is also written into
 * the Recipes page plan once per plan (`mirrorWeekToCookingPlan`), so Recipes
 * → Plan, the Home widget and this page show one plan; a kcal card sums the
 * database-grounded dishes per meal and per day. Every number comes from
 * `/api/meal-plans/*`; the screen only lays them out.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
// 3 Dec 2026: expo-image — disk-cached and decoded off the main thread (Android scroll).
import { Image } from 'expo-image';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { OpeningBubble } from '@/components/holo/chatV2/ScopedChatParts';
import { Button } from '@/components/ui/Button';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { useTheme } from '@/hooks/useTheme';
import { intlLocale } from '@/i18n/intlLocale';
import { localDate, newIdempotencyKey } from '@/kcal/helpers';
import { currentSlot, dayKcal, groundedCount, groupByDate, kcalLabel, missingIngredients, slotStatus, snacksOn, weekDates, weekKcalAverages, type KcalSum } from '@/plan/helpers';
import { PLAN_SLOTS, type MealSlot, type PlanIngredient, type PlanMeal } from '@/plan/types';
import { mirrorWeekToCookingPlan } from '@/plan/mirrorToCookingPlan';
import { usePlanStore } from '@/plan/usePlanStore';
import { getFullImageUrl } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { isShoppingLimitError } from '@/features/subscription/shoppingLimit';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';

const HOLO_CHEF = require('@/assets/holo/holo_chef.png');

type Selected = { meal: PlanMeal; slot: MealSlot } | null;

/** Weekday in the app language (`intlLocale`), not the phone's (13 Oct). */
function dayLabel(date: string, locale: string): { weekday: string; day: string } {
  const d = new Date(`${date}T12:00:00`);
  return {
    weekday: d.toLocaleDateString(locale, { weekday: 'short' }),
    day: String(d.getDate()),
  };
}

/** The dish's picture: the recipe's own photo, or the Holo chef picture keyed by the dish (as the widget and RecipeDetail do). */
function mealImage(meal: PlanMeal, width: number): ImageSourcePropType {
  return meal.image_url ? { uri: getFullImageUrl(meal.image_url, width) } : getHoloChefImage(meal.recipeKey);
}

/** A day's kcal line: the sum when every dish is grounded, "1250+" when only some are, "—" when none. */
export function dayKcalLabel(sum: KcalSum, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (sum.counted === 0) return '—';
  if (sum.counted < sum.total) return t('mealPlanV2.kcal_at_least', { count: sum.kcal });
  return t('widgets.meal_plan.kcal', { count: sum.kcal });
}

/** "2 pcs" for a library line that keeps the recipe's unit, otherwise the grams; empty when neither is known. */
export function amountLabel(ing: PlanIngredient): string {
  if (ing.quantity && ing.unit && ing.unit !== 'g') return `${Math.round(ing.quantity * 100) / 100} ${ing.unit}`;
  return ing.grams > 0 ? `${Math.round(ing.grams)} g` : '';
}

export const MealPlanWeekScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n?.language);
  const navigation = useNavigation<any>();
  const handleShoppingLimit = useShoppingLimitGate();
  const colors = useTheme().colors;
  const isFocused = useIsFocused();

  const week = usePlanStore((s) => s.week);
  const mirroredPlanId = usePlanStore((s) => s.mirroredPlanId);
  const markMirrored = usePlanStore((s) => s.markMirrored);
  const weekStatus = usePlanStore((s) => s.weekStatus);
  const generating = usePlanStore((s) => s.generating);
  const loadWeek = usePlanStore((s) => s.loadWeek);
  const generate = usePlanStore((s) => s.generate);
  const logSlot = usePlanStore((s) => s.logSlot);

  const [selected, setSelected] = useState<Selected>(null);
  const [preview, setPreview] = useState<{
    meal: PlanMeal;
    picked: Set<string>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!isFocused) return;
    loadWeek().catch(() => {});
  }, [isFocused, loadWeek]);

  // One plan on every page: the week goes into the Recipes page plan once per plan id.
  useEffect(() => {
    if (!isFocused || !week || generating || week.id === mirroredPlanId) return;
    // Marked first so a re-render while the library answers does not write the week twice.
    markMirrored(week.id);
    mirrorWeekToCookingPlan(week.meals, i18n.language)
      .then((r) => {
        if (r.added > 0) holoToast.info(t('mealPlanV2.toast.in_recipes'));
      })
      .catch(() => {});
  }, [isFocused, week, generating, mirroredPlanId, markMirrored, i18n.language, t]);

  const today = localDate();
  const dates = useMemo(() => (week ? weekDates(week.start_date) : weekDates(today)), [week, today]);
  const byDate = useMemo(() => groupByDate(week?.meals ?? [], dates), [week, dates]);
  const active = currentSlot(new Date().getHours());
  const grounded = useMemo(() => groundedCount(week?.meals ?? []), [week]);
  const averages = useMemo(() => weekKcalAverages(week?.meals ?? []), [week]);
  const summarySlots: readonly MealSlot[] = averages.bySlot.snack == null ? PLAN_SLOTS : [...PLAN_SLOTS, 'snack'];

  const onLocked = useCallback(
    (reason: 'locked' | 'consent') => {
      if (reason === 'consent') navigation.navigate('AIConsent');
      else WIDGET_ACTIONS.seePlans(navigation, 'premium', 'meal_plan');
    },
    [navigation],
  );

  const onGenerate = useCallback(async () => {
    const res = await generate(today, newIdempotencyKey());
    if (res.ok) {
      holoToast.success(t('mealPlanV2.toast.planned'));
      return;
    }
    if (res.reason === 'locked') return onLocked(res.message?.toLowerCase().includes('consent') ? 'consent' : 'locked');
    if (res.reason === 'unavailable') return holoToast.info(t('mealPlanV2.toast.no_inventory'));
    if (res.reason === 'rate_limited') return holoToast.info(t('mealPlanV2.toast.limit'));
    holoToast.error(t('mealPlanV2.toast.failed'));
  }, [generate, today, t, onLocked]);

  const onLog = useCallback(async () => {
    if (!selected || !week) return;
    setBusy(true);
    const res = await logSlot(week.id, selected.slot, selected.meal.date, newIdempotencyKey(), undefined, selected.meal.recipeKey);
    setBusy(false);
    if (res.ok) {
      setSelected(null);
      holoToast.success(t('mealPlanV2.toast.logged', { title: selected.meal.recipeTitle }));
      return;
    }
    if (res.reason === 'unavailable') return holoToast.info(t('mealPlanV2.toast.ungrounded'));
    holoToast.error(t('mealPlanV2.toast.failed'));
  }, [selected, week, logSlot, t]);

  const openRecipe = useCallback(
    (meal: PlanMeal) => {
      if (!meal.recipe_id) return;
      setSelected(null);
      navigation.navigate('RecipeDetail', { recipeId: meal.recipe_id, source: 'meal_plan' });
    },
    [navigation],
  );

  const openPreview = useCallback((meal: PlanMeal) => {
    const missing = missingIngredients(meal);
    setPreview({ meal, picked: new Set(missing.map((i) => i.name)) });
  }, []);

  const togglePicked = useCallback((name: string) => {
    setPreview((p) => {
      if (!p) return p;
      const picked = new Set(p.picked);
      if (picked.has(name)) picked.delete(name);
      else picked.add(name);
      return { ...p, picked };
    });
  }, []);

  const onAddToShopping = useCallback(async () => {
    if (!preview) return;
    const toAdd = missingIngredients(preview.meal).filter((i) => preview.picked.has(i.name));
    if (!toAdd.length) return setPreview(null);
    setBusy(true);
    const toastId = holoToast.loading(t('holoToast.shopping.adding'));
    try {
      const shop = useShoppingListStore.getState();
      let listId = shop.currentListId;
      if (!listId) {
        const auth = useAuthStore.getState();
        listId = await shop.createList('Shopping List', auth.user?.id);
      }
      const title = preview.meal.recipeTitle.length > 22 ? preview.meal.recipeTitle.slice(0, 20).trimEnd() + '…' : preview.meal.recipeTitle;
      for (const ing of toAdd) {
        const name = cleanIngredientName(ing.name);
        const aisle = getShoppingCategoryFromIngredient(name);
        const amount = toShoppingQuantity(name, ing.grams, 'g', aisle);
        await shop.addItem(listId, {
          name,
          quantity: amount.quantity,
          unit: amount.unit,
          aisle_category: aisle,
          is_checked: false,
          source: 'recipe',
          recipe_id: null,
          recipe_name: title || null,
        });
      }
      holoToast.success(t('holoToast.shopping.added', { count: toAdd.length }), { id: toastId });
      setPreview(null);
      setSelected(null);
    } catch (error) {
      if (isShoppingLimitError(error)) {
        setPreview(null);
        handleShoppingLimit(error, { toastId });
        return;
      }
      holoToast.error(t('holoToast.shopping.failed'), { id: toastId });
    } finally {
      setBusy(false);
    }
  }, [preview, t, handleShoppingLimit]);

  const eyebrow = week
    ? t('mealPlanV2.week_of', {
        date: new Date(`${week.start_date}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
      })
    : t('mealPlanV2.eyebrow');

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.headerButton}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            testID="plan-back"
          >
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {eyebrow.toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors.text }]}>{t('mealPlanV2.title')}</Text>
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <TourScrollHost pageId="mealPlanWeek" scrollRef={scrollRef} />
          {weekStatus === 'locked' ? (
            <>
              <OpeningBubble title={t('mealPlanV2.empty_title')} subtitle={t('widgets.locked_body', { tier: t('widgets.tier.premium') })} holoImage={HOLO_CHEF} testID="plan-holo" />
              <Button title={t('widgets.see_plans')} onPress={() => onLocked('locked')} />
            </>
          ) : weekStatus === 'loading' && !week ? (
            <ActivityIndicator color={colors.deepTurquoise} style={styles.spinner} testID="plan-loading" />
          ) : !week ? (
            <View testID="plan-empty">
              <OpeningBubble
                title={generating ? t('mealPlanV2.planning') : t('mealPlanV2.empty_title')}
                subtitle={generating ? t('mealPlanV2.planning_body') : t('mealPlanV2.empty_body')}
                holoImage={HOLO_CHEF}
                thinking={generating}
                testID="plan-holo"
              />
              <View testID="plan-generate">
                <Button title={generating ? t('mealPlanV2.planning') : t('widgets.meal_plan.plan')} onPress={() => void onGenerate()} disabled={generating} loading={generating} />
                <TourAnchor id="mealPlanWeek.generate" />
              </View>
            </View>
          ) : (
            <>
              <OpeningBubble
                title={generating ? t('mealPlanV2.planning') : t('mealPlanV2.week_title')}
                subtitle={generating ? t('mealPlanV2.planning_body') : t('mealPlanV2.grounded', { grounded: grounded.grounded, total: grounded.total })}
                holoImage={HOLO_CHEF}
                thinking={generating}
                testID="plan-holo"
              />
              <View style={[styles.summary, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="plan-kcal-summary">
                <Text style={[styles.summaryKicker, { color: colors.textTertiary }]}>{t('mealPlanV2.summary.kicker').toUpperCase()}</Text>
                <View style={styles.summaryRow}>
                  {summarySlots.map((slot) => (
                    <View key={slot} style={styles.summaryCell} testID={`plan-kcal-${slot}`}>
                      <Text style={[styles.summaryValue, { color: colors.text }]}>{averages.bySlot[slot] == null ? '—' : String(averages.bySlot[slot])}</Text>
                      <FitText style={[styles.summaryLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                        {t(`kcal.slot.${slot}`)}
                      </FitText>
                    </View>
                  ))}
                  <View style={[styles.summaryCell, styles.summaryDay, { borderLeftColor: colors.divider }]} testID="plan-kcal-day">
                    <Text style={[styles.summaryValue, { color: colors.deepTurquoise }]}>{averages.day == null ? '—' : String(averages.day)}</Text>
                    <FitText style={[styles.summaryLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                      {t('mealPlanV2.summary.day')}
                    </FitText>
                  </View>
                </View>
                <Text style={[styles.summaryNote, { color: colors.textTertiary }]}>{t('mealPlanV2.summary.note')}</Text>
                <TourAnchor id="mealPlanWeek.kcal" />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.columns} testID="plan-columns">
                {dates.map((date, dateIndex) => {
                  const label = dayLabel(date, locale);
                  const isToday = date === today;
                  const tiles: { slot: MealSlot; meal: PlanMeal | null; key: string }[] = [
                    ...PLAN_SLOTS.map((slot) => ({ slot, meal: byDate[date]?.[slot] ?? null, key: slot })),
                    ...snacksOn(week.meals, date).map((meal, i) => ({ slot: 'snack' as const, meal, key: i === 0 ? 'snack' : `snack-${i}` })),
                  ];
                  const dayTotal = dayKcal(tiles.map((tile) => tile.meal));
                  return (
                    <View key={date} style={styles.column} testID={`plan-day-${date}`}>
                      <Text
                        style={[
                          styles.colWeekday,
                          {
                            color: isToday ? colors.deepTurquoise : colors.textTertiary,
                          },
                        ]}
                      >
                        {label.weekday.toUpperCase()}
                      </Text>
                      <Text style={[styles.colDay, { color: colors.text }]}>{label.day}</Text>
                      <Text style={[styles.colKcal, { color: dayTotal.counted ? colors.textSecondary : colors.textTertiary }]} numberOfLines={1} testID={`plan-day-${date}-kcal`}>
                        {dayKcalLabel(dayTotal, t)}
                      </Text>
                      {tiles.map(({ slot, meal, key }, tileIndex) => {
                        const state = isToday ? slotStatus(meal, slot, active) : meal ? (meal.logged_meal_id ? 'logged' : 'planned') : 'empty';
                        const highlight = isToday && slot === active;
                        return (
                          <TouchableOpacity
                            key={key}
                            onPress={() => meal && setSelected({ meal, slot })}
                            disabled={!meal}
                            style={[
                              styles.slot,
                              {
                                borderColor: highlight ? colors.deepTurquoise : colors.cardBorder,
                                backgroundColor: colors.card,
                              },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={`${label.weekday} ${t(`kcal.slot.${slot}`)}, ${meal ? meal.recipeTitle : t('mealPlanV2.status.empty')}`}
                            testID={`plan-slot-${date}-${key}`}
                          >
                            <Text
                              style={[
                                styles.slotLabel,
                                {
                                  color: highlight ? colors.deepTurquoise : colors.textTertiary,
                                },
                              ]}
                            >
                              {t(`kcal.slot.${slot}`).toUpperCase()}
                            </Text>
                            {meal ? (
                              <>
                                <Image source={mealImage(meal, 240)} style={[styles.slotImage, { backgroundColor: colors.surface }]} contentFit="cover" cachePolicy="memory-disk" transition={150} accessibilityIgnoresInvertColors testID={`plan-slot-${date}-${key}-photo`} />
                                <FitText style={[styles.slotTitle, { color: colors.text }]} numberOfLines={2}>
                                  {meal.recipeTitle}
                                </FitText>
                                <FitText
                                  style={[
                                    styles.slotMeta,
                                    {
                                      color: state === 'logged' ? colors.deepTurquoise : colors.textSecondary,
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {state === 'logged'
                                    ? t('mealPlanV2.status.logged')
                                    : kcalLabel(meal, (k) =>
                                        t('widgets.meal_plan.kcal', {
                                          count: k,
                                        }),
                                      )}
                                </FitText>
                              </>
                            ) : (
                              <Text style={[styles.slotMeta, { color: colors.textTertiary }]}>—</Text>
                            )}
                            {dateIndex === 0 && tileIndex === 0 ? <TourAnchor id="mealPlanWeek.firstSlot" /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}
              </ScrollView>
              <View testID="plan-regenerate">
                <Button title={generating ? t('mealPlanV2.planning') : t('mealPlanV2.new_week')} variant="secondary" onPress={() => void onGenerate()} disabled={generating} loading={generating} style={styles.newWeek} />
              </View>
            </>
          )}
        </ScrollView>

        {selected ? (
          <Modal visible transparent animationType="slide" onRequestClose={() => setSelected(null)}>
            <View style={styles.backdrop}>
              <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setSelected(null)} accessibilityLabel={t('common.close')} />
              <View
                style={[
                  styles.sheet,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.cardBorder,
                  },
                ]}
                testID="plan-slot-sheet"
              >
                <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
                <Image source={mealImage(selected.meal, 800)} style={[styles.sheetImage, { backgroundColor: colors.card }]} contentFit="cover" cachePolicy="memory-disk" transition={150} accessibilityIgnoresInvertColors testID="plan-sheet-photo" />
                <Text style={[styles.sheetEyebrow, { color: colors.deepTurquoise }]}>{`${dayLabel(selected.meal.date, locale).weekday} · ${t(`kcal.slot.${selected.slot}`)}`.toUpperCase()}</Text>
                <Text style={[styles.sheetTitle, { color: colors.text }]}>{selected.meal.recipeTitle}</Text>
                <Text style={[styles.sheetMeta, { color: colors.textSecondary }]} testID="plan-sheet-nutrition">
                  {selected.meal.nutrition && selected.meal.nutrition_source === 'db'
                    ? `${t('widgets.meal_plan.kcal', { count: Math.round(selected.meal.nutrition.kcal) })} · P ${Math.round(selected.meal.nutrition.protein_g)} · C ${Math.round(selected.meal.nutrition.carbs_g)} · F ${Math.round(selected.meal.nutrition.fat_g)} · ${t('mealPlanV2.minutes', { count: selected.meal.prepTime })}`
                    : `— · ${t('mealPlanV2.minutes', { count: selected.meal.prepTime })}`}
                </Text>
                {selected.meal.nutrition_source !== 'db' ? <Text style={[styles.sheetNote, { color: colors.textTertiary }]}>{t('mealPlanV2.ungrounded_note')}</Text> : null}
                <ScrollView style={styles.ingredients} contentContainerStyle={styles.ingredientsContent}>
                  {selected.meal.ingredients.map((ing: PlanIngredient, i: number) => (
                    <View key={`${ing.name}-${i}`} style={[styles.ingRow, { borderBottomColor: colors.divider }]}>
                      <Text style={[styles.ingName, { color: colors.text }]} numberOfLines={1}>
                        {ing.name}
                      </Text>
                      <Text
                        style={[
                          styles.ingMeta,
                          {
                            color: ing.inventory_item_id ? colors.textTertiary : colors.textSecondary,
                          },
                        ]}
                      >
                        {[amountLabel(ing), ing.inventory_item_id ? '' : t('mealPlanV2.to_buy')].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
                {selected.meal.logged_meal_id ? (
                  <Text style={[styles.sheetMeta, { color: colors.deepTurquoise }]}>{t('mealPlanV2.status.logged')}</Text>
                ) : (
                  <View testID="plan-log">
                    <Button title={t('mealPlanV2.log_meal')} onPress={() => void onLog()} disabled={busy || selected.meal.nutrition_source !== 'db'} loading={busy} style={styles.sheetButton} />
                  </View>
                )}
                {selected.meal.recipe_id ? (
                  <View testID="plan-open-recipe">
                    <Button title={t('mealPlanV2.open_recipe')} variant="secondary" onPress={() => openRecipe(selected.meal)} disabled={busy} style={styles.sheetButton} />
                  </View>
                ) : null}
                {missingIngredients(selected.meal).length ? (
                  <View testID="plan-add-missing">
                    <Button
                      title={t('mealPlanV2.add_missing', {
                        count: missingIngredients(selected.meal).length,
                      })}
                      variant="secondary"
                      onPress={() => openPreview(selected.meal)}
                      disabled={busy}
                      style={styles.sheetButton}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </Modal>
        ) : null}

        {preview ? (
          <Modal visible transparent animationType="slide" onRequestClose={() => setPreview(null)}>
            <View style={styles.backdrop}>
              <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setPreview(null)} accessibilityLabel={t('common.close')} />
              <View
                style={[
                  styles.sheet,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.cardBorder,
                  },
                ]}
                testID="plan-preview-sheet"
              >
                <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
                <Text style={[styles.sheetTitle, { color: colors.text }]}>{t('mealPlanV2.preview_title')}</Text>
                <Text style={[styles.sheetMeta, { color: colors.textSecondary }]}>{t('mealPlanV2.preview_body')}</Text>
                <ScrollView style={styles.ingredients} contentContainerStyle={styles.ingredientsContent}>
                  {missingIngredients(preview.meal).map((ing) => {
                    const on = preview.picked.has(ing.name);
                    return (
                      <TouchableOpacity
                        key={ing.name}
                        onPress={() => togglePicked(ing.name)}
                        style={[styles.ingRow, { borderBottomColor: colors.divider }]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        testID={`plan-preview-${ing.name}`}
                      >
                        <Text style={[styles.ingName, { color: on ? colors.text : colors.textTertiary }]} numberOfLines={1}>
                          {ing.name}
                        </Text>
                        <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.deepTurquoise : colors.textTertiary} />
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <View testID="plan-preview-confirm">
                  <Button
                    title={t('mealPlanV2.preview_confirm', {
                      count: preview.picked.size,
                    })}
                    onPress={() => void onAddToShopping()}
                    disabled={busy || preview.picked.size === 0}
                    loading={busy}
                    style={styles.sheetButton}
                  />
                </View>
              </View>
            </View>
          </Modal>
        ) : null}
      </SafeAreaView>
      <TrainerBubbleHost page={{ place: 'mealPlan' }} />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layoutTokens.screenPaddingLarge,
    paddingVertical: spacing.md,
  },
  headerButton: {
    minWidth: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, marginLeft: spacing.xs },
  eyebrow: { ...textStyles.micro, letterSpacing: 2 },
  title: { ...textStyles.h2, fontWeight: '700' },
  content: {
    paddingHorizontal: layoutTokens.screenPaddingLarge,
    paddingBottom: spacing['3xl'],
  },
  spinner: { marginVertical: spacing.xl },
  columns: { paddingRight: layoutTokens.screenPaddingLarge },
  column: { width: 148, marginRight: spacing.sm },
  colWeekday: { ...textStyles.micro, letterSpacing: 1 },
  colDay: { ...textStyles.h3, fontWeight: '700' },
  // The day's kcal sits under the date in the space the date used to leave below itself.
  colKcal: { ...textStyles.micro, marginBottom: spacing.sm },
  summary: {
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: spacing.md,
    marginBottom: spacing.base,
  },
  summaryKicker: { ...textStyles.micro, letterSpacing: 2 },
  summaryRow: { flexDirection: 'row', marginTop: spacing.sm },
  summaryCell: { flex: 1 },
  summaryDay: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: spacing.sm },
  summaryValue: { ...textStyles.h3, fontWeight: '700' },
  summaryLabel: { ...textStyles.micro, marginTop: 2 },
  summaryNote: { ...textStyles.micro, marginTop: spacing.sm },
  slot: {
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    minHeight: 96,
  },
  slotLabel: { ...textStyles.micro, letterSpacing: 1 },
  // Same picture block as the Home Meal plan widget's slot, a little taller for the wider column.
  slotImage: { width: '100%', height: 84, borderRadius: borderRadius.small, marginTop: spacing.xs },
  slotTitle: {
    ...textStyles.caption,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  slotMeta: { ...textStyles.micro, marginTop: 2 },
  newWeek: { marginTop: spacing.base },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    maxHeight: '85%',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: borderRadius.round,
    opacity: 0.4,
    marginBottom: spacing.md,
  },
  sheetImage: { width: '100%', height: 160, borderRadius: borderRadius.medium, marginBottom: spacing.md },
  sheetEyebrow: { ...textStyles.micro, letterSpacing: 2 },
  sheetTitle: { ...textStyles.h3, fontWeight: '600' },
  sheetMeta: { ...textStyles.body, marginTop: spacing.xs },
  sheetNote: { ...textStyles.caption, marginTop: spacing.xs },
  ingredients: { marginTop: spacing.md, maxHeight: 240 },
  ingredientsContent: { paddingBottom: spacing.xs },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ingName: { ...textStyles.body, flex: 1, marginRight: spacing.sm },
  ingMeta: { ...textStyles.caption },
  sheetButton: { marginTop: spacing.md },
});
