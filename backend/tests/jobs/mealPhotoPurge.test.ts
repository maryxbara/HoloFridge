jest.mock('../../src/config/supabase', () => ({ supabase: {} }));
jest.mock('../../src/jobs/queue', () => ({ enqueueJob: jest.fn(), registerWorker: jest.fn() }));

import { runMealPhotoPurge, MEAL_PHOTO_RETENTION_DAYS } from '../../src/jobs/mealPhotoPurge';

type Row = Record<string, any>;

function fakeDb(meals: Row[], removeError: unknown = null) {
  const removed: string[][] = [];
  let updated: string[] = [];
  const b = (table: string) => {
    let filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'update' = 'select';
    let limit = Infinity;
    const q: any = {
      select: () => q,
      not: (c: string) => (filters.push((r) => r[c] != null), q),
      lt: (c: string, v: string) => (filters.push((r) => r[c] < v), q),
      limit: (n: number) => ((limit = n), q),
      update: () => ((op = 'update'), q),
      in: (c: string, vs: string[]) => (filters.push((r) => vs.includes(r[c])), q),
      then: (ok: (v: any) => any) => {
        const rows = (table === 'meals' ? meals : []).filter((r) => filters.every((f) => f(r))).slice(0, limit);
        if (op === 'update') {
          updated = rows.map((r) => r.id);
          rows.forEach((r) => (r.photo_path = null));
          return Promise.resolve({ data: null, error: null }).then(ok);
        }
        return Promise.resolve({ data: rows, error: null }).then(ok);
      },
    };
    return q;
  };
  return {
    db: { from: b, storage: { from: () => ({ remove: async (paths: string[]) => (removed.push(paths), { error: removeError }) }) } },
    removed,
    updatedIds: () => updated,
  };
}

const NOW = new Date('2026-10-06T12:00:00Z');
const old = new Date(NOW.getTime() - (MEAL_PHOTO_RETENTION_DAYS + 1) * 86400000).toISOString();
const recent = new Date(NOW.getTime() - 5 * 86400000).toISOString();

describe('meal photo purge', () => {
  it('removes photos older than 30 days from storage and nulls photo_path, leaving recent ones', async () => {
    const meals = [
      { id: 'm1', photo_path: 'u/a.jpg', eaten_at: old },
      { id: 'm2', photo_path: 'u/b.jpg', eaten_at: recent },
      { id: 'm3', photo_path: null, eaten_at: old },
    ];
    const f = fakeDb(meals);
    const res = await runMealPhotoPurge({ supabase: f.db, now: () => NOW });
    expect(res).toEqual({ purged: 1, failed: 0 });
    expect(f.removed).toEqual([['u/a.jpg']]);
    expect(f.updatedIds()).toEqual(['m1']);
    expect(meals[1].photo_path).toBe('u/b.jpg');
  });

  it('keeps the paths when storage refuses so the next run retries', async () => {
    const meals = [{ id: 'm1', photo_path: 'u/a.jpg', eaten_at: old }];
    const f = fakeDb(meals, { message: 'nope' });
    const res = await runMealPhotoPurge({ supabase: f.db, now: () => NOW });
    expect(res).toEqual({ purged: 0, failed: 1 });
    expect(meals[0].photo_path).toBe('u/a.jpg');
  });
});
