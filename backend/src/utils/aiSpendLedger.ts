/**
 * The spend counters the caps are enforced against.
 *
 * `ai_cost_tracking` is an append-only audit log: which feature, which model,
 * how many tokens. Summing it to decide whether a user may make another call is
 * a check-then-act, and with two Render regions it is two servers racing on the
 * same decision. So the numbers that gate a call live in rollup rows that one
 * database function increments and returns — see the migration
 * 20260822170000_atomic_ai_spend_ledger.sql for the reasoning in full.
 *
 * This module owns three things: reading those counters, adding to them, and
 * saying something in the log when a total crosses a threshold on the way up.
 */

import { supabase } from '../config/supabase.js';
import { logger } from './logger.js';
import {
  GLOBAL_AI_DAILY_LIMIT_EUR,
  GLOBAL_AI_MONTHLY_LIMIT_EUR,
  PREMIUM_AI_CAP_EUR,
  SPEND_ALERT_THRESHOLDS,
} from '../config/costGuard.js';

export interface SpendSnapshot {
  /** This user's spend so far this month, in EUR. 0 when there is no user. */
  userMonthEur: number;
  /** Every user's spend today, in EUR. */
  globalDayEur: number;
  /** Every user's spend this month, in EUR. */
  globalMonthEur: number;
}

/** UTC day key, matching the `daily` rows in ai_spend_global. */
function dayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** UTC month key, matching `period_month` everywhere else in the schema. */
function monthKey(now = new Date()): string {
  return `${now.toISOString().slice(0, 7)}-01`;
}

/**
 * Read the three counters without writing.
 *
 * Returns null when the counters could not be read at all. That is not zero —
 * a caller that treats an unreadable ledger as an empty one has turned a
 * database blip into unlimited spend, which is exactly the failure the cap
 * exists to prevent. Callers must fail closed on null.
 */
export async function readSpend(userId?: string): Promise<SpendSnapshot | null> {
  try {
    const { data, error } = await supabase.rpc('read_ai_spend', {
      p_user_id: userId ?? null,
      p_period_month: monthKey(),
      p_day: dayKey(),
    });

    if (error) {
      logger.error({ err: error, userId }, 'Could not read the AI spend ledger');
      return null;
    }

    return normaliseRpcRow(data);
  } catch (err: any) {
    logger.error({ err: err?.message, userId }, 'Could not read the AI spend ledger');
    return null;
  }
}

/**
 * Add one call's cost to the user's month and to the company day and month.
 *
 * Returns the totals the database produced, so a caller can tell whether this
 * call was the one that crossed a line. Returns null if the write failed, which
 * means the call happened and we do not know what we have spent — logged loudly,
 * because a metering gap is the one thing a spend cap cannot survive.
 */
export async function recordSpend(
  userId: string | undefined,
  amountEur: number,
): Promise<SpendSnapshot | null> {
  const amount = Number.isFinite(amountEur) && amountEur > 0 ? amountEur : 0;

  try {
    const { data, error } = await supabase.rpc('record_ai_spend_atomic', {
      p_user_id: userId ?? null,
      p_amount_eur: amount,
      p_period_month: monthKey(),
      p_day: dayKey(),
    });

    if (error) {
      logger.error({ err: error, userId, amount }, 'AI spend was not recorded — the ledger is now short');
      return null;
    }

    const after = normaliseRpcRow(data);
    if (after) reportThresholdCrossings(userId, amount, after);
    return after;
  } catch (err: any) {
    logger.error({ err: err?.message, userId, amount }, 'AI spend was not recorded — the ledger is now short');
    return null;
  }
}

/**
 * A paid call's worst-case cost, already counted against the user's month.
 * Settled to the real cost by `settleSpend` once the call returns.
 */
export interface SpendReservation {
  userId: string;
  /** The month row the amount sits in, so a call that runs past midnight on the 1st settles the right one. */
  periodMonth: string;
  amountEur: number;
}

/**
 * Reserve `amountEur` against the user's month, refusing if the total would pass
 * `limitEur`. Atomic in the database, so concurrent calls and regions cannot
 * reserve the same cents twice — see migration 20261014160000.
 *
 * Returns null when the ledger could not be written. Callers must fail closed.
 */
