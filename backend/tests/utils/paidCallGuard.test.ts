/**
 * The one gate in front of every paid external call.
 *
 * This is the module the whole cost-control exercise rests on, and it had no tests.
 * Everything it decides is a business rule with money on the other side of it, and
 * every one of them fails in the same direction when it breaks: quietly, and only
 * visibly on an invoice a month later.
 *
 * The ordered chain under test:
 *
 *   plan → rate limit → global limits → user emergency ceiling → user cap
 *
 * Order is asserted, not just outcomes. A cheap refusal that runs after an
 * expensive one still costs the expensive one.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/utils/aiSpendLedger', () => ({
  readSpend: jest.fn(),
  reserveSpend: jest.fn(),
}));

jest.mock('../../src/utils/paidAiRateLimiter', () => ({
  consumePaidAiRate: jest.fn(),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: jest.fn(),
}));

import {
  assertPaidCallAllowed,
  canMakePaidCall,
  isPaidCallBlocked,
  PaidCallBlockedError,
} from '../../src/utils/paidCallGuard';
import { readSpend, reserveSpend } from '../../src/utils/aiSpendLedger';
import { consumePaidAiRate } from '../../src/utils/paidAiRateLimiter';
import { getUserPlan } from '../../src/utils/userTier';
import { runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import {
  GLOBAL_AI_DAILY_LIMIT_EUR,
  GLOBAL_AI_MONTHLY_LIMIT_EUR,
  PREMIUM_AI_CAP_EUR,
  PREMIUM_AI_EMERGENCY_CEILING_EUR,
  PAID_CALL_LIMITS,
} from '../../src/config/costGuard';

const mockReadSpend = readSpend as jest.Mock;
const mockReserveSpend = reserveSpend as jest.Mock;
const RESERVATION = { userId: 'u1', periodMonth: '2026-10-01', amountEur: 0.004 };
const mockConsumeRate = consumePaidAiRate as jest.Mock;
const mockGetUserPlan = getUserPlan as jest.Mock;

/** Nothing spent, nothing near a limit. */
function spent(userMonthEur = 0, globalDayEur = 0, globalMonthEur = 0) {
  return { userMonthEur, globalDayEur, globalMonthEur };
}

/** A signed-in request, which is what almost every paid call arrives as. */
function asRequest<T>(userId: string | undefined, fn: () => Promise<T>): Promise<T> {
  return runWithAiUsageContext({ userId, featureKey: 'test.feature', origin: 'request' }, fn);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserPlan.mockResolvedValue('premium');
  mockConsumeRate.mockResolvedValue({ allowed: true });
  mockReadSpend.mockResolvedValue(spent());
  mockReserveSpend.mockResolvedValue({ allowed: true, userMonthEur: 0.004, reservation: RESERVATION });
});

/** The reason a call was refused, or null if it was allowed. */
async function reasonFor(): Promise<string | null> {
  try {
    await asRequest('u1', () => assertPaidCallAllowed({ model: 'gpt-4o-mini' }));
    return null;
  } catch (err) {
    if (err instanceof PaidCallBlockedError) return err.reason;
    throw err;
  }
}

describe('who may spend at all', () => {
  it('lets a Premium user with an untouched budget through', async () => {
    expect(await reasonFor()).toBeNull();
  });

  it.each(['free', 'standard'])('refuses %s, which must cost us nothing', async (plan) => {
    mockGetUserPlan.mockResolvedValue(plan);
    expect(await reasonFor()).toBe('plan_not_entitled');
  });

  it('marks a plan refusal as fixable by upgrading, and a spent budget as not', async () => {
    // The app shows a paywall for one and a "refreshes soon" message for the other.
    // Getting this backwards either hides an upsell or invents one.
    mockGetUserPlan.mockResolvedValue('free');
    const planRefusal = await catchBlock();

    mockGetUserPlan.mockResolvedValue('premium');
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR));
    const capRefusal = await catchBlock();

    expect(planRefusal.upgradeRequired).toBe(true);
    expect(capRefusal.upgradeRequired).toBeUndefined();
  });

  it('refuses a signed-out caller on a request path', async () => {
    // A guest reaching a model is the leak with no plan to check, no row to bill
    // and no cap that can ever be reached.
    await expect(
      runWithAiUsageContext({ featureKey: 'test.feature', origin: 'request' }, () =>
        assertPaidCallAllowed({ model: 'gpt-4o-mini' }),
      ),
    ).rejects.toMatchObject({ reason: 'no_attribution', httpStatus: 401 });
  });

  it('allows an unattributed call from our own script or job', async () => {
    // Recipe ingestion and the reliability checks are not customer traffic and
    // belong to no plan. They are ours, on our schedule.
    await expect(
      runWithAiUsageContext({ featureKey: 'ingestion', origin: 'job' }, () =>
        assertPaidCallAllowed({ model: 'gpt-4o-mini' }),
      ),
    ).resolves.toBeUndefined();
  });

  it('allows a call with no context at all, which is a CLI run', async () => {
    await expect(assertPaidCallAllowed({ model: 'gpt-4o-mini' })).resolves.toBeUndefined();
  });
});

