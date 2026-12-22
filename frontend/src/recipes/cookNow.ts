/**
 * "What do I cook now?" (14 Dec 2026, Mariia): one dish, not a list. The
 * fridge pool the Recipes page already loads, ordered so the first answer is
 * the one worth cooking tonight: most products that end soon, then fewest to
 * buy, then quickest. Rules only, no AI, every plan.
 */

import type { ForYouItem } from './rotation';

/** "Quicker": at most this many minutes. */
export const QUICK_MINUTES = 20;
/** "Another one" this many times, and Holo offers to decide. */
export const DECIDE_AFTER = 3;

export interface CookNowFilters {
  quick: boolean;
  noOven: boolean;
}

const missingOf = (r: ForYouItem) => Math.max(0, (r.total ?? 0) - (r.matched ?? 0));
const minutesOf = (r: ForYouItem) => (r.minutes && r.minutes > 0 ? r.minutes : Number.POSITIVE_INFINITY);

export function cookNowOrder(items: readonly ForYouItem[]): ForYouItem[] {
  return [...items].sort(
    (a, b) =>
      (b.expiring_used ?? 0) - (a.expiring_used ?? 0) ||
      missingOf(a) - missingOf(b) ||
      minutesOf(a) - minutesOf(b) ||
      a.title.localeCompare(b.title),
  );
}

/** Uses the oven (or a tool only an oven does here). Unknown tools: not an oven. */
export function usesOven(r: Pick<ForYouItem, 'equipment'>): boolean {
  return (r.equipment ?? []).includes('oven');
}

/** The chips: "Quicker" keeps dishes with a known time up to QUICK_MINUTES, quickest first; "No oven" leaves oven dishes out. */
export function applyFilters(items: readonly ForYouItem[], f: CookNowFilters): ForYouItem[] {
  let out = items.filter((r) => (f.noOven ? !usesOven(r) : true));
  if (f.quick) out = out.filter((r) => minutesOf(r) <= QUICK_MINUTES).sort((a, b) => minutesOf(a) - minutesOf(b));
  return out;
}

/** "Let Holo decide": the quickest dish of the ones on offer, fewest to buy on a tie. */
export function quickestOf(items: readonly ForYouItem[]): ForYouItem | null {
  let best: ForYouItem | null = null;
  for (const r of items) if (!best || minutesOf(r) < minutesOf(best) || (minutesOf(r) === minutesOf(best) && missingOf(r) < missingOf(best))) best = r;
  return best;
}

/**
 * Nothing cookable (an almost empty fridge): the closest dishes in today's
 * pool, fewest to buy first, so the screen still offers one dish and what to get.
 */
export function closestOrder(pool: readonly ForYouItem[]): ForYouItem[] {
  return [...pool].filter((r) => (r.matched ?? 0) > 0).sort((a, b) => missingOf(a) - missingOf(b) || minutesOf(a) - minutesOf(b) || a.title.localeCompare(b.title));
}

/**
 * The dish the Tonight widget shows: Cook now's first answer for the fridge as
 * it is, from the day's pool already on the phone. Null without one.
 */
export function tonightPick(pool: readonly ForYouItem[], scored: (items: readonly ForYouItem[]) => ForYouItem[]): ForYouItem | null {
  return cookNowOrder(scored(pool))[0] ?? null;
}
