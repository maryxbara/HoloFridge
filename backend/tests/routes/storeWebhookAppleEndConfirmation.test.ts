/**
 * Apple EXPIRED / GRACE_PERIOD_EXPIRED / REFUND / REVOKE revoke only once
 * Apple's subscription status says the subscription really ended.
 *
 * A REFUND for an earlier renewal arrives while the subscription is active,
 * and a notification can be delivered late or out of order; acting on the type
 * alone took away a period the user was still paying for. When Apple cannot be
 * asked, the notification is answered with a 503 so Apple delivers it again,
 * rather than being dropped.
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

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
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
import { logger } from '../../src/utils/logger';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockStatus = getAppleSubscriptionStatus as jest.Mock;

const USER_ID = 'user-1';
const ORIGINAL_TX_ID = '2000000123456789';
const PREMIUM_MONTHLY = 'com.holofridge.app.premium.monthly';
const PERIOD_RUNNING = new Date(Date.now() + 10 * 86400000).toISOString();

const ACTIVE = { ok: true, status: 1 };
const EXPIRED = { ok: true, status: 2 };
const BILLING_RETRY = { ok: true, status: 3 };
const GRACE = { ok: true, status: 4 };
const REVOKED = { ok: true, status: 5 };
const NOT_FOUND = { ok: false, notFound: true, unreachable: false, error: 'Apple API 404' };
const UNREACHABLE = { ok: false, notFound: false, unreachable: true, error: 'Apple API 503' };
const KEY_PROBLEM = { ok: false, notFound: false, unreachable: false, error: 'Apple API 401' };

let app: Express;
let db: ReturnType<typeof fakeSubscriptionDb>;

function postApple(notificationType: string, subtype?: string) {
  const transaction = { transactionId: 'tx-1', originalTransactionId: ORIGINAL_TX_ID, productId: PREMIUM_MONTHLY };
  (decodeAppleNotification as jest.Mock).mockReturnValue({ notification: { notificationType, subtype, data: {} }, transaction });
  (getAppleTransaction as jest.Mock).mockResolvedValue({ ok: true, isActive: false, transaction });
  return request(app).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
}

const unchanged = () => {
  expect(db.writes).toHaveLength(0);
  expect(db.subscription('sub-1')!.status).toBe('active');
  expect(db.planOf(USER_ID)).toBe('premium');
};

beforeEach(() => {
  jest.clearAllMocks();
  app = express();
  app.use(express.json());
  app.use('/webhooks', webhookRoutes);
  db = fakeSubscriptionDb({
    subscriptions: [
      { id: 'sub-1', user_id: USER_ID, plan_id: 'premium', status: 'active', store_transaction_id: ORIGINAL_TX_ID, current_period_end: PERIOD_RUNNING },
    ],
    user_settings: [{ user_id: USER_ID, plan_id: 'premium' }],
  });
  mockFrom.mockImplementation(db.from);
});

describe('Apple confirms the end: revoked', () => {
  it.each([
    ['EXPIRED', EXPIRED, 'expired'],
    ['EXPIRED', REVOKED, 'expired'],
    ['GRACE_PERIOD_EXPIRED', BILLING_RETRY, 'expired'],
    ['GRACE_PERIOD_EXPIRED', EXPIRED, 'expired'],
    ['REFUND', REVOKED, 'cancelled'],
    ['REFUND', EXPIRED, 'cancelled'],
    ['REVOKE', REVOKED, 'cancelled'],
  ])('%s with Apple status %o', async (type, appleAnswer, rowStatus) => {
    mockStatus.mockResolvedValue(appleAnswer);

    const res = await postApple(type);

    expect(res.status).toBe(200);
    expect(mockStatus).toHaveBeenCalledWith(ORIGINAL_TX_ID);
    expect(db.subscription('sub-1')!.status).toBe(rowStatus);
    expect(db.planOf(USER_ID)).toBe('free');
  });
});

describe('Apple says active: logged and skipped', () => {
  it.each(['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REFUND', 'REVOKE'])('%s', async (type) => {
    mockStatus.mockResolvedValue(ACTIVE);

    const res = await postApple(type);

    expect(res.status).toBe(200);
    unchanged();
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'sub-1', notificationType: type, appleStatus: 1 }),
      'Apple ASN2: Apple reports the subscription active — revoke not applied',
    );
  });

  it('a refund of an earlier renewal leaves the period being paid for now', async () => {
    mockStatus.mockResolvedValue(ACTIVE);

    await postApple('REFUND');

    unchanged();
  });
});

describe('Apple says neither active nor ended: skipped, 200', () => {
  it.each([
    ['EXPIRED', BILLING_RETRY],
    ['EXPIRED', GRACE],
    ['REFUND', BILLING_RETRY],
    ['REVOKE', GRACE],
    ['GRACE_PERIOD_EXPIRED', GRACE],
  ])('%s with Apple status %o', async (type, appleAnswer) => {
    mockStatus.mockResolvedValue(appleAnswer);

    const res = await postApple(type);

    expect(res.status).toBe(200);
    unchanged();
  });

  it.each([
    ['not found', NOT_FOUND],
    ['a key problem', KEY_PROBLEM],
  ])('Apple answering %s', async (_label, appleAnswer) => {
    mockStatus.mockResolvedValue(appleAnswer);

    const res = await postApple('EXPIRED');

    expect(res.status).toBe(200);
    unchanged();
  });
});

describe('Apple unreachable: not dropped', () => {
  it.each(['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REFUND', 'REVOKE'])('%s answers 503 and writes nothing', async (type) => {
    mockStatus.mockResolvedValue(UNREACHABLE);

    const res = await postApple(type);

    expect(res.status).toBe(503);
    unchanged();
  });

  it('the resent notification revokes once Apple answers', async () => {
    mockStatus.mockResolvedValueOnce(UNREACHABLE).mockResolvedValueOnce(EXPIRED);

    const first = await postApple('EXPIRED');
    const resent = await postApple('EXPIRED');

    expect(first.status).toBe(503);
    expect(resent.status).toBe(200);
    expect(db.subscription('sub-1')!.status).toBe('expired');
    expect(db.planOf(USER_ID)).toBe('free');
  });
});

it('other notification types never revoke, even when the status answer reads ended', async () => {
  mockStatus.mockResolvedValue({ ...EXPIRED, autoRenewStatus: 0 });
  await postApple('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED');

  expect(db.subscription('sub-1')!.status).toBe('active');
  expect(db.planOf(USER_ID)).toBe('premium');
});