describe('the ceilings', () => {
  it('refuses at the company daily limit, and calls it capacity rather than a user limit', async () => {
    mockReadSpend.mockResolvedValue(spent(0, GLOBAL_AI_DAILY_LIMIT_EUR));
    const refusal = await catchBlock();

    expect(refusal.reason).toBe('global_limit_reached');
    // 503, not 429: nothing about this caller is over anything.
    expect(refusal.httpStatus).toBe(503);
  });

  it('refuses at the company monthly limit', async () => {
    mockReadSpend.mockResolvedValue(spent(0, 0, GLOBAL_AI_MONTHLY_LIMIT_EUR));
    expect(await reasonFor()).toBe('global_limit_reached');
  });

  it('refuses at the user monthly cap', async () => {
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR));
    expect(await reasonFor()).toBe('user_cap_reached');
  });

  it('allows a fraction below the cap', async () => {
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR - 0.001));
    expect(await reasonFor()).toBeNull();
  });

  it('reports the emergency ceiling separately, because reaching it is a bug', async () => {
    // Past the cap AND past the breaker above it means the cap did not hold. That
    // wants a distinct reason so it can be alerted on rather than read as a normal
    // heavy month.
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_EMERGENCY_CEILING_EUR + 0.001));
    expect(await reasonFor()).toBe('user_emergency_ceiling');
  });

  it('keeps the emergency ceiling above the cap, or it could never be reached', () => {
    expect(PREMIUM_AI_EMERGENCY_CEILING_EUR).toBeGreaterThan(PREMIUM_AI_CAP_EUR);
  });
});

/**
 * The hard limit. The checks above read the month as it was a moment ago; the
 * reservation is the one decision made atomically in the database, so it is the
 * one that holds when calls race.
 */
describe('the reservation against the €2.00 limit', () => {
  it('reserves the call\'s worst case against the hard limit and hands the reservation back', async () => {
    const reservation = await asRequest('u1', () => assertPaidCallAllowed({ model: 'gpt-4o-mini', reserveEur: 0.004 }));

    expect(mockReserveSpend).toHaveBeenCalledWith('u1', 0.004, PREMIUM_AI_EMERGENCY_CEILING_EUR);
    expect(reservation).toEqual(RESERVATION);
  });

  it('keeps the hard limit at €2.00', () => {
    expect(PREMIUM_AI_EMERGENCY_CEILING_EUR).toBe(2.0);
  });

  it('refuses when the worst case would not fit under the limit, as a spent budget', async () => {
    mockReserveSpend.mockResolvedValue({ allowed: false, userMonthEur: 1.998 });
    const refusal = await catchBlock();

    expect(refusal.reason).toBe('user_cap_reached');
    expect(refusal.upgradeRequired).toBeUndefined();
  });

  it('refuses when the reservation cannot be written, rather than calling unreserved', async () => {
    mockReserveSpend.mockResolvedValue(null);
    expect(await reasonFor()).toBe('unverifiable');
  });

  it('reserves the default worst case for a caller that did not name one', async () => {
    await reasonFor();
    expect(mockReserveSpend).toHaveBeenCalledWith('u1', PAID_CALL_LIMITS.defaultReservationEur, PREMIUM_AI_EMERGENCY_CEILING_EUR);
  });

  it('reserves nothing for a call already refused by a cheaper check', async () => {
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR));
    await catchBlock();
    expect(mockReserveSpend).not.toHaveBeenCalled();
  });

  it('reserves nothing for our own scripts, which belong to no month', async () => {
    await runWithAiUsageContext({ featureKey: 'ingestion', origin: 'job' }, () =>
      assertPaidCallAllowed({ model: 'gpt-4o-mini', reserveEur: 0.01 }),
    );
    expect(mockReserveSpend).not.toHaveBeenCalled();
  });
});

