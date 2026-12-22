/**
 * S10 Cook it anyway routes: Standard sees table swaps only (adapt is locked),
 * swaps come from the fridge with nutrition recomputed from the database,
 * expired / allergen items are never offered end to end, Premium adapt rejects
 * model replacements outside the offered ids, saves the variant once per
 * swap_hash, marks it seen, and replays on the same Idempotency-Key.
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
let nextId = 1;

function builder(table: string) {
  const rows = () => (tables[table] ??= []);
  let filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  let payload: Row[] = [];
  let conflict: string[] = [];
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
        if (table === 'action_commits' && rows().some((r) => r.actor_id === row.actor_id && r.operation === row.operation && r.idempotency_key === row.idempotency_key)) return { __dup: true };
        rows().push(row);
        return { ...row };
      });
      if (data.some((d: Row) => d.__dup)) return { data: null, error: { code: '23505' } };
    } else if (op === 'upsert') {
      data = payload.map((p) => {
        const idx = rows().findIndex((r) => conflict.every((c) => r[c] === p[c]));
        if (idx >= 0) return (rows()[idx] = { ...rows()[idx], ...p });
        const row = { id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`, ...p };
        rows().push(row);
        return row;
      });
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
    order: () => b,
    limit: (n: number) => ((limit = n), b),
    single: () => ((single = 'single'), b),
    maybeSingle: () => ((single = 'maybe'), b),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), b),
    upsert: (p: Row | Row[], o?: { onConflict?: string }) => ((op = 'upsert'), (payload = Array.isArray(p) ? p : [p]), (conflict = (o?.onConflict ?? '').split(',').map((s) => s.trim()).filter(Boolean)), b),
    update: (p: Row) => ((op = 'update'), (patch = p), b),
    delete: () => ((op = 'delete'), b),
    then: (ok: (v: any) => any, ko?: (e: any) => any) => Promise.resolve(run()).then(ok, ko),
  };
  return b;
}
const db = { from: (t: string) => builder(t) };
jest.mock('../../src/config/supabase', () => ({ supabase: { from: (t: string) => builder(t) } }));

import express from 'express';
import request from 'supertest';
import { createSwapRoutes } from '../../src/routes/swapRoutes';
import { AiCallError } from '../../src/ai/errors';
import type { FeatureCheckResult } from '../../src/utils/userTier';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RECIPE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const YOG = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const KEF = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OIL = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CHK = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

let consent = true;
let spendResult: FeatureCheckResult = { allowed: true, planId: 'premium' };
const spend = jest.fn(async () => spendResult);
const ai = jest.fn();

const FOODS: Record<string, any> = {
  'chicken breast': { db_source: 'fatsecret', db_ref: 'fs-1', name: 'Chicken breast', kcal_100g: 165, protein_100g: 31, carbs_100g: 0, fat_100g: 3.6 },
  'sour cream': { db_source: 'fatsecret', db_ref: 'fs-2', name: 'Sour cream', kcal_100g: 198, protein_100g: 2.4, carbs_100g: 4.6, fat_100g: 19 },
  butter: { db_source: 'fatsecret', db_ref: 'fs-3', name: 'Butter', kcal_100g: 717, protein_100g: 0.9, carbs_100g: 0.1, fat_100g: 81 },
  'greek yogurt': { db_source: 'fatsecret', db_ref: 'fs-4', name: 'Greek yogurt', kcal_100g: 59, protein_100g: 10, carbs_100g: 3.6, fat_100g: 0.4 },
  kefir: { db_source: 'fatsecret', db_ref: 'fs-5', name: 'Kefir', kcal_100g: 41, protein_100g: 3.3, carbs_100g: 4.5, fat_100g: 1 },
  'olive oil': { db_source: 'fatsecret', db_ref: 'fs-6', name: 'Olive oil', kcal_100g: 884, protein_100g: 0, carbs_100g: 0, fat_100g: 100 },
};
const groundFn = jest.fn(async (req: { name?: string | null }) => {
  const f = FOODS[(req.name ?? '').toLowerCase()];
  return f ? { status: 'matched', food: f, via: 'cache' } : { status: 'unmatched', reason: 'no_match' };
});

const NOW = new Date('2026-10-06T12:00:00Z');
function app() {
  const router = createSwapRoutes({ supabase: db, hasAiConsent: async () => consent, ai: ai as any, ground: groundFn as any, spend: spend as any, now: () => NOW });
  const a = express();
  a.use(express.json());
  a.use('/api/recipes', router);
  return a;
}

function seed() {
  for (const k of Object.keys(tables)) delete tables[k];
  tables.recipes_core = [{
    id: RECIPE, recipe_key: 'chicken-stroganoff', title: 'Chicken stroganoff', servings: 2, nutrition_source: 'db_computed', kcal_per_serving: 600,
    ingredients: [{ name: 'Chicken breast', quantity: 400, unit: 'g' }, { name: 'Sour cream', quantity: 200, unit: 'g' }, { name: 'Butter', quantity: 40, unit: 'g' }],
    steps: ['Brown the chicken in butter.', 'Stir in the sour cream.'],
  }];
  tables.substitution_rules = [
    { id: 'r1', role: 'dairy', from_name: 'sour cream', to_name: 'greek yogurt', ratio: 1, note_key: 'tangier', active: true },
    { id: 'r2', role: 'dairy', from_name: 'sour cream', to_name: 'kefir', ratio: 0.75, note_key: 'thinner', active: true },
    { id: 'r3', role: 'fats', from_name: 'butter', to_name: 'olive oil', ratio: 0.75, note_key: 'lighter', active: true },
  ];
  tables.inventory_items = [
    { id: CHK, user_id: ME, name: 'Chicken breast', quantity: 500, unit: 'g', expiration_date: '2026-10-10' },
    { id: YOG, user_id: ME, name: 'Greek yogurt', quantity: 400, unit: 'g', expiration_date: '2026-10-12' },
    { id: KEF, user_id: ME, name: 'Kefir', quantity: 500, unit: 'ml', expiration_date: '2026-10-01' }, // expired
    { id: OIL, user_id: ME, name: 'Olive oil', quantity: 500, unit: 'ml', expiration_date: null },
  ];
  tables.user_settings = [{ user_id: ME, allergies: [] }];
}

beforeEach(() => {
  seed();
  consent = true;
  spendResult = { allowed: true, planId: 'premium' };
  spend.mockClear();
  ai.mockReset();
  groundFn.mockClear();
});

describe('POST /api/recipes/:key/swaps', () => {
  it('Standard: table swaps from the fridge, expired kefir never offered; nutrition only for the taps', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const res = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({});
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.recipe_key).toBe('chicken-stroganoff');
    expect(d.available).toEqual(['Chicken breast']);
    expect(d.mains).toEqual([]);
    expect(d.swaps.map((s: any) => s.missing)).toEqual(['Sour cream', 'Butter']);
    expect(d.swaps[0].options.map((o: any) => o.inventory_item_id)).toEqual([YOG]);
    expect(d.swaps[1].options[0]).toMatchObject({ inventory_item_id: OIL, grams: 30 });
    // The preview must not wait on grounding. Numbers arrive with the taps.
    expect(d.nutrition).toBeNull();
    expect(d.variant_key).toBeNull();
    expect(ai).not.toHaveBeenCalled();

    const tapped = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({
      choices: [{ missing: 'Sour cream', inventory_item_id: YOG }, { missing: 'Butter', inventory_item_id: OIL }],
    });
    // original per serving: items round first (660 + 396 + 287) / 2 = 671.5 → 672
    // adapted: (660 + 118 + 265) / 2 = 521.5 → 522
    expect(tapped.body.data.nutrition.original_per_serving.kcal).toBe(672);
    expect(tapped.body.data.nutrition.adapted_per_serving.kcal).toBe(522);
    expect(tapped.body.data.nutrition.kcal_diff).toBe(-150);
    expect(tapped.body.data.variant_key).toMatch(/^chicken-stroganoff#[0-9a-f]{16}$/);
  });

  it('an allergen in the profile removes the swap end to end; Free is locked', async () => {
    tables.user_settings = [{ user_id: ME, allergies: ['dairy'] }];
    mockGetUserPlan.mockResolvedValue('standard');
    const res = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.swaps.map((s: any) => s.missing)).toEqual(['Butter']);
    expect(res.body.data.unresolved).toEqual(['Sour cream']);

    mockGetUserPlan.mockResolvedValue('free');
    const locked = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({});
    expect(locked.status).toBe(403);
    expect(locked.body).toMatchObject({ error: 'feature_locked', featureKey: 'recipe_swaps', requiredPlan: 'standard' });
  });

  it('accepts a recipe snapshot for recipes the library does not hold; nutrition null when an ingredient does not ground', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const res = await request(app()).post('/api/recipes/custom-123/swaps').set('x-user', ME).send({
      title: 'Garlic bread', servings: 2,
      ingredients: [{ name: 'Baguette', quantity: 1, unit: 'pcs' }, { name: 'Butter', quantity: 50, unit: 'g' }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.swaps.map((s: any) => s.missing)).toEqual(['Butter']);
    expect(res.body.data.nutrition).toBeNull();
    const missing = await request(app()).post('/api/recipes/unknown-key/swaps').set('x-user', ME).send({});
    expect(missing.status).toBe(404);
  });

  it('with choices counts only the swaps the user tapped; none tapped is no numbers; a foreign id is 422', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const one = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({ choices: [{ missing: 'Butter', inventory_item_id: OIL }] });
    expect(one.status).toBe(200);
    // Butter → olive oil only: (660 + 396 + 265) / 2 = 660.5 → 661, sour cream stays.
    expect(one.body.data.nutrition.adapted_per_serving.kcal).toBe(661);
    expect(one.body.data.nutrition.kcal_diff).toBe(-11);
    expect(one.body.data.swaps.map((s: any) => s.missing)).toEqual(['Sour cream', 'Butter']);
    expect(one.body.data.counted).toEqual(['Butter']);

    const none = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({ choices: [] });
    expect(none.body.data.nutrition).toBeNull();
    expect(none.body.data.variant_key).toBeNull();

    const bad = await request(app()).post(`/api/recipes/${RECIPE}/swaps`).set('x-user', ME).send({ choices: [{ missing: 'Butter', inventory_item_id: KEF }] });
    expect(bad.status).toBe(422);
    expect(ai).not.toHaveBeenCalled();
  });
});

describe('POST /api/recipes/:key/adapt', () => {
  it('Standard is locked; Premium needs consent and a key', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const locked = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0000').send({});
    expect(locked.status).toBe(403);
    expect(locked.body.featureKey).toBe('recipe_adapt');

    mockGetUserPlan.mockResolvedValue('premium');
    const noKey = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).send({});
    expect(noKey.status).toBe(400);
    consent = false;
    const noConsent = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0001').send({});
    expect(noConsent.status).toBe(403);
    expect(noConsent.body.code).toBe('AI_CONSENT_REQUIRED');
    expect(ai).not.toHaveBeenCalled();
  });

  it('rejects a replacement outside the offered ids and does not save a variant', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    ai.mockResolvedValueOnce({ data: { swaps: [{ missing_ingredient: 'Sour cream', inventory_item_id: KEF, grams: 150, effect_note: 'thinner' }], steps: ['x'], unresolved: [] }, model: 'test' });
    const res = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0002').send({});
    expect(res.status).toBe(503);
    expect(tables.recipe_adaptations ?? []).toHaveLength(0);
    expect(spend).toHaveBeenCalledWith(ME, 'recipes.adapt');
  });

  it('adapts with database nutrition, saves the variant, marks it seen, replays the same key, reuses the hash', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    ai.mockResolvedValue({ data: {
      swaps: [
        { missing_ingredient: 'Sour cream', inventory_item_id: YOG, grams: 200, effect_note: 'a little tangier' },
        { missing_ingredient: 'Butter', inventory_item_id: OIL, grams: 30, effect_note: 'lighter' },
      ],
      steps: ['Brown the chicken in olive oil.', 'Stir in the yogurt off the heat.'],
      unresolved: [],
    }, model: 'test' });

    const res = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0003').send({ choices: [{ missing: 'Sour cream', inventory_item_id: YOG }] });
    expect(res.status).toBe(201);
    const d = res.body.data;
    expect(d.variant_key).toMatch(/^chicken-stroganoff#/);
    expect(d.ingredients.filter((i: any) => i.swapped).map((i: any) => i.name)).toEqual(['Greek yogurt', 'Olive oil']);
    expect(d.steps[0]).toBe('Brown the chicken in olive oil.');
    expect(d.nutrition.adapted_per_serving.kcal).toBe(522);
    expect(d.nutrition.kcal_diff).toBe(-150);
    expect(d.swaps[0].effect_note).toBe('a little tangier');
    expect(tables.recipe_adaptations).toHaveLength(1);
    expect(tables.seen_recipes).toHaveLength(1);
    expect(tables.seen_recipes[0].recipe_key).toBe(d.variant_key);
    expect(ai).toHaveBeenCalledTimes(1);
    expect(spend).toHaveBeenCalledTimes(1);

    const replay = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0003').send({ choices: [{ missing: 'Sour cream', inventory_item_id: YOG }] });
    expect(replay.status).toBe(201);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(ai).toHaveBeenCalledTimes(1);

    const again = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0004').send({ choices: [{ missing: 'Sour cream', inventory_item_id: YOG }] });
    expect(again.status).toBe(200);
    expect(again.body.data.cached).toBe(true);
    expect(ai).toHaveBeenCalledTimes(1);
    expect(spend).toHaveBeenCalledTimes(1);
    expect(tables.recipe_adaptations).toHaveLength(1);
  });

  it('a choice outside the offered options is 422; a provider outage is 503', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    const bad = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0005').send({ choices: [{ missing: 'Sour cream', inventory_item_id: KEF }] });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('SWAP_NOT_OFFERED');

    ai.mockRejectedValueOnce(new AiCallError('PROVIDER_UNAVAILABLE', 'recipe_adapt', 'down'));
    const down = await request(app()).post(`/api/recipes/${RECIPE}/adapt`).set('x-user', ME).set('Idempotency-Key', 'idem-key-0006').send({});
    expect(down.status).toBe(503);
  });
});

describe('GET /api/recipes/swaps/rules', () => {
  it('Standard+ reads the active rules for the list chip', async () => {
    mockGetUserPlan.mockResolvedValue('standard');
    const res = await request(app()).get('/api/recipes/swaps/rules').set('x-user', ME);
    expect(res.status).toBe(200);
    expect(res.body.data.rules).toHaveLength(3);
    expect(res.body.data.rules[0]).toEqual({ from_name: 'sour cream', to_name: 'greek yogurt', ratio: 1, role: 'dairy' });
    const anon = await request(app()).get('/api/recipes/swaps/rules');
    expect(anon.status).toBe(401);
  });
});
