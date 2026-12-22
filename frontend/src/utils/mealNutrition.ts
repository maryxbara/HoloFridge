/**
 * Meal nutrition calculation for per-serving calorie logging.
 *
 * Used when a meal is logged from "Make My Recipe" or a Holo-generated
 * recipe: total nutrition is computed from the used ingredients' amounts
 * and their per-100g values, then divided by the servings the user chose
 * in the servings modal — we always log ONE person's portion, never the
 * whole batch. Ingredients whose nutrition or whose weight cannot be resolved
 * are skipped; if any were skipped the logged entry is flagged
 * `isEstimate: true`. When nothing could be resolved there is no total at all,
 * and the screens show no number rather than a made-up one.
 */

import { getPackageEstimateById } from '@/data/manualAddSuggestions';

import { getPieceWeightG } from './amountSystem';
import { countryAdjustedPriceUSD } from './averageProductPrices';
import { getCanonicalProductKey } from './productDetection';
import { resolveNutritionPer100g } from './productNutrition';

export interface UsedNutritionEntry {
  quantity: number;
  unit: string;
  /** Product name, used to pick a realistic per-piece weight (banana ≈ 120 g). */
  name?: string | null;
  calories_per_100g?: number | null;
  protein_per_100g?: number | null;
  fat_per_100g?: number | null;
  carbs_per_100g?: number | null;
  /** Where the item's own values came from; decides whether a rule applies. */
  nutrition_source?: string | null;
}

export interface MealNutritionTotals {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  /**
   * Weight of the ingredients these totals were summed over, which is the
   * cooked batch — what a portion has to be measured against.
   */
  grams: number;
  /** At least one ingredient had per-100g nutrition data. */
  hasAny: boolean;
  /** At least one ingredient was skipped for missing nutrition data. */
  skippedAny: boolean;
}

