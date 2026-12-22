/**
 * Holiday table (25 Nov 2026, Mariia: "sort the products that are just for the
 * Christmas and New Year table"): products set aside for the holidays. Holo
 * leaves them out of everyday suggestions (rescue / expiring cards on Home)
 * and on 23 December the Fridge card says to thaw what is in the freezer.
 * Device only, per season.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { adventYear } from './advent';

interface HolidayTableState {
  year: number | null;
  ids: string[];
  toggle: (id: string, year: number) => void;
}

export const useHolidayTableStore = create<HolidayTableState>()(
  persist(
    (set, get) => ({
      year: null,
      ids: [],
      toggle: (id, year) => {
        const s = get();
        const ids = s.year === year ? s.ids : [];
        set({ year, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
      },
    }),
    { name: 'holo-holiday-table', storage: zustandStorage },
  ),
);

/** The ids set aside this season (an old season's list is ignored). */
export function reservedIds(state: { year: number | null; ids: string[] }, now: Date = new Date()): Set<string> {
  return new Set(state.year === adventYear(now) ? state.ids : []);
}

/** 23 December (or the preview): time to move frozen holiday food to the fridge. */
export function thawDay(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() === 23;
}
