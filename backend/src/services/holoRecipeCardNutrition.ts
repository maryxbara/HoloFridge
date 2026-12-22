/**
 * Nutrition on chat recipe cards.
 *
 * The model never supplies these numbers. A card from the recipe library takes
 * the row's per-serving database nutrition (`nutrition_source` db_computed /
 * editorial, plan/library.ts `libraryNutrition`), otherwise none. A card the
 * model wrote carries `ingredients_en`: an English name and grams per
 * ingredient for the whole recipe. Each name takes its reviewed USDA row
 * (nutrition/recipeRefs.ts) when it has one, else is grounded through
 * nutrition/ground.ts, and the card goes through the library backfill's own
 * gates (nutrition/backfill.ts `decideRecipe`): at least 90% of the weight
 * grounded, no reviewed ingredient without a trusted source, plausible per
 * serving and per 100 g. Anything short of that ships with null nutrition and
 * the card shows no figure. `ingredients_en` never reaches the client.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import {
  cleanIngredientName,
  cookedKey,
  decideRecipe,
  trustOutcome,
  usdaOutcome,
  USDA_PRODUCT_COLUMNS,
  type RecipeRow,
  type UsdaProductRow,
} from '../nutrition/backfill.js';
import { ground as defaultGround, normalizeName, type GroundDeps } from '../nutrition/ground.js';
import type { Macros } from '../nutrition/math.js';
import { COOKED_REFS, RECIPE_INGREDIENT_REFS, type UsdaRef } from '../nutrition/recipeRefs.js';
import type { GroundOutcome } from '../nutrition/types.js';
import { libraryNutrition } from '../plan/library.js';
import { logger } from '../utils/logger.js';

export interface CardIngredientEn {
  name_en: string;
  grams: number;
}

export interface LibraryNutritionRow {
  id: string;
  total_weight_g: number | null;
  nutrition_source: string | null;
  kcal_per_serving: number | null;
  protein_g_per_serving: number | null;
  carbs_g_per_serving: number | null;
  fat_g_per_serving: number | null;
}

export const LIBRARY_NUTRITION_COLUMNS =
  'id, total_weight_g, nutrition_source, kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving';

export interface RecipeCardNutritionDeps {
  ground?: typeof defaultGround;
  groundDeps?: GroundDeps;
  loadLibraryRows?: (ids: string[]) => Promise<LibraryNutritionRow[]>;
  /** The reviewed USDA rows of recipeRefs.ts, by product id. */
  loadUsdaRows?: (ids: string[]) => Promise<UsdaProductRow[]>;
}

const MAX_INGREDIENTS_EN = 30;
const MAX_GRAMS = 5000;
const COOKED_NAME = /\b(cooked|boiled|steamed|canned|drained)\b/i;
/** A card line that states an amount, "Spinach (200 g)", "Eggs (3)"; to-taste salt has none. */
const LINE_WITH_AMOUNT = /\([^)]*\d[^)]*\)/;

/**
 * The model's `ingredients_en` as valid entries, or undefined. Runs before
 * schema validation so one malformed entry drops that entry, not the answer.
 */
export function coerceIngredientsEn(value: unknown): CardIngredientEn[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: CardIngredientEn[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const name = String(e.name_en ?? e.name ?? '').trim();
    const grams = typeof e.grams === 'number' ? e.grams : parseFloat(String(e.grams ?? e.g ?? ''));
    if (name.length < 2 || name.length > 80) continue;
    if (!Number.isFinite(grams) || grams <= 0 || grams > MAX_GRAMS) continue;
    out.push({ name_en: name, grams });
    if (out.length === MAX_INGREDIENTS_EN) break;
  }
  return out;
}

async function defaultLoadLibraryRows(ids: string[]): Promise<LibraryNutritionRow[]> {
  const { data, error } = await defaultSupabase.from('recipes_core').select(LIBRARY_NUTRITION_COLUMNS).in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as LibraryNutritionRow[];
}

async function defaultLoadUsdaRows(ids: string[]): Promise<UsdaProductRow[]> {
  const { data, error } = await defaultSupabase.from('products').select(USDA_PRODUCT_COLUMNS).eq('source', 'usda').in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as UsdaProductRow[];
}

function setNutrition(card: any, n: Macros | null): void {
  card.calories = n?.kcal ?? null;
  card.protein = n?.protein_g ?? null;
  card.carbs = n?.carbs_g ?? null;
  card.fats = n?.fat_g ?? null;
}