export interface PortionNutrition {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

/**
 * Grams in one counted unit of the product, which is one of two things:
 *   - a piece weight, for products people count individually (egg ≈ 60 g) —
 *     the user's own value first, then the catalog's
 *   - the pack that "1 pcs" stands for, for products sold by weight or volume
 *     (a pot of yogurt ≈ 450 g): everything is added to the fridge as pieces,
 *     including the products the catalog measures in g/ml
 *
 * Returns null when neither is known, so the caller leaves the ingredient out
 * instead of inventing a weight for it.
 */
function gramsPerCountedUnit(productName?: string | null): number | null {
  const key = getCanonicalProductKey(productName || '');

  const pieceWeight = getPieceWeightG(productName, key);
  if (pieceWeight != null && pieceWeight > 0) return pieceWeight;

  // Always a weight or volume unit, so this resolves on the first branch below.
  const pack = getPackageEstimateById(key);
  if (pack) return estimateGramsForUnit(pack.amount, pack.unit);

  return null;
}

/**
 * Millilitres in one of the spoon and cup measures recipes are written in.
 *
 * These are volumes, and the ml ≈ g heuristic this file already runs on carries
 * them the rest of the way. They have to be listed: without them a spoon falls
 * through to the counted-unit branch below, where "2 tbsp" of a product sold in
 * 500 ml bottles reads as two whole bottles, and the bottle in the fridge is
 * emptied for the two spoons a recipe poured.
 *
 * Deliberately here rather than in `toMetricBase`, which is what a recipe's
 * written amount is displayed and merged through: a recipe asking for a cup of
 * rice is asking for a cup, and that must keep saying "1 cup". This table is
 * only ever asked how much a spoon weighs. `cup` matches `toMetricBase`'s own
 * figure so a product stored in ml and one stored in g agree on it.
 */
const ML_PER_SPOON_UNIT: Record<string, number> = {
  tsp: 5,
  teaspoon: 5,
  teaspoons: 5,
  tbsp: 15,
  tbs: 15,
  tablespoon: 15,
  tablespoons: 15,
  cup: 236.588,
  cups: 236.588,
  // A pinch is a sixteenth of a teaspoon, a dash an eighth.
  pinch: 5 / 16,
  pinches: 5 / 16,
  dash: 5 / 8,
  dashes: 5 / 8,
};

/**
 * Estimate grams from a quantity + unit (same heuristics as the insight
 * event tracker: ml ≈ g for water-like foods). Piece-based units are converted
 * through the product's own piece or pack weight; 0 when that is unknown, which
 * makes the caller skip the ingredient rather than guess its weight.
 */
export function estimateGramsForUnit(
  quantity: number,
  unit: string,
  productName?: string | null,
): number {
  const u = (unit || '').toLowerCase().trim();
  if (['g', 'grams', 'gram'].includes(u)) return quantity;
  if (['kg', 'kilograms', 'kilogram'].includes(u)) return quantity * 1000;
  if (['ml', 'milliliters', 'milliliter'].includes(u)) return quantity;
  if (['l', 'liters', 'liter', 'litres', 'litre'].includes(u)) return quantity * 1000;
  if (['oz', 'ounces', 'ounce'].includes(u)) return quantity * 28.35;
  if (['lb', 'lbs', 'pounds', 'pound'].includes(u)) return quantity * 453.6;
  const mlPerSpoon = ML_PER_SPOON_UNIT[u];
  if (mlPerSpoon != null) return quantity * mlPerSpoon;
  return quantity * (gramsPerCountedUnit(productName) ?? 0);
}

/**
 * Sum nutrition over the used ingredients, each resolved through the user's
 * product rules first. An ingredient counts only when both its calories and
 * its weight are known; missing macro fields contribute 0 to that macro but
 * still flag the entry as counted.
 */
export function computeUsedItemsNutrition(entries: UsedNutritionEntry[]): MealNutritionTotals {
  let kcal = 0;
  let protein = 0;
  let fat = 0;
  let carbs = 0;
  let totalGrams = 0;
  let hasAny = false;
  let skippedAny = false;

  for (const entry of entries) {
    const quantity = Number(entry.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      // An amount of zero means the used amount could not be worked out, not
      // that nothing was used — a 10 g pour of oil arrived here as "0 pieces".
      // The total is short by whatever it was, so the entry is an estimate.
      skippedAny = true;
      continue;
    }

    const nutrition = resolveNutritionPer100g(entry);
    if (nutrition.calories == null) {
      skippedAny = true;
      continue;
    }

    const grams = estimateGramsForUnit(quantity, entry.unit, entry.name);
    if (grams <= 0) {
      skippedAny = true;
      continue;
    }

    hasAny = true;
    totalGrams += grams;
    const factor = grams / 100;
    kcal += nutrition.calories * factor;
    if (nutrition.protein != null) protein += nutrition.protein * factor;
    if (nutrition.fat != null) fat += nutrition.fat * factor;
    if (nutrition.carbs != null) carbs += nutrition.carbs * factor;
  }

  return { kcal, protein, fat, carbs, grams: totalGrams, hasAny, skippedAny };
}

/**
 * A main dish serving lands in this band. Outside it the stored figure is not
 * believed and the caller recomputes from ingredients instead of showing it.
 * Deliberately wide: it is a guard against garbage, not a second opinion.
 */
const MIN_PLAUSIBLE_KCAL_PER_SERVING = 50;
const MAX_PLAUSIBLE_KCAL_PER_SERVING = 1500;

/**
 * The recipe's own per-serving nutrition, or null when it is missing or
 * implausible.
 *
 * These four fields are the single source of truth for a recipe's nutrition:
 * every write path divides by servings before storing, so they are already one
 * portion and are used as they are. They are what the card chips and the
 * "per serving" block show, so the logged meal must come from here too.
 */
export function recipePerServingNutrition(recipe: {
  calories?: number | null;
  protein?: number | null;
  fats?: number | null;
  carbs?: number | null;
} | null | undefined): PortionNutrition | null {
  const kcal = Number(recipe?.calories);
  if (!Number.isFinite(kcal)) return null;
  if (kcal < MIN_PLAUSIBLE_KCAL_PER_SERVING || kcal > MAX_PLAUSIBLE_KCAL_PER_SERVING) return null;
  const macro = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };
  return {
    kcal: Math.round(kcal),
    protein: macro(recipe?.protein),
    fat: macro(recipe?.fats),
    carbs: macro(recipe?.carbs),
  };
}

