/**
 * Small key-value facade over the shared Redis client for the nutrition module:
 * token cache, refresh lock, transient food cache, OFF token buckets.
 *
 * Redis when it is connected; otherwise an in-process map so a single instance
 * keeps working and tests run without a server. The in-process fallback is per
 * process — with several instances and no Redis the OFF bucket is per instance,
 * which is the condition R-answers Q10 (REDIS_URL mandatory) closes later. Both
 * paths implement the same five operations so callers never branch on it.
 */

import { getRedisClient } from '../config/redis.js';

export interface KV {
  get(key: string): Promise<string | null>;
  /** SET with TTL; `nx` makes it a lock acquire (true when set). */
  set(key: string, value: string, opts: { ttlSec: number; nx?: boolean }): Promise<boolean>;
  del(key: string): Promise<void>;
  /** INCR and set the TTL on first increment; returns the new count. */
  incr(key: string, ttlSec: number): Promise<number>;
  /** Milliseconds left on a key, or -1 when it has no TTL / does not exist. */
  pttl(key: string): Promise<number>;
}

class MemoryKV implements KV {
  private readonly rows = new Map<string, { value: string; expiresAt: number }>();

  private live(key: string): { value: string; expiresAt: number } | undefined {
    const row = this.rows.get(key);
    if (!row) return undefined;
    if (row.expiresAt <= Date.now()) {
      this.rows.delete(key);
      return undefined;
    }
    return row;
  }

  async get(key: string): Promise<string | null> {
    return this.live(key)?.value ?? null;
  }

  async set(key: string, value: string, opts: { ttlSec: number; nx?: boolean }): Promise<boolean> {
    if (opts.nx && this.live(key)) return false;
    this.rows.set(key, { value, expiresAt: Date.now() + opts.ttlSec * 1000 });
    return true;
  }

  async del(key: string): Promise<void> {
    this.rows.delete(key);
  }

  async incr(key: string, ttlSec: number): Promise<number> {
    const row = this.live(key);
    if (!row) {
      this.rows.set(key, { value: '1', expiresAt: Date.now() + ttlSec * 1000 });
      return 1;
    }
    const next = Number(row.value) + 1;
    row.value = String(next);
    return next;
  }

  async pttl(key: string): Promise<number> {
    const row = this.live(key);
    return row ? Math.max(0, row.expiresAt - Date.now()) : -1;
  }

  /** Test helper. */
  clear(): void {
    this.rows.clear();
  }
}

class RedisKV implements KV {
  constructor(private readonly redis: any, private readonly fallback: KV) {}

  async get(key: string): Promise<string | null> {
    try {
      return (await this.redis.get(key)) ?? null;
    } catch {
      return this.fallback.get(key);
    }
  }

  async set(key: string, value: string, opts: { ttlSec: number; nx?: boolean }): Promise<boolean> {
    try {
      const result = await this.redis.set(key, value, opts.nx ? { NX: true, EX: opts.ttlSec } : { EX: opts.ttlSec });
      return result === 'OK';
    } catch {
      return this.fallback.set(key, value, opts);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch {
      await this.fallback.del(key);
    }
  }

  async incr(key: string, ttlSec: number): Promise<number> {
    try {
      const results = await this.redis.multi().incr(key).expire(key, ttlSec, 'NX').exec();
      const n = Array.isArray(results) ? Number(results[0]) : Number(results?.[0]?.[1] ?? results?.[0]);
      if (!Number.isFinite(n)) return this.fallback.incr(key, ttlSec);
      return n;
    } catch {
      return this.fallback.incr(key, ttlSec);
    }
  }

  async pttl(key: string): Promise<number> {
    try {
      const n = Number(await this.redis.pTTL(key));
      return Number.isFinite(n) ? n : -1;
    } catch {
      return this.fallback.pttl(key);
    }
  }
}

const memory = new MemoryKV();

/** Redis-backed when available, in-process otherwise. Resolved per call so a late Redis connect is picked up. */
export function kv(): KV {
  const redis = getRedisClient();
  return redis ? new RedisKV(redis, memory) : memory;
}

/** Creates an isolated in-memory store (tests, and the fallback above). */
export function memoryKV(): KV & { clear(): void } {
  return new MemoryKV();
}

/** Test helper: forget everything held in the shared in-process fallback. */
export function resetMemoryKV(): void {
  memory.clear();
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
