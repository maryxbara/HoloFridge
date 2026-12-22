/**
 * Store webhooks must revoke the entitlement, and only when the store really
 * ended it.
 *
 * Every gate reads `user_settings.plan_id`, so a webhook that only moved
 * `subscriptions.status` left refunded and expired users with paid features
 * forever. The other half of the bug is the opposite mistake: turning off
 * access for a cancellation (auto-renew off) or a billing retry, both of which
 * keep the plan until the paid period actually ends. This suite pins the whole
 * event → action mapping for both stores.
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
import { decodeAppleNotification, getAppleSubscriptionStatus, getAppleTransaction } from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';
import { recordSubscriptionEvent } from '../../src/services/subscriptionAudit';

const mockFrom = supabase.from as jest.Mock;
const mockDecodeNotification = decodeAppleNotification as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;
const mockRecordEvent = recordSubscriptionEvent as jest.Mock;

const USER_ID = 'user-1';
const ORIGINAL_TX_ID = 'orig-tx-1';
const PURCHASE_TOKEN = 'purchase-token-1';
const FUTURE_EXPIRY = Date.now() + 20 * 86400000;

let app: Express;
let writes: Array<{ table: string; payload: any }>;

/**
 * @param subscriptionRow what the store_transaction_id lookup finds, or null
 *                        to simulate a transaction we have no record of.
 */
function mockDb(subscriptionRow: { user_id: string } | null) {
  writes = [];
  mockFrom.mockImplementation((table: string) => {
    const builder: any = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.order = () => builder;
    builder.limit = () => {
      const rows = table === 'subscriptions' && subscriptionRow ? [subscriptionRow] : [];
      return Promise.resolve({ data: rows, count: rows.length, error: null });
    };
    builder.maybeSingle = () =>
      Promise.resolve({ data: table === 'subscriptions' ? subscriptionRow : null, error: null });
    builder.update = (payload: any) => {
      writes.push({ table, payload });
      return { eq: () => Promise.resolve({ data: null, error: null }) };
    };
    return builder;
  });
}

/** True when the account was dropped to the free tier. */
function wasRevoked(): boolean {
  return writes.some((w) => w.table === 'user_settings' && w.payload?.plan_id === 'free');
}

async function postApple(notificationType: string, subtype?: string) {
  mockDecodeNotification.mockReturnValue({
    notification: { notificationType, subtype, data: {} },
    transaction: { transactionId: 'tx-1', originalTransactionId: ORIGINAL_TX_ID },
  });
  mockGetAppleTransaction.mockResolvedValue({
    ok: true,
    isActive: false,
    transaction: {
      transactionId: 'tx-1',
      originalTransactionId: ORIGINAL_TX_ID,
      productId: 'com.holofridge.app.premium.yearly',
      expiresDate: FUTURE_EXPIRY,
    },
  });
  return request(app).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
}

async function postGoogle(notificationType: number, canonical?: { ok?: boolean; isActive?: boolean; state?: string }) {
  mockGetSubscriptionV2.mockResolvedValue({
    ok: canonical?.ok ?? true,
    isActive: canonical?.isActive ?? false,
    state: canonical?.state ?? 'SUBSCRIPTION_STATE_EXPIRED',
    expiryMs: FUTURE_EXPIRY,
    rawResponse: {},
  });
  const payload = Buffer.from(
    JSON.stringify({
      subscriptionNotification: {
        notificationType,
        purchaseToken: PURCHASE_TOKEN,
        subscriptionId: 'com.holofridge.app.premium.yearly',
      },
    }),
  ).toString('base64');
  return request(app).post('/webhooks/google/rtdn').send({ message: { data: payload } });
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.GOOGLE_RTDN_VERIFY_TOKEN;
  app = express();
  app.use(express.json());
  app.use('/webhooks', webhookRoutes);
  mockDb({ user_id: USER_ID });
  (getAppleSubscriptionStatus as jest.Mock).mockResolvedValue({ ok: true, status: 4, gracePeriodExpiresMs: FUTURE_EXPIRY });
});

