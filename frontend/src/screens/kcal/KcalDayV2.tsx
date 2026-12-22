/**
 * Kcal journal v2 (S16, Part C4 — reference `kcal-day.jpg`): eyebrow date +
 * "Kcal" title with the page Holo, a Day / Week control, the ring card
 * (eaten / target, "N kcal left", protein · carbs · fat bars), three entry
 * chips (Photo meal — Premium, Product, Recipe), one card per meal slot with
 * its subtotal and "+ Add". Week is
 * `KcalWeek`; Standard sees it (A5).
 *
 * All numbers come from `/api/meals` and `/api/meals/week`; the screen only
 * sums per-meal kcal into slot subtotals. Tap a meal row to edit it (slot,
 * grams or portion, remove — `EditMealScreen`); long-press for the actions
 * sheet (edit, remove; fridge update / undo for Premium). Removing a meal is a
 * journal correction and never puts food back in the fridge.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { EmojiCollage, Fab, LuxCard, LuxSheet, Pill, RoundButton, SheetOption, useLux } from '@/components/lux/kit';
import { LineIcon } from '@/components/lux/LineIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { SuggestionBubbles, type HoloBubbleItem } from '@/components/holo/SuggestionBubbles';
import { topicHoloImage } from '@/holo/topics';

/** The Kcal page's Holo (12 Oct): the Dieting one, as on its topic chat and Home widget. */
const HOLO_DIETING = topicHoloImage('dieting');
import { UpdateFridgeSheet } from '@/components/food/UpdateFridgeSheet';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { isFeatureEnabled } from '@/services/featureFlags';
import { hasUnseen, useGuideStore } from '@/guide/store';
import type { RootStackParamList } from '@/navigation/types';
import { localDate, shiftDate } from '@/kcal/helpers';
import { groupBySlot, macroShare, mealLabel, mealQuantity, weekStart } from '@/kcal/journal';
import { useKcalPrefs } from '@/kcal/useKcalPrefs';
import { holoMealGrade } from '@/kcal/holoGrade';
import { useKcalStore } from '@/kcal/useKcalStore';
import { HoloGradeLetter, HoloGradeToggle } from './MealNutrition';
import { useBurntOn } from '@/health/useLoggedWorkouts';
import { undoMealInventory } from '@/kcal/stockApi';
import type { Meal, MealDay, MealSlot } from '@/kcal/types';
import { KcalRing } from '@/widgets/KcalRing';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { KcalWeek } from './KcalWeek';
import { TrainerChallengeStrip } from '@/components/trainer/challenge/TrainerChallengeStrip';
import { CoachTodayStrip } from '@/components/coach/CoachTodayStrip';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';
import { useTourRecheck } from '@/features/tour/useTourRecheck';

type Mode = 'day' | 'week';
const DAYS_BACK = 6;

