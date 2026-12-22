/**
 * /api/foods and /api/nutrition: Free is refused (D1: Kcal is Standard+), the
 * search needs three characters, merges FatSecret with Holo's product base
 * (translating the typed word through the catalog's aliases when the caller's
 * language finds little) and falls back to ingredient_catalog only when both
 * are empty, barcodes are validated before any lookup, and the goal is written
 * from the formula on the server.
 */

const mockGetUserPlan = jest.fn();
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

const mockSearchFoods = jest.fn();
jest.mock('../../src/nutrition/fatsecret', () => ({
  ...jest.requireActual('../../src/nutrition/fatsecret'),
  searchFoods: (...args: unknown[]) => mockSearchFoods(...args),
}));

const mockGroundByBarcode = jest.fn();
jest.mock('../../src/nutrition/ground', () => ({
  groundByBarcode: (...args: unknown[]) => mockGroundByBarcode(...args),
}));

const mockSearchCatalog = jest.fn();
const mockCatalogEnglishTerms = jest.fn();
jest.mock('../../src/nutrition/catalog', () => ({
  searchCatalog: (...args: unknown[]) => mockSearchCatalog(...args),
  catalogEnglishTerms: (...args: unknown[]) => mockCatalogEnglishTerms(...args),
}));

const mockSearchFoodDb = jest.fn();
jest.mock('../../src/services/foodDbService', () => ({
  ...jest.requireActual('../../src/services/foodDbService'),
  searchFoodDb: (...args: unknown[]) => mockSearchFoodDb(...args),
}));

/** A food_search_products row as foodDbService hands it over (already normalised). */
function holoRow(code: string, product_name: string, extra: Record<string, unknown> = {}) {
  return {
    tier: 'off_products', code, product_name, brands: 'Lidl', quantity: null, categories: null,
    energy_kcal: 320, energy_kj: null, protein: 22, fat: 25, sat_fat: null, carbs: 2, sugars: null, fibre: null, salt: null, sodium: null,
    holo_grade: 'E', holo_score: 30, holo_grade_category: 'general', holo_grade_estimated: false,
    emoji: '🧀', emoji_source: 'en:cheeses', serving_quantity_g: 30, serving_size: '30 g', names: null, has_nutrition: true,
    ...extra,
  };
}

const mockConfigured = jest.fn(() => true);
jest.mock('../../src/nutrition/config', () => ({
  ...jest.requireActual('../../src/nutrition/config'),
  fatsecretConfigured: () => mockConfigured(),
}));

const goalRows: Record<string, any> = {};
jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'user_nutrition_goal') throw new Error(`unexpected table ${table}`);
      let userId: string | null = null;
      let pending: any = null;
      const b: any = {
        select: () => b,
        eq: (_c: string, v: string) => ((userId = v), b),
        upsert: (row: any) => ((pending = row), b),
        maybeSingle: async () => ({ data: userId && goalRows[userId] ? goalRows[userId] : null, error: null }),
        // Postgres checks NOT NULL on the proposed tuple before ON CONFLICT resolves (23502),
        // so the upsert payload must carry every NOT NULL column even for an existing row.
        single: async () => {
          if (pending.kcal_target == null || pending.method == null) return { data: null, error: { code: '23502', message: 'null value in column violates not-null constraint' } };
          goalRows[pending.user_id] = { ...(goalRows[pending.user_id] ?? {}), ...pending };
          return { data: goalRows[pending.user_id], error: null };
        },
      };
      return b;
    },
  },
}));

import express from 'express';
import request from 'supertest';
import { foodsRouter, mergeSearchResults, nutritionRouter } from '../../src/routes/nutritionRoutes';

