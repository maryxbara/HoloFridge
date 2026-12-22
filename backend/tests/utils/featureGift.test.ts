/**
 * The Day 21 gift in the server's own gates: userTier (canUseFeatureServer,
 * spendFeatureServer), the entitlement middleware and the premium chat
 * allowance. Without a gift every plan answers exactly as before; an active
 * gift opens that one feature with Premium's limits; an expired gift closes it
 * again; and an unreadable gift table counts as no gift.
 */

jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../src/utils/aiSpendLedger', () => ({
  readSpend: jest.fn(async () => ({ userMonthEur: 0, globalDayEur: 0, globalMonthEur: 0 })),
}));

type Row = Record<string, unknown> | null;
const db = {
  plan: 'free' as string,
  gift: null as Row,
  giftError: false,
  counts: new Map<string, number>(),
  giftReads: 0,
};

jest.mock('../../src/config/supabase', () => {
  const builder = (table: string) => {
    const filters: Record<string, unknown> = {};
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => {
        filters[k] = v;
        return b;
      },
      maybeSingle: async () => {
        if (table === 'academy_gifts') {
          db.giftReads++;
          return db.giftError ? { data: null, error: { code: '500' } } : { data: db.gift, error: null };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (table === 'user_settings') return { data: { plan_id: db.plan, is_premium: db.plan === 'premium' }, error: null };
        if (table === 'usage_counters') {
          const n = db.counts.get(`${filters.feature_key}:${filters.period}`);
          return n == null ? { data: null, error: { code: 'PGRST116' } } : { data: { count: n }, error: null };
        }
        return { data: null, error: null };
      },
    };
    return b;
  };
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: async (_name: string, args: { p_feature_key: string; p_period: string }) => {
        const key = `${args.p_feature_key}:${args.p_period}`;
        db.counts.set(key, (db.counts.get(key) ?? 0) + 1);
        return { data: db.counts.get(key), error: null };
      },
    },
  };
});

