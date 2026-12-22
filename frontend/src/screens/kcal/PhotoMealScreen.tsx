/**
 * Photo meal (A6, B5.5, Premium): camera or library → compress + signed upload →
 * analyze → "Your meal, estimated" preview (gram chips −25 % / estimate / +25 % /
 * custom, hollow dot for low confidence, source, a pencil to correct a doubtful row,
 * single total or a range) → Log meal with one Idempotency-Key per attempt →
 * Holo asks "Update fridge?" when an item maps to the fridge: No just logs,
 * Yes opens the Used Ingredients preview with what the meal took.
 *
 * The word "estimated" is always on screen (EU AI Act Art. 50). No number here
 * is computed by the app from the model; the server grounds and recomputes.
 *
 * S16 (`kcal_v2`): after capture the photo stays on screen with the plate
 * frame and "Looking closely…"; when the analysis returns, pins (name · ~g)
 * show for a moment, then `PhotoMealResult` renders the result with the
 * serving / slot chips, "Today after this", macros, the fridge toggle,
 * "Edit manually" and "Save as meal". The v1 preview stays for the flag off.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { FoodSearch } from '@/components/food/FoodSearch';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { holoAlert } from '@/store/useHoloPromptStore';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, layout as layoutTokens, spacing, textStyles } from '@/theme';
import { defaultSlot, localDate, parseGrams, SLOTS } from '@/kcal/helpers';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { fetchInventoryPreview } from '@/kcal/stockApi';
import { analyzePhoto, confirmPhotoMeal, previewTotals, uploadPhoto, type ConfirmItem, type PhotoPreview, type PreviewItem } from '@/kcal/photoApi';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { previewMacros, templateFromPreview } from '@/kcal/journal';
import type { Food, Meal, MealSlot, Portion, UserFood } from '@/kcal/types';
import type { UsedIngredientDraft } from '@/utils/usedIngredientDrafts';
import { WIDGET_ACTIONS } from '@/widgets/links';
import { isFeatureEnabled } from '@/services/featureFlags';
import { PhotoPins } from './PhotoPins';
import { PhotoMealResult } from './PhotoMealResult';
import { HoloGradeSpeak } from './MealNutrition';

type Step =
  | { kind: 'capture' }
  | { kind: 'busy'; label: 'uploading' | 'analyzing'; photoUri?: string }
  | { kind: 'pins'; preview: PhotoPreview; photoUri: string }
  | { kind: 'preview'; preview: PhotoPreview; photoUri: string }
  | { kind: 'pick'; idx: number };

/** How long the pins stay before the result (S16). */
export const PINS_DWELL_MS = 1400;

/** A replacement for a recognised row: a database match, or the user's own product (their per-100 g values). */
type Pick = { db_source: Food['db_source']; db_ref: string; name: string; kcal_100g: number | null } | { db_source: 'user'; per_100g: Omit<UserFood, 'name'>; name: string; kcal_100g: number };

