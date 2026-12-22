/**
 * Weigh-ins the person logs by hand (13 Oct, Mariia: "yes" to a weight log
 * for the progress track). One entry per local day, the latest save wins.
 * Kept on this phone like the workout log; only the current weight reaches
 * the account, on the kcal goal row, the way it always has (A7).
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

export interface WeighIn {
  /** Local day, YYYY-MM-DD. */
  date: string;
  kg: number;
}

interface WeightLogState {
  /** Ascending by date. */
  entries: WeighIn[];
  add: (date: string, kg: number) => void;
  remove: (date: string) => void;
  reset: () => void;
}

export const WEIGHT_KG_MIN = 30;
export const WEIGHT_KG_MAX = 300;
/** Older weigh-ins are dropped on write; a year is plenty for the trend. */
export const WEIGHT_KEEP_DAYS = 366;

function cutoffDay(now: Date): string {
  const d = new Date(now);
  d.setDate(d.getDate() - WEIGHT_KEEP_DAYS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const useWeightLog = create<WeightLogState>()(
  persist(
    (set, get) => ({
      entries: [],
      add: (date, kg) => {
        if (!Number.isFinite(kg) || kg < WEIGHT_KG_MIN || kg > WEIGHT_KG_MAX) return;
        const rounded = Math.round(kg * 10) / 10;
        const keep = cutoffDay(new Date());
        const rest = get().entries.filter((e) => e.date !== date && e.date >= keep);
        set({ entries: [...rest, { date, kg: rounded }].sort((a, b) => a.date.localeCompare(b.date)) });
      },
      remove: (date) => set({ entries: get().entries.filter((e) => e.date !== date) }),
      reset: () => set({ entries: [] }),
    }),
    { name: 'holo-weight-log', storage: createJSONStorage(() => zustandStorage), partialize: (s) => ({ entries: s.entries }) },
  ),
);

/** The most recent weigh-in, or null. */
export function latestWeighIn(entries: readonly WeighIn[]): WeighIn | null {
  return entries.length ? entries[entries.length - 1] : null;
}

/** Change from the weigh-in before the latest one, rounded to 0.1 kg; null with fewer than two. */
export function weightChange(entries: readonly WeighIn[]): number | null {
  if (entries.length < 2) return null;
  return Math.round((entries[entries.length - 1].kg - entries[entries.length - 2].kg) * 10) / 10;
}
