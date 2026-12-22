/**
 * Units, picker layout, edit options and helpers shared by the Used
 * Ingredients preview and the recipe page's own ingredient picker.
 */

import { useCallback, useMemo } from 'react';
import { Dimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { spacing, layout } from '@/theme';
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { getCanonicalKey } from '@/hooks/useProductTranslation';
import { PRODUCT_SECTION_ORDER, PRODUCT_SUGGESTIONS, getAverageUnitInfoForKey, type ProductSectionKey } from '@/data/manualAddSuggestions';
import { getApproxPieceCountLabel } from '@/utils/amountSystem';
import { getCanonicalProductKey } from '@/utils/productDetection';

export const METRIC_UNITS = ['pcs', 'g', 'kg', 'ml', 'L'];
export const IMPERIAL_UNITS = ['pcs', 'oz', 'lb', 'fl oz'];

// Maps each catalog product (by its `products.*` key and id) to its ideal unit
// of measure, so the amount editor auto-selects the right unit per product
// (e.g. noodles → g, milk → L, eggs → pcs) instead of always defaulting to pcs.
const PRODUCT_DEFAULT_UNIT_BY_KEY: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const p of PRODUCT_SUGGESTIONS) {
    if (!p.defaultUnit) continue;
    const suffix = p.nameKey.replace(/^products\./, '');
    m[suffix] = p.defaultUnit;
    if (p.id) m[p.id] = p.defaultUnit;
  }
  return m;
})();

// Convert a metric catalog unit to its imperial counterpart for imperial users.
const toImperialUnit = (unit: string): string => {
  switch (unit) {
    case 'g': return 'oz';
    case 'kg': return 'lb';
    case 'ml': return 'fl oz';
    case 'L': return 'fl oz';
    default: return 'pcs';
  }
};

/** The unit the amount editor opens on for a product picked from the fridge. */
export function resolvePickUnit(invItem: { name: string; unit?: string | null }, isImperial: boolean): string {
  const validUnits = isImperial ? IMPERIAL_UNITS : METRIC_UNITS;
  // Prefer the product's ideal catalog unit (matched across all languages).
  const key = getCanonicalKey(invItem.name);
  const def = key ? PRODUCT_DEFAULT_UNIT_BY_KEY[key] : undefined;
  let unit = def ? (isImperial ? toImperialUnit(def) : def) : (invItem.unit || 'pcs');
  // Never leave the editor without a selected unit: fall back to a valid chip.
  if (!validUnits.includes(unit)) unit = 'pcs';
  return unit;
}

// Product picker grid layout (mirrors the "add manually" select screen exactly)
const { width: PICKER_SCREEN_WIDTH } = Dimensions.get('window');
const PICKER_GRID_COLUMNS = 4;
export const PICKER_GRID_GAP = spacing.sm;
const PICKER_GRID_PADDING = layout.screenPaddingLarge;
// Account for the picker sheet's 1px border on each side plus subpixel rounding so
// all columns reliably fit and the row fills edge-to-edge (otherwise the last item
// wraps and leaves an empty slot on the right).
const PICKER_GRID_SAFETY = 6;
export const PICKER_ITEM_WIDTH = Math.floor(
  (PICKER_SCREEN_WIDTH -
    PICKER_GRID_PADDING * 2 -
    PICKER_GRID_GAP * (PICKER_GRID_COLUMNS - 1) -
    PICKER_GRID_SAFETY) /
    PICKER_GRID_COLUMNS
);

export const EDIT_LOCATION_OPTIONS = [
  { key: 'fridge', labelKey: 'home.storage.fridge', icon: '❄️' },
  { key: 'freezer', labelKey: 'home.storage.freezer', icon: '🧊' },
  { key: 'pantry', labelKey: 'home.storage.pantry', icon: '🥫' },
  { key: 'longTerm', labelKey: 'home.storage.longTerm', icon: '📦' },
] as const;

export const EDIT_FRIDGE_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.DAIRY_EGGS, labelKey: 'home.categories.dairyEggs' },
  { key: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, labelKey: 'home.categories.meatFishProtein' },
  { key: INVENTORY_CATEGORIES.GRAINS_BAKERY, labelKey: 'home.categories.grainsBakery' },
  { key: INVENTORY_CATEGORIES.FATS_OILS, labelKey: 'home.categories.fatsOils' },
  { key: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, labelKey: 'home.categories.readyMealsLeftovers' },
  { key: INVENTORY_CATEGORIES.SWEETS_SNACKS, labelKey: 'home.categories.sweetsSnacks' },
];

export const EDIT_PANTRY_CATEGORIES = [
  { key: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, labelKey: 'home.categories.vegetablesFruits' },
  { key: INVENTORY_CATEGORIES.GRAINS_PASTA, labelKey: 'home.pantryCategories.grainsPasta' },
  { key: INVENTORY_CATEGORIES.LEGUMES_BEANS, labelKey: 'home.pantryCategories.legumesBeans' },
  { key: INVENTORY_CATEGORIES.SPICES_SEASONINGS, labelKey: 'home.pantryCategories.spicesSeasonings' },
  { key: INVENTORY_CATEGORIES.BAKING, labelKey: 'home.pantryCategories.baking' },
  { key: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, labelKey: 'home.pantryCategories.cannedGoodsJars' },
  { key: INVENTORY_CATEGORIES.DRINKS, labelKey: 'home.pantryCategories.drinks' },
  { key: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, labelKey: 'home.pantryCategories.oilsVinegarSauces' },
];

// Macro browse sections used by the product picker so users browse what they
// have by fruits / vegetables / proteins / carbs / fats / drinks. Icons + labels
// (translated across all app languages) keyed off the manualAdd.sections namespace.
const SECTION_ICONS: Record<ProductSectionKey, string> = {
  fruits: '🍎',
  vegetables: '🥦',
  proteins: '🐟',
  carbs: '🍞',
  fats: '🥑',
  drinks: '🥤',
  essentials: '🧴',
};
export const PICKER_SECTION_CONFIGS: { key: string; icon: string; nameKey: string }[] = [
  ...PRODUCT_SECTION_ORDER.map((key) => ({
    key,
    icon: SECTION_ICONS[key],
    nameKey: `manualAdd.sections.${key}`,
  })),
  { key: 'other', icon: '📦', nameKey: 'home.categories.other' },
];

/**
 * Subtle approximate piece-count hint (e.g. "≈ 1.5 pcs") shown next to a
 * weight/volume amount for countable products. Display only — resolves the
 * product's average unit weight from the catalog by its canonical key, so
 * every screen shows the exact same value.
 */
export function useApproxPiecesHint() {
  const { t } = useTranslation();
  const { translateUnit } = useMeasurementSystem();
  // Localized singular/plural labels for the approximate piece-count hint.
  const pieceCountLabels = useMemo(
    () => ({
      pc: t('inventory.units.pc', { defaultValue: 'pc' }),
      pcs: translateUnit('pcs'),
    }),
    [t, translateUnit]
  );
  return useCallback(
    (name: string, quantity: number | undefined | null, unit: string | undefined | null): string | null => {
      const canonicalKey = getCanonicalProductKey(name);
      const average = getAverageUnitInfoForKey(canonicalKey);
      if (!average) return null;
      return getApproxPieceCountLabel(quantity, unit, average, pieceCountLabels);
    },
    [pieceCountLabels]
  );
}
