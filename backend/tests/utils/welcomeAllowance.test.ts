/**
 * The welcome allowance: one AI fridge scan and one AI recipe per new Free or
 * Standard account, three Holo chat messages per new Free account, and the one
 * place the paid-call guard lets such a plan through.
 *
 * What has to hold: each kind is taken once and only once, a second attempt is
 * refused, an account created before WELCOME_ALLOWANCE_FROM (or with the date
 * unset) never qualifies, Premium never touches it, and anything unreadable
 * refuses.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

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
  getUsageCount: jest.fn(),
  incrementUsageServer: jest.fn(),
  usagePeriodStart: () => '2024-01-01',
}));

import {
  isWelcomeEligible,
  releaseWelcome,
  reserveWelcome,
  reserveWelcomeSlot,
  welcomeAvailability,
  welcomeStart,
  WELCOME_FEATURE_KEYS,
  WELCOME_LIMITS,
} from '../../src/utils/welcomeAllowance';
import { assertPaidCallAllowed, PaidCallBlockedError } from '../../src/utils/paidCallGuard';
import { readSpend, reserveSpend } from '../../src/utils/aiSpendLedger';
import { consumePaidAiRate } from '../../src/utils/paidAiRateLimiter';
import { getUserPlan } from '../../src/utils/userTier';
import { runWithAiUsageContext, setAiUsageWelcome, withAiUsageAttribution } from '../../src/utils/aiUsageContext';

const FROM = '2026-11-01T00:00:00Z';
const NEW_ACCOUNT = '2026-11-02T09:00:00Z';
const OLD_ACCOUNT = '2026-03-01T09:00:00Z';

/**
 * A usage_counters row and an auth user, enough for the reads and the
 * compare-and-set the module makes.
 */
function fakeDb(opts: { createdAt?: string; userError?: boolean; count?: number } = {}) {
  const row = { count: opts.count ?? 0 };
  const updates: Array<{ to: number; ifCount: number }> = [];
  const from = jest.fn(() => {
    let pending: number | null = null;
    let expected: number | null = null;
    const q: any = {
      select: () => q,
      update: (values: { count: number }) => {
        pending = values.count;
        return q;
      },
      eq: (column: string, value: unknown) => {
        if (column === 'count') expected = value as number;
        return q;
      },
      maybeSingle: async () => ({ data: { count: row.count } }),
      then: (resolve: (v: unknown) => void) => {
        if (pending !== null) {
          updates.push({ to: pending, ifCount: expected as number });
          if (expected === row.count) row.count = pending;
        }
        resolve({ error: null });
      },
    };
    return q;
  });
  const getUserById = jest.fn(async () =>
    opts.userError
      ? { data: { user: null }, error: { message: 'boom' } }
      : { data: { user: { created_at: opts.createdAt ?? NEW_ACCOUNT } }, error: null },
  );
  return { db: { from, auth: { admin: { getUserById } } }, row, updates, getUserById };
}

/** `increment_usage_counter` against the fake row. */
function incrementOn(row: { count: number }) {
  return jest.fn(async () => {
    row.count += 1;
    return row.count;
  });
}

