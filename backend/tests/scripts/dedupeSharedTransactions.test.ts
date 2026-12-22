/**
 * One store transaction, one account: rows written before verifyReceipt checked
 * ownership are settled by keeping the most recently updated row and ending
 * every other one. Report-only unless --apply; nothing is written in a report.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { supabase } from '../../src/config/supabase';
import { runSharedTransactionDedupe } from '../../src/services/sharedTransactionDedupe';
import { UNLIMITED_PLAN_USER_IDS } from '../../src/utils/userTier';
import { fakeSubscriptionDb } from '../helpers/fakeSubscriptionDb';

const TX = '2000001224497381';
const COMP = UNLIMITED_PLAN_USER_IDS[0];
const NOW = new Date('2026-10-26T12:00:00.000Z');
const FUTURE = '2026-12-01T00:00:00.000Z';

let db: ReturnType<typeof fakeSubscriptionDb>;

function seed(subscriptions: Record<string, unknown>[], plans: Record<string, string>) {
  db = fakeSubscriptionDb({
    subscriptions,
    user_settings: Object.entries(plans).map(([user_id, plan_id]) => ({ user_id, plan_id })),
  });
  (supabase.from as jest.Mock).mockImplementation(db.from);
}

const row = (id: string, user_id: string, updated_at: string, extra: Record<string, unknown> = {}) => ({
  id,
  user_id,
  plan_id: 'premium',
  status: 'active',
  store_transaction_id: TX,
  current_period_end: FUTURE,
  created_at: '2026-10-01T00:00:00.000Z',
  updated_at,
  ...extra,
});

/** The six test accounts holding one sandbox transaction, plus an unrelated subscriber. */
function seedSixHolders() {
  seed(
    [
      row('s1', 'u1', '2026-10-20T00:00:00.000Z'),
      row('s2', 'u2', '2026-10-25T00:00:00.000Z'),
      row('s3', 'u3', '2026-10-21T00:00:00.000Z'),
      row('s4', 'u4', '2026-10-22T00:00:00.000Z', { status: 'expired' }),
      row('s5', 'u5', '2026-10-23T00:00:00.000Z'),
      row('s6', COMP, '2026-10-24T00:00:00.000Z'),
      row('solo', 'u9', '2026-10-24T00:00:00.000Z', { store_transaction_id: '2000000555555555' }),
    ],
    { u1: 'premium', u2: 'premium', u3: 'premium', u4: 'premium', u5: 'premium', [COMP]: 'premium', u9: 'premium' },
  );
}

beforeEach(() => jest.clearAllMocks());

describe('report only (default)', () => {
  it('prints a decision for every row of a shared transaction and writes nothing', async () => {
    seedSixHolders();

    const decisions = await runSharedTransactionDedupe({ apply: false, now: NOW });

    expect(decisions.map((d) => [d.subscriptionId, d.action, d.plan])).toEqual([
      ['s2', 'keep', null],
      ['s6', 'expire', 'kept_allow_list'],
      ['s5', 'expire', 'to_free'],
      ['s4', 'expire', 'to_free'],
      ['s3', 'expire', 'to_free'],
      ['s1', 'expire', 'to_free'],
    ]);
    expect(decisions.every((d) => !d.applied)).toBe(true);
    expect(decisions.some((d) => d.subscriptionId === 'solo')).toBe(false);
    expect(db.writes).toHaveLength(0);
    expect(db.tables.subscriptions.filter((r) => r.status === 'active')).toHaveLength(6);
  });

  it('does not print a long purchase token in full', async () => {
    const token = 'a'.repeat(40) + 'tail';
    seed(
      [row('a', 'u1', '2026-10-20T00:00:00.000Z', { store_transaction_id: token }), row('b', 'u2', '2026-10-21T00:00:00.000Z', { store_transaction_id: token })],
      { u1: 'premium', u2: 'premium' },
    );

    const decisions = await runSharedTransactionDedupe({ apply: false, now: NOW });

    expect(decisions[0].transaction).toBe('aaaaaaaa…tail');
  });
});

