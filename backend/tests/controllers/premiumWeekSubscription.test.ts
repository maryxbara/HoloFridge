/**
 * GET /api/user/subscription during the Day 21 Premium week: the app runs on
 * Premium (planId), the plan page reads what the user holds (ownPlanId), and
 * the week's end is sent so the app can say until when.
 */

const mockWeekEnds = jest.fn<Promise<string | null>, [string]>(async () => null);
jest.mock('../../src/utils/featureGift', () => ({
  ...jest.requireActual('../../src/utils/featureGift'),
  premiumWeekEndsAt: (userId: string) => mockWeekEnds(userId),
}));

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

const mockFrom = supabase.from as jest.Mock;
const mockRpc = supabase.rpc as jest.Mock;

type SubRow = { id: string; status: string };

/**
 * A free account whose `subscriptions` table holds `rows`. The current-plan
 * read filters on status 'active'; the history read takes any row.
 */
function withRows(rows: SubRow[] | 'error') {
  mockFrom.mockImplementation((table: string) => {
    if (table === 'user_settings') {
      const builder: any = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.single = () =>
        Promise.resolve({ data: { plan_id: 'free', is_premium: false, premium_trial_actions_remaining: 0 }, error: null });
      return builder;
    }

    if (table === 'usage_counters') {
      const builder: any = {};
      builder.select = () => builder;
      builder.eq = () => Promise.resolve({ data: [], error: null });
      return builder;
    }

    let filtered = rows === 'error' ? [] : rows;
    const builder: any = {};
    builder.select = () => builder;
    builder.eq = (column: string, value: string) => {
      if (column === 'status') filtered = filtered.filter((r) => r.status === value);
      return builder;
    };
    builder.order = () => builder;
    builder.limit = (n: number) => {
      builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        (rows === 'error'
          ? Promise.reject(new Error('read failed'))
          : Promise.resolve({ data: filtered.slice(0, n), error: null })
        ).then(resolve, reject);
      return builder;
    };
    builder.single = () =>
      Promise.resolve(filtered[0] ? { data: filtered[0], error: null } : { data: null, error: { message: 'no row' } });
    return builder;
  });

  mockRpc.mockResolvedValue({ data: 0, error: null });
}

async function getSubscription() {
  const res: any = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn((payload: any) => { res.payload = payload; return res; });
  await userController.getSubscription({ user: { id: 'u1' } } as any, res);
  return res.payload?.data;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockWeekEnds.mockResolvedValue(null);
});

describe('the Premium week', () => {
  it('reports Premium while the week is open, with the plan the user holds and the end', async () => {
    withRows([]);
    mockWeekEnds.mockResolvedValue('2026-11-23T12:00:00.000Z');
    const data = await getSubscription();
    expect(data).toMatchObject({ planId: 'premium', ownPlanId: 'free', premiumWeekEndsAt: '2026-11-23T12:00:00.000Z', hadSubscription: false });
  });

  it('without a week the plan is the user\'s own and nothing ends', async () => {
    withRows([]);
    const data = await getSubscription();
    expect(data).toMatchObject({ planId: 'free', ownPlanId: 'free', premiumWeekEndsAt: null });
  });
});
