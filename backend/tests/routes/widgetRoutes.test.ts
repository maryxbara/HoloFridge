/**
 * /api/widgets: seeding from widget_defaults per tier on first read, phase
 * filtering, layout validation, the entitlement rule on PUT (enabling a widget
 * above the tier is refused; a stored now-locked widget may stay), and that a
 * PUT replaces the layout.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = { user_widgets: [], widget_defaults: [] };

function builder(table: string) {
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'upsert' | 'delete' = 'select';
  let payload: Row[] = [];
  let ignoreDuplicates = false;
  const run = () => {
    const rows = tables[table];
    if (op === 'select') return { data: rows.filter((r) => filters.every((f) => f(r))).sort((a, b) => a.position - b.position), error: null };
    if (op === 'upsert') {
      for (const row of payload) {
        const idx = rows.findIndex((r) => r.user_id === row.user_id && r.widget_key === row.widget_key);
        if (idx >= 0) {
          if (!ignoreDuplicates) rows[idx] = { ...rows[idx], ...row };
        } else rows.push({ ...row });
      }
      return { data: null, error: null };
    }
    const keep = rows.filter((r) => !filters.every((f) => f(r)));
    rows.splice(0, rows.length, ...keep);
    return { data: null, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    order: () => b,
    upsert: (rows: Row | Row[], opts?: { ignoreDuplicates?: boolean }) => ((op = 'upsert'), (payload = Array.isArray(rows) ? rows : [rows]), (ignoreDuplicates = !!opts?.ignoreDuplicates), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { widgetRoutes } from '../../src/routes/widgetRoutes';

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/widgets', widgetRoutes);
  return app;
}

const DEFAULTS = [
  { tier: 'free', widget_key: 'fridge', position: 0, size: 'large' },
  { tier: 'free', widget_key: 'shopping', position: 1, size: 'small' },
  // 20261012120000: Free seeds the same rows as Standard (Kcal included; its tap gates in the app).
  { tier: 'free', widget_key: 'kcal', position: 2, size: 'small' },
  { tier: 'standard', widget_key: 'fridge', position: 0, size: 'large' },
  { tier: 'standard', widget_key: 'shopping', position: 1, size: 'small' },
  { tier: 'standard', widget_key: 'kcal', position: 2, size: 'small' },
  // 20261012105500: Fridge leads on Premium too (was Kcal large at 0).
  { tier: 'premium', widget_key: 'fridge', position: 0, size: 'large' },
  { tier: 'premium', widget_key: 'kcal', position: 1, size: 'small' },
  { tier: 'premium', widget_key: 'activity', position: 2, size: 'small' },
  { tier: 'premium', widget_key: 'recipes', position: 3, size: 'small' },
  { tier: 'premium', widget_key: 'shopping', position: 4, size: 'small' },
  // S15: meal_plan is phase 1 now and seeds for Premium; a phase-2 default (water) must never leak.
  { tier: 'premium', widget_key: 'meal_plan', position: 5, size: 'large' },
  { tier: 'premium', widget_key: 'water', position: 6, size: 'small' },
];

beforeEach(() => {
  jest.clearAllMocks();
  tables.user_widgets = [];
  tables.widget_defaults = DEFAULTS.map((d) => ({ ...d }));
  mockGetUserPlan.mockResolvedValue('standard');
});

describe('GET /api/widgets', () => {
  it('401 signed out', async () => {
    await request(appAs(null)).get('/api/widgets').expect(401);
  });

  it('seeds the tier defaults on first call and returns them in order (Standard has Kcal, D1)', async () => {
    const res = await request(appAs('u1')).get('/api/widgets').expect(200);
    expect(res.body.data.tier).toBe('standard');
    expect(res.body.data.widgets).toEqual([
      { widget_key: 'fridge', position: 0, enabled: true, size: 'large' },
      { widget_key: 'shopping', position: 1, enabled: true, size: 'small' },
      { widget_key: 'kcal', position: 2, enabled: true, size: 'small' },
    ]);
    expect(tables.user_widgets).toHaveLength(3);
  });

  it('Free seeds the same widgets as Standard; Premium gets six and no phase-2 placeholder', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    const free = await request(appAs('f')).get('/api/widgets').expect(200);
    expect(free.body.data.widgets.map((w: any) => w.widget_key)).toEqual(['fridge', 'shopping', 'kcal']);

    mockGetUserPlan.mockResolvedValue('premium');
    const premium = await request(appAs('p')).get('/api/widgets').expect(200);
    expect(premium.body.data.widgets.map((w: any) => w.widget_key)).toEqual(['fridge', 'kcal', 'activity', 'recipes', 'shopping', 'meal_plan']);
  });

  it('a stored layout is returned as is after a downgrade (locked rendering is the app’s job)', async () => {
    tables.user_widgets = [
      { user_id: 'u1', widget_key: 'kcal', position: 0, enabled: true, size: 'large' },
      { user_id: 'u1', widget_key: 'fridge', position: 1, enabled: true, size: 'small' },
    ];
    mockGetUserPlan.mockResolvedValue('free');
    const res = await request(appAs('u1')).get('/api/widgets').expect(200);
    expect(res.body.data.tier).toBe('free');
    expect(res.body.data.widgets.map((w: any) => w.widget_key)).toEqual(['kcal', 'fridge']);
  });
});

describe('PUT /api/widgets', () => {
  const layout = [
    { widget_key: 'shopping', position: 0, enabled: true, size: 'large' },
    { widget_key: 'fridge', position: 1, enabled: true, size: 'small' },
    { widget_key: 'kcal', position: 2, enabled: false, size: 'small' },
  ];

  it('replaces the layout and persists across a reload', async () => {
    await request(appAs('u1')).get('/api/widgets').expect(200);
    await request(appAs('u1')).put('/api/widgets').send(layout).expect(204);
    const res = await request(appAs('u1')).get('/api/widgets').expect(200);
    expect(res.body.data.widgets).toEqual(layout);
  });

  it('removes widgets missing from the body', async () => {
    await request(appAs('u1')).get('/api/widgets').expect(200);
    await request(appAs('u1')).put('/api/widgets').send(layout.slice(0, 2)).expect(204);
    expect(tables.user_widgets.map((r) => r.widget_key).sort()).toEqual(['fridge', 'shopping']);
  });

  it('400 INVALID_LAYOUT for unknown keys, later-phase widgets, bad sizes and duplicates', async () => {
    const app = appAs('u1');
    for (const body of [
      [{ widget_key: 'nope', position: 0, enabled: true, size: 'small' }],
      [{ widget_key: 'meal_plan', position: 0, enabled: true, size: 'small' }],
      [{ widget_key: 'water', position: 0, enabled: true, size: 'small' }],
      [{ widget_key: 'fridge', position: 0, enabled: true, size: 'huge' }],
      [
        { widget_key: 'fridge', position: 0, enabled: true, size: 'small' },
        { widget_key: 'fridge', position: 1, enabled: true, size: 'small' },
      ],
      [
        { widget_key: 'fridge', position: 0, enabled: true, size: 'small' },
        { widget_key: 'shopping', position: 0, enabled: true, size: 'small' },
      ],
      { widget_key: 'fridge' },
    ]) {
      const res = await request(app).put('/api/widgets').send(body).expect(400);
      expect(res.body.code).toBe('INVALID_LAYOUT');
    }
  });

  it('Free may enable any Phase 1 widget', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1'))
      .put('/api/widgets')
      .send([{ widget_key: 'kcal', position: 0, enabled: true, size: 'small' }])
      .expect(204);
    expect(tables.user_widgets.map((r) => r.widget_key)).toEqual(['kcal']);
  });

  it('a downgraded user may keep (and reorder) a now-locked widget that was already enabled', async () => {
    tables.user_widgets = [
      { user_id: 'u1', widget_key: 'kcal', position: 0, enabled: true, size: 'large' },
      { user_id: 'u1', widget_key: 'fridge', position: 1, enabled: true, size: 'small' },
    ];
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1'))
      .put('/api/widgets')
      .send([
        { widget_key: 'fridge', position: 0, enabled: true, size: 'small' },
        { widget_key: 'kcal', position: 1, enabled: true, size: 'large' },
      ])
      .expect(204);
  });

  it('disabled widgets above the tier are always accepted', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1'))
      .put('/api/widgets')
      .send([
        { widget_key: 'fridge', position: 0, enabled: true, size: 'large' },
        { widget_key: 'activity', position: 1, enabled: false, size: 'small' },
      ])
      .expect(204);
  });

  it('503 when the plan cannot be resolved', async () => {
    mockGetUserPlan.mockRejectedValue(new Error('db'));
    await request(appAs('u1')).put('/api/widgets').send(layout).expect(503);
  });
});
