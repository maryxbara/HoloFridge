/**
 * The Sunday recap's one device-only fact: the week whose recap was closed
 * (its Monday), so Close hides that week's card on this phone.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

interface RecapStoreState {
  closedWeek: string | null;
  close: (weekStart: string) => void;
  reset: () => void;
}

export const useRecapStore = create<RecapStoreState>()(
  persist(
    (set) => ({
      closedWeek: null,
      close: (weekStart) => set({ closedWeek: weekStart }),
      reset: () => set({ closedWeek: null }),
    }),
    {
      name: 'holo-recap',
      storage: zustandStorage,
      version: 1,
      partialize: (s) => ({ closedWeek: s.closedWeek }),
    },
  ),
);
