/**
 * Kcal day (A5, Standard+): the ring numbers for one day, the meals logged in
 * it, "Log meal", and the goal. Arrows step through the last seven days
 * (A5 discussion: Standard sees the weekly view). Deleting a meal is a journal
 * correction only: it never puts food back in the fridge.
 *
 * All numbers come from `/api/meals`; nothing is computed on the client.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { intlLocale } from '@/i18n/intlLocale';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { holoAlert } from '@/store/useHoloPromptStore';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { localDate, shiftDate } from '@/kcal/helpers';
import { useKcalStore } from '@/kcal/useKcalStore';
import { undoMealInventory } from '@/kcal/stockApi';
import type { Meal, MealDay, MealSlot } from '@/kcal/types';
import { UpdateFridgeSheet } from '@/components/food/UpdateFridgeSheet';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useKcalPlanGate } from '@/kcal/useKcalPlanGate';
import { ingredientList } from '@/utils/ingredientList';
import { KcalDayV2 } from './KcalDayV2';

const SLOT_ORDER: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const DAYS_BACK = 6;

/**
 * S16: `kcal_v2` renders the Day / Week journal; otherwise the S4 screen below, unchanged.
 * Below Standard the page is the plan page (12 Oct): see `useKcalPlanGate`.
 */
export const KcalDayScreen: React.FC = () => {
  const belowPlan = useKcalPlanGate();
  if (belowPlan) return <ScreenBackground>{null}</ScreenBackground>;
  return isFeatureEnabled('kcal_v2') ? <KcalDayV2 /> : <KcalDayV1 />;
};

