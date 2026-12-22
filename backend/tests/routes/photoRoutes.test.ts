/**
 * S6b photo meal routes: Premium + AI consent gates, quota reserved before the
 * model call and released on failure / not-food, grounded preview with a range
 * when any item is low confidence, confirm recomputes on the server, the same
 * confirm key twice → one meal and no second charge, expired preview → 409,
 * unmatched row must be picked before confirm.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  ...jest.requireActual('../../src/utils/userTier'),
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
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  let payload: Row[] = [];
  let patch: Row = {};
  let single: 'single' | 'maybe' | null = null;
  let limit: number | null = null;
  const run = () => {
    const matched = () => rows().filter((r) => filters.every((f) => f(r)));
    let data: any;
    if (op === 'select') {
      data = matched();
      if (limit != null) data = data.slice(0, limit);
    } else if (op === 'insert') {
      data = payload.map((p) => {
        const row: Row = { id: p.id ?? `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, created_at: new Date().toISOString(), ...p };
        if (table === 'action_commits' && rows().some((r) => r.actor_id === row.actor_id && r.operation === row.operation && r.idempotency_key === row.idempotency_key)) {
          return { __dup: true };
        }
        rows().push(row);
        return { ...row };
      });
      if (data.some((d: Row) => d.__dup)) return { data: null, error: { code: '23505' } };
    } else if (op === 'update') {
      data = matched().map((r) => Object.assign(r, patch));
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
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
    gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), b),
    lt: (c: string, v: any) => (filters.push((r) => r[c] < v), b),
    not: (c: string, _op: string, _v: unknown) => (filters.push((r) => r[c] != null), b),
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((single = 'single'), b),
    maybeSingle: () => ((single = 'maybe'), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}

const storage = {
  from: () => ({
    createSignedUploadUrl: async (path: string) => ({ data: { path, token: 'upload-token' }, error: null }),
    createSignedUrl: async (path: string) => (storageHas.has(path) ? { data: { signedUrl: `https://x.supabase.co/storage/v1/object/sign/meal-photos/${path}?token=abc` }, error: null } : { data: null, error: { statusCode: '404' } }),
    download: async (path: string) =>
      storageHas.has(path)
        ? { data: { arrayBuffer: () => sharp({ create: { width: 960, height: 1280, channels: 3, background: { r: 230, g: 200, b: 90 } } }).jpeg().toBuffer() }, error: null }
        : { data: null, error: { statusCode: '404' } },
    remove: async () => ({ error: null }),
  }),
};
const storageHas = new Set<string>();
const db = { from: (t: string) => builder(t), storage };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t), storage: { from: () => storage.from() } } }));

import express from 'express';
import request from 'supertest';
import sharp from 'sharp';
import { createPhotoRoutes } from '../../src/routes/photoRoutes';
import { memoryPreviewStore } from '../../src/photo/previewStore';
import { AiCallError } from '../../src/ai/errors';
import type { FeatureCheckResult } from '../../src/utils/userTier';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PHOTO = `${ME}/11111111-1111-4111-8111-111111111111.jpg`;
const EGGS = '33333333-3333-4333-8333-333333333333';

let consent = true;
let spendResult: FeatureCheckResult = { allowed: true, planId: 'premium' };
const spend = jest.fn(async () => spendResult);
const ai = jest.fn();
let previewClock = Date.now();
const store = memoryPreviewStore(() => previewClock);

const FOODS: Record<string, any> = {
  egg: { db_source: 'fatsecret', db_ref: 'fs-egg', name: 'Egg', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: 50, serving_label: '1 egg', barcode: null },
  bread: { db_source: 'fatsecret', db_ref: 'fs-bread', name: 'Bread', brand: null, kcal_100g: 265, protein_100g: 9, carbs_100g: 49, fat_100g: 3.2, serving_g: 30, serving_label: '1 slice', barcode: null },
};
const groundFn = jest.fn(async (req: { name?: string | null }) => {
  const f = FOODS[(req.name ?? '').toLowerCase()];
  return f ? { status: 'matched', food: f, via: 'cache' } : { status: 'unmatched', reason: 'no_match' };
});

function appAs(userId: string | null) {
  const router = createPhotoRoutes({
    supabase: db,
    previewStore: store,
    hasAiConsent: async () => consent,
    analyzeDeps: { ai: ai as any, ground: groundFn as any },
    quota: { supabase: db, spend: spend as any },
  });
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/meals', router);
  return app;
}

function draft(items: any[], isFood = true) {
  ai.mockResolvedValueOnce({ data: { is_food: isFood, items }, model: 'gpt-4o-mini', provider: 'openai', fallbackUsed: false, latencyMs: 10, tokensIn: 1, tokensOut: 1, text: '' });
}
const EGG_ITEM = { name: 'Яйця', name_en: 'egg', grams_estimate: 100, confidence: 'high', barcode_visible: null, matches_inventory_hint: 'Eggs' };
const BREAD_LOW = { name: 'Bread', name_en: 'bread', grams_estimate: 60, confidence: 'low', barcode_visible: null, matches_inventory_hint: null };
const MYSTERY = { name: 'Something', name_en: 'mystery stew', grams_estimate: 200, confidence: 'low', barcode_visible: null, matches_inventory_hint: null };
/** No database has it; the model's per-100 g estimate passes the plausibility check. */
const CHILI = { name: 'Red chili', name_en: 'red chili', grams_estimate: 20, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, per_100g: { kcal: 40, protein_g: 1.9, carbs_g: 8.8, fat_g: 0.4 } };

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  storageHas.clear();
  storageHas.add(PHOTO);
  consent = true;
  spendResult = { allowed: true, planId: 'premium' };
  mockGetUserPlan.mockResolvedValue('premium');
  previewClock = Date.now();
  tables.inventory_items = [{ id: EGGS, user_id: ME, name: 'Eggs', quantity: 6, unit: 'pcs', version: 1 }];
  tables.usage_counters = [
    { user_id: ME, feature_key: 'meal.photo', period: 'daily', period_start: new Date().toISOString().slice(0, 10), count: 1 },
    { user_id: ME, feature_key: 'meal.photo', period: 'monthly', period_start: `${new Date().toISOString().slice(0, 7)}-01`, count: 1 },
  ];
});

