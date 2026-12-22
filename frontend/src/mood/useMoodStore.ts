/**
 * What the mood keeps: which gap between opens has already shown sleepy Holo,
 * so a gap shows him once, and the day Holo last remembered yesterday (once a
 * day), which of Holo's lines his bubble has already shown and which one a
 * tap has seen. Device only, like the streak it reads.
 */

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

interface MoodStoreState {
  /** `sleepyGap` of the gap already shown; null before the first. */
  sleepyShownFor: string | null;
  markSleepyShown: (gap: string) => void;
  /** `YYYY-MM-DD` of the last "Holo remembers"; null before the first. */
  rememberedDay: string | null;
  markRemembered: (day: string) => void;
  /** `moodLineId`s the header bubble has shown, newest last; a line opens by itself only once. */
  linesShown: string[];
  markLineShown: (id: string) => void;
  /** `moodLineId` of the line a tap on Holo last showed; an urgent line keeps his dot until then. */
  lineSeen: string | null;
  markLineSeen: (id: string) => void;
  reset: () => void;
}

/** A few days of lines are plenty: each id carries its day, so older ones never come back. */
const LINES_SHOWN_KEPT = 24;
const withShown = (shown: string[], id: string) => [...shown.filter((s) => s !== id), id].slice(-LINES_SHOWN_KEPT);

export const useMoodStore = create<MoodStoreState>()(
  persist(
    (set) => ({
      sleepyShownFor: null,
      markSleepyShown: (gap) => set({ sleepyShownFor: gap }),
      rememberedDay: null,
      markRemembered: (day) => set({ rememberedDay: day }),
      linesShown: [],
      markLineShown: (id) => set((s) => ({ linesShown: withShown(s.linesShown, id) })),
      lineSeen: null,
      markLineSeen: (id) => set((s) => ({ lineSeen: id, linesShown: withShown(s.linesShown, id) })),
      reset: () => set({ sleepyShownFor: null, rememberedDay: null, linesShown: [], lineSeen: null }),
    }),
    {
      name: 'holo-mood',
      storage: zustandStorage,
      version: 1,
      partialize: (s) => ({ sleepyShownFor: s.sleepyShownFor, rememberedDay: s.rememberedDay, linesShown: s.linesShown, lineSeen: s.lineSeen }),
    },
  ),
);

type PersistApi = { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void };
const persistApi = () => (useMoodStore as unknown as { persist?: PersistApi }).persist;

/** Whether the saved flag has loaded; before that a gap already shown would look new. */
export function moodHydrated(): boolean {
  return persistApi()?.hasHydrated() ?? true;
}

export function onMoodHydrated(fn: () => void): () => void {
  return persistApi()?.onFinishHydration(fn) ?? (() => {});
}

export function useMoodHydrated(): boolean {
  const [hydrated, setHydrated] = useState(moodHydrated);
  useEffect(() => {
    if (hydrated) return;
    if (moodHydrated()) {
      setHydrated(true);
      return;
    }
    return onMoodHydrated(() => setHydrated(true));
  }, [hydrated]);
  return hydrated;
}
