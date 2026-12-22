/**
 * Deterministic nutrition math (Holo upgrade B4.4).
 *
 * Every kcal or macro figure the app shows comes through this file, from a
 * database value and an amount — never from a model. The functions are pure,
 * take plain numbers and return plain numbers, so they can be covered to the
 * last branch and reused by the server, the backfill and the evaluation
 * harness without side effects.
 *
 * Rounding: kcal to a whole number, macros to 0.1 g. Rounding happens at the
 * edge (per item, per total), never in the middle of a sum, so a meal of ten
 * items does not drift by ten half-grams.
 */

export interface Per100 {
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
}

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export type Confidence = 'low' | 'med' | 'high';

export interface MealItemInput extends Macros {
  confidence: Confidence;
}

export interface MealTotals extends Macros {
  /** Present only when at least one item is low confidence. */
  kcal_low: number | null;
  kcal_high: number | null;
}

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export type InputUnit = 'g' | 'ml' | 'pcs' | 'cup' | 'tbsp' | 'tsp' | 'slice' | 'serving';

/** What a food must carry for toGrams to convert a non-gram unit. */
export interface UnitSource {
  /** g per ml, from the density table only. */
  density_g_ml?: number | null;
  /** Grams per unit as reported by the database, per unit name. */
  serving_g?: Partial<Record<Exclude<InputUnit, 'g' | 'ml'>, number | null>> | null;
}

export interface GramsResult {
  grams: number;
  conversion_source: 'db_serving' | 'user_weight' | 'density_table';
}

export const LOW_CONFIDENCE_BAND = 0.3;
export const PORTIONS = [0.5, 1, 1.5] as const;
export type Portion = (typeof PORTIONS)[number];

export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const KCAL_TARGET_MIN = 1200;
export const KCAL_TARGET_MAX = 4000;

export function roundKcal(value: number): number {
  return Math.round(value);
}

export function roundMacro(value: number): number {
  return Math.round(value * 10) / 10;
}

/** itemMacros = per100 × grams / 100 */
export function itemMacros(per100: Per100, grams: number): Macros {
  if (!(grams > 0) || !Number.isFinite(grams)) {
    throw new RangeError('grams must be a positive finite number');
  }
  const factor = grams / 100;
  return {
    kcal: roundKcal(per100.kcal_100g * factor),
    protein_g: roundMacro(per100.protein_100g * factor),
    carbs_g: roundMacro(per100.carbs_100g * factor),
    fat_g: roundMacro(per100.fat_100g * factor),
  };
}

/**
 * mealTotal = Σ items; kcal_low/high = Σ with low-confidence items at ±30 %,
 * null when no item is low confidence.
 */
export function mealTotal(items: readonly MealItemInput[]): MealTotals {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let low = 0;
  let high = 0;
  let hasLow = false;

  for (const item of items) {
    kcal += item.kcal;
    protein += item.protein_g;
    carbs += item.carbs_g;
    fat += item.fat_g;
    if (item.confidence === 'low') {
      hasLow = true;
      low += item.kcal * (1 - LOW_CONFIDENCE_BAND);
      high += item.kcal * (1 + LOW_CONFIDENCE_BAND);
    } else {
      low += item.kcal;
      high += item.kcal;
    }
  }

  return {
    kcal: roundKcal(kcal),
    protein_g: roundMacro(protein),
    carbs_g: roundMacro(carbs),
    fat_g: roundMacro(fat),
    kcal_low: hasLow ? roundKcal(low) : null,
    kcal_high: hasLow ? roundKcal(high) : null,
  };
}

/** kcal may differ from 4·protein + 4·carbs + 9·fat by this share (fibre, alcohol, rounding) or KCAL_ATWATER_SLACK kcal. */
export const KCAL_ATWATER_TOLERANCE = 0.25;
export const KCAL_ATWATER_SLACK = 25;

/**
 * Per-100 g values that can describe real food: no negative or non-finite
 * value, macros within 100 g, and kcal that agree with the macros. A kJ figure
 * filed as kcal, or a row missing its fat, fails here.
 */
