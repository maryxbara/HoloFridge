/**
 * services/openFoodFactsService.ts in front of Holo's product base: a base hit
 * becomes ProductData with source 'holo', emoji and grade, and never touches
 * the network; a miss goes to the live API through the shared global bucket;
 * a spent bucket is the same "Too many requests" the upstream 429 produces.
 */

const mockLookup = jest.fn();
jest.mock('../../src/services/foodDbService', () => ({
  lookupFoodDb: (...args: unknown[]) => mockLookup(...args),
}));

const mockGet = jest.fn();
jest.mock('axios', () => ({ __esModule: true, default: { get: (...args: unknown[]) => mockGet(...args) } }));

import { fetchProductByBarcode, buildProductDataFromFoodDb } from '../../src/services/openFoodFactsService';
import { resetMemoryKV } from '../../src/nutrition/kv';

const ROW = {
  tier: 'off_products' as const,
  code: '3017620422003',
  product_name: 'Nutella',
  brands: 'Nutella, Ferrero',
  quantity: '400 g e',
  categories: ['en:breakfasts', 'en:spreads', 'en:sweet-spreads', 'en:chocolate-spreads'],
  energy_kcal: 539, energy_kj: 2252, protein: 6.3, fat: 30.9, sat_fat: 10.6, carbs: 57.5, sugars: 56.3, fibre: 0, salt: 0.107, sodium: 0.0428,
  holo_grade: 'E' as const, holo_score: 31, holo_grade_category: 'general', holo_grade_estimated: false,
  emoji: '🍯', emoji_source: 'en:sweet-spreads', serving_quantity_g: 15, serving_size: '15 g',
  names: { main: 'Nutella', de: 'Nutella Nuss-Nougat-Creme' }, has_nutrition: true,
};

beforeEach(() => {
  mockLookup.mockReset();
  mockGet.mockReset();
  resetMemoryKV();
  delete process.env.OFF_GLOBAL_PER_MINUTE;
});

describe('buildProductDataFromFoodDb', () => {
  it('maps the base row like the live path does, plus emoji, grade and serving', () => {
    const data = buildProductDataFromFoodDb(ROW)!;
    expect(data).toMatchObject({
      barcode: '3017620422003', name: 'Nutella', brand: 'Nutella, Ferrero', quantity: '400 g e', source: 'holo',
      category: 'sweets_snacks', emoji: '🍯', holo_grade: 'E', holo_score: 31, serving_g: 15,
      nutrition: { calories_per_100g: 539, protein_per_100g: 6.3, fat_per_100g: 30.9, carbs_per_100g: 57.5, sugars_per_100g: 56.3, salt_per_100g: 0.107 },
    });
  });

  it('is null for a bare barcode-index entry so the live databases still get asked', () => {
    expect(buildProductDataFromFoodDb({ ...ROW, tier: 'barcode_index', product_name: null, brands: null, names: null, has_nutrition: false })).toBeNull();
  });
});

describe('fetchProductByBarcode', () => {
  it('answers from the base without a network call', async () => {
    mockLookup.mockResolvedValue(ROW);
    const data = await fetchProductByBarcode('3017620422003');
    expect(data).toMatchObject({ source: 'holo', name: 'Nutella', emoji: '🍯' });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('goes to the live API on a miss, inside the budget', async () => {
    mockLookup.mockResolvedValue(null);
    mockGet.mockResolvedValue({ data: { status: 1, code: '1234567890128', product: { product_name: 'Test water', brands: 'Brand', categories_tags: ['en:beverages', 'en:waters'] } } });
    const data = await fetchProductByBarcode('1234567890128');
    expect(data).toMatchObject({ source: 'openfoodfacts', name: 'Brand Test water', category: 'drinks' });
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect((mockGet.mock.calls[0] as unknown[])[1]).toMatchObject({ headers: { 'User-Agent': expect.stringContaining('HoloFridge') } });
  });

  it('refuses to spend beyond the global per-minute budget', async () => {
    process.env.OFF_GLOBAL_PER_MINUTE = '1';
    mockLookup.mockResolvedValue(null);
    mockGet.mockResolvedValue({ data: { status: 0 } });
    await fetchProductByBarcode('1234567890128'); // uses the one slot
    await expect(fetchProductByBarcode('1234567890128')).rejects.toThrow('Too many requests');
    expect(mockGet).toHaveBeenCalledTimes(4); // first call: food + 3 sibling databases; second: none
  });
});
