/**
 * The in-app way into the evening check-in: one quiet row in the header Holo's
 * sheet from the check-in time (19:30 by default) until midnight, while the
 * evening has no answer. It covers the evenings whose one notification went to
 * the expiry Brief. Built on the device; the server's guide never sees it.
 */

import { dismissedWithin, MAX_CARDS_PER_PAGE, type Card } from '@/guide/rules';
import { mergeCards } from '@/guide/activityRules';
import { CHECKIN_HOUR, CHECKIN_MINUTE, dayKey, inCheckinWindow, type CheckinRow, type CheckinTime } from './checkin';

const DEFAULT_START: CheckinTime = { hour: CHECKIN_HOUR, minute: CHECKIN_MINUTE };

export interface EntryInput {
  now: Date;
  rows: readonly CheckinRow[];
  dismissals: Record<string, string>;
  /** The user's check-in time. */
  start?: CheckinTime;
}

export function checkinEntryCard({ now, rows, dismissals, start = DEFAULT_START }: EntryInput): Card | null {
  if (!inCheckinWindow(now, start)) return null;
  const today = dayKey(now);
  if (rows.some((r) => r.day === today)) return null;
  if (dismissedWithin('evening_checkin', dismissals, now.toISOString())) return null;
  return { type: 'evening_checkin', prio: 1, page: 'home', params: { copy: 'checkin.entry', day: today }, widget: null, destination: 'none' };
}

/** The page's cards with the entry ranked in, keeping room for it inside the page's limit. */
export function withCheckinEntry(cards: readonly Card[], entry: Card | null, max: number = MAX_CARDS_PER_PAGE): Card[] {
  const rest = cards.filter((c) => c.type !== 'evening_checkin');
  if (!entry) return rest;
  return mergeCards(rest.slice(0, max - 1), [entry], max);
}

/** Ms until the entry next appears or goes (the check-in time or midnight). */
export function msUntilEntryChange(now: Date, start: CheckinTime = DEFAULT_START): number {
  const next = new Date(now);
  if (inCheckinWindow(now, start)) {
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
  } else {
    next.setHours(start.hour, start.minute, 0, 0);
  }
  return Math.max(1000, next.getTime() - now.getTime() + 1000);
}
