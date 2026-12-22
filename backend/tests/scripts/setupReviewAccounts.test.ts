/**
 * The review-account check must flag every subscription row the sign-in
 * reconcile would downgrade the plan for, including a `past_due` row whose
 * period has ended — otherwise the script reports the Premium review account
 * ready and the reviewer signs in to Free.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), auth: { admin: { listUsers: jest.fn() } } },
}));

import { supabase } from '../../src/config/supabase';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const FREE_ID = 'review-free';
const PREMIUM_ID = 'review-premium';

/** Run the script once (report only) and resolve with the exit code it chose. */
function runScript(subscription: Record<string, unknown>): Promise<number | undefined> {
  const db = fakeSubscriptionDb({
    user_settings: [
      { user_id: FREE_ID, plan_id: 'free' },
      { user_id: PREMIUM_ID, plan_id: 'premium' },
    ],
    subscriptions: [{ id: 'sub-1', user_id: PREMIUM_ID, created_at: '2026-10-01T00:00:00Z', ...subscription }],
    inventory_items: [],
  });
  (supabase.from as jest.Mock).mockImplementation(db.from);
  (supabase.auth.admin.listUsers as jest.Mock).mockResolvedValue({
    data: {
      users: [
        { id: FREE_ID, email: 'review@holofridge.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
        { id: PREMIUM_ID, email: 'review-premium@holofridge.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
      ],
    },
    error: null,
  });

  return new Promise((resolve) => {
    jest.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      resolve(code);
      return undefined as never;
    }) as typeof process.exit);
    jest.isolateModules(() => {
      require('../../src/scripts/setupReviewAccounts');
    });
  });
}

let errors: jest.SpyInstance;

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  errors = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it('flags a past_due subscription whose period has ended', async () => {
  const code = await runScript({ status: 'past_due', current_period_end: new Date(Date.now() - 86400000).toISOString() });

  expect(code).toBe(1);
  expect(errors).toHaveBeenCalledWith(expect.stringContaining('subscriptions row is past_due'));
});

it('accepts a past_due subscription whose period is still running', async () => {
  const code = await runScript({ status: 'past_due', current_period_end: new Date(Date.now() + 86400000).toISOString() });

  expect(code).toBe(0);
  expect(errors).not.toHaveBeenCalled();
});
