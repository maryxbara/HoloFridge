/**
 * Today with Holo (mockup 8): three small things a day, reset at local
 * midnight. Rule-based, no AI, no XP; each one is read from what the account
 * already records.
 *
 * - Look inside: the Inventory page was opened today (noted on the device).
 * - Rescue one item: a cooked, frozen or used Rescue outcome since midnight.
 *   With nothing ending within the Rescue mission's window it counts as done
 *   ("Nothing to rescue"), so a calm fridge can still reach three of three.
 * - Evening check-in: tonight has an answer. A dismissed entry is not one.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { daysLeft, rescueItems } from '@/rescue/mission';
import { dayKey, inCheckinWindow, type CheckinRow, type CheckinTime } from '@/checkin/checkin';

export const RITUAL_COUNT = 3;

export interface RitualsInput {
  items: readonly InventoryItem[];
  now: Date;
  /** The last day the Inventory page was opened; null before the first. */
  lookedDay: string | null;
  /** Rescue outcomes since local midnight; null while unknown. */
  rescuedToday: number | null;
  /** Recent check-ins; null while they have not loaded. */
  checkins: readonly CheckinRow[] | null;
  checkinStart: CheckinTime;
}

export interface Rituals {
  look: boolean;
  /** 'rescued' today, or 'nothing' ends within the window; null while one waits. */
  rescue: 'rescued' | 'nothing' | null;
  checkin: boolean;
  /** Tonight's check-in time ('HH:MM') while it has not come yet; null from then on. */
  checkinAt: string | null;
  done: number;
  /** The first own item ending today, for the three-of-three line. */
  endsToday: InventoryItem | null;
}

export interface RitualsStatus {
  key: string;
  params?: { count?: number; item?: string };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function rituals({ items, now, lookedDay, rescuedToday, checkins, checkinStart }: RitualsInput): Rituals {
  const today = dayKey(now);
  const soon = rescueItems(items, now);
  const look = lookedDay === today;
  const rescue = (rescuedToday ?? 0) > 0 ? 'rescued' : soon.length === 0 ? 'nothing' : null;
  const checkin = !!checkins?.some((r) => r.day === today);
  const checkinAt = checkin || inCheckinWindow(now, checkinStart) ? null : `${pad(checkinStart.hour)}:${pad(checkinStart.minute)}`;
  const done = Number(look) + Number(rescue !== null) + Number(checkin);
  const endsToday = soon.find((item) => daysLeft(item.expiration_date, now) === 0) ?? null;
  return { look, rescue, checkin, checkinAt, done, endsToday };
}

/** The card's one status line; `item` is the raw name, translated where it is shown. */
export function ritualsStatus(r: Rituals): RitualsStatus {
  if (r.done >= RITUAL_COUNT) return r.endsToday ? { key: 'home.rituals.status.all_watch', params: { item: r.endsToday.name } } : { key: 'home.rituals.status.all' };
  if (r.done === 2) return { key: 'home.rituals.status.almost' };
  if (r.done === 1) return { key: 'home.rituals.status.started', params: { count: 1 } };
  return { key: 'home.rituals.status.none' };
}
