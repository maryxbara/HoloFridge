/**
 * Holo picks the winner — accepted-winner pin store.
 *
 * Records, per plan day, which planned entry Holo's pick landed on so the Plan
 * page can highlight it. This is a local-only highlight: it deliberately does
 * NOT touch the cooking-plan CRUD (`useCookingPlanStore`) — no entries are added,
 * removed, or reordered. Every other planned recipe stays exactly as it was.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { PlanDay } from '@/store/useCookingPlanStore';

interface HoloPickStoreState {
  /** entryId of Holo's chosen recipe, keyed by plan day. */
  picksByDay: Partial<Record<PlanDay, string>>;
  setPick: (day: PlanDay, entryId: string) => void;
  clearPick: (day: PlanDay) => void;
  getPick: (day: PlanDay) => string | undefined;
}

export const useHoloPickStore = create<HoloPickStoreState>()(
  persist(
    (set, get) => ({
      picksByDay: {},
      setPick: (day, entryId) =>
        set((state) => ({
          picksByDay: { ...state.picksByDay, [day]: entryId },
        })),
      clearPick: (day) =>
        set((state) => {
          const next = { ...state.picksByDay };
          delete next[day];
          return { picksByDay: next };
        }),
      getPick: (day) => get().picksByDay[day],
    }),
    {
      name: 'holo-pick-store',
      storage: zustandStorage,
      partialize: (state) => ({ picksByDay: state.picksByDay }),
    },
  ),
);
