/**
 * Stale subscription reconcile: rows still active or past_due a day after their
 * period ended are checked against the store and brought in line with it.
 *
 * The production case this was written for: one sandbox Apple transaction held
 * by six accounts, so every notification for it was dropped as unattributable
 * and all six rows stayed `active` for weeks after Apple expired it.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/config/redis', () => ({
  acquireLock: jest.fn(),
}));

jest.mock('../../src/services/appleAppStoreApi', () => ({
  APPLE_SUBSCRIPTION_STATUS: { ACTIVE: 1, EXPIRED: 2, BILLING_RETRY: 3, BILLING_GRACE_PERIOD: 4, REVOKED: 5 },
  getAppleSubscriptionStatus: jest.fn(),
}));

jest.mock('../../src/services/googlePlayApi', () => ({
  getSubscriptionV2: jest.fn(),
}));

import { supabase } from '../../src/config/supabase';
import { getAppleSubscriptionStatus } from '../../src/services/appleAppStoreApi';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';
import { RECONCILE_BATCH_LIMIT, runSubscriptionReconcile } from '../../src/jobs/subscriptionReconcile';
import { UNLIMITED_PLAN_USER_IDS } from '../../src/utils/userTier';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const mockFrom = supabase.from as jest.Mock;
const mockApple = getAppleSubscriptionStatus as jest.Mock;
const mockGoogle = getSubscriptionV2 as jest.Mock;

const DAY = 86400000;
const NOW = new Date('2026-10-26T10:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const ahead = (days: number) => NOW.getTime() + days * DAY;
const APPLE_TX = '2000000123456789';
const GOOGLE_TOKEN = 'abcdefghij.AO-J1Oz-purchase-token';
const PREMIUM_YEARLY = 'com.holofridge.app.premium.yearly';
const STANDARD_MONTHLY = 'com.holofridge.app.standard.monthly';

let db: ReturnType<typeof fakeSubscriptionDb>;

function row(id: string, userId: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    user_id: userId,
    plan_id: 'premium',
    billing_interval: 'yearly',
    status: 'active',
    store_product_id: PREMIUM_YEARLY,
    store_transaction_id: APPLE_TX,
    current_period_end: ago(13),
    ...overrides,
  };
}

function seed(rows: Array<Record<string, any>>) {
  db = fakeSubscriptionDb({
    subscriptions: rows,
    user_settings: rows.map((r) => ({ user_id: r.user_id, plan_id: r.plan_id })),
  });
  mockFrom.mockImplementation(db.from);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Apple', () => {
  it('store expired: the row expires and the account drops to free', async () => {
    seed([row('sub-1', 'user-1')]);
    mockApple.mockResolvedValue({ ok: true, status: 2 });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(mockApple).toHaveBeenCalledWith(APPLE_TX);
    expect(decision).toEqual(expect.objectContaining({ action: 'expire', storeState: 'expired', downgradesToFree: true, applied: true }));
    expect(db.subscription('sub-1')!.status).toBe('expired');
    expect(db.planOf('user-1')).toBe('free');
  });

  it('store active: the period moves on and the plan follows the product being billed', async () => {
    seed([row('sub-1', 'user-1')]);
    mockApple.mockResolvedValue({ ok: true, status: 1, productId: STANDARD_MONTHLY, expiryMs: ahead(20) });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision).toEqual(expect.objectContaining({ action: 'renew', planId: 'standard', downgradesToFree: false, applied: true }));
    expect(db.subscription('sub-1')).toEqual(
      expect.objectContaining({
        status: 'active',
        plan_id: 'standard',
        billing_interval: 'monthly',
        store_product_id: STANDARD_MONTHLY,
        current_period_end: new Date(ahead(20)).toISOString(),
      }),
    );
    expect(db.planOf('user-1')).toBe('standard');
  });

  it('store has no such subscription: expired like an EXPIRED notification', async () => {
    seed([row('sub-1', 'user-1')]);
    mockApple.mockResolvedValue({ ok: false, notFound: true, error: 'Apple API 404' });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision.action).toBe('expire');
    expect(db.subscription('sub-1')!.status).toBe('expired');
    expect(db.planOf('user-1')).toBe('free');
  });

  it('store unavailable: nothing changes, and the row is tried again next run', async () => {
    seed([row('sub-1', 'user-1')]);
    mockApple.mockResolvedValue({ ok: false, notFound: false, error: 'Apple API 503' });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision.action).toBe('skip');
    expect(db.writes).toHaveLength(0);
  });

  it('billing retry without grace: past_due, and the ended period means no access', async () => {
    seed([row('sub-1', 'user-1')]);
    mockApple.mockResolvedValue({ ok: true, status: 3 });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision).toEqual(expect.objectContaining({ action: 'past_due', downgradesToFree: true }));
    expect(db.subscription('sub-1')).toEqual(expect.objectContaining({ status: 'past_due', current_period_end: ago(13) }));
    expect(db.planOf('user-1')).toBe('free');
  });
});

describe('Google', () => {
  beforeEach(() => seed([row('sub-g', 'user-g', { store_transaction_id: GOOGLE_TOKEN, plan_id: 'standard' })]));

  it('store expired: the row expires and the account drops to free', async () => {
    mockGoogle.mockResolvedValue({ ok: true, isActive: false, state: 'SUBSCRIPTION_STATE_EXPIRED', expiryMs: Date.parse(ago(13)) });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(mockGoogle).toHaveBeenCalledWith(GOOGLE_TOKEN);
    expect(decision).toEqual(expect.objectContaining({ store: 'google', action: 'expire' }));
    expect(db.subscription('sub-g')!.status).toBe('expired');
    expect(db.planOf('user-g')).toBe('free');
  });

  it('store active: the period and the plan follow Google', async () => {
    mockGoogle.mockResolvedValue({ ok: true, isActive: true, state: 'SUBSCRIPTION_STATE_ACTIVE', productId: PREMIUM_YEARLY, expiryMs: ahead(300) });

    await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(db.subscription('sub-g')).toEqual(
      expect.objectContaining({ status: 'active', plan_id: 'premium', current_period_end: new Date(ahead(300)).toISOString() }),
    );
    expect(db.planOf('user-g')).toBe('premium');
  });

  it('purchase token not found: expired', async () => {
    mockGoogle.mockResolvedValue({ ok: false, isActive: false, notFound: true, error: 'Google API 410' });

    await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(db.subscription('sub-g')!.status).toBe('expired');
    expect(db.planOf('user-g')).toBe('free');
  });
});

describe('report only', () => {
  it('logs the same decisions and writes nothing', async () => {
    seed([row('sub-1', 'user-1'), row('sub-2', 'user-2', { store_transaction_id: '2000000999' })]);
    mockApple.mockImplementation(async (tx: string) =>
      tx === APPLE_TX ? { ok: true, status: 2 } : { ok: true, status: 1, productId: PREMIUM_YEARLY, expiryMs: ahead(30) },
    );

    const decisions = await runSubscriptionReconcile({ apply: false, now: NOW });

    expect(decisions.map((d) => [d.subscriptionId, d.action, d.downgradesToFree, d.applied])).toEqual([
      ['sub-1', 'expire', true, false],
      ['sub-2', 'renew', false, false],
    ]);
    expect(db.writes).toHaveLength(0);
    expect(db.planOf('user-1')).toBe('premium');
  });
});

describe('scope', () => {
  it('never downgrades an account on the unlimited allow-list', async () => {
    const comp = UNLIMITED_PLAN_USER_IDS[0];
    seed([row('sub-comp', comp)]);
    mockApple.mockResolvedValue({ ok: true, status: 2 });

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision).toEqual(expect.objectContaining({ action: 'skip', downgradesToFree: false }));
    expect(db.writes).toHaveLength(0);
    expect(db.planOf(comp)).toBe('premium');
  });

  it('only picks rows still active or past_due more than a day after the period ended', async () => {
    seed([
      row('stale', 'user-1'),
      row('stale-past-due', 'user-2', { status: 'past_due', current_period_end: ago(2) }),
      row('ended-hours-ago', 'user-3', { current_period_end: new Date(NOW.getTime() - 12 * 3600000).toISOString() }),
      row('running', 'user-4', { current_period_end: new Date(ahead(5)).toISOString() }),
      row('already-expired', 'user-5', { status: 'expired' }),
    ]);
    mockApple.mockResolvedValue({ ok: true, status: 2 });

    const decisions = await runSubscriptionReconcile({ apply: false, now: NOW });

    expect(decisions.map((d) => d.subscriptionId).sort()).toEqual(['stale', 'stale-past-due']);
  });

  it(`handles at most ${RECONCILE_BATCH_LIMIT} rows per run`, async () => {
    seed(Array.from({ length: RECONCILE_BATCH_LIMIT + 10 }, (_, i) => row(`sub-${i}`, `user-${i}`, { store_transaction_id: `${2000000000 + i}` })));
    mockApple.mockResolvedValue({ ok: false, error: 'Apple API 503' });

    const decisions = await runSubscriptionReconcile({ apply: false, now: NOW });

    expect(decisions).toHaveLength(RECONCILE_BATCH_LIMIT);
  });

  it('asks the store once for rows that share a transaction', async () => {
    seed(['a', 'b', 'c', 'd', 'e', 'f'].map((s) => row(`sub-${s}`, `user-${s}`)));
    mockApple.mockResolvedValue({ ok: true, status: 2 });

    const decisions = await runSubscriptionReconcile({ apply: false, now: NOW });

    expect(decisions).toHaveLength(6);
    expect(mockApple).toHaveBeenCalledTimes(1);
  });

  it('leaves a row whose transaction neither store can look up', async () => {
    seed([row('sub-jws', 'user-1', { store_transaction_id: 'eyJhbGciOiJFUzI1NiJ9.eyJ0eCI6MX0.sig' })]);

    const [decision] = await runSubscriptionReconcile({ apply: true, now: NOW });

    expect(decision).toEqual(expect.objectContaining({ store: 'unknown', action: 'skip' }));
    expect(mockApple).not.toHaveBeenCalled();
    expect(mockGoogle).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });
});
