/**
 * GET /api/products/base: Holo's product base for every plan (no FatSecret, no
 * tier gate), two characters minimum, the matched name in the caller's
 * language, the catalog's English aliases filling a short list, and an empty
 * list rather than an error when the database is unreachable.
 */

const mockSearchFoodDb = jest.fn();
jest.mock('../../src/services/foodDbService', () => ({
  ...jest.requireActual('../../src/services/foodDbService'),
  searchFoodDb: (...args: unknown[]) => mockSearchFoodDb(...args),
}));

const mockCatalogEnglishTerms = jest.fn();
jest.mock('../../src/nutrition/catalog', () => ({
  catalogEnglishTerms: (...args: unknown[]) => mockCatalogEnglishTerms(...args),
}));

jest.mock('../../src/config/supabase', () => ({ supabase: { rpc: jest.fn() } }));

import express from 'express';
import request from 'supertest';
import productsRoutes from '../../src/routes/productsRoutes';

function holoRow(code: string, product_name: string, extra: Record<string, unknown> = {}) {
  return {
    tier: 'off_products', code, product_name, brands: 'Ferrero', quantity: '400 g', categories: ['en:spreads', 'en:chocolate-spreads'],
    energy_kcal: 539, energy_kj: null, protein: 6.3, fat: 30.9, sat_fat: null, carbs: 57.5, sugars: null, fibre: null, salt: null, sodium: null,
    holo_grade: 'E', holo_score: 20, holo_grade_category: 'general', holo_grade_estimated: false,
    emoji: '🍫', emoji_source: 'en:spreads', serving_quantity_g: 15, serving_size: '15 g', names: { main: product_name, uk: 'Нутелла' }, has_nutrition: true,
    ...extra,
  };
}

function app(userId: string | null = 'u1') {
  const a = express();
  a.use((req: any, _res, next) => {
    if (userId) req.user = { id: userId };
    next();
  });
  a.use('/api/products', productsRoutes);
  return a;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSearchFoodDb.mockResolvedValue([]);
  mockCatalogEnglishTerms.mockResolvedValue([]);
});

describe('GET /api/products/base', () => {
  it('answers an empty list under two characters without touching the database', async () => {
    const res = await request(app()).get('/api/products/base?q=n').expect(200);
    expect(res.body.data).toMatchObject({ products: [], count: 0 });
    expect(mockSearchFoodDb).not.toHaveBeenCalled();
  });

  it('is open to a signed-out caller (no paid provider behind it)', async () => {
    mockSearchFoodDb.mockResolvedValue([holoRow('3017620422003', 'Nutella')]);
    const res = await request(app(null)).get('/api/products/base?q=nutella').expect(200);
    expect(res.body.data.count).toBe(1);
  });

  it('returns the matched name, nutrition per 100 g and the OFF attribution', async () => {
    mockSearchFoodDb.mockResolvedValue([holoRow('3017620422003', 'Nutella', { match_name: 'Нутелла' })]);
    const res = await request(app()).get('/api/products/base?q=нутелла&lang=ua').expect(200);
    expect(res.body.data.attribution).toBe('Data: Open Food Facts (ODbL)');
    expect(res.body.data.products[0]).toEqual({
      code: '3017620422003', name: 'Нутелла', product_name: 'Nutella', brands: 'Ferrero', quantity: '400 g',
      categories: ['en:spreads', 'en:chocolate-spreads'], emoji: '🍫',
      kcal_per_100g: 539, protein_per_100g: 6.3, fat_per_100g: 30.9, carbs_per_100g: 57.5, holo_grade: 'E',
    });
    expect(mockSearchFoodDb).toHaveBeenCalledWith('нутелла', { language: 'ua', limit: 20 });
  });

  it('falls back to the locale name when the row has no match_name', async () => {
    mockSearchFoodDb.mockResolvedValue([holoRow('3017620422003', 'Nutella')]);
    const res = await request(app()).get('/api/products/base?q=nut&lang=ua').expect(200);
    expect(res.body.data.products[0].name).toBe('Нутелла');
  });

  it('fills a short list through the catalog English aliases, without duplicates', async () => {
    mockSearchFoodDb
      .mockResolvedValueOnce([holoRow('1', 'Халумі Lidl', { match_name: 'Халумі Lidl' })])
      .mockResolvedValueOnce([holoRow('1', 'Халумі Lidl'), holoRow('2', 'Halloumi')]);
    mockCatalogEnglishTerms.mockResolvedValue(['halloumi']);
    const res = await request(app()).get('/api/products/base?q=халумі&lang=ua&limit=10').expect(200);
    expect(res.body.data.products.map((p: any) => p.code)).toEqual(['1', '2']);
    expect(mockSearchFoodDb).toHaveBeenNthCalledWith(2, 'halloumi', { language: 'en', limit: 10 });
  });

  it('does not translate for an English caller and caps the limit at 50', async () => {
    await request(app()).get('/api/products/base?q=milk&lang=en-GB&limit=500').expect(200);
    expect(mockCatalogEnglishTerms).not.toHaveBeenCalled();
    expect(mockSearchFoodDb).toHaveBeenCalledWith('milk', { language: 'en', limit: 50 });
  });

  it('ignores a malformed lang rather than failing', async () => {
    await request(app()).get('/api/products/base?q=milk&lang=%3Cscript%3E').expect(200);
    expect(mockSearchFoodDb).toHaveBeenCalledWith('milk', { language: undefined, limit: 20 });
  });
});
