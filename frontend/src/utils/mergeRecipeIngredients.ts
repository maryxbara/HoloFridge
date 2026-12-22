/**
 * Merge duplicate recipe ingredients that refer to the same product.
 *
 * AI-generated and library recipes sometimes list the same product more than
 * once (e.g. "Chicken (900 g)" and "Chicken (300 g)" from two different steps).
 * Instead of showing two separate rows, we collapse them into a single row with
 * the combined amount ("Chicken (1.2 kg)").
 *
 * Grouping uses the same canonical product key the rest of the app relies on
 * (`getProductMergeKey`), so cross-language / singular-plural variants merge too.
 * Quantities are summed when the units are compatible (identical, or both
 * convertible to the same metric base). When units cannot be combined safely we
 * keep the first entry's amount rather than produce a nonsensical sum.
 */
import { getProductMergeKey } from '@/store/useInventoryStore';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { normalizeUnit, toMetricBase } from '@/utils/amountSystem';

export interface MergeableIngredient {
  name: string;
  quantity?: number;
  unit?: string;
}

interface Accumulator<T extends MergeableIngredient> {
  first: T;
  name: string;
  quantity?: number;
  unit?: string;
  /** True once we hit units that cannot be combined; stop summing. */
  incompatible: boolean;
}

function hasQuantity(value: number | undefined | null): value is number {
  return typeof value === 'number' && !isNaN(value);
}

/**
 * Add `next` (quantity + unit) onto an existing accumulator, converting units
 * where needed. Mutates and returns the accumulator.
 */
function addQuantities<T extends MergeableIngredient>(
  acc: Accumulator<T>,
  nextQty: number | undefined,
  nextUnit: string | undefined,
): void {
  if (acc.incompatible) return;

  // Nothing to add.
  if (!hasQuantity(nextQty)) return;

  // First real quantity seen — just take it.
  if (!hasQuantity(acc.quantity)) {
    acc.quantity = nextQty;
    acc.unit = nextUnit;
    return;
  }

  const accUnit = normalizeUnit(acc.unit);
  const addUnit = normalizeUnit(nextUnit);

  // Same unit → straight sum.
  if (accUnit === addUnit) {
    acc.quantity += nextQty;
    return;
  }

  // Different units → try converting both to the same metric base (g or ml).
  const accBase = toMetricBase(acc.quantity, accUnit);
  const addBase = toMetricBase(nextQty, addUnit);
  if (accBase && addBase && accBase.baseUnit === addBase.baseUnit) {
    acc.quantity = accBase.value + addBase.value;
    acc.unit = accBase.baseUnit;
    return;
  }

  // Units cannot be combined safely — keep the first amount, stop summing.
  acc.incompatible = true;
}

/**
 * Merge duplicate ingredients (same product) into one entry each, summing
 * compatible amounts. Preserves the order of first appearance and keeps any
 * extra fields from the first occurrence of each product.
 */
export function mergeRecipeIngredients<T extends MergeableIngredient>(
  ingredients: T[] | undefined | null,
): T[] {
  if (!ingredients || !Array.isArray(ingredients)) return [];

  const groups = new Map<string, Accumulator<T>>();

  for (const ing of ingredients) {
    const cleanName = cleanIngredientName(ing.name);
    if (!cleanName) continue;

    const key = getProductMergeKey(cleanName) || cleanName.toLowerCase().trim();
    const existing = groups.get(key);

    if (!existing) {
      const acc: Accumulator<T> = {
        first: ing,
        name: cleanName,
        quantity: hasQuantity(ing.quantity) ? ing.quantity : undefined,
        unit: ing.unit,
        incompatible: false,
      };
      groups.set(key, acc);
    } else {
      addQuantities(existing, ing.quantity, ing.unit);
    }
  }

  return Array.from(groups.values()).map((acc) => ({
    ...acc.first,
    name: acc.name,
    quantity: acc.quantity,
    unit: acc.unit,
  }));
}
