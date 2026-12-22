/** Which week's fridge check is done or hidden, and when the last one was finished. Kept on the device. */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { checkWeek, nextMidnight } from './check';

interface FridgeCheckState {
  doneWeek: string | null;
  hiddenWeek: string | null;
  lastDoneAt: number | null;
  hiddenUntil: number | null;
  /** A finished check: marks this Sunday's week (on Sunday or Monday) and the time. */
  markDone: (now?: Date) => void;
  /** The card's ×: this Sunday's week, or today on any other day. */
  hide: (now?: Date) => void;
}

export const useFridgeCheckStore = create<FridgeCheckState>()(
  persist(
    (set, get) => ({
      doneWeek: null,
      hiddenWeek: null,
      lastDoneAt: null,
      hiddenUntil: null,
      markDone: (now = new Date()) => set({ doneWeek: checkWeek(now) ?? get().doneWeek, lastDoneAt: now.getTime() }),
      hide: (now = new Date()) => set({ hiddenWeek: checkWeek(now) ?? get().hiddenWeek, hiddenUntil: nextMidnight(now) }),
    }),
    { name: 'holo-fridge-check', storage: zustandStorage as any },
  ),
);
