/**
 * FoodSearch (Holo upgrade B5.4): one database-grounded food search with two
 * modes.
 *   fridge — name + brand rows, `onSelect(food)`; no grams, no storage here
 *            (the caller owns what happens after the pick).
 *   meal   — adds the grams step: presets 50/100/150/200 plus the product's
 *            own serving when known, a custom field, and a kcal preview;
 *            `onSelect(food, grams)`.
 * Typed search goes through `/api/foods/search` (debounce 350 ms, at least
 * three characters, never Open Food Facts search): FatSecret, or the
 * ingredient catalog (USDA values) when FatSecret is unavailable. The barcode button
 * opens the same expo-camera viewfinder Add Item uses and resolves the GTIN
 * through `/api/foods/barcode/:gtin` (Open Food Facts first, FatSecret second).
 * Attribution lines are shown as the providers require.
 *
 * Nutrition shown here is a preview from per-100 g database values; the server
 * recomputes everything when the meal is saved.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SearchField } from '@/components/ui/SearchField';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { borderRadius, spacing, textStyles } from '@/theme';
import { gramPresets, parseGrams, parsePer100, previewKcal } from '@/kcal/helpers';
import { lookupBarcode, searchFoods } from '@/kcal/mealsApi';
import type { Food, UserFood } from '@/kcal/types';

export const SEARCH_DEBOUNCE_MS = 350;
export const MIN_QUERY_LENGTH = 3;

interface FoodSearchProps {
  mode: 'fridge' | 'meal';
  onSelect: (food: Food, grams?: number) => void;
  /**
   * Meal mode: when given, an "Add your own product" link (the same one the
   * fridge's manual add shows) opens a per-100 g form; the product then goes
   * through the grams picker and arrives here.
   */
  onCreate?: (food: UserFood, grams: number) => void;
  /**
   * Fridge mode: when given, the same "Add your own product" link opens the
   * per-100 g form and the product arrives here without a grams step (the
   * caller already has the grams, e.g. a photo row being replaced).
   */
  onCreateOwn?: (food: UserFood) => void;
  /** Shown while the user confirms grams (meal mode). */
  confirmLabel?: string;
  busy?: boolean;
  autoFocus?: boolean;
  /** Starts with this typed in and searched, so the caller's own guess shows first and can be edited. */
  initialQuery?: string;
}

type SearchState = { status: 'idle' } | { status: 'loading' } | { status: 'results'; items: Food[]; attribution: string } | { status: 'error'; reason: 'provider' | 'network' | 'rate_limited' | 'server' | 'locked' | 'unavailable' };

