/**
 * Holo's own product base in front of Open Food Facts: the RPC row is shaped
 * into Food / ProductData, a hit makes no network call and spends no bucket,
 * a miss or a nutrition-less row falls through to the live path, and an
 * unreachable database never throws.
 */

import { lookupFoodDb, normalizeFoodDbRow, foodDbName, searchFoodDb, type FoodDbProduct } from '../../src/services/foodDbService';
import { getProductByBarcode, mapFoodDbProduct } from '../../src/nutrition/off';
import { memoryKV } from '../../src/nutrition/kv';
import type { OffConfig } from '../../src/nutrition/config';
import { FakeSupabase } from './fakeSupabase';

const NUTELLA = {
  tier: 'off_products',
  code: '3017620422003',
  product_name: 'Nutella',
  brands: 'Nutella, Ferrero',
  quantity: '400 g e',
  categories: ['en:breakfasts', 'en:spreads', 'en:sweet-spreads'],
  energy_kcal: '539',
  energy_kj: 2252,
  protein: 6.3,
  fat: 30.9,
  sat_fat: 10.6,
  carbs: 57.5,
  sugars: 56.3,
  fibre: 0,
  salt: 0.107,
  sodium: 0.0428,
  holo_grade: 'E',
  holo_score: 31,
  holo_grade_category: 'general',
  holo_grade_estimated: false,
  emoji: '🍯',
  emoji_source: 'en:sweet-spreads',
  serving_quantity_g: 15,
  serving_size: '15 g',
  names: { main: 'Nutella', de: 'Nutella Nuss-Nougat-Creme', uk: 'Нутелла' },
  has_nutrition: true,
};

const config: OffConfig = {
  baseUrl: 'https://off.example/api/v2',
  userAgent: 'HoloFridge/test (contact@example.org)',
  globalPerMinute: 12,
  perUserPer10Min: 60,
  cacheDays: 30,
  timeoutMs: 1000,
};

describe('normalizeFoodDbRow', () => {
  it('types the jsonb: numeric strings become numbers, blanks become null', () => {
    const row = normalizeFoodDbRow(NUTELLA)!;
    expect(row.energy_kcal).toBe(539);
    expect(row.holo_grade).toBe('E');
    expect(row.categories).toEqual(['en:breakfasts', 'en:spreads', 'en:sweet-spreads']);
    expect(normalizeFoodDbRow({ ...NUTELLA, product_name: '  ', emoji: '' })).toMatchObject({ product_name: null, emoji: null });
  });

  it('rejects anything that is not a row', () => {
    expect(normalizeFoodDbRow(null)).toBeNull();
    expect(normalizeFoodDbRow({ code: 1 })).toBeNull();
  });

  it('picks the locale name, mapping the app locale ua to OFF uk', () => {
    const row = normalizeFoodDbRow(NUTELLA)!;
    expect(foodDbName(row, 'de-DE')).toBe('Nutella Nuss-Nougat-Creme');
    expect(foodDbName(row, 'ua')).toBe('Нутелла');
    expect(foodDbName(row, 'lt')).toBe('Nutella');
  });
});

describe('lookupFoodDb', () => {
  it('calls the RPC with digits only and returns the typed row', async () => {
    const rpc = jest.fn(async () => ({ data: NUTELLA, error: null }));
    const row = await lookupFoodDb(' 3017620422003 ', { supabase: { rpc } });
    expect(rpc).toHaveBeenCalledWith('food_lookup_barcode', { p_code: '3017620422003' });
    expect(row?.tier).toBe('off_products');
  });

  it('returns null, never throws, when the RPC errors or the client has no rpc', async () => {
    expect(await lookupFoodDb('3017620422003', { supabase: { rpc: async () => ({ data: null, error: { code: '42883', message: 'missing' } }) } })).toBeNull();
    expect(await lookupFoodDb('3017620422003', { supabase: { rpc: async () => { throw new Error('down'); } } })).toBeNull();
    expect(await lookupFoodDb('3017620422003', { supabase: new FakeSupabase() })).toBeNull();
    expect(await lookupFoodDb('12', { supabase: { rpc: jest.fn() } })).toBeNull();
  });
});

