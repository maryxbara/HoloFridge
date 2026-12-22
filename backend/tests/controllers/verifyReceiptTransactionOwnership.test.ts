/**
 * One store subscription, one account.
 *
 * Webhooks find the account by the store transaction id. When six accounts
 * held one sandbox Apple transaction, every notification for it matched six
 * rows, none was applied, and all six stayed on Premium weeks after Apple
 * expired it. verifyReceipt now refuses to attach a transaction another
 * account already holds.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));

jest.mock('../../src/services/appleAppStoreApi', () => ({
  getAppleTransaction: jest.fn(),
  isAppleAppStoreApiConfigured: jest.fn(() => true),
  decodeAppleTransactionJws: jest.fn(() => null),
}));

jest.mock('../../src/services/googlePlayApi', () => ({
  getSubscriptionV2: jest.fn(),
  isGooglePlayApiConfigured: jest.fn(() => true),
  acknowledgeSubscription: jest.fn(() => Promise.resolve({ ok: true })),
}));

jest.mock('../../src/services/subscriptionAudit', () => ({
  recordSubscriptionEvent: jest.fn(),
}));

jest.mock('../../src/config/sentry', () => ({
  captureMessage: jest.fn(),
}));

import { userController } from '../../src/controllers/userController';
import { supabase } from '../../src/config/supabase';
import { getAppleTransaction, isAppleAppStoreApiConfigured } from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2, isGooglePlayApiConfigured } from '../../src/services/googlePlayApi';
import { recordSubscriptionEvent } from '../../src/services/subscriptionAudit';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;
const mockRecordEvent = recordSubscriptionEvent as jest.Mock;

const USER_ID = 'user-1';
const OTHER_USER = 'user-2';
const ORIGINAL_TX_ID = '2000000123456789';
const PURCHASE_TOKEN = 'purchase-token-1';
const FUTURE_EXPIRY = Date.now() + 30 * 86400000;
const PREMIUM_MONTHLY = 'com.holofridge.app.premium.monthly';

let db: ReturnType<typeof fakeSubscriptionDb>;

function seed(subscriptions: Record<string, unknown>[] = []) {
  db = fakeSubscriptionDb({
    subscriptions,
    user_settings: [
      { user_id: USER_ID, plan_id: 'free' },
      { user_id: OTHER_USER, plan_id: 'premium' },
    ],
  });
  mockFrom.mockImplementation(db.from);
}

function makeRes() {
  const res: any = { statusCode: 200, payload: undefined };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload: unknown) => {
    res.payload = payload;
    return res;
  });
  return res;
}

async function verify(platform: 'ios' | 'android', body: Record<string, unknown> = {}) {
  const res = makeRes();
  await userController.verifyReceipt(
    {
      user: { id: USER_ID },
      body: {
        platform,
        receipt: platform === 'ios' ? 'jws-receipt' : PURCHASE_TOKEN,
        planId: 'premium',
        billingInterval: 'monthly',
        productId: PREMIUM_MONTHLY,
        transactionId: 'tx-1',
        ...body,
      },
    } as any,
    res,
  );
  return res;
}

beforeEach(() => {
  jest.clearAllMocks();
  (isAppleAppStoreApiConfigured as jest.Mock).mockReturnValue(true);
  (isGooglePlayApiConfigured as jest.Mock).mockReturnValue(true);
  mockGetAppleTransaction.mockResolvedValue({
    ok: true,
    isActive: true,
    productId: PREMIUM_MONTHLY,
    originalTransactionId: ORIGINAL_TX_ID,
    expiryMs: FUTURE_EXPIRY,
    rawResponse: {},
  });
  mockGetSubscriptionV2.mockResolvedValue({
    ok: true,
    isActive: true,
    productId: PREMIUM_MONTHLY,
    expiryMs: FUTURE_EXPIRY,
    state: 'SUBSCRIPTION_STATE_ACTIVE',
    rawResponse: { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' },
  });
  delete process.env.STRICT_RECEIPT_VALIDATION;
});

describe('a transaction another account already holds', () => {
  it.each(['ios', 'android'] as const)('%s: refused, audited, and nothing is written', async (platform) => {
    const held = platform === 'ios' ? ORIGINAL_TX_ID : PURCHASE_TOKEN;
    seed([{ id: 'sub-other', user_id: OTHER_USER, plan_id: 'premium', status: 'expired', store_transaction_id: held }]);

    const res = await verify(platform);

    expect(res.statusCode).toBe(409);
    expect(res.payload).toEqual(expect.objectContaining({ success: false, code: 'SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT' }));
    expect(db.tables.subscriptions).toHaveLength(1);
    expect(db.writes).toHaveLength(0);
    expect(db.planOf(USER_ID)).toBe('free');
    expect(db.planOf(OTHER_USER)).toBe('premium');
    expect(mockRecordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        source: platform === 'ios' ? 'apple_verify' : 'google_verify',
        eventType: 'subscription_owned_by_other_account',
        rawPayload: { holderSubscriptionId: 'sub-other', platform },
      }),
    );
  });
});

describe('a legacy transaction shared across accounts', () => {
  const shared = (requesterHolds: boolean) => [
    { id: 'sub-a', user_id: OTHER_USER, plan_id: 'premium', status: 'active', store_transaction_id: ORIGINAL_TX_ID, created_at: '2026-10-02T00:00:00.000Z' },
    { id: 'sub-b', user_id: 'user-3', plan_id: 'premium', status: 'active', store_transaction_id: ORIGINAL_TX_ID, created_at: '2026-10-03T00:00:00.000Z' },
    ...(requesterHolds
      ? [
          { id: 'sub-mine-old', user_id: USER_ID, plan_id: 'standard', status: 'expired', store_transaction_id: ORIGINAL_TX_ID, created_at: '2026-09-01T00:00:00.000Z' },
          { id: 'sub-mine', user_id: USER_ID, plan_id: 'premium', status: 'expired', store_transaction_id: ORIGINAL_TX_ID, created_at: '2026-10-01T00:00:00.000Z' },
        ]
      : []),
  ];

  it('requester holds a row among others: 200, its newest row updated, logged with the other holders', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    seed(shared(true));

    const res = await verify('ios');

    expect(res.statusCode).toBe(200);
    expect(db.tables.subscriptions).toHaveLength(4);
    expect(db.subscription('sub-mine')!.status).toBe('active');
    expect(db.subscription('sub-mine-old')!.status).toBe('expired');
    expect(db.subscription('sub-a')!.user_id).toBe(OTHER_USER);
    expect(db.planOf(USER_ID)).toBe('premium');
    expect(mockRecordEvent).not.toHaveBeenCalledWith(expect.objectContaining({ eventType: 'subscription_owned_by_other_account' }));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('legacy shared transaction'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('otherHolderRows=2'));
    warn.mockRestore();
  });

  it('requester holds none of it: 409, nothing written', async () => {
    seed(shared(false));

    const res = await verify('ios');

    expect(res.statusCode).toBe(409);
    expect(res.payload).toEqual(expect.objectContaining({ code: 'SUBSCRIPTION_OWNED_BY_OTHER_ACCOUNT' }));
    expect(db.writes).toHaveLength(0);
    expect(db.planOf(USER_ID)).toBe('free');
  });
});

describe('the same account re-verifying', () => {
  it('a restore of its own transaction still succeeds on its own row', async () => {
    seed([{ id: 'sub-mine', user_id: USER_ID, plan_id: 'premium', status: 'active', store_transaction_id: ORIGINAL_TX_ID, created_at: '2026-10-01T00:00:00.000Z' }]);

    const res = await verify('ios');

    expect(res.statusCode).toBe(200);
    expect(db.tables.subscriptions).toHaveLength(1);
    expect(db.subscription('sub-mine')!.status).toBe('active');
    expect(db.planOf(USER_ID)).toBe('premium');
  });

  it('a different transaction held elsewhere does not block this one', async () => {
    seed([{ id: 'sub-other', user_id: OTHER_USER, plan_id: 'premium', status: 'active', store_transaction_id: '2000000999999999' }]);

    const res = await verify('ios');

    expect(res.statusCode).toBe(200);
    expect(db.planOf(USER_ID)).toBe('premium');
  });
});

describe('store_product_id', () => {
  it('records the product the store answered with, not the one the client sent', async () => {
    seed();
    // A trial or intro offer the client describes loosely; the plan check
    // passes on the store's product, and the row records the store's id.
    const res = await verify('ios', { productId: 'premium_monthly_intro' });

    expect(res.statusCode).toBe(200);
    expect(db.tables.subscriptions[0].store_product_id).toBe(PREMIUM_MONTHLY);
  });
});
