/**
 * Meal plan v2 types (docs/holo-redesign-v4.md C8/C9, S21). Mirrors the server
 * shape in backend/src/plan/ground.ts. Every number here was computed from the
 * nutrition database on the server; a slot without one has `nutrition: null`
 * and renders "—".
 */

export type PlanSlot = 'breakfast' | 'lunch' | 'dinner';
export const PLAN_SLOTS: readonly PlanSlot[] = ['breakfast', 'lunch', 'dinner'];
/** A stored plan can also hold a library snack that tops a day up to the kcal goal. */
export type MealSlot = PlanSlot | 'snack';
export const MEAL_SLOTS: readonly MealSlot[] = [...PLAN_SLOTS, 'snack'];

export interface PlanMacros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface PlanIngredient {
  name: string;
  name_en: string;
  grams: number;
  /** A library dish keeps the recipe's own amount per serving ("2 pcs"); model dishes carry grams here. */
  quantity?: number | null;
  unit?: string | null;
  /** Set when the dish draws on a fridge item; null for things to buy or staples. */
  inventory_item_id: string | null;
  db_source: 'fatsecret' | 'off' | 'catalog' | null;
  db_ref: string | null;
}

export interface PlanMeal {
  version: 2;
  date: string;
  mealType: MealSlot;
  recipeKey: string;
  recipeTitle: string;
  ingredients: PlanIngredient[];
  prepTime: number;
  nutrition: PlanMacros | null;
  nutrition_source: 'db' | 'unavailable';
  logged_meal_id: string | null;
  /**
   * Recipe photo when the slot holds a library recipe (planner entries 8 Oct;
   * server weeks since 10 Oct). Without one the widget draws the Holo chef
   * picture keyed by `recipeKey`, as RecipeDetail does.
   */
  image_url?: string | null;
  /** 'library' (10 Oct): a `recipes_core` row with a recipe page to open at `recipe_id`. Older weeks were model-written. */
  source?: 'model' | 'library';
  recipe_id?: string | null;
  cuisine?: string | null;
}

export interface PlanWeek {
  id: string;
  start_date: string;
  end_date: string;
  meals: PlanMeal[];
  created_at: string;
}

export interface PlanToday {
  date: string;
  plan_id: string | null;
  start_date: string | null;
  end_date: string | null;
  slots: Record<PlanSlot, PlanMeal | null>;
}

export type SlotStatus = 'logged' | 'due' | 'planned' | 'empty';
