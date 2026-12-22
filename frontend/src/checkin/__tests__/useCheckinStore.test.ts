/**
 * Check-in writes: one row per evening with a stable idempotency key, the
 * first answer stays (a second tap writes nothing), and when another device
 * answered first its answer is the one shown.
 */

type Row = Record<string, any>;
const mockDb: { holo_checkins: Row[] } = { holo_checkins: [] };
const mockUpserts: { row: Row; opts: Row }[] = [];
const mockFail = { upsert: false };

jest.mock('@/services/supabase', () => {
  const query = () => {
    const filters: ((r: Row) => boolean)[] = [];
    let single = false;
    const run = () => {
      const found = mockDb.holo_checkins.filter((r) => filters.every((f) => f(r))).map((r) => ({ day: r.day, outcome: r.outcome }));
      return { data: single ? found[0] ?? null : found, error: null };
    };
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
      gte: (k: string, v: string) => (filters.push((r) => r[k] >= v), b),
      maybeSingle: () => ((single = true), b),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve().then(run).then(res, rej),
      upsert: async (row: Row, opts: Row) => {
        mockUpserts.push({ row, opts });
        if (mockFail.upsert) return { error: { message: 'offline' } };
        if (!mockDb.holo_checkins.some((r) => r.user_id === row.user_id && r.day === row.day)) mockDb.holo_checkins.push(row);
        return { error: null };
      },
    };
    return b;
  };
  return { supabase: { from: () => query() } };
});

import { answeredOn, checkinIdempotencyKey, useCheckinStore } from '../useCheckinStore';

const DAY = '2026-11-04';

beforeEach(() => {
  // The store loads only recent days: the clock stays the day after DAY, with only Date faked.
  jest.useFakeTimers({ now: new Date(2026, 10, 5, 12), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'hrtime', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'] });
  mockDb.holo_checkins = [];
  mockUpserts.length = 0;
  mockFail.upsert = false;
  useCheckinStore.getState().reset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('writes one row per evening with a stable idempotency key', async () => {
  const row = await useCheckinStore.getState().record('u1', DAY, 'cooked');
  expect(row).toEqual({ day: DAY, outcome: 'cooked' });
  expect(mockUpserts).toEqual([
    {
      row: { user_id: 'u1', day: DAY, outcome: 'cooked', idempotency_key: 'checkin:2026-11-04' },
      opts: { onConflict: 'user_id,day', ignoreDuplicates: true },
    },
  ]);
  expect(checkinIdempotencyKey(DAY)).toBe('checkin:2026-11-04');
  expect(answeredOn(useCheckinStore.getState(), DAY)).toBe(true);
});

it('keeps the first answer: a second tap writes nothing', async () => {
  await useCheckinStore.getState().record('u1', DAY, 'cooked');
  const second = await useCheckinStore.getState().record('u1', DAY, 'skipped');
  expect(second.outcome).toBe('cooked');
  expect(mockUpserts).toHaveLength(1);
  expect(mockDb.holo_checkins).toHaveLength(1);
});

it('shows the answer another device saved first', async () => {
  mockDb.holo_checkins.push({ user_id: 'u1', day: DAY, outcome: 'ate_out' });
  const row = await useCheckinStore.getState().record('u1', DAY, 'cooked');
  expect(row.outcome).toBe('ate_out');
  expect(useCheckinStore.getState().rows).toEqual([{ day: DAY, outcome: 'ate_out' }]);
});

it('a failed write keeps the tap on the device, and a reload keeps it until the server has it', async () => {
  mockFail.upsert = true;
  await useCheckinStore.getState().record('u1', DAY, 'skipped');
  await useCheckinStore.getState().load('u1', true);
  expect(useCheckinStore.getState().rows).toEqual([{ day: DAY, outcome: 'skipped' }]);
});

it('loads only the signed-in account and drops another account on switch', async () => {
  mockDb.holo_checkins.push({ user_id: 'u1', day: DAY, outcome: 'cooked' }, { user_id: 'u2', day: DAY, outcome: 'skipped' });
  await useCheckinStore.getState().load('u2', true);
  expect(useCheckinStore.getState().rows).toEqual([{ day: DAY, outcome: 'skipped' }]);
  await useCheckinStore.getState().load('u1');
  expect(useCheckinStore.getState().rows).toEqual([{ day: DAY, outcome: 'cooked' }]);
});