export function per100Consistent(p: Per100): boolean {
  const values = [p.kcal_100g, p.protein_100g, p.carbs_100g, p.fat_100g];
  if (values.some((v) => !Number.isFinite(v) || v < 0)) return false;
  if (p.protein_100g + p.carbs_100g + p.fat_100g > 100) return false;
  const fromMacros = 4 * p.protein_100g + 4 * p.carbs_100g + 9 * p.fat_100g;
  return Math.abs(fromMacros - p.kcal_100g) <= Math.max(KCAL_ATWATER_SLACK, p.kcal_100g * KCAL_ATWATER_TOLERANCE);
}

/* ------------------------------------------------------- portion estimate */

/**
 * The narrowest range a portion judged by eye may carry, as a share of the
 * estimate either way. A photo without a size reference never pins grams
 * exactly, so a model range tighter than this is widened to it.
 */
export const PORTION_MIN_BAND: Record<Confidence, number> = { high: 0.1, med: 0.2, low: 0.3 };
/** A range end further than this factor from the estimate is cut back to it. */
export const PORTION_MAX_RATIO = 3;

export interface PortionRange {
  grams_min: number;
  grams: number;
  grams_max: number;
  /** Mean of the triangular distribution min · most likely · max: the most likely weight, pulled toward the longer side. */
  grams_recommended: number;
}

/**
 * The realistic weight range around a most-likely estimate. The ends are
 * ordered around the estimate, clipped to PORTION_MAX_RATIO and widened to
 * PORTION_MIN_BAND; the recommended weight is (min + estimate + max) / 3, so it
 * equals the estimate for an even range and moves only when one side is longer.
 */
export function portionRange(grams: number, min: number | null | undefined, max: number | null | undefined, confidence: Confidence): PortionRange {
  if (!(grams > 0) || !Number.isFinite(grams)) {
    throw new RangeError('grams must be a positive finite number');
  }
  const band = PORTION_MIN_BAND[confidence];
  let lo = min != null && Number.isFinite(min) ? Math.min(min, grams) : grams;
  let hi = max != null && Number.isFinite(max) ? Math.max(max, grams) : grams;
  lo = Math.min(Math.max(lo, grams / PORTION_MAX_RATIO), grams * (1 - band));
  hi = Math.max(Math.min(hi, grams * PORTION_MAX_RATIO), grams * (1 + band));
  return {
    grams_min: Math.max(1, Math.round(lo)),
    grams,
    grams_max: Math.round(hi),
    grams_recommended: Math.max(1, Math.round((lo + grams + hi) / 3)),
  };
}

export interface EstimatedItem {
  per100: Per100;
  range: PortionRange;
}

export interface MealEstimate {
  /** Σ items at their most likely weight. */
  estimate: Macros;
  /** Σ items at their range ends: portion misjudgement on one photo tends to run the same way for every item. */
  kcal_min: number;
  kcal_max: number;
  /** Σ items at their recommended weight; the macros are the same items' macros, never rescaled to a rounded kcal. */
  recommended: Macros;
}

/**
 * How far a photo meal's likely kcal may reach from its estimate on its longer
 * side: a quarter of the estimate, held between 100 and 150 kcal. A range
 * already narrower than that is kept as it is.
 */
export const MEAL_RANGE_SIDE = { share: 0.25, min_kcal: 100, max_kcal: 150 } as const;

export function mealRangeSide(estimateKcal: number): number {
  return Math.min(MEAL_RANGE_SIDE.max_kcal, Math.max(MEAL_RANGE_SIDE.min_kcal, estimateKcal * MEAL_RANGE_SIDE.share));
}

/**
 * Every item's range drawn toward its estimate by one factor, so the meal's
 * longer side lands on mealRangeSide and the shorter one inside it. One factor
 * for both sides keeps the range uneven like the uncertainty (and the
 * recommendation on the likelier side); items keep their relative spread, ends
 * round toward the estimate so the cap holds, and the recommended weight is
 * re-taken from the new ends.
 */
