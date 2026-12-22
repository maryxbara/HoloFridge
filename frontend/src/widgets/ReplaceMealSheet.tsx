/**
 * Replace sheet for one planned meal on the Home Meal plan widget (8 Oct,
 * mockup `docs/mockups/meal-plan-widget-remove-replace.png`): Holo's pick for
 * that meal, four more to choose from, and the whole library filtered to the
 * meal. Candidates come from the fridge-ranked recipes the device already
 * holds; the full recipe is fetched only for the one tapped, then swapped in
 * on the same day and meal. Nothing changes until a tap.
 *
 * Without an `entryId` it is the add sheet for an empty slot (Mariia, 15 Oct:
 * the "+" on the widget really adds): the same candidates, and the tapped
 * recipe is placed in that day and meal.
 */

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useCookingPlanStore, type PlanDay } from '@/store/useCookingPlanStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { normalizeRecipe } from '@/store/useRecipeStore';
import { holoToast } from '@/store/useHoloToastStore';
import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { getFullImageUrl } from '@/services/api';
import { surfaceLimitError } from '@/services/limitErrorToast';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { cachedForYouRecipes, type ForYouItem } from '@/recipes/rotation';
import type { PlanSlot } from '@/plan/types';
import { replacementCandidates } from './data/plan';
import { recipeTitle } from '@/utils/recipeTitle';

const HOLO_PNG = require('@/assets/holo/holo_chef.png');

export interface ReplaceMealSheetProps {
  visible: boolean;
  slot: PlanSlot;
  day: PlanDay;
  /** The planned entry to swap out; omitted for an empty slot, which adds. */
  entryId?: string;
  currentTitle?: string;
  onClose: () => void;
}

const thumb = (r: ForYouItem) => (r.image_url ? { uri: getFullImageUrl(r.image_url, 120) } : getHoloChefImage(r.id));