import { canUseFeatureServer, getOwnPlan, getUserPlan, resetUserPlanCache, spendFeatureServer } from '../../src/utils/userTier';
import { activeGiftFor, GIFT_COVERS, PREMIUM_WEEK, premiumWeekEndsAt, resetGiftCache } from '../../src/utils/featureGift';
import { spendPremiumChatMessage } from '../../src/utils/premiumChatAllowance';
import { requireAiCostCap, requireFeature, requirePremium } from '../../src/middlewares/entitlementMiddleware';
import { getAiUsageContext, runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import { ACADEMY_GIFT_FEATURES } from '../../src/academy/types';

const U = 'user-1';
/** The four single-feature gifts; 'premium.week' opens the whole plan and is tested on its own below. */
const SINGLE_GIFTS = [...ACADEMY_GIFT_FEATURES];
/** Barcode is on every plan since 14 Dec 2026, so only these three gifts open something locked. */
const LOCKED_GIFTS = SINGLE_GIFTS.filter((k) => k !== 'scan.barcode');
const NOW = Date.now();
const active = (feature: string) => ({ feature_key: feature, expires_at: new Date(NOW + 3 * 86_400_000).toISOString() });
const expired = (feature: string) => ({ feature_key: feature, expires_at: new Date(NOW - 60_000).toISOString() });

beforeEach(() => {
  db.plan = 'free';
  db.gift = null;
  db.giftError = false;
  db.counts.clear();
  db.giftReads = 0;
  resetUserPlanCache();
  resetGiftCache();
});

async function run<T>(fn: () => Promise<T>): Promise<{ value: T; planId?: string }> {
  return runWithAiUsageContext({ userId: U, origin: 'request' } as any, async () => {
    const value = await fn();
    return { value, planId: getAiUsageContext()?.planId };
  });
}

function middleware(mw: (req: any, res: any, next: () => void) => Promise<unknown>) {
  return run(async () => {
    const res: any = { statusCode: 200, body: undefined, once: jest.fn() };
    res.status = (c: number) => ((res.statusCode = c), res);
    res.json = (b: unknown) => ((res.body = b), res);
    let passed = false;
    await mw({ user: { id: U } }, res, () => {
      passed = true;
    });
    return { passed, status: res.statusCode, body: res.body };
  });
}

describe('gift coverage', () => {
  it('covers exactly the four single-feature gifts; the Premium week is the fifth gift', () => {
    expect(Object.keys(GIFT_COVERS).sort()).toEqual([...SINGLE_GIFTS].sort());
    expect(SINGLE_GIFTS).not.toContain(PREMIUM_WEEK);
  });

  it('is read once per minute, never for Premium, and an unreadable table is no gift', async () => {
    db.gift = active('scan.barcode');
    expect(await activeGiftFor(U, 'scan.barcode')).toBe('scan.barcode');
    expect(await activeGiftFor(U, 'scan.barcode')).toBe('scan.barcode');
    expect(db.giftReads).toBe(1);
    resetGiftCache();
    db.giftError = true;
    expect(await activeGiftFor(U, 'scan.barcode')).toBeNull();

    db.plan = 'premium';
    db.giftReads = 0;
    await canUseFeatureServer(U, 'scan.barcode');
    expect(db.giftReads).toBe(0);
  });
});

describe.each(['free', 'standard', 'premium'])('userTier without a gift (%s)', (plan) => {
  it('scan.barcode is open on every plan, gift or not (14 Dec 2026)', async () => {
    db.plan = plan;
    expect((await canUseFeatureServer(U, 'scan.barcode')).allowed).toBe(true);
  });

  it.each([...LOCKED_GIFTS])('%s answers from the plan alone', async (feature) => {
    db.plan = plan;
    const check = await canUseFeatureServer(U, feature);
    expect(check.allowed).toBe(plan === 'premium');
    expect(check.planId).toBe(plan);
    expect(check.gift).toBeUndefined();
  });
});

describe.each(['free', 'standard'])('userTier with a gift (%s)', (plan) => {
  it.each([...LOCKED_GIFTS])('an active %s gift opens only that feature, with Premium limits', async (feature) => {
    db.plan = plan;
    db.gift = active(feature);
    for (const other of LOCKED_GIFTS) {
      const check = await canUseFeatureServer(U, other);
      expect(check.allowed).toBe(other === feature);
      expect(check.planId).toBe(other === feature ? 'premium' : plan);
    }
    expect((await canUseFeatureServer(U, 'scan.photo')).allowed).toBe(false);
  });

  it.each([...LOCKED_GIFTS])('an expired %s gift closes it again', async (feature) => {
    db.plan = plan;
    db.gift = expired(feature);
    const check = await canUseFeatureServer(U, feature);
    expect(check).toMatchObject({ allowed: false, reason: 'plan_locked', planId: plan });
  });

  it('keeps the Premium daily cap inside the gift', async () => {
    db.plan = plan;
    db.gift = active('mealplan.personal_request');
    db.counts.set('mealplan.personal_request:daily', 1);
    db.counts.set('mealplan.personal_request:monthly', 1);
    expect(await canUseFeatureServer(U, 'mealplan.personal_request')).toMatchObject({ allowed: false, reason: 'limit_reached', limit: 1, period: 'daily', gift: true });
  });

  it('spendFeatureServer charges the gift against Premium caps and marks the request Premium', async () => {
    db.plan = plan;
    db.gift = active('mealplan.personal_request');
    const first = await run(() => spendFeatureServer(U, 'mealplan.personal_request'));
    expect(first.value).toMatchObject({ allowed: true, planId: 'premium' });
    expect(first.planId).toBe('premium');
    const second = await run(() => spendFeatureServer(U, 'mealplan.personal_request'));
    expect(second.value).toMatchObject({ allowed: false, reason: 'limit_reached', limit: 1, period: 'daily' });
  });

  it('spendFeatureServer leaves an ungifted request on its own plan', async () => {
    db.plan = plan;
    db.gift = active('scan.barcode');
    const res = await run(() => spendFeatureServer(U, 'mealplan.personal_request'));
    expect(res.value).toMatchObject({ allowed: false, reason: 'plan_locked' });
    expect(res.planId).toBeUndefined();
  });
});

describe('entitlement middleware', () => {
  it.each(['free', 'standard', 'premium'])('requireFeature without a gift behaves as before (%s)', async (plan) => {
    db.plan = plan;
    const r = await middleware(requireFeature('recipes.ai_generate_from_products', { incrementAfter: true, isAi: true }));
    expect(r.value.passed).toBe(plan === 'premium');
    if (plan !== 'premium') expect(r.value).toMatchObject({ status: 403, body: { error: 'feature_locked' } });
    expect(r.planId).toBeUndefined();
  });

  it('requireFeature lets an active gift through as Premium, for that feature only', async () => {
    db.gift = active('recipes.ai_generate_from_products');
    const gifted = await middleware(requireFeature('recipes.ai_generate_from_products', { incrementAfter: true, isAi: true }));
    expect(gifted.value.passed).toBe(true);
    expect(gifted.planId).toBe('premium');
    const other = await middleware(requireFeature('mealplan.personal_request', { incrementAfter: true }));
    expect(other.value).toMatchObject({ passed: false, status: 403 });
  });

  it('requireFeature refuses an expired gift', async () => {
    db.gift = expired('mealplan.personal_request');
    expect((await middleware(requireFeature('mealplan.personal_request', { incrementAfter: true }))).value).toMatchObject({ passed: false, status: 403 });
  });

  it.each(['free', 'standard', 'premium'])('requirePremium without a gift behaves as before (%s)', async (plan) => {
    db.plan = plan;
    const r = await middleware(requirePremium('mealplan.legacy'));
    expect(r.value.passed).toBe(plan === 'premium');
  });

  it('requirePremium opens the meal plan routes for the meal plan gift only, until it ends', async () => {
    db.gift = active('chat.premium_holo');
    expect((await middleware(requirePremium('mealplan.legacy'))).value.passed).toBe(false);
    resetGiftCache();
    db.gift = active('mealplan.personal_request');
    const open = await middleware(requirePremium('mealplan.legacy'));
    expect(open.value.passed).toBe(true);
    expect(open.planId).toBe('premium');
    resetGiftCache();
    db.gift = expired('mealplan.personal_request');
    expect((await middleware(requirePremium('mealplan.legacy'))).value.passed).toBe(false);
  });

  it('requireAiCostCap still passes Free, with or without a gift', async () => {
    expect((await middleware(requireAiCostCap('mealplan.legacy'))).value.passed).toBe(true);
    db.gift = active('mealplan.personal_request');
    expect((await middleware(requireAiCostCap('mealplan.legacy'))).value.passed).toBe(true);
  });
});

describe('premium chat allowance', () => {
  it.each(['free', 'standard'])('is not consulted for %s without a gift, as before', async (plan) => {
    db.plan = plan;
    expect(await spendPremiumChatMessage(U, plan as any)).toBeNull();
    expect(db.counts.size).toBe(0);
  });

  it('spends a gifted message against the Premium caps', async () => {
    db.gift = active('chat.premium_holo');
    expect(await spendPremiumChatMessage(U, 'premium')).toBeNull();
    expect(db.counts.get('chat.premium_holo:daily')).toBe(1);
    db.counts.set('chat.premium_holo:daily', 150);
    expect(await spendPremiumChatMessage(U, 'premium')).toMatchObject({ code: 'usage_limit_reached', limit: 150, period: 'daily' });
  });

  it('refuses a premium-path message once the chat gift has expired', async () => {
    db.gift = expired('chat.premium_holo');
    expect(await spendPremiumChatMessage(U, 'premium')).toMatchObject({ code: 'usage_limit_reached', feature: 'chat.premium_holo' });
  });
});


describe.each(['free', 'standard'])('the Premium week (%s)', (plan) => {
  it('puts the user on Premium while it is open; their own plan stays theirs', async () => {
    db.plan = plan;
    db.gift = active(PREMIUM_WEEK);
    expect(await getUserPlan(U)).toBe('premium');
    expect(await getOwnPlan(U)).toBe(plan);
    expect(await premiumWeekEndsAt(U)).toBe((db.gift as { expires_at: string }).expires_at);
    for (const feature of [...SINGLE_GIFTS, 'scan.photo']) {
      expect((await canUseFeatureServer(U, feature)).allowed).toBe(true);
      expect(await activeGiftFor(U, feature)).toBe(PREMIUM_WEEK);
    }
  });

  it('ends on time: an expired week is the user\'s own plan again', async () => {
    db.plan = plan;
    db.gift = expired(PREMIUM_WEEK);
    expect(await getUserPlan(U)).toBe(plan);
    expect(await premiumWeekEndsAt(U)).toBeNull();
    expect((await canUseFeatureServer(U, 'scan.photo')).allowed).toBe(false);
  });

  it('a single-feature gift is never a Premium week', async () => {
    db.plan = plan;
    db.gift = active('scan.barcode');
    expect(await getUserPlan(U)).toBe(plan);
    expect(await premiumWeekEndsAt(U)).toBeNull();
  });
});

describe('the Premium week for a Premium account', () => {
  it('reads no gift at all', async () => {
    db.plan = 'premium';
    db.gift = active(PREMIUM_WEEK);
    expect(await getUserPlan(U)).toBe('premium');
    expect(db.giftReads).toBe(0);
  });
});
