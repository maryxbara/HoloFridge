/**
 * verifyReceipt must grant the tier that was bought, not the tier that was asked for.
 *
 * `planId` arrives in the request body while the receipt comes from the store,
 * and nothing used to tie the two together: a genuine receipt for the cheapest
 * monthly SKU validated perfectly against a request claiming premium yearly.
 * These tests pin the refusal, on both platforms, and pin that a matching
 * receipt still activates.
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
import { getAppleTransaction, isAppleAppStoreApiConfigured } from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2, isGooglePlayApiConfigured } from '../../src/services/googlePlayApi';
import { recordSubscriptionEvent } from '../../src/services/subscriptionAudit';
import { getStoreProductId } from '../../src/utils/storeProducts';

const mockFrom = supabase.from as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockGetSubscriptionV2 = getSubscriptionV2 as jest.Mock;
const mockAppleConfigured = isAppleAppStoreApiConfigured as jest.Mock;
const mockGoogleConfigured = isGooglePlayApiConfigured as jest.Mock;
const mockRecordEvent = recordSubscriptionEvent as jest.Mock;

const USER_ID = 'user-1';
const FUTURE_EXPIRY = Date.now() + 30 * 86400000;

/** Records every table write so a test can assert nothing was granted. */
type Write = { table: string; op: 'update' | 'insert' | 'upsert'; payload: any };

function trackWrites(): Write[] {
  const writes: Write[] = [];
  mockFrom.mockImplementation((table: string) => {
    const builder: any = {};
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.neq = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.single = () => Promise.resolve({ data: null, error: null });
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    builder.update = (payload: any) => {
      writes.push({ table, op: 'update', payload });
      return builder;
    };
    builder.insert = (payload: any) => {
      writes.push({ table, op: 'insert', payload });
      return Promise.resolve({ data: null, error: null });
    };
    builder.upsert = (payload: any) => {
      writes.push({ table, op: 'upsert', payload });
      return Promise.resolve({ data: null, error: null });
    };
    return builder;
  });
  return writes;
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

async function verify(body: Record<string, unknown>) {
  const res = makeRes();
  await userController.verifyReceipt({ user: { id: USER_ID }, body } as any, res);
  return res;
}

/** Apple reports the given product id for the receipt. */
function appleSells(productId: string) {
  mockGetAppleTransaction.mockResolvedValue({
    ok: true,
    isActive: true,
    productId,
    originalTransactionId: 'orig-tx-1',
    expiryMs: FUTURE_EXPIRY,
    rawResponse: {},
  });
}

/** Google reports the given product id for the purchase token. */
function googleSells(productId: string) {
  mockGetSubscriptionV2.mockResolvedValue({
    ok: true,
    isActive: true,
    state: 'SUBSCRIPTION_STATE_ACTIVE',
    productId,
    expiryMs: FUTURE_EXPIRY,
    rawResponse: {},
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAppleConfigured.mockReturnValue(true);
  mockGoogleConfigured.mockReturnValue(true);
  delete process.env.STRICT_RECEIPT_VALIDATION;
});

describe('getStoreProductId', () => {
  it('builds the same id the client purchased with', () => {
    expect(getStoreProductId('premium', 'yearly')).toBe('com.holofridge.app.premium.yearly');
    expect(getStoreProductId('standard', 'monthly')).toBe('com.holofridge.app.standard.monthly');
  });
});

describe('iOS — receipt product must match the claimed plan', () => {
  it('refuses a standard receipt claiming premium', async () => {
    appleSells('com.holofridge.app.standard.monthly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      transactionId: 'tx-1',
    });

    expect(res.statusCode).toBe(400);
    expect(res.payload.code).toBe('receipt_product_mismatch');
    expect(writes).toHaveLength(0);
  });

  it('refuses the right plan on the wrong billing interval', async () => {
    appleSells('com.holofridge.app.premium.monthly');
    trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      transactionId: 'tx-1',
    });

    expect(res.statusCode).toBe(400);
    expect(res.payload.code).toBe('receipt_product_mismatch');
  });

  it('audits the mismatch with both the claimed and the real product id', async () => {
    appleSells('com.holofridge.app.standard.monthly');
    trackWrites();

    await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      transactionId: 'tx-1',
    });

    expect(mockRecordEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        eventType: 'receipt_product_mismatch',
        planId: 'premium',
        productId: 'com.holofridge.app.standard.monthly',
        verified: false,
        rawPayload: expect.objectContaining({
          expectedProductId: 'com.holofridge.app.premium.yearly',
          storeProductId: 'com.holofridge.app.standard.monthly',
        }),
      }),
    );
  });

  it('activates when the receipt is for the plan being claimed', async () => {
    appleSells('com.holofridge.app.premium.yearly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      transactionId: 'tx-1',
    });

    expect(res.statusCode).toBe(200);
    expect(res.payload.data.planId).toBe('premium');
    expect(writes).toEqual(
      expect.arrayContaining([
        { table: 'user_settings', op: 'update', payload: { plan_id: 'premium' } },
      ]),
    );
  });
});

describe('Android — receipt product must match the claimed plan', () => {
  it('refuses a standard receipt claiming premium', async () => {
    googleSells('com.holofridge.app.standard.yearly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'android',
      receipt: 'purchase-token',
      planId: 'premium',
      billingInterval: 'yearly',
    });

    expect(res.statusCode).toBe(400);
    expect(res.payload.code).toBe('receipt_product_mismatch');
    expect(writes).toHaveLength(0);
  });

  it('activates when the receipt is for the plan being claimed', async () => {
    googleSells('com.holofridge.app.standard.yearly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'android',
      receipt: 'purchase-token',
      planId: 'standard',
      billingInterval: 'yearly',
    });

    expect(res.statusCode).toBe(200);
    expect(writes).toEqual(
      expect.arrayContaining([
        { table: 'user_settings', op: 'update', payload: { plan_id: 'standard' } },
      ]),
    );
  });
});

describe('the check does not depend on STRICT_RECEIPT_VALIDATION', () => {
  it.each(['true', 'false'])('refuses a mismatch with STRICT_RECEIPT_VALIDATION=%s', async (flag) => {
    process.env.STRICT_RECEIPT_VALIDATION = flag;
    appleSells('com.holofridge.app.standard.monthly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      transactionId: 'tx-1',
    });

    expect(res.statusCode).toBe(400);
    expect(res.payload.code).toBe('receipt_product_mismatch');
    expect(writes).toHaveLength(0);
  });

  it('ignores a client-supplied productId — only the store’s answer counts', async () => {
    // The client claims the premium SKU, but Apple says the receipt is standard.
    appleSells('com.holofridge.app.standard.monthly');
    const writes = trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
      productId: 'com.holofridge.app.premium.yearly',
      transactionId: 'tx-1',
    });

    expect(res.statusCode).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('still activates when no store validation ran and there is no product id to compare', async () => {
    // TestFlight / Internal Testing: no credentials configured, nothing to check.
    mockAppleConfigured.mockReturnValue(false);
    delete process.env.APPLE_SHARED_SECRET;
    const writes = trackWrites();

    const res = await verify({
      platform: 'ios',
      receipt: 'jws-receipt',
      planId: 'premium',
      billingInterval: 'yearly',
    });

    expect(res.statusCode).toBe(200);
    expect(writes).toEqual(
      expect.arrayContaining([
        { table: 'user_settings', op: 'update', payload: { plan_id: 'premium' } },
      ]),
    );
  });
});
