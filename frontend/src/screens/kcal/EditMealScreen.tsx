/**
 * Edit a logged meal (13 Oct). Opened by a tap on a meal row of the Kcal day
 * page. Slot chips; for a recipe meal the portion (½ / 1 / 1½); for every other
 * meal each item with a grams picker (−25 % / as logged / +25 % / typed) and a
 * cross to leave it out. Save sends PATCH /api/meals/:id with one
 * Idempotency-Key per attempt; "Remove meal" asks first, then DELETE.
 *
 * The kcal shown while chips move are the server's stored figures scaled by
 * the new amount (the same rule as the photo result); the server recomputes
 * and stores its own numbers on save. Nothing here touches the fridge.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { PORTIONS, SLOTS, localDate, parseGrams, portionLabel } from '@/kcal/helpers';
import { editedMealKcal, editedMealBody, editedMealMacros } from '@/kcal/journal';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { useKcalStore } from '@/kcal/useKcalStore';
import type { Meal, MealItem, MealSlot, Portion } from '@/kcal/types';
import { HoloGradeScale, HoloGradeSpeak, MealMacros, useMealGrade } from './MealNutrition';
import { recipeTitle } from '@/utils/recipeTitle';
import { ingredientList } from '@/utils/ingredientList';

export const EditMealScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'EditMeal'>>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const { mealId, date } = route.params;

  // The meal as it was when the page opened; the day reloads after Save and must not redraw the form.
  const [meal] = useState<Meal | null>(() => {
    const s = useKcalStore.getState();
    const day = s.days[date] ?? (date === localDate() ? s.today : null);
    return day?.meals.find((m) => m.id === mealId) ?? null;
  });
  const updateMeal = useKcalStore((s) => s.updateMeal);
  const deleteMeal = useKcalStore((s) => s.deleteMeal);

  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? 'breakfast');
  const originalPortion = (meal?.items[0]?.input_amount as Portion | null | undefined) ?? 1;
  const [portion, setPortion] = useState<Portion>((PORTIONS as readonly number[]).includes(originalPortion) ? (originalPortion as Portion) : 1);
  const [grams, setGrams] = useState<Record<string, number>>({});
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!meal) navigation.goBack();
  }, [meal, navigation]);

  const isRecipe = meal?.source === 'recipe';
  const body = useMemo(() => (meal ? editedMealBody(meal, { slot, portion, grams, removed }) : null), [meal, slot, portion, grams, removed]);
  const previewKcal = meal ? editedMealKcal(meal, { portion, grams, removed }) : 0;
  const previewMacros = useMemo(() => (meal ? editedMealMacros(meal, { portion, grams, removed }) : { protein_g: 0, carbs_g: 0, fat_g: 0, grams: 0 }), [meal, portion, grams, removed]);
  const grade = useMealGrade({ kcal: previewKcal, ...previewMacros });
  const anyLeft = !!meal && (isRecipe || meal.items.some((i) => !removed[i.id]));

  const save = useCallback(async () => {
    if (!meal || !body || busy || !anyLeft) return;
    setBusy(true);
    keyRef.current ??= makeIdempotencyKey();
    const res = await updateMeal(meal.id, date, body, keyRef.current);
    setBusy(false);
    if (res.ok) {
      keyRef.current = null;
      navigation.goBack();
      return;
    }
    if (res.reason === 'invalid' || res.reason === 'not_found') keyRef.current = null;
    holoAlert(t('kcal.edit_failed'), res.reason === 'provider' || res.reason === 'network' ? t('error.provider') : undefined);
  }, [meal, body, busy, anyLeft, updateMeal, date, navigation, t]);

  const remove = useCallback(() => {
    if (!meal) return;
    holoAlert(t('kcal.delete_title'), t('kcal.delete_body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          deleteMeal(meal.id, date).then((res) => {
            setBusy(false);
            if (res.ok) navigation.goBack();
            else holoAlert(t('kcal.delete_failed'), res.reason === 'provider' ? t('error.provider') : undefined);
          });
        },
      },
    ]);
  }, [meal, date, deleteMeal, navigation, t]);

  if (!meal) return <ScreenBackground>{null}</ScreenBackground>;

  const chipOn = colors.deepTurquoise;
  const chipOff = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const title = meal.recipe?.title != null ? recipeTitle(meal.recipe.title) : ingredientList(meal.items.map((i) => i.name).filter(Boolean));

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{t('kcal.edit_title')}</Text>
          <HoloGradeSpeak input={{ kcal: previewKcal, ...previewMacros }} slot={slot === meal.slot ? meal.slot : null} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <FitText style={[styles.mealName, { color: colors.text }]} numberOfLines={2} testID="edit-meal-title">
            {title}
          </FitText>

          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.slot_title')}</Text>
          <View style={styles.slotChips}>
            {SLOTS.map((s) => {
              const on = s === slot;
              return (
                <TouchableOpacity key={s} onPress={() => setSlot(s)} style={[styles.chip, styles.slotChip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`edit-slot-${s}`}>
                  <FitText style={[styles.slotChipText, { color: on ? '#FFFFFF' : colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {t(`kcal.slot.${s}`)}
                  </FitText>
                </TouchableOpacity>
              );
            })}
          </View>

          {isRecipe ? (
            <>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.portion_title')}</Text>
              <View style={styles.chips}>
                {PORTIONS.map((p) => {
                  const on = p === portion;
                  return (
                    <TouchableOpacity key={p} onPress={() => setPortion(p)} style={[styles.chip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`edit-portion-${p}`}>
                      <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{portionLabel(p)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('kcal.edit_items')}</Text>
              <Card style={styles.listCard} padding={0}>
                {meal.items.map((item, index) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    last={index === meal.items.length - 1}
                    grams={grams[item.id] ?? item.grams}
                    removed={!!removed[item.id]}
                    open={openRow === item.id}
                    custom={custom[item.id] ?? ''}
                    chipOn={chipOn}
                    chipOff={chipOff}
                    onToggleOpen={() => setOpenRow((cur) => (cur === item.id ? null : item.id))}
                    onGrams={(g) => {
                      setCustom((c) => ({ ...c, [item.id]: '' }));
                      setGrams((m) => ({ ...m, [item.id]: g }));
                    }}
                    onCustom={(txt) => {
                      setCustom((c) => ({ ...c, [item.id]: txt }));
                      const g = parseGrams(txt);
                      if (g) setGrams((m) => ({ ...m, [item.id]: g }));
                    }}
                    onToggleRemoved={() => setRemoved((r) => ({ ...r, [item.id]: !r[item.id] }))}
                  />
                ))}
              </Card>
            </>
          )}

          <Text style={[styles.preview, { color: colors.text }]} testID="edit-meal-kcal">
            {t('food.preview_kcal', { count: previewKcal })}
          </Text>
          <Card style={styles.nutriCard}>
            <MealMacros protein_g={previewMacros.protein_g} carbs_g={previewMacros.carbs_g} fat_g={previewMacros.fat_g} />
            <HoloGradeScale grade={grade} input={{ kcal: previewKcal, ...previewMacros }} />
          </Card>
          <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('kcal.edit_note')}</Text>

          <View style={styles.primary} testID="edit-meal-save">
            <Button title={t('common.save')} onPress={() => void save()} loading={busy} disabled={busy || !body || !anyLeft} />
          </View>
          <View style={styles.secondary} testID="edit-meal-remove">
            <Button title={t('kcal.remove_meal')} variant="secondary" onPress={remove} disabled={busy} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const ItemRow: React.FC<{
  item: MealItem;
  last: boolean;
  grams: number;
  removed: boolean;
  open: boolean;
  custom: string;
  chipOn: string;
  chipOff: string;
  onToggleOpen: () => void;
  onGrams: (g: number) => void;
  onCustom: (txt: string) => void;
  onToggleRemoved: () => void;
}> = ({ item, last, grams, removed, open, custom, chipOn, chipOff, onToggleOpen, onGrams, onCustom, onToggleRemoved }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  // Stored figure scaled to the picked grams; display only.
  const kcal = item.grams > 0 ? Math.round((item.kcal * grams) / item.grams) : item.kcal;
  const presets: { label: string; grams: number }[] = [
    { label: '−25 %', grams: Math.round(item.grams * 0.75) },
    { label: t('kcal.edit_as_logged'), grams: Math.round(item.grams) },
    { label: '+25 %', grams: Math.round(item.grams * 1.25) },
  ];
  return (
    <View style={[styles.row, !last && styles.rowDivider, removed && styles.rowRemoved]} testID={`edit-row-${item.id}`}>
      <View style={styles.rowHead}>
        <FitText style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>
          {item.name}
        </FitText>
        {!removed ? (
          <TouchableOpacity onPress={onToggleOpen} style={[styles.gramsChip, { backgroundColor: chipOff }]} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`edit-grams-${item.id}`}>
            <Text style={[styles.gramsText, { color: colors.text }]}>{`${Math.round(grams)} g ▾`}</Text>
          </TouchableOpacity>
        ) : null}
        {!removed ? <Text style={[styles.rowKcal, { color: colors.text }]}>{kcal}</Text> : null}
        <TouchableOpacity onPress={onToggleRemoved} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={removed ? t('common.undo') : t('common.delete')} testID={`edit-remove-${item.id}`}>
          <Ionicons name={removed ? 'add-circle-outline' : 'close-circle-outline'} size={20} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>
      {!removed && open ? (
        <View style={styles.presetRow}>
          {presets.map((c) => {
            const on = grams === c.grams && !custom;
            return (
              <TouchableOpacity key={c.label} onPress={() => onGrams(c.grams)} style={[styles.chip, styles.presetChip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Text style={[styles.presetText, { color: on ? '#FFFFFF' : colors.text }]}>{`${c.label} · ${c.grams} g`}</Text>
              </TouchableOpacity>
            );
          })}
          <View style={[styles.customChip, styles.presetChip, { backgroundColor: custom ? chipOn : chipOff }]}>
            <TextInput value={custom} onChangeText={onCustom} keyboardType="numeric" placeholder={t('food.custom_grams')} placeholderTextColor={colors.textTertiary} style={[styles.customInput, styles.presetInput, { color: custom ? '#FFFFFF' : colors.text }]} accessibilityLabel={t('food.custom_grams')} testID={`edit-custom-${item.id}`} />
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layoutTokens.screenPaddingLarge, paddingVertical: spacing.md },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...textStyles.h3, flex: 1, fontWeight: '600', textAlign: 'center' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing['3xl'] },
  mealName: { ...textStyles.h3, fontWeight: '600', marginTop: spacing.sm },
  sectionTitle: { ...textStyles.body, fontSize: 15, fontWeight: '600', lineHeight: 20, marginBottom: spacing.sm, marginTop: spacing.base },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChips: { flexDirection: 'row', gap: spacing.sm },
  slotChip: { flex: 1, paddingHorizontal: spacing.sm, alignItems: 'center' },
  slotChipText: { ...textStyles.action },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center' },
  chipText: { ...textStyles.body, fontWeight: '600' },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  row: { paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowRemoved: { opacity: 0.4 },
  rowHead: { flexDirection: 'row', alignItems: 'center' },
  rowName: { ...textStyles.body, fontWeight: '600', flex: 1, minWidth: 0 },
  gramsChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.small, marginLeft: spacing.sm },
  gramsText: { ...textStyles.caption, fontWeight: '600' },
  rowKcal: { ...textStyles.body, fontWeight: '600', minWidth: 40, textAlign: 'right', marginLeft: spacing.sm },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.xs },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  customChip: { paddingHorizontal: spacing.base, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center', minWidth: 96 },
  // lineHeight dropped: inside a TextInput it seats the typed grams below the chip's centre on iOS.
  customInput: { ...textStyles.body, lineHeight: undefined, includeFontPadding: false, textAlignVertical: 'center', fontWeight: '600', paddingVertical: 0 },
  presetChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, minHeight: 30 },
  presetText: { ...textStyles.caption, fontWeight: '600' },
  presetInput: { fontSize: textStyles.caption.fontSize },
  preview: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  nutriCard: { borderRadius: borderRadius.extraLarge, marginTop: spacing.base },
  hint: { ...textStyles.caption, marginTop: spacing.sm, textAlign: 'center' },
  primary: { marginTop: spacing.lg },
  secondary: { marginTop: spacing.sm },
});
