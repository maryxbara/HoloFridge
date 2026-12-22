/**
 * The cross-feature ceiling on how often one user reaches a paid provider.
 *
 * The reason it exists: per-feature quotas cannot see each other. A user at 0 of
 * 250 voice notes, 0 of 60 photo scans and 0 of 300 chat messages can fire all
 * three in the same second, thirty times a minute, and no per-feature counter
 * notices anything.
 *
 * The reason its two halves behave differently is documented in the module: the
 * minute and hour windows are burst guards in per-region Redis, and the day is a
 * real ceiling in Postgres so that alternating between Frankfurt and Oregon cannot
 * double it.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/redis', () => ({
  getRedisClient: jest.fn(),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUsageCount: jest.fn(),
  incrementUsageServer: jest.fn(),
}));

import { consumePaidAiRate, __testables } from '../../src/utils/paidAiRateLimiter';
import { getRedisClient } from '../../src/config/redis';
import { getUsageCount, incrementUsageServer } from '../../src/utils/userTier';
import { PAID_AI_RATE_LIMITS } from '../../src/config/costGuard';

const mockGetRedisClient = getRedisClient as jest.Mock;
const mockGetUsageCount = getUsageCount as jest.Mock;
const mockIncrementUsage = incrementUsageServer as jest.Mock;

/**
 * A Redis stand-in that actually counts, so the limits are exercised rather than
 * stubbed one answer at a time.
 */
function countingRedis() {
  const counts = new Map<string, number>();
  const expiries: string[] = [];
  const incr = jest.fn(async (key: string) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  });
  const expire = jest.fn(async (key: string, _seconds: number) => {
    expiries.push(key);
    return 1;
  });
  // The limiter sends INCR and EXPIRE as one transaction, so the stand-in has to
  // queue them and hand back replies in order the way exec() does.
  const multi = jest.fn(() => {
    const queued: Array<() => Promise<unknown>> = [];
    const chain = {
      incr: (key: string) => {
        queued.push(() => incr(key));
        return chain;
      },
      expire: (key: string, seconds: number) => {
        queued.push(() => expire(key, seconds));
        return chain;
      },
      exec: async () => {
        const replies: unknown[] = [];
        for (const run of queued) replies.push(await run());
        return replies;
      },
    };
    return chain;
  });
  return { counts, expiries, incr, expire, multi };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUsageCount.mockResolvedValue(0);
  mockIncrementUsage.mockResolvedValue(1);
});

describe('the burst windows', () => {
  it('allows calls up to the per-minute limit and refuses the one after', async () => {
    mockGetRedisClient.mockReturnValue(countingRedis());

    for (let i = 0; i < PAID_AI_RATE_LIMITS.perMinute; i++) {
      expect((await consumePaidAiRate('u1')).allowed).toBe(true);
    }

    const refused = await consumePaidAiRate('u1');
    expect(refused.allowed).toBe(false);
    expect(refused.window).toBe('minute');
    expect(refused.retryAfterSeconds).toBeGreaterThan(0);
    expect(refused.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('counts each user separately', async () => {
    mockGetRedisClient.mockReturnValue(countingRedis());

    for (let i = 0; i < PAID_AI_RATE_LIMITS.perMinute; i++) {
      await consumePaidAiRate('u1');
    }

    expect((await consumePaidAiRate('u2')).allowed).toBe(true);
  });

  it('pairs every counter write with an expiry, so a crash cannot strand a key', async () => {
    const redis = countingRedis();
    mockGetRedisClient.mockReturnValue(redis);

    await consumePaidAiRate('u1');
    await consumePaidAiRate('u1');

    // Two calls across two windows. The expiry rides with every INCR rather than
    // only the first: setting it conditionally leaves a key with no TTL if the
    // process dies in between, and `noeviction` never reclaims one.
    expect(redis.incr).toHaveBeenCalledTimes(4);
    expect(redis.expire).toHaveBeenCalledTimes(4);
    expect(redis.expiries).toEqual(redis.incr.mock.calls.map(([key]) => key));
  });

  it('allows the call when there is no Redis, because the spend caps still hold', async () => {
    // Failing closed here would stop all paid AI for every Premium user on a Redis
    // blip, and would buy nothing: the per-user cap, the emergency ceiling and the
    // company-wide limits are all read from Postgres on the same call.
    mockGetRedisClient.mockReturnValue(null);

    expect((await consumePaidAiRate('u1')).allowed).toBe(true);
  });

  it('allows the call when Redis errors', async () => {
    mockGetRedisClient.mockReturnValue({
      multi: () => {
        const chain = {
          incr: () => chain,
          expire: () => chain,
          exec: async () => {
            throw new Error('connection reset');
          },
        };
        return chain;
      },
    });

    expect((await consumePaidAiRate('u1')).allowed).toBe(true);
  });
});

describe('the daily ceiling', () => {
  beforeEach(() => {
    mockGetRedisClient.mockReturnValue(countingRedis());
  });

  it('is kept in Postgres, so two regions share one count', async () => {
    await consumePaidAiRate('u1');

    expect(mockGetUsageCount).toHaveBeenCalledWith('u1', __testables.DAILY_COUNTER_KEY, 'daily');
    expect(mockIncrementUsage).toHaveBeenCalledWith('u1', __testables.DAILY_COUNTER_KEY, 'daily');
  });

  it('refuses once the day is spent, and reopens at UTC midnight', async () => {
    mockGetUsageCount.mockResolvedValue(PAID_AI_RATE_LIMITS.perDay);

    const refused = await consumePaidAiRate('u1');

    expect(refused.allowed).toBe(false);
    expect(refused.window).toBe('day');
    expect(refused.retryAfterSeconds).toBeGreaterThan(0);
    expect(refused.retryAfterSeconds).toBeLessThanOrEqual(24 * 3600);
  });

  it('does not keep inflating a count it is already refusing on', async () => {
    mockGetUsageCount.mockResolvedValue(PAID_AI_RATE_LIMITS.perDay);

    await consumePaidAiRate('u1');

    expect(mockIncrementUsage).not.toHaveBeenCalled();
  });

  it('is not reached when a burst window already refused', async () => {
    // The burst check is the cheap one and runs first; there is no reason to spend a
    // Postgres round trip on a call that has already been turned away.
    const redis = countingRedis();
    mockGetRedisClient.mockReturnValue(redis);

    for (let i = 0; i <= PAID_AI_RATE_LIMITS.perMinute; i++) {
      await consumePaidAiRate('u1');
    }
    mockGetUsageCount.mockClear();

    await consumePaidAiRate('u1');
    expect(mockGetUsageCount).not.toHaveBeenCalled();
  });
});

describe('the configured limits', () => {
  it('gets wider as the window gets longer', () => {
    // A per-hour limit below the per-minute one, or a per-day below the per-hour,
    // would make the shorter window unreachable and the config a lie.
    expect(PAID_AI_RATE_LIMITS.perHour).toBeGreaterThan(PAID_AI_RATE_LIMITS.perMinute);
    expect(PAID_AI_RATE_LIMITS.perDay).toBeGreaterThan(PAID_AI_RATE_LIMITS.perHour);
  });
});
