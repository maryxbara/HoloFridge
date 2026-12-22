/**
 * Holo's mood for Home, kept current while Home is focused: the check-ins
 * load on focus and one timer re-reads the clock at the check-in time, at
 * midnight and when Holo's day turns (06:00, 12:00, 23:00). Tab screens never
 * unmount, so nothing runs out of focus.
 *
 * Sleepy lasts for the Home visit that first sees the gap: leaving Home (the
 * fridge included) ends it, and the device flag keeps that gap from showing
 * him again.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { useGuideStore } from '@/guide/store';
import { useStreakStore } from '@/streak/useStreakStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { checkinTimeOf, dayKey } from '@/checkin/checkin';
import { msUntilEntryChange } from '@/checkin/entry';
import { dayPart, homeMood, msUntilDayPartChange, sleepyGap, type HomeMoodState } from './holoMood';
import { moodHydrated, onMoodHydrated, useMoodStore } from './useMoodStore';

export function useHoloMood(focused: boolean, ritualsDone = false, awake = false): HomeMoodState | null {
  const userId = useAuthStore((s) => s.user?.id);
  const items = useInventoryStore((s) => s.items);
  const rows = useCheckinStore((s) => s.rows);
  const rowsOwner = useCheckinStore((s) => s.userId);
  const rowsLoadedAt = useCheckinStore((s) => s.loadedAt);
  const load = useCheckinStore((s) => s.load);
  const dismissals = useGuideStore((s) => s.dismissed);
  const wanted = useUserStore((s) => s.settings?.notificationPrefs?.checkin !== false);
  const timeValue = useUserStore((s) => s.settings?.notificationPrefs?.checkinTime);
  const start = useMemo(() => checkinTimeOf(timeValue), [timeValue]);
  const days = useStreakStore((s) => s.days);
  const shownFor = useMoodStore((s) => s.sleepyShownFor);
  const markSleepyShown = useMoodStore((s) => s.markSleepyShown);
  const [now, setNow] = useState(() => new Date());
  const [hydrated, setHydrated] = useState(moodHydrated);
  const [sleepyFor, setSleepyFor] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated) return;
    if (moodHydrated()) {
      setHydrated(true);
      return;
    }
    return onMoodHydrated(() => setHydrated(true));
  }, [hydrated]);

  useEffect(() => {
    if (!focused) return;
    setNow(new Date());
    if (userId && wanted) void load(userId);
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, Math.min(msUntilEntryChange(new Date(), start), msUntilDayPartChange(new Date())));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [focused, userId, wanted, load, start]);

  const gap = sleepyGap(days ?? [], dayKey(now));
  const night = dayPart(now) === 'night';
  useEffect(() => {
    if (!focused) {
      setSleepyFor(null);
      return;
    }
    if (hydrated && gap && shownFor !== gap && !night) {
      setSleepyFor(gap);
      markSleepyShown(gap);
    }
  }, [focused, hydrated, gap, shownFor, markSleepyShown, night]);

  const checkins = userId && rowsOwner === userId && rowsLoadedAt > 0 ? rows : null;
  return useMemo(
    () =>
      userId
        ? homeMood({ items: items ?? [], now, checkins, checkinStart: start, checkinWanted: wanted, dismissals, sleepy: focused && sleepyFor !== null, ritualsDone, awake })
        : null,
    [userId, items, now, checkins, start, wanted, dismissals, focused, sleepyFor, ritualsDone, awake],
  );
}
