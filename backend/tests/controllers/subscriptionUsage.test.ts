/**
 * GET /api/user/subscription — the usage numbers the app draws its limit bars from.
 *
 * `usage_counters` keeps one row per feature per period, so yesterday's row and
 * last month's row are still in the table. This endpoint used to sum every row
 * it found, which meant the reported usage only ever climbed: a user who had
 * spent 20 free chats a day for a week was shown 140/20 on a fresh morning and
 * told they were out, while the server-side gate — which reads a single row for
 * today — was happily letting them chat. The screen and the gate now resolve the
 * period the same way, through the entitlement matrix.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

jest.mock('../../src/services/appleAppStoreApi', () => ({
  getAppleTransaction: jest.fn(),
  isAppleAppStoreApiConfigured: jest.fn(() => false),
  decodeAppleTransactionJws: jest.fn(),
}));

jest.mock('../../src/services/googlePlayApi', () => ({
  getSubscriptionV2: jest.fn(),
  isGooglePlayApiConfigured: jest.fn(() => false),
  acknowledgeSubscription: jest.fn(),
}));

jest.mock('../../src/services/subscriptionAudit', () => ({
  recordSubscriptionEvent: jest.fn(),
}));

jest.mock('../../src/config/sentry', () => ({
  captureMessage: jest.fn(),
}));

import { userController } from '../../src/controllers/userController';
import { supabase } from '../../src/config/supabase';
import { usagePeriodStart, type PlanId } from '../../src/utils/userTier';

const mockFrom = supabase.from as jest.Mock;
const mockRpc = supabase.rpc as jest.Mock;

type CounterRow = {
  feature_key: string;
  count: number;
  /** The window this row counts in — part of the row's identity in the table. */
  period: 'daily' | 'monthly' | 'total';
  period_start: string;
};

const TODAY = usagePeriodStart('daily');
const THIS_MONTH = usagePeriodStart('monthly');
const FOREVER = usagePeriodStart('total');
const YESTERDAY = usagePeriodStart(
  'daily',
  new Date(Date.parse(`${TODAY}T00:00:00Z`) - 24 * 60 * 60 * 1000),
);
const LAST_MONTH = usagePeriodStart(
  'monthly',
  new Date(Date.parse(`${THIS_MONTH}T00:00:00Z`) - 24 * 60 * 60 * 1000),
);

/** user_settings on the given plan, plus whatever counter rows are in the table. */
function withPlanAndCounters(plan: PlanId, rows: CounterRow[]) {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'user_settings') {
      const builder: any = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.single = () =>
        Promise.resolve({
          data: { plan_id: plan, is_premium: false, premium_trial_actions_remaining: 0 },
          error: null,
        });
      return builder;
    }

    if (table === 'usage_counters') {
      const builder: any = {};
      builder.select = () => builder;
      builder.eq = () => Promise.resolve({ data: rows, error: null });
      return builder;
    }

    // subscriptions
    const builder: any = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.single = () => Promise.resolve({ data: null, error: { message: 'no row' } });
    return builder;
  });

  mockRpc.mockResolvedValue({ data: 0, error: null });
}

function makeRes() {
  const res: any = { statusCode: 200, payload: undefined };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload: unknown) => {
    res.payload = payload;
    return res;
  });
  return res;
}

async function getSubscription() {
  const res = makeRes();
  await userController.getSubscription({ user: { id: 'u1' } } as any, res);
  return res.payload?.data;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('reported usage counters', () => {
  it('reports only the current period for each feature', async () => {
    withPlanAndCounters('free', [
      { feature_key: 'recipes.open', count: 120, period: 'daily', period_start: YESTERDAY },
      { feature_key: 'recipes.open', count: 3, period: 'daily', period_start: TODAY },
    ]);

    const data = await getSubscription();

    expect(data.usageCounters['recipes.open']).toBe(3);
  });

  it('drops last month from a monthly counter', async () => {
    withPlanAndCounters('premium', [
      { feature_key: 'scan.photo', count: 80, period: 'monthly', period_start: LAST_MONTH },
      { feature_key: 'scan.photo', count: 7, period: 'monthly', period_start: THIS_MONTH },
    ]);

    const data = await getSubscription();

    expect(data.usageCounters['scan.photo']).toBe(7);
  });

  it('keeps a lifetime counter, which has no period to fall out of', async () => {
    withPlanAndCounters('free', [
      { feature_key: 'inventory.manual_add', count: 42, period: 'total', period_start: FOREVER },
    ]);

    const data = await getSubscription();

    expect(data.usageCounters['inventory.manual_add']).toBe(42);
  });

  it('reports the allowance window, not the burst guard beside it', async () => {
    // chat.premium_holo holds 150/day inside 1200/month. Both rows are live, and
    // the month is the allowance the plan sells, so that is the one to report —
    // adding them would count the same requests twice.
    withPlanAndCounters('premium', [
      { feature_key: 'chat.premium_holo', count: 900, period: 'monthly', period_start: THIS_MONTH },
      { feature_key: 'chat.premium_holo', count: 5, period: 'daily', period_start: TODAY },
    ]);

    const data = await getSubscription();

    // Unconditional, including on the 1st. The two windows share a period_start
    // that day, and matching the start alone used to report 905 once a month.
    expect(data.usageCounters['chat.premium_holo']).toBe(900);
  });

  it('reports nothing rather than stale numbers when every row has expired', async () => {
    withPlanAndCounters('free', [
      { feature_key: 'recipes.filters', count: 3, period: 'daily', period_start: YESTERDAY },
      { feature_key: 'recipes.open', count: 10, period: 'daily', period_start: YESTERDAY },
    ]);

    const data = await getSubscription();

    expect(data.usageCounters).toEqual({});
  });
});
