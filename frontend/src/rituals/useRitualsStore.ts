/**
 * The one thing the rituals keep: the last day the Inventory page was opened
 * ("Look inside"). Device only; the Rescue and check-in rituals are read from
 * the account's own rows. The day's Rescue count, as last read from those
 * rows, is held in memory for the phone widgets and never persisted. The day
 * Holo last glowed for three of three is kept so it never shows twice a day.
 * Today with Holo hidden by its cross, or stepped aside after three of three,
 * is this visit only: in memory, and cleared when the app is opened again.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

export interface RescuedCount {
  owner: string;
  day: string;
  count: number;
}

interface RitualsStoreState {
  lookedDay: string | null;
  rescued: RescuedCount | null;
  glowDay: string | null;
  /** The day the cross hid Today with Holo, until the app is opened again. */
  hiddenDay: string | null;
  /** The day three of three stepped aside after its pop and glow, until the app is opened again. */
  asideDay: string | null;
  markLooked: (day: string) => void;
  markGlow: (day: string) => void;
  hideForDay: (day: string) => void;
  stepAside: (day: string) => void;
  /** The app was opened again (back from the background): Today with Holo shows again. */
  reopened: () => void;
  setRescued: (rescued: RescuedCount) => void;
  reset: () => void;
}

export const useRitualsStore = create<RitualsStoreState>()(
  persist(
    (set) => ({
      lookedDay: null,
      rescued: null,
      glowDay: null,
      hiddenDay: null,
      asideDay: null,
      markLooked: (day) => set({ lookedDay: day }),
      markGlow: (day) => set({ glowDay: day }),
      hideForDay: (day) => set({ hiddenDay: day }),
      stepAside: (day) => set({ asideDay: day }),
      reopened: () => set({ hiddenDay: null, asideDay: null }),
      setRescued: (rescued) => set({ rescued }),
      reset: () => set({ lookedDay: null, rescued: null, glowDay: null, hiddenDay: null, asideDay: null }),
    }),
    {
      name: 'holo-rituals',
      storage: zustandStorage,
      version: 2,
      partialize: (s) => ({ lookedDay: s.lookedDay, glowDay: s.glowDay }),
      // Version 1 saved the hidden day; a hidden card no longer outlives the visit.
      migrate: (persisted) => {
        const saved = (persisted ?? {}) as { lookedDay?: string | null; glowDay?: string | null };
        return { lookedDay: saved.lookedDay ?? null, glowDay: saved.glowDay ?? null };
      },
    },
  ),
);
