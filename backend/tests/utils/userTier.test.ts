/**
 * Tests for userTier — the server-side entitlement gate.
 *
 * This is revenue-critical: a bug here either gives premium features away for
 * free or wrongly blocks paying users. We mock Supabase so the plan, usage and
 * AI-cost lookups are deterministic and assert the access decision.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

import { supabase } from '../../src/config/supabase';
import {
  canUseFeatureServer,
  checkAiCostCap,
  getUserPlan,
  invalidateUserPlan,
  normalizePlanId,
  resetUserPlanCache,
  usagePeriodStart,
  featureUsagePeriodStart,
  spendFeatureServer,
  type PlanId,
} from '../../src/utils/userTier';
import { PREMIUM_AI_CAP_EUR } from '../../src/config/costGuard';

const mockFrom = supabase.from as jest.Mock;
const mockRpc = supabase.rpc as jest.Mock;

/** A chainable Supabase query stub that ignores .select/.eq and resolves .single(). */
function queryReturning(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.single = () => Promise.resolve(result);
  return builder;
}

/**
 * What `read_ai_spend` returns: one row of the three counters the caps are checked
 * against. A bare number here used to be enough, when the spend was a single
 * `sum()`; the ledger now reports the company-wide day and month alongside the
 * user's, and a mock that returns the old shape reads as €0 spent — which is a
 * green test for a cap that is not being applied.
 */
function spendRow(userMonthEur: number, globalDayEur = 0, globalMonthEur = 0) {
  return [
    {
      user_month_eur: userMonthEur,
      global_day_eur: globalDayEur,
      global_month_eur: globalMonthEur,
    },
  ];
}

/**
 * Configure the Supabase mock for a given plan, feature-usage count and
 * monthly AI spend.
 */
