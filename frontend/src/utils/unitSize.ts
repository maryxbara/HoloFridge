/**
 * unitSize resolution for the "Just Used" formula.
 *
 * unitSize = the size of one discrete unit/package, expressed in the SAME unit
 * as the product's stored quantity (g / ml / pcs).
 *
 * Lookup priority (per spec):
 *   1. the product's stored `unit_size`
 *   2. the defaults table (common packaged products)
 *   3. bulk fallback: the whole amount counts as one unit
 *
 * The defaults table reuses the existing package-estimate catalog
 * (`getPackageEstimateById`) so there is a single source of truth for
 * "how much is usually in one package".
 */

import { getPackageEstimateById } from '@/data/manualAddSuggestions';
import { getCanonicalProductKey } from '@/utils/productDetection';
import { isCountUnit, normalizeUnit, toMetricBase } from '@/utils/amountSystem';
// Single source of truth for a product's piece and package weights, which is
// what relating "pcs" to grams needs.
import { estimateGramsForUnit } from '@/utils/mealNutrition';

/** Convert a package amount from one metric unit to another (g<->kg, ml<->L). */
function convertPackageAmount(amount: number, fromUnit: string, toUnit: string): number | null {
  if (normalizeUnit(fromUnit) === normalizeUnit(toUnit)) return amount;
  const from = toMetricBase(amount, fromUnit);
  const oneTo = toMetricBase(1, toUnit);
  if (from && oneTo && from.baseUnit === oneTo.baseUnit && oneTo.value > 0) {
    return from.value / oneTo.value;
  }
  return null;
}

/**
 * Default unit/package size for a product, expressed in `unit`.
 * Returns 1 for countables (pcs) and null when unknown.
 */
export function getDefaultUnitSize(name: string | undefined | null, unit: string): number | null {
  if (isCountUnit(unit)) return 1;
  if (!name) return null;
  const estimate = getPackageEstimateById(getCanonicalProductKey(name));
  if (!estimate) return null;
  const converted = convertPackageAmount(estimate.amount, estimate.unit, unit);
  return converted != null && converted > 0 ? converted : null;
}

/**
 * Detect a package size from free-form scan/receipt text such as "2 × 1L",
 * "1L x 2", "6x330ml" or a bare "1 kg". Returns the size of ONE package
 * expressed in `targetUnit` (the unit the item is stored in), or null when
 * nothing reliable is found.
 */
export function detectUnitSizeFromText(text: string | undefined | null, targetUnit: string): number | null {
  if (!text || isCountUnit(targetUnit)) return null;

  const unitGroup = '(kg|g|ml|l|cl|L)';
  // "2 x 1L" / "6×330ml"  -> count first, then per-package size.
  const countFirst = new RegExp(`\\d+\\s*[x×*]\\s*(\\d+(?:[.,]\\d+)?)\\s*${unitGroup}`, 'i');
  // "1L x 2" / "330ml×6"  -> per-package size first, then count.
  const sizeFirst = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${unitGroup}\\s*[x×*]\\s*\\d+`, 'i');

  let amount: number | null = null;
  let unit: string | null = null;

  let m = text.match(countFirst) || text.match(sizeFirst);
  if (m) {
    amount = parseFloat(m[1].replace(',', '.'));
    unit = m[2];
  }

  if (amount == null || !unit || !(amount > 0)) return null;

  // "cl" is not in the metric-base table; convert to ml first.
  if (unit.toLowerCase() === 'cl') {
    amount = amount * 10;
    unit = 'ml';
  }

  const converted = convertPackageAmount(amount, unit, targetUnit);
  return converted != null && converted > 0 ? converted : null;
}

/**
 * Bring an amount into the unit a product is stored in, so it can be compared
 * with — and deducted from — that product's quantity.
 *
 * The amounts a recipe deducts are editable, so "1 g" can be asked of a product
 * the fridge holds as "1 pcs". Crossing between counted units and weight/volume
 * goes through the product's own piece or package size. Returns null when the
 * two units cannot be related at all, leaving the caller with the raw number.
 */
export function amountInItemUnit(
  amount: number,
  fromUnit: string,
  item: { name?: string | null; unit: string },
): number | null {
  if (!Number.isFinite(amount)) return null;
  if (normalizeUnit(fromUnit) === normalizeUnit(item.unit)) return amount;

  // Within one family (g <-> kg, ml <-> L) the numbers convert on their own.
  const sameFamily = convertPackageAmount(amount, fromUnit, item.unit);
  if (sameFamily != null) return sameFamily;

  const used = estimateGramsForUnit(amount, fromUnit, item.name);
  const perStoredUnit = estimateGramsForUnit(1, item.unit, item.name);
  if (used > 0 && perStoredUnit > 0) return used / perStoredUnit;

  return null;
}

/**
 * Resolve the unitSize to feed the Just Used formula for a stored inventory item.
 * Priority: stored unit_size -> defaults table -> bulk fallback (whole amount).
 */
export function resolveUnitSize(item: {
  name: string;
  unit: string;
  quantity: number;
  unit_size?: number | null;
}): number {
  if (item.unit_size != null && item.unit_size > 0) return item.unit_size;
  if (isCountUnit(item.unit)) return 1;
  const fromDefaults = getDefaultUnitSize(item.name, item.unit);
  if (fromDefaults != null && fromDefaults > 0) return fromDefaults;
  // Bulk fallback: the whole amount is treated as a single open unit.
  return item.quantity > 0 ? item.quantity : 0;
}
