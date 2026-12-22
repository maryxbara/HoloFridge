/**
 * Where the weight goal started (13 Oct v2 mockup, the progress track on the
 * Activity page). The server keeps only the current and goal weight; the
 * weight the person had when they set the goal is remembered on this phone so
 * the track can show how far they have come. Reset when the goal weight
 * changes, cleared when the goal is removed or the user signs out.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

interface WeightGoalStartState {
  /** Weight at the time the current goal weight was set. */
  startKg: number | null;
  /** The goal weight that start belongs to. */
  goalKg: number | null;
  /** Records the start when a goal is first set or its goal weight changes; a plain weight update keeps it. */
  note: (currentKg: number, goalKg: number) => void;
  clear: () => void;
}

export const useWeightGoalStart = create<WeightGoalStartState>()(
  persist(
    (set, get) => ({
      startKg: null,
      goalKg: null,
      note: (currentKg, goalKg) => {
        const s = get();
        if (s.startKg != null && s.goalKg === goalKg) return;
        set({ startKg: currentKg, goalKg });
      },
      clear: () => set({ startKg: null, goalKg: null }),
    }),
    { name: 'holo-weight-goal-start', storage: createJSONStorage(() => zustandStorage), partialize: (s) => ({ startKg: s.startKg, goalKg: s.goalKg }) },
  ),
);

/**
 * Share of the way from the start to the goal, 0..1; null when the start is
 * unknown or belongs to another goal. Works for losing and gaining alike.
 */
export function weightProgress(start: { startKg: number | null; goalKg: number | null }, currentKg: number, goalKg: number): number | null {
  if (start.startKg == null || start.goalKg !== goalKg) return null;
  const total = goalKg - start.startKg;
  if (total === 0) return 1;
  return Math.min(1, Math.max(0, (currentKg - start.startKg) / total));
}