describe('when something cannot be verified', () => {
  it('refuses when the ledger cannot be read, rather than treating it as zero', async () => {
    // An unreadable ledger is not an empty one. Reading it as zero turns a database
    // blip into unlimited spend, which is the exact failure the cap exists for.
    mockReadSpend.mockResolvedValue(null);
    expect(await reasonFor()).toBe('unverifiable');
  });

  it('refuses when the plan cannot be read, and does not call it a paywall', async () => {
    // `getUserPlan` answers 'free' on its own errors, which is right for a feature
    // gate and wrong here: it would show every paying user a paywall mid-outage.
    mockGetUserPlan.mockRejectedValue(new Error('connection reset'));
    const refusal = await catchBlock();

    expect(refusal.reason).toBe('unverifiable');
    expect(refusal.httpStatus).toBe(503);
    expect(refusal.upgradeRequired).toBeUndefined();
  });

  it('trusts a plan already resolved earlier in the request', async () => {
    await runWithAiUsageContext(
      { userId: 'u1', planId: 'premium', featureKey: 'test.feature', origin: 'request' },
      () => assertPaidCallAllowed({ model: 'gpt-4o-mini' }),
    );

    expect(mockGetUserPlan).not.toHaveBeenCalled();
  });
});

describe('the rate windows', () => {
  it('refuses a full window and passes the retry time on', async () => {
    mockConsumeRate.mockResolvedValue({ allowed: false, window: 'minute', retryAfterSeconds: 42 });
    const refusal = await catchBlock();

    expect(refusal.reason).toBe('rate_limited');
    expect(refusal.httpStatus).toBe(429);
    expect(refusal.retryAfterSeconds).toBe(42);
  });

  it('checks the rate before reading the ledger', async () => {
    // Both are refusals, so the outcome is the same either way. The order is not:
    // a client hammering us should be turned away by the cheap check, not after two
    // Postgres round trips per rejected call.
    mockConsumeRate.mockResolvedValue({ allowed: false, window: 'minute' });

    await catchBlock();

    expect(mockReadSpend).not.toHaveBeenCalled();
  });

  it('does not reach the rate windows for a plan that may not spend', async () => {
    // A Free user must not consume a Premium user's shared burst allowance, and
    // must not have a slot spent on a call that was never going to happen.
    mockGetUserPlan.mockResolvedValue('free');

    await catchBlock();

    expect(mockConsumeRate).not.toHaveBeenCalled();
  });

  it('spends exactly one slot per allowed call', async () => {
    await reasonFor();
    expect(mockConsumeRate).toHaveBeenCalledTimes(1);
  });
});

describe('canMakePaidCall', () => {
  it('answers yes without spending a rate slot, so the real call is charged once', async () => {
    const allowed = await asRequest('u1', () => canMakePaidCall('test.feature'));

    expect(allowed).toBe(true);
    expect(mockConsumeRate).not.toHaveBeenCalled();
    // Nor a reservation: the real call reserves its own.
    expect(mockReserveSpend).not.toHaveBeenCalled();
  });

  it('answers no instead of throwing, for a caller with a deterministic answer ready', async () => {
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR));
    await expect(asRequest('u1', () => canMakePaidCall('test.feature'))).resolves.toBe(false);
  });

  it('fails closed when the guard itself throws unexpectedly', async () => {
    // Anything that is not a verdict is a bug in the guard, and a bug in the guard
    // must not read as permission.
    mockReadSpend.mockRejectedValue(new Error('unexpected'));
    await expect(asRequest('u1', () => canMakePaidCall('test.feature'))).resolves.toBe(false);
  });
});

describe('isPaidCallBlocked', () => {
  it('recognises a refusal, so retries and fallback chains can stop', async () => {
    mockReadSpend.mockResolvedValue(spent(PREMIUM_AI_CAP_EUR));
    expect(isPaidCallBlocked(await catchBlock())).toBe(true);
  });

  it('does not mistake a provider failure for a refusal', () => {
    expect(isPaidCallBlocked(new Error('502 Bad Gateway'))).toBe(false);
    expect(isPaidCallBlocked(undefined)).toBe(false);
  });
});

/** Run the guard and return the refusal it threw, failing the test if it allowed. */
async function catchBlock(userId = 'u1'): Promise<PaidCallBlockedError> {
  try {
    await asRequest(userId, () => assertPaidCallAllowed({ model: 'gpt-4o-mini' }));
  } catch (err) {
    if (err instanceof PaidCallBlockedError) return err;
    throw err;
  }
  throw new Error('Expected the paid call to be refused, but it was allowed');
}