export const PhotoMealScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'PhotoMeal'>>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const isFocused = useSafeIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const date = route.params?.date ?? localDate();
  const [slot, setSlot] = useState<MealSlot>(route.params?.slot ?? defaultSlot(new Date().getHours()));
  // A preview handed over from chat (the photo was analysed there) opens at the
  // result; otherwise the camera.
  const handedOver = route.params?.preview ? { preview: route.params.preview, photoUri: route.params.photoUri ?? '' } : null;
  const [step, setStep] = useState<Step>(() => (handedOver ? { kind: 'preview', ...handedOver } : { kind: 'capture' }));
  const [grams, setGrams] = useState<Record<number, number>>({});
  const [custom, setCustom] = useState<Record<number, string>>({});
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const [removed, setRemoved] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const keyRef = useRef<string | null>(null);
  const lastPreview = useRef<{ preview: PhotoPreview; photoUri: string } | null>(handedOver);
  const loadDay = useKcalStore((s) => s.loadDay);
  const kcalV2 = isFeatureEnabled('kcal_v2');
  const [portion, setPortion] = useState<Portion>(1);
  const [takeFromFridge, setTakeFromFridge] = useState(true);
  const todayDay = useKcalStore((s) => s.today);
  const goal = useKcalStore((s) => s.goal);
  const savedMeals = useKcalStore((s) => s.savedMeals);
  const loadSavedMeals = useKcalStore((s) => s.loadSavedMeals);
  const saveMealTemplate = useKcalStore((s) => s.saveMealTemplate);

  useEffect(() => {
    if (kcalV2 && savedMeals === null) void loadSavedMeals();
  }, [kcalV2, savedMeals, loadSavedMeals]);

  // S16: the pins dwell, then the result.
  useEffect(() => {
    if (step.kind !== 'pins') return;
    const { preview: pv, photoUri } = step;
    const handle = setTimeout(() => setStep({ kind: 'preview', preview: pv, photoUri }), PINS_DWELL_MS);
    return () => clearTimeout(handle);
  }, [step]);

  useEffect(() => {
    if (step.kind === 'capture' && permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [step.kind, permission, requestPermission]);

  const chipOn = colors.deepTurquoise;
  const chipOff = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';

  const fail = useCallback(
    (res: { reason: string; message?: string }) => {
      if (res.reason === 'not_food') holoAlert(t('photo.not_food'));
      else if (res.reason === 'limit') holoAlert(t('photo.limit'));
      else if (res.reason === 'consent') holoAlert(t('photo.consent'), undefined, [{ text: t('common.ok'), onPress: () => navigation.navigate('AIConsent') }]);
      else if (res.reason === 'locked') WIDGET_ACTIONS.seePlans(navigation, 'premium', 'kcal');
      else if (res.reason === 'expired') holoAlert(t('photo.expired'));
      else holoAlert(t('photo.failed'), t('error.provider'));
    },
    [navigation, t],
  );

  const run = useCallback(
    async (uri: string, size?: { width: number; height: number }) => {
      setStep({ kind: 'busy', label: 'uploading', photoUri: uri });
      const up = await uploadPhoto(uri, size);
      if (!up.ok) {
        setStep({ kind: 'capture' });
        fail(up);
        return;
      }
      setStep({ kind: 'busy', label: 'analyzing', photoUri: uri });
      const res = await analyzePhoto(up.data.path, { includeFamily: useFamilyStore.getState().showFamilyItems });
      if (!res.ok) {
        setStep({ kind: 'capture' });
        fail(res);
        return;
      }
      setGrams({});
      setCustom({});
      setPicks({});
      setRemoved({});
      keyRef.current = makeIdempotencyKey();
      lastPreview.current = { preview: res.data, photoUri: uri };
      setPortion(1);
      setTakeFromFridge(true);
      setStep(kcalV2 ? { kind: 'pins', preview: res.data, photoUri: uri } : { kind: 'preview', preview: res.data, photoUri: uri });
    },
    [fail, kcalV2],
  );

  const takePhoto = useCallback(async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, base64: false });
      if (photo?.uri) await run(photo.uri, { width: photo.width, height: photo.height });
    } catch {
      holoAlert(t('photo.failed'));
    }
  }, [run, t]);

  const pickFromLibrary = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: false, quality: 0.9 });
    if (!result.canceled && result.assets[0]) {
      const a = result.assets[0];
      await run(a.uri, { width: a.width, height: a.height });
    }
  }, [run]);

  const preview = step.kind === 'preview' ? step.preview : null;
  const totals = useMemo(() => (preview ? previewTotals(preview.items.filter((i) => !removed[i.idx] && (i.db_source !== 'unmatched' || picks[i.idx])).map((i) => (picks[i.idx] && picks[i.idx].kcal_100g != null ? { ...i, db_source: picks[i.idx].db_source, kcal: ((picks[i.idx].kcal_100g ?? 0) * i.grams) / 100 } : i)), grams) : null), [preview, grams, picks, removed]);

  const unmatchedLeft = preview ? preview.items.some((i) => !removed[i.idx] && i.db_source === 'unmatched' && !picks[i.idx]) : false;
  /** A row still unmatched after the everyday-food lookup is left out of the meal; it never blocks Log meal. */
  const counted = useCallback((i: PreviewItem) => !removed[i.idx] && (i.db_source !== 'unmatched' || !!picks[i.idx]), [removed, picks]);
  const anyLeft = preview ? preview.items.some(counted) : false;

  /**
   * Back to the day after logging. `popTo` returns to the Kcal page already in
   * the stack (navigation v7's `navigate` would push a second one, so Back then
   * walked through the result and the camera before reaching it); when the
   * photo was opened from elsewhere, e.g. chat, it opens the day in its place.
   */
  const backToDay = useCallback(() => navigation.popTo('KcalDay', { date }), [navigation, date]);

  /**
   * Rows for the Used Ingredients preview. The server proposes a decrement in
   * the fridge item's own unit when the units line up; when they do not (the
   * photo gives grams, the fridge holds "pcs") it returns the row without a
   * number, so the meal item's grams go through instead and the preview brings
   * them into the stored unit the same way a recipe does. Nothing is written
   * until the user confirms there.
   */
  const openUsedIngredients = useCallback(
    async (meal: Meal) => {
      const res = await fetchInventoryPreview(meal.id);
      const byId = new Map(res.ok ? res.data.map((r) => [r.inventory_item_id, r]) : []);
      const drafts: UsedIngredientDraft[] = [];
      const proposed = new Set<string>();
      for (const it of meal.items) {
        const id = it.inventory_item_id;
        if (!id) continue;
        const row = byId.get(id);
        if (row && !(row.current > 0)) continue;
        if (row && row.decrement != null && row.decrement > 0) {
          if (proposed.has(id)) continue;
          proposed.add(id);
          drafts.push({ name: row.name, inventoryItemId: id, amount: Math.min(row.decrement, row.current), unit: row.unit });
        } else if (it.grams > 0) {
          drafts.push({ name: row?.name ?? it.name, inventoryItemId: id, amount: it.grams, unit: 'g' });
        }
      }
      if (drafts.length === 0) {
        holoAlert(t('updateInventory.mealNothing'));
        backToDay();
        return;
      }
      // Used Ingredients finds a family member's item by id among the loaded family items, once, when it opens.
      const family = useFamilyStore.getState();
      if (family.showFamilyItems) await family.fetchFamilyInventory().catch(() => undefined);
      navigation.navigate('UsedIngredients', { drafts, mealId: meal.id, doneRoute: { name: 'KcalDay', params: { date } } });
    },
    [backToDay, date, navigation, t],
  );

  const askFridgeUpdate = useCallback(
    (meal: Meal) => {
      holoAlert(t('fridge.update_title'), t('updateInventory.askBody'), [
        { text: t('common.no'), style: 'cancel', onPress: backToDay },
        { text: t('common.yes'), onPress: () => void openUsedIngredients(meal) },
      ]);
    },
    [backToDay, openUsedIngredients, t],
  );

  const confirm = useCallback(async () => {
    if (!preview || saving || !anyLeft) return;
    setSaving(true);
    const key = keyRef.current ?? makeIdempotencyKey();
    keyRef.current = key;
    const scale = kcalV2 ? portion : 1;
    const items: ConfirmItem[] = preview.items
      .filter(counted)
      .map((i) => {
        const p = picks[i.idx];
        const g = Math.round((grams[i.idx] ?? i.grams) * scale * 10) / 10;
        const fridge = kcalV2 && !takeFromFridge ? { inventory_item_id: null } : {};
        if (p?.db_source === 'user') return { idx: i.idx, grams: g, db_source: 'user', name: p.name, per_100g: p.per_100g, ...fridge };
        return { idx: i.idx, grams: g, ...(p ? { db_source: p.db_source, db_ref: p.db_ref } : {}), ...fridge };
      });
    const res = await confirmPhotoMeal({ preview_id: preview.preview_id, slot, items }, key);
    setSaving(false);
    if (!res.ok) {
      if (res.reason === 'invalid' || res.reason === 'not_found' || res.reason === 'expired') keyRef.current = null;
      if (res.reason === 'expired') setStep({ kind: 'capture' });
      fail(res);
      return;
    }
    void loadDay(date);
    if (res.data.offer_fridge_update && (!kcalV2 || takeFromFridge)) askFridgeUpdate(res.data.meal);
    else backToDay();
  }, [preview, saving, anyLeft, counted, picks, grams, slot, fail, loadDay, date, kcalV2, portion, takeFromFridge, askFridgeUpdate, backToDay]);

  // S16: a reusable template from the rows that have a database match.
  const saveAsMeal = useCallback(
    async (name: string): Promise<boolean> => {
      if (!preview) return false;
      const items = templateFromPreview(
        preview.items.map((i) => {
          const p = picks[i.idx];
          // An own product has no database reference, so a template cannot re-ground it; the row keeps its original match.
          return p && p.db_source !== 'user' ? { ...i, db_source: p.db_source, db_ref: p.db_ref } : i;
        }).filter((i) => !removed[i.idx]),
        grams,
        (i) => preview.items.filter((it) => !removed[it.idx])[i]?.idx ?? i,
      );
      if (items.length === 0) return false;
      const res = await saveMealTemplate({ name, items });
      if (res.ok) {
        holoAlert(t('photo.saved_ok'));
        return true;
      }
      holoAlert(res.reason === 'unavailable' ? t('kcal.saved_unavailable') : t('photo.save_failed'));
      return false;
    },
    [preview, picks, removed, grams, saveMealTemplate, t],
  );

  const onPicked = useCallback(
    (idx: number, food: Food) => {
      setPicks((p) => ({ ...p, [idx]: { db_source: food.db_source, db_ref: food.db_ref, name: food.name, kcal_100g: food.kcal_100g } }));
      const last = lastPreview.current;
      if (last) setStep({ kind: 'preview', preview: last.preview, photoUri: last.photoUri });
    },
    [],
  );

  /** The user's own product replaces the row; its per-100 g values travel to the server with confirm. */
  const onOwnPicked = useCallback((idx: number, food: UserFood) => {
    const { name, ...per_100g } = food;
    setPicks((p) => ({ ...p, [idx]: { db_source: 'user', per_100g, name, kcal_100g: food.kcal_100g } }));
    const last = lastPreview.current;
    if (last) setStep({ kind: 'preview', preview: last.preview, photoUri: last.photoUri });
  }, []);

  const backToPreview = useCallback(() => {
    const last = lastPreview.current;
    if (last) setStep({ kind: 'preview', preview: last.preview, photoUri: last.photoUri });
  }, []);

  const header = (title: string, onBack: () => void, right?: React.ReactNode) => (
    <View style={styles.header}>
      <TouchableOpacity onPress={onBack} style={styles.headerButton} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
        <Ionicons name="chevron-back" size={24} color={colors.text} />
      </TouchableOpacity>
      <Text style={[styles.headerTitle, { color: colors.text }]}>{title}</Text>
      {right ?? <View style={styles.headerButton} />}
    </View>
  );

  // ---- pick a match ---------------------------------------------------------
  if (step.kind === 'pick') {
    const item = lastPreview.current?.preview.items.find((i) => i.idx === step.idx);
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container} edges={['top']}>
          {header(item?.name ?? t('meal.pick_match'), backToPreview)}
          <View style={styles.content}>
            {/* Holo's guess is typed in already, so its matches and kcal show at once; the person edits it only when it is wrong.
                The search covers the food database, FatSecret and the catalog; the barcode button resolves through Open Food Facts;
                "Add your own product" takes the user's own per-100 g values. */}
            <FoodSearch mode="fridge" initialQuery={item?.name} onSelect={(food) => onPicked(step.idx, food)} onCreateOwn={(food) => onOwnPicked(step.idx, food)} />
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  // ---- capture --------------------------------------------------------------
  if (step.kind === 'capture' || step.kind === 'busy' || step.kind === 'pins') {
    const busy = step.kind !== 'capture';
    const canUseCamera = Platform.OS !== 'web' && permission?.granted && isFocused && !busy;
    const pinsUri = step.kind === 'pins' ? step.photoUri : step.kind === 'busy' ? step.photoUri : undefined;
    const showPins = kcalV2 && busy && !!pinsUri;
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container} edges={['top']}>
          {header(t('kcal.from_photo'), () => navigation.goBack())}
          <View style={styles.cameraBox}>
            {canUseCamera ? <CameraView ref={cameraRef} style={styles.camera} facing="back" /> : <View style={[styles.camera, styles.cameraPlaceholder]}>{busy && !showPins ? <ActivityIndicator color={colors.deepTurquoise} /> : !busy ? <Ionicons name="camera-outline" size={40} color={colors.textTertiary} /> : null}</View>}
            {showPins ? <PhotoPins photoUri={pinsUri!} items={step.kind === 'pins' ? step.preview.items : null} phase={step.kind === 'pins' ? 'found' : 'looking'} /> : null}
            {busy && !showPins && step.kind === 'busy' ? <Text style={[styles.busyText, { color: colors.textSecondary }]}>{t(step.label === 'uploading' ? 'photo.uploading' : 'photo.analyzing')}</Text> : null}
            {!busy && permission && !permission.granted ? <Text style={[styles.busyText, { color: colors.textSecondary }]}>{t('photo.permission')}</Text> : null}
          </View>
          <View style={styles.captureBar}>
            <TouchableOpacity onPress={pickFromLibrary} disabled={busy} style={styles.libraryButton} accessibilityRole="button" accessibilityLabel={t('photo.library')} testID="photo-library">
              <Ionicons name="images-outline" size={26} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={takePhoto} disabled={!canUseCamera} style={[styles.shutter, { borderColor: colors.deepTurquoise, opacity: canUseCamera ? 1 : 0.4 }]} accessibilityRole="button" accessibilityLabel={t('photo.shutter')} testID="photo-shutter">
              <View style={[styles.shutterInner, { backgroundColor: colors.deepTurquoise }]} />
            </TouchableOpacity>
            <View style={styles.libraryButton} />
          </View>
          <Text style={[styles.estimateNote, { color: colors.textTertiary }]}>{t('photo.capture_note')}</Text>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  // ---- result v2 (S16) -------------------------------------------------------
  if (kcalV2) {
    const fridgeNames = step.preview.items.filter((i) => !removed[i.idx] && i.inventory_item_id).map((i) => i.name);
    const todayKcal = todayDay && todayDay.date === date ? todayDay.totals.kcal : 0;
    const target = (todayDay && todayDay.date === date ? todayDay.target : null) ?? goal?.kcal_target ?? null;
    const resultMacros = previewMacros(step.preview.items, grams, removed, portion);
    const resultKcal = Math.round((totals?.kcal ?? 0) * portion);
    const resultGrams = step.preview.items.filter((i) => !removed[i.idx]).reduce((sum, i) => sum + (grams[i.idx] ?? i.grams), 0) * portion;
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container} edges={['top']}>
          {header(
            t('photo.result_title'),
            () => setStep({ kind: 'capture' }),
            <HoloGradeSpeak input={{ kcal: resultKcal, ...resultMacros, grams: resultGrams }} slot={slot} />,
          )}
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <PhotoMealResult
              preview={step.preview}
              photoUri={step.photoUri}
              slot={slot}
              onSlot={setSlot}
              portion={portion}
              onPortion={setPortion}
              grams={grams}
              onGrams={(idx, g) => setGrams((m) => ({ ...m, [idx]: g }))}
              picks={picks}
              removed={removed}
              onToggleRemoved={(idx) => setRemoved((r) => ({ ...r, [idx]: !r[idx] }))}
              onPick={(idx) => setStep({ kind: 'pick', idx })}
              totals={totals}
              todayKcal={todayKcal}
              target={target}
              fridgeToggle={{ visible: fridgeNames.length > 0, on: takeFromFridge, onChange: setTakeFromFridge, names: fridgeNames }}
              unmatchedLeft={unmatchedLeft}
              anyLeft={anyLeft}
              saving={saving}
              onLog={confirm}
              onRetake={() => setStep({ kind: 'capture' })}
              onSaveAsMeal={savedMeals === 'unavailable' ? null : saveAsMeal}
            />
          </ScrollView>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  // ---- preview (v1) -----------------------------------------------------------
  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        {header(t('meal.preview_title'), () => setStep({ kind: 'capture' }))}
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Image source={{ uri: step.photoUri }} style={styles.thumb} accessibilityIgnoresInvertColors />

          <View style={styles.slotRow}>
            {SLOTS.map((s) => {
              const on = s === slot;
              return (
                <TouchableOpacity key={s} onPress={() => setSlot(s)} style={[styles.chip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{t(`kcal.slot.${s}`)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Card style={styles.listCard} padding={0}>
            {step.preview.items.map((item, index) => (
              <PreviewRow
                key={item.idx}
                item={item}
                last={index === step.preview.items.length - 1}
                grams={grams[item.idx] ?? item.grams}
                custom={custom[item.idx] ?? ''}
                pick={picks[item.idx]}
                removed={!!removed[item.idx]}
                chipOn={chipOn}
                chipOff={chipOff}
                onGrams={(g) => {
                  setCustom((c) => ({ ...c, [item.idx]: '' }));
                  setGrams((m) => ({ ...m, [item.idx]: g }));
                }}
                onCustom={(txt) => {
                  setCustom((c) => ({ ...c, [item.idx]: txt }));
                  const g = parseGrams(txt);
                  if (g) setGrams((m) => ({ ...m, [item.idx]: g }));
                }}
                onPick={() => setStep({ kind: 'pick', idx: item.idx })}
                onToggleRemoved={() => setRemoved((r) => ({ ...r, [item.idx]: !r[item.idx] }))}
              />
            ))}
          </Card>

          <Card style={styles.totalCard}>
            <Text style={[styles.total, { color: colors.text }]}>
              {totals && totals.low != null && totals.high != null ? t('kcal.range', { low: totals.low, high: totals.high }) : `${totals?.kcal ?? 0} kcal`}
            </Text>
            <Text style={[styles.estimate, { color: colors.textSecondary }]}>{t('kcal.estimate')}</Text>
            {unmatchedLeft ? <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('photo.unmatched_left_out')}</Text> : null}
          </Card>

          <Button title={t('kcal.log')} onPress={confirm} loading={saving} disabled={saving || !anyLeft} style={styles.primary} />
          <Button title={t('photo.retake')} variant="secondary" onPress={() => setStep({ kind: 'capture' })} disabled={saving} style={styles.secondary} />
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const PreviewRow: React.FC<{
  item: PreviewItem;
  last: boolean;
  grams: number;
  custom: string;
  pick?: Pick;
  removed: boolean;
  chipOn: string;
  chipOff: string;
  onGrams: (g: number) => void;
  onCustom: (txt: string) => void;
  onPick: () => void;
  onToggleRemoved: () => void;
}> = ({ item, last, grams, custom, pick, removed, chipOn, chipOff, onGrams, onCustom, onPick, onToggleRemoved }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const unmatched = item.db_source === 'unmatched' && !pick;
  const estimate = !!item.estimate && !pick;
  const source = pick ? pick.db_source : item.db_source;
  const kcal = pick && pick.kcal_100g != null ? Math.round((pick.kcal_100g * grams) / 100) : item.grams > 0 ? Math.round((item.kcal * grams) / item.grams) : 0;
  const chips: { label: string; grams: number }[] = [
    { label: '−25 %', grams: item.presets[0] },
    { label: t('photo.estimate_chip'), grams: item.presets[1] },
    { label: '+25 %', grams: item.presets[2] },
  ];
  return (
    <View style={[styles.row, !last && styles.rowDivider, removed && styles.rowRemoved]}>
      <View style={styles.rowHead}>
        <View style={[styles.dot, { borderColor: colors.deepTurquoise, backgroundColor: item.confidence === 'low' ? 'transparent' : colors.deepTurquoise }]} accessibilityLabel={t(`photo.confidence.${item.confidence}`)} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
              {item.name}
            </Text>
            {!removed && (unmatched || item.confidence === 'low') ? (
              <TouchableOpacity onPress={onPick} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={t('common.edit')} style={styles.editIcon} testID={`photo-edit-${item.idx}`}>
                <Ionicons name="pencil" size={14} color={colors.textTertiary} />
              </TouchableOpacity>
            ) : null}
          </View>
          <Text
            style={[styles.rowMeta, { color: colors.textTertiary }]}
            numberOfLines={1}
            onPress={estimate ? onPick : undefined}
            accessibilityRole={estimate ? 'button' : undefined}
            accessibilityHint={estimate ? t('meal.pick_match') : undefined}
            testID={`photo-meta-${item.idx}`}
          >
            {unmatched
              ? t('photo.unmatched')
              : estimate
                ? `${item.db_source === 'ai' ? t('photo.estimate_ai') : item.food_name ?? ''} · ${t('photo.estimate_kcal', { count: kcal })}`
                : `${pick?.name ?? item.food_name ?? ''} · ${source === 'user' ? `${t('food.own_values')} · ` : ''}${kcal} kcal`}
          </Text>
        </View>
        <TouchableOpacity onPress={onToggleRemoved} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={removed ? t('common.undo') : t('common.delete')} testID={`photo-remove-${item.idx}`}>
          <Ionicons name={removed ? 'add-circle-outline' : 'close-circle-outline'} size={20} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>
      {!removed ? (
        unmatched ? null : (
          <View style={styles.chipRow}>
            {chips.map((c) => {
              const on = grams === c.grams && !custom;
              return (
                <TouchableOpacity key={c.label} onPress={() => onGrams(c.grams)} style={[styles.chip, { backgroundColor: on ? chipOn : chipOff }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{`${c.label} · ${c.grams} g`}</Text>
                </TouchableOpacity>
              );
            })}
            <View style={[styles.customChip, { backgroundColor: custom ? chipOn : chipOff }]}>
              <TextInput value={custom} onChangeText={onCustom} keyboardType="numeric" placeholder={t('food.custom_grams')} placeholderTextColor={colors.textTertiary} style={[styles.customInput, { color: custom ? '#FFFFFF' : colors.text }]} accessibilityLabel={t('food.custom_grams')} />
            </View>
          </View>
        )
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layoutTokens.screenPaddingLarge, paddingVertical: spacing.md },
  headerButton: { minWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...textStyles.h3, flex: 1, fontWeight: '600', textAlign: 'center' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing['3xl'], flexGrow: 1 },
  cameraBox: { flex: 1, marginHorizontal: layoutTokens.screenPaddingLarge, borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  camera: { flex: 1 },
  cameraPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  busyText: { ...textStyles.body, textAlign: 'center', position: 'absolute', left: 0, right: 0, bottom: spacing.lg },
  captureBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing['2xl'], paddingVertical: spacing.lg },
  libraryButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 72, height: 72, borderRadius: borderRadius.round, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 56, height: 56, borderRadius: borderRadius.round },
  estimateNote: { ...textStyles.caption, textAlign: 'center', paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing.lg },
  thumb: { width: '100%', aspectRatio: 4 / 3, borderRadius: borderRadius.large, marginBottom: spacing.md },
  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center' },
  chipText: { ...textStyles.body, fontWeight: '600' },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden' },
  row: { paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowRemoved: { opacity: 0.4 },
  rowHead: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: borderRadius.round, borderWidth: 2, marginRight: spacing.md },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center' },
  rowName: { ...textStyles.body, fontWeight: '600', flexShrink: 1 },
  editIcon: { marginLeft: spacing.sm },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  customChip: { paddingHorizontal: spacing.base, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center', minWidth: 96 },
  customInput: { ...textStyles.body, fontWeight: '600', paddingVertical: 0 },
  totalCard: { borderRadius: borderRadius.extraLarge, alignItems: 'center', marginTop: spacing.base },
  total: { ...textStyles.h2, fontWeight: '700' },
  estimate: { ...textStyles.caption, marginTop: spacing.xs },
  hint: { ...textStyles.caption, marginTop: spacing.sm, textAlign: 'center' },
  primary: { marginTop: spacing.base },
  secondary: { marginTop: spacing.sm },
});
