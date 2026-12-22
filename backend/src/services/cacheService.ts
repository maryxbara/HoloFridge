/**
 * Redis Response Cache Service
 * Provides a simple get/set cache with TTL for expensive read queries.
 * Falls back to a small LRU in-memory cache when Redis is unavailable.
 */

import { getRedisClient } from '../config/redis.js';
import { logger } from '../utils/logger.js';

const CACHE_PREFIX = 'cache:';

const memoryCache = new Map<string, { data: string; expiresAt: number }>();
const MAX_MEMORY_ENTRIES = 500;

/**
 * A refused cache write is worth one line a minute, not one per write.
 *
 * Under `noeviction` a full instance refuses every SETEX, and cache writes are
 * frequent enough that logging each one would bury the fact it is reporting.
 * Silence was the previous behaviour and it is why a degraded cache looked
 * exactly like a working one.
 */
const WRITE_FAILURE_LOG_INTERVAL_MS = 60_000;
let lastWriteFailureLogAt = 0;

function evictMemory(): void {
  if (memoryCache.size <= MAX_MEMORY_ENTRIES) return;
  const now = Date.now();
  for (const [k, v] of memoryCache) {
    if (v.expiresAt < now || memoryCache.size > MAX_MEMORY_ENTRIES) {
      memoryCache.delete(k);
    }
  }
}

/**
 * Get a cached value. Returns null on miss.
 */
export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  const fullKey = CACHE_PREFIX + key;

  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get(fullKey);
      if (raw) return JSON.parse(raw) as T;
      // A miss is not an answer, so this falls through to memory rather than
      // returning null. The two stores hold different things whenever a write
      // was refused: a Redis at maxmemory under `noeviction` answers SETEX with
      // OOM, `cacheSet` puts the value in memory instead, and Redis then
      // reports that key absent forever. Answering from Redis alone made the
      // fallback write-only — measured, not theorised: set-then-get round-trips
      // returned null on every attempt against a full instance.
    } catch {
      // fall through
    }
  }

  const entry = memoryCache.get(fullKey);
  if (entry && entry.expiresAt > Date.now()) {
    return JSON.parse(entry.data) as T;
  }
  memoryCache.delete(fullKey);
  return null;
}

/**
 * Set a cached value with TTL in seconds.
 */
export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const fullKey = CACHE_PREFIX + key;
  const serialized = JSON.stringify(value);

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.setEx(fullKey, ttlSeconds, serialized);
      return;
    } catch (err) {
      const now = Date.now();
      if (now - lastWriteFailureLogAt >= WRITE_FAILURE_LOG_INTERVAL_MS) {
        lastWriteFailureLogAt = now;
        logger.warn({ err }, 'Redis refused a cache write — caching in memory for this instance only');
      }
    }
  }

  evictMemory();
  memoryCache.set(fullKey, {
    data: serialized,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

/**
 * Delete a cached key (or pattern with wildcard).
 */
export async function cacheDelete(key: string): Promise<void> {
  const fullKey = CACHE_PREFIX + key;

  const redis = getRedisClient();
  if (redis) {
    try {
      if (key.includes('*')) {
        // Use SCAN instead of KEYS to avoid blocking Redis at scale
        let cursor = 0;
        do {
          const result = await redis.scan(cursor, { MATCH: fullKey, COUNT: 100 });
          cursor = result.cursor;
          if (result.keys.length > 0) await redis.del(result.keys);
        } while (cursor !== 0);
      } else {
        await redis.del(fullKey);
      }
    } catch { /* ignore */ }
  }

  if (key.includes('*')) {
    const prefix = fullKey.replace('*', '');
    for (const k of memoryCache.keys()) {
      if (k.startsWith(prefix)) memoryCache.delete(k);
    }
  } else {
    memoryCache.delete(fullKey);
  }
}

/**
 * Wrap a function call with caching. On cache hit, returns the cached value.
 * On miss, calls the function, caches the result, and returns it.
 */
export async function cached<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) {
    logger.debug({ key }, 'Cache hit');
    return hit;
  }

  const result = await fn();
  await cacheSet(key, result, ttlSeconds);
  return result;
}
