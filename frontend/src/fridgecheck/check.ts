/**
 * Sunday fridge check (14 Dec 2026, Mariia): once a week Holo asks about the
 * products the app still lists, one card at a time — still have, used, gone —
 * so the fridge in the app is true again in about 30 seconds. Rules only, no
 * AI, every plan. The card appears on Sunday and stays through Monday until
 * the check is done or hidden for that week.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { isSharedProductId } from '@/utils/productPermissions';
import { daysLeft } from '@/rescue/mission';

/** About 30 seconds of swiping: two seconds a card. */
export const FRIDGE_CHECK_MAX = 15;
/** Fewer products than this and there is nothing worth a weekly check. */
export const FRIDGE_CHECK_MIN = 3;

export type FridgeCheckAnswer = 'keep' | 'used' | 'gone';

function dayKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/**
 * The week a check belongs to, named by its Sunday (YYYY-MM-DD). Sunday is
 * that day; Monday still belongs to the Sunday before. Any other day: null,
 * there is no check to offer.
 */
export function checkWeek(now: Date = new Date()): string | null {
  const weekday = now.getDay();
  if (weekday === 0) return dayKey(now);
  if (weekday === 1) {
    const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    return dayKey(sunday);
  }
  return null;
}

/**
 * What the check asks about: the user's own products outside the freezer
 * (frozen food keeps for months), with a name and a quantity. Past-date and
 * soonest-ending products first, since they are the likeliest to be gone,
 * then the ones the app has not heard about for longest. At most FRIDGE_CHECK_MAX.
 */
export function checkItems(items: readonly InventoryItem[], now: Date = new Date()): InventoryItem[] {
  const rows = items.filter(
    (item) => item.location !== 'freezer' && !isSharedProductId(item.id) && !!item.name?.trim() && Number(item.quantity) > 0,
  );
  const ends = (item: InventoryItem) => {
    const days = daysLeft(item.expiration_date, now);
    return days === null ? Number.POSITIVE_INFINITY : days;
  };
  const touched = (item: InventoryItem) => Date.parse(item.updated_at || item.created_at || '') || 0;
  return [...rows]
    .sort((a, b) => ends(a) - ends(b) || touched(a) - touched(b) || a.name.localeCompare(b.name))
    .slice(0, FRIDGE_CHECK_MAX);
}

/** A week without a check, and the card comes back on any day. */
export const FRIDGE_CHECK_EVERY_MS = 7 * 86_400_000;
/** A check this recent covers the coming Sunday too (done on Saturday: no card on Sunday). */
const RECENT_MS = 2 * 86_400_000;

export interface FridgeCheckMarks {
  doneWeek: string | null;
  hiddenWeek: string | null;
  /** When the last check was finished (ms), any day. */
  lastDoneAt?: number | null;
  /** The card's × hides it until this time (ms): the next local midnight. */
  hiddenUntil?: number | null;
}

/**
 * Whether a check is due (14 Dec 2026, Mariia): on Sunday and Monday until
 * that week's check is done or hidden, and on any day once a week has passed
 * since the last finished check, so a missed Sunday is not a lost week.
 */
export function checkDue(state: FridgeCheckMarks, now: Date = new Date()): boolean {
  const at = now.getTime();
  if (state.hiddenUntil && at < state.hiddenUntil) return false;
  const last = state.lastDoneAt ?? null;
  const week = checkWeek(now);
  if (week !== null && state.doneWeek !== week && state.hiddenWeek !== week && !(last !== null && at - last < RECENT_MS)) return true;
  return last !== null && at - last >= FRIDGE_CHECK_EVERY_MS;
}

/** Home shows the card when a check is due and there are enough products to check. */
export function cardVisible(state: FridgeCheckMarks, count: number, now: Date = new Date()): boolean {
  return count >= FRIDGE_CHECK_MIN && checkDue(state, now);
}

/** The next local midnight after `now`, in ms. */
export function nextMidnight(now: Date = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}
