/**
 * Kcal store: today's day (meals, totals, target) and the goal, persisted so
 * the Kcal widget draws the last known numbers at cold start and marks them
 * stale instead of showing a spinner. Days other than today are fetched on
 * demand by the day screen and kept in memory only.
 *
 * Nothing here computes nutrition; totals come from the server. Logging and
 * deleting go through mealsApi and then refetch the affected day (and forget
 * the cached week that held it). S16 adds weeks and saved meal templates.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { localDate } from './helpers';
import * as api from './mealsApi';
import type { ApiFail } from './mealsApi';
import type { GoalBody, LogMealBody, Meal, MealDay, MealWeek, NutritionGoal, SavedMeal, SavedMealItem, UpdateMealBody, WeightGoalBody } from './types';

export type KcalLoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'locked';

interface KcalState {
  /** Persisted: the last fetched "today". */
  today: MealDay | null;
  todayFetchedAt: number | null;
  goal: NutritionGoal | null;
  status: KcalLoadStatus;
  /** In-memory cache of other days by date. */
  days: Record<string, MealDay>;
  /** S16: in-memory weeks by start date. */
  weeks: Record<string, MealWeek>;
  /** S16: saved meal templates; `null` = not loaded, `'unavailable'` = table not there yet. */
  savedMeals: SavedMeal[] | null | 'unavailable';

  loadToday: () => Promise<void>;
  /** The full goal row (method, measurements, weight goal); the day endpoints carry only the target and macros. */
  loadGoal: () => Promise<void>;
  loadDay: (date: string) => Promise<MealDay | null>;
  loadWeek: (start: string) => Promise<MealWeek | null>;
  loadSavedMeals: () => Promise<void>;
  saveMealTemplate: (body: { name: string; items: SavedMealItem[] }) => Promise<{ ok: true; meal: SavedMeal } | ApiFail>;
  removeSavedMeal: (id: string) => Promise<{ ok: true } | ApiFail>;
  logMeal: (body: LogMealBody, idempotencyKey: string) => Promise<{ ok: true; meal: Meal } | ApiFail>;
  deleteMeal: (id: string, date: string) => Promise<{ ok: true } | ApiFail>;
  updateMeal: (id: string, date: string, body: UpdateMealBody, idempotencyKey: string) => Promise<{ ok: true; meal: Meal } | ApiFail>;
  saveGoal: (body: GoalBody) => Promise<{ ok: true; goal: NutritionGoal } | ApiFail>;
  /** 13 Oct: goal weight + pace; reloads today only when Apply changed the target. */
  saveWeightGoal: (body: WeightGoalBody) => Promise<{ ok: true; goal: NutritionGoal } | ApiFail>;
  reset: () => void;
}

/**
 * `/api/meals?date=` returns only `kcal_target` and the macros of the goal. Replacing
 * the stored goal with that dropped the method, measurements and weight goal every
 * time today reloaded (13 Oct, Mariia: goal "not saving"). Merge instead.
 */
export function mergeGoal(current: NutritionGoal | null, fromDay: NutritionGoal | null | undefined): NutritionGoal | null {
  if (!fromDay) return current;
  return current ? { ...current, ...fromDay } : fromDay;
}

const initial = { today: null, todayFetchedAt: null, goal: null, status: 'idle' as KcalLoadStatus, days: {}, weeks: {}, savedMeals: null as SavedMeal[] | null | 'unavailable' };

