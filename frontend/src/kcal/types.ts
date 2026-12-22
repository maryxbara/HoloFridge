/**
 * Kcal / meals types shared by the widget, the day screen and the log flow
 * (Holo upgrade A5, B4.6). Mirrors the server rows; the client never computes
 * nutrition from food data, it only displays what the server returned.
 */

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type MealSource = 'photo' | 'recipe' | 'product' | 'manual';
/** 'catalog' = ingredient_catalog (USDA values), the server's fallback when FatSecret is unavailable. */
export type FoodSource = 'fatsecret' | 'off' | 'catalog';
export type DbSource = FoodSource | 'user' | 'unmatched';
export type Portion = 0.5 | 1 | 1.5;

export interface Food {
  db_source: FoodSource;
  db_ref: string;
  name: string;
  brand: string | null;
  kcal_100g: number | null;
  protein_100g: number | null;
  carbs_100g: number | null;
  fat_100g: number | null;
  serving_g: number | null;
  serving_label: string | null;
  barcode: string | null;
}

export interface MealItem {
  id: string;
  meal_id: string;
  name: string;
  grams: number;
  input_amount: number | null;
  input_unit: string;
  confidence: 'low' | 'med' | 'high';
  db_source: DbSource;
  db_ref: string | null;
  inventory_item_id?: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Meal {
  id: string;
  slot: MealSlot;
  eaten_at: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  kcal_low: number | null;
  kcal_high: number | null;
  source: MealSource;
  recipe_key: string | null;
  inventory_updated: boolean;
  items: MealItem[];
  /** The library recipe behind a recipe meal: title in the app language and photo (8 Oct). Display only. */
  recipe?: { id: string; title: string; image_url: string | null } | null;
}

export interface DayTotals {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface NutritionGoal {
  kcal_target: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  method?: 'manual' | 'formula';
  sex?: 'male' | 'female' | null;
  birth_year?: number | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  activity_level?: ActivityLevel | null;
  /** Weight goal (13 Oct, Activity page); absent from servers before the 20261013090801 migration. */
  goal_weight_kg?: number | null;
  pace_kg_week?: WeightGoalPace | null;
  /** True after Apply: `kcal_target` follows `weight_goal.suggested_kcal`. */
  weight_goal_applied?: boolean;
  /** Server-computed from the row's Mifflin inputs; null until goal, pace and measurements are all there. */
  weight_goal?: WeightGoalSuggestion | null;
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';

export type WeightGoalPace = 0.25 | 0.5 | 0.75;
export const WEIGHT_GOAL_PACES: readonly WeightGoalPace[] = [0.25, 0.5, 0.75];

/** Mirrors `weightGoalSuggestion` in backend nutrition/math.ts; the client only displays it. */
export interface WeightGoalSuggestion {
  tdee: number;
  direction: 'lose' | 'gain' | 'keep';
  deficit: number;
  suggested_kcal: number;
  weeks: number;
  floored: boolean;
}

/** The five Mifflin inputs, as the weight-goal sheet collects them when the goal row has none. */
export interface Measurements {
  sex: 'male' | 'female';
  birth_year: number;
  height_cm: number;
  weight_kg: number;
  activity_level: ActivityLevel;
}

export interface WeightGoalBody {
  goal_weight_kg: number | null;
  pace_kg_week: WeightGoalPace | null;
  /** The Apply tap; without it the stored kcal target is left alone. */
  apply?: boolean;
  measurements?: Measurements;
}

export interface MealDay {
  date: string;
  meals: Meal[];
  totals: DayTotals;
  target: number | null;
  remaining: number | null;
  goal: NutritionGoal | null;
}

/** S16: one row of `/api/meals/week`. Sums of stored meal rows, nothing else. */
export interface WeekDay {
  date: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  meals: number;
}

export interface MealWeek {
  start: string;
  days: WeekDay[];
  target: number | null;
}

/** Analytics: `/api/meals/summary` — sums of stored meal rows over a period; `per_day` averages the days with a meal. */
export interface MealTotals {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface MealSummary {
  from: string;
  to: string;
  days: number;
  logged_days: number;
  meals: number;
  totals: MealTotals;
  per_day: MealTotals | null;
  /** Each day of the period, oldest first (Analytics charts). Absent from servers before 12 Oct. */
  daily?: { date: string; kcal: number; meals: number }[];
  target?: number | null;
}

/** S16: a reusable meal template. Items carry only what re-grounding needs. */
export interface SavedMealItem {
  name: string;
  grams: number;
  db_source: FoodSource;
  db_ref: string;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  created_at: string;
}

export interface EligibleRecipe {
  id: string;
  recipe_key: string | null;
  title: string;
  servings: number | null;
  kcal_per_serving: number;
  protein_g_per_serving: number | null;
  carbs_g_per_serving: number | null;
  fat_g_per_serving: number | null;
  image_url: string | null;
}

/** A product the user typed in (per-100 g values); logged as `source: 'manual'`, `db_source: 'user'`. */
export interface UserFood {
  name: string;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
}

export type LogMealBody =
  | { source: 'recipe'; slot: MealSlot; recipe_key?: string; recipe_id?: string; portion: Portion; eaten_at?: string }
  | {
      source: 'product';
      slot: MealSlot;
      eaten_at?: string;
      items: { name: string; grams: number; db_source: FoodSource; db_ref: string; input_amount?: number; input_unit?: 'g' | 'serving'; conversion_source?: 'db_serving' }[];
    }
  | {
      source: 'manual';
      slot: MealSlot;
      eaten_at?: string;
      items: { name: string; grams: number; db_source: 'user'; per_100g: { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number } }[];
    };

/**
 * PATCH /api/meals/:id. `items` is the full list of rows to keep with their new
 * grams (a row left out is removed); `portion` is for recipe meals only.
 */
export interface UpdateMealBody {
  slot?: MealSlot;
  portion?: Portion;
  items?: { id: string; grams: number }[];
}

export type GoalBody =
  | { method: 'manual'; kcal_target: number; protein_g?: number | null; carbs_g?: number | null; fat_g?: number | null }
  | {
      method: 'formula';
      sex: 'male' | 'female';
      birth_year: number;
      height_cm: number;
      weight_kg: number;
      activity_level: ActivityLevel;
      protein_g?: number | null;
      carbs_g?: number | null;
      fat_g?: number | null;
    };
