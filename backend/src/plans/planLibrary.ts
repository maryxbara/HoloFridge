/**
 * Holo's plan library (17 Nov 2026, Mariia: "Holo gives plans straight from
 * our Legram base").
 *
 * Training: 100 plans (data/trainingPlans.json), built from the Legram
 * exercise library (318 exercises, owner_id null, read 17 Nov 2026). Every
 * item names its Legram exercise id. Goals: strength, muscle, fat loss,
 * fitness, mobility; beginner to advanced; 2 to 5 days; bodyweight, dumbbells
 * at home, or a gym. Eight weeks each.
 *
 * Meals: 100 plan templates (10 daily targets × 5 diets × 3 or 4 meals). The
 * week is filled from Holo's recipe library at request time: each meal is the
 * recipe of that meal type, fitting the diet (recipes/diets.ts), whose
 * calories per serving sit closest to that meal's share of the day. The
 * totals are summed from the recipes' own numbers, and the answer says how
 * many recipes it chose from. Nothing is invented: no recipe, no meal.
 */

// @ts-ignore TS2823 under tsconfig.test.json, as in recipes/chefsTable.ts
import training from './data/trainingPlans.json' with { type: 'json' };
import { recipeFitsGoal, type DietGoal } from '../recipes/diets.js';

export type Goal = 'strength' | 'muscle' | 'fat_loss' | 'fitness' | 'mobility';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Place = 'bodyweight' | 'dumbbells' | 'gym';

export interface PlanItem {
  ref: string;
  name: string;
  sets: number;
  reps: string;
  rest_s: number;
  finisher?: boolean;
}
export interface TrainingPlan {
  id: string;
  goal: Goal;
  level: Level;
  place: Place;
  days_per_week: number;
  weeks: number;
  split: string[];
  days: { kind: string; items: PlanItem[]; minutes: number }[];
  progression: 'double' | 'density' | 'range';
}

export const TRAINING = training as unknown as { version: number; source: { title: string; count: number }; plans: TrainingPlan[] };

const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
const PLACES: Place[] = ['bodyweight', 'dumbbells', 'gym'];

/**
 * The plan for what the person asked. Goal and place must match; then the
 * nearest level (never harder than asked) and the nearest number of days.
 */
export function matchTraining(q: { goal?: Goal | null; level?: Level | null; days?: number | null; place?: Place | null }): TrainingPlan | null {
  const goal = q.goal ?? 'fitness';
  const place = q.place ?? 'dumbbells';
  const level = q.level ?? 'beginner';
  const days = q.days ?? 3;
  const pool = TRAINING.plans.filter((p) => p.goal === goal && p.place === place);
  const fallback = pool.length ? pool : TRAINING.plans.filter((p) => p.goal === goal);
  if (!fallback.length) return null;
  const score = (p: TrainingPlan) => {
    const dl = LEVELS.indexOf(p.level) - LEVELS.indexOf(level);
    return (dl > 0 ? 100 : Math.abs(dl) * 10) + Math.abs(p.days_per_week - days) * 3 + (p.place === place ? 0 : 50 + Math.abs(PLACES.indexOf(p.place) - PLACES.indexOf(place)));
  };
  return [...fallback].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
}

// ---------------------------------------------------------------------------
// Meal plans
// ---------------------------------------------------------------------------

export const MEAL_TARGETS = [1300, 1400, 1500, 1600, 1800, 2000, 2200, 2400, 2600, 2800] as const;
export const MEAL_DIETS = ['balanced', 'high_protein', 'vegetarian', 'vegan', 'pescatarian'] as const;
export type MealDiet = (typeof MEAL_DIETS)[number];

export interface MealTemplate {
  id: string;
  kcal: number;
  diet: MealDiet;
  meals: 3 | 4;
}

export const MEAL_TEMPLATES: MealTemplate[] = MEAL_TARGETS.flatMap((kcal) => MEAL_DIETS.flatMap((diet) => ([3, 4] as const).map((meals) => ({ id: `mp_${kcal}_${diet}_${meals}`, kcal, diet, meals }))));

const SHARES: Record<3 | 4, [string, number][]> = {
  3: [
    ['breakfast', 0.25],
    ['lunch', 0.35],
    ['dinner', 0.4],
  ],
  4: [
    ['breakfast', 0.22],
    ['lunch', 0.3],
    ['dinner', 0.33],
    ['snack', 0.15],
  ],
};

export interface LibraryRecipe {
  id: string;
  title: string;
  meal_type: string | null;
  calories: number | null;
  protein: number | null;
  image_url?: string | null;
  diet_type?: string | null;
  tags?: string[] | null;
  ingredients?: unknown;
}

export interface MealWeek {
  template: MealTemplate;
  days: { day: number; meals: { slot: string; target: number; recipe: { id: string; title: string; kcal: number; protein: number | null; image_url: string | null } | null }[]; kcal: number; protein: number }[];
  /** How many recipes fitted the diet, per slot: the pool the week was chosen from. */
  pool: Record<string, number>;
  source: string;
}

export function matchMealTemplate(q: { kcal?: number | null; diet?: string | null; meals?: number | null }): MealTemplate {
  const kcal = q.kcal ?? 1800;
  const diet = (MEAL_DIETS as readonly string[]).includes(q.diet ?? '') ? (q.diet as MealDiet) : 'balanced';
  const meals = q.meals === 4 ? 4 : 3;
  return [...MEAL_TEMPLATES].filter((t) => t.diet === diet && t.meals === meals).sort((a, b) => Math.abs(a.kcal - kcal) - Math.abs(b.kcal - kcal))[0];
}

const fits = (r: LibraryRecipe, diet: MealDiet) => (diet === 'balanced' ? true : diet === 'high_protein' ? (r.protein ?? 0) >= 25 : recipeFitsGoal(r as any, diet as DietGoal));

/** The week, chosen from the library rows the caller read (no I/O here). */
export function buildMealWeek(template: MealTemplate, rows: LibraryRecipe[], seed = 0): MealWeek {
  const bySlot = new Map<string, LibraryRecipe[]>();
  for (const [slot] of SHARES[template.meals]) {
    bySlot.set(
      slot,
      rows.filter((r) => (r.meal_type ?? '').toLowerCase() === slot && typeof r.calories === 'number' && r.calories > 0 && fits(r, template.diet)),
    );
  }
  const used = new Set<string>();
  const days = Array.from({ length: 7 }, (_, d) => {
    const meals = SHARES[template.meals].map(([slot, share]) => {
      const target = Math.round(template.kcal * share);
      const pool = (bySlot.get(slot) ?? []).filter((r) => !used.has(r.id));
      // The five nearest by calories; the day and the seed pick among them, so weeks differ but stay close.
      const near = [...pool].sort((a, b) => Math.abs((a.calories as number) - target) - Math.abs((b.calories as number) - target) || a.id.localeCompare(b.id)).slice(0, 5);
      const r = near.length ? near[(d + seed) % near.length] : null;
      if (r) used.add(r.id);
      return { slot, target, recipe: r ? { id: r.id, title: r.title, kcal: r.calories as number, protein: r.protein ?? null, image_url: r.image_url ?? null } : null };
    });
    const kcal = meals.reduce((s, m) => s + (m.recipe?.kcal ?? 0), 0);
    const protein = Math.round(meals.reduce((s, m) => s + (m.recipe?.protein ?? 0), 0));
    return { day: d + 1, meals, kcal, protein };
  });
  const pool = Object.fromEntries([...bySlot.entries()].map(([k, v]) => [k, v.length]));
  return { template, days, pool, source: 'Holo recipe library (recipes, calories and protein per serving)' };
}