export const FoodSearch: React.FC<FoodSearchProps> = ({ mode, onSelect, onCreate, onCreateOwn, confirmLabel, busy = false, autoFocus = true, initialQuery }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';

  const [query, setQuery] = useState(initialQuery ?? '');
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const [picked, setPicked] = useState<Food | null>(null);
  const [creating, setCreating] = useState(false);
  const [own, setOwn] = useState<UserFood | null>(null);
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const requestSeq = useRef(0);
  const lastScanAt = useRef(0);

  // Debounced typed search (350 ms, ≥3 chars). Out-of-order responses are dropped.
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH) {
      setSearch({ status: 'idle' });
      return;
    }
    const seq = ++requestSeq.current;
    setSearch({ status: 'loading' });
    const handle = setTimeout(async () => {
      const res = await searchFoods(q, mode, i18n.language);
      if (seq !== requestSeq.current) return;
      if (res.ok) setSearch({ status: 'results', items: res.data.items, attribution: res.data.attribution });
      else setSearch({ status: 'error', reason: res.reason === 'invalid' || res.reason === 'not_found' ? 'server' : res.reason });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, mode, i18n.language]);

  const openScanner = useCallback(async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle'), t('inventory.camera.barcodeOnlyMobile'));
      return;
    }
    if (!permission?.granted) {
      const next = await requestPermission();
      if (!next.granted) return;
    }
    Keyboard.dismiss();
    setScanning(true);
  }, [permission, requestPermission, t]);

  const onBarcode = useCallback(
    async ({ data }: { data: string }) => {
      const now = Date.now();
      if (now - lastScanAt.current < 1000) return;
      lastScanAt.current = now;
      setScanning(false);
      setSearch({ status: 'loading' });
      const res = await lookupBarcode(data);
      if (res.ok) {
        setSearch({ status: 'results', items: [res.data.food], attribution: res.data.attribution });
        if (mode === 'meal') setPicked(res.data.food);
        else onSelect(res.data.food);
      } else if (res.reason === 'not_found') {
        setSearch({ status: 'results', items: [], attribution: '' });
      } else {
        setSearch({ status: 'error', reason: res.reason === 'invalid' ? 'server' : res.reason });
      }
    },
    [mode, onSelect],
  );

  const pick = useCallback(
    (food: Food) => {
      if (mode === 'fridge') {
        onSelect(food);
        return;
      }
      Keyboard.dismiss();
      setPicked(food);
    },
    [mode, onSelect],
  );

  const rowSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';

  if (scanning) {
    return (
      <View style={styles.cameraContainer}>
        <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }} onBarcodeScanned={onBarcode} />
        <TouchableOpacity style={styles.cameraClose} onPress={() => setScanning(false)} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
          <Ionicons name="close" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    );
  }

  if (picked && mode === 'meal') {
    return <GramsPicker food={picked} busy={busy} confirmLabel={confirmLabel ?? t('kcal.log')} onBack={() => setPicked(null)} onConfirm={(grams) => onSelect(picked, grams)} />;
  }

  if (own && mode === 'meal' && onCreate) {
    const asFood: GramsFood = { ...own, brand: null, serving_g: null, serving_label: null };
    return <GramsPicker food={asFood} attribution={t('food.own_values')} busy={busy} confirmLabel={confirmLabel ?? t('kcal.log')} onBack={() => setOwn(null)} onConfirm={(grams) => onCreate(own, grams)} />;
  }

  if (creating && mode === 'meal' && onCreate) {
    return (
      <OwnProductForm
        initialName={query.trim()}
        onBack={() => setCreating(false)}
        onContinue={(food) => {
          Keyboard.dismiss();
          setCreating(false);
          setOwn(food);
        }}
      />
    );
  }

  // Fridge mode: the own product goes straight back to the caller, no grams step.
  if (creating && mode === 'fridge' && onCreateOwn) {
    return (
      <OwnProductForm
        initialName={query.trim()}
        onBack={() => setCreating(false)}
        onContinue={(food) => {
          Keyboard.dismiss();
          setCreating(false);
          onCreateOwn(food);
        }}
      />
    );
  }

  const createLink =
    (mode === 'meal' && onCreate) || (mode === 'fridge' && onCreateOwn) ? (
      <TouchableOpacity onPress={() => setCreating(true)} style={styles.createRow} accessibilityRole="button" testID="food-search-create">
        <Ionicons name="add-circle-outline" size={20} color={colors.deepTurquoise} />
        <Text style={[styles.createText, { color: colors.deepTurquoise }]}>{t('food.add_own')}</Text>
      </TouchableOpacity>
    ) : null;

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <SearchField value={query} onChangeText={setQuery} onClear={() => setQuery('')} placeholder={t('food.search_placeholder')} autoFocus={autoFocus} style={styles.searchField} />
        <TouchableOpacity onPress={openScanner} style={[styles.scanButton, { backgroundColor: rowSurface }]} accessibilityRole="button" accessibilityLabel={t('food.scan_barcode')} testID="food-search-scan">
          <Ionicons name="barcode-outline" size={22} color={colors.deepTurquoise} />
        </TouchableOpacity>
      </View>

      {search.status === 'idle' ? <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('food.type_more', { count: MIN_QUERY_LENGTH })}</Text> : null}
      {search.status === 'loading' ? <ActivityIndicator style={styles.spinner} color={colors.deepTurquoise} /> : null}
      {search.status === 'error' ? (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>{search.reason === 'rate_limited' || search.reason === 'provider' ? t('error.provider') : t('food.search_failed')}</Text>
      ) : null}

      {search.status === 'results' ? (
        search.items.length === 0 ? (
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('food.no_results')}</Text>
        ) : (
          <Card style={styles.listCard} padding={0}>
            {search.items.map((food, index) => (
              <TouchableOpacity
                key={`${food.db_source}:${food.db_ref}`}
                style={[styles.row, index < search.items.length - 1 && styles.rowDivider]}
                onPress={() => pick(food)}
                accessibilityRole="button"
                testID={`food-row-${index}`}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                    {food.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
                    {[food.brand, food.kcal_100g != null ? t('food.kcal_per_100', { count: Math.round(food.kcal_100g) }) : null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            ))}
          </Card>
        )
      ) : null}

      {createLink}
    </View>
  );
};

