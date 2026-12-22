/**
 * Redis Client Configuration
 * Shared Redis connection for rate limiting, caching, and distributed locks.
 * Falls back gracefully when REDIS_URL is not set.
 */

import { logger } from '../utils/logger.js';

let redisClient: any = null;
let redisReady = false;
let initPromise: Promise<void> | null = null;

/**
 * Whether this client has ever reached `ready`, which decides how hard it tries.
 *
 * The two failures wearing the same event are not the same problem. A socket
 * that never opened is usually a wrong URL or no Redis at all, and the useful
 * response is to stop, say so, run on the in-memory fallback and try again a
 * minute later with a fresh client. A socket that opened and later closed is a
 * restart, a failover or a plan change, and the useful response is to wait for
 * it to come back.
 */
let hasEverConnected = false;

/**
 * Next fresh attempt after a startup that never connected.
 *
 * A network blip during boot used to leave the instance on in-memory fallback
 * for the rest of its life while `/health` stayed green, so nothing replaced
 * it. With two instances that splits everything Redis keeps shared — a photo
 * preview analyzed on one instance and confirmed on the other is "expired".
 */
let startupRetryTimer: ReturnType<typeof setTimeout> | null = null;

/** Errors since the last `ready`, so an outage logs a count instead of a flood. */
let errorsSinceReady = 0;
let lastErrorLogAt = 0;

/**
 * Retries allowed before the first successful connection.
 *
 * Bounded on purpose: `connect()` settles only when this strategy returns an
 * Error, and startup awaits it. Retrying forever before the first success would
 * hang boot rather than fall back.
 */
const STARTUP_MAX_RETRIES = 10;

/** One a minute during a sustained outage is enough to see it and to see it end. */
const ERROR_LOG_INTERVAL_MS = 60_000;

/** Pause between fresh startup attempts while Redis has never been reached. */
export const STARTUP_RETRY_INTERVAL_MS = 60_000;

function scheduleStartupRetry(): void {
  if (startupRetryTimer) return;
  startupRetryTimer = setTimeout(() => {
    startupRetryTimer = null;
    initPromise = null;
    void initRedis();
  }, STARTUP_RETRY_INTERVAL_MS);
  startupRetryTimer.unref?.();
}

export async function initRedis(): Promise<void> {
  if (!process.env.REDIS_URL) {
    logger.info('REDIS_URL not set — using in-memory fallback for rate limiting and locks');
    return;
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const { createClient } = await import('redis');
      redisClient = createClient({
        url: process.env.REDIS_URL,
        socket: {
          /**
           * Returning an Error here means "do not reconnect, close the client" —
           * per @redis/client it is the same as returning false. The old strategy
           * returned one after ten tries, and since the delays were `retries*100`
           * capped at 3s, that was about 5.5 seconds of patience. Any maintenance
           * longer than that — a plan change, a failover, a persistence-mode
           * switch, all of which take a minute or two — permanently detached the
           * client. Nothing recovers it: cache and rate limiting silently run in
           * per-process memory until a human notices `/health` and restarts.
           *
           * So give up only on a connection that never worked, where stopping is
           * the honest answer (a fresh client tries again a minute later, see
           * `scheduleStartupRetry`), and keep trying on one that did.
           */
          reconnectStrategy: (retries: number) => {
            if (!hasEverConnected) {
              if (retries > STARTUP_MAX_RETRIES) {
                return new Error('Redis unreachable at startup');
              }
              return Math.min(retries * 100, 3000);
            }

            // Backs off to 10s so a long outage is cheap, with jitter because
            // every instance loses the socket in the same second and should not
            // come back in the same one.
            const backoff = Math.min(2 ** Math.min(retries, 7) * 100, 10_000);
            return backoff + Math.floor(Math.random() * 250);
          },
          connectTimeout: 5000,
        },
      });

      redisClient.on('error', (err: Error) => {
        redisReady = false;
        errorsSinceReady += 1;

        // Every reconnect attempt emits one of these, so an outage that now lasts
        // as long as it needs to would bury the log it is trying to explain.
        const now = Date.now();
        if (errorsSinceReady === 1 || now - lastErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
          lastErrorLogAt = now;
          logger.error(
            { err, errorsSinceReady, willRetry: hasEverConnected },
            'Redis client error — serving from in-memory fallback',
          );
        }
      });

      redisClient.on('ready', () => {
        redisReady = true;
        if (hasEverConnected && errorsSinceReady > 0) {
          logger.info({ errorsSinceReady }, 'Redis reconnected after an outage');
        } else {
          logger.info('Redis connected and ready');
        }
        hasEverConnected = true;
        errorsSinceReady = 0;
      });

      redisClient.on('end', () => {
        redisReady = false;
        logger.warn('Redis connection closed');
      });

      await redisClient.connect();
      redisReady = true;
    } catch (err) {
      logger.warn({ err, retryInMs: STARTUP_RETRY_INTERVAL_MS }, 'Redis not available — falling back to in-memory');
      redisClient = null;
      redisReady = false;
      scheduleStartupRetry();
    }
  })();

  return initPromise;
}

export function getRedisClient(): any | null {
  return redisReady ? redisClient : null;
}

export function isRedisAvailable(): boolean {
  return redisReady && redisClient !== null;
}

/**
 * Acquire a cluster-wide lock with Redis `SET NX EX`.
 *
 * Used only to elect one runner for a scheduled job, so it fails closed: with no
 * Redis there is no way to know whether someone else is already running, and the
 * honest answer to "am I the only one?" is then "I cannot tell", not "yes".
 *
 * It used to answer yes, via a `Map` in the process. That is not a distributed
 * lock — it is a lock per process, so every replica held its own and every replica
 * believed it had won. Harmless-looking while Frankfurt ran a single instance;
 * with `maxInstances: 10` and a second region in Oregon it means a Redis blip
 * during the 09:00 window posts the daily content up to twenty times.
 *
 * A skipped run is recoverable: daily posts reschedule tomorrow, the transcript
 * purge deletes by age and catches up whatever it missed. Duplicate rows in front
 * of users are not.
 */
export async function acquireLock(key: string, ttlSeconds: number): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) {
    logger.warn({ key }, 'Singleton lock unavailable (no Redis) — skipping run rather than risking a duplicate');
    return false;
  }

  try {
    const result = await redis.set(key, process.env.INSTANCE_ID || process.pid.toString(), {
      NX: true,
      EX: ttlSeconds,
    });
    return result === 'OK';
  } catch (err) {
    logger.warn({ err, key }, 'Singleton lock check failed — skipping run rather than risking a duplicate');
    return false;
  }
}

export async function releaseLock(key: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(key);
    } catch { /* ignore */ }
  }
}

export async function shutdownRedis(): Promise<void> {
  if (startupRetryTimer) {
    clearTimeout(startupRetryTimer);
    startupRetryTimer = null;
    initPromise = null;
  }
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch { /* ignore */ }
    redisClient = null;
    redisReady = false;
    // A deliberate quit is not an outage, and the next client starts over with no
    // history: it has to earn the right to retry forever the same way.
    hasEverConnected = false;
    errorsSinceReady = 0;
    initPromise = null;
  }
}
