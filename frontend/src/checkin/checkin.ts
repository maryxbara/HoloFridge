/**
 * Evening check-in (Phase 3): "How did tonight go?", answered once per local
 * day with cooked, ate out or skipped. Rules only: no server logic, no AI.
 * Every number in a reply is a count of the user's own rows; an item named in
 * a reply is a real fridge item with a real date. No data, no line.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { isSharedProductId } from '@/utils/productPermissions';
import { daysLeft } from '@/rescue/mission';

export type CheckinOutcome = 'cooked' | 'ate_out' | 'skipped';
export const CHECKIN_OUTCOMES: readonly CheckinOutcome[] = ['cooked', 'ate_out', 'skipped'];

/** The evening starts at 19:30 local unless the user picked another time; the in-app entry stays until midnight. */
export const CHECKIN_HOUR = 19;
export const CHECKIN_MINUTE = 30;

export interface CheckinTime {
  hour: number;
  minute: number;
}

/** The stored check-in time ('HH:MM'); anything unusable reads as 19:30. */
export function checkinTimeOf(value: string | null | undefined): CheckinTime {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
  const hour = match ? Number(match[1]) : NaN;
  const minute = match ? Number(match[2]) : NaN;
  if (!match || hour > 23 || minute > 59) return { hour: CHECKIN_HOUR, minute: CHECKIN_MINUTE };
  return { hour, minute };
}

export interface CheckinRow {
  day: string;
  outcome: CheckinOutcome;
}

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(date: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** A YYYY-MM-DD day as local noon, safe from DST edges. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/** True from the check-in time (19:30 by default) until midnight, local time. */
export function inCheckinWindow(now: Date = new Date(), start: CheckinTime = { hour: CHECKIN_HOUR, minute: CHECKIN_MINUTE }): boolean {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= start.hour * 60 + start.minute;
}

/** Monday of the day's week, YYYY-MM-DD. */
export function weekStart(day: string): string {
  const date = parseDay(day);
  const back = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - back);
  return dayKey(date);
}

/** Home dinners in the week of `day` (Monday to Sunday), that evening included. */
export function cookedThisWeek(rows: readonly CheckinRow[], day: string): number {
  const from = weekStart(day);
  return rows.filter((r) => r.outcome === 'cooked' && r.day >= from && r.day <= day).length;
}

/**
 * The own fridge item that ends soonest after the evening's day and still
 * inside its week (by Sunday). Freezer items and shared items are left out, as
 * in the Rescue mission. Null when nothing qualifies, including on a Sunday.
 */
export function itemThatCanWait(items: readonly InventoryItem[], day: string): { item: InventoryItem; date: Date } | null {
  const evening = parseDay(day);
  const toSunday = (7 - evening.getDay()) % 7;
  let best: { item: InventoryItem; days: number } | null = null;
  for (const item of items) {
    if (!item.name?.trim() || item.location === 'freezer' || isSharedProductId(item.id) || !(Number(item.quantity) > 0)) continue;
    const days = daysLeft(item.expiration_date, evening);
    if (days === null || days < 1 || days > toSunday) continue;
    if (!best || days < best.days) best = { item, days };
  }
  if (!best) return null;
  const date = new Date(evening);
  date.setDate(date.getDate() + best.days);
  return { item: best.item, date };
}

export interface CheckinReply {
  key: string;
  params?: Record<string, string | number>;
}

export interface ReplyInput {
  outcome: CheckinOutcome;
  day: string;
  rows: readonly CheckinRow[];
  items: readonly InventoryItem[];
  /** Turns a product name and a date into the user's language. */
  productName: (name: string) => string;
  weekday: (date: Date) => string;
}

/** Holo's one-sentence answer to a check-in. */
export function replyFor(input: ReplyInput): CheckinReply {
  switch (input.outcome) {
    case 'cooked':
      return { key: 'checkin.reply.cooked', params: { count: cookedThisWeek(input.rows, input.day) } };
    case 'ate_out': {
      const waiting = itemThatCanWait(input.items, input.day);
      if (!waiting) return { key: 'checkin.reply.ate_out_none' };
      return { key: 'checkin.reply.ate_out', params: { item: input.productName(waiting.item.name), day: input.weekday(waiting.date) } };
    }
    default:
      return { key: 'checkin.reply.skipped' };
  }
}