export function capMealRange(items: readonly EstimatedItem[]): EstimatedItem[] {
  const kcalAt = (pick: (r: PortionRange) => number) => items.reduce((s, i) => s + (i.per100.kcal_100g * pick(i.range)) / 100, 0);
  const estimate = kcalAt((r) => r.grams);
  const side = mealRangeSide(estimate);
  const widest = Math.max(estimate - kcalAt((r) => r.grams_min), kcalAt((r) => r.grams_max) - estimate);
  if (!(widest > side)) return [...items];
  const f = side / widest;
  return items.map(({ per100, range }) => {
    const lo = Math.max(1, Math.ceil(range.grams - (range.grams - range.grams_min) * f));
    const hi = Math.floor(range.grams + (range.grams_max - range.grams) * f);
    return { per100, range: { grams: range.grams, grams_min: lo, grams_max: hi, grams_recommended: Math.max(1, Math.round((lo + range.grams + hi) / 3)) } };
  });
}

/** The meal at its most likely, lowest, highest and recommended weights, every figure per-100 g × grams. */
export function mealEstimate(items: readonly EstimatedItem[]): MealEstimate {
  const at = (pick: (r: PortionRange) => number): Macros => {
    const rows = items.map((i) => ({ ...itemMacros(i.per100, pick(i.range)), confidence: 'high' as Confidence }));
    const t = mealTotal(rows);
    return { kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g };
  };
  return {
    estimate: at((r) => r.grams),
    kcal_min: at((r) => r.grams_min).kcal,
    kcal_max: at((r) => r.grams_max).kcal,
    recommended: at((r) => r.grams_recommended),
  };
}

/**
 * scaleMacros = stored × newAmount / oldAmount. Used when a logged item's
 * grams are corrected: its stored values came from database per-100 g figures,
 * so the new figures are the same figures at the new amount.
 */
export function scaleMacros(stored: Macros, oldAmount: number, newAmount: number): Macros {
  if (!(oldAmount > 0) || !(newAmount > 0) || !Number.isFinite(oldAmount) || !Number.isFinite(newAmount)) {
    throw new RangeError('amounts must be positive finite numbers');
  }
  const factor = newAmount / oldAmount;
  return {
    kcal: roundKcal(stored.kcal * factor),
    protein_g: roundMacro(stored.protein_g * factor),
    carbs_g: roundMacro(stored.carbs_g * factor),
    fat_g: roundMacro(stored.fat_g * factor),
  };
}

/**
 * per100gCooked = dish total × 100 / finished weight. The finished weight is
 * what the user weighed after cooking, so water lost or gained in the pan is
 * already in it; the range scales with the total.
 */
export function per100gCooked(total: MealTotals, cookedGrams: number): MealTotals {
  if (!(cookedGrams > 0) || !Number.isFinite(cookedGrams)) {
    throw new RangeError('cookedGrams must be a positive finite number');
  }
  const factor = 100 / cookedGrams;
  return {
    kcal: roundKcal(total.kcal * factor),
    protein_g: roundMacro(total.protein_g * factor),
    carbs_g: roundMacro(total.carbs_g * factor),
    fat_g: roundMacro(total.fat_g * factor),
    kcal_low: total.kcal_low == null ? null : roundKcal(total.kcal_low * factor),
    kcal_high: total.kcal_high == null ? null : roundKcal(total.kcal_high * factor),
  };
}

/** servingFromRecipe = per_serving × portion, portion ∈ {0.5, 1, 1.5} */
export function servingFromRecipe(perServing: Macros, portion: number): Macros {
  if (!(PORTIONS as readonly number[]).includes(portion)) {
    throw new RangeError('portion must be 0.5, 1 or 1.5');
  }
  return {
    kcal: roundKcal(perServing.kcal * portion),
    protein_g: roundMacro(perServing.protein_g * portion),
    carbs_g: roundMacro(perServing.carbs_g * portion),
    fat_g: roundMacro(perServing.fat_g * portion),
  };
}

