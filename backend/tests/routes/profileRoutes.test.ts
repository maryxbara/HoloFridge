import express from 'express';
import request from 'supertest';
import { createProfileRoutes, daysInRhythm, EXPORT_TABLES } from '../../src/routes/profileRoutes';

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

const NOW = new Date('2026-10-06T08:00:00Z'); // 10:00 in UTC+2

describe('daysInRhythm', () => {
  const d = (s: string) => s;
  it('counts consecutive local days ending today or yesterday', () => {
    expect(daysInRhythm([], NOW, 120)).toBe(0);
    expect(daysInRhythm([d('2026-10-06T06:00:00Z')], NOW, 120)).toBe(1);
    expect(daysInRhythm([d('2026-10-05T18:00:00Z'), d('2026-10-04T18:00:00Z')], NOW, 120)).toBe(2); // yesterday + before, today not over
    expect(daysInRhythm([d('2026-10-03T18:00:00Z')], NOW, 120)).toBe(0); // gap of two days
    expect(daysInRhythm([d('2026-10-06T06:00:00Z'), d('2026-10-05T06:00:00Z'), d('2026-10-03T06:00:00Z')], NOW, 120)).toBe(2);
  });
  it('uses the local day, not UTC', () => {
    // 23:30 UTC on the 5th is already the 6th in UTC+2.
    expect(daysInRhythm(['2026-10-05T23:30:00Z'], NOW, 120)).toBe(1);
    expect(daysInRhythm(['2026-10-05T23:30:00Z'], NOW, 0)).toBe(1); // yesterday in UTC
  });
});

function fakeDb(rows: Record<string, any[]>, failing: string[] = []) {
  const builder = (table: string, opts?: any) => {
    const b: any = {
      _eq: {},
      eq(col: string, v: any) { b._eq[col] = v; return b; },
      gte: () => b, order: () => b, limit: () => b,
      then(resolve: any) {
        if (failing.includes(table)) return resolve({ data: null, error: { code: '42P01' }, count: null });
        const data = (rows[table] ?? []).filter((r) => Object.entries(b._eq).every(([k, v]) => r[k] === v));
        if (opts?.head) return resolve({ data: null, error: null, count: data.length });
        return resolve({ data, error: null, count: data.length });
      },
    };
    return b;
  };
  return { from: (table: string) => ({ select: (_c: string, opts?: any) => builder(table, opts) }) };
}

function app(db: any) {
  const a = express();
  a.use((req: any, _res, next) => { req.user = { id: req.header('x-user') }; next(); });
  a.use('/api/profile', createProfileRoutes({ supabase: db, now: () => NOW }));
  return a;
}

describe('GET /api/profile/plan-stats', () => {
  it('returns the count and the streak for the caller only', async () => {
    const db = fakeDb({ meals: [
      { user_id: 'u1', eaten_at: '2026-10-06T06:00:00Z' }, { user_id: 'u1', eaten_at: '2026-10-05T06:00:00Z' },
      { user_id: 'u2', eaten_at: '2026-10-06T06:00:00Z' },
    ] });
    const res = await request(app(db)).get('/api/profile/plan-stats?tz=120').set('x-user', 'u1');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ meals_logged: 2, days_in_rhythm: 2 });
  });
});

describe('GET /api/profile/export', () => {
  it('exports only the caller rows, skips missing tables, carries no health values', async () => {
    const db = fakeDb({ user_settings: [{ user_id: 'u1', health_connected: true }, { user_id: 'u2' }], meals: [{ user_id: 'u1', kcal: 500 }] }, ['stock_events']);
    const res = await request(app(db)).get('/api/profile/export').set('x-user', 'u1');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.user_id).toBe('u1');
    expect(res.body.data.tables.user_settings).toEqual([{ user_id: 'u1', health_connected: true }]);
    expect(res.body.data.tables.meals).toEqual([{ user_id: 'u1', kcal: 500 }]);
    expect(res.body.data.skipped).toEqual(['stock_events']);
    expect(Object.keys(res.body.data.tables)).toHaveLength(EXPORT_TABLES.length - 1);
    expect(JSON.stringify(res.body)).not.toMatch(/steps|active_kcal|workout/);
  });

  it('includes Rescue outcomes and evening check-ins, the caller rows only', async () => {
    const db = fakeDb({
      rescue_outcomes: [{ user_id: 'u1', outcome: 'cooked' }, { user_id: 'u2', outcome: 'wasted' }],
      holo_checkins: [{ user_id: 'u1', day: '2026-11-04', outcome: 'ate_out' }, { user_id: 'u2', day: '2026-11-04', outcome: 'cooked' }],
    });
    const res = await request(app(db)).get('/api/profile/export').set('x-user', 'u1');
    expect(res.body.data.tables.rescue_outcomes).toEqual([{ user_id: 'u1', outcome: 'cooked' }]);
    expect(res.body.data.tables.holo_checkins).toEqual([{ user_id: 'u1', day: '2026-11-04', outcome: 'ate_out' }]);
  });

  it('includes the Academy tables and saved Holo tips, the caller rows only', async () => {
    const tables = ['holo_tip_saves', 'academy_progress', 'academy_node_completions', 'academy_answers', 'academy_atlas', 'academy_gifts'];
    expect(EXPORT_TABLES.map((t) => t.table)).toEqual(expect.arrayContaining(tables));
    const db = fakeDb(Object.fromEntries(tables.map((t) => [t, [{ user_id: 'u1', t }, { user_id: 'u2', t }]])));
    const res = await request(app(db)).get('/api/profile/export').set('x-user', 'u1');
    for (const t of tables) expect(res.body.data.tables[t]).toEqual([{ user_id: 'u1', t }]);
  });
});