function appAs(userId: string | null) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  app.use('/api/foods', foodsRouter);
  app.use('/api/nutrition', nutritionRouter);
  return app;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserPlan.mockResolvedValue('standard');
  mockConfigured.mockReturnValue(true);
  mockSearchCatalog.mockResolvedValue([{ db_source: 'catalog', db_ref: 'chickenbreast', name: 'Chicken Breast' }]);
  mockCatalogEnglishTerms.mockResolvedValue([]);
  mockSearchFoodDb.mockResolvedValue([]);
  for (const k of Object.keys(goalRows)) delete goalRows[k];
});

describe('GET /api/foods/search', () => {
  it('401 signed out', async () => {
    await request(appAs(null)).get('/api/foods/search?q=chicken').expect(401);
  });

  it('403 feature_locked for Free (D1)', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(403);
    expect(res.body).toMatchObject({ error: 'feature_locked', requiredPlan: 'standard' });
    expect(mockSearchFoods).not.toHaveBeenCalled();
  });

  it('400 under three characters', async () => {
    const res = await request(appAs('u1')).get('/api/foods/search?q=ch').expect(400);
    expect(res.body.code).toBe('INVALID_QUERY');
    expect(mockSearchFoods).not.toHaveBeenCalled();
  });

  it('searches ingredient_catalog with USDA attribution when FatSecret is not configured', async () => {
    mockConfigured.mockReturnValue(false);
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken&language=UA').expect(200);
    expect(res.body.data).toMatchObject({ attribution: 'Data: USDA FoodData Central' });
    expect(res.body.data.items[0]).toMatchObject({ db_source: 'catalog', db_ref: 'chickenbreast' });
    expect(mockSearchFoods).not.toHaveBeenCalled();
    expect(mockSearchCatalog).toHaveBeenCalledWith('chicken', 20, { language: 'ua' });
  });

  it('returns FatSecret hits with attribution, passing region and language', async () => {
    mockSearchFoods.mockResolvedValue([{ db_source: 'fatsecret', db_ref: '1641', name: 'Chicken Breast' }]);
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken&mode=meal&region=lt&language=LT').expect(200);
    expect(res.body.data).toMatchObject({ mode: 'meal', attribution: 'Powered by fatsecret Platform API' });
    expect(res.body.data.items).toHaveLength(1);
    expect(mockSearchFoods).toHaveBeenCalledWith('chicken', { region: 'LT', language: 'lt', maxResults: 20 });
  });

  it('falls back to ingredient_catalog when the provider throws', async () => {
    mockSearchFoods.mockRejectedValue(new Error('down'));
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(200);
    expect(res.body.data.attribution).toBe('Data: USDA FoodData Central');
    expect(mockSearchCatalog).toHaveBeenCalled();
  });

  it('falls back to ingredient_catalog when FatSecret finds nothing', async () => {
    mockSearchFoods.mockResolvedValue([]);
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(200);
    expect(res.body.data.items[0].db_source).toBe('catalog');
  });

  it('does not touch the catalog when FatSecret answers', async () => {
    mockSearchFoods.mockResolvedValue([{ db_source: 'fatsecret', db_ref: '1641', name: 'Chicken Breast' }]);
    await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(200);
    expect(mockSearchCatalog).not.toHaveBeenCalled();
  });

  describe("Holo's product base", () => {
    it('answers from the product base alone when FatSecret has nothing, as OFF foods with the matched name', async () => {
      mockSearchFoods.mockResolvedValue([]);
      mockSearchFoodDb.mockResolvedValue([holoRow('4056489000013', 'Halloumi'), holoRow('5000000000012', 'Grill cheese', { match_name: 'Халумі для грилю', names: { main: 'Grill cheese', uk: 'Халумі для грилю' } })]);
      const res = await request(appAs('u1')).get('/api/foods/search?q=%D1%85%D0%B0%D0%BB%D1%83%D0%BC%D1%96&language=uk').expect(200);
      expect(res.body.data.attribution).toBe('Data: Open Food Facts (ODbL)');
      expect(res.body.data.items).toEqual([
        expect.objectContaining({ db_source: 'off', db_ref: '4056489000013', barcode: '4056489000013', name: 'Halloumi', brand: 'Lidl', kcal_100g: 320, protein_100g: 22, carbs_100g: 2, fat_100g: 25, serving_g: 30 }),
        expect.objectContaining({ db_ref: '5000000000012', name: 'Халумі для грилю' }),
      ]);
      expect(mockSearchFoodDb).toHaveBeenCalledWith('халумі', { language: 'uk', limit: 20 });
      expect(mockSearchCatalog).not.toHaveBeenCalled();
    });

    it('translates the typed word through the catalog aliases when the caller language finds little', async () => {
      mockSearchFoods.mockResolvedValue([]);
      mockCatalogEnglishTerms.mockResolvedValue(['halloumi']);
      mockSearchFoodDb.mockImplementation(async (q: string) => (q === 'halloumi' ? [holoRow('4056489000013', 'Halloumi')] : []));
      const res = await request(appAs('u1')).get('/api/foods/search?q=%D1%85%D0%B0%D0%BB%D1%83%D0%BC%D1%96&language=uk').expect(200);
      expect(res.body.data.items.map((i: any) => i.name)).toEqual(['Halloumi']);
      expect(mockCatalogEnglishTerms).toHaveBeenCalledWith('халумі', { language: 'uk' });
      expect(mockSearchFoodDb).toHaveBeenCalledWith('halloumi', { language: 'en', limit: 20 });
    });

    it('does not translate when the caller language already fills half the list, or when no language is given', async () => {
      mockSearchFoods.mockResolvedValue([]);
      mockSearchFoodDb.mockResolvedValue(Array.from({ length: 10 }, (_, i) => holoRow(`400000000000${i}`, `Milch ${i}`)));
      await request(appAs('u1')).get('/api/foods/search?q=milch&language=de').expect(200);
      expect(mockCatalogEnglishTerms).not.toHaveBeenCalled();
      mockSearchFoodDb.mockResolvedValue([]);
      await request(appAs('u1')).get('/api/foods/search?q=milch').expect(200);
      expect(mockCatalogEnglishTerms).not.toHaveBeenCalled();
    });

    it('merges FatSecret and the product base with both attributions, one row per barcode', async () => {
      mockSearchFoods.mockResolvedValue([
        { db_source: 'fatsecret', db_ref: '1', name: 'Halloumi' },
        { db_source: 'fatsecret', db_ref: '2', name: 'Halloumi Cheese', barcode: '4056489000013' },
      ]);
      mockSearchFoodDb.mockResolvedValue([holoRow('4056489000013', 'Halloumi'), holoRow('5000000000012', 'Halloumi light')]);
      const res = await request(appAs('u1')).get('/api/foods/search?q=halloumi').expect(200);
      expect(res.body.data.attribution).toBe('Powered by fatsecret Platform API · Data: Open Food Facts (ODbL)');
      expect(res.body.data.items.map((i: any) => `${i.db_source}:${i.db_ref}`)).toEqual(['fatsecret:1', 'fatsecret:2', 'off:5000000000012']);
    });

    it('still falls back to the catalog when FatSecret and the product base are both empty', async () => {
      mockSearchFoods.mockResolvedValue([]);
      const res = await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(200);
      expect(res.body.data).toMatchObject({ attribution: 'Data: USDA FoodData Central' });
      expect(res.body.data.items[0].db_source).toBe('catalog');
    });
  });
});

