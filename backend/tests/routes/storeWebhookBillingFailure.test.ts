/**
 * A renewal that is not paid does not keep Premium.
 *
 * Billing retry used to leave the row `active` and the plan untouched, so a
 * first charge that failed after a free trial kept Premium until a terminal
 * notification arrived — and when that notification was lost, for good. Now
 * the row goes `past_due`, which keeps access only while the period runs:
 * through Apple's or Google's grace period when there is one, not past the
 * unpaid renewal date when there is not.
 *
 * Every state here comes from the store's own API answer. The notification
 * only says "look again"; its renewal info is never trusted for a date.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/services/appleAppStoreApi', () => ({
  APPLE_SUBSCRIPTION_STATUS: { ACTIVE: 1, EXPIRED: 2, BILLING_RETRY: 3, BILLING_GRACE_PERIOD: 4, REVOKED: 5 },
  decodeAppleNotification: jest.fn(),
  getAppleTransaction: jest.fn(),
  getAppleSubscriptionStatus: jest.fn(),
}));

jest.mock('../../src/services/googlePlayApi', () => ({
  getSubscriptionV2: jest.fn(),
}));

jest.mock('../../src/services/subscriptionAudit', () => ({
  recordSubscriptionEvent: jest.fn(),
}));

import request from 'supertest';
import express, { Express } from 'express';
import webhookRoutes from '../../src/routes/webhookRoutes';
import { supabase } from '../../src/config/supabase';
import {
  decodeAppleNotification,
  getAppleSubscriptionStatus,
  getAppleTransaction,
} from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockDecodeNotification = decodeAppleNotification as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockGetAppleSubscriptionStatus = getAppleSubscriptionStatus as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;

const USER_ID = 'user-1';
const ORIGINAL_TX_ID = '2000000123456789';
const PURCHASE_TOKEN = 'purchase-token-1';
const PREMIUM_MONTHLY = 'com.holofridge.app.premium.monthly';
const DAY = 86400000;
/** The free trial ended an hour ago and its first charge failed. */
const TRIAL_ENDED = new Date(Date.now() - 3600000).toISOString();
const PERIOD_RUNNING = new Date(Date.now() + 10 * DAY).toISOString();
const GRACE_END_MS = Date.now() + 6 * DAY;

let app: Express;
let db: ReturnType<typeof fakeSubscriptionDb>;

function seed(periodEnd: string, storeTransactionId = ORIGINAL_TX_ID) {
  db = fakeSubscriptionDb({
    subscriptions: [
      {
        id: 'sub-1',
        user_id: USER_ID,
        plan_id: 'premium',
        billing_interval: 'monthly',
        status: 'active',
        store_product_id: PREMIUM_MONTHLY,
        store_transaction_id: storeTransactionId,
        current_period_end: periodEnd,
      },
    ],
    user_settings: [{ user_id: USER_ID, plan_id: 'premium' }],
  });
  mockFrom.mockImplementation(db.from);
}

async function postApple(notificationType: string, subtype?: string) {
  const transaction = {
    transactionId: 'tx-1',
    originalTransactionId: ORIGINAL_TX_ID,
    productId: PREMIUM_MONTHLY,
    expiresDate: Date.parse(TRIAL_ENDED),
  };
  mockDecodeNotification.mockReturnValue({ notification: { notificationType, subtype, data: {} }, transaction });
  mockGetAppleTransaction.mockResolvedValue({ ok: true, isActive: false, transaction });
  return request(app).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
}

async function postGoogle(notificationType: number, canonical: { state: string; expiryMs?: number }) {
  mockGetSubscriptionV2.mockResolvedValue({
    ok: true,
    isActive: canonical.state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
    productId: PREMIUM_MONTHLY,
    rawResponse: {},
    ...canonical,
  });
  const data = Buffer.from(
    JSON.stringify({ subscriptionNotification: { notificationType, purchaseToken: PURCHASE_TOKEN, subscriptionId: PREMIUM_MONTHLY } }),
  ).toString('base64');
  return request(app).post('/webhooks/google/rtdn').send({ message: { data } });
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.GOOGLE_RTDN_VERIFY_TOKEN;
  app = express();
  app.use(express.json());
  app.use('/webhooks', webhookRoutes);
  seed(TRIAL_ENDED);
});

