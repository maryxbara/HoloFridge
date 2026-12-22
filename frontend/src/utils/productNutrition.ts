/**
 * Nutrition per 100 g for one product, with the user's rule applied.
 *
 * The same precedence everywhere, so a number never changes meaning between
 * screens:
 *   1. values typed on this very item (`nutrition_source: 'manual'`) — the user
 *      described this pack, not the product in general
 *   2. the user's product rule, set on the Product rules screen
 *   3. whatever was stored with the item (barcode, label scan, lookup)
 *
 * The rule fills in field by field, so a rule that only corrects the calories
 * leaves the item's own macros alone.
 */

import { getCanonicalProductKey } from './productDetection';
import { getProductNutritionOverrideByName } from './productSizeOverrides';

/** The shape every caller already has: an inventory item or a used ingredient. */
export interface NutritionCarrier {
  name?: string | null;
  calories_per_100g?: number | null;
  protein_per_100g?: number | null;
  fat_per_100g?: number | null;
  carbs_per_100g?: number | null;
  nutrition_source?: string | null;
}

export interface ResolvedNutritionPer100g {
  calories: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  /** True when at least one value comes from the user's product rule. */
  fromRule: boolean;
}

function toNumber(value: number | null | undefined): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return isFinite(parsed) ? parsed : null;
}

export function resolveNutritionPer100g(item: NutritionCarrier): ResolvedNutritionPer100g {
  const own = {
    calories: toNumber(item.calories_per_100g),
    protein: toNumber(item.protein_per_100g),
    fat: toNumber(item.fat_per_100g),
    carbs: toNumber(item.carbs_per_100g),
  };

  if (item.nutrition_source === 'manual') return { ...own, fromRule: false };

  const name = item.name || '';
  const rule = getProductNutritionOverrideByName(getCanonicalProductKey(name), name);
  if (!rule) return { ...own, fromRule: false };

  return {
    calories: rule.kcal ?? own.calories,
    protein: rule.protein ?? own.protein,
    fat: rule.fat ?? own.fat,
    carbs: rule.carbs ?? own.carbs,
    fromRule: true,
  };
}