/**
 * Per-serving nutrition of a model-written card, or null. The list must cover
 * every card line that has an amount, so a card cannot be counted from its
 * main ingredients only.
 */
export async function modelCardNutrition(
  card: { servings?: number; ingredients_have?: string[]; ingredients_need_to_buy?: string[]; ingredients_en?: CardIngredientEn[] },
  userId: string,
  deps: RecipeCardNutritionDeps = {}
): Promise<Macros | null> {
  const entries = card.ingredients_en ?? [];
  if (entries.length === 0) return null;
  const lines = [...(card.ingredients_have ?? []), ...(card.ingredients_need_to_buy ?? [])];
  if (entries.length < lines.filter((l) => LINE_WITH_AMOUNT.test(String(l))).length) return null;

  const groundFn = deps.ground ?? defaultGround;
  const lookup = async (name: string): Promise<GroundOutcome> => {
    try {
      return await groundFn({ name, userId }, deps.groundDeps ?? {});
    } catch {
      return { status: 'unmatched', reason: 'provider_unavailable' };
    }
  };

  const names = [...new Set(entries.map((e) => normalizeName(e.name_en)))];
  // decideRecipe reads a cooked line's outcome under cookedKey(key), any other under key.
  const outcomeKey = (name: string): string => {
    const key = cleanIngredientName(name);
    return COOKED_NAME.test(name) ? cookedKey(key) : key;
  };

  // The reviewed USDA rows first, the same ones the library backfill used.
  const outcomes = new Map<string, GroundOutcome>();
  const reviewed = new Map<string, UsdaRef>();
  for (const name of names) {
    const key = cleanIngredientName(name);
    const ref = COOKED_NAME.test(name) ? COOKED_REFS[key] : RECIPE_INGREDIENT_REFS[key];
    if (ref) reviewed.set(outcomeKey(name), ref);
  }
  if (reviewed.size > 0) {
    try {
      const rows = await (deps.loadUsdaRows ?? defaultLoadUsdaRows)([...new Set([...reviewed.values()].map((r) => r.id))]);
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const [k, ref] of reviewed) outcomes.set(k, usdaOutcome(ref, byId.get(ref.id)));
    } catch {
      // Unread references are looked up live below.
    }
  }

  await Promise.all(
    names.map(async (name) => {
      const key = cleanIngredientName(name);
      if (key.length < 2 || outcomes.get(outcomeKey(name))?.status === 'matched') return;
      // The full name first: "cooked rice" finds cooked rice. Only a raw line
      // falls back to the bare key, which for a cooked one is the dry product.
      let outcome = trustOutcome(name, await lookup(name));
      if (outcome.status !== 'matched' && key !== name && !COOKED_NAME.test(name)) outcome = trustOutcome(key, await lookup(key));
      outcomes.set(key, outcome);
    })
  );

  const row: RecipeRow = {
    id: 'chat-card',
    servings: card.servings ?? null,
    ingredients: entries.map((e) => ({ name: e.name_en, quantity: e.grams, unit: 'g' })),
  };
  const decision = decideRecipe(row, outcomes);
  return decision.status === 'computed' ? decision.perServing : null;
}

/**
 * Decide calories and macros on every recipe card of a chat answer, in place.
 * Library cards read `recipes_core`; the rest are computed from
 * `ingredients_en`, which is then removed.
 */
export async function applyRecipeCardNutrition(data: any, userId: string, deps: RecipeCardNutritionDeps = {}): Promise<void> {
  const cards: any[] = Array.isArray(data?.cards) ? data.cards.filter((c: any) => c?.type === 'recipe') : [];
  if (cards.length === 0) return;

  const ids = [...new Set(cards.map((c) => c.recipe_id).filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const rows = new Map<string, LibraryNutritionRow>();
  if (ids.length > 0) {
    try {
      for (const row of await (deps.loadLibraryRows ?? defaultLoadLibraryRows)(ids)) rows.set(row.id, row);
    } catch (err: any) {
      logger.warn({ userId, error: err?.message }, 'Recipe card nutrition: library read failed, cards ship without numbers');
    }
  }

  await Promise.all(
    cards.map(async (card) => {
      const row = typeof card.recipe_id === 'string' ? rows.get(card.recipe_id) : undefined;
      if (row) {
        setNutrition(card, libraryNutrition(row));
        card.total_weight_g = row.total_weight_g ?? null;
      } else {
        setNutrition(card, await modelCardNutrition(card, userId, deps));
        card.total_weight_g = null;
      }
      delete card.calories_per_100g;
      delete card.ingredients_en;
    })
  );
}