describe('Apple DID_FAIL_TO_RENEW', () => {
  it('with a grace period: past_due until Apple\'s grace end, and access is kept', async () => {
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 4, gracePeriodExpiresMs: GRACE_END_MS });

    const res = await postApple('DID_FAIL_TO_RENEW', 'GRACE_PERIOD');

    expect(res.status).toBe(200);
    expect(mockGetAppleSubscriptionStatus).toHaveBeenCalledWith(ORIGINAL_TX_ID);
    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: new Date(GRACE_END_MS).toISOString() }),
    );
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('without a grace period: past_due, period unchanged, and a failed first charge loses Premium', async () => {
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 3 });

    await postApple('DID_FAIL_TO_RENEW');

    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: TRIAL_ENDED }),
    );
    expect(db.planOf(USER_ID)).toBe('free');
  });

  it('without a grace period but with paid time left, access runs to the end of that time', async () => {
    seed(PERIOD_RUNNING);
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 3 });

    await postApple('DID_FAIL_TO_RENEW');

    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: PERIOD_RUNNING }),
    );
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('a GRACE_PERIOD subtype Apple does not confirm extends nothing', async () => {
    // The notification claims a grace period; Apple's own answer says plain
    // billing retry, with no grace date. Apple wins.
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 3 });

    await postApple('DID_FAIL_TO_RENEW', 'GRACE_PERIOD');

    expect(db.subscription('sub-1')!.current_period_end).toBe(TRIAL_ENDED);
    expect(db.planOf(USER_ID)).toBe('free');
  });

  it('changes nothing when Apple\'s status answer is unavailable', async () => {
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: false, error: 'Apple API 503' });

    await postApple('DID_FAIL_TO_RENEW');

    expect(db.subscription('sub-1')!.status).toBe('active');
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('changes nothing when Apple says the subscription has already recovered', async () => {
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 1 });

    await postApple('DID_FAIL_TO_RENEW');

    expect(db.subscription('sub-1')!.status).toBe('active');
    expect(db.planOf(USER_ID)).toBe('premium');
  });
});

describe('Apple EXPIRED.BILLING_RETRY', () => {
  it('ends the subscription exactly like EXPIRED.VOLUNTARY', async () => {
    mockGetAppleSubscriptionStatus.mockResolvedValue({ ok: true, status: 2 });
    seed(PERIOD_RUNNING);
    await postApple('EXPIRED', 'VOLUNTARY');
    const voluntary = { status: db.subscription('sub-1')!.status, plan: db.planOf(USER_ID) };

    seed(PERIOD_RUNNING);
    await postApple('EXPIRED', 'BILLING_RETRY');
    const billingRetry = { status: db.subscription('sub-1')!.status, plan: db.planOf(USER_ID) };

    expect(billingRetry).toEqual({ status: 'expired', plan: 'free' });
    expect(billingRetry).toEqual(voluntary);
  });
});

describe('Google', () => {
  it('SUBSCRIPTION_ON_HOLD with the period ended: past_due, period unchanged, access revoked', async () => {
    seed(TRIAL_ENDED, PURCHASE_TOKEN);

    // Google's expiry for an on-hold subscription is the unpaid date itself;
    // a later value must not be taken as paid time.
    const res = await postGoogle(5, { state: 'SUBSCRIPTION_STATE_ON_HOLD', expiryMs: Date.now() + DAY });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: TRIAL_ENDED }),
    );
    expect(db.planOf(USER_ID)).toBe('free');
  });

  it('SUBSCRIPTION_IN_GRACE_PERIOD: past_due until the grace end Google reports, access kept', async () => {
    seed(TRIAL_ENDED, PURCHASE_TOKEN);

    await postGoogle(6, { state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', expiryMs: GRACE_END_MS });

    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: new Date(GRACE_END_MS).toISOString() }),
    );
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('SUBSCRIPTION_IN_GRACE_PERIOD with no grace end in the answer keeps the period it had', async () => {
    seed(TRIAL_ENDED, PURCHASE_TOKEN);

    await postGoogle(6, { state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' });

    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'past_due', current_period_end: TRIAL_ENDED }),
    );
    expect(db.planOf(USER_ID)).toBe('free');
  });
});
