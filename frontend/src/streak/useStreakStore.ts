/**
 * Days in a row the app was opened. Device only: nothing reaches the server.
 *
 * A day counts the first time the app is opened on it (local calendar). One
 * rest day a week (proposal 9 Oct 2026 §6): a single missed day pauses the
 * count instead of ending it, once per calendar week (Monday to Sunday). A
 * second miss in the same week, or two days in a row, starts the count again
 * at 1; recipes already unlocked stay. Reaching a milestone with a recipe kept
 * for it unlocks that recipe once and leaves it `pending` until Holo has
 * shown it.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { isMilestone, rewardDaysReached, rewardFor } from './rewards';

const RECENT_DAYS = 14;

export interface StreakData {
  lastDay: string | null;
  count: number;
  best: number;
  /** Local days the app was opened, oldest first, last two weeks. */
  days: string[];
  /** Milestone days whose recipe is unlocked, ascending. */
  unlocked: number[];
  /** Milestone unlocked and not yet shown by Holo. */
  pending: number | null;
  /** Monday of the week whose rest day is used; null when none this week. */
  restWeek?: string | null;
}

interface StreakState extends StreakData {
  /** The streak sheet on Home; not persisted, so Holo's bubble can open it from any screen. */
  sheetOpen: boolean;
  setSheetOpen: (open: boolean) => void;
  recordOpen: (now?: Date) => void;
  markShown: () => void;
  reset: () => void;
}

export const EMPTY_STREAK: StreakData = { lastDay: null, count: 0, best: 0, days: [], unlocked: [], pending: null, restWeek: null };

export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

/** Monday of the week holding `key`. */
export function weekOf(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const offset = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return addDays(key, -offset);
}

/**
 * Whether the gap between `lastDay` and `today` is covered: no gap, or exactly
 * one missed day whose week has not used its rest day yet.
 */
export function restDayCovers(s: Pick<StreakData, 'lastDay' | 'restWeek'>, today: string): 'none' | 'kept' | 'rest' {
  if (!s.lastDay) return 'none';
  if (addDays(s.lastDay, 1) === today) return 'kept';
  const missed = addDays(s.lastDay, 1);
  if (addDays(s.lastDay, 2) === today && s.restWeek !== weekOf(missed)) return 'rest';
  return 'none';
}

/** The streak after the app is opened on `today`. Same object when today already counted. */
export function advance(s: StreakData, today: string): StreakData {
  if (s.lastDay === today) return s;
  const cover = restDayCovers(s, today);
  const count = cover === 'none' ? 1 : s.count + 1;
  const restWeek = cover === 'rest' ? weekOf(addDays(s.lastDay!, 1)) : cover === 'kept' ? s.restWeek ?? null : null;
  const days = [...s.days.filter((d) => d !== today), today].slice(-RECENT_DAYS);
  const fresh = rewardFor(count) && !s.unlocked.includes(count);
  return {
    lastDay: today,
    count,
    best: Math.max(s.best, count),
    days,
    unlocked: fresh ? [...s.unlocked, count].sort((a, b) => a - b) : s.unlocked,
    pending: fresh ? count : s.pending,
    restWeek,
  };
}

/**
 * A stored streak brought onto the current reward days. Nothing earned is
 * taken away and the count is untouched: every reward day the best streak
 * reached is unlocked, and days that no longer carry a recipe are dropped.
 */
export function onCurrentRewards(s: StreakData): StreakData {
  const reached = rewardDaysReached(s.best ?? 0);
  const unlocked = [...new Set([...(s.unlocked ?? []).filter(isMilestone), ...reached])].sort((a, b) => a - b);
  const pending = s.pending != null && isMilestone(s.pending) ? s.pending : null;
  return { ...s, unlocked, pending };
}

/** Days in a row as of `today`: 0 once the streak can no longer be kept (two misses, or the week's rest day already used). */
export function currentCount(s: Pick<StreakData, 'lastDay' | 'count' | 'restWeek'>, today: string): number {
  if (!s.lastDay) return 0;
  if (s.lastDay === today) return s.count;
  return restDayCovers(s, today) === 'none' ? 0 : s.count;
}

export const useStreakStore = create<StreakState>()(
  persist(
    (set) => ({
      ...EMPTY_STREAK,
      sheetOpen: false,
      setSheetOpen: (open) => set({ sheetOpen: open }),
      recordOpen: (now = new Date()) =>
        set((s) => {
          const next = advance(s, dayKey(now));
          return next === s ? s : next;
        }),
      markShown: () => set({ pending: null }),
      reset: () => set({ ...EMPTY_STREAK }),
    }),
    {
      name: 'holo-streak',
      storage: zustandStorage,
      // 1: reward days 3 … 365 (20 Oct 2026).
      version: 1,
      migrate: (persisted) => {
        const s = onCurrentRewards({ ...EMPTY_STREAK, ...(persisted as Partial<StreakData>) });
        return { ...s, restWeek: s.restWeek ?? null };
      },
      partialize: (s) => ({ lastDay: s.lastDay, count: s.count, best: s.best, days: s.days, unlocked: s.unlocked, pending: s.pending, restWeek: s.restWeek ?? null }),
    },
  ),
);
