/**
 * /api/meals: Standard gate, Idempotency-Key (required, replay, reuse with a
 * different body), recipe / product / manual sources with server-side math,
 * day totals + remaining, owner-only delete. The model is never involved and
 * client kcal numbers are ignored.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));
jest.mock('../../src/nutrition/config', () => ({
  ...jest.requireActual('../../src/nutrition/config'),
  fatsecretConfigured: () => false,
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
let nextId = 1;

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  let payload: Row[] = [];
  let single: 'single' | 'maybe' | null = null;
  let limit: number | null = null;
  let orderKey: string | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') {
      data = matched();
      if (orderKey) data = [...data].sort((a: Row, b: Row) => (a[orderKey!] < b[orderKey!] ? -1 : a[orderKey!] > b[orderKey!] ? 1 : 0));
      if (limit != null) data = data.slice(0, limit);
    } else if (op === 'insert') {
      data = payload.map((p) => {
        const row: Row = { id: p.id ?? `id-${nextId++}`, created_at: new Date().toISOString(), ...p };
        if (table === 'action_commits' && rows().some((r) => r.actor_id === row.actor_id && r.operation === row.operation && r.idempotency_key === row.idempotency_key)) {
          return { __dup: true };
        }
        rows().push(row);
        return { ...row };
      });
      if (data.some((d: Row) => d.__dup)) return { data: null, error: { code: '23505' } };
    } else if (op === 'upsert') {
      data = payload.map((p) => {
        rows().push({ ...p });
        return { ...p };
      });
    } else if (op === 'update') {
      data = matched().map((r) => Object.assign(r, payload[0]));
      data = data.map((r: Row) => ({ ...r }));
    } else {
      data = matched();
      const keep = rows().filter((r) => !filters.every((f) => f(r)));
      rows().splice(0, rows().length, ...keep);
    }
    if (single === 'single') return { data: data[0] ?? null, error: data[0] ? null : { code: 'PGRST116' } };
    if (single === 'maybe') return { data: data[0] ?? null, error: null };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), b),
    lt: (c: string, v: any) => (filters.push((r) => r[c] < v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    not: (c: string, _op: string, v: unknown) => (filters.push((r) => r[c] !== v), b),
    ilike: (c: string, v: string) => (filters.push((r) => String(r[c]).toLowerCase().includes(v.replace(/%/g, '').toLowerCase())), b),
    order: (c: string) => ((orderKey = c), b),
    limit: (n: number) => ((limit = n), b),
    range: () => b,
    single: () => ((single = 'single'), b),
    maybeSingle: () => ((single = 'maybe'), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    upsert: (p: Row | Row[]) => ((op = 'upsert'), (payload = Array.isArray(p) ? p : [p]), b),
    update: (p: Row) => ((op = 'update'), (payload = [p]), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { aggregateWeek, dayRange, mealRoutes, summarizeMeals, summaryDates, weekDates } from '../../src/routes/mealRoutes';
import { resetCatalogCache } from '../../src/nutrition/catalog';

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/meals', mealRoutes);
  return app;
}

const RECIPE = {
  id: '11111111-1111-4111-8111-111111111111',
  recipe_key: 'borscht',
  title: 'Borscht',
  servings: 4,
  kcal_per_serving: 320,
  protein_g_per_serving: 12.5,
  carbs_g_per_serving: 40,
  fat_g_per_serving: 11,
  nutrition_source: 'db_computed',
  image_url: null,
};
const MODEL_RECIPE = { ...RECIPE, id: '22222222-2222-4222-8222-222222222222', recipe_key: 'model-only', title: 'Model only', nutrition_source: 'model' };

const CACHED_OATS = {
  db_source: 'fatsecret',
  db_ref: '38355',
  name: 'Oats',
  brand: null,
  kcal_100g: 389,
  protein_100g: 16.9,
  carbs_100g: 66.3,
  fat_100g: 6.9,
  serving_g: 40,
  serving_label: '1/2 cup',
  barcode: null,
  fetched_at: new Date().toISOString(),
};

const KEY = 'client-key-0001';

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  tables.recipes_core = [{ ...RECIPE }, { ...MODEL_RECIPE }];
  tables.foods_cache = [{ ...CACHED_OATS }];
  tables.ingredient_catalog = [
    { canonical_key: 'apples', name_en: 'Apples', name_i18n: { en: 'Apples' }, search_i18n: { en: 'apples' }, popularity_rank: 1, kcal_per_100g: '52.00', protein_per_100g: '0.26', fat_per_100g: '0.17', carbs_per_100g: '13.81' },
    { canonical_key: 'apple', name_en: 'Apple', name_i18n: { en: 'Apple' }, search_i18n: { en: 'apple' }, popularity_rank: 1, kcal_per_100g: null, protein_per_100g: null, fat_per_100g: null, carbs_per_100g: null },
  ];
  resetCatalogCache();
  tables.family_members = [];
  tables.user_nutrition_goal = [{ user_id: 'u1', kcal_target: 2000, protein_g: 120, carbs_g: 220, fat_g: 70 }];
  mockGetUserPlan.mockResolvedValue('standard');
});

describe('gates', () => {
  it('401 signed out, 403 feature_locked for Free (kcal is Standard+)', async () => {
    await request(appAs(null)).get('/api/meals').expect(401);
    mockGetUserPlan.mockResolvedValue('free');
    const res = await request(appAs('u1')).get('/api/meals').expect(403);
    expect(res.body.error).toBe('feature_locked');
    expect(res.body.requiredPlan).toBe('standard');
  });

  it('POST without Idempotency-Key is refused before any write', async () => {
    const res = await request(appAs('u1')).post('/api/meals').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht' }).expect(400);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(tables.meals ?? []).toHaveLength(0);
  });
});

describe('POST /api/meals recipe source', () => {
  it('computes a 1½ portion from per-serving database values and ignores client kcal', async () => {
    const res = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', portion: 1.5, kcal: 5 })
      .expect(201);
    const meal = res.body.data.meal;
    expect(meal.kcal).toBe(480);
    expect(meal.protein_g).toBe(18.8);
    expect(meal.carbs_g).toBe(60);
    expect(meal.fat_g).toBe(16.5);
    expect(meal.recipe_key).toBe('borscht');
    expect(meal.source).toBe('recipe');
    expect(meal.items).toHaveLength(1);
    expect(meal.items[0].input_unit).toBe('serving');
    expect(tables.meals[0].household_id).toBe('u1');
    expect(tables.action_commits).toHaveLength(1);
  });

  it('uses the accepted family group as household_id', async () => {
    tables.family_members = [{ user_id: 'u1', family_group_id: 'fam-9', status: 'accepted' }, { user_id: 'u1', family_group_id: 'fam-old', status: 'left' }];
    await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht' }).expect(201);
    expect(tables.meals[0].household_id).toBe('fam-9');
  });

  it('refuses a recipe whose nutrition is model-only', async () => {
    const res = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'dinner', recipe_key: 'model-only' }).expect(404);
    expect(res.body.code).toBe('RECIPE_NOT_ELIGIBLE');
    expect(tables.meals ?? []).toHaveLength(0);
  });

  it('logs an adapted variant (S10) from its saved database nutrition, and refuses one without numbers', async () => {
    tables.recipe_adaptations = [
      { id: 'a1', user_id: 'u1', recipe_key: 'borscht', swap_hash: 'abcd1234abcd1234', payload: { title: 'Borscht (adapted)', nutrition: { adapted_per_serving: { kcal: 280, protein_g: 9, carbs_g: 30, fat_g: 12 }, kcal_diff: -40 } } },
      { id: 'a2', user_id: 'u1', recipe_key: 'borscht', swap_hash: 'ffff0000ffff0000', payload: { title: 'Borscht (adapted)', nutrition: null } },
      { id: 'a3', user_id: 'other', recipe_key: 'borscht', swap_hash: '1111222233334444', payload: { title: 'x', nutrition: { adapted_per_serving: { kcal: 1 } } } },
    ];
    const ok = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht#abcd1234abcd1234', portion: 0.5 }).expect(201);
    expect(ok.body.data.meal.kcal).toBe(140);
    expect(ok.body.data.meal.recipe_key).toBe('borscht#abcd1234abcd1234');
    const none = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', 'k-none-0001').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht#ffff0000ffff0000' }).expect(404);
    expect(none.body.code).toBe('RECIPE_NOT_ELIGIBLE');
    await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', 'k-other-001').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht#1111222233334444' }).expect(404);
  });

  it('replays the stored result for the same key and body, and refuses the key for a different body', async () => {
    const body = { source: 'recipe', slot: 'lunch', recipe_key: 'borscht' };
    const first = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send(body).expect(201);
    const second = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send(body).expect(201);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.body.data.meal.id).toBe(first.body.data.meal.id);
    expect(tables.meals).toHaveLength(1);

    const reused = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ ...body, slot: 'dinner' }).expect(409);
    expect(reused.body.code).toBe('KEY_REUSED');
    expect(tables.meals).toHaveLength(1);

    // Another user may use the same key string.
    await request(appAs('u2')).post('/api/meals').set('Idempotency-Key', KEY).send(body).expect(201);
    expect(tables.meals).toHaveLength(2);
  });
});

describe('POST /api/meals product and manual sources', () => {
  it('re-grounds FatSecret items from foods_cache and sums per 100 g', async () => {
    const res = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'product', slot: 'breakfast', items: [{ name: 'Oats', grams: 50, db_source: 'fatsecret', db_ref: '38355', kcal: 1 }] })
      .expect(201);
    const meal = res.body.data.meal;
    expect(meal.kcal).toBe(195);
    expect(meal.protein_g).toBe(8.5);
    expect(meal.items[0].db_ref).toBe('38355');
    expect(meal.items[0].confidence).toBe('high');
    expect(meal.kcal_low).toBeNull();
  });

  it('re-grounds ingredient_catalog items by canonical key without FatSecret, ignoring client numbers', async () => {
    const res = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'product', slot: 'snack', items: [{ name: 'Apples', grams: 150, db_source: 'catalog', db_ref: 'apples', per_100g: { kcal_100g: 1, protein_100g: 0, carbs_100g: 0, fat_100g: 0 } }] })
      .expect(201);
    const meal = res.body.data.meal;
    expect(meal.kcal).toBe(78);
    expect(meal.items[0]).toMatchObject({ db_source: 'catalog', db_ref: 'apples', confidence: 'high' });
  });

  it('a catalog key without nutrition is ITEM_UNMATCHED; nothing is written', async () => {
    await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'product', slot: 'snack', items: [{ name: 'Apple', grams: 150, db_source: 'catalog', db_ref: 'apple' }] })
      .expect(422);
    expect(tables.meals ?? []).toHaveLength(0);
  });

  it('503 PROVIDER_UNAVAILABLE when an item is not cached and FatSecret is not configured; nothing is written', async () => {
    const res = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'product', slot: 'breakfast', items: [{ name: 'Mystery', grams: 50, db_source: 'fatsecret', db_ref: '999' }] })
      .expect(503);
    expect(res.body.code).toBe('PROVIDER_UNAVAILABLE');
    expect(tables.meals ?? []).toHaveLength(0);
    expect(tables.action_commits ?? []).toHaveLength(0);
  });

  it('manual items need per-100 g values and get a medium confidence', async () => {
    await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', 'manual-key-0001')
      .send({ source: 'manual', slot: 'snack', items: [{ name: 'Grandma pie', grams: 120, db_source: 'user' }] })
      .expect(400);
    const res = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', 'manual-key-0002')
      .send({
        source: 'manual',
        slot: 'snack',
        items: [{ name: 'Grandma pie', grams: 120, db_source: 'user', per_100g: { kcal_100g: 250, protein_100g: 5, carbs_100g: 30, fat_100g: 12 } }],
      })
      .expect(201);
    expect(res.body.data.meal.kcal).toBe(300);
    expect(res.body.data.meal.items[0].confidence).toBe('med');
    expect(res.body.data.meal.items[0].db_ref).toBeNull();
  });

  it('400 INVALID_MEAL on grams over 5000 or an unknown slot', async () => {
    const bad = await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({ source: 'product', slot: 'brunch', items: [{ name: 'x', grams: 6000, db_source: 'fatsecret', db_ref: '1' }] })
      .expect(400);
    expect(bad.body.code).toBe('INVALID_MEAL');
  });
});

describe('GET /api/meals', () => {
  it('returns the day with totals, target and remaining, respecting the client offset', async () => {
    const app = appAs('u1');
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-a-00001').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-06T10:00:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-b-00001').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht', portion: 0.5, eaten_at: '2026-10-06T23:30:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-c-00001').send({ source: 'recipe', slot: 'snack', recipe_key: 'borscht', eaten_at: '2026-10-05T10:00:00.000Z' }).expect(201);

    const utc = await request(app).get('/api/meals?date=2026-10-06&offset=0').expect(200);
    expect(utc.body.data.meals.map((m: any) => m.slot)).toEqual(['lunch', 'dinner']);
    expect(utc.body.data.totals.kcal).toBe(480);
    expect(utc.body.data.target).toBe(2000);
    expect(utc.body.data.remaining).toBe(1520);
    expect(utc.body.data.meals[0].items).toHaveLength(1);
    // The library recipe behind a recipe meal: id, title, photo (8 Oct), in the app language when asked.
    expect(utc.body.data.meals[0].recipe).toMatchObject({ id: RECIPE.id, title: 'Borscht' });
    tables.recipes_core_translations = [{ recipe_id: RECIPE.id, language_code: 'uk', title: 'Борщ' }];
    const ua = await request(app).get('/api/meals?date=2026-10-06&offset=0&lang=ua').expect(200);
    expect(ua.body.data.meals[0].recipe.title).toBe('Борщ');
    expect(ua.body.data.meals[0].items[0].name).toBe('Borscht'); // stored rows untouched

    // Kyiv in summer is UTC+3 → getTimezoneOffset() = -180: the 23:30Z dinner belongs to Oct 7.
    const kyiv = await request(app).get('/api/meals?date=2026-10-06&offset=-180').expect(200);
    expect(kyiv.body.data.meals.map((m: any) => m.slot)).toEqual(['lunch']);
    expect(kyiv.body.data.remaining).toBe(1680);
  });

  it('remaining is null without a goal and never negative with one', async () => {
    tables.user_nutrition_goal = [];
    const none = await request(appAs('u1')).get('/api/meals?date=2026-10-06').expect(200);
    expect(none.body.data.target).toBeNull();
    expect(none.body.data.remaining).toBeNull();

    tables.user_nutrition_goal = [{ user_id: 'u1', kcal_target: 300 }];
    await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', portion: 1.5, eaten_at: '2026-10-06T10:00:00.000Z' }).expect(201);
    const over = await request(appAs('u1')).get('/api/meals?date=2026-10-06&offset=0').expect(200);
    expect(over.body.data.remaining).toBe(0);
  });

  it('400 on a malformed date', async () => {
    await request(appAs('u1')).get('/api/meals?date=yesterday').expect(400);
  });
});

describe('GET /api/meals/week (S16)', () => {
  it('returns seven civil days from start with per-day totals, meal counts and the target', async () => {
    const app = appAs('u1');
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-w-00001').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-05T10:00:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-w-00002').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht', portion: 0.5, eaten_at: '2026-10-05T18:00:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-w-00003').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-11T23:30:00.000Z' }).expect(201);
    // Outside the week: ignored.
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-w-00004').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-12T10:00:00.000Z' }).expect(201);

    const res = await request(app).get('/api/meals/week?start=2026-10-05&offset=0').expect(200);
    expect(res.body.data.start).toBe('2026-10-05');
    expect(res.body.data.target).toBe(2000);
    expect(res.body.data.days.map((d: any) => d.date)).toEqual(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11']);
    expect(res.body.data.days[0]).toMatchObject({ kcal: 480, meals: 2, protein_g: 18.8 });
    expect(res.body.data.days[1]).toMatchObject({ kcal: 0, meals: 0 });
    expect(res.body.data.days[6]).toMatchObject({ kcal: 320, meals: 1 });

    // Kyiv (UTC+3): the 23:30Z Sunday meal is Monday there → drops off the week.
    const kyiv = await request(app).get('/api/meals/week?start=2026-10-05&offset=-180').expect(200);
    expect(kyiv.body.data.days[6].kcal).toBe(0);
  });

  it('400 on a malformed start; no kcal arithmetic beyond sums of stored rows', async () => {
    await request(appAs('u1')).get('/api/meals/week?start=monday').expect(400);
    expect(aggregateWeek(['2026-10-05'], [{ eaten_at: '2026-10-05T10:00:00.000Z', kcal: '100.4', protein_g: '1.26', carbs_g: 0, fat_g: 0 }, { eaten_at: '2026-10-05T12:00:00.000Z', kcal: 50, protein_g: 1, carbs_g: 0, fat_g: 0 }], 0)[0]).toMatchObject({ kcal: 150, protein_g: 2.3, meals: 2 });
    expect(weekDates('2026-02-27')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05']);
  });
});

describe('GET /api/meals/summary (Analytics)', () => {
  it('sums stored rows over an inclusive civil period and averages over logged days only', async () => {
    const app = appAs('u1');
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-s-00001').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-01T10:00:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-s-00002').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht', eaten_at: '2026-10-03T18:00:00.000Z' }).expect(201);
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-s-00003').send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht', portion: 0.5, eaten_at: '2026-10-03T19:00:00.000Z' }).expect(201);
    // Outside the period: ignored.
    await request(app).post('/api/meals').set('Idempotency-Key', 'k-s-00004').send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht', eaten_at: '2026-10-08T10:00:00.000Z' }).expect(201);

    const res = await request(app).get('/api/meals/summary?from=2026-10-01&to=2026-10-07&offset=0').expect(200);
    expect(res.body.data).toMatchObject({ from: '2026-10-01', to: '2026-10-07', days: 7, logged_days: 2, meals: 3 });
    expect(res.body.data.totals).toMatchObject({ kcal: 800, protein_g: 31.3, carbs_g: 100, fat_g: 27.5 });
    expect(res.body.data.per_day).toMatchObject({ kcal: 400, carbs_g: 50 });
    expect(res.body.data.daily).toHaveLength(7);
    expect(res.body.data.daily[0]).toEqual({ date: '2026-10-01', kcal: res.body.data.daily[0].kcal, meals: 1 });
    expect(res.body.data.daily[2].meals).toBe(2);
    expect(res.body.data).toHaveProperty('target');
  });

  it('Free is refused; malformed, reversed or over-long periods are 400', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1')).get('/api/meals/summary?from=2026-10-01&to=2026-10-07').expect(403);
    mockGetUserPlan.mockResolvedValue('standard');
    await request(appAs('u1')).get('/api/meals/summary?from=2026-10-07&to=2026-10-01').expect(400);
    await request(appAs('u1')).get('/api/meals/summary?from=2026-01-01&to=2026-10-01').expect(400);
    await request(appAs('u1')).get('/api/meals/summary?from=october&to=2026-10-01').expect(400);
    expect(summaryDates('2026-02-27', '2026-03-01')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
    expect(summaryDates('2026-07-01', '2026-09-30')).toHaveLength(92);
  });

  it('no meals → zero totals and no per-day average', () => {
    expect(summarizeMeals(['2026-10-01', '2026-10-02'], [], 0)).toMatchObject({ logged_days: 0, meals: 0, totals: { kcal: 0 }, per_day: null });
  });
});

describe('PATCH /api/meals/:id', () => {
  const MEAL_ID = '44444444-4444-4444-8444-444444444444';
  const ITEM_A = '55555555-5555-4555-8555-555555555555';
  const ITEM_B = '66666666-6666-4666-8666-666666666666';

  async function productMeal() {
    await request(appAs('u1'))
      .post('/api/meals')
      .set('Idempotency-Key', KEY)
      .send({
        source: 'product',
        slot: 'breakfast',
        items: [
          { name: 'Oats', grams: 50, db_source: 'fatsecret', db_ref: '38355', input_amount: 1, input_unit: 'serving', conversion_source: 'db_serving' },
          { name: 'Apples', grams: 100, db_source: 'catalog', db_ref: 'apples' },
        ],
      })
      .expect(201);
    tables.meals[0].id = MEAL_ID;
    tables.meal_items[0].id = ITEM_A;
    tables.meal_items[0].meal_id = MEAL_ID;
    tables.meal_items[1].id = ITEM_B;
    tables.meal_items[1].meal_id = MEAL_ID;
  }

  it('scales a kept item to its new grams from stored values, drops the rest, re-sums the meal', async () => {
    await productMeal();
    expect(tables.meals[0].kcal).toBe(247); // 195 oats + 52 apples
    const res = await request(appAs('u1'))
      .patch(`/api/meals/${MEAL_ID}`)
      .set('Idempotency-Key', 'edit-key-0001')
      .send({ slot: 'lunch', items: [{ id: ITEM_A, grams: 100, kcal: 5 }] })
      .expect(200);
    const meal = res.body.data.meal;
    expect(meal.slot).toBe('lunch');
    expect(meal.kcal).toBe(390); // 195 × 100 / 50; the client's 5 is ignored
    expect(meal.protein_g).toBe(17);
    expect(meal.items).toHaveLength(1);
    expect(meal.items[0].grams).toBe(100);
    expect(meal.items[0].input_unit).toBe('g');
    expect(meal.items[0].conversion_source).toBeNull();
    expect(tables.meal_items).toHaveLength(1);
  });

  it('changes only the slot when no grams are sent; replays the same key', async () => {
    await productMeal();
    const first = await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0002').send({ slot: 'snack' }).expect(200);
    expect(first.body.data.meal.slot).toBe('snack');
    expect(first.body.data.meal.kcal).toBe(247);
    expect(tables.meal_items).toHaveLength(2);
    const again = await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0002').send({ slot: 'snack' }).expect(200);
    expect(again.body).toEqual(first.body);
  });

  it('recipe meal: a new portion re-reads the per-serving database values', async () => {
    await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'dinner', recipe_key: 'borscht', portion: 0.5 }).expect(201);
    tables.meals[0].id = MEAL_ID;
    tables.meal_items[0].meal_id = MEAL_ID;
    expect(tables.meals[0].kcal).toBe(160);
    const res = await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0003').send({ portion: 1.5 }).expect(200);
    expect(res.body.data.meal.kcal).toBe(480);
    expect(res.body.data.meal.protein_g).toBe(18.8);
    expect(res.body.data.meal.items[0].input_amount).toBe(1.5);
    // items on a recipe meal, or portion on a product meal, are refused
    await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0004').send({ items: [{ id: ITEM_A, grams: 10 }] }).expect(400);
  });

  it('empty body, unknown item id, stranger and unknown meal are refused', async () => {
    await productMeal();
    await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0005').send({}).expect(400);
    await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0006').send({ portion: 1.5 }).expect(400);
    const bad = await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0007').send({ items: [{ id: '77777777-7777-4777-8777-777777777777', grams: 10 }] }).expect(400);
    expect(bad.body.code).toBe('INVALID_MEAL');
    await request(appAs('u2')).patch(`/api/meals/${MEAL_ID}`).set('Idempotency-Key', 'edit-key-0008').send({ slot: 'lunch' }).expect(404);
    await request(appAs('u1')).patch('/api/meals/not-a-uuid').set('Idempotency-Key', 'edit-key-0009').send({ slot: 'lunch' }).expect(404);
    await request(appAs('u1')).patch(`/api/meals/${MEAL_ID}`).send({ slot: 'lunch' }).expect(400);
    expect(tables.meals[0].slot).toBe('breakfast');
  });
});

describe('DELETE /api/meals/:id', () => {
  it('owner deletes → 204; stranger or unknown → 404', async () => {
    const created = await request(appAs('u1')).post('/api/meals').set('Idempotency-Key', KEY).send({ source: 'recipe', slot: 'lunch', recipe_key: 'borscht' }).expect(201);
    const id = created.body.data.meal.id;
    tables.meals[0].id = '33333333-3333-4333-8333-333333333333';
    const realId = tables.meals[0].id;
    void id;
    await request(appAs('u2')).delete(`/api/meals/${realId}`).expect(404);
    await request(appAs('u1')).delete(`/api/meals/${realId}`).expect(204);
    expect(tables.meals).toHaveLength(0);
    await request(appAs('u1')).delete(`/api/meals/${realId}`).expect(404);
    await request(appAs('u1')).delete('/api/meals/not-a-uuid').expect(404);
  });
});

describe('GET /api/meals/recipes', () => {
  it('lists only recipes with grounded nutrition and filters by title', async () => {
    const all = await request(appAs('u1')).get('/api/meals/recipes').expect(200);
    expect(all.body.data.recipes.map((r: any) => r.recipe_key)).toEqual(['borscht']);
    const none = await request(appAs('u1')).get('/api/meals/recipes?q=pizza').expect(200);
    expect(none.body.data.recipes).toEqual([]);
  });

  it('returns the title in the app language and finds a recipe by its translated name', async () => {
    tables.recipes_core_translations = [{ recipe_id: RECIPE.id, language_code: 'lt', title: 'Barščiai' }];
    const listed = await request(appAs('u1')).get('/api/meals/recipes?lang=lt').expect(200);
    expect(listed.body.data.recipes).toEqual([expect.objectContaining({ recipe_key: 'borscht', title: 'Barščiai' })]);
    const byLocal = await request(appAs('u1')).get('/api/meals/recipes?q=barščiai&lang=lt-LT').expect(200);
    expect(byLocal.body.data.recipes.map((r: any) => r.title)).toEqual(['Barščiai']);
    const byEnglish = await request(appAs('u1')).get('/api/meals/recipes?q=Borscht&lang=lt').expect(200);
    expect(byEnglish.body.data.recipes[0]).toMatchObject({ recipe_key: 'borscht', title: 'Barščiai' });
  });
});

describe('dayRange', () => {
  it('shifts the UTC window by the zone offset', () => {
    expect(dayRange('2026-10-06', 0)).toEqual({ start: '2026-10-06T00:00:00.000Z', end: '2026-10-07T00:00:00.000Z' });
    expect(dayRange('2026-10-06', -180)).toEqual({ start: '2026-10-05T21:00:00.000Z', end: '2026-10-06T21:00:00.000Z' });
    expect(dayRange('2026-13-06', 0)).toBeNull();
    expect(dayRange('nope', 0)).toBeNull();
  });
});
