/**
 * Nutrition for the Recipes page plan (10 Oct, Mariia: "count kcal, protein,
 * fats and carbs correctly, against the goal from the kcal widget; the card
 * badge is per 100 g").
 *
 * One planned dish is one serving. Its numbers come from the recipe library's
 * database-computed per-serving columns (`recipes_core.kcal_per_serving` and
 * the macros beside it, `nutrition_source` db_computed / editorial) read
 * straight from the public table as the shopping list reads its photos. A
 * recipe without such a row (a generated recipe, or a library row the
 * nutrition job has not reached) falls back to the per-serving figures stored
 * on the recipe itself, the same ones its recipe page shows. Meal totals and
 * the day total are sums of those servings, so they agree with each other and
 * with the kcal journal. Nothing here estimates.
 */

import { create } from 'zustand';
import { supabase } from '@/services/supabase';
import { recipeKcalPer100g, recipePerServingNutrition } from '@/utils/mealNutrition';

export interface DishNutrition {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** `db` for the library's computed per-serving row, `stored` for the recipe's own per-serving fields. */
  source: 'db' | 'stored';
}

type NutritionRecipe = {
  id?: string;
  calories?: number | null;
  protein?: number | null;
  fats?: number | null;
  carbs?: number | null;
  servings?: number | null;
  total_weight_g?: number | null;
};

/** The library's per-serving row for a recipe id; `null` once we know it has no database nutrition. */
export type LibraryNutrition = Record<string, Omit<DishNutrition, 'source'> | null>;

const LIBRARY_RECIPE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = 'id, kcal_per_serving, protein_g_per_serving, carbs_g_per_serving, fat_g_per_serving, nutrition_source';
const DB_SOURCES = new Set(['db_computed', 'editorial']);

interface LibraryNutritionState {
  byId: LibraryNutrition;
  load: (ids: readonly string[]) => Promise<void>;
}

const inflight = new Set<string>();

/** Rows from `recipes_core` to a `LibraryNutrition` map; a model row or a missing kcal is `null`. */
export function toLibraryNutrition(rows: readonly Record<string, unknown>[], asked: readonly string[]): LibraryNutrition {
  const out: LibraryNutrition = {};
  for (const id of asked) out[id] = null;
  for (const row of rows) {
    const id = String(row.id ?? '');
    const kcal = Number(row.kcal_per_serving);
    if (!id || !DB_SOURCES.has(String(row.nutrition_source ?? '')) || !(kcal > 0)) continue;
    const g = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    out[id] = { kcal, protein: g(row.protein_g_per_serving), carbs: g(row.carbs_g_per_serving), fat: g(row.fat_g_per_serving) };
  }
  return out;
}

export const useLibraryNutritionStore = create<LibraryNutritionState>((set, get) => ({
  byId: {},
  load: async (ids) => {
    const missing = [...new Set(ids)].filter((id) => LIBRARY_RECIPE_ID.test(id) && !(id in get().byId) && !inflight.has(id));
    if (missing.length === 0) return;
    for (const id of missing) inflight.add(id);
    try {
      const { data, error } = await supabase.from('recipes_core').select(COLUMNS).in('id', missing);
      if (error || !data) return;
      set({ byId: { ...get().byId, ...toLibraryNutrition(data as Record<string, unknown>[], missing) } });
    } catch {
      // The cards keep the recipe's own figures until the next look.
    } finally {
      for (const id of missing) inflight.delete(id);
    }
  },
}));

/** One serving of the dish: the library's computed row when it has one, else the recipe's own per-serving fields. */
export function dishNutrition(recipe: NutritionRecipe | null | undefined, library: LibraryNutrition): DishNutrition | null {
  if (!recipe) return null;
  const db = recipe.id ? library[recipe.id] : undefined;
  if (db) return { ...db, source: 'db' };
  const stored = recipePerServingNutrition(recipe);
  if (!stored) return null;
  // Library snapshots keep the batch on `calories`. One planned dish is one serving.
  const servings = Number(recipe.servings);
  if (Number.isFinite(servings) && servings > 1 && stored.kcal * servings > 0 && stored.kcal > 600) {
    return {
      kcal: Math.round(stored.kcal / servings),
      protein: Math.round(stored.protein / servings),
      carbs: Math.round(stored.carbs / servings),
      fat: Math.round(stored.fat / servings),
      source: 'stored',
    };
  }
  return { kcal: stored.kcal, protein: stored.protein, carbs: stored.carbs, fat: stored.fat, source: 'stored' };
}

export interface NutritionSum {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** How many dishes had a number, and how many there were. */
  counted: number;
  total: number;
}

/** Servings added up; a dish without a number adds nothing and is counted as missing. */
export function sumNutrition(recipes: readonly (NutritionRecipe | null | undefined)[], library: LibraryNutrition): NutritionSum {
  const sum: NutritionSum = { kcal: 0, protein: 0, carbs: 0, fat: 0, counted: 0, total: 0 };
  for (const recipe of recipes) {
    if (!recipe) continue;
    sum.total += 1;
    const dish = dishNutrition(recipe, library);
    if (!dish) continue;
    sum.counted += 1;
    sum.kcal += dish.kcal;
    sum.protein += dish.protein;
    sum.carbs += dish.carbs;
    sum.fat += dish.fat;
  }
  return { ...sum, kcal: Math.round(sum.kcal), protein: Math.round(sum.protein), carbs: Math.round(sum.carbs), fat: Math.round(sum.fat) };
}

/** Kcal in 100 g of the finished dish for the card badge — the recipe page's own figure; null when the batch weight is unknown. */
export function cardKcalPer100g(recipe: NutritionRecipe | null | undefined): number | null {
  return recipeKcalPer100g(recipe);
}

/** How the day stands against the kcal goal: kcal left (positive) or over (negative); null without a goal. */
export function kcalToGoal(dayKcal: number, target: number | null | undefined): number | null {
  if (!target || !(target > 0)) return null;
  return Math.round(target - dayKcal);
}