export const KcalDayV2: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'KcalDay'>>();
  const lux = useLux();
  const isFocused = useSafeIsFocused();

  const today = localDate();
  const [date, setDate] = useState(route.params?.date ?? today);
  // S21: the Analytics widget opens the week view directly.
  const [mode, setMode] = useState<Mode>(route.params?.week ? 'week' : 'day');
  const [weekOf, setWeekOf] = useState(weekStart(route.params?.date ?? today));
  const [loading, setLoading] = useState(false);
  const day = useKcalStore((s) => (date === today ? s.today : s.days[date]) ?? null) as MealDay | null;
  const status = useKcalStore((s) => s.status);
  const goal = useKcalStore((s) => s.goal);
  const loadDay = useKcalStore((s) => s.loadDay);
  const deleteMeal = useKcalStore((s) => s.deleteMeal);
  const isPremium = useSubscriptionStore((s) => normalizePlanId(s.planId)) === 'premium';
  const [fridgeMealId, setFridgeMealId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  useTourRecheck('kcalDay', mode);

  const guideOn = isFeatureEnabled('holo_guide') && isFeatureEnabled('holo_guide_v2');
  const loadGuide = useGuideStore((s) => s.load);
  const kcalCards = useGuideStore((s) => s.cards.kcal);
  const unseen = useGuideStore((s) => hasUnseen(s, 'kcal'));
  const [bubbles, setBubbles] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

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

  useEffect(() => {
    if (isFocused && guideOn) void loadGuide('kcal');
  }, [isFocused, guideOn, loadGuide]);

  const target = day?.target ?? goal?.kcal_target ?? null;
  const eaten = day?.totals.kcal ?? 0;
  // Workouts logged on the Activity page widen the day's budget; the stored
  // target does not change and the number never leaves the phone.
  const burnt = useBurntOn(date);
  const budget = target == null ? null : target + burnt;
  const remaining = budget == null ? null : Math.max(0, budget - eaten);
  const isToday = date === today;
  // The workouts' kcal is told by Holo in its bubbles, not on the card (Mariia, 13 Oct); the copy says "today".
  const holoItems = useMemo<HoloBubbleItem[]>(
    () =>
      isToday && burnt > 0
        ? [{ key: 'burnt', icon: 'flame-outline', eyebrow: t('activity.title'), text: t('kcal.burnt_added', { count: burnt }), onPress: () => navigation.navigate('Activity') }]
        : [],
    [isToday, burnt, t, navigation],
  );
  const canGoBack = shiftDate(today, -DAYS_BACK) < date;
  const groups = useMemo(() => groupBySlot(day?.meals ?? []), [day]);
  const dayGoal = day?.goal ?? goal;
  const showGrade = useKcalPrefs((s) => s.showGrade);

  const openSlot = useCallback((slot: MealSlot) => navigation.navigate('LogMeal', { date, slot }), [navigation, date]);
  const openPhoto = useCallback(() => {
    if (isPremium) navigation.navigate('PhotoMeal', { date });
    else WIDGET_ACTIONS.seePlans(navigation, 'premium', 'kcal');
  }, [isPremium, navigation, date]);

  const openEdit = useCallback((meal: Meal) => navigation.navigate('EditMeal', { mealId: meal.id, date }), [navigation, date]);

  const mealActions = useCallback(
    (meal: Meal) => {
      const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [{ text: t('common.edit'), onPress: () => openEdit(meal) }];
      if (isPremium && meal.inventory_updated) {
        buttons.push({
          text: t('fridge.undo'),
          onPress: () => {
            setUndoing(meal.id);
            undoMealInventory(meal.id)
              .then((res) => {
                if (!res.ok) holoAlert(t('fridge.undo_failed'), res.reason === 'inconsistent' ? t('fridge.undo_inconsistent') : res.reason === 'provider' ? t('error.provider') : undefined);
                return loadDay(date);
              })
              .finally(() => setUndoing(null));
          },
        });
      } else if (isPremium && meal.items.some((i) => i.inventory_item_id)) {
        buttons.push({ text: t('fridge.update_title'), onPress: () => setFridgeMealId(meal.id) });
      }
      buttons.push({
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleteMeal(meal.id, date).then((res) => {
            if (!res.ok) holoAlert(t('kcal.delete_failed'), res.reason === 'provider' ? t('error.provider') : undefined);
          });
        },
      });
      buttons.push({ text: t('common.cancel'), style: 'cancel' });
      holoAlert(mealLabel(meal, t(`kcal.source.${meal.source}`)), t('kcal.delete_body'), buttons);
    },
    [isPremium, t, loadDay, date, deleteMeal, openEdit],
  );

  const onFridgeDone = useCallback(
    ({ applied }: { applied: boolean }) => {
      setFridgeMealId(null);
      if (applied) void loadDay(date);
    },
    [date, loadDay],
  );

  // Date in the app language (ua → uk for Intl), not the device locale (8 Oct).
  const dateLocale = (i18n?.language ?? 'en') === 'ua' ? 'uk' : i18n?.language ?? 'en';
  const dayText = new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' });
  const gram = t('inventory.units.g');
  const kcalWord = t('recipeDetailScreen.units.kcal').toLowerCase();
  const eyebrow = `${isToday ? t('kcal.title') : t('kcal.day')} · ${dayText}`.toUpperCase();

  // E1 (17 Nov): logged meals as one list, then "Add <next meal>"; other
  // days offer every empty meal. The "+" opens photo / product / recipe.
  const hourSlot: MealSlot = (() => {
    const h = new Date().getHours();
    return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 18 ? 'snack' : 'dinner';
  })();
  const emptySlots = groups.filter((g) => g.meals.length === 0).map((g) => g.slot);
  const order = groups.map((g) => g.slot);
  const addSlots: MealSlot[] = isToday ? emptySlots.filter((sl) => order.indexOf(sl) >= order.indexOf(hourSlot)).slice(0, 1) : emptySlots;
  const nextAdd: MealSlot[] = addSlots.length ? addSlots : isToday && emptySlots.length ? [emptySlots[emptySlots.length - 1]] : [];
  const allMeals = groups.flatMap((g) => g.meals);
  const timeOf = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
  };
  const [entryOpen, setEntryOpen] = useState(false);
  const enter = (fn: () => void) => {
    setEntryOpen(false);
    fn();
  };
  const headerTitle = isToday ? t('kcalV2.today') : new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long' });
  const longDate = new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'long' }).toUpperCase(); // fits beside the header buttons

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: lux.muted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {mode === 'week' ? t('kcalV2.week').toUpperCase() : longDate}
            </Text>
            <Text style={[styles.title, { color: lux.ink }]}>{mode === 'week' ? t('kcal.journal') : headerTitle}</Text>
          </View>
          {guideOn ? <HoloTrigger size={44} hasNew={unseen} onPress={setBubbles} accessibilityLabel={t('guide.trigger_a11y')} imageSource={HOLO_DIETING} testID="kcal-holo" /> : null}
          <RoundButton icon="sliders" label={t('kcal.goal_title')} onPress={() => navigation.navigate('KcalGoal')} testID="kcal-goal" />
          {status !== 'locked' ? (
            <View accessibilityRole="tablist" testID="kcal-mode">
              <RoundButton
                icon={mode === 'week' ? 'close' : 'cal'}
                label={t(`kcal.mode.${mode === 'week' ? 'day' : 'week'}`)}
                onPress={() => setMode(mode === 'week' ? 'day' : 'week')}
                active={mode === 'week'}
                testID={mode === 'week' ? 'kcal-mode-day' : 'kcal-mode-week'}
              />
              <TourAnchor id="kcal.segment" />
            </View>
          ) : null}
        </View>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <TourScrollHost pageId="kcalDay" scrollRef={scrollRef} />
          {status === 'locked' ? (
            <LuxCard style={styles.lockedCard}>
              <Text style={[styles.lockedText, { color: lux.soft }]}>{t('widgets.locked_body', { tier: t('widgets.tier.standard') })}</Text>
              <Pill label={t('widgets.see_plans')} onPress={() => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'kcal')} style={styles.cardButton} />
            </LuxCard>
          ) : mode === 'week' ? (
            <KcalWeek
              start={weekOf}
              onChangeStart={setWeekOf}
              selectedDate={date}
              onSelectDay={(d) => {
                setDate(d);
                setMode('day');
              }}
            />
          ) : (
            <>
              <View style={styles.dayNav}>
                <TouchableOpacity onPress={() => setDate(shiftDate(date, -1))} disabled={!canGoBack} style={[styles.navButton, !canGoBack && styles.navDisabled]} accessibilityRole="button" accessibilityLabel={t('kcal.previous_day')}>
                  <LineIcon name="back" size={16} color={lux.muted} />
                </TouchableOpacity>
                <Text style={[styles.dayLabel, { color: lux.muted }]}>{isToday ? t('kcal.title') : dayText}</Text>
                <TouchableOpacity onPress={() => setDate(shiftDate(date, 1))} disabled={isToday} style={[styles.navButton, isToday && styles.navDisabled]} accessibilityRole="button" accessibilityLabel={t('kcal.next_day')}>
                  <LineIcon name="chev" size={16} color={lux.muted} />
                </TouchableOpacity>
              </View>

              <LuxCard style={styles.ringCard}>
                {target == null ? (
                  <View style={styles.ringEmpty}>
                    <Text style={[styles.remaining, { color: lux.ink }]}>{eaten}</Text>
                    <Text style={[styles.sub, { color: lux.muted }]}>{t('kcal.no_target')}</Text>
                    <Pill label={t('widgets.kcal.set_target')} onPress={() => navigation.navigate('KcalGoal')} style={styles.cardButton} />
                  </View>
                ) : (
                  <>
                    <View style={styles.ringRow}>
                      <TouchableOpacity onPress={() => navigation.navigate('KcalGoal')} accessibilityRole="button" accessibilityLabel={t('kcal.goal_title')} testID="kcal-ring-goal">
                        <KcalRing eaten={eaten} target={budget ?? target} size={120} strokeWidth={10} testID="kcal-ring" />
                      </TouchableOpacity>
                      <View style={styles.ringText}>
                        <FitText style={[styles.remaining, { color: lux.ink }]} numberOfLines={1}>
                          {String(remaining ?? 0)}
                        </FitText>
                        <Text style={[styles.sub, { color: lux.muted }]}>{t('kcalV2.left_of', { target: budget ?? target })}</Text>
                        {isToday && burnt > 0 ? <Text style={[styles.burnt, { color: lux.tealSoft }]}>{t('kcalV2.burnt', { count: burnt })}</Text> : null}
                      </View>
                    </View>
                    <View style={styles.macros}>
                      <MacroBar label={t('kcal.macro.protein')} eaten={day?.totals.protein_g ?? 0} target={dayGoal?.protein_g} color={lux.teal} gram={gram} lux={lux} />
                      <MacroBar label={t('kcal.macro.carbs')} eaten={day?.totals.carbs_g ?? 0} target={dayGoal?.carbs_g} color={lux.tealSoft} gram={gram} lux={lux} />
                      <MacroBar label={t('kcal.macro.fat')} eaten={day?.totals.fat_g ?? 0} target={dayGoal?.fat_g} color={lux.gold} gram={gram} lux={lux} />
                    </View>
                  </>
                )}
                <TourAnchor id="kcal.ring" />
              </LuxCard>
              {isToday ? <CoachTodayStrip today={date} /> : null}
              {isToday ? <TrainerChallengeStrip today={date} refreshKey={day?.totals.kcal} /> : null}

              <Text style={[styles.mealsEyebrow, { color: lux.muted }]}>{t('kcalV2.meals').toUpperCase()}</Text>
              {loading && !day ? <ActivityIndicator style={styles.spinner} color={lux.teal} /> : null}

              {groups.map(({ slot, meals }) => (
                <View key={slot} testID={`kcal-slot-${slot}`}>
                  {meals.map((meal) => {
                    const qty = mealQuantity(meal, t('kcal.portion'), gram);
                    const thumb = meal.recipe ? (meal.recipe.image_url ? { uri: getFullImageUrl(meal.recipe.image_url, 200) } : getHoloChefImage(meal.recipe.id)) : null;
                    const grams = meal.source === 'recipe' ? 0 : meal.items.reduce((sum, it) => sum + it.grams, 0);
                    const grade = showGrade ? holoMealGrade({ kcal: meal.kcal, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fat_g: meal.fat_g, grams }) : null;
                    const when = [t(`kcal.slot.${slot}`), timeOf(meal.eaten_at), qty].filter(Boolean).join(' · ');
                    return (
                      <TouchableOpacity key={meal.id} onPress={() => openEdit(meal)} onLongPress={() => mealActions(meal)} delayLongPress={350} style={[styles.mealRow, { borderBottomColor: lux.line }]} accessibilityRole="button" accessibilityHint={t('kcal.row_hint_edit')} testID={`meal-row-${meal.id}`}>
                        {thumb ? (
                          <Image source={thumb} style={styles.mealThumb} resizeMode="cover" accessibilityIgnoresInvertColors testID={`meal-row-${meal.id}-photo`} />
                        ) : (
                          <EmojiCollage names={(meal.items ?? []).map((it) => it.name)} size={52} testID={`meal-row-${meal.id}-plate`} />
                        )}
                        <View style={styles.mealBody}>
                          <FitText style={[styles.mealName, { color: lux.ink }]} numberOfLines={2}>
                            {mealLabel(meal, t(`kcal.source.${meal.source}`))}
                          </FitText>
                          <Text style={[styles.mealMeta, { color: lux.muted }]} numberOfLines={1} testID={`meal-macros-${meal.id}`}>
                            {when}
                          </Text>
                        </View>
                        {undoing === meal.id ? <ActivityIndicator size="small" color={lux.faint} /> : null}
                        {grade ? <HoloGradeLetter grade={grade} /> : null}
                        <Text style={[styles.mealKcal, { color: lux.ink }]}>{meal.kcal_low != null && meal.kcal_high != null ? `~${meal.kcal}` : `${meal.kcal}`}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  {nextAdd.includes(slot) ? (
                    <TouchableOpacity onPress={() => openSlot(slot)} style={styles.addRow} accessibilityRole="button" accessibilityLabel={t('widgets.meal_plan.add_slot', { slot: t(`kcal.slot.${slot}`) })} testID={`kcal-slot-${slot}-add`}>
                      <View style={[styles.addTile, { backgroundColor: lux.dark ? '#16302D' : '#E3F2EF' }]}>
                        <LineIcon name="plus" size={18} color={lux.tealSoft} />
                      </View>
                      <View style={styles.mealBody}>
                        <Text style={[styles.mealName, { color: lux.ink }]}>{t('kcalV2.add_slot', { slot: t(`kcal.slot.${slot}`).toLocaleLowerCase() })}</Text>
                        <Text style={[styles.mealMeta, { color: lux.muted }]}>{t('kcalV2.add_hint')}</Text>
                      </View>
                      <LineIcon name="chev" size={16} color={lux.faint} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
              {allMeals.length === 0 && nextAdd.length === 0 ? <Text style={[styles.sub, { color: lux.muted, textAlign: 'left' }]}>{t('kcalV2.none')}</Text> : null}
              <TourAnchor id="kcal.slots" />
              <HoloGradeToggle />
            </>
          )}
        </ScrollView>
        {status !== 'locked' && mode === 'day' ? <Fab onPress={() => setEntryOpen(true)} label={t('kcalV2.log')} testID="kcal-fab" /> : null}
        <LuxSheet visible={entryOpen} onClose={() => setEntryOpen(false)} title={t('kcalV2.log')} subtitle={t('kcalV2.log_sub')} testID="kcal-entry">
          <SheetOption icon={isPremium ? 'camera' : 'lock'} title={t('kcal.entry.photo')} detail={t('kcalV2.photo_d')} onPress={() => enter(openPhoto)} testID="kcal-entry-photo" />
          <SheetOption icon="search" title={t('kcal.entry.product')} detail={t('kcalV2.product_d')} onPress={() => enter(() => navigation.navigate('LogMeal', { date, step: 'product' }))} testID="kcal-entry-product" />
          <SheetOption icon="recipes" title={t('kcal.entry.recipe')} detail={t('kcalV2.recipe_d')} onPress={() => enter(() => navigation.navigate('LogMeal', { date, step: 'recipe' }))} divider={false} testID="kcal-entry-recipe" />
          <TourAnchor id="kcal.photo" />
          <TourAnchor id="kcal.log" />
        </LuxSheet>
        <UpdateFridgeSheet mealId={fridgeMealId} visible={fridgeMealId != null} onDone={onFridgeDone} />
        {guideOn ? <SuggestionBubbles visible={bubbles != null} anchor={bubbles} cards={kcalCards} items={holoItems} holoImage={HOLO_DIETING} onClose={() => setBubbles(null)} testID="kcal-bubbles" /> : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const MacroBar: React.FC<{ label: string; eaten: number; target: number | null | undefined; color: string; gram: string; lux: { ink: string; muted: string; line: string; dark: boolean } }> = ({ label, eaten, target, color, gram, lux }) => {
  const share = macroShare(eaten, target);
  return (
    <View style={styles.macro}>
      <View style={styles.macroHead}>
        <Text style={[styles.macroLabel, { color: lux.ink }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.macroVal, { color: lux.muted }]} numberOfLines={1}>
          {Math.round(eaten)}
          {target != null ? ` / ${Math.round(target)} ${gram}` : ` ${gram}`}
        </Text>
      </View>
      <View style={[styles.macroTrack, { backgroundColor: lux.dark ? 'rgba(255,255,255,0.08)' : lux.line }]}>
        <View style={[styles.macroFill, { width: `${Math.round((share ?? 0) * 100)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingLeft: 24, paddingRight: 16, paddingTop: 20, paddingBottom: 16 },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  content: { paddingHorizontal: 16, paddingBottom: 200 },
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  navButton: { width: 36, height: 32, alignItems: 'center', justifyContent: 'center' },
  navDisabled: { opacity: 0.3 },
  dayLabel: { fontSize: 12, minWidth: 96, textAlign: 'center' },
  lockedCard: { padding: 20, alignItems: 'center' },
  ringCard: { padding: 18 },
  ringEmpty: { alignItems: 'center' },
  ringRow: { flexDirection: 'row', alignItems: 'center' },
  ringText: { flex: 1, marginLeft: 22 },
  remaining: { fontSize: 34, fontWeight: '600', letterSpacing: -0.5 },
  sub: { fontSize: 13, marginTop: 2 },
  burnt: { fontSize: 12, marginTop: 8 },
  cardButton: { marginTop: 16, alignSelf: 'stretch' },
  lockedText: { fontSize: 14, textAlign: 'center' },
  macros: { flexDirection: 'row', gap: 12, marginTop: 18 },
  macro: { flex: 1 },
  macroHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  macroLabel: { fontSize: 12, fontWeight: '500' },
  macroVal: { fontSize: 11 },
  macroTrack: { height: 4, borderRadius: 2, marginTop: 7, overflow: 'hidden' },
  macroFill: { height: 4, borderRadius: 2 },
  mealsEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', marginTop: 30, marginBottom: 2, marginHorizontal: 8 },
  spinner: { marginTop: 16 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, marginHorizontal: 8, borderBottomWidth: 1 },
  mealThumb: { width: 52, height: 52, borderRadius: 14 },
  mealBody: { flex: 1, minWidth: 0 },
  mealName: { fontSize: 15, fontWeight: '500' },
  mealMeta: { fontSize: 12, marginTop: 3 },
  mealKcal: { fontSize: 15, fontWeight: '600', marginLeft: 8 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, marginHorizontal: 8 },
  addTile: { width: 52, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
