/**
 * S3b — recompute `recipes_core` per-serving nutrition from database values.
 *
 * Pure decision logic, no I/O. The CLI in `scripts/nutritionBackfill.ts` reads
 * the rows, grounds each distinct ingredient name once (FatSecret / OFF via
 * `ground.ts`), feeds the outcomes in here and writes only what this module
 * marks `computed`. Everything else keeps `nutrition_source='model'` and is
 * excluded from the Kcal flows, exactly as S1 left it.
 *
 * A recipe is `computed` only when
 *   - servings is a positive integer and there is at least one ingredient,
 *   - the grounded share of the batch weight is at least GROUNDED_SHARE_MIN,
 *   - no more than GUESSED_SHARE_MAX of the weight comes from a blind piece
 *     guess (`ingredientWeight.ts` falls back to 50 g per counted item),
 *   - the result is physically plausible (kcal per serving and per 100 g bands).
 *
 * Nothing here comes from a model: weights come from the recipe row plus the
 * cooking-density / piece table, nutrition from the grounded food, math from
 * `math.ts`.
 */

import { itemMacros, per100Consistent, recipePerServing, type Macros } from './math.js';
import { NO_TRUSTED_SOURCE, plainProductMatch, type UsdaRef } from './recipeRefs.js';
import type { GroundOutcome } from './types.js';
import { ingredientGrams, gramsInName, type WeighableIngredient } from '../utils/ingredientWeight.js';

export const GROUNDED_SHARE_MIN = 0.9;
export const GUESSED_SHARE_MAX = 0.1;
export const KCAL_PER_SERVING_MIN = 20;
export const KCAL_PER_SERVING_MAX = 2500;
export const KCAL_PER_100G_MIN = 5;
export const KCAL_PER_100G_MAX = 900;

export interface RecipeRow {
  id: string;
  title?: string | null;
  servings: number | null;
  ingredients: WeighableIngredient[] | null;
  nutrition_source?: 'model' | 'db_computed' | 'editorial' | null;
}

export type WeightConfidence = 'exact' | 'table' | 'guess' | 'none';

export interface WeighedIngredient {
  name: string;
  /** Name after `cleanIngredientName`, used as the grounding key. */
  key: string;
  grams: number;
  confidence: WeightConfidence;
}

export type SkipReason =
  | 'editorial'
  | 'no_servings'
  | 'no_ingredients'
  | 'no_weight'
  | 'weights_guessed'
  | 'coverage_low'
  | 'implausible';

export type RecipeDecision =
  | {
      status: 'computed';
      perServing: Macros;
      groundedShare: number;
      guessedShare: number;
      batchGrams: number;
      unmatched: string[];
    }
  | { status: 'skipped'; reason: SkipReason; unmatched: string[]; detail?: string };

const FILLER = /\b(to taste|optional|for serving|for garnish|as needed|or more|if needed|fresh|chopped|diced|sliced|minced|grated|crushed|peeled|large|small|medium|finely|roughly|cooked|raw|boneless|skinless)\b/gi;

/**
 * Turn a recipe ingredient line into something a food database can search:
 * "Cooked potatoes, cubes - 1200 g (42.33 oz)" → "potatoes". Keeps the first
 * comma-separated part, drops amounts, parentheticals and preparation words.
 */
