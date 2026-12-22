/**
 * "What do I cook now?" (14 Dec 2026, Mariia): Home's button opens one dish
 * from the fridge, big photo first, with "Cook this" and "Another one", the
 * way the Academy's Cook day offers its dish. The answers are the Recipes
 * page's fridge pool (no new request, no model), in `cookNowOrder`.
 *
 * Second pass (14 Dec 2026): servings next to the time; "Quicker" and "No oven"
 * chips; "Add to list" for what the dish lacks (shopping.add_from_recipe, every
 * plan); after three "Another one" a "Let Holo decide" line names the quickest;
 * and with nothing cookable, the closest dish of the day's pool with what to get.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/useAuthStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { allGoals, useDietGoalsStore, usePrimaryGoal } from '@/recipes/diets';
import { useForYou, useFridgeCookable, type ForYouItem } from '@/recipes/rotation';
import { applyFilters, closestOrder, cookNowOrder, DECIDE_AFTER, quickestOf, type CookNowFilters } from '@/recipes/cookNow';
import { assertShoppingRoomFor, useShoppingListStore } from '@/store/useShoppingListStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { usePlannedDish } from '@/recipes/plannedDish';
import { trackFeature } from '@/services/insightEventTracker';
import { useUserStore } from '@/store/useUserStore';
import { HOUSEHOLD_CHOICES, useCookNowPrefs } from '@/recipes/cookNowPrefs';
import { familyPickToday, useFamilyTonight } from '@/recipes/familyTonight';
import { recipeTitle } from '@/utils/recipeTitle';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { getCoverThumbnailImageUrl } from '@/services/api';

/** The photo takes about a third of the screen, so chips, the to-get line and both buttons fit on a small phone. */
const photoHeight = (screenH: number) => Math.round(Math.min(300, Math.max(170, screenH * 0.3)));

/** A missing ingredient's amount in the recipe (14 Dec 2026), matched by its cleaned name; unknown when the server sent none. */
function amountOf(dish: ForYouItem, missingName: string): { q: number | null; u: string | null } {
  const names = dish.ingredient_names ?? [];
  const amounts = dish.ingredient_amounts ?? [];
  const want = missingName.toLowerCase().trim();
  const i = names.findIndex((n) => (cleanIngredientName(n) || n).toLowerCase().trim() === want);
  return i >= 0 && amounts[i] ? amounts[i] : { q: null, u: null };
}