export async function reserveSpend(
  userId: string,
  amountEur: number,
  limitEur: number,
): Promise<{ allowed: boolean; userMonthEur: number; reservation?: SpendReservation } | null> {
  const amount = Number.isFinite(amountEur) && amountEur > 0 ? amountEur : 0;
  const periodMonth = monthKey();

  try {
    const { data, error } = await supabase.rpc('reserve_ai_spend', {
      p_user_id: userId,
      p_amount_eur: amount,
      p_limit_eur: limitEur,
      p_period_month: periodMonth,
    });

    if (error) {
      logger.error({ err: error, userId, amount }, 'Could not reserve AI spend');
      return null;
    }

    const row: any = Array.isArray(data) ? data[0] : data;
    if (!row) {
      logger.error({ userId, amount }, 'AI spend reservation returned no row');
      return null;
    }

    const allowed = row.allowed === true;
    return {
      allowed,
      userMonthEur: toNumber(row.user_month_eur),
      reservation: allowed ? { userId, periodMonth, amountEur: amount } : undefined,
    };
  } catch (err: any) {
    logger.error({ err: err?.message, userId, amount }, 'Could not reserve AI spend');
    return null;
  }
}

/**
 * Swap a reservation for the call's real cost, and add that cost to the company
 * day and month. A failed call settles at 0, which returns the whole reservation.
 *
 * Returns null if the write failed. The reservation then stays counted, which
 * over-states the user's spend rather than under-stating it.
 */
export async function settleSpend(
  reservation: SpendReservation,
  actualEur: number,
): Promise<SpendSnapshot | null> {
  const actual = Number.isFinite(actualEur) && actualEur > 0 ? actualEur : 0;

  try {
    const { data, error } = await supabase.rpc('settle_ai_spend', {
      p_user_id: reservation.userId,
      p_reserved_month: reservation.periodMonth,
      p_reserved_eur: reservation.amountEur,
      p_actual_eur: actual,
      p_period_month: monthKey(),
      p_day: dayKey(),
    });

    if (error) {
      logger.error({ err: error, userId: reservation.userId, actual }, 'AI spend was not settled — the reservation stays counted');
      return null;
    }

    const after = normaliseRpcRow(data);
    if (after) reportThresholdCrossings(reservation.userId, actual, after);
    return after;
  } catch (err: any) {
    logger.error({ err: err?.message, userId: reservation.userId, actual }, 'AI spend was not settled — the reservation stays counted');
    return null;
  }
}

/**
 * Say something the first time a total passes a threshold.
 *
 * Derived from the amount just added rather than remembered: `before` is
 * `after - amount`, so the crossing is reported by whichever call actually
 * caused it and by no other. No state, and correct across restarts and regions.
 */
function reportThresholdCrossings(
  userId: string | undefined,
  amount: number,
  after: SpendSnapshot,
): void {
  if (amount <= 0) return;

  if (userId) {
    crossed('user_month', userId, after.userMonthEur, amount, PREMIUM_AI_CAP_EUR);
  }
  crossed('company_day', null, after.globalDayEur, amount, GLOBAL_AI_DAILY_LIMIT_EUR);
  crossed('company_month', null, after.globalMonthEur, amount, GLOBAL_AI_MONTHLY_LIMIT_EUR);
}

function crossed(
  scope: 'user_month' | 'company_day' | 'company_month',
  userId: string | null,
  after: number,
  amount: number,
  limit: number,
): void {
  if (!(limit > 0)) return;
  const before = after - amount;

  for (const fraction of SPEND_ALERT_THRESHOLDS) {
    const mark = limit * fraction;
    if (before < mark && after >= mark) {
      const line = {
        scope,
        userId,
        thresholdPercent: Math.round(fraction * 100),
        spentEur: round(after),
        limitEur: limit,
      };
      // 100% of a company-wide limit is an outage in progress: from here every
      // paid call is refused for everyone. It gets an error line so it pages.
      if (fraction >= 1 && scope !== 'user_month') {
        logger.error(line, 'AI spend limit reached — paid calls are now refused company-wide');
      } else {
        logger.warn(line, 'AI spend threshold crossed');
      }
    }
  }
}

function normaliseRpcRow(data: unknown): SpendSnapshot | null {
  // The RPC returns TABLE(...), which supabase-js hands back as an array of one
  // row. Older PostgREST versions have returned the bare object; both are read.
  const row: any = Array.isArray(data) ? data[0] : data;
  if (!row) return { userMonthEur: 0, globalDayEur: 0, globalMonthEur: 0 };

  return {
    userMonthEur: toNumber(row.user_month_eur),
    globalDayEur: toNumber(row.global_day_eur),
    globalMonthEur: toNumber(row.global_month_eur),
  };
}

function toNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value ?? 0));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
