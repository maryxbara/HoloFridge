/**
 * S17 For you routes: ranked rail from the library with the saved diet goal
 * applied, shown rows recorded once per day, seen marks, date validation.
 */

jest.mock('../../src/middlewares/authMiddleware', () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const u = req.header('x-user');
    if (!u) return res.status(401).json({ success: false, message: 'unauthorized' });
    req.user = { id: u };
    next();
  },
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' = 'select';
  let payload: Row[] = [];
  let single = false;
  let limit: number | null = null;
  let range: [number, number] | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    if (op === 'insert') {
      if (table === 'seen_recipes' && payload.some((p) => rows().some((r) => r.user_id === p.user_id && r.recipe_key === p.recipe_key && r.shown_at === p.shown_at))) {
        return { data: null, error: { code: '23505' } };
      }
      rows().push(...payload.map((p) => ({ ...p })));
      return { data: payload, error: null };
    }
    let data = matched();
    if (range) data = data.slice(range[0], range[1] + 1);
    if (limit != null) data = data.slice(0, limit);
    if (single) return { data: data[0] ?? null, error: null };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), b),
    neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    range: (from: number, to: number) => ((range = [from, to]), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    maybeSingle: () => ((single = true), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { createRecipeRotationRoutes } from '../../src/routes/recipeRotationRoutes';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2026-10-07T12:00:00Z');

function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/recipes', createRecipeRotationRoutes({ supabase: { from: (t: string) => builder(t) }, now: () => NOW }));
  return a;
}

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  tables.inventory_items = [
    { user_id: ME, name: 'tomato', expiration_date: '2026-10-08' },
    { user_id: ME, name: 'pasta', expiration_date: null },
  ];
  tables.user_settings = [{ user_id: ME, diet_type: 'vegetarian', allergies: ['peanut'], disliked_ingredients: [] }];
  tables.recipes_core = [
    { id: 'r1', recipe_key: 'k1', title: 'Tomato pasta', cuisine: 'italian', diet_type: 'vegetarian', tags: [], ingredients: [{ name: 'tomato' }, { name: 'pasta' }], prep_time_minutes: 10, cook_time_minutes: 15, nutrition_source: 'db_computed', kcal_per_serving: 512.4, protein_g_per_serving: 14.2, calories: 720, protein: 30, servings: 6, total_weight_g: 6234 },
    { id: 'r2', recipe_key: 'k2', title: 'Chicken pasta', cuisine: 'italian', diet_type: null, tags: [], ingredients: [{ name: 'chicken' }, { name: 'pasta' }], calories: 600 },
    { id: 'r3', recipe_key: 'k3', title: 'Peanut noodles', cuisine: 'thai', diet_type: 'vegetarian', tags: [], ingredients: [{ name: 'peanut' }, { name: 'noodles' }] },
    { id: 'r4', recipe_key: null, title: 'Tomato soup', cuisine: 'french', diet_type: 'vegan', tags: [], ingredients: [{ name: 'tomato' }, { name: 'stock' }] },
  ];
  tables.seen_recipes = [];
});

