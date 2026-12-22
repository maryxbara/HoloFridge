/**
 * Data hook for the Activity widget. Values come from HealthKit / Health
 * Connect on the device only (A7) and never leave it. Reads happen while the
 * screen is focused and the health connection is on; otherwise the widget is
 * the "Connect" empty state.
 *
 * 13 Oct: also includes manually logged workouts so the widget shows the same
 * total as the Activity screen.
 */

import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { useActivityCache, activityState } from '@/health';
import { localDate } from '@/kcal/helpers';
import { useLoggedWorkouts } from '@/health/useLoggedWorkouts';
import { workoutsOn, workoutTotals } from '@/health/workouts';

export type ActivityWidgetData =
  | { status: 'loading' }
  | { status: 'empty'; connected: boolean; loggedKcal?: number }
  /** Connected on our side, but the OS no longer grants the read (Health Connect). */
  | { status: 'permission_lost'; connected: true; loggedKcal?: number }
  | {
      status: 'data' | 'stale' | 'error';
      connected: true;
      activeKcal: number | null;
      /** Kcal from manually logged workouts (Activity page); combined with activeKcal for the total. */
      loggedKcal: number;
      steps: number | null;
      workouts?: number;
      workoutMinutes?: number;
      /** Logged workout count today (Activity page). */
      loggedWorkouts: number;
      /** Logged workout minutes today (Activity page). */
      loggedMinutes: number;
      partial: boolean;
      source: 'healthkit' | 'health_connect';
      updatedAt: number | null;
      /** Last seven local days, oldest first, for the large size; `null` steps = no samples that day. */
      days: ActivityWeekDay[];
    };

export interface ActivityWeekDay {
  date: string;
  steps: number | null;
}

const REFRESH_EVERY_MS = 5 * 60 * 1000;

/**
 * `fullReadOnOpen`: the Activity page compares two whole weeks, so it reads
 * every cached day when it opens; the periodic and foreground reads (and the
 * Home widget) refresh today and yesterday only.
 */
export function useActivityWidgetData(options: { fullReadOnOpen?: boolean } = {}): ActivityWidgetData {
  const fullReadOnOpen = options.fullReadOnOpen === true;
  const isFocused = useSafeIsFocused();
  const connected = useHealthConsentStore((s) => s.accepted && s.connected);
  const today = useActivityCache((s) => s.today);
  const cachedDays = useActivityCache((s) => s.days);
  const reading = useActivityCache((s) => s.reading);
  const failed = useActivityCache((s) => s.failed);
  const permissionLost = useActivityCache((s) => s.permissionLost);
  const refresh = useActivityCache((s) => s.refresh);

  // Manually logged workouts from the Activity page (13 Oct).
  const loggedEntries = useLoggedWorkouts();
  const todayDate = localDate();
  const loggedTotals = useMemo(() => workoutTotals(workoutsOn(loggedEntries, todayDate)), [loggedEntries, todayDate]);

  // Declared before the periodic effect so the full read starts first; a
  // recent read requested while it runs is dropped.
  useEffect(() => {
    if (!fullReadOnOpen || !connected || !isFocused) return;
    const { fullReadAt } = useActivityCache.getState();
    if (fullReadAt == null || Date.now() - fullReadAt > REFRESH_EVERY_MS) void refresh(undefined, 'full');
  }, [fullReadOnOpen, connected, isFocused, refresh]);

  useEffect(() => {
    if (!connected || !isFocused) return;
    const stale = !today || Date.now() - today.readAt > REFRESH_EVERY_MS;
    if (stale) void refresh(undefined, 'recent');
    const timer = setInterval(() => void refresh(undefined, 'recent'), REFRESH_EVERY_MS);
    // Home stays focused while the phone is in a pocket, so a walk ends with
    // the interval paused and the last read on screen. Read again on return.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh(undefined, 'recent');
    });
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, [connected, isFocused, today, refresh]);

  if (!connected) return { status: 'empty', connected: false, loggedKcal: loggedTotals.kcal ?? 0 };
  if (permissionLost) return { status: 'permission_lost', connected: true, loggedKcal: loggedTotals.kcal ?? 0 };
  if (reading && !today) return { status: 'loading' };
  if (failed && !today) return { status: 'error', connected: true, activeKcal: null, loggedKcal: loggedTotals.kcal ?? 0, steps: null, loggedWorkouts: loggedTotals.count, loggedMinutes: loggedTotals.minutes, partial: false, source: 'healthkit', updatedAt: null, days: [] };
  const st = activityState(today, Date.now());
  if (st.status === 'empty' || st.status === 'error' || st.status === 'permission_lost') return { status: 'empty', connected: true, loggedKcal: loggedTotals.kcal ?? 0 };
  const s = st.summary;
  return {
    status: st.status === 'stale' ? 'stale' : 'data',
    connected: true,
    activeKcal: s.activeKcal,
    loggedKcal: loggedTotals.kcal ?? 0,
    steps: s.steps,
    workouts: s.workouts?.count,
    workoutMinutes: s.workouts?.minutes,
    loggedWorkouts: loggedTotals.count,
    loggedMinutes: loggedTotals.minutes,
    partial: s.partial || st.status === 'partial',
    source: s.source,
    updatedAt: s.readAt,
    // The cache holds 14 days for the Activity report; the widget draws the last 7.
    days: cachedDays.slice(-7).map((d) => ({ date: d.date, steps: d.summary.steps })),
  };
}
