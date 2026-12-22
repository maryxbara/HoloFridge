/**
 * /api/guide: the card endpoint reads only (no model), dismiss hides for 7 days
 * and three in a row switch the page off, enable brings it back.
 * /api/recipes/suggestion/today: Premium + consent, cached once per day,
 * nutrition only when every ingredient grounds, allergen output refused.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  ...jest.requireActual('../../src/utils/userTier'),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'upsert' | 'delete' = 'select';
  let payload: Row[] = [];
  let conflict: string[] = [];
  let single: 'maybe' | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') data = matched();
    else if (op === 'upsert') {
      for (const p of payload) {
        const idx = rows().findIndex((r) => conflict.every((c) => r[c] === p[c]));
        if (idx >= 0) rows()[idx] = { ...rows()[idx], ...p };
        else rows().push({ ...p });
      }
      data = payload;
    } else {
      const keep = rows().filter((r) => !filters.every((f) => f(r)));
      rows().splice(0, rows().length, ...keep);
      data = null;
    }
    if (single === 'maybe') return { data: data?.[0] ?? null, error: null };
    return { data, error: null };
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), b),
    lt: (c: string, v: any) => (filters.push((r) => r[c] < v), b),
    not: (c: string, opn: string, v: any) => (filters.push((r) => (opn === 'is' ? r[c] != null : opn === 'like' ? !String(r[c]).startsWith(String(v).replace('%', '')) : true)), b),
    limit: () => b,
    order: () => b,
    maybeSingle: () => ((single = 'maybe'), b),
    upsert: (p: Row | Row[], o?: { onConflict?: string }) => ((op = 'upsert'), (payload = Array.isArray(p) ? p : [p]), (conflict = (o?.onConflict ?? '').split(',').map((s) => s.trim()).filter(Boolean)), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
const db = { from: (t: string) => builder(t) };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { createGuideRoutes } from '../../src/routes/guideRoutes';
import { createSuggestionRoutes } from '../../src/routes/suggestionRoutes';
import { AiCallError } from '../../src/ai/errors';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2026-10-06T16:30:00.000Z'); // Tuesday 16:30 UTC
const ai = jest.fn();
let consent = true;
const spend = jest.fn(async () => ({ allowed: true, planId: 'premium' as const }));
const groundFn = jest.fn(async (req: { name?: string | null }) =>
  (req.name ?? '').includes('egg')
    ? { status: 'matched', food: { db_source: 'fatsecret', db_ref: 'fs-egg', name: 'Egg', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: null, serving_label: null, barcode: null }, via: 'cache' }
    : (req.name ?? '').includes('tomato')
      ? { status: 'matched', food: { db_source: 'fatsecret', db_ref: 'fs-tom', name: 'Tomato', brand: null, kcal_100g: 18, protein_100g: 0.9, carbs_100g: 3.9, fat_100g: 0.2, serving_g: null, serving_label: null, barcode: null }, via: 'cache' }
      : { status: 'unmatched', reason: 'no_match' },
);

function app(userId: string | null = ME) {
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  a.use('/api/guide', createGuideRoutes({ supabase: db, now: () => NOW }));
  a.use('/api/recipes/suggestion', createSuggestionRoutes({ supabase: db, now: () => NOW, hasAiConsent: async () => consent, ai: ai as any, ground: groundFn as any, spend: spend as any }));
  return a;
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  consent = true;
  mockGetUserPlan.mockResolvedValue('standard');
  tables.inventory_items = [
    { id: 'i1', user_id: ME, name: 'Milk', expiration_date: '2026-10-07' },
    { id: 'i2', user_id: ME, name: 'Feta', expiration_date: '2026-10-08' },
    { id: 'i3', user_id: ME, name: 'Rice', expiration_date: '2027-01-01' },
  ];
  tables.user_nutrition_goal = [{ user_id: ME, kcal_target: 2000 }];
  tables.meals = [{ user_id: ME, kcal: 300, eaten_at: '2026-10-06T08:00:00.000Z' }];
  tables.user_settings = [{ user_id: ME, weekly_budget: 60, health_connected: false, diet_type: null, allergies: ['peanut'], disliked_ingredients: [] }];
});

describe('GET /api/guide/card', () => {
  it('home: expiring items win; the response carries their ids and no model is called', async () => {
    const res = await request(app()).get('/api/guide/card?page=home&offset=0');
    expect(res.status).toBe(200);
    expect(res.body.data.card).toMatchObject({ type: 'expiring_recipe', itemIds: ['i1', 'i2'] });
    expect(ai).not.toHaveBeenCalled();
  });

  it('home: kcal card after 15:00 local when little is logged (Standard)', async () => {
    tables.inventory_items = [];
    const res = await request(app()).get('/api/guide/card?page=home&offset=-120'); // UTC+2 → 18:30 local
    expect(res.body.data.card).toMatchObject({ type: 'dinner_within_kcal', params: { remaining: 1700 } });
    const early = await request(app()).get('/api/guide/card?page=home&offset=240'); // UTC−4 → 12:30 local
    expect(early.body.data.card.type).toBe('tip');
  });

  it('shopping: hints from the app plus the weekly budget from settings', async () => {
    const res = await request(app()).get('/api/guide/card?page=shopping&list_total=72.5&favourite=Oat%20milk');
    expect(res.body.data.card).toMatchObject({ type: 'favourite_restock', params: { item: 'Oat milk' } });
    const over = await request(app()).get('/api/guide/card?page=shopping&list_total=72.5');
    expect(over.body.data.card).toMatchObject({ type: 'budget_swap', params: { over: 12.5 } });
  });

  it('profile: health connect card for Premium with health off', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    const res = await request(app()).get('/api/guide/card?page=profile');
    expect(res.body.data.card.type).toBe('connect_health');
  });

  it('rejects an unknown page', async () => {
    expect((await request(app()).get('/api/guide/card?page=settings')).status).toBe(400);
  });
});

describe('POST /api/guide/dismiss and /enable', () => {
  it('hides the type, switches the page off after three, and enable brings it back', async () => {
    tables.inventory_items = [];
    tables.meals = [];
    const a = app();
    expect((await request(a).post('/api/guide/dismiss').send({ card_type: 'dinner_within_kcal' })).status).toBe(204);
    let res = await request(a).get('/api/guide/card?page=home&offset=-120');
    // S14: the next ranked card takes over (no protein logged yet, target derived from kcal).
    expect(res.body.data.card.type).toBe('protein_low');
    await request(a).post('/api/guide/dismiss').send({ card_type: 'protein_low' });
    res = await request(a).get('/api/guide/card?page=home&offset=-120');
    expect(res.body.data.card.type).toBe('tip');

    await request(a).post('/api/guide/dismiss').send({ card_type: 'expiring_recipe' });
    expect(tables.guide_dismissals.some((r) => r.card_type === 'page_off:home')).toBe(true);
    res = await request(a).get('/api/guide/card?page=home&offset=-120');
    expect(res.body.data.card).toBeNull();

    expect((await request(a).post('/api/guide/enable').send({ page: 'home' })).status).toBe(204);
    res = await request(a).get('/api/guide/card?page=home&offset=-120');
    expect(res.body.data.card.type).toBe('dinner_within_kcal');
  });

  it('rejects unknown card types', async () => {
    expect((await request(app()).post('/api/guide/dismiss').send({ card_type: 'page_off:home' })).status).toBe(400);
  });
});

describe('GET /api/recipes/suggestion/today', () => {
  const OUT = {
    title: 'Tomato eggs',
    cuisine: 'home',
    servings: 2,
    minutes: 15,
    ingredients: [
      { name: 'Eggs', name_en: 'egg', grams: 200, inventory_item_id: 'i1', is_main: true },
      { name: 'Tomatoes', name_en: 'tomato', grams: 300, inventory_item_id: 'zz', is_main: false },
    ],
    steps: ['Cook.'],
    diet_tags: ['vegetarian'],
  };

  it('is Premium + consent, calls the model once a day and caches', async () => {
    const res403 = await request(app()).get('/api/recipes/suggestion/today');
    expect(res403.status).toBe(403);
    mockGetUserPlan.mockResolvedValue('premium');
    consent = false;
    expect((await request(app()).get('/api/recipes/suggestion/today')).body.code).toBe('AI_CONSENT_REQUIRED');
    consent = true;

    ai.mockResolvedValueOnce({ data: OUT, model: 'gpt-4o-mini' });
    const res = await request(app()).get('/api/recipes/suggestion/today?offset=-120');
    expect(res.status).toBe(200);
    expect(res.body.data.cached).toBe(false);
    expect(res.body.data.recipe.title).toBe('Tomato eggs');
    // per serving from the database: (310 + 54) / 2 = 182 kcal
    expect(res.body.data.recipe.nutrition.kcal).toBe(182);
    // an id the fridge does not have is dropped
    expect(res.body.data.recipe.ingredients[1].inventory_item_id).toBeNull();
    expect(tables.recipe_suggestions_daily).toHaveLength(1);

    const again = await request(app()).get('/api/recipes/suggestion/today?offset=-120');
    expect(again.body.data.cached).toBe(true);
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it('ships without numbers when an ingredient does not ground, and Next spends a unit', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    ai.mockResolvedValueOnce({ data: { ...OUT, ingredients: [OUT.ingredients[0], { ...OUT.ingredients[1], name_en: 'mystery' }] }, model: 'm' });
    const res = await request(app()).get('/api/recipes/suggestion/today');
    expect(res.body.data.recipe.nutrition).toBeNull();
    ai.mockResolvedValueOnce({ data: OUT, model: 'm' });
    const next = await request(app()).get('/api/recipes/suggestion/today?refresh=1');
    expect(next.status).toBe(200);
    expect(spend).toHaveBeenCalledWith(ME, 'recipes.ai_generate_from_products');
    expect(next.body.data.cached).toBe(false);
  });

  it('refuses a recipe naming an allergen and 503s when the provider is down', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    ai.mockResolvedValueOnce({ data: { ...OUT, ingredients: [...OUT.ingredients, { name: 'Peanut sauce', name_en: 'peanut', grams: 30, inventory_item_id: null, is_main: false }] }, model: 'm' });
    expect((await request(app()).get('/api/recipes/suggestion/today')).status).toBe(503);
    ai.mockRejectedValueOnce(new AiCallError('PROVIDER_UNAVAILABLE', 'recipe_generate', 'down'));
    expect((await request(app()).get('/api/recipes/suggestion/today')).body.code).toBe('PROVIDER_UNAVAILABLE');
    expect(tables.recipe_suggestions_daily ?? []).toHaveLength(0);
  });
});