describe('GET /api/recipes/for-you', () => {
  it('requires auth and a valid date', async () => {
    expect((await request(app()).get('/api/recipes/for-you')).status).toBe(401);
    const bad = await request(app()).get('/api/recipes/for-you?date=2026-13-40').set('x-user', ME);
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_DATE');
  });

  it('returns a ranked vegetarian rail from the library and records it once per day', async () => {
    const res = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(res.status).toBe(200);
    expect(res.body.goals).toEqual(['vegetarian']);
    const keys = res.body.items.map((i: any) => i.recipe_key);
    expect(keys[0]).toBe('k1'); // full match + expiring tomato
    expect(keys).toContain('r4'); // key falls back to id
    expect(keys).not.toContain('k2'); // not vegetarian
    expect(keys).not.toContain('k3'); // allergen
    // Cook time only and kcal per 100 g, as the recipe page shows them (8 Oct),
    // from the database columns; the model-written calories/protein are never read.
    expect(res.body.items[0]).toMatchObject({ minutes: 15, kcal_per_serving: 512, kcal_per_100g: 49, protein_g: 14, matched: 2, total: 2, expiring_used: 1, missing: [] });
    expect(res.body.items.find((i: any) => i.recipe_key === 'r4')).toMatchObject({ kcal_per_serving: null, kcal_per_100g: null, protein_g: null });
    // Ingredient names travel with the row so the device can re-score it (8 Oct).
    expect(res.body.items[0].ingredient_names).toEqual(['tomato', 'pasta']);
    // "Recipes from your fridge": fitting rows at most two short, most complete first, seen window ignored.
    expect(res.body.fridge_pool.map((i: any) => i.recipe_key)).toEqual(['k1', 'r4']);

    // Same day, same rail in the same order (the hero changes once a day, 8 Oct);
    // positions are recorded as one second per slot and nothing is written twice.
    const again = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(again.status).toBe(200);
    expect(again.body.items.map((i: any) => i.recipe_key)).toEqual(keys);
    expect(tables.seen_recipes).toHaveLength(2);
    expect(tables.seen_recipes.map((r) => [r.recipe_key, r.shown_at, r.cooked])).toEqual([
      ['k1', '2026-10-07T00:00:00.000Z', false],
      ['r4', '2026-10-07T00:00:01.000Z', false],
    ]);
  });

  it('titles come in the user\'s language, English stays when a translation is missing', async () => {
    tables.user_settings[0].language = 'ua';
    tables.recipes_core_translations = [
      { recipe_id: 'r1', language_code: 'uk', title: 'Паста з томатами' },
      { recipe_id: 'r1', language_code: 'ru', title: 'Паста с томатами' },
    ];
    const res = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(res.status).toBe(200);
    const title = (key: string) => res.body.items.find((i: any) => i.recipe_key === key)?.title;
    expect(title('k1')).toBe('Паста з томатами');
    expect(title('r4')).toBe('Tomato soup');
    expect(res.body.fridge_pool[0].title).toBe('Паста з томатами');
    // The language the app shows wins over the saved setting.
    const ru = await request(app()).get('/api/recipes/for-you?date=2026-10-07&lang=ru').set('x-user', ME);
    expect(ru.body.items.find((i: any) => i.recipe_key === 'k1').title).toBe('Паста с томатами');
    expect(res.body.items.find((i: any) => i.recipe_key === 'k1').ingredient_names).toEqual(['tomato', 'pasta']);
  });

  it('serves today\'s rail again even after the user opened one of its recipes', async () => {
    const first = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    const keys = first.body.items.map((i: any) => i.recipe_key);
    await request(app()).post('/api/recipes/seen').set('x-user', ME).send({ recipe_key: keys[0] });
    const again = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(again.body.items.map((i: any) => i.recipe_key)).toEqual(keys);
  });

  it('keeps streak reward recipes out of the rail and the fridge pool', async () => {
    const reward = '5f0e828c-205c-49c4-a7c6-98cb61d30936';
    tables.recipes_core.unshift({ id: reward, recipe_key: 'streak7', title: 'Kept for day 7', cuisine: 'italian', diet_type: 'vegetarian', tags: [], ingredients: [{ name: 'tomato' }, { name: 'pasta' }] });
    const res = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: any) => i.recipe_key)).not.toContain('streak7');
    expect(res.body.fridge_pool.map((i: any) => i.recipe_key)).not.toContain('streak7');
    expect(res.body.items.map((i: any) => i.recipe_key)).toContain('k1');
  });

  it('a cached fridge pool follows the fridge', async () => {
    const one = app();
    const first = await request(one).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(first.body.fridge_pool.map((i: any) => i.recipe_key)).toEqual(['k1', 'r4']);
    tables.inventory_items.push({ user_id: ME, name: 'stock', expiration_date: null });
    const second = await request(one).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(second.body.fridge_pool.find((i: any) => i.recipe_key === 'r4')).toMatchObject({ matched: 2, total: 2 });
  });

  it('hides recipes shown yesterday', async () => {
    tables.seen_recipes.push({ user_id: ME, recipe_key: 'k1', shown_at: '2026-10-06T00:00:00.000Z', cooked: false });
    const res = await request(app()).get('/api/recipes/for-you?date=2026-10-07').set('x-user', ME);
    expect(res.body.items.map((i: any) => i.recipe_key)).toEqual(['r4']);
    expect(res.body.fridge_pool.map((i: any) => i.recipe_key)).toEqual(['k1', 'r4']);
  });
});

describe('POST /api/recipes/seen', () => {
  it('validates and records a mark', async () => {
    const bad = await request(app()).post('/api/recipes/seen').set('x-user', ME).send({});
    expect(bad.status).toBe(400);
    const ok = await request(app()).post('/api/recipes/seen').set('x-user', ME).send({ recipe_key: 'k1', cooked: true });
    expect(ok.status).toBe(204);
    expect(tables.seen_recipes).toEqual([{ user_id: ME, recipe_key: 'k1', shown_at: NOW.toISOString(), cooked: true }]);
  });
});
