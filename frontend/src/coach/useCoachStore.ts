/**
 * Today's Coach data, shared by the Home Coach card and the pinned Coach
 * widgets so Home asks once. Not persisted: it is the trainer's plan as the
 * server has it, asked again after REFRESH_MS when Home is focused. The week
 * is asked with it so the Progress widget's ring counts as the Progress tab
 * does; `weekKnown` is false when that answer did not come.
 */

import { create } from 'zustand';
import { localDate } from '@/kcal/helpers';
import { fetchTrainerThread } from '@/services/trainerApi';
import { fetchCoachProgress, fetchCoachToday, fetchCoachWeek } from './api';
import type { CoachLink, CoachProgress, CoachToday, CoachWeek } from './types';

export const REFRESH_MS = 60 * 1000;

interface CoachState {
  link: CoachLink | null;
  today: CoachToday | null;
  progress: CoachProgress | null;
  week: CoachWeek | null;
  weekKnown: boolean;
  unread: number;
  /** Last answered load; 0 = never. */
  fetchedAt: number;
  load: (force?: boolean) => Promise<void>;
  reset: () => void;
}

const EMPTY = { link: null, today: null, progress: null, week: null, weekKnown: false, unread: 0, fetchedAt: 0 };
let inFlight: Promise<void> | null = null;

export const useCoachStore = create<CoachState>()((set, get) => ({
  ...EMPTY,
  load: (force = false) => {
    if (!force && Date.now() - get().fetchedAt < REFRESH_MS) return Promise.resolve();
    if (inFlight) return inFlight;
    const date = localDate();
    inFlight = (async () => {
      const [today, progress, week, thread] = await Promise.all([
        fetchCoachToday(date),
        fetchCoachProgress(date),
        fetchCoachWeek(date).catch(() => null),
        fetchTrainerThread().catch(() => null),
      ]);
      if (!today.ok) return;
      const link = today.data.link;
      const weekOk = Boolean(link && week?.ok);
      set({
        link,
        today: link ? today.data.today ?? null : null,
        progress: link && progress.ok ? progress.data.progress ?? null : null,
        week: weekOk && week?.ok ? week.data.week ?? null : null,
        weekKnown: weekOk,
        unread: link ? thread?.unreadCount ?? 0 : 0,
        fetchedAt: Date.now(),
      });
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  },
  reset: () => set(EMPTY),
}));
