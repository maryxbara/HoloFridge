/**
 * Meal plan v2 — rotation (docs/holo-redesign-v4.md C8, S21).
 *
 * "Different recipes every day, per user": a week never repeats a dish within
 * itself, and avoids dishes the user has seen recently (seen_recipes, the same
 * table the Recipes rail uses). Pure functions; the route reads and writes.
 */

import { PLAN_SLOTS, type MealPlanWeekOutput } from '../ai/schemas/mealPlanWeek.js';

export const PLAN_KEY_PREFIX = 'plan-';
/** How far back a dish counts as "seen" when the next week is written. */
export const ROTATION_WINDOW_DAYS = 28;
/** Upper bound on the avoid list handed to the model. */
export const AVOID_LIMIT = 60;

/** Lower-case, diacritics removed, single-spaced — the identity of a dish title. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** The seen_recipes key for a planned dish; stable for the same title. */
export function planRecipeKey(title: string): string {
  return PLAN_KEY_PREFIX + normalizeTitle(title).replace(/ /g, '-').slice(0, 80);
}

/** Dish titles of a validated week, in day/slot order. */
export function weekTitles(week: MealPlanWeekOutput): string[] {
  const out: string[] = [];
  for (const day of week.days) for (const slot of PLAN_SLOTS) out.push(day[slot].title);
  return out;
}

/** Titles that occur more than once inside the week (normalised). */
export function repeatedWithinWeek(week: MealPlanWeekOutput): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const title of weekTitles(week)) {
    const k = normalizeTitle(title);
    if (seen.has(k)) dup.add(title);
    seen.add(k);
  }
  return [...dup];
}

/** Titles of the week that are on the avoid list (normalised compare). */
export function repeatedFromHistory(week: MealPlanWeekOutput, avoid: readonly string[]): string[] {
  const avoidKeys = new Set(avoid.map((a) => planRecipeKey(a)));
  return weekTitles(week).filter((t) => avoidKeys.has(planRecipeKey(t)));
}

/**
 * Titles to hand the model as "do not write these again", from recent
 * seen_recipes rows. Only plan keys are turned back into readable titles; the
 * library keys from the Recipes rail are passed through as they are.
 */
export function avoidListFrom(rows: readonly { recipe_key: string }[], limit: number = AVOID_LIMIT): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.recipe_key;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key.startsWith(PLAN_KEY_PREFIX) ? key.slice(PLAN_KEY_PREFIX.length).replace(/-/g, ' ') : key);
    if (out.length >= limit) break;
  }
  return out;
}

/** 'YYYY-MM-DD' for the n-th day after a civil start date. */
export function addDays(date: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error('bad date');
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

/** The seven civil dates a week plan covers. */
export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** The user's civil date for a JS-style offset (minutes west of UTC). */
export function civilToday(now: Date, offsetMinutes: number): string {
  return new Date(now.getTime() - offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export function isCivilDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}