/** Mifflin-St Jeor. Male +5, female −161. */
export function bmr(sex: Sex, weightKg: number, heightCm: number, ageYears: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return sex === 'male' ? base + 5 : base - 161;
}

export function tdee(bmrValue: number, level: ActivityLevel): number {
  return bmrValue * ACTIVITY_MULTIPLIER[level];
}

/** kcal_target = round(tdee / 10) × 10, clamped to 1200..4000 */
export function kcalTarget(tdeeValue: number): number {
  const rounded = Math.round(tdeeValue / 10) * 10;
  if (rounded < KCAL_TARGET_MIN) return KCAL_TARGET_MIN;
  if (rounded > KCAL_TARGET_MAX) return KCAL_TARGET_MAX;
  return rounded;
}

export interface FormulaInput {
  sex: Sex;
  weight_kg: number;
  height_cm: number;
  birth_year: number;
  activity_level: ActivityLevel;
}

export function ageFromBirthYear(birthYear: number, now: Date = new Date()): number {
  return now.getUTCFullYear() - birthYear;
}

/** The whole formula path in one call; the only way the server computes a target. */
export function kcalTargetFromFormula(input: FormulaInput, now: Date = new Date()): number {
  const age = ageFromBirthYear(input.birth_year, now);
  return kcalTarget(tdee(bmr(input.sex, input.weight_kg, input.height_cm, age), input.activity_level));
}

/* ------------------------------------------------------------ weight goal */

/** One kg of body weight ≈ 7 700 kcal; the usual planning figure, not a promise. */
export const KCAL_PER_KG = 7700;
export const WEIGHT_GOAL_PACES = [0.25, 0.5, 0.75] as const;
export type WeightGoalPace = (typeof WEIGHT_GOAL_PACES)[number];

export interface WeightGoalSuggestion {
  /** Upkeep: the Mifflin TDEE rounded to 10, the number the deficit is taken from. */
  tdee: number;
  direction: 'lose' | 'gain' | 'keep';
  /** Daily kcal below (lose) or above (gain) upkeep for the chosen pace; 0 when keeping. */
  deficit: number;
  /** The daily target Holo suggests, rounded to 10 and clamped to 1200..4000. */
  suggested_kcal: number;
  /** Whole weeks to the goal at the pace, after the clamp; 0 when keeping. */
  weeks: number;
  /** The clamp cut the deficit, so the weeks are stretched accordingly. */
  floored: boolean;
}

/**
 * Suggested daily kcal for reaching `goalWeightKg` at `paceKgWeek`: upkeep minus
 * (or plus) pace × 7 700 / 7, rounded to 10 and clamped to 1200..4000. When the
 * clamp cuts the deficit, the weeks grow to match the deficit actually left;
 * never below the floor. Deterministic; the only way the server suggests one.
 */
export function weightGoalSuggestion(input: FormulaInput, goalWeightKg: number, paceKgWeek: number, now: Date = new Date()): WeightGoalSuggestion {
  const age = ageFromBirthYear(input.birth_year, now);
  const upkeep = Math.round(tdee(bmr(input.sex, input.weight_kg, input.height_cm, age), input.activity_level) / 10) * 10;
  const delta = goalWeightKg - input.weight_kg;
  if (Math.abs(delta) < 0.05 || !(paceKgWeek > 0)) {
    return { tdee: upkeep, direction: 'keep', deficit: 0, suggested_kcal: kcalTarget(upkeep), weeks: 0, floored: false };
  }
  const direction = delta < 0 ? 'lose' : 'gain';
  const wanted = Math.round((paceKgWeek * KCAL_PER_KG) / 7);
  const suggested = kcalTarget(direction === 'lose' ? upkeep - wanted : upkeep + wanted);
  const actual = Math.abs(upkeep - suggested);
  const floored = actual + 5 < wanted;
  const weeklyKg = (actual * 7) / KCAL_PER_KG;
  const weeks = weeklyKg > 0 ? Math.ceil(Math.abs(delta) / weeklyKg) : 0;
  return { tdee: upkeep, direction, deficit: actual, suggested_kcal: suggested, weeks, floored };
}