/**
 * One portion of a cooked dish, in grams.
 *
 * A recipe's own "servings" is whatever number the recipe author picked, so the
 * same 300 kcal could be a third of one recipe's serving and twice another's.
 * A portion is therefore a fixed weight of finished dish, which makes the figure
 * on one recipe comparable with the figure on the next.
 */
export const PORTION_GRAMS = 250;

/** Pure fat is 884 kcal/100g; a cooked dish cannot beat it. */
const MIN_PLAUSIBLE_KCAL_PER_100G = 5;
const MAX_PLAUSIBLE_KCAL_PER_100G = 900;

/**
 * Nutrition in 100 g of the finished dish, or null when it cannot be derived.
 *
 * The stored fields are one serving while `total_weight_g` is the whole batch,
 * so the serving count is what ties them together. The stored `*_per_100g`
 * columns divide the two directly without it and are therefore short by exactly
 * a factor of `servings`, which is why they are not read here.
 */
export function recipeNutritionPer100g(
  recipe:
    | {
        calories?: number | null;
        protein?: number | null;
        fats?: number | null;
        carbs?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
): PortionNutrition | null {
  const kcalPerServing = Number(recipe?.calories);
  const servings = Number(recipe?.servings);
  const weightG = Number(recipe?.total_weight_g);
  if (!Number.isFinite(kcalPerServing) || kcalPerServing <= 0) return null;
  if (!Number.isFinite(servings) || servings <= 0) return null;
  if (!Number.isFinite(weightG) || weightG <= 0) return null;
  const kcal = ((kcalPerServing * servings) / weightG) * 100;
  // Nothing edible is denser than pure fat, so a figure above that means one of
  // the three inputs is wrong and no portion can be derived from it.
  if (kcal < MIN_PLAUSIBLE_KCAL_PER_100G || kcal > MAX_PLAUSIBLE_KCAL_PER_100G) return null;
  const per100g = (value: unknown): number => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return ((n * servings) / weightG) * 100;
  };
  return {
    kcal,
    protein: per100g(recipe?.protein),
    fat: per100g(recipe?.fats),
    carbs: per100g(recipe?.carbs),
  };
}

