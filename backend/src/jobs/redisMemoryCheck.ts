/**
 * Redis memory check. holo-redis runs with `noeviction`, so a full instance
 * starts rejecting writes instead of dropping keys. Every 15 minutes one runner
 * reads INFO memory and sends a Sentry warning at 80% or more, early enough to
 * upgrade the plan in Render before writes fail.
 */

import * as Sentry from '@sentry/node';

import { acquireLock, getRedisClient, isRedisAvailable } from '../config/redis.js';
import { logger } from '../utils/logger.js';

export const INTERVAL_MS = 15 * 60 * 1000;
// Fire this far into each window so clock skew between instances cannot put
// them in different lock buckets.
const WINDOW_OFFSET_MS = 30_000;
const DEFAULT_MAXMEMORY_BYTES = 256 * 1024 * 1024;
const WARN_PCT = 80;

function readInfoField(info: string, field: string): number | null {
  const match = info.match(new RegExp(`^${field}:(\\d+)`, 'm'));
  return match ? Number(match[1]) : null;
}

export async function runRedisMemoryCheck(): Promise<void> {
  try {
    const bucket = Math.floor(Date.now() / INTERVAL_MS);
    if (!(await acquireLock(`lock:redis-mem:${bucket}`, 840))) return;

    const redis = getRedisClient();
    if (!redis || !isRedisAvailable()) return;

    const info: string = await redis.info('memory');
    const used = readInfoField(info, 'used_memory');
    if (used === null) {
      logger.error('Redis memory check: used_memory missing from INFO memory');
      return;
    }
    const max = readInfoField(info, 'maxmemory') || DEFAULT_MAXMEMORY_BYTES;

    const pct = Math.round((used / max) * 1000) / 10;
    if (pct >= WARN_PCT) {
      const usedMb = Math.round((used / 1024 / 1024) * 10) / 10;
      const limitMb = Math.round((max / 1024 / 1024) * 10) / 10;
      Sentry.captureMessage(
        `Redis memory ${pct}% (${usedMb} / ${limitMb} MB) — upgrade holo-redis in Render, keep noeviction`,
        { level: 'warning', fingerprint: ['redis-memory-80'] },
      );
      logger.warn({ pct, usedMb, limitMb }, 'Redis memory at or above 80%');
    }
  } catch (err) {
    logger.error({ err }, 'Redis memory check failed');
  }
}

/** Delay until the next quarter-hour (:00, :15, :30, :45) plus the offset. */
export function msUntilNextRun(now: number = Date.now()): number {
  const sinceWindowStart = now % INTERVAL_MS;
  return sinceWindowStart < WINDOW_OFFSET_MS
    ? WINDOW_OFFSET_MS - sinceWindowStart
    : INTERVAL_MS - sinceWindowStart + WINDOW_OFFSET_MS;
}

export function scheduleRedisMemoryCheck(): void {
  const tick = () => {
    void runRedisMemoryCheck();
    setTimeout(tick, msUntilNextRun());
  };
  setTimeout(tick, msUntilNextRun());
  logger.info({ intervalMinutes: INTERVAL_MS / 60_000, warnPct: WARN_PCT }, 'Redis memory check scheduled');
}