// ─── Own product form ────────────────────────────────────────────────────────

const PER100_FIELDS: { key: keyof Omit<UserFood, 'name'>; labelKey: string; max: number }[] = [
  { key: 'kcal_100g', labelKey: 'food.own_kcal', max: 900 },
  { key: 'protein_100g', labelKey: 'food.own_protein', max: 100 },
  { key: 'carbs_100g', labelKey: 'food.own_carbs', max: 100 },
  { key: 'fat_100g', labelKey: 'food.own_fat', max: 100 },
];

/** Name plus per-100 g values; kcal is required, macros default to 0. Values are the user's, never a model's. */
const OwnProductForm: React.FC<{ initialName: string; onBack: () => void; onContinue: (food: UserFood) => void }> = ({ initialName, onBack, onContinue }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const fieldSurface = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const [name, setName] = useState(initialName);
  const [values, setValues] = useState<Record<keyof Omit<UserFood, 'name'>, string>>({ kcal_100g: '', protein_100g: '', carbs_100g: '', fat_100g: '' });

  const parsed = PER100_FIELDS.map((f) => [f.key, parsePer100(values[f.key], f.max)] as const);
  const trimmedName = name.trim();
  const valid = trimmedName.length > 0 && values.kcal_100g.trim() !== '' && parsed.every(([, v]) => v != null);

  const submit = () => {
    if (!valid) return;
    const food = { name: trimmedName } as UserFood;
    for (const [key, v] of parsed) food[key] = v ?? 0;
    onContinue(food);
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={onBack} style={styles.backRow} accessibilityRole="button" accessibilityLabel={t('common.back')}>
        <Ionicons name="chevron-back" size={20} color={colors.deepTurquoise} />
        <Text style={[styles.backText, { color: colors.deepTurquoise }]}>{t('food.back_to_search')}</Text>
      </TouchableOpacity>
      <Text style={[styles.pickedName, { color: colors.text }]}>{t('food.add_own')}</Text>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('food.own_name')}</Text>
      <View style={[styles.customRow, { backgroundColor: fieldSurface }]}>
        <TextInput style={[styles.customInput, { color: colors.text }]} value={name} onChangeText={setName} placeholder={t('food.own_name_placeholder')} placeholderTextColor={colors.textTertiary} autoFocus={initialName === ''} returnKeyType="next" testID="own-name" />
      </View>

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('food.own_per_100')}</Text>
      {PER100_FIELDS.map((f) => {
        const bad = parsePer100(values[f.key], f.max) == null;
        return (
          <View key={f.key} style={[styles.customRow, { backgroundColor: fieldSurface }]}>
            <Text style={[styles.unit, { color: colors.textSecondary }]}>{t(f.labelKey)}</Text>
            <TextInput
              style={[styles.customInput, styles.ownInput, { color: bad ? colors.critical : colors.text }]}
              value={values[f.key]}
              onChangeText={(text) => setValues((v) => ({ ...v, [f.key]: text }))}
              keyboardType="decimal-pad"
              placeholder={f.key === 'kcal_100g' ? t('food.own_required') : '0'}
              placeholderTextColor={colors.textTertiary}
              autoFocus={f.key === 'kcal_100g' && initialName !== ''}
              testID={`own-${f.key}`}
            />
            <Text style={[styles.unit, { color: colors.textSecondary }]}>{f.key === 'kcal_100g' ? 'kcal' : 'g'}</Text>
          </View>
        );
      })}

      <Button title={t('common.continue')} onPress={submit} disabled={!valid} style={styles.confirm} />
    </View>
  );
};

// ─── Grams picker ────────────────────────────────────────────────────────────

type GramsFood = Pick<Food, 'name' | 'brand' | 'kcal_100g' | 'serving_g' | 'serving_label'> & { db_source?: Food['db_source'] };

