/**
 * Preview of the weight-goal suggestion while the user types in the sheet
 * (13 Oct). A line-for-line mirror of `weightGoalSuggestion` in backend
 * nutrition/math.ts so the sheet can show "about 8 weeks · 1 850 kcal" before
 * anything is saved; what gets stored is always the server's own answer
 * (`NutritionGoal.weight_goal`). Deterministic, never a model.
 */

import type { ActivityLevel, Measurements, WeightGoalSuggestion } from './types';

const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
const KCAL_TARGET_MIN = 1200;
const KCAL_TARGET_MAX = 4000;
export const KCAL_PER_KG = 7700;

function clampTarget(value: number): number {
  const rounded = Math.round(value / 10) * 10;
  return Math.min(KCAL_TARGET_MAX, Math.max(KCAL_TARGET_MIN, rounded));
}

export function previewWeightGoal(m: Measurements, goalWeightKg: number, paceKgWeek: number, now: Date = new Date()): WeightGoalSuggestion {
  const age = now.getUTCFullYear() - m.birth_year;
  const base = 10 * m.weight_kg + 6.25 * m.height_cm - 5 * age;
  const bmr = m.sex === 'male' ? base + 5 : base - 161;
  const upkeep = Math.round((bmr * ACTIVITY_MULTIPLIER[m.activity_level]) / 10) * 10;
  const delta = goalWeightKg - m.weight_kg;
  if (Math.abs(delta) < 0.05 || !(paceKgWeek > 0)) {
    return { tdee: upkeep, direction: 'keep', deficit: 0, suggested_kcal: clampTarget(upkeep), weeks: 0, floored: false };
  }
  const direction = delta < 0 ? 'lose' : 'gain';
  const wanted = Math.round((paceKgWeek * KCAL_PER_KG) / 7);
  const suggested = clampTarget(direction === 'lose' ? upkeep - wanted : upkeep + wanted);
  const actual = Math.abs(upkeep - suggested);
  const floored = actual + 5 < wanted;
  const weeklyKg = (actual * 7) / KCAL_PER_KG;
  const weeks = weeklyKg > 0 ? Math.ceil(Math.abs(delta) / weeklyKg) : 0;
  return { tdee: upkeep, direction, deficit: actual, suggested_kcal: suggested, weeks, floored };
}

/** The measurements on a goal row, when all five are there. */
export function measurementsOf(goal: { sex?: 'male' | 'female' | null; birth_year?: number | null; height_cm?: number | null; weight_kg?: number | null; activity_level?: ActivityLevel | null } | null | undefined): Measurements | null {
  if (!goal || !goal.sex || goal.birth_year == null || goal.height_cm == null || goal.weight_kg == null || !goal.activity_level) return null;
  return { sex: goal.sex, birth_year: goal.birth_year, height_cm: goal.height_cm, weight_kg: goal.weight_kg, activity_level: goal.activity_level };
}
