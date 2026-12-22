/**
 * Meal plan v2 store (S21): today's three slots for the widget and the
 * current week for the MealPlanWeek page. Persisted so the widget paints
 * from the last snapshot before the refetch; the server is the source of
 * truth and every number in here came from it.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { ApiFail } from '@/kcal/mealsApi';
import type { Meal } from '@/kcal/types';
import * as api from './planApi';
import type { MealSlot, PlanMeal, PlanToday, PlanWeek } from './types';

export type PlanLoadStatus = 'idle' | 'loading' | 'ready' | 'error' | 'locked';
export const STALE_AFTER_MS = 15 * 60 * 1000;

interface PlanState {
  today: PlanToday | null;
  todayFetchedAt: number | null;
  status: PlanLoadStatus;
  week: PlanWeek | null;
  weekStatus: PlanLoadStatus;
  generating: boolean;
  /** The plan whose library dishes were already written into the Recipes page plan (`mirrorWeekToCookingPlan`). */
  mirroredPlanId: string | null;

  loadToday: () => Promise<void>;
  loadWeek: () => Promise<void>;
  generate: (startDate: string, idempotencyKey: string) => Promise<{ ok: true; plan: PlanWeek } | ApiFail>;
  /** One date re-picked by Holo (10 Oct). */
  generateDay: (date: string, idempotencyKey: string) => Promise<{ ok: true; plan: PlanWeek } | ApiFail>;
  logSlot: (planId: string, slot: MealSlot, date: string, idempotencyKey: string, portion?: 0.5 | 1 | 1.5, recipeKey?: string) => Promise<{ ok: true; meal: Meal; planMeal: PlanMeal } | ApiFail>;
  markMirrored: (planId: string) => void;
  reset: () => void;
}

const initial = { today: null, todayFetchedAt: null, status: 'idle' as PlanLoadStatus, week: null, weekStatus: 'idle' as PlanLoadStatus, generating: false, mirroredPlanId: null as string | null };

function withLogged(week: PlanWeek | null, planMeal: PlanMeal): PlanWeek | null {
  if (!week) return null;
  return { ...week, meals: week.meals.map((m) => (m.date === planMeal.date && m.mealType === planMeal.mealType && m.recipeKey === planMeal.recipeKey ? planMeal : m)) };
}

export const usePlanStore = create<PlanState>()(
  persist(
    (set, get) => ({
      ...initial,

      loadToday: async () => {
        if (get().status !== 'ready') set({ status: 'loading' });
        const res = await api.fetchToday();
        if (res.ok) {
          set({ today: res.data, todayFetchedAt: Date.now(), status: 'ready' });
        } else {
          set({ status: res.reason === 'locked' ? 'locked' : 'error' });
        }
      },

      loadWeek: async () => {
        if (get().weekStatus !== 'ready') set({ weekStatus: 'loading' });
        const res = await api.fetchCurrentWeek();
        if (res.ok) set({ week: res.data, weekStatus: 'ready' });
        else set({ weekStatus: res.reason === 'locked' ? 'locked' : 'error' });
      },

      generate: async (startDate, idempotencyKey) => {
        set({ generating: true });
        const res = await api.generateWeek(startDate, idempotencyKey);
        if (!res.ok) {
          set({ generating: false });
          return res;
        }
        set({ week: res.data, weekStatus: 'ready', generating: false });
        await get().loadToday();
        return { ok: true, plan: res.data };
      },

      generateDay: async (date, idempotencyKey) => {
        set({ generating: true });
        const res = await api.generateDay(date, idempotencyKey);
        if (!res.ok) {
          set({ generating: false });
          return res;
        }
        set({ week: res.data, weekStatus: 'ready', generating: false });
        await get().loadToday();
        return { ok: true, plan: res.data };
      },

      logSlot: async (planId, slot, date, idempotencyKey, portion, recipeKey) => {
        const res = await api.logSlot(planId, slot, { date, portion, ...(recipeKey ? { recipe_key: recipeKey } : {}) }, idempotencyKey);
        if (!res.ok) return res;
        const planMeal = res.data.plan_meal;
        const today = get().today;
        set({
          week: withLogged(get().week, planMeal),
          today: today && today.date === date && slot !== 'snack' ? { ...today, slots: { ...today.slots, [slot]: planMeal } } : today,
        });
        return { ok: true, meal: res.data.meal, planMeal };
      },

      markMirrored: (planId) => set({ mirroredPlanId: planId }),

      reset: () => set({ ...initial }),
    }),
    {
      name: 'holo-meal-plan-v2',
      storage: createJSONStorage(() => zustandStorage),
      partialize: (s) => ({ today: s.today, todayFetchedAt: s.todayFetchedAt, week: s.week, mirroredPlanId: s.mirroredPlanId }),
    },
  ),
);
