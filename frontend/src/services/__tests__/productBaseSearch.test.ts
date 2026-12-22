/**
 * Holo's product base in the grids and in the nutrition lookup.
 *
 * A base row becomes a tile with the pack's name in the user's language, the
 * right fridge section from its Open Food Facts categories, and its label
 * nutrition; it merges and deduplicates with curated and catalog rows like any
 * other suggestion. The nutrition fallback accepts an exact name only.
 */

const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 'signed-in' } }) },
}));
jest.mock('react-i18next', () => ({ ...jest.requireActual('react-i18next'), getI18n: () => ({ language: 'ua' }) }));

import type { ProductSuggestion } from '@/data/manualAddSuggestions';
import {
  baseProductToSuggestion,
  inventoryCategoryForOff,
  isBaseProductSuggestion,
  searchProductBase,
  type BaseProduct,
} from '@/services/productBaseSearchService';
import {
  lookupNutritionInBase,
  mergeProductSearchResults,
  productDisplayName,
} from '@/services/productSearchService';

const base = (overrides: Partial<BaseProduct> = {}): BaseProduct => ({
  code: '3017620422003',
  name: 'Нутелла',
  product_name: 'Nutella',
  brands: 'Ferrero',
  quantity: '400 g',
  categories: ['en:spreads', 'en:sweet-spreads', 'en:hazelnut-spreads'],
  emoji: '🍫',
  kcal_per_100g: 539,
  protein_per_100g: 6.3,
  fat_per_100g: 30.9,
  carbs_per_100g: 57.5,
  holo_grade: 'E',
  ...overrides,
});

const translate = (key: string, fallback: string): string =>
  ({ 'products.milk': 'Молоко' } as Record<string, string>)[key] ?? fallback;

beforeEach(() => {
  mockGet.mockReset();
});

describe('base row → suggestion', () => {
  it('shows the pack name in the user language and keeps it as the stored name', () => {
    const s = baseProductToSuggestion(base());
    expect(productDisplayName(s, translate)).toBe('Нутелла');
    expect(s.defaultName).toBe('Нутелла');
    expect(s.id).toBe('base-3017620422003');
    expect(isBaseProductSuggestion(s)).toBe(true);
  });

  it('carries the label nutrition and the base emoji', () => {
    const s = baseProductToSuggestion(base());
    expect(s.kcalPer100g).toBe(539);
    expect(s.carbsPer100g).toBe(57.5);
    expect(s.emoji).toBe('🍫');
  });

  it('files a spread under baking in the pantry, a yogurt under dairy in the fridge', () => {
    expect(baseProductToSuggestion(base())).toMatchObject({ defaultCategory: 'baking', defaultLocation: 'pantry' });
    const yogurt = baseProductToSuggestion(base({ categories: ['en:dairies', 'en:fermented-foods', 'en:yogurts'] }));
    expect(yogurt).toMatchObject({ defaultCategory: 'dairy_eggs', defaultLocation: 'fridge' });
  });

  it('reads categories from the most specific tag and does not confuse look-alike words', () => {
    expect(inventoryCategoryForOff(['en:plant-based-foods', 'en:peanut-butters'])).toBe('baking');
    expect(inventoryCategoryForOff(['en:vegetables', 'en:eggplants'])).toBe('vegetables_fruits');
    expect(inventoryCategoryForOff(['en:beverages', 'en:teas'])).toBe('drinks');
    expect(inventoryCategoryForOff(['en:meats', 'en:hams'])).toBe('meat_fish_protein');
    expect(inventoryCategoryForOff(['en:frozen-foods', 'en:ice-creams'])).toBe('sweets_snacks');
    expect(inventoryCategoryForOff(['en:something-new'])).toBe('other');
    expect(inventoryCategoryForOff(null)).toBe('other');
  });

  it('puts frozen products in the freezer', () => {
    const peas = baseProductToSuggestion(base({ categories: ['en:frozen-foods', 'en:frozen-vegetables', 'en:frozen-peas'] }));
    expect(peas.defaultLocation).toBe('freezer');
  });

  it('deduplicates with a curated tile that reads the same', () => {
    const curated: ProductSuggestion = {
      id: 'milk', emoji: '🥛', nameKey: 'products.milk', defaultName: 'Milk',
      defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: 'dairy_eggs', popularityRank: 1,
    };
    const results = mergeProductSearchResults(
      [curated],
      [baseProductToSuggestion(base({ code: '1', name: 'Молоко', product_name: 'Milk' })), baseProductToSuggestion(base({ code: '2', name: 'Молоко Галичина', product_name: 'Moloko' }))],
      'молоко',
      (p) => productDisplayName(p, translate),
    );
    expect(results.map((p) => productDisplayName(p, translate))).toEqual(['Молоко', 'Молоко Галичина']);
    expect(results[0].nameKey).toBe('products.milk');
  });
});

describe('searchProductBase', () => {
  it('asks the server with the language and returns its rows', async () => {
    mockGet.mockResolvedValue({ success: true, data: { products: [base()], count: 1 } });
    const rows = await searchProductBase('нутелла', 'ua', 20);
    expect(mockGet).toHaveBeenCalledWith(
      '/api/products/base?q=%D0%BD%D1%83%D1%82%D0%B5%D0%BB%D0%BB%D0%B0&lang=ua&limit=20',
      'signed-in',
    );
    expect(rows).toHaveLength(1);
  });

  it('returns [] under two characters, on a failed response and when offline', async () => {
    expect(await searchProductBase('n', 'en')).toEqual([]);
    expect(mockGet).not.toHaveBeenCalled();
    mockGet.mockResolvedValue({ success: false });
    expect(await searchProductBase('nutella', 'en')).toEqual([]);
    mockGet.mockRejectedValue(new Error('offline'));
    expect(await searchProductBase('nutella', 'en')).toEqual([]);
  });
});

describe('lookupNutritionInBase', () => {
  it('accepts an exact pack name, in either the matched or the pack language', async () => {
    mockGet.mockResolvedValue({ success: true, data: { products: [base({ name: 'Nutella Biscuits', product_name: 'Nutella Biscuits', kcal_per_100g: 522 }), base()], count: 2 } });
    expect(await lookupNutritionInBase(['nutella'])).toEqual({ kcal: 539, protein: 6.3, fat: 30.9, carbs: 57.5 });
    expect(mockGet.mock.calls[0][0]).toContain('lang=ua');
  });

  it('refuses a name that only starts with the query', async () => {
    mockGet.mockResolvedValue({ success: true, data: { products: [base({ name: 'Butter croissant', product_name: 'Butter croissant' })], count: 1 } });
    expect(await lookupNutritionInBase(['Butter'])).toBeNull();
  });

  it('skips a match without kcal', async () => {
    mockGet.mockResolvedValue({ success: true, data: { products: [base({ kcal_per_100g: null })], count: 1 } });
    expect(await lookupNutritionInBase(['Nutella'])).toBeNull();
  });
});
