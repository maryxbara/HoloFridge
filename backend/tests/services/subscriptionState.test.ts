/**
 * Every revoke path (EXPIRED / REFUND / REVOKE webhooks, a past_due period that
 * ran out, the reconcile job) ends in revokeEntitlement, so this is where the
 * comp allow-list is held: those accounts are never dropped to free.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../src/config/supabase';
import { enforcePastDueEntitlement, expireSubscription, revokeEntitlement } from '../../src/services/subscriptionState';
import { UNLIMITED_PLAN_USER_IDS } from '../../src/utils/userTier';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const COMP = UNLIMITED_PLAN_USER_IDS[0];
const ENDED = new Date(Date.now() - 86400000).toISOString();

let db: ReturnType<typeof fakeSubscriptionDb>;

beforeEach(() => {
  db = fakeSubscriptionDb({
    subscriptions: [
      { id: 'sub-comp', user_id: COMP, status: 'active', current_period_end: ENDED },
      { id: 'sub-1', user_id: 'user-1', status: 'active', current_period_end: ENDED },
    ],
    user_settings: [
      { user_id: COMP, plan_id: 'premium' },
      { user_id: 'user-1', plan_id: 'premium' },
    ],
  });
  mockFrom.mockImplementation(db.from);
});

it('revokeEntitlement never downgrades an allow-listed account', async () => {
  await revokeEntitlement(COMP, 'apple_asn2:REFUND');

  expect(db.planOf(COMP)).toBe('premium');
  expect(db.writes).toHaveLength(0);
});

it('expiring an allow-listed account\'s subscription records it but keeps the plan', async () => {
  await expireSubscription({ id: 'sub-comp', user_id: COMP, current_period_end: ENDED }, 'apple_asn2:EXPIRED');

  expect(db.subscription('sub-comp')!.status).toBe('expired');
  expect(db.planOf(COMP)).toBe('premium');
});

it('an ended past_due period keeps an allow-listed account on its plan', async () => {
  await enforcePastDueEntitlement(COMP, ENDED, 'google_rtdn:5');

  expect(db.planOf(COMP)).toBe('premium');
});

it('everyone else is dropped to free', async () => {
  await expireSubscription({ id: 'sub-1', user_id: 'user-1', current_period_end: ENDED }, 'apple_asn2:EXPIRED');

  expect(db.subscription('sub-1')!.status).toBe('expired');
  expect(db.planOf('user-1')).toBe('free');
});
