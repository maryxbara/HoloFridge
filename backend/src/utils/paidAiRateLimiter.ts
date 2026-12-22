/**
 * How often one user may reach a paid provider, regardless of which feature asks.
 *
 * `PAID_AI_RATE_LIMITS` has existed in the cost config for a while with nothing
 * reading it, and `paidCallGuard` described a `paidAiRateLimit` middleware that was
 * never written. A declared limit nobody enforces is worse than no limit: it reads
 * like protection in review and does nothing in production.
 *
 * It is deliberately not route middleware. Per-feature quotas already sit on the
 * routes, and they cannot see each other — a user at 0 of 250 voice notes, 0 of 60
 * photo scans and 0 of 300 chat messages can legitimately fire all three in the
 * same second, thirty times a minute, and no per-feature counter notices. This is
 * the cross-feature ceiling, so it lives where every paid call already passes:
 * inside `assertPaidCallAllowed`, at the provider boundary.
 *
 * ── The two halves, and why they differ ──────────────────────────────────────
 *
 * The minute and hour windows are burst guards, held in Redis. Each Render region
 * has its own Redis — private networking on Render is region-scoped, and pointing
 * Oregon at Frankfurt's instance would put a transatlantic round trip in front of
 * every paid call, which is the opposite of why the US region exists. So a user who
 * alternates regions can get up to twice the burst allowance. That is acceptable
 * precisely because these windows do not guard money: they smooth traffic. The
 * money is guarded by the spend ledger, which is a single Postgres row per user and
 * therefore exactly global however many regions we run.
 *
 * The daily window is a real ceiling, so it is kept in Postgres alongside every
 * other quota, and is exact across regions.
 *
 * ── Failure behaviour ────────────────────────────────────────────────────────
 *
 * Redis unreachable: allow, and log. Failing closed here would mean a Redis blip
 * stops all paid AI for every Premium user, and it would buy nothing, because the
 * per-user cap, the emergency ceiling and the company-wide limits are all still
 * being read from Postgres on the same call. No spend goes unmetered.
 *
 * Postgres unreachable: the caller has already failed closed before reaching this
 * — `readSpend` returning null refuses the call outright — so the daily counter
 * never has to make that decision on its own.
 */

import { PAID_AI_RATE_LIMITS } from '../config/costGuard.js';
import { getRedisClient } from '../config/redis.js';
import { getUsageCount, incrementUsageServer } from './userTier.js';
import { logger } from './logger.js';

/**
 * The counter the daily ceiling is kept under.
 *
 * A feature key rather than a table of its own, so it shares the atomic
 * `increment_usage_counter` RPC and the existing daily reset. Namespaced apart from
 * the customer-facing keys in the entitlement matrix, which is why it has no row
 * there and is never quoted to a user as a plan limit — it is an abuse ceiling.
 */
const DAILY_COUNTER_KEY = 'paid_ai.calls_any_feature';

export interface PaidAiRateVerdict {
  allowed: boolean;
  /** Which window is full. Absent when allowed. */
  window?: 'minute' | 'hour' | 'day';
  /** Seconds until that window reopens, for a Retry-After. */
  retryAfterSeconds?: number;
}

const ALLOWED: PaidAiRateVerdict = { allowed: true };

/**
 * Count this paid call against the user's minute, hour and day windows.
 *
 * Counts as it checks, so it must be called only when a provider call is actually
 * about to be made. Returns the first full window rather than checking all three,
 * because the answer is the same and the shortest one reopens soonest.
 */
export async function consumePaidAiRate(userId: string): Promise<PaidAiRateVerdict> {
  const burst = await checkBurstWindows(userId);
  if (!burst.allowed) return burst;

  return checkDailyWindow(userId);
}

/**
 * Minute and hour, in Redis.
 *
 * `INCR` plus `EXPIRE` on first write: atomic per key, so concurrent calls in one
 * region cannot both read the same count. The expiry makes the window a fixed
 * bucket rather than a sliding one — a user can cross a bucket boundary and get two
 * allowances back to back. Fine for a burst guard, and the alternative (a sorted
 * set per user) costs more than the imprecision is worth.
 */
async function checkBurstWindows(userId: string): Promise<PaidAiRateVerdict> {
  const redis = getRedisClient();
  if (!redis) {
    logger.debug({ userId }, 'Paid-AI burst windows skipped (no Redis); spend caps still apply');
    return ALLOWED;
  }

  const windows: Array<{ window: 'minute' | 'hour'; limit: number; seconds: number }> = [
    { window: 'minute', limit: PAID_AI_RATE_LIMITS.perMinute, seconds: 60 },
    { window: 'hour', limit: PAID_AI_RATE_LIMITS.perHour, seconds: 3600 },
  ];

  for (const { window, limit, seconds } of windows) {
    try {
      // Bucket the key by window index so the counter resets with the clock and
      // needs no separate reset path.
      const bucket = Math.floor(Date.now() / (seconds * 1000));
      const key = `paidai:${window}:${bucket}:${userId}`;

      // One transaction, and EXPIRE unconditionally: setting it only when the
      // counter reads 1 leaves a key with no TTL if the process dies in between,
      // and under `noeviction` nothing ever reclaims that key. Refreshing the
      // expiry on later increments is harmless because the key name already
      // carries the bucket index, so a refreshed key is abandoned at the boundary.
      const replies = await redis.multi().incr(key).expire(key, seconds).exec();
      const count = Number(replies?.[0] ?? 0);

      if (count > limit) {
        logger.warn({ userId, window, count, limit }, 'Paid-AI burst limit reached');
        return {
          allowed: false,
          window,
          retryAfterSeconds: seconds - Math.floor((Date.now() % (seconds * 1000)) / 1000),
        };
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, userId, window }, 'Paid-AI burst window check failed; spend caps still apply');
      return ALLOWED;
    }
  }

  return ALLOWED;
}

/**
 * The day, in Postgres, so alternating regions cannot double it.
 *
 * Read then increment rather than increment-and-compare: `increment_usage_counter`
 * returns the new count, but a read first means a user already at the ceiling does
 * not keep inflating a number they are being refused on.
 */
async function checkDailyWindow(userId: string): Promise<PaidAiRateVerdict> {
  const limit = PAID_AI_RATE_LIMITS.perDay;

  try {
    const used = await getUsageCount(userId, DAILY_COUNTER_KEY, 'daily');
    if (used >= limit) {
      logger.warn({ userId, used, limit }, 'Paid-AI daily call ceiling reached');
      return { allowed: false, window: 'day', retryAfterSeconds: secondsUntilUtcMidnight() };
    }

    await incrementUsageServer(userId, DAILY_COUNTER_KEY, 'daily');
    return ALLOWED;
  } catch (err: any) {
    // Reached only if Postgres is failing, in which case the spend read on this
    // same call has already refused it. Allowing here keeps the reason accurate.
    logger.warn({ err: err?.message, userId }, 'Paid-AI daily ceiling check failed');
    return ALLOWED;
  }
}

function secondsUntilUtcMidnight(): number {
  const now = new Date();
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((midnight - now.getTime()) / 1000));
}

export const __testables = { DAILY_COUNTER_KEY };
