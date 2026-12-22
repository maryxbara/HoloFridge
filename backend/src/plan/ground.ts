/**
 * Meal plan v2 — grounding (docs/holo-redesign-v4.md C8, S21).
 *
 * The model writes titles, grams and inventory references; every number shown
 * for a slot is computed here from FatSecret / Open Food Facts via
 * nutrition/ground.ts and nutrition/math.ts. A slot with one ingredient the
 * database cannot ground ships with `nutrition: null` and
 * `nutrition_source: 'unavailable'` — the client renders "—", never a model
 * figure. Each distinct ingredient name is looked up once per week.
 */

import { PLAN_SLOTS, type MealPlanWeekOutput, type PlanSlot } from '../ai/schemas/mealPlanWeek.js';
import { ground as defaultGround, normalizeName, type GroundDeps } from '../nutrition/ground.js';
import { itemMacros, mealTotal, roundKcal, roundMacro, type Macros } from '../nutrition/math.js';
import type { DbSource } from '../nutrition/types.js';
import { addDays, planRecipeKey } from './rotation.js';

export type PlanNutritionSource = 'db' | 'unavailable';

/** Meals a stored plan can hold: the three model slots, plus a library snack that tops a day up to the kcal goal. */
export const MEAL_SLOTS = [...PLAN_SLOTS, 'snack'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export interface PlanIngredient {
  name: string;
  name_en: string;
  /**
   * Legacy `Meal.ingredients` readers expect quantity/unit/category. Model
   * dishes carry grams here; a library dish keeps the recipe's own amount
   * ("2 pcs", "1 cup") so the sheet can show what the recipe says.
   */
  quantity: number;
  unit: string;
  category: 'plan';
  grams: number;
  inventory_item_id: string | null;
  /** Database reference the slot is logged from; null when it did not ground. */
  db_source: DbSource | null;
  db_ref: string | null;
}

/** One stored slot. Legacy fields (`recipeTitle`, `cost`, `prepTime`, `calories`) keep the old readers working; `calories` is always 0 so no legacy reader shows a model number. */
export interface PlanMeal {
  version: 2;
  date: string;
  mealType: MealSlot;
  recipeKey: string;
  recipeTitle: string;
  ingredients: PlanIngredient[];
  cost: 0;
  prepTime: number;
  calories: 0;
  /** Database-computed for the whole dish (one serving), or null. */
  nutrition: Macros | null;
  nutrition_source: PlanNutritionSource;
  /** meals.id once the user logged the slot; null until a tap. */
  logged_meal_id: string | null;
  /**
   * Where the dish came from (10 Oct): 'library' is a `recipes_core` row picked
   * by plan/library.ts — it has a photo, a recipe page and, when the library
   * computed it, per-serving database nutrition. Absent on older plans whose
   * dishes a model wrote.
   */
  source?: 'model' | 'library';
  recipe_id?: string | null;
  image_url?: string | null;
  cuisine?: string | null;
}

export interface GroundWeekParams {
  week: MealPlanWeekOutput;
  startDate: string;
  userId: string;
  /** Inventory ids that exist; any other id from the model becomes null. */
  inventoryIds: ReadonlySet<string>;
}

export interface GroundWeekDeps {
  ground?: typeof defaultGround;
  groundDeps?: GroundDeps;
}

type Resolved = { db_source: DbSource; db_ref: string; per100: { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number } } | null;

export async function groundWeek(params: GroundWeekParams, deps: GroundWeekDeps = {}): Promise<PlanMeal[]> {
  const groundFn = deps.ground ?? defaultGround;
  const cache = new Map<string, Resolved>();

  const resolve = async (name: string): Promise<Resolved> => {
    const key = normalizeName(name);
    if (cache.has(key)) return cache.get(key) ?? null;
    let out: Resolved = null;
    try {
      const g = await groundFn({ name, userId: params.userId }, deps.groundDeps ?? {});
      if (g.status === 'matched') {
        out = { db_source: g.food.db_source, db_ref: g.food.db_ref, per100: g.food };
      }
    } catch {
      out = null; // provider trouble: the slot ships without numbers, the plan still ships
    }
    cache.set(key, out);
    return out;
  };

  const meals: PlanMeal[] = [];
  const days = [...params.week.days].sort((a, b) => a.day - b.day);
  for (const day of days) {
    const date = addDays(params.startDate, day.day);
    for (const slot of PLAN_SLOTS) {
      const out = day[slot];
      const ingredients: PlanIngredient[] = [];
      const macros: (Macros & { confidence: 'high' })[] = [];
      let allGrounded = true;
      for (const ing of out.ingredients) {
        const r = await resolve(ing.name_en || ing.name);
        if (r) macros.push({ ...itemMacros(r.per100, ing.grams), confidence: 'high' });
        else allGrounded = false;
        ingredients.push({
          name: ing.name,
          name_en: ing.name_en,
          quantity: ing.grams,
          unit: 'g',
          category: 'plan',
          grams: ing.grams,
          inventory_item_id: ing.inventory_item_id && params.inventoryIds.has(ing.inventory_item_id) ? ing.inventory_item_id : null,
          db_source: r?.db_source ?? null,
          db_ref: r?.db_ref ?? null,
        });
      }
      let nutrition: Macros | null = null;
      if (allGrounded && macros.length) {
        const t = mealTotal(macros);
        nutrition = { kcal: roundKcal(t.kcal), protein_g: roundMacro(t.protein_g), carbs_g: roundMacro(t.carbs_g), fat_g: roundMacro(t.fat_g) };
      }
      meals.push({
        version: 2,
        date,
        mealType: slot,
        recipeKey: planRecipeKey(out.title),
        recipeTitle: out.title,
        ingredients,
        cost: 0,
        prepTime: out.minutes,
        calories: 0,
        nutrition,
        nutrition_source: nutrition ? 'db' : 'unavailable',
        logged_meal_id: null,
      });
    }
  }
  return meals;
}

/** Type guard for the v2 slot shape when reading `meal_plans.meals` back. */
export function isPlanMeal(value: unknown): value is PlanMeal {
  if (!value || typeof value !== 'object') return false;
  const m = value as Partial<PlanMeal>;
  return m.version === 2 && typeof m.date === 'string' && typeof m.recipeTitle === 'string' && Array.isArray(m.ingredients) && (MEAL_SLOTS as readonly string[]).includes(String(m.mealType));
}
