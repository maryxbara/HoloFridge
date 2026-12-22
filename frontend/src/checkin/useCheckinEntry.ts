/**
 * The check-in row for the header Holo's sheet, kept current while the screen
 * is focused: this week's answers load on focus, and one timer flips the row
 * at the check-in time and at midnight. Tab screens never unmount, so nothing
 * runs while the screen is out of focus.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useGuideStore } from '@/guide/store';
import { useUserStore } from '@/store/useUserStore';
import type { Card } from '@/guide/rules';
import { useCheckinStore } from './useCheckinStore';
import { checkinEntryCard, msUntilEntryChange } from './entry';
import { checkinTimeOf } from './checkin';

export function useCheckinEntry(focused: boolean): Card | null {
  const userId = useAuthStore((s) => s.user?.id);
  const rows = useCheckinStore((s) => s.rows);
  const load = useCheckinStore((s) => s.load);
  const dismissals = useGuideStore((s) => s.dismissed);
  // The Evening check-in switch turns off the question, not only its notification.
  const wanted = useUserStore((s) => s.settings?.notificationPrefs?.checkin !== false);
  const timeValue = useUserStore((s) => s.settings?.notificationPrefs?.checkinTime);
  const start = useMemo(() => checkinTimeOf(timeValue), [timeValue]);
  const [now, setNow] = useState(() => new Date());
  const active = focused && wanted;

  useEffect(() => {
    if (!active) return;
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
  }, [active, userId, load, start]);

  if (!userId || !wanted) return null;
  return checkinEntryCard({ now, rows: rows ?? [], dismissals, start });
}
