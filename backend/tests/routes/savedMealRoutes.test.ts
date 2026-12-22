/**
 * /api/saved-meals (S16): 503 SAVED_MEALS_UNAVAILABLE while the table is
 * missing, Standard gate, validation (items carry only re-grounding keys),
 * owner-only list and delete. No nutrition is stored on a template.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
let tableExists = true;
let nextId = 1;

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'delete' = 'select';
  let payload: Row[] = [];
  let single = false;
  let limit: number | null = null;
  const run = () => {
    if (table === 'saved_meals' && !tableExists) return { data: null, error: { code: '42P01', message: 'relation "public.saved_meals" does not exist' } };
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') {
      data = matched();
      if (limit != null) data = data.slice(0, limit);
    } else if (op === 'insert') {
      data = payload.map((p) => {
        const row: Row = { id: `00000000-0000-4000-8000-00000000000${nextId++}`, created_at: new Date().toISOString(), ...p };
        rows().push(row);
        return { ...row };
      });
    } else {
      data = matched();
      const keep = rows().filter((r) => !filters.every((f) => f(r)));
      rows().splice(0, rows().length, ...keep);
    }
    if (single) return { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((single = true), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { isMissingTable, savedMealRoutes } from '../../src/routes/savedMealRoutes';

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/saved-meals', savedMealRoutes);
  return app;
}

const BODY = { name: 'Chicken quinoa bowl', items: [{ name: 'Chicken breast', grams: 150, db_source: 'fatsecret', db_ref: '1234' }, { name: 'Quinoa', grams: 100, db_source: 'off', db_ref: '3017620422003' }] };

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  tableExists = true;
  mockGetUserPlan.mockResolvedValue('standard');
});

describe('availability', () => {
  it('503 SAVED_MEALS_UNAVAILABLE on every route while the table does not exist', async () => {
    tableExists = false;
    const app = appAs('u1');
    const list = await request(app).get('/api/saved-meals').expect(503);
    expect(list.body.code).toBe('SAVED_MEALS_UNAVAILABLE');
    const create = await request(app).post('/api/saved-meals').send(BODY).expect(503);
    expect(create.body.code).toBe('SAVED_MEALS_UNAVAILABLE');
    await request(app).delete('/api/saved-meals/00000000-0000-4000-8000-000000000001').expect(503);
  });

  it('recognises the missing-table error shapes only', () => {
    expect(isMissingTable({ code: '42P01' })).toBe(true);
    expect(isMissingTable({ code: 'PGRST205', message: "Could not find the table 'public.saved_meals' in the schema cache" })).toBe(true);
    expect(isMissingTable({ code: '23505' })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });
});

describe('gates and validation', () => {
  it('401 signed out, 403 for Free', async () => {
    await request(appAs(null)).get('/api/saved-meals').expect(401);
    mockGetUserPlan.mockResolvedValue('free');
    const res = await request(appAs('u1')).get('/api/saved-meals').expect(403);
    expect(res.body.error).toBe('feature_locked');
    expect(res.body.requiredPlan).toBe('standard');
  });

  it('400 INVALID_SAVED_MEAL without a name, without items, or with a nutrition field smuggled in as the only data', async () => {
    const app = appAs('u1');
    await request(app).post('/api/saved-meals').send({ items: BODY.items }).expect(400);
    await request(app).post('/api/saved-meals').send({ name: 'x', items: [] }).expect(400);
    const bad = await request(app).post('/api/saved-meals').send({ name: 'x', items: [{ name: 'Oats', grams: 50, db_source: 'user' }] }).expect(400);
    expect(bad.body.code).toBe('INVALID_SAVED_MEAL');
  });
});

describe('CRUD', () => {
  it('creates, lists per owner and deletes; stored items keep only re-grounding keys', async () => {
    const created = await request(appAs('u1')).post('/api/saved-meals').send({ ...BODY, items: [{ ...BODY.items[0], kcal: 999 }, BODY.items[1]] }).expect(201);
    expect(created.body.data.meal.name).toBe('Chicken quinoa bowl');
    expect(created.body.data.meal.items[0]).toEqual({ name: 'Chicken breast', grams: 150, db_source: 'fatsecret', db_ref: '1234' });
    expect(JSON.stringify(tables.saved_meals)).not.toContain('999');

    const mine = await request(appAs('u1')).get('/api/saved-meals').expect(200);
    expect(mine.body.data.meals).toHaveLength(1);
    const theirs = await request(appAs('u2')).get('/api/saved-meals').expect(200);
    expect(theirs.body.data.meals).toHaveLength(0);

    const id = created.body.data.meal.id;
    await request(appAs('u2')).delete(`/api/saved-meals/${id}`).expect(404);
    await request(appAs('u1')).delete(`/api/saved-meals/${id}`).expect(204);
    await request(appAs('u1')).delete(`/api/saved-meals/${id}`).expect(404);
    await request(appAs('u1')).delete('/api/saved-meals/nope').expect(404);
  });
});
