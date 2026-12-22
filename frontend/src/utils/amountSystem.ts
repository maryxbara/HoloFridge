/**
 * HOLO Amount System
 *
 * Single source of truth for unit types, normalization, display formatting,
 * category-based defaults, and metric/imperial conversion.
 *
 * Design principles:
 * - Store real metric amounts in DB (quantity + canonical unit)
 * - Display human-friendly amounts by default (simple mode)
 * - Give advanced users precise values (exact mode)
 * - Category-aware default units
 * - One formatter used by every screen
 */

import { getCatalogAverageUnitInfoForKey } from '@/data/manualAddSuggestions';
import { getProductSizeOverrideByName } from '@/utils/productSizeOverrides';

// ---------------------------------------------------------------------------
// 1. Types
// ---------------------------------------------------------------------------

export type MeasurementSystem = 'metric' | 'imperial';
export type AmountDisplayStyle = 'simple' | 'exact';

/** Units stored in DB (always metric base) */
export type MetricUnit = 'pcs' | 'g' | 'kg' | 'ml' | 'L';

/** Imperial display-only units */
export type ImperialUnit = 'pcs' | 'oz' | 'lb' | 'fl oz' | 'gal';

/** Recipe-specific units preserved as entered */
export type RecipeUnit =
  | 'tbsp'
  | 'tsp'
  | 'cup'
  | 'clove'
  | 'cloves'
  | 'bunch'
  | 'slice'
  | 'slices'
  | 'pinch'
  | 'can'
  | 'cans'
  | 'bottle'
  | 'bottles'
  | 'pack'
  | 'packs'
  | 'box'
  | 'boxes'
  | 'jar'
  | 'head'
  | 'stalk'
  | 'stalks'
  | 'sprig'
  | 'sprigs'
  | 'leaf'
  | 'leaves'
  | 'handful'
  | 'drop'
  | 'dash';

export type CanonicalUnit = MetricUnit | RecipeUnit;
export type DisplayUnit = MetricUnit | ImperialUnit | RecipeUnit;

export interface AmountFormatOptions {
  system?: MeasurementSystem;
  style?: AmountDisplayStyle;
  /** If true, omit the unit string and return number only */
  valueOnly?: boolean;
  /** Optional translation function for unit labels */
  translateUnit?: (unit: string) => string;
}

export interface FormattedAmount {
  value: number;
  displayValue: string;
  unit: string;
  displayUnit: string;
  formatted: string;
}

// ---------------------------------------------------------------------------
// 2. Unit Normalization — any string variant → canonical key
// ---------------------------------------------------------------------------