describe('mergeSearchResults', () => {
  const fs = (n: number) => Array.from({ length: n }, (_, i) => ({ db_source: 'fatsecret', db_ref: `f${i}`, name: `F${i}` })) as any[];
  const holo = (n: number) => Array.from({ length: n }, (_, i) => ({ db_source: 'off', db_ref: `h${i}`, name: `H${i}`, barcode: `h${i}` })) as any[];

  it("lets FatSecret open the list but Holo's products start by row nine, then fills with the rest of FatSecret", () => {
    const out = mergeSearchResults(fs(20), holo(5));
    expect(out.map((f) => f.db_ref).slice(6, 14)).toEqual(['f6', 'f7', 'h0', 'h1', 'h2', 'h3', 'h4', 'f8']);
    expect(out).toHaveLength(20);
  });

  it('caps at the limit', () => {
    expect(mergeSearchResults(fs(20), holo(20))).toHaveLength(20);
    expect(mergeSearchResults(fs(3), holo(2), 4)).toHaveLength(4);
  });

  it('503 entitlement_check_failed when the plan cannot be read (fails closed)', async () => {
    mockGetUserPlan.mockRejectedValue(new Error('db'));
    const res = await request(appAs('u1')).get('/api/foods/search?q=chicken').expect(503);
    expect(res.body.error).toBe('entitlement_check_failed');
  });
});

