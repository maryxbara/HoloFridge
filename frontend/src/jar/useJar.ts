/**
 * This month's and last month's Rescue outcomes for Holo's jar, re-read on
 * every focus: the Rescue mission is one tap away and writes straight to the
 * table.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { fetchOutcomesBetween, type OutcomeTally } from '@/rescue/outcomes';
import { jarMonths, splitMonths, type JarMonths, type MonthTally } from './jar';

export interface JarData {
  months: JarMonths;
  current: MonthTally;
  previous: MonthTally;
}

export type JarState = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & JarData);

export function useJar(focused: boolean, currency: string): JarState {
  const userId = useAuthStore((s) => s.user?.id);
  const [loaded, setLoaded] = useState<{ key: string; months: JarMonths; rows: OutcomeTally[] | null } | null>(null);

  useEffect(() => {
    if (!focused || !userId) return;
    let live = true;
    const months = jarMonths(new Date());
    const key = `${userId}|${months.thisStart.getTime()}`;
    void fetchOutcomesBetween(userId, months.lastStart, months.nextStart).then((rows) => {
      if (live) setLoaded({ key, months, rows });
    });
    return () => {
      live = false;
    };
  }, [focused, userId]);

  return useMemo<JarState>(() => {
    if (!loaded || !userId || !loaded.key.startsWith(`${userId}|`)) return { status: 'loading' };
    if (loaded.rows === null) return { status: 'error' };
    return { status: 'ready', months: loaded.months, ...splitMonths(loaded.rows, loaded.months, currency) };
  }, [loaded, userId, currency]);
}
