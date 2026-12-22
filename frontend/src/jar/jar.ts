/**
 * Holo's jar: what the Rescue mission kept this calendar month. Counts take
 * every tap; money takes only rows with the user's own price in the user's
 * currency, so an item without a price adds to the count and never to the
 * number. Nothing here estimates.
 */

import type { OutcomeTally } from '@/rescue/outcomes';

export interface MonthTally {
  /** Cooked, frozen or used through the mission. */
  rescued: number;
  thrown: number;
  kept: number;
  /** Rescued rows that carry a price in the currency. */
  keptPriced: number;
  lost: number;
  lostPriced: number;
}

export interface JarMonths {
  thisStart: Date;
  lastStart: Date;
  nextStart: Date;
}

/** Local month starts: last month, this month and the next one. */
export function jarMonths(now: Date = new Date()): JarMonths {
  return {
    lastStart: new Date(now.getFullYear(), now.getMonth() - 1, 1),
    thisStart: new Date(now.getFullYear(), now.getMonth(), 1),
    nextStart: new Date(now.getFullYear(), now.getMonth() + 1, 1),
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function tally(rows: readonly OutcomeTally[], currency: string): MonthTally {
  const out: MonthTally = { rescued: 0, thrown: 0, kept: 0, keptPriced: 0, lost: 0, lostPriced: 0 };
  for (const row of rows) {
    const value = Number(row.value);
    const priced = row.value != null && row.currency === currency && value > 0;
    if (row.outcome === 'wasted') {
      out.thrown += 1;
      if (priced) {
        out.lost += value;
        out.lostPriced += 1;
      }
    } else {
      out.rescued += 1;
      if (priced) {
        out.kept += value;
        out.keptPriced += 1;
      }
    }
  }
  out.kept = round2(out.kept);
  out.lost = round2(out.lost);
  return out;
}

/** This month's and last month's rows, split by the local month they were tapped in. */
export function splitMonths(rows: readonly OutcomeTally[], months: JarMonths, currency: string): { current: MonthTally; previous: MonthTally } {
  const current: OutcomeTally[] = [];
  const previous: OutcomeTally[] = [];
  for (const row of rows) {
    const at = new Date(row.created_at).getTime();
    if (at >= months.thisStart.getTime() && at < months.nextStart.getTime()) current.push(row);
    else if (at >= months.lastStart.getTime() && at < months.thisStart.getTime()) previous.push(row);
  }
  return { current: tally(current, currency), previous: tally(previous, currency) };
}

/** No tap at all this month: the jar waits for its first rescue. */
export function jarEmpty(current: MonthTally): boolean {
  return current.rescued + current.thrown === 0;
}

/**
 * 0–1 of the jar to fill. With a goal: kept ÷ goal. Without one the jar is
 * measured against the better of this month and last month; with no priced
 * last month, a priced rescue this month fills half.
 */
export function jarFill(current: MonthTally, previous: MonthTally, goal: number | null): number {
  if (jarEmpty(current)) return 0;
  if (goal !== null) return Math.min(1, current.kept / goal);
  if (previous.keptPriced > 0) return current.kept / Math.max(current.kept, previous.kept);
  return current.keptPriced > 0 ? 0.5 : 0;
}

/** The goal in the user's currency; a goal saved in another currency is not converted and counts as unset. */
export function activeGoal(goal: number | null | undefined, goalCurrency: string | null | undefined, currency: string): number | null {
  const n = Number(goal);
  return goal != null && goalCurrency === currency && n > 0 ? n : null;
}

export const GOAL_MAX = 99_999_999.99;

/** The typed goal, comma or point as the decimal mark; null unless it is a positive amount. */
export function parseGoal(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const n = round2(Number(cleaned));
  return n > 0 && n <= GOAL_MAX ? n : null;
}

export type GoalLine = { key: 'jar.goal_reached' | 'jar.to_goal'; amount: number } | null;

/** Holo's line under the jar; none without a goal or without a priced rescue. */
export function goalLine(current: MonthTally, goal: number | null): GoalLine {
  if (goal === null || current.keptPriced === 0) return null;
  if (current.kept >= goal) return { key: 'jar.goal_reached', amount: current.kept };
  return { key: 'jar.to_goal', amount: round2(goal - current.kept) };
}
