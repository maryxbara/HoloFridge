/**
 * GET /api/user/subscription — `hadSubscription`, which the paywall reads to
 * leave out the store's trial line. The store judges eligibility per store
 * account, so a plan granted here or bought on another account is invisible to
 * it; any `subscriptions` row, in any status, means the account held a plan.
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
});

describe('hadSubscription', () => {
  it('is false for an account with no subscription row', async () => {
    withRows([]);
    expect((await getSubscription()).hadSubscription).toBe(false);
  });

  it('is true for an account with a current subscription', async () => {
    withRows([{ id: 's1', status: 'active' }]);
    expect((await getSubscription()).hadSubscription).toBe(true);
  });

  it.each(['expired', 'cancelled', 'past_due', 'trialing'])(
    'is true when the only row is %s, though no current plan is reported',
    async (status) => {
      withRows([{ id: 's1', status }]);
      const data = await getSubscription();
      expect(data.hadSubscription).toBe(true);
      expect(data.subscriptionStatus).toBeNull();
    },
  );

  it('is false, not an error, when the history read fails', async () => {
    withRows('error');
    const data = await getSubscription();
    expect(data.hadSubscription).toBe(false);
    expect(data.planId).toBe('free');
  });
});