describe('Apple ASN2 — events that revoke access now', () => {
  // Each with the status Apple reports once it is really over (2 expired,
  // 3 billing retry after the grace period, 5 revoked).
  it.each([
    ['EXPIRED', 'VOLUNTARY', 2],
    ['EXPIRED', 'BILLING_RETRY', 2],
    ['GRACE_PERIOD_EXPIRED', undefined, 3],
    ['REFUND', undefined, 5],
    ['REVOKE', undefined, 5],
  ])('%s.%s drops plan_id to free', async (type, subtype, appleStatus) => {
    (getAppleSubscriptionStatus as jest.Mock).mockResolvedValue({ ok: true, status: appleStatus });
    const res = await postApple(type as string, subtype as string | undefined);

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(true);
  });
});

describe('Apple ASN2 — events that keep access', () => {
  it.each([
    ['SUBSCRIBED', 'INITIAL_BUY'],
    ['SUBSCRIBED', 'RESUBSCRIBE'],
    ['DID_RENEW', undefined],
    ['DID_CHANGE_RENEWAL_PREF', 'DOWNGRADE'],
    // Auto-renew off is a cancellation, not a revocation: the period is paid for.
    ['DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED'],
    // Billing retry inside a grace period Apple confirms (storeWebhookBillingFailure
    // covers the retry that has no paid time left).
    ['DID_FAIL_TO_RENEW', 'GRACE_PERIOD'],
    ['DID_FAIL_TO_RENEW', undefined],
    ['REFUND_DECLINED', undefined],
    ['REFUND_REVERSED', undefined],
    ['CONSUMPTION_REQUEST', undefined],
    ['PRICE_INCREASE', 'PENDING'],
    ['RENEWAL_EXTENDED', undefined],
    ['OFFER_REDEEMED', undefined],
    ['TEST', undefined],
    ['SOMETHING_APPLE_ADDED_LATER', undefined],
  ])('%s.%s leaves plan_id alone', async (type, subtype) => {
    const res = await postApple(type as string, subtype as string | undefined);

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(false);
  });
});

describe('Google RTDN — events that revoke access now', () => {
  it.each([
    [12, 'SUBSCRIPTION_REVOKED'],
    [13, 'SUBSCRIPTION_EXPIRED'],
  ])('%i %s drops plan_id to free', async (type) => {
    const res = await postGoogle(type as number);

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(true);
  });
});

describe('Google RTDN — events that keep access', () => {
  it.each([
    [1, 'SUBSCRIPTION_RECOVERED'],
    [2, 'SUBSCRIPTION_RENEWED'],
    // Auto-renew off: access until expiry.
    [3, 'SUBSCRIPTION_CANCELED'],
    [4, 'SUBSCRIPTION_PURCHASED'],
    // Recoverable states — the eventual SUBSCRIPTION_EXPIRED is what revokes.
    [5, 'SUBSCRIPTION_ON_HOLD'],
    [6, 'SUBSCRIPTION_IN_GRACE_PERIOD'],
    [7, 'SUBSCRIPTION_RESTARTED'],
    [8, 'SUBSCRIPTION_PRICE_CHANGE_CONFIRMED'],
    [9, 'SUBSCRIPTION_DEFERRED'],
    [10, 'SUBSCRIPTION_PAUSED'],
    [11, 'SUBSCRIPTION_PAUSE_SCHEDULE_CHANGED'],
    [20, 'SUBSCRIPTION_PENDING_PURCHASE_CANCELED'],
  ])('%i %s leaves plan_id alone', async (type) => {
    const res = await postGoogle(type as number);

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(false);
  });

  it('does not revoke on a terminal event Google will not confirm', async () => {
    // Pub/Sub push is unauthenticated, so a notification whose canonical state
    // still says active must not be able to downgrade a paying user.
    const res = await postGoogle(13, { isActive: true, state: 'SUBSCRIPTION_STATE_ACTIVE' });

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(false);
  });
});