/** Calories in 100 g of the finished dish, for the recipe chips. */
export function recipeKcalPer100g(
  recipe:
    | {
        calories?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
): number | null {
  const per100g = recipeNutritionPer100g(recipe);
  return per100g ? Math.round(per100g.kcal) : null;
}

/**
 * One PORTION_GRAMS portion of the dish, or null when the batch weight is
 * unknown and a portion therefore cannot be weighed out.
 */
export function recipePortionNutrition(
  recipe:
    | {
        calories?: number | null;
        protein?: number | null;
        fats?: number | null;
        carbs?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
): PortionNutrition | null {
  const per100g = recipeNutritionPer100g(recipe);
  if (!per100g) return null;
  const factor = PORTION_GRAMS / 100;
  return {
    kcal: Math.round(per100g.kcal * factor),
    protein: Math.round(per100g.protein * factor),
    fat: Math.round(per100g.fat * factor),
    carbs: Math.round(per100g.carbs * factor),
  };
}

/**
 * How many PORTION_GRAMS portions the batch yields, or null when the recipe is
 * not on the portion basis.
 *
 * Gated on `recipeNutritionPer100g` so that price and nutrition are always
 * quoted against the same thing: a recipe whose weight is missing or whose
 * density is implausible stays on its own servings for both.
 */
export function recipePortionCount(
  recipe:
    | {
        calories?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
): number | null {
  if (!recipeNutritionPer100g(recipe)) return null;
  const weightG = Number(recipe?.total_weight_g);
  return weightG / PORTION_GRAMS;
}

/**
 * What one PORTION_GRAMS portion costs, given the recipe's stored cost per
 * serving. Null when the recipe is not on the portion basis.
 *
 * Invariant to the servings the user picked: scaling a recipe up buys more
 * portions at the same price each, it does not change what 250 g costs.
 */
export function recipeCostPerPortion(
  recipe:
    | {
        calories?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
  costPerServing: number | null | undefined,
): number | null {
  const portionsPerBatch = recipePortionCount(recipe);
  const servings = Number(recipe?.servings);
  const cost = Number(costPerServing);
  if (portionsPerBatch == null || !(portionsPerBatch > 0)) return null;
  if (!Number.isFinite(cost) || cost <= 0) return null;
  if (!Number.isFinite(servings) || servings <= 0) return null;
  return (cost * servings) / portionsPerBatch;
}

/**
 * What a recipe costs this user, on the same basis its nutrition is quoted on:
 * one PORTION_GRAMS portion where the batch weight allows it, otherwise one of
 * the recipe's own servings.
 *
 * The stored cost is a USD base built from US retail prices, so converting it
 * straight into the user's currency only restates a US price in local money. It
 * is scaled to the country's price level and biased upward first, the same way
 * shopping list estimates are.
 *
 * Every surface that shows a recipe price goes through here, so the card and the
 * detail screen cannot quote two different numbers for the same dish.
 */
export function recipeDisplayCost(
  recipe:
    | {
        calories?: number | null;
        servings?: number | null;
        total_weight_g?: number | null;
      }
    | null
    | undefined,
  costPerServing: number | null | undefined,
  countryCode?: string,
): { amountUSD: number; isPortionBasis: boolean } | null {
  const perPortion = recipeCostPerPortion(recipe, costPerServing);
  const base = perPortion ?? Number(costPerServing);
  if (!Number.isFinite(base) || base <= 0) return null;
  return {
    amountUSD: countryAdjustedPriceUSD(base, countryCode),
    isPortionBasis: perPortion != null,
  };
}

/**
 * One portion of a dish cooked from the used ingredients, or null when nothing
 * could be weighed.
 *
 * The ingredients ARE the batch here, there being no recipe to read a weight
 * from, so a portion is PORTION_GRAMS of their combined weight — the same plate
 * `recipePortionNutrition` serves, which is what makes the two flows agree.
 * Dividing the batch by the servings the user names cannot do this: answering
 * "1" declares the whole batch to be one plate, which turned a whole pineapple
 * and half a kilo of grapes into a 785 kcal portion.
 *
 * A batch lighter than one portion is itself the portion — no one eats more of
 * a dish than was cooked.
 */
export function usedItemsPortionNutrition(
  totals: MealNutritionTotals,
): PortionNutrition | null {
  if (!totals.hasAny || !Number.isFinite(totals.grams) || totals.grams <= 0) return null;
  const factor = Math.min(PORTION_GRAMS, totals.grams) / totals.grams;
  return {
    kcal: Math.round(totals.kcal * factor),
    protein: Math.round(totals.protein * factor),
    fat: Math.round(totals.fat * factor),
    carbs: Math.round(totals.carbs * factor),
  };
}

/** The portions eaten, from one portion's nutrition. */
export function scalePortion(portion: PortionNutrition, portions: number): PortionNutrition {
  const factor = Math.max(Number(portions) || 1, 0);
  return {
    kcal: Math.round(portion.kcal * factor),
    protein: Math.round(portion.protein * factor),
    fat: Math.round(portion.fat * factor),
    carbs: Math.round(portion.carbs * factor),
  };
}

/** One person's portion: total recipe nutrition divided by servings, rounded. */
export function perPortionNutrition(
  totals: MealNutritionTotals,
  servings: number,
): PortionNutrition {
  const divisor = Math.max(Number(servings) || 1, 0.5);
  return {
    kcal: Math.round(totals.kcal / divisor),
    protein: Math.round(totals.protein / divisor),
    fat: Math.round(totals.fat / divisor),
    carbs: Math.round(totals.carbs / divisor),
  };
}