/**
 * toGrams(amount, unit, food): g passes through; ml only with a density from
 * the table; serving/slice/pcs/cup/tbsp/tsp only when the database provides a
 * gram weight for that unit. Anything else is null — the item stays
 * unresolved and is excluded from the total, which then says what is missing.
 */
export function toGrams(amount: number, unit: InputUnit, food?: UnitSource | null): GramsResult | null {
  if (!(amount > 0) || !Number.isFinite(amount)) return null;

  if (unit === 'g') {
    return { grams: round2(amount), conversion_source: 'user_weight' };
  }

  if (unit === 'ml') {
    const density = food?.density_g_ml;
    if (density == null || !(density > 0)) return null;
    return { grams: round2(amount * density), conversion_source: 'density_table' };
  }

  const perUnit = food?.serving_g?.[unit];
  if (perUnit == null || !(perUnit > 0)) return null;
  return { grams: round2(amount * perUnit), conversion_source: 'db_serving' };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface RecipeIngredientMacros extends Macros {
  /** Stable id so removals can be matched. */
  key: string;
}

export interface AdaptedRecipeInput {
  servings: number;
  original: readonly RecipeIngredientMacros[];
  removedKeys: readonly string[];
  replacements: readonly Macros[];
}

export interface AdaptedRecipeResult {
  perServing: Macros;
  total: Macros;
  /** per-serving kcal difference against the original recipe (negative = lighter). */
  kcalDiffPerServing: number;
}

/**
 * adaptedRecipe = original − removed ingredients + replacements, recomputed
 * per serving. Grams for the replacements come from the rule ratio or the
 * model; their macros come from the database — this function only adds.
 */
export function adaptedRecipe(input: AdaptedRecipeInput): AdaptedRecipeResult {
  if (!(input.servings > 0) || !Number.isInteger(input.servings)) {
    throw new RangeError('servings must be a positive integer');
  }
  const removed = new Set(input.removedKeys);

  const sum = (acc: Macros, m: Macros): Macros => ({
    kcal: acc.kcal + m.kcal,
    protein_g: acc.protein_g + m.protein_g,
    carbs_g: acc.carbs_g + m.carbs_g,
    fat_g: acc.fat_g + m.fat_g,
  });
  const zero: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

  const originalTotal = input.original.reduce<Macros>(sum, zero);
  const keptTotal = input.original.filter((i) => !removed.has(i.key)).reduce<Macros>(sum, zero);
  const total = input.replacements.reduce<Macros>(sum, keptTotal);

  const perServing: Macros = {
    kcal: roundKcal(total.kcal / input.servings),
    protein_g: roundMacro(total.protein_g / input.servings),
    carbs_g: roundMacro(total.carbs_g / input.servings),
    fat_g: roundMacro(total.fat_g / input.servings),
  };
  const originalPerServingKcal = roundKcal(originalTotal.kcal / input.servings);

  return {
    perServing,
    total: {
      kcal: roundKcal(total.kcal),
      protein_g: roundMacro(total.protein_g),
      carbs_g: roundMacro(total.carbs_g),
      fat_g: roundMacro(total.fat_g),
    },
    kcalDiffPerServing: perServing.kcal - originalPerServingKcal,
  };
}

/** Per-serving macros for a whole recipe from its grounded ingredients. */
export function recipePerServing(ingredients: readonly Macros[], servings: number): Macros {
  if (!(servings > 0) || !Number.isInteger(servings)) {
    throw new RangeError('servings must be a positive integer');
  }
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const i of ingredients) {
    kcal += i.kcal;
    protein += i.protein_g;
    carbs += i.carbs_g;
    fat += i.fat_g;
  }
  return {
    kcal: roundKcal(kcal / servings),
    protein_g: roundMacro(protein / servings),
    carbs_g: roundMacro(carbs / servings),
    fat_g: roundMacro(fat / servings),
  };
}
