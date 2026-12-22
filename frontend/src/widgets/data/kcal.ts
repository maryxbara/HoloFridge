/**
 * Data hook for the Kcal widget: today's totals and the goal from the kcal
 * store, refreshed when Home is focused. `empty` until a target exists; the
 * last known numbers are kept (marked stale) when a refresh fails.
 */

import { useEffect } from 'react';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { localDate } from '@/kcal/helpers';
import { STALE_AFTER_MS, useKcalStore } from '@/kcal/useKcalStore';
import { useBurntOn } from '@/health/useLoggedWorkouts';
import { FOCUS_REFRESH_MAX_AGE_MS } from '@/utils/focusRefresh';

export type KcalWidgetData =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'data' | 'stale' | 'error'; eaten: number; target: number; protein_g?: number; carbs_g?: number; fat_g?: number; lastMeal?: string | null; updatedAt: number | null };

/** `enabled` false (a plan without kcal) loads nothing. */
export function useKcalWidgetData(enabled = true): KcalWidgetData {
  const isFocused = useSafeIsFocused();
  const today = useKcalStore((s) => s.today);
  const fetchedAt = useKcalStore((s) => s.todayFetchedAt);
  const goal = useKcalStore((s) => s.goal);
  const status = useKcalStore((s) => s.status);
  const loadToday = useKcalStore((s) => s.loadToday);
  const burnt = useBurntOn(localDate(new Date()));

  useEffect(() => {
    if (!isFocused || !enabled) return;
    const last = useKcalStore.getState().todayFetchedAt;
    if (last != null && Date.now() - last < FOCUS_REFRESH_MAX_AGE_MS) return;
    loadToday().catch(() => {});
  }, [isFocused, enabled, loadToday]);

  return toWidgetData({ today, fetchedAt, goal, status, now: Date.now(), burnt });
}

/** Pure mapping, tested on its own. */
export function toWidgetData(input: {
  today: { date: string; totals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }; target: number | null; meals: { items: { name: string }[]; recipe_key: string | null }[] } | null;
  fetchedAt: number | null;
  goal: { kcal_target: number } | null;
  status: 'idle' | 'loading' | 'ready' | 'error' | 'locked';
  now: number;
  /** Kcal burnt in today's hand-logged workouts; widens the target, stays on the phone. */
  burnt?: number;
}): KcalWidgetData {
  const { today, fetchedAt, goal, status, now, burnt = 0 } = input;
  const stored = today?.target ?? goal?.kcal_target ?? null;
  const target = stored ? stored + burnt : null;
  if (!target) return status === 'loading' || status === 'idle' ? { status: today ? 'empty' : 'loading' } : { status: 'empty' };

  // A persisted "today" from another calendar day is yesterday's dinner, not today's zero.
  const isToday = today?.date === localDate(new Date(now));
  const eaten = isToday && today ? today.totals.kcal : 0;
  const lastMeal = isToday && today && today.meals.length > 0 ? (today.meals[today.meals.length - 1].items[0]?.name ?? null) : null;
  const base = {
    eaten,
    target,
    protein_g: isToday ? today?.totals.protein_g : undefined,
    carbs_g: isToday ? today?.totals.carbs_g : undefined,
    fat_g: isToday ? today?.totals.fat_g : undefined,
    lastMeal,
    updatedAt: fetchedAt,
  };
  if (status === 'error') return { status: 'error', ...base };
  if (!isToday || (fetchedAt != null && now - fetchedAt > STALE_AFTER_MS)) return { status: 'stale', ...base };
  return { status: 'data', ...base };
}