describe('searchFoodDb', () => {
  it('calls food_search_products with the trimmed query, the two-letter language and a clamped limit, keeping match_name', async () => {
    const rpc = jest.fn(async () => ({ data: [{ ...NUTELLA, match_name: 'Нутелла', match_tier: 0 }, { ...NUTELLA, code: '3017620425035', match_name: ' ' }], error: null }));
    const rows = await searchFoodDb('  нутелла ', { language: 'ua-UA', limit: 500, supabase: { rpc } });
    expect(rpc).toHaveBeenCalledWith('food_search_products', { p_query: 'нутелла', p_lang: 'ua', p_limit: 50 });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ tier: 'off_products', code: '3017620422003', energy_kcal: 539, match_name: 'Нутелла' });
    expect(rows[1].match_name).toBeUndefined();
  });

  it('defaults to twenty rows and no language, and drops rows without nutrition', async () => {
    const rpc = jest.fn(async () => ({ data: [NUTELLA, { ...NUTELLA, code: '1', has_nutrition: false }, 'junk'], error: null }));
    const rows = await searchFoodDb('nutella', { supabase: { rpc } });
    expect(rpc).toHaveBeenCalledWith('food_search_products', { p_query: 'nutella', p_lang: null, p_limit: 20 });
    expect(rows.map((r) => r.code)).toEqual(['3017620422003']);
  });

  it('returns [] and never throws: short query, no rpc on the client, missing function, database down, odd payload', async () => {
    const rpc = jest.fn();
    expect(await searchFoodDb('n', { supabase: { rpc } })).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    expect(await searchFoodDb('nutella', { supabase: new FakeSupabase() })).toEqual([]);
    expect(await searchFoodDb('nutella', { supabase: { rpc: async () => ({ data: null, error: { code: '42883', message: 'function does not exist' } }) } })).toEqual([]);
    expect(await searchFoodDb('nutella', { supabase: { rpc: async () => { throw new Error('down'); } } })).toEqual([]);
    expect(await searchFoodDb('nutella', { supabase: { rpc: async () => ({ data: { not: 'an array' }, error: null }) } })).toEqual([]);
  });
});

describe('mapFoodDbProduct', () => {
  it('builds a Food with per-100 g macros, first brand and the product serving', () => {
    const food = mapFoodDbProduct(normalizeFoodDbRow(NUTELLA)!, '3017620422003')!;
    expect(food).toMatchObject({ db_source: 'off', db_ref: '3017620422003', name: 'Nutella', brand: 'Nutella', kcal_100g: 539, protein_100g: 6.3, carbs_100g: 57.5, fat_100g: 30.9, serving_g: 15, serving_label: '15 g', barcode: '3017620422003' });
  });

  it('derives kcal from kJ when kcal is missing', () => {
    const food = mapFoodDbProduct(normalizeFoodDbRow({ ...NUTELLA, energy_kcal: null })!, '3017620422003')!;
    expect(food.kcal_100g).toBeCloseTo(538.2, 0);
  });

  it('is null for a barcode-index row (name only, no nutrition)', () => {
    const row: FoodDbProduct = normalizeFoodDbRow({ tier: 'barcode_index', code: '7797470008713', product_name: 'Flan', has_nutrition: false })!;
    expect(mapFoodDbProduct(row, '7797470008713')).toBeNull();
  });
});

describe('getProductByBarcode with Holo product base', () => {
  it('answers from the base: no fetch, no bucket spend, via holo_db', async () => {
    const fetchImpl = jest.fn();
    const store = memoryKV();
    const result = await getProductByBarcode('3017620422003', 'user-1', {
      fetch: fetchImpl as unknown as typeof fetch,
      kv: store,
      supabase: new FakeSupabase(),
      config,
      foodDb: async () => normalizeFoodDbRow(NUTELLA),
    });
    expect(result).toMatchObject({ status: 'found', via: 'holo_db', food: { name: 'Nutella', kcal_100g: 539 } });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await store.get(`off:bucket:${Math.floor(Date.now() / 60_000)}`)).toBeNull();
  });

  it('falls through to the live API when the base has the barcode without nutrition', async () => {
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify({ status: 0 }), { status: 404 }));
    const result = await getProductByBarcode('7797470008713', 'user-1', {
      fetch: fetchImpl as unknown as typeof fetch,
      kv: memoryKV(),
      supabase: new FakeSupabase(),
      config,
      foodDb: async () => normalizeFoodDbRow({ tier: 'barcode_index', code: '7797470008713', product_name: 'Flan', has_nutrition: false }),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ status: 'not_found' });
  });

  it('a base that throws is treated as a miss', async () => {
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify({ status: 0 }), { status: 404 }));
    const result = await getProductByBarcode('7797470008713', null, {
      fetch: fetchImpl as unknown as typeof fetch,
      kv: memoryKV(),
      supabase: new FakeSupabase(),
      config,
      foodDb: async () => { throw new Error('rpc down'); },
    });
    expect(result).toEqual({ status: 'not_found' });
  });
});
