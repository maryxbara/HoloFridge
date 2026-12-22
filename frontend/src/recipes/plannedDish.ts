/**
 * Tonight's dish (14 Dec 2026, Mariia): "Cook this" on Cook now remembers the
 * recipe for that local day, so the evening check-in can ask "Did you make
 * it?" and one tap opens the recipe's "I cooked this" with the fridge
 * deduction ready. Cooking it from the recipe page clears it. Kept on the
 * device; rules only, no AI, every plan.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { dayKey } from '@/checkin/checkin';

export interface PlannedDish {
  day: string;
  recipeId: string;
  title: string;
}

interface PlannedDishState {
  dish: PlannedDish | null;
  plan: (recipeId: string, title: string, now?: Date) => void;
  /** Cooked or dismissed; with a recipe id, only when it is that recipe. */
  clear: (recipeId?: string) => void;
}

export const usePlannedDish = create<PlannedDishState>()(
  persist(
    (set, get) => ({
      dish: null,
      plan: (recipeId, title, now = new Date()) => set({ dish: { day: dayKey(now), recipeId, title } }),
      clear: (recipeId) => {
        const d = get().dish;
        if (!d || (recipeId && d.recipeId !== recipeId)) return;
        set({ dish: null });
      },
    }),
    { name: 'holo-planned-dish', storage: zustandStorage as any },
  ),
);

/** The dish planned for that evening, or null. */
export function plannedFor(dish: PlannedDish | null, day: string): PlannedDish | null {
  return dish && dish.day === day ? dish : null;
}