export const CookNowScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const { width, height } = useWindowDimensions();
  const PHOTO_H = photoHeight(height);
  const signedIn = useAuthStore((s) => !!s.session?.access_token);
  const primary = usePrimaryGoal();
  const secondary = useDietGoalsStore((s) => s.secondary);
  const goals = useMemo(() => allGoals(primary, secondary).filter((g) => g !== 'balanced'), [primary, secondary]);
  const cookable = useFridgeCookable(signedIn, goals);
  const forYou = useForYou(signedIn, goals);
  const user = useAuthStore((s) => s.user);
  const planId = useSubscriptionStore((s) => s.planId);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const addShoppingItem = useShoppingListStore((s) => s.addItem);
  const handleShoppingLimit = useShoppingLimitGate();
  // The household's portions (Settings › Default servings; unset is "Auto"): the dish is shown and opened for them.
  const household = useUserStore((s) => s.settings.defaultServings);
  const updateSettings = useUserStore((s) => s.updateSettings);
  // Asked once (14 Dec 2026): most people never open Settings, so the first Cook now asks for whom it cooks.
  const householdAsked = useCookNowPrefs((s) => s.householdAsked);
  const answerHousehold = (n: number | null) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (n !== null) updateSettings({ defaultServings: n });
    useCookNowPrefs.getState().markAsked();
    trackFeature('cook_now', n === null ? 'household_skip' : 'household', n === null ? undefined : { n });
  };

  const [filters, setFilters] = useState<CookNowFilters>({ quick: false, noOven: false });
  const [cursor, setCursor] = useState(0);
  const [skips, setSkips] = useState(0);
  // Every dish seen once (14 Dec 2026): an honest end instead of quietly starting over.
  const [endReached, setEndReached] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const ordered = useMemo(() => cookNowOrder(cookable.items), [cookable.items]);
  // An almost empty fridge: the closest dishes of the day, with what to get.
  const closest = useMemo(() => (ordered.length === 0 && forYou.status === 'ready' ? closestOrder(forYou.pool ?? []) : []), [ordered.length, forYou]);
  const base = ordered.length > 0 ? ordered : closest;
  // A family member's pick for tonight (14 Dec 2026): read fresh each time the screen opens.
  useEffect(() => {
    void useFamilyTonight.getState().load(true);
  }, []);
  const familyPick = familyPickToday(useFamilyTonight((s) => s.pick));
  // The family's dish is the main dish when the day's recipes know it (photo, time, what to get).
  const familyItem = useMemo(() => {
    if (!familyPick || forYou.status !== 'ready') return null;
    return [...forYou.items, ...(forYou.pool ?? [])].find((r) => r.id === familyPick.recipeId) ?? null;
  }, [familyPick, forYou]);
  const shown = useMemo(() => {
    const filtered = applyFilters(base, filters);
    return familyItem ? [familyItem, ...filtered.filter((r) => r.id !== familyItem.id)] : filtered;
  }, [base, filters, familyItem]);
  useEffect(() => {
    setCursor(0);
    setEndReached(false);
  }, [filters]);
  useEffect(() => trackFeature('cook_now', 'open'), []);
  const plannedOwn = usePlannedDish((s) => s.dish);
  // Only when the day's recipes do not know the family's dish is it a line of its own (a tap opens it).
  const showFamilyPick = !!familyPick && !familyItem && !(plannedOwn && plannedOwn.recipeId === familyPick.recipeId);
  const dish = shown.length > 0 ? shown[cursor % shown.length] : null;
  const decide = skips >= DECIDE_AFTER ? quickestOf(shown) : null;
  const endQuickest = endReached ? quickestOf(shown) : null;

  const seeAll = () => navigation.popTo('Main', { screen: 'Recipes', params: { section: 'fridge' } });
  const another = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    trackFeature('cook_now', 'another');
    setSkips((n) => n + 1);
    if (cursor + 1 >= shown.length) {
      setEndReached(true);
      trackFeature('cook_now', 'end');
      return;
    }
    setCursor((c) => c + 1);
  };
  const toggle = (key: keyof CookNowFilters) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setFilters((f) => ({ ...f, [key]: !f[key] }));
    trackFeature('cook_now', key === 'quick' ? 'chip_quick' : 'chip_no_oven', { on: !filters[key] });
  };
  const pickDecided = () => {
    if (!decide) return;
    setCursor(shown.indexOf(decide));
    setSkips(0);
    trackFeature('cook_now', 'decide');
  };

  const photoW = width - layout.screenPadding * 2;
  const missing = dish ? Math.max(0, dish.total - dish.matched) : 0;
  const toBuy = dish ? dish.missing.map((m) => cleanIngredientName(m) || m).filter(Boolean) : [];
  const meta = dish
    ? [
        dish.minutes ? t('rescue.idea.minutes', { count: dish.minutes }) : null,
        household && household > 0 && dish.servings && household !== dish.servings
          ? t('cookNow.servings_for', { count: household })
          : dish.servings
          ? t('cookNow.servings', { count: dish.servings })
          : null,
        missing === 0 ? t('cookNow.all_in') : t('cookNow.to_get', { count: missing }),
        dish.expiring_used > 0 ? t('cookNow.saves', { count: dish.expiring_used }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  // How much the recipe's amounts grow or shrink for the household.
  const scale = dish && household && household > 0 && dish.servings && dish.servings > 0 ? household / dish.servings : 1;

  const addMissing = async () => {
    if (!dish || toBuy.length === 0 || adding) return;
    if (!canUseFeature(planId, 'shopping.add_from_recipe').allowed) {
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'shopping.add_from_recipe', requiredPlan: getRequiredPlan('shopping.add_from_recipe') });
      return;
    }
    setAdding(true);
    try {
      assertShoppingRoomFor(currentListId, toBuy);
      let listId = currentListId;
      if (!listId) listId = await createList(t('alerts.myShoppingList', 'Shopping List'), user?.id);
      const title = recipeTitle(dish.title);
      for (const name of toBuy) {
        // The recipe's own amount, scaled to the household, as the recipe page files it (14 Dec 2026).
        const aisle = getShoppingCategoryFromIngredient(name);
        const raw = amountOf(dish, name);
        const amount = toShoppingQuantity(name, raw.q !== null ? raw.q * scale : null, raw.u, aisle);
        await addShoppingItem(listId!, { name, quantity: amount.quantity, unit: amount.unit, aisle_category: aisle, is_checked: false, source: 'recipe', recipe_id: null, recipe_name: title.length > 22 ? `${title.slice(0, 20).trimEnd()}…` : title } as any);
      }
      setAdded(dish.id);
      trackFeature('cook_now', 'add_missing', { n: toBuy.length });
      holoToast.success(t('holoToast.shopping.added', { count: toBuy.length, defaultValue: '{{count}} items added to your shopping list' }), {
        title: t('holoToast.title.success', 'All set!'),
        onPress: () => navigation.popTo?.('Main', { screen: 'ShoppingList' }),
      });
    } catch (error) {
      if (!handleShoppingLimit(error)) holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"));
    } finally {
      setAdding(false);
    }
  };

  const chip = (key: keyof CookNowFilters, label: string, icon: React.ComponentProps<typeof Ionicons>['name']) => {
    const on = filters[key];
    return (
      <TouchableOpacity
        key={key}
        onPress={() => toggle(key)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={[styles.chip, { borderColor: on ? colors.deepTurquoise : colors.cardBorder, backgroundColor: on ? 'rgba(50, 192, 181, 0.12)' : colors.card }]}
        testID={`cook-now-chip-${key}`}
      >
        <Ionicons name={icon} size={14} color={on ? colors.deepTurquoise : colors.textSecondary} />
        <Text style={[styles.chipText, { color: on ? colors.deepTurquoise : colors.textSecondary }]}>{label}</Text>
      </TouchableOpacity>
    );
  };
  const filtersOn = filters.quick || filters.noOven;
  const ready = cookable.status === 'ready' && forYou.status !== 'loading';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="cook-now-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t(ordered.length === 0 && closest.length > 0 ? 'cookNow.eyebrow_closest' : 'cookNow.eyebrow')}</Text>
        </View>

        {base.length > 0 ? (
          <View style={styles.chips}>
            {chip('quick', t('cookNow.chip_quick'), 'flash-outline')}
            {chip('noOven', t('cookNow.chip_no_oven'), 'flame-outline')}
          </View>
        ) : null}

        {dish && endReached ? (
          <View style={styles.empty} testID="cook-now-end">
            <HoloHologram size={110} intensity={0.9} interactive={false} animationState="idle" />
            <Text style={[styles.emptyText, { color: colors.text }]}>{t('cookNow.end_title', { count: shown.length })}</Text>
            {endQuickest ? (
              <Text style={[styles.emptyText, styles.endHint, { color: colors.textSecondary }]}>
                {endQuickest.minutes ? t('cookNow.decide', { title: recipeTitle(endQuickest.title), minutes: endQuickest.minutes }) : t('cookNow.decide_no_time', { title: recipeTitle(endQuickest.title) })}
              </Text>
            ) : null}
            <View style={styles.emptyAction}>
              {endQuickest ? (
                <Button
                  title={t('cookNow.cook_quickest')}
                  onPress={() => {
                    setEndReached(false);
                    setCursor(shown.indexOf(endQuickest));
                    setSkips(0);
                    trackFeature('cook_now', 'decide', { at: 'end' });
                  }}
                />
              ) : null}
              <View style={styles.endGap} />
              <Button
                title={t('cookNow.start_again')}
                variant="secondary"
                onPress={() => {
                  setEndReached(false);
                  setCursor(0);
                  setSkips(0);
                }}
              />
            </View>
            <TouchableOpacity onPress={seeAll} accessibilityRole="button" style={styles.link} testID="cook-now-end-all">
              <Text style={[styles.linkText, { color: colors.textTertiary }]}>{t('cookNow.browse_all')}</Text>
            </TouchableOpacity>
          </View>
        ) : dish ? (
          <View style={styles.body} testID="cook-now">
            {showFamilyPick ? (
              <TouchableOpacity
                onPress={() => {
                  usePlannedDish.getState().plan(familyPick!.recipeId, familyPick!.title);
                  trackFeature('cook_now', 'family_pick');
                  navigation.navigate('RecipeDetail', household && household > 0 ? { recipeId: familyPick!.recipeId, targetServings: household } : { recipeId: familyPick!.recipeId });
                }}
                accessibilityRole="button"
                style={[styles.decide, { borderColor: 'rgba(50, 192, 181, 0.55)', backgroundColor: 'rgba(50, 192, 181, 0.08)' }]}
                testID="cook-now-family"
              >
                <Ionicons name="people-outline" size={16} color={colors.deepTurquoise} />
                <Text style={[styles.decideText, { color: colors.text }]} numberOfLines={2}>
                  {familyPick!.by ? t('cookNow.family_pick', { name: familyPick!.by, title: familyPick!.title }) : t('cookNow.family_pick_noname', { title: familyPick!.title })}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.deepTurquoise} />
              </TouchableOpacity>
            ) : !householdAsked ? (
              <View style={[styles.ask, { borderColor: 'rgba(50, 192, 181, 0.55)', backgroundColor: 'rgba(50, 192, 181, 0.08)' }]} testID="cook-now-household">
                <View style={styles.askHead}>
                  <Text style={[styles.askTitle, { color: colors.text }]}>{t('cookNow.household_q')}</Text>
                  <TouchableOpacity onPress={() => answerHousehold(null)} accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={10} testID="cook-now-household-skip">
                    <Ionicons name="close" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
                <View style={styles.askRow}>
                  {HOUSEHOLD_CHOICES.map((n) => (
                    <TouchableOpacity
                      key={n}
                      onPress={() => answerHousehold(n)}
                      accessibilityRole="button"
                      accessibilityLabel={t('cookNow.household_a', { count: n })}
                      style={[styles.askChip, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
                      testID={`cook-now-household-${n}`}
                    >
                      <Text style={[styles.askChipText, { color: colors.text }]}>{n === 4 ? '4+' : String(n)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : decide && decide.id !== dish.id ? (
              <TouchableOpacity onPress={pickDecided} accessibilityRole="button" style={[styles.decide, { borderColor: 'rgba(50, 192, 181, 0.55)', backgroundColor: 'rgba(50, 192, 181, 0.08)' }]} testID="cook-now-decide">
                <Ionicons name="sparkles-outline" size={16} color={colors.deepTurquoise} />
                <Text style={[styles.decideText, { color: colors.text }]} numberOfLines={2}>
                  {decide.minutes
                    ? t('cookNow.decide', { title: recipeTitle(decide.title), minutes: decide.minutes })
                    : t('cookNow.decide_no_time', { title: recipeTitle(decide.title) })}
                </Text>
              </TouchableOpacity>
            ) : null}
            <Image
              source={dish.image_url ? { uri: getCoverThumbnailImageUrl(dish.image_url, photoW, PHOTO_H) } : getHoloChefImage(dish.id)}
              style={[styles.photo, { width: photoW, height: PHOTO_H, backgroundColor: colors.surface }]}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
              accessibilityIgnoresInvertColors
            />
            {familyPick && dish.id === familyPick.recipeId ? (
              <View style={styles.familyLead} testID="cook-now-family-lead">
                <Ionicons name="people-outline" size={14} color={colors.deepTurquoise} />
                <Text style={[styles.familyLeadText, { color: colors.deepTurquoise }]} numberOfLines={1}>
                  {familyPick.by ? t('cookNow.family_lead', { name: familyPick.by }) : t('cookNow.family_lead_noname')}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
              {recipeTitle(dish.title)}
            </Text>
            {meta ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{meta}</Text> : null}
            {toBuy.length > 0 ? (
              <View style={[styles.buy, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}>
                <Text style={[styles.buyText, { color: colors.textSecondary }]} numberOfLines={2}>
                  {t('cookNow.missing_list', { items: toBuy.join(', ') })}
                </Text>
                {added === dish.id ? (
                  <View style={styles.buyDone} testID="cook-now-added">
                    <Ionicons name="checkmark" size={16} color={colors.deepTurquoise} />
                    <Text style={[styles.buyAction, { color: colors.deepTurquoise }]}>{t('cookNow.on_list')}</Text>
                  </View>
                ) : (
                  <TouchableOpacity onPress={() => void addMissing()} disabled={adding} accessibilityRole="button" hitSlop={8} testID="cook-now-add-missing">
                    <Text style={[styles.buyAction, { color: colors.deepTurquoise }]}>{t('cookNow.add_to_list')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}
            <View style={styles.spacer} />
            <Button
              title={t('cookNow.cook')}
              onPress={() => {
                usePlannedDish.getState().plan(dish.id, recipeTitle(dish.title));
                void useFamilyTonight.getState().share(dish.id, recipeTitle(dish.title));
                trackFeature('cook_now', 'cook', { skips, closest: ordered.length === 0 });
                navigation.navigate('RecipeDetail', household && household > 0 ? { recipeId: dish.id, targetServings: household } : { recipeId: dish.id });
              }}
            />
            <View style={styles.row}>
              <View style={styles.half}>
                <Button title={t('cookNow.another')} variant="secondary" onPress={another} disabled={shown.length < 2} icon="shuffle-outline" />
              </View>
            </View>
            <TouchableOpacity onPress={seeAll} accessibilityRole="button" style={styles.link} testID="cook-now-all">
              <Text style={[styles.linkText, { color: colors.textTertiary }]}>{t('cookNow.see_all', { count: ordered.length })}</Text>
            </TouchableOpacity>
          </View>
        ) : base.length > 0 && filtersOn ? (
          <View style={styles.empty} testID="cook-now-filtered-empty">
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('cookNow.filtered_empty')}</Text>
            <View style={styles.emptyAction}>
              <Button title={t('cookNow.clear_filters')} variant="secondary" onPress={() => setFilters({ quick: false, noOven: false })} />
            </View>
          </View>
        ) : (
          <View style={styles.empty} testID={ready ? 'cook-now-empty' : 'cook-now-loading'}>
            <HoloHologram size={110} intensity={0.9} interactive={false} animationState="idle" />
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{ready ? t('cookNow.empty') : t('cookNow.loading')}</Text>
            {ready ? (
              <View style={styles.emptyAction}>
                <Button title={t('cookNow.open_recipes')} variant="secondary" onPress={seeAll} />
              </View>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: layout.screenPadding, marginTop: spacing.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.md, borderRadius: borderRadius.round, borderWidth: 1 },
  chipText: { ...textStyles.caption, fontWeight: '600' },
  ask: { borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.md, marginBottom: spacing.md, gap: spacing.sm },
  askHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  askTitle: { ...textStyles.body, fontWeight: '600' },
  askRow: { flexDirection: 'row', gap: spacing.sm },
  askChip: { flex: 1, minHeight: 40, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  askChipText: { ...textStyles.body, fontWeight: '600' },
  decide: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.md, marginBottom: spacing.md },
  decideText: { ...textStyles.caption, flex: 1 },
  buy: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.md, minHeight: 44 },
  buyText: { ...textStyles.caption, flex: 1 },
  buyAction: { ...textStyles.caption, fontWeight: '600' },
  buyDone: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  body: { flex: 1, paddingHorizontal: layout.screenPadding, paddingTop: spacing.base, paddingBottom: spacing.base },
  photo: { borderRadius: borderRadius.large },
  title: { ...textStyles.h2, fontWeight: '600', marginTop: spacing.lg },
  familyLead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.lg, marginBottom: -spacing.md },
  familyLeadText: { ...textStyles.caption, fontWeight: '600' },
  meta: { ...textStyles.body, marginTop: spacing.xs },
  spacer: { flex: 1, minHeight: spacing.lg },
  row: { flexDirection: 'row', marginTop: spacing.md },
  half: { flex: 1 },
  link: { alignSelf: 'center', marginTop: spacing.md, minHeight: 44, justifyContent: 'center' },
  linkText: { ...textStyles.caption },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.screenPadding },
  emptyText: { ...textStyles.body, textAlign: 'center', marginTop: spacing.lg },
  emptyAction: { alignSelf: 'stretch', marginTop: spacing.lg },
  endHint: { marginTop: spacing.sm },
  endGap: { height: spacing.md },
});
