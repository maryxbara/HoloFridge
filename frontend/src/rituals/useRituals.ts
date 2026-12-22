/**
 * Today's rituals for Home, kept current while Home is focused: today's
 * Rescue outcomes and the check-ins load on focus, and one timer re-reads the
 * clock at the check-in time and at midnight. Tab screens never unmount, so
 * nothing runs out of focus.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { checkinTimeOf, dayKey } from '@/checkin/checkin';
import { msUntilEntryChange } from '@/checkin/entry';
import { fetchRescuedCount } from '@/rescue/outcomes';
import { rituals, type Rituals } from './rituals';
import { useRitualsStore } from './useRitualsStore';

export function useRituals(focused: boolean): Rituals | null {
  const userId = useAuthStore((s) => s.user?.id);
  const items = useInventoryStore((s) => s.items);
  const rows = useCheckinStore((s) => s.rows);
  const rowsOwner = useCheckinStore((s) => s.userId);
  const rowsLoadedAt = useCheckinStore((s) => s.loadedAt);
  const load = useCheckinStore((s) => s.load);
  const timeValue = useUserStore((s) => s.settings?.notificationPrefs?.checkinTime);
  const start = useMemo(() => checkinTimeOf(timeValue), [timeValue]);
  const lookedDay = useRitualsStore((s) => s.lookedDay);
  const rescued = useRitualsStore((s) => s.rescued);
  const setRescued = useRitualsStore((s) => s.setRescued);
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);

  useEffect(() => {
    if (!focused) return;
    setNow(new Date());
    if (userId) void load(userId);
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msUntilEntryChange(new Date(), start));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [focused, userId, load, start]);

  // Every focus re-reads: the Rescue mission is one tap away and writes straight to the table.
  useEffect(() => {
    if (!focused || !userId) return;
    let live = true;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    void fetchRescuedCount(userId, midnight.toISOString()).then((count) => {
      if (live && count !== null) setRescued({ owner: userId, day: today, count });
    });
    return () => {
      live = false;
    };
  }, [focused, userId, today, setRescued]);

  const rescuedToday = rescued && rescued.owner === userId && rescued.day === today ? rescued.count : null;
  const checkins = userId && rowsOwner === userId && rowsLoadedAt > 0 ? rows : null;
  return useMemo(
    () => (userId ? rituals({ items: items ?? [], now, lookedDay, rescuedToday, checkins, checkinStart: start }) : null),
    [userId, items, now, lookedDay, rescuedToday, checkins, start],
  );
}