export const useKcalStore = create<KcalState>()(
  persist(
    (set, get) => ({
      ...initial,

      loadToday: async () => {
        const date = localDate();
        if (get().status !== 'ready') set({ status: 'loading' });
        const res = await api.fetchDay(date);
        if (res.ok) {
          set({ today: res.data, todayFetchedAt: Date.now(), goal: mergeGoal(get().goal, res.data.goal), status: 'ready', days: { ...get().days, [date]: res.data } });
          // First load on this device: the day's goal has no method or measurements yet, so fetch the row once.
          if (res.data.goal && !get().goal?.method) void get().loadGoal();
        } else if (res.reason === 'locked') {
          set({ status: 'locked' });
        } else {
          set({ status: 'error' });
        }
      },

      loadGoal: async () => {
        const res = await api.fetchGoal();
        if (res.ok && res.data) set({ goal: res.data });
      },

      loadDay: async (date) => {
        const res = await api.fetchDay(date);
        if (!res.ok) return null;
        const patch: Partial<KcalState> = { days: { ...get().days, [date]: res.data } };
        if (date === localDate()) Object.assign(patch, { today: res.data, todayFetchedAt: Date.now(), goal: mergeGoal(get().goal, res.data.goal), status: 'ready' });
        set(patch);
        return res.data;
      },

      loadWeek: async (start) => {
        const res = await api.fetchWeek(start);
        if (!res.ok) return null;
        set({ weeks: { ...get().weeks, [start]: res.data } });
        return res.data;
      },

      loadSavedMeals: async () => {
        const res = await api.fetchSavedMeals();
        if (res.ok) set({ savedMeals: res.data });
        else if (res.reason === 'unavailable') set({ savedMeals: 'unavailable' });
      },

      saveMealTemplate: async (body) => {
        const res = await api.createSavedMeal(body);
        if (!res.ok) {
          if (res.reason === 'unavailable') set({ savedMeals: 'unavailable' });
          return res;
        }
        const cur = get().savedMeals;
        set({ savedMeals: [res.data, ...(Array.isArray(cur) ? cur : [])] });
        return { ok: true, meal: res.data };
      },

      removeSavedMeal: async (id) => {
        const res = await api.deleteSavedMeal(id);
        if (!res.ok && res.reason !== 'not_found') return res;
        const cur = get().savedMeals;
        if (Array.isArray(cur)) set({ savedMeals: cur.filter((m) => m.id !== id) });
        return { ok: true };
      },

      logMeal: async (body, key) => {
        const res = await api.logMeal(body, key);
        if (!res.ok) return res;
        const date = localDate(new Date(res.data.eaten_at));
        await get().loadDay(date);
        // The week that holds this day is stale now; drop it so the Week view refetches.
        const weeks = { ...get().weeks };
        for (const start of Object.keys(weeks)) if (weeks[start].days.some((d) => d.date === date)) delete weeks[start];
        set({ weeks });
        return { ok: true, meal: res.data };
      },

      deleteMeal: async (id, date) => {
        const res = await api.deleteMeal(id);
        if (!res.ok && res.reason !== 'not_found') return res;
        await get().loadDay(date);
        const weeks = { ...get().weeks };
        for (const start of Object.keys(weeks)) if (weeks[start].days.some((d) => d.date === date)) delete weeks[start];
        set({ weeks });
        return { ok: true };
      },

      updateMeal: async (id, date, body, key) => {
        const res = await api.updateMeal(id, body, key);
        if (!res.ok) return res;
        await get().loadDay(date);
        const weeks = { ...get().weeks };
        for (const start of Object.keys(weeks)) if (weeks[start].days.some((d) => d.date === date)) delete weeks[start];
        set({ weeks });
        return { ok: true, meal: res.data };
      },

      saveGoal: async (body) => {
        const res = await api.saveGoal(body);
        if (!res.ok) return res;
        set({ goal: res.data });
        await get().loadToday();
        return { ok: true, goal: res.data };
      },

      saveWeightGoal: async (body) => {
        const before = get().goal?.kcal_target ?? null;
        const res = await api.saveWeightGoal(body);
        if (!res.ok) return res;
        set({ goal: res.data });
        if (res.data.kcal_target !== before) await get().loadToday();
        return { ok: true, goal: res.data };
      },

      reset: () => set({ ...initial }),
    }),
    {
      name: 'holo-kcal',
      storage: createJSONStorage(() => zustandStorage),
      partialize: (s) => ({ today: s.today, todayFetchedAt: s.todayFetchedAt, goal: s.goal }),
    },
  ),
);

/** Six hours without a refresh counts as stale, same rule as the phone widgets (B5.15). */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;