const KcalDayV1: React.FC = () => {
  const { t, i18n } = useTranslation();
  // Dates in the app language, not the phone's (13 Oct).
  const locale = intlLocale(i18n?.language);
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'KcalDay'>>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();

  const today = localDate();
  const [date, setDate] = useState(route.params?.date ?? today);
  const [loading, setLoading] = useState(false);
  const day = useKcalStore((s) => (date === today ? s.today : s.days[date]) ?? null) as MealDay | null;
  const status = useKcalStore((s) => s.status);
  const goal = useKcalStore((s) => s.goal);
  const loadDay = useKcalStore((s) => s.loadDay);
  const deleteMeal = useKcalStore((s) => s.deleteMeal);
  const isPremium = useSubscriptionStore((s) => normalizePlanId(s.planId)) === 'premium';
  const [fridgeMealId, setFridgeMealId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<string | null>(null);

  useEffect(() => {
    if (!isFocused) return;
    let cancelled = false;
    setLoading(true);
    loadDay(date).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isFocused, date, loadDay]);

  const target = day?.target ?? goal?.kcal_target ?? null;
  const eaten = day?.totals.kcal ?? 0;
  const remaining = target == null ? null : Math.max(0, target - eaten);
  const isToday = date === today;
  const canGoBack = shiftDate(today, -DAYS_BACK) < date;

  const grouped = useMemo(() => {
    const bySlot = new Map<MealSlot, Meal[]>();
    for (const slot of SLOT_ORDER) bySlot.set(slot, []);
    for (const meal of day?.meals ?? []) bySlot.get(meal.slot)?.push(meal);
    return SLOT_ORDER.map((slot) => ({ slot, meals: bySlot.get(slot) ?? [] })).filter((g) => g.meals.length > 0);
  }, [day]);

  const confirmDelete = useCallback(
    (meal: Meal) => {
      holoAlert(t('kcal.delete_title'), t('kcal.delete_body'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            deleteMeal(meal.id, date).then((res) => {
              if (!res.ok) holoAlert(t('kcal.delete_failed'), res.reason === 'provider' ? t('error.provider') : undefined);
            });
          },
        },
      ]);
    },
    [date, deleteMeal, t],
  );

  // S6a: "Undo fridge update" puts the stock back once, while stock allows it.
  const confirmUndoFridge = useCallback(
    (meal: Meal) => {
      holoAlert(t('fridge.undo_title'), t('fridge.undo_body'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.undo'),
          onPress: () => {
            setUndoing(meal.id);
            undoMealInventory(meal.id)
              .then((res) => {
                if (!res.ok) {
                  holoAlert(t('fridge.undo_failed'), res.reason === 'inconsistent' ? t('fridge.undo_inconsistent') : res.reason === 'provider' ? t('error.provider') : undefined);
                }
                return loadDay(date);
              })
              .finally(() => setUndoing(null));
          },
        },
      ]);
    },
    [date, loadDay, t],
  );

  const onFridgeDone = useCallback(
    ({ applied }: { applied: boolean }) => {
      setFridgeMealId(null);
      if (applied) void loadDay(date);
    },
    [date, loadDay],
  );

  const dateLabel = isToday ? t('kcal.title') : new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{dateLabel}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('KcalGoal')} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('kcal.goal_title')} testID="kcal-goal">
            <Ionicons name="options-outline" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {status === 'locked' ? (
            <Card style={styles.card}>
              <Text style={[styles.lockedText, { color: colors.textSecondary }]}>{t('widgets.locked_body', { tier: t('widgets.tier.standard') })}</Text>
              <Button title={t('widgets.see_plans')} onPress={() => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'kcal')} style={styles.cardButton} />
            </Card>
          ) : (
            <>
              <View style={styles.dayNav}>
                <TouchableOpacity onPress={() => setDate(shiftDate(date, -1))} disabled={!canGoBack} style={[styles.navButton, !canGoBack && styles.navDisabled]} accessibilityRole="button" accessibilityLabel={t('kcal.previous_day')}>
                  <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
                <Text style={[styles.dayLabel, { color: colors.textSecondary }]}>{date}</Text>
                <TouchableOpacity onPress={() => setDate(shiftDate(date, 1))} disabled={isToday} style={[styles.navButton, isToday && styles.navDisabled]} accessibilityRole="button" accessibilityLabel={t('kcal.next_day')}>
                  <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Card style={styles.card}>
                {target == null ? (
                  <>
                    <Text style={[styles.remaining, { color: colors.text }]}>{eaten} kcal</Text>
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('kcal.no_target')}</Text>
                    <Button title={t('widgets.kcal.set_target')} onPress={() => navigation.navigate('KcalGoal')} style={styles.cardButton} />
                  </>
                ) : (
                  <>
                    <Text style={[styles.remaining, { color: colors.text }]}>{t('kcal.remaining', { count: remaining ?? 0 })}</Text>
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>
                      {eaten} / {target} kcal
                    </Text>
                    {day ? (
                      <Text style={[styles.macros, { color: colors.textTertiary }]}>
                        {t('kcal.macros', { protein: day.totals.protein_g, carbs: day.totals.carbs_g, fat: day.totals.fat_g })}
                      </Text>
                    ) : null}
                  </>
                )}
              </Card>

              <Button title={t('kcal.log')} onPress={() => navigation.navigate('LogMeal', { date })} style={styles.logButton} />

              {loading && !day ? <ActivityIndicator style={styles.spinner} color={colors.deepTurquoise} /> : null}

              {day && grouped.length === 0 ? <Text style={[styles.empty, { color: colors.textTertiary }]}>{t('kcal.no_meals')}</Text> : null}

              {grouped.map(({ slot, meals }) => (
                <View key={slot}>
                  <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t(`kcal.slot.${slot}`)}</Text>
                  <Card style={styles.listCard} padding={0}>
                    {meals.map((meal, index) => (
                      <View key={meal.id} style={[styles.row, index < meals.length - 1 && styles.rowDivider]}>
                        <View style={styles.rowText}>
                          <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                            {ingredientList(meal.items.map((i) => i.name)) || t(`kcal.source.${meal.source}`)}
                          </Text>
                          <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
                            {meal.kcal_low != null && meal.kcal_high != null ? t('kcal.range', { low: meal.kcal_low, high: meal.kcal_high }) : `${meal.kcal} kcal`}
                            {' · '}
                            {new Date(meal.eaten_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                          </Text>
                        </View>
                        {isPremium && meal.inventory_updated ? (
                          <TouchableOpacity onPress={() => confirmUndoFridge(meal)} disabled={undoing === meal.id} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t('fridge.undo')} testID={`meal-fridge-undo-${meal.id}`}>
                            {undoing === meal.id ? <ActivityIndicator size="small" color={colors.textTertiary} /> : <Ionicons name="arrow-undo-outline" size={18} color={colors.textTertiary} />}
                          </TouchableOpacity>
                        ) : isPremium && meal.items.some((i) => i.inventory_item_id) ? (
                          <TouchableOpacity onPress={() => setFridgeMealId(meal.id)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t('fridge.update_title')} testID={`meal-fridge-${meal.id}`}>
                            <Ionicons name="basket-outline" size={18} color={colors.textTertiary} />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity onPress={() => confirmDelete(meal)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t('common.delete')} testID={`meal-delete-${meal.id}`}>
                          <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </Card>
                </View>
              ))}
            </>
          )}
        </ScrollView>
        <UpdateFridgeSheet mealId={fridgeMealId} visible={fridgeMealId != null} onDone={onFridgeDone} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layoutTokens.screenPaddingLarge, paddingVertical: spacing.md },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...textStyles.h3, flex: 1, fontWeight: '600', textAlign: 'center' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing['3xl'] },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  navButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  navDisabled: { opacity: 0.3 },
  dayLabel: { ...textStyles.caption, minWidth: 96, textAlign: 'center' },
  card: { borderRadius: borderRadius.extraLarge, alignItems: 'center' },
  remaining: { ...textStyles.h1, fontWeight: '700', textAlign: 'center' },
  sub: { ...textStyles.body, marginTop: spacing.xs, textAlign: 'center' },
  macros: { ...textStyles.caption, marginTop: spacing.sm, textAlign: 'center' },
  cardButton: { marginTop: spacing.base, alignSelf: 'stretch' },
  lockedText: { ...textStyles.body, textAlign: 'center' },
  logButton: { marginTop: spacing.base },
  spinner: { marginTop: spacing.lg },
  empty: { ...textStyles.body, marginTop: spacing.xl, textAlign: 'center' },
  sectionTitle: { ...textStyles.body, fontSize: 15, fontWeight: '600', lineHeight: 20, marginBottom: spacing.sm, marginTop: spacing.base },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingVertical: spacing.md, minHeight: 56 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { ...textStyles.body, fontWeight: '600' },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
