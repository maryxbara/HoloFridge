/**
 * verifyReceipt must be able to write the subscription it just verified.
 *
 * `subscriptions` is keyed by its own id and has no unique constraint on
 * user_id — a user can hold a second row (the family grants add one) — so an
 * upsert targeting user_id makes Postgres refuse the statement outright
 * (42P10). Every real purchase died there, after the store had already taken
 * the money, and the tester saw the raw Postgres text as "Purchase failed".
 *
 * The fake table below answers an ON CONFLICT it cannot satisfy exactly the
 * way Postgres does, so re-introducing the upsert fails these tests instead of
 * a TestFlight build. It also pins the retry path: an unfinished store
 * transaction is re-submitted (by the store queue or by "restore purchases"),
 * and re-submitting must converge on one row rather than stack duplicates.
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

const mockFrom = supabase.from as jest.Mock;
const mockGetAppleTransaction = getAppleTransaction as jest.Mock;
const mockAppleConfigured = isAppleAppStoreApiConfigured as jest.Mock;

const USER_ID = 'user-1';
const FUTURE_EXPIRY = Date.now() + 30 * 86400000;
const PREMIUM_MONTHLY = 'com.holofridge.app.premium.monthly';

/** The error Postgres raises for an ON CONFLICT target with no unique index. */
const NO_MATCHING_CONSTRAINT = {
  code: '42P10',
  message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification',
};

type Row = Record<string, any>;

/**
 * Minimal stand-in for the two tables verifyReceipt writes, with the real
 * table's constraints: `subscriptions` is unique on `id` only, so an upsert on
 * anything else is rejected the way the database rejects it.
 */
function fakeTables(seedSubscriptions: Row[] = []) {
  const subscriptions: Row[] = seedSubscriptions.map((r) => ({ ...r }));
  const userSettings: Row[] = [{ user_id: USER_ID, plan_id: 'free' }];
  const upsertCalls: { table: string; onConflict?: string }[] = [];
  let nextId = subscriptions.length + 1;

  mockFrom.mockImplementation((table: string) => {
    const rows = table === 'subscriptions' ? subscriptions : userSettings;
    const filters: Row = {};
    const exclusions: Row = {};
    let descending = false;
    let operation: (() => { data: any; error: any }) | null = null;

    const matching = () =>
      rows.filter(
        (row) =>
          Object.entries(filters).every(([col, val]) => row[col] === val) &&
          Object.entries(exclusions).every(([col, val]) => row[col] !== val),
      );

    const ordered = () => {
      const found = matching();
      return descending
        ? [...found].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        : found;
    };

    const builder: any = {};

    builder.select = () => builder;
    builder.eq = (col: string, val: any) => {
      filters[col] = val;
      return builder;
    };
    builder.neq = (col: string, val: any) => {
      exclusions[col] = val;
      return builder;
    };
    builder.order = (_col: string, opts?: { ascending?: boolean }) => {
      descending = opts?.ascending === false;
      return builder;
    };
    builder.limit = () => builder;
    builder.maybeSingle = async () => ({ data: ordered()[0] ?? null, error: null });
    builder.single = async () => {
      const found = ordered();
      return found.length === 1
        ? { data: found[0], error: null }
        : { data: null, error: { message: 'no single row' } };
    };

    builder.update = (payload: Row) => {
      operation = () => {
        matching().forEach((row) => Object.assign(row, payload));
        return { data: null, error: null };
      };
      return builder;
    };

    builder.insert = (payload: Row) => {
      operation = () => {
        rows.push({ id: `row-${nextId++}`, created_at: new Date().toISOString(), ...payload });
        return { data: null, error: null };
      };
      return builder;
    };

    builder.upsert = (_payload: Row, options?: { onConflict?: string }) => {
      upsertCalls.push({ table, onConflict: options?.onConflict });
      operation = () =>
        options?.onConflict && options.onConflict !== 'id'
          ? { data: null, error: NO_MATCHING_CONSTRAINT }
          : { data: null, error: null };
      return builder;
    };

    // `await supabase.from(...).update(...).eq(...)` resolves the builder
    // itself, so the pending write runs when it is awaited.
    builder.then = (resolve: (value: any) => void, reject?: (reason: any) => void) => {
      try {
        resolve(operation ? operation() : { data: null, error: null });
      } catch (err) {
        reject?.(err);
      }
    };

    return builder;
  });

  return { subscriptions, userSettings, upsertCalls };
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

/** Submit the receipt Apple returned for the sandbox Premium Monthly purchase. */
async function verifyPremiumMonthly() {
  const res = makeRes();
  await userController.verifyReceipt(
    {
      user: { id: USER_ID },
      body: {
        platform: 'ios',
        receipt: 'jws-receipt',
        planId: 'premium',
        billingInterval: 'monthly',
        productId: PREMIUM_MONTHLY,
        transactionId: 'tx-1',
      },
    } as any,
    res,
  );
  return res;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAppleConfigured.mockReturnValue(true);
  mockGetAppleTransaction.mockResolvedValue({
    ok: true,
    isActive: true,
    productId: PREMIUM_MONTHLY,
    originalTransactionId: 'orig-tx-1',
    expiryMs: FUTURE_EXPIRY,
    rawResponse: {},
  });
  delete process.env.STRICT_RECEIPT_VALIDATION;
});