describe('GET /api/foods/barcode/:gtin', () => {
  it('400 INVALID_BARCODE before any lookup', async () => {
    const res = await request(appAs('u1')).get('/api/foods/barcode/4820001234568').expect(400);
    expect(res.body.code).toBe('INVALID_BARCODE');
    expect(mockGroundByBarcode).not.toHaveBeenCalled();
  });

  it('401 signed out', async () => {
    await request(appAs(null)).get('/api/foods/barcode/4820001234565').expect(401);
  });

  it('200 with the food and its attribution', async () => {
    mockGroundByBarcode.mockResolvedValue({ status: 'matched', via: 'off', food: { db_source: 'off', db_ref: '4820001234565', name: 'Kefir' } });
    const res = await request(appAs('u1')).get('/api/foods/barcode/4820001234565').expect(200);
    expect(res.body.data).toMatchObject({ via: 'off', attribution: 'Data: Open Food Facts (ODbL)' });
    expect(mockGroundByBarcode).toHaveBeenCalledWith({ barcode: '4820001234565', userId: 'u1', region: null, language: null });
  });

  it('404 / 429 / 503 by outcome', async () => {
    mockGroundByBarcode.mockResolvedValueOnce({ status: 'unmatched', reason: 'no_match' });
    await request(appAs('u1')).get('/api/foods/barcode/4820001234565').expect(404);
    mockGroundByBarcode.mockResolvedValueOnce({ status: 'unmatched', reason: 'rate_limited' });
    const r = await request(appAs('u1')).get('/api/foods/barcode/4820001234565').expect(429);
    expect(r.headers['retry-after']).toBe('60');
    mockGroundByBarcode.mockResolvedValueOnce({ status: 'unmatched', reason: 'provider_unavailable' });
    await request(appAs('u1')).get('/api/foods/barcode/4820001234565').expect(503);
  });
});

describe('/api/nutrition/goal', () => {
  it('403 for Free on read and write', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1')).get('/api/nutrition/goal').expect(403);
    await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'manual', kcal_target: 2000 }).expect(403);
  });

  it('GET returns null before any goal is set', async () => {
    const res = await request(appAs('u1')).get('/api/nutrition/goal').expect(200);
    expect(res.body.data.goal).toBeNull();
  });

  it('PUT manual stores the target and clears formula inputs', async () => {
    const res = await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'manual', kcal_target: 2000, protein_g: 120 }).expect(200);
    expect(res.body.data.goal).toMatchObject({ user_id: 'u1', method: 'manual', kcal_target: 2000, protein_g: 120, sex: null, weight_kg: null });
    const read = await request(appAs('u1')).get('/api/nutrition/goal').expect(200);
    expect(read.body.data.goal.kcal_target).toBe(2000);
  });

  it('PUT formula computes Mifflin-St Jeor on the server (80 kg / 180 cm / 30 y, moderate → 2760)', async () => {
    const birthYear = new Date().getUTCFullYear() - 30;
    const res = await request(appAs('u1'))
      .put('/api/nutrition/goal')
      .send({ method: 'formula', sex: 'male', birth_year: birthYear, height_cm: 180, weight_kg: 80, activity_level: 'moderate' })
      .expect(200);
    expect(res.body.data.goal).toMatchObject({ method: 'formula', kcal_target: 2760, sex: 'male', activity_level: 'moderate' });
  });

  it('PUT rejects a client-supplied target on the formula path and out-of-range manual targets', async () => {
    const r1 = await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'formula', kcal_target: 100 }).expect(400);
    expect(r1.body.code).toBe('INVALID_GOAL');
    await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'manual', kcal_target: 100 }).expect(400);
    await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'other' }).expect(400);
  });
});

