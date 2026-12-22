/**
 * The Home Fridge widget's "about to expire" message (Mariia, 8 Oct: not a
 * chip on the widget but Holo's bubble, opening the product itself). Built on
 * the device from the inventory the widget already reads: no server, no AI.
 * One product names its day and opens that product; several open the
 * Expiring Soon list.
 */

import type { Card } from './rules';

export interface ExpiringItem {
  id: string;
  name: string;
  expiration_date?: string | null;
}

/** Whole local days from today to the date; 0 = today. Date-only strings are local days. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const day = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
  day.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((day.getTime() - today.getTime()) / 86_400_000));
}

/** `expiring` sorted soonest first (`expiringWithin`); null when nothing is. */
export function expiringSoonCard(expiring: readonly ExpiringItem[], now: Date = new Date()): Card | null {
  if (!expiring.length) return null;
  const first = expiring[0];
  const params: Card['params'] =
    expiring.length === 1
      ? { variant: 'single', item: first.name, days: first.expiration_date ? daysUntil(first.expiration_date, now) : 0 }
      : { variant: 'many', item: first.name, count: expiring.length };
  return { type: 'expiring_soon', prio: 0, page: 'home', params, widget: 'fridge', destination: 'inventory', itemIds: expiring.map((i) => i.id) };
}

/**
 * The same bubble when something ends within two days (`rescueItems`, soonest
 * first): it says how many and opens the Rescue mission. Copy under `rescue.home`.
 */
export function rescueCard(rescue: readonly ExpiringItem[]): Card | null {
  if (!rescue.length) return null;
  const params: Card['params'] = { variant: 'rescue', copy: 'rescue.home', item: rescue[0].name, count: rescue.length };
  return { type: 'expiring_soon', prio: 0, page: 'home', params, widget: 'fridge', destination: 'inventory', itemIds: rescue.map((i) => i.id) };
}