describe('the script', () => {
  afterEach(() => jest.restoreAllMocks());

  it('without --apply prints every decision and writes nothing', async () => {
    seedSixHolders();
    const lines: string[] = [];
    jest.spyOn(console, 'log').mockImplementation((msg?: unknown) => { lines.push(String(msg)); });
    const exited = new Promise<number | undefined>((resolve) => {
      jest.spyOn(process, 'exit').mockImplementation(((code?: number) => {
        resolve(code);
        return undefined as never;
      }) as typeof process.exit);
    });

    jest.isolateModules(() => {
      require('../../src/scripts/dedupeSharedTransactions');
    });

    expect(await exited).toBe(0);
    const out = lines.join('\n');
    expect(out).toContain('report only');
    expect(out).toMatch(/keep\s+s2 user=u2/);
    for (const id of ['s1', 's3', 's4', 's5']) expect(out).toMatch(new RegExp(`· expire ${id} .*→ account drops to free`));
    expect(out).toMatch(/· expire s6 .*plan kept: unlimited allow-list/);
    expect(out).toContain('1 shared transaction(s), 5 row(s) to expire, nothing written');
    expect(db.writes).toHaveLength(0);
  });
});

describe('--apply', () => {
  it('keeps the most recently updated row; the rest are expired and their accounts drop to free', async () => {
    seedSixHolders();

    const decisions = await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(db.subscription('s2')!.status).toBe('active');
    for (const id of ['s1', 's3', 's4', 's5', 's6']) expect(db.subscription(id)!.status).toBe('expired');
    expect(db.planOf('u2')).toBe('premium');
    for (const u of ['u1', 'u3', 'u4', 'u5']) expect(db.planOf(u)).toBe('free');
    expect(decisions.filter((d) => d.action === 'expire').every((d) => d.applied)).toBe(true);
  });

  it('never downgrades the unlimited allow-list', async () => {
    seedSixHolders();

    await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(db.subscription('s6')!.status).toBe('expired');
    expect(db.planOf(COMP)).toBe('premium');
  });

  it('leaves unrelated subscriptions alone', async () => {
    seedSixHolders();

    await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(db.subscription('solo')!.status).toBe('active');
    expect(db.planOf('u9')).toBe('premium');
  });

  it('keeps the plan of an account that still holds another current subscription', async () => {
    seed(
      [
        row('keep', 'u1', '2026-10-25T00:00:00.000Z'),
        row('lose', 'u2', '2026-10-20T00:00:00.000Z'),
        row('own', 'u2', '2026-10-10T00:00:00.000Z', { store_transaction_id: '2000000777777777', plan_id: 'standard' }),
      ],
      { u1: 'premium', u2: 'standard' },
    );

    const decisions = await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(decisions.find((d) => d.subscriptionId === 'lose')!.plan).toBe('kept_other_current_subscription');
    expect(db.subscription('lose')!.status).toBe('expired');
    expect(db.planOf('u2')).toBe('standard');
  });

  it('a second row of the keeping account is expired without touching that account’s plan', async () => {
    seed(
      [
        row('newest', 'u1', '2026-10-25T00:00:00.000Z'),
        row('older-same-user', 'u1', '2026-10-15T00:00:00.000Z'),
        row('other', 'u2', '2026-10-20T00:00:00.000Z'),
      ],
      { u1: 'premium', u2: 'premium' },
    );

    const decisions = await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(decisions.find((d) => d.subscriptionId === 'older-same-user')!.plan).toBe('kept_keeper_account');
    expect(db.planOf('u1')).toBe('premium');
    expect(db.planOf('u2')).toBe('free');
  });

  it('a transaction held twice by one account only is not shared', async () => {
    seed(
      [row('a', 'u1', '2026-10-25T00:00:00.000Z'), row('b', 'u1', '2026-10-20T00:00:00.000Z')],
      { u1: 'premium' },
    );

    const decisions = await runSharedTransactionDedupe({ apply: true, now: NOW });

    expect(decisions).toEqual([]);
    expect(db.writes).toHaveLength(0);
  });

  it('reads every page of subscriptions', async () => {
    const filler = Array.from({ length: 1200 }, (_, i) =>
      row(`f${String(i).padStart(4, '0')}`, `filler-${i}`, '2026-10-01T00:00:00.000Z', { store_transaction_id: `tx-${i}` }),
    );
    seed(
      [...filler, row('z-keep', 'u1', '2026-10-25T00:00:00.000Z'), row('z-lose', 'u2', '2026-10-20T00:00:00.000Z')],
      { u1: 'premium', u2: 'premium' },
    );

    const decisions = await runSharedTransactionDedupe({ apply: false, now: NOW });

    expect(decisions.map((d) => d.subscriptionId)).toEqual(['z-keep', 'z-lose']);
  });
});