export const ReplaceMealSheet: React.FC<ReplaceMealSheetProps> = ({ visible, slot, day, entryId, currentTitle, onClose }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const planned = useCookingPlanStore((s) => s.plannedRecipes);
  const replaceEntry = useCookingPlanStore((s) => s.replaceEntry);
  const addToPlan = useCookingPlanStore((s) => s.addToPlan);
  const adding = !entryId;
  const [busyId, setBusyId] = useState<string | null>(null);

  const candidates = useMemo(() => {
    if (!visible) return [];
    const onDay = new Set(planned.filter((p) => p.day === day).map((p) => p.recipeId));
    return replacementCandidates(cachedForYouRecipes(), slot, onDay);
  }, [visible, planned, day, slot]);
  const [pick, ...others] = candidates;

  const choose = async (item: ForYouItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const rows = await getRecipesByIds([item.id], useAuthStore.getState().session?.access_token, useLanguageStore.getState().language);
      const row = rows.find((r) => String((r as any).id) === item.id);
      if (!row) throw new Error('recipe not found');
      const recipe = normalizeRecipe(row);
      const placed = adding ? addToPlan(recipe, day, slot) : replaceEntry(entryId, recipe, slot);
      if (!placed) {
        surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'recipes.meal_plan', period: 'total' }, { userAction: true });
        return;
      }
      onClose();
    } catch {
      holoToast.error(t(adding ? 'widgets.meal_plan.add_failed' : 'widgets.meal_plan.replace_failed'));
    } finally {
      setBusyId(null);
    }
  };

  const openLibrary = () => {
    onClose();
    navigation.popTo('Main', { screen: 'Recipes', params: { filters: { mealType: slot } } });
  };

  const meta = (r: ForYouItem) => (
    <View style={styles.metaRow}>
      <Ionicons name="checkmark" size={12} color={colors.deepTurquoise} />
      <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
        {r.minutes ? `${r.matched} · ${r.minutes} ${t('recipeDetailScreen.units.min')}` : `${r.matched}`}
      </Text>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={[styles.sheet, { backgroundColor: colors.background }]} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>{t(`widgets.meal_plan.${adding ? 'add_title' : 'replace_title'}.${slot}`)}</Text>
              <FitText style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                {adding ? t('widgets.meal_plan.add_hint') : t('widgets.meal_plan.replace_instead', { title: currentTitle })}
              </FitText>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {pick ? (
            <TouchableOpacity
              onPress={() => choose(pick)}
              activeOpacity={0.85}
              style={[styles.pick, { borderColor: colors.deepTurquoise, backgroundColor: colors.deepTurquoise + '14' }]}
              accessibilityRole="button"
              accessibilityLabel={`${t('widgets.meal_plan.holo_picks')}: ${pick.title}`}
              testID="replace-meal-pick"
            >
              <View style={[styles.holoBadge, { backgroundColor: colors.deepTurquoise + '40' }]}>
                <Image source={HOLO_PNG} style={styles.holoImage} resizeMode="contain" />
              </View>
              <View style={styles.pickBody}>
                <Text style={[styles.pickLabel, { color: colors.deepTurquoise }]}>{t('widgets.meal_plan.holo_picks').toUpperCase()}</Text>
                <View style={styles.pickRow}>
                  <Image source={thumb(pick)} style={[styles.pickThumb, { backgroundColor: colors.surface }]} resizeMode="cover" />
                  <View style={styles.rowText}>
                    <FitText style={[styles.pickTitle, { color: colors.text }]} numberOfLines={2}>{recipeTitle(pick.title)}</FitText>
                    {meta(pick)}
                  </View>
                </View>
              </View>
              <View style={[styles.useButton, { backgroundColor: colors.deepTurquoise }]}>
                {busyId === pick.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.useText}>{t('widgets.meal_plan.use_this')}</Text>}
              </View>
            </TouchableOpacity>
          ) : (
            <Text style={[styles.empty, { color: colors.textSecondary }]} testID="replace-meal-empty">{t(adding ? 'widgets.meal_plan.add_none' : 'widgets.meal_plan.replace_none')}</Text>
          )}

          {others.length > 0 ? (
            <>
              <Text style={[styles.section, { color: colors.textTertiary }]}>{t('widgets.meal_plan.choose_yourself').toUpperCase()}</Text>
              <View style={styles.grid}>
                {others.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => choose(r)}
                    activeOpacity={0.8}
                    style={[styles.option, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
                    accessibilityRole="button"
                    accessibilityLabel={r.title}
                    testID={`replace-meal-option-${r.id}`}
                  >
                    <Image source={thumb(r)} style={[styles.optionThumb, { backgroundColor: colors.surface }]} resizeMode="cover" />
                    <View style={styles.rowText}>
                      <FitText style={[styles.optionTitle, { color: colors.text }]} numberOfLines={2}>{recipeTitle(r.title)}</FitText>
                      {busyId === r.id ? <ActivityIndicator size="small" color={colors.deepTurquoise} style={styles.optionBusy} /> : meta(r)}
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          <TouchableOpacity onPress={openLibrary} style={styles.library} accessibilityRole="button" testID="replace-meal-library">
            <Text style={[styles.libraryText, { color: colors.textSecondary }]}>{t(`widgets.meal_plan.all_recipes.${slot}`)}</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12, paddingBottom: Platform.OS === 'ios' ? 36 : 24, maxHeight: '90%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(128,128,128,0.4)', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 },
  headerText: { flex: 1, paddingRight: 12 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 14, lineHeight: 19 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1.5 },
  holoBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  holoImage: { width: 26, height: 26 },
  pickBody: { flex: 1, gap: 6 },
  pickLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pickThumb: { width: 44, height: 44, borderRadius: 10 },
  pickTitle: { fontSize: 15, fontWeight: '700' },
  rowText: { flex: 1, gap: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12 },
  useButton: { minWidth: 88, height: 36, borderRadius: 18, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  useText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 14, lineHeight: 19 },
  section: { fontSize: 12, fontWeight: '600', letterSpacing: 1.2, marginTop: 20, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexBasis: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, borderWidth: 1 },
  optionThumb: { width: 40, height: 40, borderRadius: 10 },
  optionTitle: { fontSize: 14, fontWeight: '600' },
  optionBusy: { alignSelf: 'flex-start' },
  library: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 20, alignSelf: 'flex-start', minHeight: 32 },
  libraryText: { fontSize: 14 },
});
