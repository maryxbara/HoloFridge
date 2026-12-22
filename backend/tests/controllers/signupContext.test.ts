/**
 * POST /api/users/signup-context records the platform and the device region of
 * a new account — only into empty columns, only for an account that was just
 * created, and only values that are what they claim to be.
 */

type Row = Record<string, any>;

jest.mock('../../src/config/supabase', () => {
  const state: { rows: Row[]; missingColumns: string[] } = { rows: [], missingColumns: [] };
  const from = jest.fn(() => {
    const tests: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let one = false;
    const run = () => {
      if (patch) {
        const missing = Object.keys(patch).find((c) => state.missingColumns.includes(c));
        if (missing) return { data: null, error: { code: 'PGRST204', message: `Could not find the '${missing}' column` } };
        const matched = state.rows.filter((r) => tests.every((t) => t(r)));
        matched.forEach((r) => Object.assign(r, patch));
        return { data: matched.map((r) => ({ user_id: r.user_id })), error: null };
      }
      const matched = state.rows.filter((r) => tests.every((t) => t(r)));
      return one ? { data: matched[0] ?? null, error: null } : { data: matched, error: null };
    };
    const q: any = {
      select: () => q,
      update: (p: Row) => { patch = p; return q; },
      eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
      is: (c: string, v: null) => { tests.push((r) => (r[c] ?? null) === v); return q; },
      maybeSingle: () => { one = true; return q; },
      then: (ok: (v: any) => any, fail?: (e: unknown) => any) => Promise.resolve().then(run).then(ok, fail),
    };
    return q;
  });
  return { __state: state, supabase: { from } };
});

import { userController, SIGNUP_CONTEXT_WINDOW_MS } from '../../src/controllers/userController';

const { __state: state } = jest.requireMock('../../src/config/supabase') as {
  __state: { rows: Row[]; missingColumns: string[] };
};

const USER = 'user-1';

function seed(row: Row) {
  state.rows = [{ user_id: USER, signup_platform: null, country: null, ...row }];
  state.missingColumns = [];
}

async function post(body: Record<string, unknown>) {
  const res: any = { statusCode: 200 };
  res.status = jest.fn((c: number) => { res.statusCode = c; return res; });
  res.json = jest.fn((p: unknown) => { res.payload = p; return res; });
  await userController.recordSignupContext({ user: { id: USER }, body } as any, res);
  return res;
}

const justNow = () => new Date(Date.now() - 60_000).toISOString();

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it('a new account: records platform and country', async () => {
  seed({ created_at: justNow() });

  const res = await post({ platform: 'ios', country: 'UA' });

  expect(res.payload).toEqual({ success: true, data: { recorded: ['signup_platform', 'country'] } });
  expect(state.rows[0]).toEqual(expect.objectContaining({ signup_platform: 'ios', country: 'UA' }));
});

it('never overwrites a value already there', async () => {
  seed({ created_at: justNow(), signup_platform: 'android', country: 'LT' });

  const res = await post({ platform: 'ios', country: 'UA' });

  expect(res.payload.data.recorded).toEqual([]);
  expect(state.rows[0]).toEqual(expect.objectContaining({ signup_platform: 'android', country: 'LT' }));
});

it('an account older than the sign-up window is left alone (no backfill on login)', async () => {
  seed({ created_at: new Date(Date.now() - SIGNUP_CONTEXT_WINDOW_MS - 60_000).toISOString() });

  const res = await post({ platform: 'ios', country: 'UA' });

  expect(res.payload.data.recorded).toEqual([]);
  expect(state.rows[0]).toEqual(expect.objectContaining({ signup_platform: null, country: null }));
});

it('drops values that are not a platform or a two-letter region, instead of guessing', async () => {
  seed({ created_at: justNow() });

  const res = await post({ platform: 'web', country: 'Ukraine' });

  expect(res.payload.data.recorded).toEqual([]);
  expect(state.rows[0]).toEqual(expect.objectContaining({ signup_platform: null, country: null }));
});

it('a missing region records the platform only', async () => {
  seed({ created_at: justNow() });

  const res = await post({ platform: 'android' });

  expect(res.payload.data.recorded).toEqual(['signup_platform']);
  expect(state.rows[0].country).toBeNull();
});

it('a lower-case region code is stored upper-case', async () => {
  seed({ created_at: justNow() });

  await post({ platform: 'ios', country: 'de' });

  expect(state.rows[0].country).toBe('DE');
});

it('before the migration is applied, country is still recorded and the request succeeds', async () => {
  seed({ created_at: justNow() });
  state.missingColumns = ['signup_platform'];

  const res = await post({ platform: 'ios', country: 'UA' });

  expect(res.statusCode).toBe(200);
  expect(res.payload.data.recorded).toEqual(['country']);
});