const counts = () => tables.usage_counters.map((r) => r.count);

describe('POST /api/meals/photo/upload-url', () => {
  it('is Premium only and returns a path under the user folder', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    expect((await request(appAs(ME)).post('/api/meals/photo/upload-url')).status).toBe(403);
    mockGetUserPlan.mockResolvedValue('premium');
    const res = await request(appAs(ME)).post('/api/meals/photo/upload-url');
    expect(res.status).toBe(200);
    expect(res.body.data.path.startsWith(`${ME}/`)).toBe(true);
    expect(res.body.data.token).toBe('upload-token');
  });
});

describe('POST /api/meals/photo/analyze', () => {
  it('needs AI consent and rejects paths outside the user folder', async () => {
    consent = false;
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AI_CONSENT_REQUIRED');
    consent = true;
    const other = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/11111111-1111-4111-8111-111111111111.jpg` });
    expect(other.status).toBe(400);
    expect(ai).not.toHaveBeenCalled();
    expect(spend).not.toHaveBeenCalled();
  });

  it('reserves the quota before the model call and refuses at the limit', async () => {
    spendResult = { allowed: false, reason: 'limit_reached', limit: 8, used: 8, period: 'daily', planId: 'premium' };
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('AI_LIMIT_REACHED');
    expect(ai).not.toHaveBeenCalled();
  });

  it('returns a grounded preview, a range when an item is low confidence, and the inventory match; no kcal from the model', async () => {
    draft([EGG_ITEM, BREAD_LOW]);
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.is_estimate).toBe(true);
    expect(d.items).toHaveLength(2);
    expect(d.items[0]).toMatchObject({ idx: 0, name: 'Яйця', grams: 100, kcal: 155, db_source: 'fatsecret', db_ref: 'fs-egg', inventory_item_id: EGGS, presets: [75, 100, 125] });
    expect(d.items[1]).toMatchObject({ idx: 1, confidence: 'low', kcal: 159, inventory_item_id: null });
    expect(d.totals.kcal).toBe(314);
    expect(d.kcal_low).toBe(266);
    expect(d.kcal_high).toBe(362);
    // Every row carries a realistic range; with no model range it is the confidence band, so the recommendation is the estimate.
    expect(d.items[0]).toMatchObject({ grams_min: 90, grams_max: 110, grams_recommended: 100 });
    expect(d.range.kcal_min).toBeLessThan(d.totals.kcal);
    expect(d.range.kcal_max).toBeGreaterThan(d.totals.kcal);
    expect(d.recommended).toEqual(d.totals);
    // The prompt carries names only; the signed URL goes to the model, not the path.
    const payload = ai.mock.calls[0][1];
    expect(payload.user).toContain('- Eggs');
    expect(payload.user).not.toContain('6');
    expect(payload.images[0].url.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(counts()).toEqual([1, 1]); // reserved units stay
  });

  it('releases the quota when the photo is not food', async () => {
    draft([], false);
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('NOT_FOOD');
    expect(res.body.message).toBe("That doesn't look like food.");
    expect(counts()).toEqual([0, 0]);
  });

  it('releases the quota when the provider fails, with no fallback', async () => {
    ai.mockRejectedValueOnce(new AiCallError('PROVIDER_UNAVAILABLE', 'meal_photo', 'down'));
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('PROVIDER_UNAVAILABLE');
    expect(counts()).toEqual([0, 0]);
  });

  it('releases the quota and 404s when the photo was never uploaded', async () => {
    storageHas.clear();
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(404);
    expect(counts()).toEqual([0, 0]);
  });

  it('marks items the database cannot ground as unmatched', async () => {
    draft([MYSTERY]);
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(200);
    expect(res.body.data.items[0]).toMatchObject({ db_source: 'unmatched', kcal: 0 });
    expect(res.body.data.totals.kcal).toBe(0);
  });

  it('counts an item no database has from the model\'s checked estimate, as Holo\'s estimate', async () => {
    draft([CHILI]);
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(200);
    expect(res.body.data.items[0]).toMatchObject({ db_source: 'ai', confidence: 'low', estimate: true, kcal: 8 });
    expect(res.body.data.totals.kcal).toBe(8);
  });
});

describe('POST /api/meals/photo/confirm', () => {
  async function previewId(items = [EGG_ITEM, BREAD_LOW]) {
    draft(items);
    const res = await request(appAs(ME)).post('/api/meals/photo/analyze').send({ path: PHOTO });
    expect(res.status).toBe(200);
    return res.body.data.preview_id as string;
  }

  it('recomputes on the server from the confirmed grams and writes one meal; replay returns it without a second charge', async () => {
    const id = await previewId();
    // foods_cache carries the grounded foods so confirm can recompute
    tables.foods_cache = Object.values(FOODS).map((f) => ({ ...f, fetched_at: new Date().toISOString() }));
    const body = { preview_id: id, slot: 'breakfast', items: [{ idx: 0, grams: 50 }, { idx: 1, grams: 60 }] };
    const res = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0001').send(body);
    expect(res.status).toBe(201);
    const meal = res.body.data.meal;
    expect(meal.source).toBe('photo');
    expect(meal.kcal).toBe(78 + 159);
    expect(meal.kcal_low).not.toBeNull();
    expect(meal.items[0]).toMatchObject({ grams: 50, kcal: 78, confidence: 'high', inventory_item_id: EGGS });
    expect(meal.items[1]).toMatchObject({ grams: 60, confidence: 'low' });
    expect(res.body.data.offer_fridge_update).toBe(true);
    expect(tables.meals[0].photo_path).toBe(PHOTO);

    const again = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0001').send(body);
    expect(again.status).toBe(201);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(tables.meals).toHaveLength(1);
    expect(ai).toHaveBeenCalledTimes(1);
    expect(counts()).toEqual([1, 1]);
  });

  it('refuses an expired preview', async () => {
    const id = await previewId();
    previewClock += 16 * 60 * 1000;
    const res = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0002').send({ preview_id: id, slot: 'lunch', items: [{ idx: 0, grams: 100 }] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PREVIEW_EXPIRED');
    expect(tables.meals ?? []).toHaveLength(0);
  });

  it('needs a picked match for an unmatched row, and accepts one', async () => {
    const id = await previewId([MYSTERY]);
    tables.foods_cache = [{ ...FOODS.bread, fetched_at: new Date().toISOString() }];
    const no = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0003').send({ preview_id: id, slot: 'dinner', items: [{ idx: 0, grams: 200 }] });
    expect(no.status).toBe(422);
    expect(no.body.code).toBe('ITEM_UNMATCHED');
    const yes = await request(appAs(ME))
      .post('/api/meals/photo/confirm')
      .set('Idempotency-Key', 'confirm-key-0004')
      .send({ preview_id: id, slot: 'dinner', items: [{ idx: 0, grams: 200, db_source: 'fatsecret', db_ref: 'fs-bread' }] });
    expect(yes.status).toBe(201);
    expect(yes.body.data.meal.items[0]).toMatchObject({ db_ref: 'fs-bread', kcal: 530, confidence: 'low' });
  });

  it('logs an AI-estimated row from the stored estimate as db_source user / db_ref ai; a picked match replaces it', async () => {
    const id = await previewId([CHILI]);
    const res = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0006').send({ preview_id: id, slot: 'lunch', items: [{ idx: 0, grams: 40 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.meal.kcal).toBe(16);
    expect(tables.meal_items[0]).toMatchObject({ db_source: 'user', db_ref: 'ai', confidence: 'low', grams: 40, kcal: 16 });

    const picked = await previewId([CHILI]);
    tables.foods_cache = [{ ...FOODS.bread, fetched_at: new Date().toISOString() }];
    const swap = await request(appAs(ME))
      .post('/api/meals/photo/confirm')
      .set('Idempotency-Key', 'confirm-key-0007')
      .send({ preview_id: picked, slot: 'lunch', items: [{ idx: 0, grams: 40, db_source: 'fatsecret', db_ref: 'fs-bread' }] });
    expect(swap.status).toBe(201);
    expect(swap.body.data.meal.items[0]).toMatchObject({ db_source: 'fatsecret', db_ref: 'fs-bread', kcal: 106 });
  });

  it('replaces a row with the user’s own product: their name and per-100 g values, computed on the server, as db_source user', async () => {
    const id = await previewId([EGG_ITEM]);
    const own = { name: 'Домашній сир', per_100g: { kcal_100g: 120, protein_100g: 15, carbs_100g: 3, fat_100g: 5 } };
    const bad = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0010').send({ preview_id: id, slot: 'lunch', items: [{ idx: 0, grams: 50, db_source: 'user' }] });
    expect(bad.status).toBe(400);
    const res = await request(appAs(ME))
      .post('/api/meals/photo/confirm')
      .set('Idempotency-Key', 'confirm-key-0011')
      .send({ preview_id: id, slot: 'lunch', items: [{ idx: 0, grams: 50, db_source: 'user', ...own }] });
    expect(res.status).toBe(201);
    expect(res.body.data.meal.items[0]).toMatchObject({ name: 'Домашній сир', db_source: 'user', db_ref: null, grams: 50, kcal: 60, protein_g: 7.5, confidence: 'med', inventory_item_id: EGGS });
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it('logs a typed row counted from the user’s label kcal from the stored figures, as db_source user / db_ref label', async () => {
    const preview_id = '44444444-4444-4444-8444-444444444444';
    await store.save({
      preview_id,
      user_id: ME,
      photo_path: null,
      created_at: new Date().toISOString(),
      model: 'typed',
      items: [{ idx: 0, name: 'творог', name_en: 'cottage cheese', grams: 360, confidence: 'high', db_source: 'fatsecret', db_ref: 'fs-cc', food_name: 'Cottage Cheese', inventory_item_id: null, kcal: 508, protein_g: 40, carbs_g: 12, fat_g: 18, presets: [270, 360, 450], from_label: true, per_100g: { kcal_100g: 141, protein_100g: 11.1, carbs_100g: 3.4, fat_100g: 5 } }],
    });
    const res = await request(appAs(ME)).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0008').send({ preview_id, slot: 'snack', items: [{ idx: 0, grams: 100 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.meal.kcal).toBe(141);
    expect(res.body.data.meal.source).toBe('product');
    expect(tables.meal_items.at(-1)).toMatchObject({ db_source: 'user', db_ref: 'label', confidence: 'high', grams: 100, kcal: 141, protein_g: 11.1 });
  });

  it('cannot confirm another user’s preview', async () => {
    const id = await previewId();
    const res = await request(appAs('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')).post('/api/meals/photo/confirm').set('Idempotency-Key', 'confirm-key-0005').send({ preview_id: id, slot: 'lunch', items: [{ idx: 0, grams: 100 }] });
    expect(res.status).toBe(409);
  });
});
