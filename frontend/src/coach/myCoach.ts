/**
 * My Coach (L5): the numbers the calm My Coach page shows, worked out on this
 * phone from what the bridge already sends. Nothing is invented:
 * - kcal is the sum of the trainer's own meal kcal, only when every meal has one;
 * - "in your fridge" matches the meal's foods against the fridge by name;
 * - minutes are an estimate from sets, reps, seconds and rest, shown as "about",
 *   and only when every exercise carries its sets and reps or seconds.
 * Missing from the bridge today (docs in the final report): the workout's own
 * duration, a daily kcal target, notes outside the thread, the trainer's photo.
 */

import type { ThreadMessage } from '@/services/trainerApi';
import type { CoachMeal, CoachWorkout } from './types';

/** Seconds one rep takes, on average, for the estimate. */
const SECONDS_PER_REP = 4;
/** Rest when the trainer left it out. */
const DEFAULT_REST_SEC = 60;
/** Moving to the next exercise and setting up. */
const SETUP_SEC = 60;

/** About how many minutes the workout takes, rounded to 5; null when the plan does not say enough. */
export function estimateMinutes(w: CoachWorkout | null | undefined): number | null {
  if (!w || w.exercises.length === 0) return null;
  let total = 0;
  for (const e of w.exercises) {
    const sets = e.sets ?? null;
    const work = e.seconds ?? (e.reps != null ? e.reps * SECONDS_PER_REP : null);
    if (sets == null || sets <= 0 || work == null || work <= 0) return null;
    total += sets * work + Math.max(0, sets - 1) * (e.restSec ?? DEFAULT_REST_SEC) + SETUP_SEC;
  }
  return Math.max(5, Math.round(total / 60 / 5) * 5);
}

/** The trainer's kcal for the day, only when every meal carries one. */
export function mealsKcal(meals: readonly CoachMeal[]): number | null {
  if (!meals.length || meals.some((m) => m.kcal == null)) return null;
  return Math.round(meals.reduce((sum, m) => sum + (m.kcal ?? 0), 0));
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** "Chicken breast" is in a fridge holding "Chicken breast fillet", and the other way round; whole words only. */
function has(fridge: readonly string[], food: string): boolean {
  const f = norm(food);
  if (!f) return true;
  return fridge.some((name) => name === f || ` ${name} `.includes(` ${f} `) || ` ${f} `.includes(` ${name} `));
}

/**
 * Meals whose every food is in the fridge, of the meals that list foods.
 * Null when no meal lists its foods (nothing to compare).
 */
export function mealsInFridge(meals: readonly CoachMeal[], fridgeNames: readonly string[]): { have: number; total: number } | null {
  const fridge = fridgeNames.map(norm).filter(Boolean);
  const listed = meals.filter((m) => m.foods.some((f) => norm(f.name)));
  if (!listed.length) return null;
  const have = listed.filter((m) => m.foods.every((f) => has(fridge, f.name))).length;
  return { have, total: listed.length };
}

/** The words of a message: its text, or a card's title or note. */
export function messageText(m: ThreadMessage): string | null {
  const b = (m.body ?? {}) as { text?: unknown; title?: unknown; note?: unknown };
  const v = [b.text, b.title, b.note].find((x) => typeof x === 'string' && x.trim());
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null;
}

/** The trainer's newest message or card, if any. */
export function latestFromCoach(messages: readonly ThreadMessage[] | null | undefined): ThreadMessage | null {
  if (!messages) return null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].sender === 'trainer') return messages[i];
  }
  return null;
}
