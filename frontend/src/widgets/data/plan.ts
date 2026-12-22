/**
 * Data hook for the Meal plan widget v2 (S21): today's three slots from the
 * plan store, refreshed when Home is focused. `empty` when no plan covers
 * today; the last snapshot is kept (marked stale) when a refresh fails.
 *
 * `cookingPlanSlots` (8 Oct): when no v2 plan covers today, the widget shows
 * the recipes planned for today in Recipes → Plan instead.
 */

import { useEffect } from 'react';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { localDate } from '@/kcal/helpers';
import { STALE_AFTER_MS, usePlanStore, type PlanLoadStatus } from '@/plan/usePlanStore';
import type { PlanMeal, PlanSlot, PlanToday } from '@/plan/types';
import { PLAN_DAYS, type PlannedRecipe } from '@/store/useCookingPlanStore';
import type { ForYouItem } from '@/recipes/rotation';
import { FOCUS_REFRESH_MAX_AGE_MS } from '@/utils/focusRefresh';

export type PlanWidgetData =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'locked' }
  | { status: 'data' | 'stale' | 'error'; planId: string; date: string; slots: Record<PlanSlot, PlanMeal | null>; updatedAt: number | null };

export function usePlanWidgetData(): PlanWidgetData {
  const isFocused = useSafeIsFocused();
  const today = usePlanStore((s) => s.today);
  const fetchedAt = usePlanStore((s) => s.todayFetchedAt);
  const status = usePlanStore((s) => s.status);
  const loadToday = usePlanStore((s) => s.loadToday);

  useEffect(() => {
    if (!isFocused) return;
    const last = usePlanStore.getState().todayFetchedAt;
    if (last != null && Date.now() - last < FOCUS_REFRESH_MAX_AGE_MS) return;
    loadToday().catch(() => {});
  }, [isFocused, loadToday]);

  return toPlanWidgetData({ today, fetchedAt, status, now: Date.now() });
}

/** Pure mapping, tested on its own. */
export function toPlanWidgetData(input: { today: PlanToday | null; fetchedAt: number | null; status: PlanLoadStatus; now: number }): PlanWidgetData {
  const { today, fetchedAt, status, now } = input;
  if (status === 'locked') return { status: 'locked' };
  const isToday = today?.date === localDate(new Date(now));
  if (!today || !today.plan_id || !isToday) {
    if (status === 'loading' || status === 'idle') return { status: 'loading' };
    // A snapshot from another day is not today's plan; the server decides anew.
    return { status: 'empty' };
  }
  const base = { planId: today.plan_id, date: today.date, slots: today.slots, updatedAt: fetchedAt };
  if (status === 'error') return { status: 'error', ...base };
  if (fetchedAt != null && now - fetchedAt > STALE_AFTER_MS) return { status: 'stale', ...base };
  return { status: 'data', ...base };
}

const SLOT_ORDER: readonly PlanSlot[] = ['breakfast', 'lunch', 'dinner'];

/**
 * Today's Recipes-planner entries as widget slots, or null when there are none.
 * The meal the user chose wins; a snack has no place on the widget. Entries
 * planned without a meal: a breakfast / lunch / dinner recipe type takes that
 * slot, the others fill the free slots from the current one on. Never carries
 * kcal: the planner's recipes have no database nutrition, so the widget shows "—".
 */
/** A slot filled from the Recipes planner: the plan entry it came from, for remove / replace. */
export type PlannerMeal = PlanMeal & { entryId?: string };

export function cookingPlanSlots(entries: readonly Pick<PlannedRecipe, 'day' | 'recipeId' | 'recipe' | 'mealSlot' | 'entryId'>[], now: Date, active: PlanSlot): Record<PlanSlot, PlannerMeal | null> | null {
  const today = PLAN_DAYS[(now.getDay() + 6) % 7];
  const todays = entries.filter((e) => e.day === today && e.mealSlot !== 'snack');
  if (todays.length === 0) return null;
  const date = localDate(now);
  const slots: Record<PlanSlot, PlannerMeal | null> = { breakfast: null, lunch: null, dinner: null };
  const toMeal = (e: (typeof todays)[number], slot: PlanSlot): PlannerMeal => ({
    entryId: e.entryId,
    version: 2,
    date,
    mealType: slot,
    recipeKey: e.recipeId,
    recipeTitle: e.recipe.title,
    ingredients: [],
    prepTime: Number(e.recipe.cookTime ?? e.recipe.cook_time ?? 0) || 0,
    nutrition: null,
    nutrition_source: 'unavailable',
    logged_meal_id: null,
    image_url: e.recipe.image_url ?? null,
  });
  const unchosen: typeof todays = [];
  for (const e of todays) {
    const chosen = e.mealSlot as PlanSlot | undefined;
    if (chosen && SLOT_ORDER.includes(chosen)) {
      if (!slots[chosen]) slots[chosen] = toMeal(e, chosen);
    } else unchosen.push(e);
  }
  const rest: typeof todays = [];
  for (const e of unchosen) {
    const typed = String(e.recipe.meal_type ?? '').toLowerCase() as PlanSlot;
    if (SLOT_ORDER.includes(typed) && !slots[typed]) slots[typed] = toMeal(e, typed);
    else rest.push(e);
  }
  const from = SLOT_ORDER.indexOf(active);
  const order = [...SLOT_ORDER.slice(from), ...SLOT_ORDER.slice(0, from)];
  for (const e of rest) {
    const free = order.find((s) => !slots[s]);
    if (!free) break;
    slots[free] = toMeal(e, free);
  }
  return slots;
}

/**
 * What the widget's Replace sheet offers for one meal: that meal's library
 * recipes from the fridge-ranked list the device already holds, the ones the
 * fridge mostly covers first, none already on the day. The first is Holo's
 * pick, the next four the "choose yourself" list. No fetch, no AI.
 */
export function replacementCandidates(items: readonly ForYouItem[], slot: PlanSlot, exclude: ReadonlySet<string>, limit = 5): ForYouItem[] {
  const forSlot = items.filter((r) => String(r.meal_type ?? '').toLowerCase() === slot && !exclude.has(r.id));
  const covered = (r: ForYouItem) => r.total > 0 && r.matched / r.total >= 0.5;
  return [...forSlot.filter(covered), ...forSlot.filter((r) => !covered(r))].slice(0, limit);
}