describe('welcomeStart', () => {
  it('is null when WELCOME_ALLOWANCE_FROM is unset, blank or not a date', () => {
    expect(welcomeStart(undefined)).toBeNull();
    expect(welcomeStart('  ')).toBeNull();
    expect(welcomeStart('soon')).toBeNull();
    expect(welcomeStart(FROM)?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
  });
});

describe('who is eligible', () => {
  it('a Free or Standard account created on or after the date', async () => {
    const { db } = fakeDb();
    expect(await isWelcomeEligible('u1', 'free', { supabase: db, from: FROM })).toBe(true);
    expect(await isWelcomeEligible('u1', 'standard', { supabase: db, from: FROM })).toBe(true);
    const exactly = fakeDb({ createdAt: FROM });
    expect(await isWelcomeEligible('u1', 'free', { supabase: exactly.db, from: FROM })).toBe(true);
  });

  it('never an existing account, created before the date', async () => {
    const { db } = fakeDb({ createdAt: OLD_ACCOUNT });
    expect(await isWelcomeEligible('u1', 'free', { supabase: db, from: FROM })).toBe(false);
  });

  it('nobody while the date is unset, and the account is not even looked up', async () => {
    const { db, getUserById } = fakeDb();
    expect(await isWelcomeEligible('u1', 'free', { supabase: db, from: undefined })).toBe(false);
    expect(getUserById).not.toHaveBeenCalled();
  });

  it('never Premium, which does not need it', async () => {
    const { db, getUserById } = fakeDb();
    expect(await isWelcomeEligible('u1', 'premium', { supabase: db, from: FROM })).toBe(false);
    expect(getUserById).not.toHaveBeenCalled();
  });

  it('refuses when the account cannot be read', async () => {
    const { db } = fakeDb({ userError: true });
    expect(await isWelcomeEligible('u1', 'free', { supabase: db, from: FROM })).toBe(false);
  });
});

describe('reserve and release', () => {
  it('the first request takes it; the second is refused and gives back its own increment', async () => {
    const { db, row } = fakeDb();
    const increment = incrementOn(row);
    const deps = { supabase: db, from: FROM, increment };

    expect(await reserveWelcome('u1', 'free', 'scan', deps)).toBe(true);
    expect(increment).toHaveBeenCalledWith('u1', WELCOME_FEATURE_KEYS.scan, 'total');
    expect(row.count).toBe(1);

    expect(await reserveWelcome('u1', 'free', 'scan', deps)).toBe(false);
    expect(row.count).toBe(1);
  });

  it('counts each kind on its own: a spent scan leaves the recipe', async () => {
    const scanRow = { count: 1 };
    const recipeRow = { count: 0 };
    const increment = jest.fn(async (_u: string, key: string) => {
      const row = key === WELCOME_FEATURE_KEYS.scan ? scanRow : recipeRow;
      row.count += 1;
      return row.count;
    });
    const { db } = fakeDb();
    expect(await reserveWelcome('u1', 'free', 'recipe', { supabase: db, from: FROM, increment })).toBe(true);
    expect(increment).toHaveBeenCalledWith('u1', WELCOME_FEATURE_KEYS.recipe, 'total');
  });

  it('refuses when the counter cannot be written', async () => {
    const { db } = fakeDb();
    const increment = jest.fn(async () => 0);
    expect(await reserveWelcome('u1', 'free', 'scan', { supabase: db, from: FROM, increment })).toBe(false);
  });

  it('an existing account is refused without touching the counter', async () => {
    const { db } = fakeDb({ createdAt: OLD_ACCOUNT });
    const increment = jest.fn(async () => 1);
    expect(await reserveWelcome('u1', 'free', 'scan', { supabase: db, from: FROM, increment })).toBe(false);
    expect(increment).not.toHaveBeenCalled();
  });

  it('release is a compare-and-set decrement that never goes below zero', async () => {
    const held = fakeDb({ count: 1 });
    await releaseWelcome('u1', 'scan', { supabase: held.db });
    expect(held.updates).toEqual([{ to: 0, ifCount: 1 }]);
    expect(held.row.count).toBe(0);

    const empty = fakeDb({ count: 0 });
    await releaseWelcome('u1', 'scan', { supabase: empty.db });
    expect(empty.updates).toEqual([]);
  });

  it('a released reservation can be taken again', async () => {
    const { db, row } = fakeDb();
    const deps = { supabase: db, from: FROM, increment: incrementOn(row) };
    expect(await reserveWelcome('u1', 'free', 'recipe', deps)).toBe(true);
    await releaseWelcome('u1', 'recipe', deps);
    expect(await reserveWelcome('u1', 'free', 'recipe', deps)).toBe(true);
  });
});

describe('the welcome chat: three messages, Free only', () => {
  it('three requests each take one; the fourth is refused and gives back its own increment', async () => {
    const { db, row } = fakeDb();
    const increment = incrementOn(row);
    const deps = { supabase: db, from: FROM, increment };

    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBe(1);
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBe(2);
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBe(3);
    expect(increment).toHaveBeenCalledWith('u1', WELCOME_FEATURE_KEYS.chat, 'total');
    expect(row.count).toBe(WELCOME_LIMITS.chat);

    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBeNull();
    expect(await reserveWelcome('u1', 'free', 'chat', deps)).toBe(false);
    expect(row.count).toBe(3);
  });

  it('a message given back can be sent again', async () => {
    const { db, row } = fakeDb({ count: 2 });
    const deps = { supabase: db, from: FROM, increment: incrementOn(row) };
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBe(3);
    await releaseWelcome('u1', 'chat', deps);
    expect(row.count).toBe(2);
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', deps)).toBe(3);
  });

  it('Standard and Premium never take it, and the counter is not touched', async () => {
    const increment = jest.fn(async () => 1);
    for (const plan of ['standard', 'premium'] as const) {
      expect(await reserveWelcomeSlot('u1', plan, 'chat', { supabase: fakeDb().db, from: FROM, increment })).toBeNull();
    }
    expect(increment).not.toHaveBeenCalled();
    // Standard keeps its welcome scan and recipe.
    expect(await reserveWelcome('u1', 'standard', 'recipe', { supabase: fakeDb().db, from: FROM, increment })).toBe(true);
  });

  it('an existing account or an unset date never gets it', async () => {
    const increment = jest.fn(async () => 1);
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', { supabase: fakeDb({ createdAt: OLD_ACCOUNT }).db, from: FROM, increment })).toBeNull();
    expect(await reserveWelcomeSlot('u1', 'free', 'chat', { supabase: fakeDb().db, from: undefined, increment })).toBeNull();
    expect(increment).not.toHaveBeenCalled();
  });
});

describe('welcomeAvailability', () => {
  it('reports each kind still there for an eligible account, and the chat messages left', async () => {
    const { db } = fakeDb();
    const used: Record<string, number> = { [WELCOME_FEATURE_KEYS.scan]: 1, [WELCOME_FEATURE_KEYS.chat]: 1 };
    const count = jest.fn(async (_u: string, key: string) => used[key] ?? 0);
    expect(await welcomeAvailability('u1', 'free', { supabase: db, from: FROM, count })).toEqual({ scan: false, recipe: true, chat: 2 });
  });

  it('never reports fewer than zero chat messages', async () => {
    const count = jest.fn(async () => 5);
    expect((await welcomeAvailability('u1', 'free', { supabase: fakeDb().db, from: FROM, count })).chat).toBe(0);
  });

  it('Standard has the scan and recipe but no chat messages', async () => {
    const count = jest.fn(async () => 0);
    expect(await welcomeAvailability('u1', 'standard', { supabase: fakeDb().db, from: FROM, count })).toEqual({ scan: true, recipe: true, chat: 0 });
    expect(count).not.toHaveBeenCalledWith('u1', WELCOME_FEATURE_KEYS.chat, 'total');
  });

  it('reports nothing for Premium or an existing account', async () => {
    const count = jest.fn(async () => 0);
    expect(await welcomeAvailability('u1', 'premium', { supabase: fakeDb().db, from: FROM, count })).toEqual({ scan: false, recipe: false, chat: 0 });
    expect(
      await welcomeAvailability('u1', 'free', { supabase: fakeDb({ createdAt: OLD_ACCOUNT }).db, from: FROM, count }),
    ).toEqual({ scan: false, recipe: false, chat: 0 });
  });
});

describe('the paid-call guard and the welcome allowance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getUserPlan as jest.Mock).mockResolvedValue('free');
    (consumePaidAiRate as jest.Mock).mockResolvedValue({ allowed: true });
    (readSpend as jest.Mock).mockResolvedValue({ userMonthEur: 0, globalDayEur: 0, globalMonthEur: 0 });
    (reserveSpend as jest.Mock).mockResolvedValue({ allowed: true, reservation: { userId: 'u1' } });
  });

  async function reasonFor(welcome: boolean, nested = false): Promise<string | null> {
    try {
      await runWithAiUsageContext({ userId: 'u1', featureKey: 'scan.multi_scan', origin: 'request' }, async () => {
        if (welcome) setAiUsageWelcome();
        const call = () => assertPaidCallAllowed({ model: 'gpt-4o-mini' });
        return nested ? withAiUsageAttribution({ userId: 'u1', featureKey: 'vision' }, call) : call();
      });
      return null;
    } catch (err) {
      if (err instanceof PaidCallBlockedError) return err.reason;
      throw err;
    }
  }

  it('a Free plan is still refused without it', async () => {
    expect(await reasonFor(false)).toBe('plan_not_entitled');
  });

  it('a request holding it passes the plan check, including in a nested attribution block', async () => {
    expect(await reasonFor(true)).toBeNull();
    expect(await reasonFor(true, true)).toBeNull();
  });

  it('lifts nothing else: the rate window and the ledger still refuse', async () => {
    (consumePaidAiRate as jest.Mock).mockResolvedValue({ allowed: false, retryAfterSeconds: 5 });
    expect(await reasonFor(true)).toBe('rate_limited');
    (consumePaidAiRate as jest.Mock).mockResolvedValue({ allowed: true });
    (readSpend as jest.Mock).mockResolvedValue(null);
    expect(await reasonFor(true)).toBe('unverifiable');
  });

  it('does not carry to a nested block billed to somebody else', async () => {
    let reason: string | null = null;
    await runWithAiUsageContext({ userId: 'u1', featureKey: 'scan.multi_scan', origin: 'request' }, async () => {
      setAiUsageWelcome();
      try {
        await withAiUsageAttribution({ userId: 'u2', featureKey: 'vision' }, () => assertPaidCallAllowed({ model: 'gpt-4o-mini' }));
      } catch (err) {
        reason = (err as PaidCallBlockedError).reason;
      }
    });
    expect(reason).toBe('plan_not_entitled');
  });
});
