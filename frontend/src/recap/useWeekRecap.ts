/**
 * The Sunday recap for Home, kept current while Home is focused: the week's
 * Rescue outcomes and the check-ins load on focus, and one timer re-reads the
 * clock at 10:00 and at midnight so the card comes and goes on time. Tab
 * screens never unmount, so nothing runs out of focus. Null outside the
 * window, once closed, and until the week's rows have loaded.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { fetchOutcomesBetween, type OutcomeTally } from '@/rescue/outcomes';
import { msUntilRecapChange, recapWeek, soonestEnding, weekBounds, weekRecap, type WeekRecap } from './recap';
import { useRecapStore } from './useRecapStore';

export function useWeekRecap(focused: boolean): WeekRecap | null {
  const userId = useAuthStore((s) => s.user?.id);
  const items = useInventoryStore((s) => s.items);
  const currency = useUserStore((s) => s.settings?.currency?.code) || 'EUR';
  const rows = useCheckinStore((s) => s.rows);
  const rowsOwner = useCheckinStore((s) => s.userId);
  const rowsLoadedAt = useCheckinStore((s) => s.loadedAt);
  const load = useCheckinStore((s) => s.load);
  const closedWeek = useRecapStore((s) => s.closedWeek);
  const [now, setNow] = useState(() => new Date());
  const [outcomes, setOutcomes] = useState<{ key: string; rows: OutcomeTally[] } | null>(null);
  const week = recapWeek(now);
  const weekKey = week?.start ?? null;
  const open = !!week && closedWeek !== week.start;

  useEffect(() => {
    if (!focused) return;
    setNow(new Date());
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msUntilRecapChange(new Date()));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [focused]);

  // Every focus re-reads: the Rescue mission is one tap away and writes straight to the table.
  useEffect(() => {
    if (!focused || !userId || !open || !weekKey) return;
    void load(userId);
    let live = true;
    const key = `${userId}|${weekKey}`;
    const { from, until } = weekBounds({ start: weekKey, end: weekKey });
    void fetchOutcomesBetween(userId, from, until).then((rows) => {
      if (live && rows !== null) setOutcomes({ key, rows });
    });
    return () => {
      live = false;
    };
  }, [focused, userId, open, weekKey, load]);

  return useMemo(() => {
    const shown = recapWeek(now);
    if (!userId || !shown || closedWeek === shown.start) return null;
    if (!outcomes || outcomes.key !== `${userId}|${shown.start}`) return null;
    if (rowsOwner !== userId || rowsLoadedAt === 0) return null;
    const soonest = soonestEnding(items ?? [], now);
    return weekRecap({ week: shown, checkins: rows, outcomes: outcomes.rows, currency, soonest: soonest?.name ?? null });
  }, [userId, now, closedWeek, outcomes, rows, rowsOwner, rowsLoadedAt, items, currency]);
}