function setupUser(opts: { plan?: PlanId | 'family'; usage?: number; monthlyAiCostEur?: number }) {
  const plan = opts.plan ?? 'free';
  const usage = opts.usage ?? 0;
  const cost = opts.monthlyAiCostEur ?? 0;

  mockFrom.mockImplementation((table: string) => {
    if (table === 'user_settings') {
      return queryReturning({ data: { plan_id: plan, is_premium: false }, error: null });
    }
    if (table === 'usage_counters') {
      return queryReturning({ data: { count: usage }, error: null });
    }
    return queryReturning({ data: null, error: null });
  });

  mockRpc.mockImplementation((fn: string) => {
    if (fn === 'read_ai_spend') return Promise.resolve({ data: spendRow(cost), error: null });
    return Promise.resolve({ data: usage, error: null });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetUserPlanCache();
});

describe('normalizePlanId', () => {
  it('passes through the plans that are still offered', () => {
    expect(normalizePlanId('free')).toBe('free');
    expect(normalizePlanId('standard')).toBe('standard');
    expect(normalizePlanId('premium')).toBe('premium');
  });

  it('maps the retired family plan onto premium', () => {
    expect(normalizePlanId('family')).toBe('premium');
  });

  it('falls back to free for missing or unknown values so nothing is granted', () => {
    expect(normalizePlanId(null)).toBe('free');
    expect(normalizePlanId(undefined)).toBe('free');
    expect(normalizePlanId('')).toBe('free');
    expect(normalizePlanId('enterprise')).toBe('free');
  });
});

describe('getUserPlan', () => {
  it('returns premium for the unlimited override user id', async () => {
    const plan = await getUserPlan('361148e3-f5f2-47ed-8156-9ac149d1ac33');
    expect(plan).toBe('premium');
    // Override must short-circuit before touching the DB.
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('reads plan_id from user_settings', async () => {
    setupUser({ plan: 'premium' });
    expect(await getUserPlan('u1')).toBe('premium');
  });

  it('resolves a stored family plan_id to premium', async () => {
    setupUser({ plan: 'family' });
    expect(await getUserPlan('u1')).toBe('premium');
  });

  it('defaults to free when the row is missing', async () => {
    mockFrom.mockImplementation(() => queryReturning({ data: null, error: { message: 'no row' } }));
    expect(await getUserPlan('ghost')).toBe('free');
  });
});

describe('getUserPlan — cache', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the plan once within the fresh window', async () => {
    setupUser({ plan: 'premium' });
    expect(await getUserPlan('u1')).toBe('premium');
    expect(await getUserPlan('u1')).toBe('premium');
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('a plan write invalidates the cache, so a downgrade applies on the next request', async () => {
    setupUser({ plan: 'premium' });
    expect(await getUserPlan('u1')).toBe('premium');
    setupUser({ plan: 'free' });
    expect(await getUserPlan('u1')).toBe('premium'); // still cached
    invalidateUserPlan('u1');
    expect(await getUserPlan('u1')).toBe('free');
  });

  it('a read that was in flight when the plan changed cannot overwrite the new plan', async () => {
    let resolveRead!: (v: { data: unknown; error: unknown }) => void;
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.single = () => new Promise((resolve) => { resolveRead = resolve; });
    mockFrom.mockImplementation(() => builder);

    const pending = getUserPlan('u1');
    invalidateUserPlan('u1');
    resolveRead({ data: { plan_id: 'premium', is_premium: false }, error: null });
    expect(await pending).toBe('premium');

    setupUser({ plan: 'free' });
    expect(await getUserPlan('u1')).toBe('free');
  });

  it('a failed read is not cached', async () => {
    mockFrom.mockImplementation(() => queryReturning({ data: null, error: { message: 'network' } }));
    expect(await getUserPlan('u1')).toBe('free');
    setupUser({ plan: 'premium' });
    expect(await getUserPlan('u1')).toBe('premium');
  });

  it('after the fresh window a stalled refresh answers with the last known plan', async () => {
    jest.useFakeTimers();
    setupUser({ plan: 'premium' });
    expect(await getUserPlan('u1')).toBe('premium');

    jest.setSystemTime(Date.now() + 60_000);
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.single = () => new Promise(() => {}); // never answers
    mockFrom.mockImplementation(() => builder);

    const pending = getUserPlan('u1');
    await jest.advanceTimersByTimeAsync(2_000);
    expect(await pending).toBe('premium');
  });

  it('a user with no cached plan waits for the database rather than guessing free', async () => {
    jest.useFakeTimers();
    let resolveRead!: (v: { data: unknown; error: unknown }) => void;
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.single = () => new Promise((resolve) => { resolveRead = resolve; });
    mockFrom.mockImplementation(() => builder);

    let settled = false;
    const pending = getUserPlan('new-user').then((p) => { settled = true; return p; });
    await jest.advanceTimersByTimeAsync(5_000);
    expect(settled).toBe(false);
    resolveRead({ data: { plan_id: 'standard', is_premium: false }, error: null });
    expect(await pending).toBe('standard');
  });
});

describe('canUseFeatureServer — plan gating', () => {
  it('locks a premium-only feature for a free user', async () => {
    setupUser({ plan: 'free' });
    const result = await canUseFeatureServer('u1', 'chat.premium_holo');
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('plan_locked');
    expect(result.requiredPlan).toBe('premium');
  });

  it('locks a photo scan for a free user and reports the minimum plan', async () => {
    setupUser({ plan: 'free' });
    const result = await canUseFeatureServer('u1', 'scan.photo');
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('plan_locked');
    expect(result.requiredPlan).toBe('premium');
  });

  // Barcode is free on every plan (14 Dec 2026): digits, Open Food Facts, no model.
  it.each(['free', 'standard'] as const)('opens barcode scanning for a %s user', async (plan) => {
    setupUser({ plan });
    const result = await canUseFeatureServer('u1', 'scan.barcode');
    expect(result.allowed).toBe(true);
  });

  it('opens a week plan from the recipe base for a free user, once a day (23 Nov)', async () => {
    setupUser({ plan: 'free' });
    const result = await canUseFeatureServer('u1', 'mealplan.base_generate');
    expect(result.allowed).toBe(true);
  });

  it.each(['shopping.add_from_recipe', 'shopping.add_to_fridge', 'analytics.saved_money_kg'] as const)('opens %s for a free user (2 Nov)', async (key) => {
    setupUser({ plan: 'free' });
    const result = await canUseFeatureServer('u1', key);
    expect(result.allowed).toBe(true);
  });

  it.each(['standard', 'premium'] as const)('keeps add-to-fridge and saved money open for a %s user', async (plan) => {
    setupUser({ plan });
    expect((await canUseFeatureServer('u1', 'shopping.add_to_fridge')).allowed).toBe(true);
    expect((await canUseFeatureServer('u1', 'analytics.saved_money_kg')).allowed).toBe(true);
  });

  it('allows a free user to use a feature within their daily limit', async () => {
    setupUser({ plan: 'free', usage: 3 }); // free recipes.open limit = 5/day (films add more)
    const result = await canUseFeatureServer('u1', 'recipes.open');
    expect(result.allowed).toBe(true);
  });

  it('never refuses the deterministic free chat, which declares no cap', async () => {
    // No model call behind it, so nothing to meter — and a feature with no
    // declared window must read as open, not as a limit of zero.
    setupUser({ plan: 'free', usage: 10_000 });
    const result = await canUseFeatureServer('u1', 'chat.free_holo');
    expect(result.allowed).toBe(true);
  });
});

describe('canUseFeatureServer — usage limits', () => {
  it('blocks once the usage limit is reached', async () => {
    setupUser({ plan: 'free', usage: 5 }); // at the 5/day cap
    const result = await canUseFeatureServer('u1', 'recipes.open');
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('limit_reached');
    expect(result.limit).toBe(5);
    expect(result.used).toBe(5);
    expect(result.period).toBe('daily');
  });

  it('reports the longest spent window, so the copy promises the right reset', async () => {
    // Premium chat holds 150/day inside 1200/month. At 1200 both are spent, and
    // saying "resets tomorrow" would be a lie while the month is gone too.
    setupUser({ plan: 'premium', usage: 1200, monthlyAiCostEur: 0 });
    const result = await canUseFeatureServer('u1', 'chat.premium_holo');
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('limit_reached');
    expect(result.period).toBe('monthly');
    expect(result.limit).toBe(1200);
  });
});

describe('canUseFeatureServer — AI cost cap', () => {
  it('allows an AI feature when the monthly spend is under the cap', async () => {
    setupUser({ plan: 'premium', usage: 0, monthlyAiCostEur: 0.1 });
    const result = await canUseFeatureServer('u1', 'recipes.ai_generate_from_products');
    expect(result.allowed).toBe(true);
  });

  it('blocks an AI feature once the monthly spend exceeds the cap', async () => {
    // Well past PREMIUM_AI_CAP_EUR, whatever it currently is.
    setupUser({ plan: 'premium', usage: 0, monthlyAiCostEur: 2.0 });
    const result = await canUseFeatureServer('u1', 'recipes.ai_generate_from_products');
    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('ai_cost_cap');
  });
});

/**
 * A plan plus a live set of counters that the increment RPC actually moves, so
 * the increment-then-compare order is what is under test rather than a fixture.
 */
function setupSpendableUser(plan: PlanId, monthlyAiCostEur = 0) {
  const counts = new Map<string, number>();

  mockFrom.mockImplementation((table: string) => {
    if (table === 'user_settings') {
      return queryReturning({ data: { plan_id: plan, is_premium: false }, error: null });
    }
    return queryReturning({ data: null, error: null });
  });

  mockRpc.mockImplementation((fn: string, args: Record<string, unknown>) => {
    if (fn === 'increment_usage_counter') {
      const key = `${args.p_feature_key}:${args.p_period}`;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve({ data: next, error: null });
    }
    if (fn === 'read_ai_spend') {
      return Promise.resolve({ data: spendRow(monthlyAiCostEur), error: null });
    }
    return Promise.resolve({ data: 0, error: null });
  });

  return counts;
}

describe('spendFeatureServer', () => {
  it('charges every window the feature declares', async () => {
    const counts = setupSpendableUser('premium');

    const result = await spendFeatureServer('u1', 'mealplan.personal_request');

    expect(result.allowed).toBe(true);
    expect(counts.get('mealplan.personal_request:daily')).toBe(1);
    expect(counts.get('mealplan.personal_request:monthly')).toBe(1);
  });

  it('lets the first plan of the day through and refuses the second', async () => {
    setupSpendableUser('premium');

    const first = await spendFeatureServer('u1', 'mealplan.personal_request');
    const second = await spendFeatureServer('u1', 'mealplan.personal_request');

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe('limit_reached');
    expect(second.period).toBe('daily');
    expect(second.limit).toBe(1);
  });

  it('refuses both of two simultaneous attempts but one, which a check-then-increment would not', async () => {
    // The reason this function exists. Read-then-write lets two requests in the
    // same tick both see zero and both pass, which spends a 1/day cap twice.
    setupSpendableUser('premium');

    const results = await Promise.all([
      spendFeatureServer('u1', 'mealplan.personal_request'),
      spendFeatureServer('u1', 'mealplan.personal_request'),
    ]);

    expect(results.filter((result) => result.allowed)).toHaveLength(1);
  });

  it('never reports a count above the cap, however many attempts were refused', async () => {
    setupSpendableUser('premium');

    await spendFeatureServer('u1', 'mealplan.personal_request');
    await spendFeatureServer('u1', 'mealplan.personal_request');
    const third = await spendFeatureServer('u1', 'mealplan.personal_request');

    // The refused attempts still incremented — that is the cost of settling the
    // race in the database — but the user is never shown "3 of 1 used".
    expect(third.used).toBe(1);
    expect(third.limit).toBe(1);
  });

  it('refuses a locked feature without charging anything', async () => {
    const counts = setupSpendableUser('free');

    const result = await spendFeatureServer('u1', 'mealplan.personal_request');

    expect(result.allowed).toBe(false);
    expect(result.reason).toBe('plan_locked');
    expect(counts.size).toBe(0);
  });

  it('allows an uncapped feature without writing a counter', async () => {
    const counts = setupSpendableUser('free');

    const result = await spendFeatureServer('u1', 'chat.free_holo');

    expect(result.allowed).toBe(true);
    expect(counts.size).toBe(0);
  });
});

describe('usagePeriodStart', () => {
  /** 23:30 on the last day of January, Berlin time — already February in UTC. */
  const acrossTheBoundary = new Date('2026-01-31T23:30:00Z');

  it('files a daily counter under the UTC date', () => {
    expect(usagePeriodStart('daily', acrossTheBoundary)).toBe('2026-01-31');
  });

  it('files a monthly counter under the first of the UTC month', () => {
    expect(usagePeriodStart('monthly', acrossTheBoundary)).toBe('2026-01-01');
  });

  it('agrees with the daily key about which month it is', () => {
    // The bug this replaces: daily came from toISOString (UTC), monthly from
    // getMonth() (local). East of UTC late in the evening on the last day of a
    // month, the two named different months and the counters split in half.
    const justAfter = new Date('2026-02-01T00:30:00Z');
    for (const instant of [acrossTheBoundary, justAfter]) {
      const daily = usagePeriodStart('daily', instant);
      const monthly = usagePeriodStart('monthly', instant);
      expect(monthly).toBe(`${daily.slice(0, 7)}-01`);
    }
  });

  it('gives a lifetime counter one fixed key so it never resets', () => {
    expect(usagePeriodStart('total', acrossTheBoundary)).toBe('2024-01-01');
    expect(usagePeriodStart('total', new Date('2031-06-09T12:00:00Z'))).toBe('2024-01-01');
  });
});

describe('featureUsagePeriodStart', () => {
  it('reads the period out of the matrix for the plan asked about', () => {
    // Same key, different reset: free counts recipe opens per day, premium
    // reports chat against the month even though a daily guard sits inside it.
    expect(featureUsagePeriodStart('free', 'recipes.open')).toBe(usagePeriodStart('daily'));
    expect(featureUsagePeriodStart('premium', 'chat.premium_holo')).toBe(
      usagePeriodStart('monthly'),
    );
    expect(featureUsagePeriodStart('free', 'inventory.manual_add')).toBe(
      usagePeriodStart('total'),
    );
  });

  it('falls back to daily for a key the matrix does not mention', () => {
    expect(featureUsagePeriodStart('premium', 'nothing.here')).toBe(usagePeriodStart('daily'));
  });
});

describe('checkAiCostCap', () => {
  it('treats plans without a configured cap as unlimited', async () => {
    setupUser({ plan: 'free' });
    const result = await checkAiCostCap('u1', 'free');
    expect(result.allowed).toBe(true);
    expect(result.capEur).toBe(Infinity);
  });

  it('applies the premium cap and blocks once it is exceeded', async () => {
    // Read from the config rather than repeated here: the cap is a business number
    // that moves, and a test that hard-codes it fails on a deliberate change while
    // saying nothing about whether the cap is enforced — which is what is on trial.
    setupUser({ plan: 'premium', monthlyAiCostEur: PREMIUM_AI_CAP_EUR + 0.5 });
    const result = await checkAiCostCap('u1', 'premium');
    expect(result.capEur).toBeCloseTo(PREMIUM_AI_CAP_EUR, 2);
    expect(result.allowed).toBe(false);
  });

  it('reports the user cap, not the emergency ceiling, as the limit', async () => {
    // Just under the breaker but over the budget. The distinction matters to the
    // copy: a spent budget is a normal end to a heavy month, and the app says so.
    setupUser({ plan: 'premium', monthlyAiCostEur: PREMIUM_AI_CAP_EUR + 0.01 });
    const result = await checkAiCostCap('u1', 'premium');
    expect(result.allowed).toBe(false);
    expect(result.limit).toBe('user_cap');
  });

  it('refuses rather than assuming zero when the ledger cannot be read', async () => {
    setupUser({ plan: 'premium' });
    mockRpc.mockImplementation((fn: string) =>
      fn === 'read_ai_spend'
        ? Promise.resolve({ data: null, error: { message: 'connection reset' } })
        : Promise.resolve({ data: 0, error: null }),
    );

    const result = await checkAiCostCap('u1', 'premium');
    expect(result.allowed).toBe(false);
    expect(result.verified).toBe(false);
  });
});
