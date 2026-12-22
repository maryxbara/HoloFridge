/**
 * The Sunday recap on Home (mockup `docs/mockups/holo-sunday-recap.png`):
 * from Sunday 10:00 to the end of Monday, the Monday-to-Sunday week just
 * lived. Home dinners come from the evening check-ins, rescued / thrown / kept
 * from the Rescue mission's own rows. Rules only, every plan, nothing
 * estimated: no check-ins hides the ring, no priced row hides "kept".
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { isSharedProductId } from '@/utils/productPermissions';
import { dayKey, parseDay, weekStart, type CheckinRow } from '@/checkin/checkin';
import { daysLeft } from '@/rescue/mission';
import type { OutcomeTally } from '@/rescue/outcomes';
import { tally } from '@/jar/jar';

export const RECAP_HOUR = 10;
export const WEEK_DAYS = 7;

export interface RecapWeek {
  /** Monday, YYYY-MM-DD. */
  start: string;
  /** Sunday, YYYY-MM-DD. */
  end: string;
}

/** The week the recap shows now: this week on Sunday from 10:00, last week all Monday; null otherwise. */
export function recapWeek(now: Date = new Date()): RecapWeek | null {
  const day = now.getDay();
  if (day === 0 && now.getHours() >= RECAP_HOUR) {
    const end = dayKey(now);
    return { start: weekStart(end), end };
  }
  if (day === 1) {
    const sunday = parseDay(dayKey(now));
    sunday.setDate(sunday.getDate() - 1);
    const end = dayKey(sunday);
    return { start: weekStart(end), end };
  }
  return null;
}

/** Until the recap can next appear or go: today's 10:00 if still ahead, else midnight. */
export function msUntilRecapChange(now: Date = new Date()): number {
  const ten = new Date(now);
  ten.setHours(RECAP_HOUR, 0, 0, 0);
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const next = ten.getTime() > now.getTime() ? ten : midnight;
  return Math.max(1000, next.getTime() - now.getTime());
}

/** Local Monday 00:00 up to the next Monday 00:00. */
export function weekBounds(week: RecapWeek): { from: Date; until: Date } {
  const from = parseDay(week.start);
  from.setHours(0, 0, 0, 0);
  const until = new Date(from);
  until.setDate(until.getDate() + WEEK_DAYS);
  return { from, until };
}

/** The own fridge item that ends soonest from today on; freezer and shared items left out, as in the Rescue mission. */
export function soonestEnding(items: readonly InventoryItem[], now: Date = new Date()): InventoryItem | null {
  let best: { item: InventoryItem; days: number } | null = null;
  for (const item of items) {
    if (!item.name?.trim() || item.location === 'freezer' || isSharedProductId(item.id) || !(Number(item.quantity) > 0)) continue;
    const days = daysLeft(item.expiration_date, now);
    if (days === null || days < 0) continue;
    if (!best || days < best.days || (days === best.days && item.name.localeCompare(best.item.name) < 0)) best = { item, days };
  }
  return best?.item ?? null;
}

export type RecapLineKey = 'home.recap.line.calm' | 'home.recap.line.more_kept' | 'home.recap.line.busy_item' | 'home.recap.line.busy' | 'home.recap.line.quiet';

export interface WeekRecap {
  week: RecapWeek;
  /** Home dinners from the week's check-ins; null with no check-in that week. */
  dinners: number | null;
  /** Null when the week has no Rescue mission tap. */
  stats: { rescued: number; thrown: number; kept: number | null } | null;
  line: { key: RecapLineKey; item?: string };
  /** No check-in and no tap: the card is one line. */
  quiet: boolean;
}

export interface RecapInput {
  week: RecapWeek;
  checkins: readonly CheckinRow[];
  outcomes: readonly OutcomeTally[];
  currency: string;
  /** Name of the soonest-ending item now, for the busy-week line. */
  soonest: string | null;
}

export function weekRecap({ week, checkins, outcomes, currency, soonest }: RecapInput): WeekRecap {
  const inWeek = checkins.filter((r) => r.day >= week.start && r.day <= week.end);
  const dinners = inWeek.length > 0 ? inWeek.filter((r) => r.outcome === 'cooked').length : null;
  const t = tally(outcomes, currency);
  const stats = t.rescued + t.thrown > 0 ? { rescued: t.rescued, thrown: t.thrown, kept: t.keptPriced > 0 ? t.kept : null } : null;

  let line: WeekRecap['line'];
  if (t.thrown === 0 && t.rescued >= 1) line = { key: 'home.recap.line.calm' };
  else if (t.rescued > t.thrown) line = { key: 'home.recap.line.more_kept' };
  else if (t.thrown >= 1) line = soonest ? { key: 'home.recap.line.busy_item', item: soonest } : { key: 'home.recap.line.busy' };
  else line = { key: 'home.recap.line.quiet' };

  return { week, dinners, stats, line, quiet: dinners === null && stats === null };
}
