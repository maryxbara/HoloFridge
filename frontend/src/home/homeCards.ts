/**
 * The cards above Home's widgets (14 Dec 2026, Mariia: "I can't manage my home page").
 * Christmas, Advent, Tonight and the Sunday fridge check sat above the widgets with no
 * way to hide them. Edit Home now switches each on or off; the choice stays on this device,
 * and Reset brings them all back.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const HOME_CARDS = [
  { key: 'winter', label: 'christmas.eyebrow' },
  { key: 'advent', label: 'advent.title' },
  { key: 'tonight', label: 'cookNow.widget_eyebrow' },
  { key: 'fridge_check', label: 'fridgeCheck.eyebrow_week' },
] as const;

export type HomeCardKey = (typeof HOME_CARDS)[number]['key'];

function appStorage() {
  try {
    return (require('@/utils/storage') as typeof import('@/utils/storage')).zustandStorage;
  } catch {
    return null;
  }
}
const lazyStorage = {
  getItem: (name: string) => appStorage()?.getItem(name as never) ?? null,
  setItem: (name: string, value: unknown) => appStorage()?.setItem(name as never, value as never),
  removeItem: (name: string) => appStorage()?.removeItem(name as never),
};

interface HomeCardsState {
  hidden: HomeCardKey[];
  setOn: (key: HomeCardKey, on: boolean) => void;
  reset: () => void;
}

export const useHomeCards = create<HomeCardsState>()(
  persist(
    (set) => ({
      hidden: [],
      setOn: (key, on) =>
        set((s) => ({ hidden: on ? s.hidden.filter((k) => k !== key) : s.hidden.includes(key) ? s.hidden : [...s.hidden, key] })),
      reset: () => set({ hidden: [] }),
    }),
    { name: 'holo-home-cards', storage: lazyStorage as never },
  ),
);