describe('verifyReceipt writes the verified subscription', () => {
  it('records the purchase for a user with no subscription row yet', async () => {
    const db = fakeTables();

    const res = await verifyPremiumMonthly();

    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(db.subscriptions).toHaveLength(1);
    expect(db.subscriptions[0]).toEqual(
      expect.objectContaining({
        user_id: USER_ID,
        plan_id: 'premium',
        billing_interval: 'monthly',
        status: 'active',
        store_product_id: PREMIUM_MONTHLY,
        store_transaction_id: 'orig-tx-1',
      }),
    );
    expect(db.userSettings[0].plan_id).toBe('premium');
  });

  it('never asks the database for an ON CONFLICT it cannot satisfy', async () => {
    const db = fakeTables();

    const res = await verifyPremiumMonthly();

    expect(res.statusCode).toBe(200);
    expect(db.upsertCalls).toHaveLength(0);
  });

  it('is idempotent: the same transaction submitted twice leaves one row', async () => {
    const db = fakeTables();

    const first = await verifyPremiumMonthly();
    const second = await verifyPremiumMonthly();

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(db.subscriptions).toHaveLength(1);
    expect(db.subscriptions[0]).toEqual(
      expect.objectContaining({
        plan_id: 'premium',
        status: 'active',
        store_transaction_id: 'orig-tx-1',
      }),
    );
  });

  it('activates on the row the entitlement is read from, leaving older grants alone', async () => {
    // Production shape: a manual grant from May plus a later family grant, the
    // duplicate user_id rows that rule a unique constraint out. Reads take the
    // newest row, so that is the one a purchase has to land on.
    const db = fakeTables([
      { id: 'row-old', user_id: USER_ID, plan_id: 'premium', status: 'active', created_at: '2026-05-14T10:04:38.047Z' },
      { id: 'row-new', user_id: USER_ID, plan_id: 'family', status: 'active', created_at: '2026-08-18T12:05:57.346Z' },
    ]);

    const res = await verifyPremiumMonthly();

    expect(res.statusCode).toBe(200);
    expect(db.subscriptions).toHaveLength(2);
    expect(db.subscriptions.find((r) => r.id === 'row-new')).toEqual(
      expect.objectContaining({
        plan_id: 'premium',
        billing_interval: 'monthly',
        store_transaction_id: 'orig-tx-1',
      }),
    );
    expect(db.subscriptions.find((r) => r.id === 'row-old')).toEqual(
      expect.objectContaining({ plan_id: 'premium', created_at: '2026-05-14T10:04:38.047Z' }),
    );
    expect(db.subscriptions.find((r) => r.id === 'row-old')!.store_transaction_id).toBeUndefined();
  });

  it('reports the failure instead of claiming success when the write fails', async () => {
    fakeTables();
    mockFrom.mockImplementation((table: string) => {
      const builder: any = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.neq = () => builder;
      builder.order = () => builder;
      builder.limit = () => builder;
      builder.maybeSingle = async () => ({ data: null, error: null });
      builder.update = () => builder;
      builder.insert = () => builder;
      builder.then = (resolve: (value: any) => void) =>
        resolve(
          table === 'subscriptions'
            ? { data: null, error: { message: 'insert failed' } }
            : { data: null, error: null },
        );
      return builder;
    });

    const res = await verifyPremiumMonthly();

    expect(res.statusCode).toBe(500);
    expect(res.payload.success).toBe(false);
  });
});
