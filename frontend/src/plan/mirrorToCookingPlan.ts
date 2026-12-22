/**
 * One plan, two pages (10 Oct, Mariia: "meal plan from the widget and the one
 * on the Recipes page, connected"). The week Holo picks from the library is
 * written into the Recipes page's plan (`useCookingPlanStore`, weekday ×
 * meal) so Recipes → Plan, the Home widget and the week page show the same
 * dishes. Each library slot replaces whatever of the user's own sat on that
 * weekday and meal; the recipe snapshot comes from the library so the Recipes
 * page can open it without a fetch. Runs once per plan (the caller remembers
 * the plan id), so a dish the user removes on the Recipes page stays removed.
 */

import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useCookingPlanStore, type MealSlot, type PlanDay } from '@/store/useCookingPlanStore';
import type { Recipe } from '@/store/useRecipeStore';
import type { PlanMeal } from './types';

const WEEKDAYS: readonly PlanDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** 'YYYY-MM-DD' → the Recipes page's weekday key. */
export function weekdayOf(date: string): PlanDay {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** The civil date of the next `day` from `now`, today included — what "Plan a new day" asks Holo for. */
export function dateForWeekday(day: PlanDay, now: Date = new Date()): string {
  const diff = (WEEKDAYS.indexOf(day) - now.getDay() + 7) % 7;
  const d = new Date(now);
  d.setDate(d.getDate() + diff);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface MirrorResult {
  added: number;
  replaced: number;
  skipped: number;
}

export interface MirrorDeps {
  fetchRecipes?: (ids: string[]) => Promise<Recipe[]>;
  store?: Pick<ReturnType<typeof useCookingPlanStore.getState>, 'plannedRecipes' | 'addToPlan' | 'removeEntry'>;
  userId?: string | null;
}

/** Writes the week's library slots into the Recipes page plan. Slots without a library recipe are left alone. */
export async function mirrorWeekToCookingPlan(meals: readonly PlanMeal[], lang: string, deps: MirrorDeps = {}): Promise<MirrorResult> {
  const slots = meals.filter((m) => m.source === 'library' && m.recipe_id);
  const result: MirrorResult = { added: 0, replaced: 0, skipped: 0 };
  if (slots.length === 0) return result;

  const fetchRecipes = deps.fetchRecipes ?? ((ids: string[]) => getRecipesByIds(ids, useAuthStore.getState().session?.access_token, lang));
  const ids = [...new Set(slots.map((m) => m.recipe_id as string))];
  const recipes = new Map((await fetchRecipes(ids)).filter((r) => r?.id).map((r) => [r.id, r]));
  const userId = deps.userId === undefined ? (useAuthStore.getState().user?.id ?? null) : deps.userId;

  // A weekday and meal can get more than one dish (two top-up snacks): all of
  // them replace the user's own entries there together, so the second does not
  // remove the first.
  const planned = new Map<string, Set<string>>();
  for (const m of slots) {
    const group = `${weekdayOf(m.date)}|${m.mealType}`;
    planned.set(group, (planned.get(group) ?? new Set()).add(m.recipe_id as string));
  }
  const cleared = new Set<string>();

  for (const m of slots) {
    const recipe = recipes.get(m.recipe_id as string);
    if (!recipe) {
      result.skipped += 1;
      continue;
    }
    const store = deps.store ?? useCookingPlanStore.getState();
    const day = weekdayOf(m.date);
    const slot: MealSlot = m.mealType;
    const group = `${day}|${slot}`;
    // Replace the user's own dish on this weekday and meal; another member's entry is not ours to move.
    const mine = store.plannedRecipes.filter((e) => e.day === day && e.mealSlot === slot && (!e.userId || !userId || e.userId === userId));
    let removed = 0;
    if (!cleared.has(group)) {
      cleared.add(group);
      const keep = planned.get(group) ?? new Set<string>();
      for (const e of mine) {
        if (keep.has(e.recipeId)) continue;
        store.removeEntry(e.entryId);
        removed += 1;
      }
    }
    if (mine.some((e) => e.recipeId === recipe.id)) {
      result.skipped += 1;
      continue;
    }
    if (store.addToPlan(recipe, day, slot)) {
      result.added += 1;
      if (removed) result.replaced += 1;
    } else {
      result.skipped += 1;
    }
  }
  return result;
}