describe('unknown transactions are never destructive', () => {
  it('changes nothing for an Apple notification with no matching subscription', async () => {
    mockDb(null);

    const res = await postApple('EXPIRED');

    expect(res.status).toBe(200);
    expect(writes).toHaveLength(0);
  });

  it('changes nothing for an RTDN with no matching subscription', async () => {
    mockDb(null);

    const res = await postGoogle(13);

    expect(res.status).toBe(200);
    expect(writes).toHaveLength(0);
  });
});

/**
 * The ASN2 endpoint takes no auth header and the JWS signature is not checked,
 * so anyone can post a well-formed notification naming any transaction id.
 * Apple answering for that id is the only thing separating a fact from a claim,
 * and nothing may be written until it does.
 */
describe('Apple ASN2 — only an Apple-confirmed transaction may change state', () => {
  /** Post a notification Apple will not vouch for: the re-fetch 404s. */
  async function postAppleUnconfirmed(
    notificationType: string,
    transaction: Record<string, unknown> | null = {
      transactionId: 'made-up-tx',
      originalTransactionId: ORIGINAL_TX_ID,
      expiresDate: Date.now() + 100 * 365 * 86400000,
    },
  ) {
    mockDecodeNotification.mockReturnValue({
      notification: { notificationType, data: {} },
      transaction,
    });
    mockGetAppleTransaction.mockResolvedValue({ ok: false, transaction: null });
    return request(app).post('/webhooks/apple/asn2').send({ signedPayload: 'a.b.c' });
  }

  it('applies the renewal when Apple confirms the transaction', async () => {
    const res = await postApple('DID_RENEW');

    expect(res.status).toBe(200);
    expect(writes).toContainEqual({
      table: 'subscriptions',
      payload: {
        status: 'active',
        plan_id: 'premium',
        billing_interval: 'yearly',
        store_product_id: 'com.holofridge.app.premium.yearly',
        current_period_end: new Date(FUTURE_EXPIRY).toISOString(),
      },
    });
  });

  it('revokes when Apple confirms a terminal transaction', async () => {
    (getAppleSubscriptionStatus as jest.Mock).mockResolvedValue({ ok: true, status: 2 });
    const res = await postApple('EXPIRED');

    expect(res.status).toBe(200);
    expect(wasRevoked()).toBe(true);
  });

  it('writes nothing when Apple will not confirm a forged renewal', async () => {
    // The forged payload carries a hundred-year expiry. Trusting it would hand
    // out a subscription that never ends.
    const res = await postAppleUnconfirmed('DID_RENEW');

    expect(res.status).toBe(200);
    expect(writes).toHaveLength(0);
  });

  it('writes nothing when Apple will not confirm a terminal notification', async () => {
    // The mirror abuse: revoking a paying stranger's access.
    const res = await postAppleUnconfirmed('EXPIRED');

    expect(res.status).toBe(200);
    expect(writes).toHaveLength(0);
    expect(wasRevoked()).toBe(false);
  });

  it('writes nothing when the payload carries no transaction id to check', async () => {
    const res = await postAppleUnconfirmed('EXPIRED', null);

    expect(res.status).toBe(200);
    expect(writes).toHaveLength(0);
  });

  it('audits an unconfirmed notification as unverified', async () => {
    await postAppleUnconfirmed('DID_RENEW');

    expect(mockRecordEvent).toHaveBeenCalledWith(expect.objectContaining({ verified: false }));
  });

  it('audits a confirmed notification as verified', async () => {
    await postApple('DID_RENEW');

    expect(mockRecordEvent).toHaveBeenCalledWith(expect.objectContaining({ verified: true }));
  });
});
