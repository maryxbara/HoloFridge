/**
 * The sign-in check that catches a lost webhook treats `past_due` the way the
 * webhooks do: access while the period runs, none once it has ended.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(async () => ({ data: 0, error: null })) },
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
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const USER_ID = 'user-1';

async function getSubscription(periodEnd: string) {
  const db = fakeSubscriptionDb({
    subscriptions: [{ id: 'sub-1', user_id: USER_ID, plan_id: 'premium', status: 'past_due', current_period_end: periodEnd, created_at: '2026-10-01T00:00:00Z' }],
    user_settings: [{ user_id: USER_ID, plan_id: 'premium', premium_trial_actions_remaining: 0 }],
  });
  mockFrom.mockImplementation(db.from);
  const res: any = { status: jest.fn(() => res), json: jest.fn() };
  await userController.getSubscription({ user: { id: USER_ID } } as any, res);
  return { db, body: res.json.mock.calls[0][0] };
}

it('downgrades a past_due subscription whose period has ended', async () => {
  const { db, body } = await getSubscription(new Date(Date.now() - 3600000).toISOString());

  expect(body.data.planId).toBe('free');
  expect(db.planOf(USER_ID)).toBe('free');
});

it('keeps a past_due subscription whose period is still running', async () => {
  const { db, body } = await getSubscription(new Date(Date.now() + 86400000).toISOString());

  expect(body.data.planId).toBe('premium');
  expect(db.planOf(USER_ID)).toBe('premium');
});