const UNIT_ALIAS_MAP: Record<string, CanonicalUnit> = {
  // Pieces
  'pcs': 'pcs', 'pc': 'pcs', 'piece': 'pcs', 'pieces': 'pcs',
  'шт': 'pcs', 'шт.': 'pcs', 'штук': 'pcs', 'штуки': 'pcs', 'штука': 'pcs',
  'vnt': 'pcs', 'vnt.': 'pcs', 'szt': 'pcs', 'szt.': 'pcs',
  'buc': 'pcs', 'buc.': 'pcs', 'stk': 'pcs', 'stk.': 'pcs', 'stück': 'pcs',
  'pz': 'pcs', 'pzs': 'pcs',
  // Grams
  'g': 'g', 'gr': 'g', 'gram': 'g', 'grams': 'g', 'gramm': 'g', 'gramme': 'g',
  'г': 'g', 'гр': 'g', 'грам': 'g', 'грамм': 'g', 'граммов': 'g',
  'грамів': 'g', 'грами': 'g',
  // Kilograms
  'kg': 'kg', 'kilogram': 'kg', 'kilograms': 'kg', 'kilogramme': 'kg',
  'кг': 'kg', 'кілограм': 'kg', 'кілограмів': 'kg', 'килограмм': 'kg',
  // Milliliters
  'ml': 'ml', 'milliliter': 'ml', 'milliliters': 'ml', 'millilitre': 'ml',
  'мл': 'ml', 'мілілітр': 'ml', 'миллилитр': 'ml',
  // Liters
  'l': 'L', 'L': 'L', 'lt': 'L', 'liter': 'L', 'liters': 'L', 'litre': 'L', 'litres': 'L',
  'л': 'L', 'літр': 'L', 'літри': 'L', 'літра': 'L', 'літрів': 'L',
  'литр': 'L', 'литры': 'L', 'литра': 'L', 'литров': 'L',
  // Imperial weight
  'lb': 'lb' as any, 'lbs': 'lb' as any, 'pound': 'lb' as any, 'pounds': 'lb' as any,
  'фунт': 'lb' as any, 'фунтів': 'lb' as any, 'фунта': 'lb' as any,
  'oz': 'oz' as any, 'ounce': 'oz' as any, 'ounces': 'oz' as any,
  'унц': 'oz' as any, 'унція': 'oz' as any, 'унції': 'oz' as any,
  'унция': 'oz' as any, 'унции': 'oz' as any, 'унцій': 'oz' as any,
  // Imperial volume
  'fl oz': 'fl oz' as any, 'floz': 'fl oz' as any, 'fl. oz': 'fl oz' as any,
  'fluid oz': 'fl oz' as any, 'fluid ounce': 'fl oz' as any, 'fluid ounces': 'fl oz' as any,
  'gal': 'gal' as any, 'gallon': 'gal' as any, 'gallons': 'gal' as any,
  // Recipe units
  'tbsp': 'tbsp', 'tablespoon': 'tbsp', 'tablespoons': 'tbsp',
  'ст.л': 'tbsp', 'ст.л.': 'tbsp', 'ст л': 'tbsp',
  'tsp': 'tsp', 'teaspoon': 'tsp', 'teaspoons': 'tsp',
  'ч.л': 'tsp', 'ч.л.': 'tsp', 'ч л': 'tsp',
  'cup': 'cup', 'cups': 'cup',
  'чашка': 'cup', 'чашки': 'cup', 'чашок': 'cup',
  'стакан': 'cup', 'стаканів': 'cup', 'стакана': 'cup', 'стаканов': 'cup',
  'clove': 'clove', 'cloves': 'cloves',
  'зубчик': 'clove', 'зубчиків': 'cloves', 'зубчика': 'cloves', 'зубок': 'clove', 'зубків': 'cloves',
  'bunch': 'bunch', 'bunches': 'bunch',
  'slice': 'slice', 'slices': 'slices',
  'шматок': 'slice', 'шматки': 'slices', 'шматочок': 'slice', 'ломтик': 'slice', 'ломтики': 'slices',
  'pinch': 'pinch', 'щіпка': 'pinch', 'щепотка': 'pinch', 'щепоть': 'pinch',
  'дрібка': 'pinch', 'дрібку': 'pinch', 'дрiбка': 'pinch',
  'can': 'can', 'cans': 'cans',
  'bottle': 'bottle', 'bottles': 'bottles',
  'pack': 'pack', 'packs': 'packs', 'package': 'pack', 'packet': 'pack',
  'box': 'box', 'boxes': 'boxes',
  'jar': 'jar',
  'head': 'head',
  'stalk': 'stalk', 'stalks': 'stalks', 'стебло': 'stalk', 'стебель': 'stalk', 'стебла': 'stalks',
  'sprig': 'sprig', 'sprigs': 'sprigs', 'гілочка': 'sprig', 'гілочки': 'sprigs', 'веточка': 'sprig', 'веточки': 'sprigs',
  'leaf': 'leaf', 'leaves': 'leaves', 'лист': 'leaf', 'листок': 'leaf', 'листя': 'leaves', 'листья': 'leaves',
  'handful': 'handful', 'жменя': 'handful', 'горсть': 'handful',
  'drop': 'drop', 'drops': 'drop', 'крапля': 'drop', 'капля': 'drop',
  'dash': 'dash',
  // Size descriptors → treat as pcs
  'small': 'pcs', 'medium': 'pcs', 'large': 'pcs',
};

/**
 * Normalize any unit string to a canonical key.
 * Returns the original string if no match found (safe fallback).
 */
export function normalizeUnit(raw: string | undefined | null): string {
  if (!raw || typeof raw !== 'string') return 'pcs';
  const key = raw.toLowerCase().trim();
  return UNIT_ALIAS_MAP[key] || key;
}

// ---------------------------------------------------------------------------
// 3. Unit Classification
// ---------------------------------------------------------------------------

const WEIGHT_UNITS = new Set(['g', 'kg', 'oz', 'lb']);
const VOLUME_UNITS = new Set(['ml', 'L', 'fl oz', 'gal']);
const RECIPE_UNITS = new Set([
  'tbsp', 'tsp', 'cup', 'clove', 'cloves', 'bunch', 'slice', 'slices',
  'pinch', 'can', 'cans', 'bottle', 'bottles', 'pack', 'packs',
  'box', 'boxes', 'jar', 'head', 'stalk', 'stalks', 'sprig', 'sprigs',
  'leaf', 'leaves', 'handful', 'drop', 'dash',
]);