export function cleanIngredientName(raw: string | null | undefined): string {
  let s = String(raw ?? '').toLowerCase();
  s = s.replace(/\([^)]*\)/g, ' ');
  s = s.split(/[,;–—-]\s/)[0] ?? s;
  s = s.replace(/\d+([.,]\d+)?\s*(g|kg|ml|l|oz|lb|cups?|tbsp|tsp|pcs?|pieces?)\b/gi, ' ');
  s = s.replace(/\d+([.,/]\d+)?/g, ' ');
  s = s.replace(FILLER, ' ');
  s = s.replace(/[^\p{L}\p{N}\s'-]/gu, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** Weight of one ingredient line with how much the number can be trusted. */
export function weighIngredient(ingredient: WeighableIngredient): WeighedIngredient {
  const name = String(ingredient?.name ?? '');
  const key = cleanIngredientName(name);
  const grams = ingredientGrams(ingredient);
  if (!(grams > 0)) return { name, key, grams: 0, confidence: 'none' };

  const quantity = typeof ingredient.quantity === 'number' ? ingredient.quantity : parseFloat(String(ingredient.quantity ?? ''));
  const unit = String(ingredient?.unit ?? '').toLowerCase().trim();
  const hasQuantity = Number.isFinite(quantity) && quantity > 0;

  if (!hasQuantity) {
    // Weight came from the name ("… - 1200 g").
    return { name, key, grams, confidence: gramsInName(name) > 0 ? 'exact' : 'none' };
  }
  if (/^(g|gram|grams|kg|kilogram|kilograms|oz|ounce|ounces|lb|pound|pounds)$/.test(unit)) {
    return { name, key, grams, confidence: 'exact' };
  }
  // Counted items: ingredientWeight.ts falls back to 50 g per piece (or the bare
  // count above 10) when the name is not in its piece table. Probe the table
  // with a count of 11: a listed item weighs ≥ 5 g each, so 11 g back means the
  // table had no entry and the weight is a blind guess.
  const counted = unit === '' || /^(piece|pieces|pcs|unit|units|whole)$/.test(unit);
  const inPieceTable = ingredientGrams({ name, quantity: 11, unit: 'piece' }) !== 11;
  if (counted && !inPieceTable) {
    return { name, key, grams, confidence: 'guess' };
  }
  return { name, key, grams, confidence: 'table' };
}

/** Distinct grounding keys across many rows, for the quota plan. */
export function collectIngredientKeys(rows: readonly RecipeRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const ing of row.ingredients ?? []) {
      const key = cleanIngredientName(ing?.name);
      if (key.length < 2) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

const COOKED_LINE = /\b(cooked|boiled|steamed|canned|drained)\b/i;
const DRY_REFERENCE_KCAL_100G = 250;

/**
 * cleanIngredientName drops "cooked", so "Lentils, cooked - 300 g" grounds as
 * "lentils"; the ingredient catalog holds the dry USDA reference (352 kcal),
 * which would count cooked weight at dry density, about three times too high.
 * Such a line counts as unmatched instead. The product base sells the dry
 * pack too ("Polenta" at 352 kcal for "Cooked polenta"), so it is held to the
 * same rule.
 */
export function cookedOnDryReference(line: string, food: { db_source: string; kcal_100g: number }): boolean {
  return (food.db_source === 'catalog' || food.db_source === 'off') && food.kcal_100g > DRY_REFERENCE_KCAL_100G && COOKED_LINE.test(line);
}

/** Outcome key for the cooked reference of a key (recipeRefs.ts COOKED_REFS). */
export function cookedKey(key: string): string {
  return `cooked:${key}`;
}

/** Columns of a reviewed USDA row in `products` (source='usda'). */
export const USDA_PRODUCT_COLUMNS = 'id, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g';

export interface UsdaProductRow {
  id: string;
  name: string;
  kcal_per_100g: number | string | null;
  protein_per_100g: number | string | null;
  carbs_per_100g: number | string | null;
  fat_per_100g: number | string | null;
}

/** A reviewed reference (recipeRefs.ts) as an outcome; unmatched when its row is missing or incomplete. */
export function usdaOutcome(ref: UsdaRef, row: UsdaProductRow | undefined): GroundOutcome {
  if (!row || row.kcal_per_100g == null || row.protein_per_100g == null || row.carbs_per_100g == null || row.fat_per_100g == null) {
    return { status: 'unmatched', reason: 'no_nutrition' };
  }
  return {
    status: 'matched',
    via: 'catalog',
    food: {
      db_source: 'catalog',
      db_ref: `usda:${ref.id}`,
      name: row.name,
      brand: null,
      kcal_100g: Number(row.kcal_per_100g),
      protein_100g: Number(row.protein_per_100g),
      carbs_100g: Number(row.carbs_per_100g),
      fat_100g: Number(row.fat_per_100g),
      serving_g: null,
      serving_label: null,
      barcode: null,
    },
  };
}

/**
 * A product-base (Open Food Facts) hit counts only when its name is the key
 * itself and its per-100 g values add up; anything else is unmatched, so the
 * recipe keeps its model value rather than taking a wrong product's numbers.
 */
export function trustOutcome(key: string, outcome: GroundOutcome): GroundOutcome {
  if (outcome.status !== 'matched' || outcome.food.db_source !== 'off') return outcome;
  const f = outcome.food;
  if (NO_TRUSTED_SOURCE.has(key) || !plainProductMatch(key, f.name) || !per100Consistent(f)) return { status: 'unmatched', reason: 'no_match' };
  return outcome;
}

/**
 * Decide one recipe given grounding outcomes keyed by cleaned ingredient name.
 * A missing key counts as unmatched. A cooked / canned line uses the key's
 * cooked reference when the outcomes carry one.
 */
export function decideRecipe(row: RecipeRow, outcomes: ReadonlyMap<string, GroundOutcome>): RecipeDecision {
  if (row.nutrition_source === 'editorial') return { status: 'skipped', reason: 'editorial', unmatched: [] };
  const servings = Number(row.servings);
  if (!(servings > 0) || !Number.isInteger(servings)) return { status: 'skipped', reason: 'no_servings', unmatched: [] };
  const ingredients = Array.isArray(row.ingredients) ? row.ingredients : [];
  if (ingredients.length === 0) return { status: 'skipped', reason: 'no_ingredients', unmatched: [] };

  const weighed = ingredients.map(weighIngredient);
  const batchGrams = weighed.reduce((t, w) => t + w.grams, 0);
  if (!(batchGrams > 0)) return { status: 'skipped', reason: 'no_weight', unmatched: [] };

  const guessedGrams = weighed.filter((w) => w.confidence === 'guess').reduce((t, w) => t + w.grams, 0);
  const guessedShare = guessedGrams / batchGrams;

  const macros: Macros[] = [];
  const unmatched: string[] = [];
  let groundedGrams = 0;
  for (const w of weighed) {
    if (w.grams <= 0) continue;
    const cooked = COOKED_LINE.test(w.name) ? outcomes.get(cookedKey(w.key)) : undefined;
    const outcome = cooked?.status === 'matched' ? cooked : outcomes.get(w.key);
    if (!outcome || outcome.status !== 'matched' || cookedOnDryReference(w.name, outcome.food)) {
      unmatched.push(w.key || w.name);
      continue;
    }
    groundedGrams += w.grams;
    macros.push(itemMacros(outcome.food, w.grams));
  }
  const groundedShare = groundedGrams / batchGrams;

  // A reviewed calorie-dense ingredient with no source would pass the share
  // gate unseen (400 g of coconut milk in a 4.6 kg soup) and undercount it.
  const blocked = weighed.find((w) => w.grams > 0 && NO_TRUSTED_SOURCE.has(w.key));
  if (blocked) {
    return { status: 'skipped', reason: 'coverage_low', unmatched, detail: `${blocked.key} has no trusted source` };
  }
  if (guessedShare > GUESSED_SHARE_MAX) {
    return { status: 'skipped', reason: 'weights_guessed', unmatched, detail: `${Math.round(guessedShare * 100)}% of weight guessed` };
  }
  if (groundedShare < GROUNDED_SHARE_MIN) {
    return { status: 'skipped', reason: 'coverage_low', unmatched, detail: `${Math.round(groundedShare * 100)}% of weight grounded` };
  }

  const perServing = recipePerServing(macros, servings);
  const kcalPer100 = (perServing.kcal * servings) / batchGrams * 100;
  if (
    perServing.kcal < KCAL_PER_SERVING_MIN ||
    perServing.kcal > KCAL_PER_SERVING_MAX ||
    kcalPer100 < KCAL_PER_100G_MIN ||
    kcalPer100 > KCAL_PER_100G_MAX
  ) {
    return {
      status: 'skipped',
      reason: 'implausible',
      unmatched,
      detail: `${perServing.kcal} kcal/serving, ${Math.round(kcalPer100)} kcal/100 g`,
    };
  }

  return { status: 'computed', perServing, groundedShare, guessedShare, batchGrams, unmatched };
}

export interface QuotaPlan {
  recipes: number;
  distinctIngredients: number;
  alreadyCached: number;
  toLookUp: number;
  /** foods.search per name plus a food.get for roughly one in five. */
  estimatedCalls: number;
  dailyBudget: number;
  daysNeeded: number;
}

export function quotaPlan(recipes: number, distinct: number, cached: number, dailyBudget: number): QuotaPlan {
  const toLookUp = Math.max(0, distinct - cached);
  const estimatedCalls = Math.ceil(toLookUp * 1.2);
  return {
    recipes,
    distinctIngredients: distinct,
    alreadyCached: cached,
    toLookUp,
    estimatedCalls,
    dailyBudget,
    daysNeeded: dailyBudget > 0 ? Math.ceil(estimatedCalls / dailyBudget) : Infinity,
  };
}

export interface BackfillReport {
  mode: 'dry-run' | 'apply';
  startedAt: string;
  finishedAt: string;
  scanned: number;
  computed: number;
  written: number;
  skipped: Record<SkipReason, number>;
  providerCalls: number;
  budgetExhausted: boolean;
  /** Most frequent ingredient keys that could not be grounded. */
  topUnmatched: { key: string; recipes: number }[];
  plan: QuotaPlan;
}

export function emptySkips(): Record<SkipReason, number> {
  return { editorial: 0, no_servings: 0, no_ingredients: 0, no_weight: 0, weights_guessed: 0, coverage_low: 0, implausible: 0 };
}
