/**
 * Pure helpers for the meal plan v2 (S21): which slot is "now", a slot's
 * status, what a dish still needs from the shop. No network, no store.
 */

import { PLAN_SLOTS, type MealSlot, type PlanIngredient, type PlanMeal, type PlanSlot, type SlotStatus } from './types';

/** Which slot is "now": breakfast before 11, lunch before 16, dinner after. */
export function currentSlot(hour: number): PlanSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  return 'dinner';
}

/** logged → the user tapped Log; due → it is this slot's time and nothing is logged; planned → later today; empty → no dish. */
export function slotStatus(meal: PlanMeal | null | undefined, slot: MealSlot, active: PlanSlot): SlotStatus {
  if (!meal) return 'empty';
  if (meal.logged_meal_id) return 'logged';
  return slot === active ? 'due' : 'planned';
}

/** "—" when the server could not ground the dish; never 0, never a model figure. */
export function kcalLabel(meal: Pick<PlanMeal, 'nutrition' | 'nutrition_source'> | null | undefined, format: (kcal: number) => string): string {
  if (!meal || meal.nutrition_source !== 'db' || !meal.nutrition) return '—';
  return format(Math.round(meal.nutrition.kcal));
}

/** Ingredients the model did not take from the fridge: candidates for the shopping list. */
export function missingIngredients(meal: Pick<PlanMeal, 'ingredients'>): PlanIngredient[] {
  return meal.ingredients.filter((i) => !i.inventory_item_id);
}

/** Group a plan's slots by civil date, in date order; days without meals are kept so the grid is always seven wide. */
export function groupByDate(meals: readonly PlanMeal[], dates: readonly string[]): Record<string, Record<PlanSlot, PlanMeal | null>> {
  const out: Record<string, Record<PlanSlot, PlanMeal | null>> = {};
  for (const d of dates) out[d] = { breakfast: null, lunch: null, dinner: null };
  for (const m of meals) {
    if (m.mealType === 'snack') continue;
    if (!out[m.date]) out[m.date] = { breakfast: null, lunch: null, dinner: null };
    if (out[m.date][m.mealType] === null) out[m.date][m.mealType] = m;
  }
  return out;
}

/** The snacks Holo added to a date to reach the kcal goal (none, one or two), in stored order. */
export function snacksOn(meals: readonly PlanMeal[], date: string): PlanMeal[] {
  return meals.filter((m) => m.date === date && m.mealType === 'snack');
}

/** 'YYYY-MM-DD' + n days, civil arithmetic. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Count of slots with database nutrition out of all slots — the week's "grounded" line. */
export function groundedCount(meals: readonly PlanMeal[]): { grounded: number; total: number } {
  return { grounded: meals.filter((m) => m.nutrition_source === 'db').length, total: meals.length };
}

export interface KcalSum {
  /** Sum of the dishes that have database nutrition. */
  kcal: number;
  /** How many dishes went into the sum, and how many dishes there are. */
  counted: number;
  total: number;
}

/** A day's kcal from its database-grounded dishes; `counted < total` means the sum is a floor, not the day. */
export function dayKcal(meals: readonly (PlanMeal | null | undefined)[]): KcalSum {
  let kcal = 0;
  let counted = 0;
  let total = 0;
  for (const m of meals) {
    if (!m) continue;
    total += 1;
    if (m.nutrition_source === 'db' && m.nutrition) {
      kcal += m.nutrition.kcal;
      counted += 1;
    }
  }
  return { kcal: Math.round(kcal), counted, total };
}

/**
 * Average kcal per slot type over the week's grounded dishes, and the average
 * full day; null where nothing is grounded. A snack only sits on the days Holo
 * topped up, so it adds its week total spread over the planned days.
 */
export function weekKcalAverages(meals: readonly PlanMeal[]): { bySlot: Record<MealSlot, number | null>; day: number | null } {
  const bySlot: Record<MealSlot, number | null> = { breakfast: null, lunch: null, dinner: null, snack: null };
  const sums: Record<MealSlot, { kcal: number; n: number }> = { breakfast: { kcal: 0, n: 0 }, lunch: { kcal: 0, n: 0 }, dinner: { kcal: 0, n: 0 }, snack: { kcal: 0, n: 0 } };
  const days = new Set<string>();
  for (const m of meals) {
    if (m.nutrition_source !== 'db' || !m.nutrition) continue;
    sums[m.mealType].kcal += m.nutrition.kcal;
    sums[m.mealType].n += 1;
    days.add(m.date);
  }
  let day = 0;
  let any = false;
  for (const slot of PLAN_SLOTS) {
    if (sums[slot].n === 0) continue;
    bySlot[slot] = Math.round(sums[slot].kcal / sums[slot].n);
    day += bySlot[slot] as number;
    any = true;
  }
  if (sums.snack.n > 0) {
    bySlot.snack = Math.round(sums.snack.kcal / sums.snack.n);
    day += sums.snack.kcal / days.size;
    any = true;
  }
  return { bySlot, day: any ? Math.round(day) : null };
}