export function isWeightUnit(unit: string): boolean {
  return WEIGHT_UNITS.has(normalizeUnit(unit));
}

export function isVolumeUnit(unit: string): boolean {
  return VOLUME_UNITS.has(normalizeUnit(unit));
}

export function isRecipeUnit(unit: string): boolean {
  return RECIPE_UNITS.has(normalizeUnit(unit));
}

export function isCountUnit(unit: string): boolean {
  return normalizeUnit(unit) === 'pcs';
}

// ---------------------------------------------------------------------------
// 4. Conversion to Metric Base (grams / ml)
// ---------------------------------------------------------------------------

/**
 * Convert any quantity+unit to metric base units (grams for weight, ml for volume).
 * Returns null for non-convertible units (pcs, recipe units).
 */
export function toMetricBase(value: number, unit: string): { value: number; baseUnit: 'g' | 'ml' } | null {
  const u = normalizeUnit(unit);
  switch (u) {
    case 'g': return { value, baseUnit: 'g' };
    case 'kg': return { value: value * 1000, baseUnit: 'g' };
    case 'oz': return { value: value * 28.3495, baseUnit: 'g' };
    case 'lb': return { value: value * 453.592, baseUnit: 'g' };
    case 'ml': return { value, baseUnit: 'ml' };
    case 'L': return { value: value * 1000, baseUnit: 'ml' };
    case 'fl oz': return { value: value * 29.5735, baseUnit: 'ml' };
    case 'gal': return { value: value * 3785.41, baseUnit: 'ml' };
    case 'cup': return { value: value * 236.588, baseUnit: 'ml' };
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// 5. Metric ↔ Imperial Conversion
// ---------------------------------------------------------------------------

const KG_TO_LB = 2.20462;
const G_TO_OZ = 0.035274;
const ML_TO_FL_OZ = 0.033814;
const L_TO_GAL = 0.264172;

interface ConvertedAmount {
  value: number;
  unit: string;
}

/**
 * Convert stored metric value+unit to imperial display value+unit.
 * Non-convertible units (pcs, recipe units) pass through unchanged.
 */
export function toImperial(value: number, unit: string): ConvertedAmount {
  const u = normalizeUnit(unit);
  switch (u) {
    case 'kg': {
      const lbs = value * KG_TO_LB;
      return lbs >= 0.5 ? { value: lbs, unit: 'lb' } : { value: lbs * 16, unit: 'oz' };
    }
    case 'g': {
      const oz = value * G_TO_OZ;
      return oz >= 8 ? { value: oz / 16, unit: 'lb' } : { value: oz, unit: 'oz' };
    }
    case 'ml': {
      const floz = value * ML_TO_FL_OZ;
      return floz >= 64 ? { value: value * 0.001 * L_TO_GAL, unit: 'gal' } : { value: floz, unit: 'fl oz' };
    }
    case 'L': {
      const gal = value * L_TO_GAL;
      return gal >= 0.5 ? { value: gal, unit: 'gal' } : { value: value * 33.814, unit: 'fl oz' };
    }
    default:
      return { value, unit: u };
  }
}

/**
 * The imperial units a metric reader should never be shown, and the only ones
 * converted on the way in.
 *
 * Spoon and cup measures are absent on purpose. `toMetricBase` can turn a cup
 * into millilitres, but a recipe asking for a cup of rice is asking for a cup,
 * and recipe units stay as they were written.
 */
const CONVERTIBLE_IMPERIAL_UNITS = new Set(['oz', 'lb', 'fl oz', 'gal']);

/**
 * Convert an imperial value+unit to the metric base it is stored in. Anything
 * already metric, countable or spoon-measured passes through with nothing but
 * its unit canonicalized.
 *
 * The mirror of `toImperial`, and the reason it is needed: amounts are supposed
 * to arrive here already metric, but an AI-written recipe can carry an imperial
 * one and plans saved before that was fixed still hold them. This side used to
 * be a pass-through, so a metric reader was shown "23 oz" verbatim.
 */
export function toMetric(value: number, unit: string): ConvertedAmount {
  const u = normalizeUnit(unit);
  if (!CONVERTIBLE_IMPERIAL_UNITS.has(u)) return { value, unit: u };

  const base = toMetricBase(value, u);
  return base ? { value: base.value, unit: base.baseUnit } : { value, unit: u };
}

/**
 * Convert a value+unit for the target measurement system.
 */
export function convertForSystem(
  value: number,
  unit: string,
  system: MeasurementSystem
): ConvertedAmount {
  if (system === 'imperial') {
    return toImperial(value, unit);
  }
  return toMetric(value, unit);
}

// ---------------------------------------------------------------------------
// 6. Smart Display Formatting
// ---------------------------------------------------------------------------

function roundTo(n: number, decimals: number): number {
  const p = Math.pow(10, decimals);
  return Math.round(n * p) / p;
}

function roundToNearest(n: number, nearest: number): number {
  return Math.round(n / nearest) * nearest;
}

/**
 * Format a numeric value for display (no trailing zeros, smart decimals).
 */
function formatNumber(value: number, maxDecimals: number = 2): string {
  if (value === 0) return '0';
  if (Number.isInteger(value)) return value.toString();
  const fixed = value.toFixed(maxDecimals);
  return fixed.replace(/\.?0+$/, '');
}

interface SmartDisplayResult {
  value: number;
  unit: string;
  displayValue: string;
}

/**
 * Apply smart unit scaling and rounding for human-friendly display.
 *
 * Simple mode: aggressive rounding, auto-scale (g↔kg, ml↔L)
 * Exact mode: minimal rounding, still auto-scale at natural thresholds
 */
function smartDisplay(
  value: number,
  unit: string,
  style: AmountDisplayStyle
): SmartDisplayResult {
  const u = normalizeUnit(unit);

  // Pieces — clean numbers in simple mode, but half pieces are kept as "0.5"
  // since half of a product is an amount users enter by hand.
  if (u === 'pcs') {
    if (style === 'simple') {
      const rounded = roundToNearest(value, 0.5);
      return { value: rounded, unit: 'pcs', displayValue: formatNumber(rounded, 1) };
    }
    return {
      value,
      unit: 'pcs',
      displayValue: Number.isInteger(value) ? value.toString() : formatNumber(value, 1),
    };
  }

  // Recipe units — pass through, light rounding
  if (isRecipeUnit(u)) {
    if (style === 'simple') {
      const rounded = value < 1 ? roundTo(value, 1) : Math.round(value);
      return { value: rounded, unit: u, displayValue: formatNumber(rounded, 1) };
    }
    return { value, unit: u, displayValue: formatNumber(value, 2) };
  }

  // Weight (g/kg)
  if (u === 'g' || u === 'kg') {
    const grams = u === 'kg' ? value * 1000 : value;
    return formatWeight(grams, style);
  }

  // Volume (ml/L)
  if (u === 'ml' || u === 'L') {
    const ml = u === 'L' ? value * 1000 : value;
    return formatVolume(ml, style);
  }

  // Imperial weight
  if (u === 'lb') {
    if (style === 'simple') {
      const rounded = value < 1 ? roundTo(value, 1) : roundTo(value, 1);
      return { value: rounded, unit: 'lb', displayValue: formatNumber(rounded, 1) };
    }
    return { value, unit: 'lb', displayValue: formatNumber(value, 2) };
  }
  if (u === 'oz') {
    if (style === 'simple') {
      const rounded = roundTo(value, 0);
      return { value: rounded, unit: 'oz', displayValue: rounded.toString() };
    }
    return { value, unit: 'oz', displayValue: formatNumber(value, 1) };
  }

  // Imperial volume
  if (u === 'fl oz') {
    if (style === 'simple') {
      const rounded = roundTo(value, 0);
      return { value: rounded, unit: 'fl oz', displayValue: rounded.toString() };
    }
    return { value, unit: 'fl oz', displayValue: formatNumber(value, 1) };
  }
  if (u === 'gal') {
    if (style === 'simple') {
      const rounded = roundTo(value, 1);
      return { value: rounded, unit: 'gal', displayValue: formatNumber(rounded, 1) };
    }
    return { value, unit: 'gal', displayValue: formatNumber(value, 2) };
  }

  // Fallback
  return { value, unit: u, displayValue: formatNumber(value, 2) };
}

function formatWeight(grams: number, style: AmountDisplayStyle): SmartDisplayResult {
  if (style === 'simple') {
    if (grams >= 950) {
      const kg = roundTo(grams / 1000, 1);
      return { value: kg, unit: 'kg', displayValue: formatNumber(kg, 1) };
    }
    const rounded = grams >= 100 ? roundToNearest(grams, 10) : roundTo(grams, 0);
    return { value: rounded, unit: 'g', displayValue: rounded.toString() };
  }
  // Exact mode
  if (grams >= 1000) {
    const kg = roundTo(grams / 1000, 2);
    return { value: kg, unit: 'kg', displayValue: formatNumber(kg, 2) };
  }
  const rounded = roundTo(grams, 0);
  return { value: rounded, unit: 'g', displayValue: rounded.toString() };
}

function formatVolume(ml: number, style: AmountDisplayStyle): SmartDisplayResult {
  if (style === 'simple') {
    if (ml >= 950) {
      const liters = roundTo(ml / 1000, 1);
      return { value: liters, unit: 'L', displayValue: formatNumber(liters, 1) };
    }
    const rounded = ml >= 100 ? roundToNearest(ml, 10) : roundTo(ml, 0);
    return { value: rounded, unit: 'ml', displayValue: rounded.toString() };
  }
  // Exact mode
  if (ml >= 1000) {
    const liters = roundTo(ml / 1000, 2);
    return { value: liters, unit: 'L', displayValue: formatNumber(liters, 2) };
  }
  const rounded = roundTo(ml, 0);
  return { value: rounded, unit: 'ml', displayValue: rounded.toString() };
}

// ---------------------------------------------------------------------------
// 7. Main Public API — formatAmount
// ---------------------------------------------------------------------------

/**
 * The canonical amount formatter for HOLO.
 *
 * Takes a raw quantity + unit (as stored in DB) and returns a
 * human-friendly formatted string respecting the user's measurement
 * system and display style preferences.
 *
 * @example
 * formatAmount(1043, 'g', { style: 'simple' })
 * // → { formatted: '1 kg', displayValue: '1', unit: 'kg', ... }
 *
 * formatAmount(2, 'L', { system: 'imperial', style: 'simple' })
 * // → { formatted: '0.5 gal', ... }
 */
export function formatAmount(
  value: number | undefined | null,
  unit: string | undefined | null,
  options: AmountFormatOptions = {}
): FormattedAmount {
  const {
    system = 'metric',
    style = 'simple',
    translateUnit,
  } = options;

  const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;
  const normalizedUnit = normalizeUnit(unit);

  // Step 1: Convert for measurement system
  const converted = convertForSystem(safeValue, normalizedUnit, system);

  // Step 2: Apply smart display formatting
  const display = smartDisplay(converted.value, converted.unit, style);

  // Step 3: Translate unit label if function provided
  const displayUnitLabel = translateUnit ? translateUnit(display.unit) : display.unit;

  // Step 4: Compose final string
  const formatted = display.unit === 'pcs' && style === 'simple'
    ? display.displayValue
    : `${display.displayValue} ${displayUnitLabel}`;

  return {
    value: display.value,
    displayValue: display.displayValue,
    unit: display.unit,
    displayUnit: displayUnitLabel,
    formatted,
  };
}

/**
 * Quick shorthand that returns just the formatted string.
 */
export function formatAmountString(
  value: number | undefined | null,
  unit: string | undefined | null,
  options: AmountFormatOptions = {}
): string {
  return formatAmount(value, unit, options).formatted;
}

// ---------------------------------------------------------------------------
// 8. Category → Default Unit Mapping
// ---------------------------------------------------------------------------

const CATEGORY_DEFAULT_UNITS: Record<string, MetricUnit> = {
  'vegetables_fruits': 'pcs',
  'dairy_eggs': 'pcs',
  'meat_fish_protein': 'kg',
  'grains_bakery': 'pcs',
  'grains_pasta': 'g',
  'legumes_beans': 'g',
  'spices_seasonings': 'pcs',
  'baking': 'g',
  'canned_goods_jars': 'pcs',
  'drinks': 'L',
  'oils_vinegar_sauces': 'ml',
  'fats_oils': 'g',
  'sweets_snacks': 'pcs',
  'ready_meals_leftovers': 'pcs',
  'just_used': 'pcs',
  'other': 'pcs',
};

/**
 * Get the natural default unit for a product category.
 * Falls back to 'pcs' for unknown categories.
 */
export function getDefaultUnitForCategory(category: string): MetricUnit {
  return CATEGORY_DEFAULT_UNITS[category] || 'pcs';
}

/**
 * Product-name-level override for common items that deviate from category default.
 * Checked after category default; only returns a value for known overrides.
 */
const PRODUCT_UNIT_OVERRIDES: Record<string, MetricUnit> = {
  'milk': 'L', 'молоко': 'L',
  'juice': 'L', 'сік': 'L',
  'water': 'L', 'вода': 'L',
  'yogurt': 'pcs', 'йогурт': 'pcs',
  'butter': 'g', 'масло': 'g',
  'cream': 'ml', 'вершки': 'ml', 'сливки': 'ml',
  'oil': 'ml', 'олія': 'ml',
  'flour': 'g', 'мука': 'g', 'борошно': 'g',
  'sugar': 'g', 'цукор': 'g', 'сахар': 'g',
  'rice': 'g', 'рис': 'g',
  'pasta': 'g', 'макарони': 'g', 'паста': 'g',
  'chicken': 'kg', 'курка': 'kg', 'курица': 'kg',
  'beef': 'kg', 'яловичина': 'kg', 'говядина': 'kg',
  'pork': 'kg', 'свинина': 'kg',
  'fish': 'kg', 'риба': 'kg', 'рыба': 'kg',
  'cheese': 'g', 'сир': 'g', 'сыр': 'g',
  'potatoes': 'kg', 'картопля': 'kg', 'картофель': 'kg',
};

/**
 * Get the best default unit for a product, considering both category and name.
 */
export function getDefaultUnit(
  category: string,
  productName?: string
): MetricUnit {
  if (productName) {
    const lower = productName.toLowerCase().trim();
    for (const [key, unit] of Object.entries(PRODUCT_UNIT_OVERRIDES)) {
      if (lower.includes(key)) return unit;
    }
  }
  return getDefaultUnitForCategory(category);
}

// ---------------------------------------------------------------------------
// 8b. Piece (pcs) Equivalent for Countable Products
// ---------------------------------------------------------------------------

/**
 * Average weight (grams) of a single typical piece, for products that people
 * naturally count in pieces (banana, apple, carrot, egg, …), matched on the
 * product's own name.
 *
 * The catalog's per-key table is the source of truth (and the value the size
 * editor shows the user); this list only catches names the catalog cannot
 * resolve to a key at all, so the two must state the same weights.
 *
 * Used to show an approximate piece count next to a weight amount, e.g.
 * "Bananas (250 g ≈ 2 pcs)". Only added for items where a piece count is
 * actually useful — bulk/loose products (flour, sugar, rice, mince, milk…)
 * are intentionally excluded.
 */
const PIECE_WEIGHTS_G: Array<{ match: string[]; exclude?: string[]; grams: number }> = [
  { match: ['banana', 'банан'], grams: 120 },
  { match: ['apple', 'яблук', 'яблок'], exclude: ['pineapple'], grams: 180 },
  { match: ['pear', 'груш'], grams: 180 },
  { match: ['orange', 'апельсин'], grams: 140 },
  { match: ['lemon', 'лимон'], grams: 100 },
  { match: ['lime', 'лайм'], grams: 70 },
  { match: ['kiwi', 'ківі', 'киви'], grams: 75 },
  { match: ['peach', 'персик'], grams: 150 },
  { match: ['plum', 'слив'], grams: 60 },
  { match: ['avocado', 'авокадо'], grams: 200 },
  { match: ['carrot', 'морк'], grams: 70 },
  { match: ['onion', 'цибул', 'лук'], grams: 110 },
  { match: ['potato', 'картопл', 'картоф'], grams: 170 },
  { match: ['tomato', 'помідор', 'томат', 'помидор'], grams: 120 },
  { match: ['cucumber', 'огірок', 'огурец', 'огурц'], grams: 200 },
  { match: ['pepper', 'перец', 'перц', 'перець'], grams: 120 },
  { match: ['zucchini', 'courgette', 'кабач'], grams: 200 },
  { match: ['eggplant', 'aubergine', 'баклажан'], grams: 250 },
  { match: ['beet', 'буряк', 'свекл'], grams: 150 },
  { match: ['egg', 'яйце', 'яйця', 'яйцо', 'яйца', 'яєц'], exclude: ['eggplant', 'баклажан'], grams: 60 },
];

/**
 * Average weight in grams of one typical piece of the product (banana ≈ 120 g,
 * egg ≈ 60 g, …). Returns null for products without a defined piece weight.
 * Also used by meal nutrition to convert "2 pcs" into grams.
 *
 * Resolution order: the user's own piece weight, then the catalog's per-key
 * default, then a match on the product's own name. The key lookup has to come
 * before the name one — an item is stored under whatever name it was added in
 * ("Kiaušiniai", "Eier"), which the name list cannot match, while the key is
 * resolved across every supported language.
 */
export function getPieceWeightG(
  productName: string | undefined | null,
  productKey?: string | null,
): number | null {
  // Callers pass the catalog key because this module cannot resolve names
  // itself without an import cycle; the name covers custom products, which
  // have no catalog key at all.
  const override = getProductSizeOverrideByName(productKey, productName);
  if (override) {
    const base = toMetricBase(override.amount, override.unit);
    if (base && base.baseUnit === 'g') return base.value;
  }

  const catalogWeight = getCatalogAverageUnitInfoForKey(productKey)?.weightG;
  if (catalogWeight != null && catalogWeight > 0) return catalogWeight;

  if (!productName) return null;
  const lower = productName.toLowerCase().trim();
  for (const entry of PIECE_WEIGHTS_G) {
    const matched = entry.match.some((k) => lower.includes(k));
    const excluded = entry.exclude?.some((k) => lower.includes(k));
    if (matched && !excluded) return entry.grams;
  }
  return null;
}

/**
 * Estimate how many whole pieces a weight-based amount corresponds to, for
 * products that are naturally counted in pieces. Returns null when the product
 * is not piece-countable or the amount is not weight-based.
 */
export function getApproxPieceCount(
  productName: string | undefined | null,
  value: number | undefined | null,
  unit: string | undefined | null,
  productKey?: string | null
): number | null {
  if (!productName || typeof value !== 'number' || isNaN(value) || value <= 0) return null;

  const base = toMetricBase(value, unit || '');
  if (!base || base.baseUnit !== 'g') return null;

  const perPiece = getPieceWeightG(productName, productKey);
  if (!perPiece || perPiece <= 0) return null;

  const pieces = Math.round(base.value / perPiece);
  return pieces >= 1 ? pieces : null;
}

/**
 * Average per-unit weight/volume of a single typical piece for a countable
 * product, used to derive an approximate piece-count hint.
 */
export interface AverageUnitInfo {
  weightG?: number;
  volumeMl?: number;
}

/** Labels used to render the approximate piece-count hint. */
export interface PieceCountLabels {
  /** Singular unit label, e.g. "pc". */
  pc: string;
  /** Plural unit label, e.g. "pcs". */
  pcs: string;
}

const DEFAULT_PIECE_COUNT_LABELS: PieceCountLabels = { pc: 'pc', pcs: 'pcs' };

/**
 * Build a subtle approximate piece-count hint (display only) for a weight or
 * volume amount, e.g. "≈ 1.5 pcs". Returns null when it does not apply:
 *   - the unit is not a weight (g/kg/…) or volume (ml/L/…) unit, OR
 *   - the product has no defined average weight/volume (uncountable/bulk), OR
 *   - the amount is missing/non-positive.
 *
 * Rounding: the raw piece estimate is rounded to the nearest 0.5. When the
 * rounded value is below 1 (i.e. less than one whole piece) it shows
 * "< 1 {pc}"; otherwise it shows "≈ {value} {pc|pcs}".
 *
 * This never changes any stored amount — it is purely a rendering helper.
 */
export function getApproxPieceCountLabel(
  value: number | undefined | null,
  unit: string | undefined | null,
  average: AverageUnitInfo | null | undefined,
  labels: PieceCountLabels = DEFAULT_PIECE_COUNT_LABELS
): string | null {
  if (!average) return null;
  if (typeof value !== 'number' || isNaN(value) || value <= 0) return null;

  const base = toMetricBase(value, unit || '');
  if (!base) return null;

  const perPiece = base.baseUnit === 'g' ? average.weightG : average.volumeMl;
  if (!perPiece || perPiece <= 0) return null;

  const raw = base.value / perPiece;
  const rounded = Math.round(raw / 0.5) * 0.5;

  if (rounded < 1) {
    return `< 1 ${labels.pc}`;
  }

  const num = formatNumber(rounded, 1);
  const label = rounded === 1 ? labels.pc : labels.pcs;
  return `≈ ${num} ${label}`;
}

// ---------------------------------------------------------------------------
// 8b. Cooking State (for products like porridges, macarons, meat…)
// ---------------------------------------------------------------------------

export type CookState = 'cooked' | 'needCook';

// Name patterns that indicate the product is already cooked / ready to eat.
const COOKED_KEYWORDS = [
  'cooked', 'boiled', 'canned', 'tinned', 'roasted', 'grilled', 'smoked',
  'pre-cooked', 'precooked', 'ready-to-eat', 'ready to eat', 'baked', 'fried',
  'steamed', 'poached',
];

// Processed derivatives that are ready to use and never need cooking, even
// when their name contains a raw-staple keyword (e.g. "sesame oil",
// "rice vinegar", "oat milk", "chicken stock", "fish sauce").
const DERIVATIVE_EXCLUSIONS = [
  'oil', 'vinegar', 'sauce', 'paste', 'butter', 'milk', 'flour', 'powder',
  'syrup', 'extract', 'stock', 'broth', 'seasoning', 'spread', 'cream',
];

// Name patterns for raw products that must be cooked or dried before use
// (grains/porridge, pasta, dried legumes, raw meat/fish, eggs, baking, seeds).
const NEED_COOK_ENTRIES: { match: string[]; exclude?: string[] }[] = [
  // Grains & porridge
  { match: ['rice', 'oat', 'oatmeal', 'porridge', 'quinoa', 'buckwheat', 'millet', 'barley', 'bulgur', 'bulghur', 'couscous', 'semolina', 'groats', 'grits', 'polenta', 'cornmeal'] },
  // Pasta
  { match: ['pasta', 'spaghetti', 'noodle', 'macaroni', 'penne', 'fusilli', 'vermicelli', 'lasagna', 'lasagne', 'tagliatelle', 'fettuccine'] },
  // Dried legumes
  { match: ['lentil', 'chickpea', 'edamame', 'soybean'] },
  { match: ['bean'], exclude: ['bean sprout'] },
  // Raw meat, poultry & fish
  { match: ['meat', 'beef', 'pork', 'chicken', 'turkey', 'lamb', 'veal', 'mince', 'minced', 'fillet', 'filet'] },
  { match: ['fish', 'salmon', 'tuna', 'cod', 'trout', 'mackerel', 'herring', 'shrimp', 'prawn', 'squid', 'mussel', 'scallop'] },
  // Eggs (raw)
  { match: ['egg'], exclude: ['eggplant'] },
  // Baking that must be baked
  { match: ['macaron', 'dough', 'batter', 'pastry'] },
  // Seeds that are usually toasted / dried
  { match: ['sesame'] },
];

/**
 * Determine whether an ingredient is typically already cooked / ready, or
 * needs to be cooked or dried before use. Returns null when it does not apply
 * (e.g. fresh vegetables, spices, oils, ready condiments).
 */
export function getCookState(productName: string | undefined | null): CookState | null {
  if (!productName) return null;
  const lower = productName.toLowerCase().trim();

  if (COOKED_KEYWORDS.some((k) => lower.includes(k))) return 'cooked';

  // Ready-to-use derivatives (oils, sauces, flours…) never need cooking.
  if (DERIVATIVE_EXCLUSIONS.some((k) => lower.includes(k))) return null;

  for (const entry of NEED_COOK_ENTRIES) {
    const matched = entry.match.some((k) => lower.includes(k));
    const excluded = entry.exclude?.some((k) => lower.includes(k));
    if (matched && !excluded) return 'needCook';
  }

  return null;
}

// ---------------------------------------------------------------------------
// 9. Unit Options for Pickers
// ---------------------------------------------------------------------------

/**
 * Get unit picker options appropriate for the measurement system.
 * Includes more options than the old system for better UX.
 */
export function getUnitOptions(system: MeasurementSystem = 'metric'): string[] {
  if (system === 'imperial') {
    return ['pcs', 'lb', 'oz', 'fl oz', 'gal'];
  }
  return ['pcs', 'g', 'kg', 'ml', 'L'];
}

/**
 * Extended unit options for recipe editing.
 */
export function getRecipeUnitOptions(system: MeasurementSystem = 'metric'): string[] {
  const base = getUnitOptions(system);
  return [...base, 'tbsp', 'tsp', 'cup', 'clove', 'bunch', 'slice', 'pinch', 'can', 'bottle'];
}

// ---------------------------------------------------------------------------
// 10. Legacy Compatibility
// ---------------------------------------------------------------------------

/**
 * Format a quantity value to a clean display string (no unit).
 * Backward-compatible with the old formatQuantityValue.
 */
export function formatQuantityValueCompat(value: number | undefined | null): string {
  if (value === undefined || value === null || typeof value !== 'number' || isNaN(value)) {
    return '0';
  }
  if (Number.isInteger(value)) return value.toString();
  return value.toFixed(2).replace(/\.?0+$/, '');
}
