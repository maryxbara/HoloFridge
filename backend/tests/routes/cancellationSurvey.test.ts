/**
 * Cancellation survey, server side.
 *
 * Renewal state comes from the store's own API answer, never from the
 * notification, and only ever writes subscriptions.auto_renew: status, plan
 * and access stay exactly as they were. The survey endpoints read the current
 * subscription and store one answer (or skip) per paid period.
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
import { meRoutes, surveyPeriodStart } from '../../src/routes/meRoutes';
import { supabase } from '../../src/config/supabase';
import {
  decodeAppleNotification,
  getAppleSubscriptionStatus,
  getAppleTransaction,
} from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockStatus = getAppleSubscriptionStatus as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;

const USER_ID = 'user-1';
const ORIGINAL_TX_ID = '2000000123456789';
const PURCHASE_TOKEN = 'purchase-token-1';
const PREMIUM_MONTHLY = 'com.holofridge.app.premium.monthly';
const DAY = 86400000;
const PERIOD_RUNNING = new Date(Date.now() + 10 * DAY).toISOString();

let db: ReturnType<typeof fakeSubscriptionDb>;

function seed(overrides: Record<string, unknown> = {}, extra: Record<string, Record<string, unknown>[]> = {}) {
  db = fakeSubscriptionDb({
    subscriptions: [
      {
        id: 'sub-1',
        user_id: USER_ID,
        plan_id: 'premium',
        billing_interval: 'monthly',
        status: 'active',
        store_product_id: PREMIUM_MONTHLY,
        store_transaction_id: ORIGINAL_TX_ID,
        current_period_start: new Date(Date.now() - 200 * DAY).toISOString(),
        current_period_end: PERIOD_RUNNING,
        auto_renew: null,
        created_at: new Date(Date.now() - 200 * DAY).toISOString(),
        ...overrides,
      },
    ],
    user_settings: [{ user_id: USER_ID, plan_id: 'premium', country: 'LT' }],
    subscription_events: [
      { id: 'ev-1', original_transaction_id: ORIGINAL_TX_ID, source: 'apple_asn2', created_at: new Date(Date.now() - DAY).toISOString() },
    ],
    cancellation_feedback: [],
    action_commits: [],
    ...extra,
  });
  mockFrom.mockImplementation(db.from);
}

const accessUnchanged = () => {
  expect(db.subscription('sub-1')!.status).toBe('active');
  expect(db.subscription('sub-1')!.plan_id).toBe('premium');
  expect(db.subscription('sub-1')!.current_period_end).toBe(PERIOD_RUNNING);
  expect(db.planOf(USER_ID)).toBe('premium');
  expect(db.writes.filter((w) => w.table === 'user_settings')).toHaveLength(0);
};

function webhookApp(): Express {
  const app = express();
  app.use(express.json());
  app.use('/webhooks', webhookRoutes);
  return app;
}

function meApp(userId: string | null = USER_ID): Express {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/me', meRoutes);
  return app;
}

function postApple(notificationType: string, subtype?: string) {
  const transaction = {
    transactionId: 'tx-1',
    originalTransactionId: ORIGINAL_TX_ID,
    productId: PREMIUM_MONTHLY,
    expiresDate: Date.parse(PERIOD_RUNNING),
  };
  (decodeAppleNotification as jest.Mock).mockReturnValue({ notification: { notificationType, subtype, data: {} }, transaction });
  (getAppleTransaction as jest.Mock).mockResolvedValue({ ok: true, isActive: true, transaction });
  return request(webhookApp()).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
}

function postGoogle(notificationType: number, canonical: Record<string, unknown>) {
  mockGetSubscriptionV2.mockResolvedValue({
    ok: true,
    isActive: true,
    productId: PREMIUM_MONTHLY,
    expiryMs: Date.parse(PERIOD_RUNNING),
    rawResponse: {},
    ...canonical,
  });
  const data = Buffer.from(
    JSON.stringify({ subscriptionNotification: { notificationType, purchaseToken: PURCHASE_TOKEN, subscriptionId: PREMIUM_MONTHLY } }),
  ).toString('base64');
  return request(webhookApp()).post('/webhooks/google/rtdn').send({ message: { data } });
}

function postFeedback(body: Record<string, unknown>, key = `key-${Math.random().toString(36).slice(2, 12)}`) {
  return request(meApp()).post('/api/me/cancellation-feedback').set('Idempotency-Key', key).send(body);
}

beforeEach(() => {
  jest.clearAllMocks();
  seed();
});

describe('renewal webhooks record auto_renew from the store, and nothing else', () => {
  it('Apple AUTO_RENEW_DISABLED → auto_renew false, from the status answer; access unchanged', async () => {
    mockStatus.mockResolvedValue({ ok: true, status: 1, autoRenewStatus: 0 });
    const res = await postApple('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED');

    expect(res.status).toBe(200);
    expect(mockStatus).toHaveBeenCalledWith(ORIGINAL_TX_ID);
    expect(db.subscription('sub-1')!.auto_renew).toBe(false);
    accessUnchanged();
  });

  it('Apple AUTO_RENEW_ENABLED → auto_renew true', async () => {
    seed({ auto_renew: false });
    mockStatus.mockResolvedValue({ ok: true, status: 1, autoRenewStatus: 1 });
    await postApple('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_ENABLED');

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
    accessUnchanged();
  });

  it("Apple's answer wins over the notification's subtype", async () => {
    mockStatus.mockResolvedValue({ ok: true, status: 1, autoRenewStatus: 1 });
    await postApple('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED');

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
  });

  it('Apple status unavailable → auto_renew untouched; access unchanged', async () => {
    seed({ auto_renew: true });
    mockStatus.mockResolvedValue({ ok: false, unreachable: true, error: 'Apple API 503' });
    const res = await postApple('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED');

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
    accessUnchanged();
  });

  it('Apple status lookup throwing never fails the renewal', async () => {
    mockStatus.mockRejectedValue(new Error('boom'));
    const res = await postApple('DID_RENEW');

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')!.status).toBe('active');
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('Apple DID_RENEW refreshes a stale false', async () => {
    seed({ auto_renew: false });
    mockStatus.mockResolvedValue({ ok: true, status: 1, autoRenewStatus: 1 });
    await postApple('DID_RENEW');

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
  });

  it('an unconfirmed Apple notification writes no auto_renew', async () => {
    const transaction = { transactionId: 'tx-1', originalTransactionId: ORIGINAL_TX_ID, productId: PREMIUM_MONTHLY };
    (decodeAppleNotification as jest.Mock).mockReturnValue({ notification: { notificationType: 'DID_CHANGE_RENEWAL_STATUS', subtype: 'AUTO_RENEW_DISABLED', data: {} }, transaction });
    (getAppleTransaction as jest.Mock).mockResolvedValue({ ok: false, error: 'Apple API 404' });
    mockStatus.mockResolvedValue({ ok: true, status: 1, autoRenewStatus: 0 });
    await request(webhookApp()).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });

    expect(db.subscription('sub-1')!.auto_renew).toBeNull();
    expect(db.writes).toHaveLength(0);
  });

  it('Google SUBSCRIPTION_CANCELED → auto_renew false; Premium kept until the period ends', async () => {
    seed({ store_transaction_id: PURCHASE_TOKEN });
    const res = await postGoogle(3, { state: 'SUBSCRIPTION_STATE_CANCELED', autoRenewEnabled: false });

    expect(res.status).toBe(200);
    expect(db.subscription('sub-1')!.auto_renew).toBe(false);
    expect(db.subscription('sub-1')!.status).toBe('cancelled');
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('Google SUBSCRIPTION_RESTARTED → auto_renew true', async () => {
    seed({ store_transaction_id: PURCHASE_TOKEN, auto_renew: false, status: 'cancelled' });
    await postGoogle(7, { state: 'SUBSCRIPTION_STATE_ACTIVE', autoRenewEnabled: true });

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
    expect(db.subscription('sub-1')!.status).toBe('active');
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('Google answer without an auto-renewing plan leaves auto_renew as it was', async () => {
    seed({ store_transaction_id: PURCHASE_TOKEN, auto_renew: true });
    await postGoogle(2, { state: 'SUBSCRIPTION_STATE_ACTIVE' });

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
  });

  it('an unverified Google notification writes no auto_renew', async () => {
    seed({ store_transaction_id: PURCHASE_TOKEN, auto_renew: true });
    mockGetSubscriptionV2.mockResolvedValue({ ok: false, isActive: false, error: 'Google API 500' });
    const data = Buffer.from(
      JSON.stringify({ subscriptionNotification: { notificationType: 3, purchaseToken: PURCHASE_TOKEN, subscriptionId: PREMIUM_MONTHLY } }),
    ).toString('base64');
    await request(webhookApp()).post('/webhooks/google/rtdn').send({ message: { data } });

    expect(db.subscription('sub-1')!.auto_renew).toBe(true);
    expect(db.subscription('sub-1')!.status).toBe('active');
  });
});

describe('GET /api/me/subscription', () => {
  it('401 signed out', async () => {
    await request(meApp(null)).get('/api/me/subscription').expect(401);
  });

  it('reports autoRenew and that nothing is stored yet', async () => {
    seed({ auto_renew: false });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);

    expect(res.body.data).toEqual({
      active: true,
      autoRenew: false,
      productId: PREMIUM_MONTHLY,
      currentPeriodEnd: PERIOD_RUNNING,
      feedbackThisPeriod: false,
    });
  });

  it('autoRenew is null until a store has reported it', async () => {
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data.autoRenew).toBeNull();
  });

  it("counts a cancelled row whose period is still running (Google's renewal-off state)", async () => {
    seed({ status: 'cancelled', auto_renew: false });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data).toMatchObject({ active: true, autoRenew: false });
  });

  it('a cancelled row whose period has ended is no current subscription', async () => {
    seed({ status: 'cancelled', auto_renew: false, current_period_end: new Date(Date.now() - DAY).toISOString() });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data).toEqual({ active: false, autoRenew: null, productId: null, currentPeriodEnd: null, feedbackThisPeriod: false });
  });

  it('an expired row is no current subscription', async () => {
    seed({ status: 'expired' });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data.active).toBe(false);
  });

  it('feedback from an earlier period does not count for this one', async () => {
    seed({ auto_renew: false }, {
      cancellation_feedback: [{ id: 'f-old', user_id: USER_ID, reason: 'too_expensive', source: 'in_app', created_at: new Date(Date.now() - 40 * DAY).toISOString() }],
    });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data.feedbackThisPeriod).toBe(false);
  });
});

describe('POST /api/me/cancellation-feedback', () => {
  it('stores the answer with its source, the product, country and platform; access unchanged', async () => {
    seed({ auto_renew: false });
    const res = await postFeedback({ reason: 'too_expensive', source: 'store_settings' });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ stored: true });
    expect(db.tables.cancellation_feedback).toHaveLength(1);
    expect(db.tables.cancellation_feedback[0]).toMatchObject({
      user_id: USER_ID,
      product_id: PREMIUM_MONTHLY,
      country: 'LT',
      platform: 'ios',
      reason: 'too_expensive',
      comment: null,
      source: 'store_settings',
    });
    accessUnchanged();
    expect(db.writes.filter((w) => w.table === 'subscriptions')).toHaveLength(0);
  });

  it("stores source 'in_app' and the free text for Other", async () => {
    const res = await postFeedback({ reason: 'other', source: 'in_app', comment: '  The barcode scanner misses my local brands  ' });

    expect(res.status).toBe(201);
    expect(db.tables.cancellation_feedback[0]).toMatchObject({
      reason: 'other',
      source: 'in_app',
      comment: 'The barcode scanner misses my local brands',
    });
  });

  it('platform is android for a Google subscription', async () => {
    seed({ store_transaction_id: PURCHASE_TOKEN }, {
      subscription_events: [{ id: 'ev-g', original_transaction_id: PURCHASE_TOKEN, source: 'google_rtdn', created_at: new Date().toISOString() }],
    });
    await postFeedback({ reason: 'only_trying', source: 'store_settings' });
    expect(db.tables.cancellation_feedback[0].platform).toBe('android');
  });

  it('then GET reports feedbackThisPeriod, so the sheet is not shown again', async () => {
    seed({ auto_renew: false });
    await postFeedback({ reason: 'not_used_enough', source: 'store_settings' });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data.feedbackThisPeriod).toBe(true);
  });

  it('a skip is stored too and counts as asked for this period', async () => {
    seed({ auto_renew: false });
    const skip = await postFeedback({ reason: 'skipped', source: 'store_settings', comment: 'ignored' });

    expect(skip.status).toBe(201);
    expect(db.tables.cancellation_feedback[0]).toMatchObject({ reason: 'skipped', comment: null });
    const res = await request(meApp()).get('/api/me/subscription').expect(200);
    expect(res.body.data.feedbackThisPeriod).toBe(true);
  });

  it('never stores a second answer in the same period', async () => {
    await postFeedback({ reason: 'skipped', source: 'in_app' });
    const second = await postFeedback({ reason: 'too_expensive', source: 'store_settings' });

    expect(second.status).toBe(200);
    expect(second.body.data).toEqual({ stored: false });
    expect(db.tables.cancellation_feedback).toHaveLength(1);
  });

  it('a retry with the same Idempotency-Key replays instead of writing again', async () => {
    const first = await postFeedback({ reason: 'missing_feature', source: 'in_app' }, 'retry-key-123');
    const again = await postFeedback({ reason: 'missing_feature', source: 'in_app' }, 'retry-key-123');

    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(db.tables.cancellation_feedback).toHaveLength(1);
  });

  it('requires an Idempotency-Key', async () => {
    const res = await request(meApp()).post('/api/me/cancellation-feedback').send({ reason: 'too_expensive', source: 'in_app' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(db.tables.cancellation_feedback).toHaveLength(0);
  });

  it('refuses an unknown reason or source', async () => {
    expect((await postFeedback({ reason: 'diagnose_me', source: 'in_app' })).status).toBe(400);
    expect((await postFeedback({ reason: 'too_expensive', source: 'email' })).status).toBe(400);
    expect((await postFeedback({ source: 'in_app' })).status).toBe(400);
    expect(db.tables.cancellation_feedback).toHaveLength(0);
  });

  it('404 without a current subscription', async () => {
    seed({ status: 'expired' });
    const res = await postFeedback({ reason: 'too_expensive', source: 'in_app' });
    expect(res.status).toBe(404);
    expect(db.tables.cancellation_feedback).toHaveLength(0);
  });

  it('caps the comment at 1000 characters', async () => {
    await postFeedback({ reason: 'other', source: 'in_app', comment: 'x'.repeat(1500) });
    expect(db.tables.cancellation_feedback[0].comment).toHaveLength(1000);
  });
});

describe('surveyPeriodStart', () => {
  const base = {
    id: 's', status: 'active', store_product_id: null, store_transaction_id: null,
    current_period_start: '2026-01-01T00:00:00.000Z', auto_renew: null, created_at: '2025-12-01T00:00:00.000Z',
  };

  it('is one billing interval before the period end', () => {
    expect(surveyPeriodStart({ ...base, billing_interval: 'monthly', current_period_end: '2026-11-15T10:00:00.000Z' })).toBe('2026-10-15T10:00:00.000Z');
    expect(surveyPeriodStart({ ...base, billing_interval: 'yearly', current_period_end: '2027-03-01T00:00:00.000Z' })).toBe('2026-03-01T00:00:00.000Z');
  });

  it('reads the interval from the product id when the row has none', () => {
    expect(surveyPeriodStart({ ...base, billing_interval: null, store_product_id: 'com.holofridge.app.premium.yearly', current_period_end: '2027-03-01T00:00:00.000Z' })).toBe('2026-03-01T00:00:00.000Z');
  });

  it('falls back to current_period_start, then the row creation', () => {
    expect(surveyPeriodStart({ ...base, billing_interval: null, current_period_end: null })).toBe('2026-01-01T00:00:00.000Z');
    expect(surveyPeriodStart({ ...base, billing_interval: null, current_period_end: null, current_period_start: null })).toBe('2025-12-01T00:00:00.000Z');
  });
});
