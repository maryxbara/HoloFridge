/**
 * A renewal carries the product the store is actually billing, and that is
 * what the account gets. An upgrade, downgrade or crossgrade only takes effect
 * at renewal, so a webhook that extended the period but kept the old plan left
 * a downgraded user on Premium (and an upgraded one on Standard) indefinitely.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/services/appleAppStoreApi', () => ({
  APPLE_SUBSCRIPTION_STATUS: { ACTIVE: 1, EXPIRED: 2, BILLING_RETRY: 3, BILLING_GRACE_PERIOD: 4, REVOKED: 5 },
  decodeAppleNotification: jest.fn(),
  getAppleTransaction: jest.fn(),
}));

jest.mock('../../src/services/googlePlayApi', () => ({
  getSubscriptionV2: jest.fn(),
}));

jest.mock('../../src/services/subscriptionAudit', () => ({
  recordSubscriptionEvent: jest.fn(),
}));

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import request from 'supertest';
import express, { Express } from 'express';
import webhookRoutes from '../../src/routes/webhookRoutes';
import { supabase } from '../../src/config/supabase';
import { decodeAppleNotification, getAppleTransaction } from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';
import { logger } from '../../src/utils/logger';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockDecodeNotification = decodeAppleNotification as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;

const USER_ID = 'user-1';
const ORIGINAL_TX_ID = '2000000123456789';
const PURCHASE_TOKEN = 'purchase-token-1';
const PREMIUM_YEARLY = 'com.holofridge.app.premium.yearly';
const STANDARD_MONTHLY = 'com.holofridge.app.standard.monthly';
const NEXT_PERIOD_END = Date.now() + 30 * 86400000;
const OLD_PERIOD_END = new Date(Date.now() - 2 * 86400000).toISOString();

let app: Express;
let db: ReturnType<typeof fakeSubscriptionDb>;

function seed(overrides: Record<string, unknown> = {}, extraRows: Record<string, unknown>[] = []) {
  db = fakeSubscriptionDb({
    subscriptions: [
      {
        id: 'sub-1',
        user_id: USER_ID,
        plan_id: 'premium',
        billing_interval: 'yearly',
        status: 'active',
        store_product_id: PREMIUM_YEARLY,
        store_transaction_id: ORIGINAL_TX_ID,
        current_period_end: OLD_PERIOD_END,
        updated_at: '2026-10-01T00:00:00.000Z',
        ...overrides,
      },
      ...extraRows,
    ],
    user_settings: [{ user_id: USER_ID, plan_id: 'premium' }],
  });
  mockFrom.mockImplementation(db.from);
}

async function postApple(
  notificationType: string,
  subtype: string | undefined,
  tx: { productId: string; expiresDate?: number },
  { active = true }: { active?: boolean } = {},
) {
  const transaction = { transactionId: 'tx-2', originalTransactionId: ORIGINAL_TX_ID, ...tx };
  mockDecodeNotification.mockReturnValue({ notification: { notificationType, subtype, data: {} }, transaction });
  mockGetAppleTransaction.mockResolvedValue({ ok: true, isActive: active, transaction });
  return request(app).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
}

async function postGoogle(notificationType: number, canonical: { state: string; isActive: boolean; productId: string; expiryMs?: number }) {
  mockGetSubscriptionV2.mockResolvedValue({ ok: true, rawResponse: {}, ...canonical });
  const data = Buffer.from(
    JSON.stringify({ subscriptionNotification: { notificationType, purchaseToken: PURCHASE_TOKEN, subscriptionId: canonical.productId } }),
  ).toString('base64');
  return request(app).post('/webhooks/google/rtdn').send({ message: { data } });
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.GOOGLE_RTDN_VERIFY_TOKEN;
  app = express();
  app.use(express.json());
  app.use('/webhooks', webhookRoutes);
  seed();
});

describe('Apple — renewal maps the confirmed product to the plan', () => {
  it('DID_RENEW with a changed product rewrites plan, interval, product and period, and the plan follows', async () => {
    const res = await postApple('DID_RENEW', undefined, { productId: STANDARD_MONTHLY, expiresDate: NEXT_PERIOD_END });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({
        status: 'active',
        plan_id: 'standard',
        billing_interval: 'monthly',
        store_product_id: STANDARD_MONTHLY,
        current_period_end: new Date(NEXT_PERIOD_END).toISOString(),
      }),
    );
    expect(db.planOf(USER_ID)).toBe('standard');
  });

  it('SUBSCRIBED.RESUBSCRIBE reactivates an expired row and restores the plan', async () => {
    seed({ status: 'expired' });
    db.tables.user_settings[0].plan_id = 'free';

    await postApple('SUBSCRIBED', 'RESUBSCRIBE', { productId: PREMIUM_YEARLY, expiresDate: NEXT_PERIOD_END });

    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({ status: 'active', plan_id: 'premium', billing_interval: 'yearly' }),
    );
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('a product that maps to no plan changes nothing', async () => {
    const before = { ...db.subscription('sub-1') };

    const res = await postApple('DID_RENEW', undefined, { productId: 'com.holofridge.app.lifetime', expiresDate: NEXT_PERIOD_END });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')).toEqual(before);
    expect(db.planOf(USER_ID)).toBe('premium');
    expect(db.writes).toHaveLength(0);
  });

  it('a renewal Apple no longer reports active updates the record but grants nothing', async () => {
    db.tables.user_settings[0].plan_id = 'free';

    await postApple('DID_RENEW', undefined, { productId: STANDARD_MONTHLY, expiresDate: NEXT_PERIOD_END }, { active: false });

    expect(db.subscription('sub-1')!.plan_id).toBe('standard');
    expect(db.planOf(USER_ID)).toBe('free');
  });

  it('only the row holding the transaction changes, not every row of the user', async () => {
    seed({}, [{ id: 'grant-1', user_id: USER_ID, plan_id: 'family', status: 'active', store_transaction_id: null }]);

    await postApple('DID_RENEW', undefined, { productId: STANDARD_MONTHLY, expiresDate: NEXT_PERIOD_END });

    expect(db.subscription('grant-1')).toEqual(expect.objectContaining({ plan_id: 'family', status: 'active' }));
  });

  it('a transaction held by several rows updates the most recently updated one and logs it', async () => {
    seed({ id: 'sub-old', updated_at: '2026-09-01T00:00:00.000Z' }, [
      {
        id: 'sub-newest',
        user_id: 'user-2',
        plan_id: 'premium',
        status: 'active',
        store_transaction_id: ORIGINAL_TX_ID,
        current_period_end: OLD_PERIOD_END,
        updated_at: '2026-10-14T00:00:00.000Z',
      },
    ]);
    db.tables.user_settings.push({ user_id: 'user-2', plan_id: 'premium' });

    const res = await postApple('DID_RENEW', undefined, { productId: STANDARD_MONTHLY, expiresDate: NEXT_PERIOD_END });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-newest')!.plan_id).toBe('standard');
    expect(db.planOf('user-2')).toBe('standard');
    expect(db.subscription('sub-old')!.plan_id).toBe('premium');
    expect(db.planOf(USER_ID)).toBe('premium');
    expect(logger.warn).toHaveBeenCalledWith(
      { subscriptionId: 'sub-newest', matchedRows: 2 },
      expect.stringContaining('more than one subscription row'),
    );
  });
});

describe('Google — every re-query maps the confirmed product to the plan', () => {
  beforeEach(() => seed({ store_transaction_id: PURCHASE_TOKEN }));

  it('a renewal on a different product rewrites the row and the plan', async () => {
    const res = await postGoogle(2, {
      state: 'SUBSCRIPTION_STATE_ACTIVE',
      isActive: true,
      productId: STANDARD_MONTHLY,
      expiryMs: NEXT_PERIOD_END,
    });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({
        status: 'active',
        plan_id: 'standard',
        billing_interval: 'monthly',
        store_product_id: STANDARD_MONTHLY,
        current_period_end: new Date(NEXT_PERIOD_END).toISOString(),
      }),
    );
    expect(db.planOf(USER_ID)).toBe('standard');
  });

  it('an active subscription on a product that maps to no plan changes nothing', async () => {
    const before = { ...db.subscription('sub-1') };

    await postGoogle(2, { state: 'SUBSCRIPTION_STATE_ACTIVE', isActive: true, productId: 'legacy_sku', expiryMs: NEXT_PERIOD_END });

    expect(db.subscription('sub-1')).toEqual(before);
    expect(db.planOf(USER_ID)).toBe('premium');
  });
});