const GramsPicker: React.FC<{ food: GramsFood; attribution?: string; busy: boolean; confirmLabel: string; onBack: () => void; onConfirm: (grams: number) => void }> = ({ food, attribution: attributionOverride, busy, confirmLabel, onBack, onConfirm }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const presets = useMemo(() => gramPresets(food), [food]);
  const [grams, setGrams] = useState<number>(food.serving_g && food.serving_g > 0 ? Math.round(food.serving_g) : 100);
  const [custom, setCustom] = useState('');

  const kcal = previewKcal(food, grams);
  const chipOn = colors.deepTurquoise;
  const chipOff = isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const attribution = attributionOverride ?? null;

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={onBack} style={styles.backRow} accessibilityRole="button" accessibilityLabel={t('common.back')}>
        <Ionicons name="chevron-back" size={20} color={colors.deepTurquoise} />
        <Text style={[styles.backText, { color: colors.deepTurquoise }]}>{t('food.change_product')}</Text>
      </TouchableOpacity>
      <FitText style={[styles.pickedName, { color: colors.text }]} numberOfLines={2}>
        {food.name}
      </FitText>
      {food.brand ? <Text style={[styles.rowMeta, { color: colors.textTertiary }]}>{food.brand}</Text> : null}

      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('food.how_much')}</Text>
      <View style={styles.chips}>
        {presets.map((p) => {
          const on = grams === p.grams && custom === '';
          return (
            <TouchableOpacity
              key={p.grams}
              onPress={() => {
                setCustom('');
                setGrams(p.grams);
              }}
              style={[styles.chip, { backgroundColor: on ? chipOn : chipOff }]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              testID={`grams-${p.grams}`}
            >
              <Text style={[styles.chipText, { color: on ? '#FFFFFF' : colors.text }]}>{p.label ? `${p.label} · ${p.grams} g` : `${p.grams} g`}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={[styles.customRow, { backgroundColor: chipOff }]}>
        <TextInput
          style={[styles.customInput, { color: colors.text }]}
          value={custom}
          onChangeText={(text) => {
            setCustom(text);
            const parsed = parseGrams(text);
            if (parsed != null) setGrams(parsed);
          }}
          keyboardType="decimal-pad"
          placeholder={t('food.custom_grams')}
          placeholderTextColor={colors.textTertiary}
          testID="grams-custom"
        />
        <Text style={[styles.unit, { color: colors.textSecondary }]}>g</Text>
      </View>

      <Text style={[styles.preview, { color: colors.text }]}>{kcal != null ? t('food.preview_kcal', { count: kcal }) : t('kcal.estimate')}</Text>
      {attribution ? <Text style={[styles.attribution, { color: colors.textTertiary }]}>{attribution}</Text> : null}

      <Button title={confirmLabel} onPress={() => onConfirm(grams)} disabled={busy || !(grams > 0) || (custom !== '' && parseGrams(custom) == null)} loading={busy} style={styles.confirm} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%' },
  searchRow: { flexDirection: 'row', alignItems: 'center' },
  searchField: { flex: 1 },
  scanButton: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
  hint: { ...textStyles.caption, marginTop: spacing.md, textAlign: 'center' },
  spinner: { marginTop: spacing.lg },
  listCard: { borderRadius: borderRadius.extraLarge, overflow: 'hidden', marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.base, paddingVertical: spacing.md, minHeight: 56 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128, 128, 128, 0.1)' },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { ...textStyles.body, fontWeight: '600' },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  attribution: { ...textStyles.micro, marginTop: spacing.sm, textAlign: 'center' },
  // Same link as the fridge's manual add ("Add custom product").
  createRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.base, minHeight: 44 },
  createText: { ...textStyles.body, fontSize: 14, fontWeight: '600' },
  ownInput: { textAlign: 'right', marginHorizontal: spacing.sm },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  backText: { ...textStyles.body, fontWeight: '600' },
  pickedName: { ...textStyles.h3, fontWeight: '600' },
  sectionTitle: { ...textStyles.body, fontSize: 15, fontWeight: '600', lineHeight: 20, marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm, borderRadius: borderRadius.round, minHeight: 36, justifyContent: 'center' },
  chipText: { ...textStyles.body, fontWeight: '600' },
  customRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, paddingHorizontal: spacing.md, minHeight: 52, marginTop: spacing.sm },
  customInput: { flex: 1, fontSize: 15, paddingVertical: spacing.sm },
  unit: { ...textStyles.body },
  preview: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  confirm: { marginTop: spacing.lg },
  cameraContainer: { width: '100%', aspectRatio: 3 / 4, borderRadius: borderRadius.extraLarge, overflow: 'hidden', backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraClose: { position: 'absolute', top: spacing.md, right: spacing.md, width: 40, height: 40, borderRadius: borderRadius.round, backgroundColor: 'rgba(0, 0, 0, 0.5)', alignItems: 'center', justifyContent: 'center' },
});