describe('/api/nutrition/weight-goal', () => {
  const birthYear = new Date().getUTCFullYear() - 30;
  const man = { method: 'formula', sex: 'male', birth_year: birthYear, height_cm: 180, weight_kg: 80, activity_level: 'moderate' };
  const measurements = { sex: 'male', birth_year: birthYear, height_cm: 180, weight_kg: 80, activity_level: 'moderate' };

  it('is Standard+ like the goal', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5 }).expect(403);
  });

  it('save only: stores goal and pace, returns the suggestion, leaves the target at upkeep', async () => {
    await request(appAs('u1')).put('/api/nutrition/goal').send(man).expect(200);
    const res = await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5 }).expect(200);
    expect(res.body.data.goal).toMatchObject({ kcal_target: 2760, goal_weight_kg: 76, pace_kg_week: 0.5, weight_goal_applied: false });
    expect(res.body.data.goal.weight_goal).toEqual({ tdee: 2760, direction: 'lose', deficit: 550, suggested_kcal: 2210, weeks: 8, floored: false });
    const read = await request(appAs('u1')).get('/api/nutrition/goal').expect(200);
    expect(read.body.data.goal.weight_goal.suggested_kcal).toBe(2210);
  });

  it('apply writes the suggestion into the target and a later formula save keeps following it', async () => {
    await request(appAs('u1')).put('/api/nutrition/goal').send(man).expect(200);
    const res = await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5, apply: true }).expect(200);
    expect(res.body.data.goal).toMatchObject({ kcal_target: 2210, weight_goal_applied: true });
    // New weight typed on the kcal goal page: still 550 under the new upkeep, not back to plain TDEE.
    const again = await request(appAs('u1')).put('/api/nutrition/goal').send({ ...man, weight_kg: 78 }).expect(200);
    expect(again.body.data.goal.kcal_target).toBe(again.body.data.goal.weight_goal.suggested_kcal);
    expect(again.body.data.goal.kcal_target).toBeLessThan(2760);
    // A typed manual target is the user's own number and switches Apply off.
    const manual = await request(appAs('u1')).put('/api/nutrition/goal').send({ method: 'manual', kcal_target: 2000 }).expect(200);
    expect(manual.body.data.goal).toMatchObject({ kcal_target: 2000, weight_goal_applied: false });
  });

  it('without measurements on the row it needs them in the body, and creates the goal row from them', async () => {
    const missing = await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5 }).expect(400);
    expect(missing.body.code).toBe('MEASUREMENTS_REQUIRED');
    const res = await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5, measurements }).expect(200);
    expect(res.body.data.goal).toMatchObject({ method: 'formula', kcal_target: 2760, sex: 'male', goal_weight_kg: 76, weight_goal_applied: false });
  });

  it('clearing drops goal and pace and leaves the target alone; a bad pace is refused', async () => {
    await request(appAs('u1')).put('/api/nutrition/goal').send(man).expect(200);
    await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 0.5, apply: true }).expect(200);
    const res = await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: null, pace_kg_week: null }).expect(200);
    expect(res.body.data.goal).toMatchObject({ kcal_target: 2210, goal_weight_kg: null, pace_kg_week: null, weight_goal_applied: false, weight_goal: null });
    await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: 1 }).expect(400);
    await request(appAs('u1')).put('/api/nutrition/weight-goal').send({ goal_weight_kg: 76, pace_kg_week: null }).expect(400);
  });
});
