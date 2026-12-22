/**
 * Log meal (A5 / B5.3). Standard logs in at most four taps:
 *   Log meal → From recipe → recipe → Log meal      (portion and slot prefilled)
 *   Log meal → From product → product → grams chip → Log meal
 * From product also offers "Add your own product" (the fridge's manual add has
 * the same link): name plus per-100 g values typed by the user, logged as
 * `source: 'manual'`; the server stores them as `db_source: 'user'`.
 * The third row, "From photo · Premium", is a quiet locked row for Standard;
 * S6b wires it for Premium.
 *
 * One Idempotency-Key is made per attempt and reused if the user retries after
 * a lost response, so a double tap never logs twice (B4.5). Nutrition is never
 * computed here: the per-serving preview is display-only and the server
 * recomputes from database values.
 *
 * S16 (`kcal_v2`): the Day screen's entry chips open a step directly
 * (`route.params.step`), and the Product step starts with "Your meals" — saved
 * templates that log in one tap through `POST /api/meals` (source `product`,
 * items re-grounded by `db_source` / `db_ref`). Hidden until the table exists.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SearchField } from '@/components/ui/SearchField';
import { FoodSearch } from '@/components/food/FoodSearch';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { PORTIONS, SLOTS, defaultSlot, localDate, portionLabel } from '@/kcal/helpers';
import { fetchEligibleRecipes, makeIdempotencyKey, type ApiFail } from '@/kcal/mealsApi';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useKcalPlanGate } from '@/kcal/useKcalPlanGate';
import type { EligibleRecipe, Food, LogMealBody, MealSlot, Portion, UserFood } from '@/kcal/types';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { getFullImageUrl, resolveImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { isFeatureEnabled } from '@/services/featureFlags';
import type { SavedMeal } from '@/kcal/types';
import { recipeTitle } from '@/utils/recipeTitle';
import { ingredientList } from '@/utils/ingredientList';

type Step = 'source' | 'recipe' | 'product';

export const LogMealScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'LogMeal'>>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const planId = useSubscriptionStore((s) => s.planId);
  const isPremium = normalizePlanId(planId) === 'premium';
  // Below Standard the page is the plan page (12 Oct); hooks below still run, the body does not render.
  const belowPlan = useKcalPlanGate();
  const logMeal = useKcalStore((s) => s.logMeal);

  const date = route.params?.date ?? localDate();
  const [step, setStep] = useState<Step>(route.params?.step ?? 'source');
  const kcalV2 = isFeatureEnabled('kcal_v2');
  const savedMeals = useKcalStore((s) => s.savedMeals);
  const loadSavedMeals = useKcalStore((s) => s.loadSavedMeals);
  const removeSavedMeal = useKcalStore((s) => s.removeSavedMeal);

  useEffect(() => {
    if (kcalV2 && step === 'product' && savedMeals === null) void loadSavedMeals();
  }, [kcalV2, step, savedMeals, loadSavedMeals]);
  const [slot, setSlot] = useState<MealSlot>(route.params?.slot ?? defaultSlot(new Date().getHours()));
  // A thumbnail whose pre-made small size is missing falls back to the original photo (27 Nov 2026).
  const [thumbFailed, setThumbFailed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const attemptKey = useRef<string | null>(null);

  // Recipe step
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipes, setRecipes] = useState<EligibleRecipe[] | null>(null);
  const [recipesFailed, setRecipesFailed] = useState(false);
  const [recipe, setRecipe] = useState<EligibleRecipe | null>(null);
  const [portion, setPortion] = useState<Portion>(1);

  useEffect(() => {
    if (step !== 'recipe') return;
    let cancelled = false;
    const handle = setTimeout(() => {
      fetchEligibleRecipes(recipeQuery).then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setRecipes(res.data);
          setRecipesFailed(false);
        } else setRecipesFailed(true);
      });
    }, recipeQuery ? 350 : 0);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [step, recipeQuery]);

  /** When the day being logged is not today, stamp the meal at noon of that day in the device zone. */
  const eatenAt = date === localDate() ? undefined : new Date(`${date}T12:00:00`).toISOString();

  const explain = useCallback(
    (fail: ApiFail) => {
      if (fail.reason === 'locked') {
        holoAlert(t('widgets.locked', { tier: t('widgets.tier.standard') }), t('widgets.locked_body', { tier: t('widgets.tier.standard') }), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('widgets.see_plans'), onPress: () => WIDGET_ACTIONS.seePlans(navigation, 'standard', 'kcal') },
        ]);
        return;
      }
      holoAlert(t('kcal.log_failed'), fail.reason === 'provider' || fail.reason === 'network' || fail.reason === 'rate_limited' ? t('error.provider') : fail.reason === 'not_found' ? t('kcal.recipe_not_eligible') : undefined);
    },
    [navigation, t],
  );

  const submit = useCallback(
    async (body: LogMealBody) => {
      if (busy) return;
      setBusy(true);
      attemptKey.current ??= makeIdempotencyKey();
      const res = await logMeal(body, attemptKey.current);
      setBusy(false);
      if (res.ok) {
        attemptKey.current = null;
        navigation.goBack();
        return;
      }
      // A refused payload needs a fresh key next time; a lost response keeps this one.
      if (res.reason === 'invalid' || res.reason === 'not_found' || res.reason === 'locked') attemptKey.current = null;
      explain(res);
    },
    [busy, explain, logMeal, navigation],
  );

  const logRecipe = useCallback(() => {
    if (!recipe) return;
    const body: LogMealBody = recipe.recipe_key ? { source: 'recipe', slot, recipe_key: recipe.recipe_key, portion, eaten_at: eatenAt } : { source: 'recipe', slot, recipe_id: recipe.id, portion, eaten_at: eatenAt };
    void submit(body);
  }, [recipe, slot, portion, eatenAt, submit]);

  const logProduct = useCallback(
    (food: Food, grams?: number) => {
      if (!grams || grams <= 0) return;
      const servingPick = food.serving_g != null && Math.round(food.serving_g) === grams;
      void submit({
        source: 'product',
        slot,
        eaten_at: eatenAt,
        items: [{ name: food.name, grams, db_source: food.db_source, db_ref: food.db_ref, input_amount: servingPick ? 1 : grams, input_unit: servingPick ? 'serving' : 'g', conversion_source: servingPick ? 'db_serving' : undefined }],
      });
    },
    [slot, eatenAt, submit],
  );

  /** The user's own product: their per-100 g values travel as `source: 'manual'` and the server does the arithmetic. */
  const logOwnProduct = useCallback(
    (food: UserFood, grams: number) => {
      if (!(grams > 0)) return;
      const { name, ...per_100g } = food;
      void submit({ source: 'manual', slot, eaten_at: eatenAt, items: [{ name, grams, db_source: 'user', per_100g }] });
    },
    [slot, eatenAt, submit],
  );

  const chipOn = colors.deepTurquoise;
  const chipOff = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const rowSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';

  const title = step === 'recipe' ? t('kcal.from_recipe') : step === 'product' ? t('kcal.from_product') : t('kcal.log');
  const back = () => {
    if (step === 'source' || route.params?.step) navigation.goBack();
    else if (recipe) setRecipe(null);
    else setStep('source');
  };

  const logSaved = useCallback(
    (meal: SavedMeal) => {
      void submit({ source: 'product', slot, eaten_at: eatenAt, items: meal.items.map((i) => ({ name: i.name, grams: i.grams, db_source: i.db_source, db_ref: i.db_ref })) });
    },
    [slot, eatenAt, submit],
  );

  const forgetSaved = useCallback(
    (meal: SavedMeal) => {
      holoAlert(meal.name, t('kcal.saved_remove_body'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => void removeSavedMeal(meal.id) },
      ]);
    },
    [removeSavedMeal, t],
  );

  // The four slots share one line (Mariia, 8 Oct): equal-width chips, label at
  // the chip text size.
  const slotChips = (
    <View style={styles.slotChips}>
      {SLOTS.map((s) => {
        const on = s === slot;
        return (
          <TouchableOpacity key={s} onPress={() => setSlot(s)} style={[styles.chip, styles.slotChip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`slot-${s}`}>
            <FitText style={[styles.slotChipText, { color: on ? '#FFFFFF' : colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{t(`kcal.slot.${s}`)}</FitText>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  if (belowPlan) return <ScreenBackground>{null}</ScreenBackground>;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={back} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{title}</Text>
          <View style={styles.headerButton} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.slot_title')}</Text>
          {slotChips}

          {step === 'source' ? (
            <>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.source_title')}</Text>
              <Card style={styles.listCard} padding={0}>
                <SourceRow icon="book-outline" label={t('kcal.from_recipe')} surface={rowSurface} onPress={() => setStep('recipe')} testID="source-recipe" />
                <SourceRow icon="search-outline" label={t('kcal.from_product')} surface={rowSurface} onPress={() => setStep('product')} testID="source-product" />
                <SourceRow
                  icon="camera-outline"
                  label={t('kcal.from_photo')}
                  meta={isPremium ? undefined : t('widgets.tier.premium')}
                  locked={!isPremium}
                  surface={rowSurface}
                  last
                  onPress={() => {
                    if (!isPremium) WIDGET_ACTIONS.seePlans(navigation, 'premium', 'kcal');
                    else navigation.navigate('PhotoMeal', { date, slot });
                  }}
                  testID="source-photo"
                />
              </Card>
            </>
          ) : null}

          {step === 'recipe' && !recipe ? (
            <>
              <SearchField value={recipeQuery} onChangeText={setRecipeQuery} onClear={() => setRecipeQuery('')} placeholder={t('kcal.recipe_search')} style={styles.search} />
              {recipes == null && !recipesFailed ? <ActivityIndicator style={styles.spinner} color={colors.deepTurquoise} /> : null}
              {recipesFailed ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('error.provider')}</Text> : null}
              {recipes && recipes.length === 0 ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('kcal.no_recipes')}</Text> : null}
              {recipes && recipes.length > 0 ? (
                <Card style={styles.listCard} padding={0}>
                  {recipes.map((r, index) => (
                    <TouchableOpacity key={r.id} style={[styles.row, index < recipes.length - 1 && styles.rowDivider]} onPress={() => setRecipe(r)} accessibilityRole="button" testID={`recipe-row-${index}`}>
                      {/* Same 44 pt rounded-square photo as the Home Recipes widget; Holo chef when the recipe has none. */}
                      <Image source={r.image_url ? { uri: thumbFailed[r.id] ? resolveImageUrl(r.image_url) : getFullImageUrl(r.image_url, 200) } : getHoloChefImage(r.id)} onError={() => { if (r.image_url && !thumbFailed[r.id]) setThumbFailed((m) => ({ ...m, [r.id]: true })); }} style={[styles.thumb, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`recipe-photo-${index}`} />
                      <View style={styles.rowText}>
                        <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                          {recipeTitle(r.title)}
                        </Text>
                        <Text style={[styles.rowMeta, { color: colors.textTertiary }]}>{t('kcal.per_serving', { count: Math.round(r.kcal_per_serving) })}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                    </TouchableOpacity>
                  ))}
                </Card>
              ) : null}
            </>
          ) : null}

          {step === 'recipe' && recipe ? (
            <>
              <FitText style={[styles.pickedName, { color: colors.text }]} numberOfLines={2}>
                {recipeTitle(recipe.title)}
              </FitText>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.portion_title')}</Text>
              <View style={styles.chips}>
                {PORTIONS.map((p) => {
                  const on = p === portion;
                  return (
                    <TouchableOpacity key={p} onPress={() => setPortion(p)} style={[styles.chip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`portion-${p}`}>
                      <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{portionLabel(p)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[styles.preview, { color: colors.text }]}>{t('food.preview_kcal', { count: Math.round(recipe.kcal_per_serving * portion) })}</Text>
              <Button title={t('kcal.log')} onPress={logRecipe} loading={busy} disabled={busy} style={styles.confirm} />
            </>
          ) : null}

          {step === 'product' && kcalV2 && Array.isArray(savedMeals) && savedMeals.length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.saved_title')}</Text>
              <Card style={styles.listCard} padding={0}>
                {savedMeals.map((m, index) => (
                  <TouchableOpacity key={m.id} style={[styles.row, index < savedMeals.length - 1 && styles.rowDivider]} onPress={() => logSaved(m)} onLongPress={() => forgetSaved(m)} disabled={busy} accessibilityRole="button" accessibilityHint={t('kcal.saved_hint')} testID={`saved-meal-${index}`}>
                    <View style={[styles.icon, { backgroundColor: rowSurface }]}>
                      <Ionicons name="bookmark-outline" size={18} color={colors.deepTurquoise} />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                        {m.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
                        {ingredientList(m.items.map((i) => i.name))}
                      </Text>
                    </View>
                    <Text style={[styles.rowMeta, { color: colors.deepTurquoise }]}>{t('kcal.log')}</Text>
                  </TouchableOpacity>
                ))}
              </Card>
            </>
          ) : null}

          {step === 'product' ? (
            <View style={styles.search}>
              <FoodSearch mode="meal" onSelect={logProduct} onCreate={logOwnProduct} busy={busy} confirmLabel={t('kcal.log')} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const SourceRow: React.FC<{ icon: React.ComponentProps<typeof Ionicons>['name']; label: string; meta?: string; locked?: boolean; surface: string; last?: boolean; onPress: () => void; testID?: string }> = ({ icon, label, meta, locked, surface, last, onPress, testID }) => {
  const colors = useTheme().colors;
  return (
    <TouchableOpacity style={[styles.row, !last && styles.rowDivider]} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: !!locked }} testID={testID}>
      <View style={[styles.icon, { backgroundColor: surface }]}>
        <Ionicons name={icon} size={18} color={colors.deepTurquoise} />
      </View>
      <View style={styles.rowText}>
        {/* B5.3: Standard sees one quiet row, "From photo · Premium". */}
        <Text style={[styles.rowName, { color: locked ? colors.textSecondary : colors.text }]}>{locked && meta ? `${label} · ${meta}` : label}</Text>
        {!locked && meta ? <Text style={[styles.rowMeta, { color: colors.textTertiary }]}>{meta}</Text> : null}
      </View>
      <Ionicons name={locked ? 'lock-closed-outline' : 'chevron-forward'} size={18} color={colors.textTertiary} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layoutTokens.screenPaddingLarge, paddingVertical: spacing.md },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...textStyles.h3, flex: 1, fontWeight: '600', textAlign: 'center' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing['3xl'] },
  sectionTitle: { ...textStyles.body, fontSize: 15, fontWeight: '600', lineHeight: 20, marginBottom: spacing.sm, marginTop: spacing.base },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChips: { flexDirection: 'row', gap: spacing.sm },
  slotChip: { flex: 1, paddingHorizontal: spacing.sm, alignItems: 'center' },
  slotChipText: { ...textStyles.action },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center' },
  chipText: { ...textStyles.body, fontWeight: '600' },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden', marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingVertical: spacing.md, minHeight: 56 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  icon: { width: 32, height: 32, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  thumb: { width: 44, height: 44, borderRadius: borderRadius.medium, marginRight: spacing.sm },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { ...textStyles.body, fontWeight: '600' },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  search: { marginTop: spacing.base },
  spinner: { marginTop: spacing.lg },
  hint: { ...textStyles.caption, marginTop: spacing.md, textAlign: 'center' },
  pickedName: { ...textStyles.h3, fontWeight: '600', marginTop: spacing.lg },
  preview: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  confirm: { marginTop: spacing.lg },
});
