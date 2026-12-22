/**
 * Don't pay twice for the same request.
 *
 * `IDEMPOTENCY_TTL_SECONDS` has been sitting in the cost config unused. This is
 * what reads it.
 *
 * The case it exists for is mundane and common: a phone on a weak connection sends
 * a recording, the response is lost, the client retries. The provider charges for
 * both. So does a user double-tapping a scan button, and so does any retry logic we
 * or a client library add later. None of these are abuse, which is why a rate limit
 * is the wrong tool — the second attempt is a legitimate request for an answer we
 * have already bought.
 *
 * Keyed by a hash of the input rather than a client-supplied header, because a
 * header only helps for clients that send one, and the identity we care about is
 * "the same audio from the same user", which the bytes already tell us.
 *
 * Best-effort by design. No Redis, or a Redis that errors, means the work simply
 * runs — the correctness of the answer never depends on the cache, only the cost of
 * getting it a second time. That is the opposite of the spend caps, which fail
 * closed, and the difference is that a missed dedup costs one call while a missed
 * cap costs a month.
 */

import { createHash } from 'crypto';
import { IDEMPOTENCY_TTL_SECONDS } from '../config/costGuard.js';
import { getRedisClient } from '../config/redis.js';
import { logger } from './logger.js';

/**
 * Run `work` unless an identical call has already returned, in which case replay it.
 *
 * `parts` are hashed together to identify the call: include everything that changes
 * the answer (the payload, the language, the model) and nothing that does not (a
 * timestamp, a request id). Getting that wrong in the safe direction — too many
 * parts — costs a cache miss; the unsafe direction serves one user's answer for
 * another's question, which is why `userId` is always part of the key.
 */
export async function withIdempotency<T>(
  params: {
    /** Namespace, normally the feature key. */
    scope: string;
    /** Who asked. Never omitted, so one user's result cannot be served to another. */
    userId: string | undefined;
    /** Everything that determines the answer. Large values are fine; they are hashed. */
    parts: Array<string | number | undefined>;
  },
  work: () => Promise<T>,
): Promise<T> {
  const redis = getRedisClient();

  // A call we cannot attribute is a script or a signed-out path. Those have no
  // stable identity to dedupe against, so they always run.
  if (!redis || !params.userId) return work();

  const key = buildKey(params.scope, params.userId, params.parts);

  try {
    const cached = await redis.get(key);
    if (cached !== null && cached !== undefined) {
      logger.info({ scope: params.scope, userId: params.userId }, 'Replayed a paid result instead of paying again');
      return JSON.parse(cached) as T;
    }
  } catch (err: any) {
    logger.debug({ err: err?.message, scope: params.scope }, 'Idempotency read failed; doing the work');
    return work();
  }

  const result = await work();

  try {
    // `undefined` does not survive JSON, and a stored "undefined" would replay as a
    // cache hit that returns nothing. Such a result is simply not cached.
    if (result !== undefined) {
      await redis.setEx(key, IDEMPOTENCY_TTL_SECONDS, JSON.stringify(result));
    }
  } catch (err: any) {
    logger.debug({ err: err?.message, scope: params.scope }, 'Idempotency write failed; a retry will pay again');
  }

  return result;
}

function buildKey(scope: string, userId: string, parts: Array<string | number | undefined>): string {
  const hash = createHash('sha256');
  hash.update(userId);
  for (const part of parts) {
    // A separator, so ['ab', 'c'] and ['a', 'bc'] are different calls.
    hash.update('\u0000');
    hash.update(String(part ?? ''));
  }
  return `idem:${scope}:${hash.digest('hex').slice(0, 32)}`;
}
