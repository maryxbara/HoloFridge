jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useRecipeStore', () => ({ normalizeRecipe: (r: any) => r }));
jest.mock('@/shopping/atHome', () => ({ checkInventoryDuplicate: () => ({ hasDuplicate: false }) }));
jest.mock('@/recipes/fridgeMatch', () => ({ isAlwaysAtHome: () => false }));
jest.mock('@/recipes/swapApi', () => ({ splitCompoundIngredient: (i: any) => [i] }));
jest.mock('@/utils/productSizeInfo', () => ({ getAlwaysHaveProductNames: () => [] }));
jest.mock('@/hooks/useProductTranslation', () => ({ matchesAcrossLanguages: () => false }));
jest.mock('@/utils/productDetection', () => ({ isSameOrVariantProduct: (a: string, b: string) => a.toLowerCase() === b.toLowerCase() }));

import { parseDishQuery, searchVariants } from '../dishPlanner';

describe('parseDishQuery', () => {
  it('reads "for N" in several languages', () => {
    expect(parseDishQuery('Lasagne for 4')).toEqual({ dish: 'Lasagne', servings: 4 });
    expect(parseDishQuery('Лазанья на 6')).toEqual({ dish: 'Лазанья', servings: 6 });
    expect(parseDishQuery('Lasagne für 2 Personen')).toEqual({ dish: 'Lasagne', servings: 2 });
    expect(parseDishQuery('Lazanija 3 asmenims')).toEqual({ dish: 'Lazanija', servings: 3 });
    expect(parseDishQuery('pancakes 8')).toEqual({ dish: 'pancakes', servings: 8 });
  });

  it('keeps numbers that are part of the name', () => {
    expect(parseDishQuery('Pizza 4 formaggi')).toEqual({ dish: 'Pizza 4 formaggi', servings: null });
  });

  it('leaves text without a number alone', () => {
    expect(parseDishQuery('  Chicken curry ')).toEqual({ dish: 'Chicken curry', servings: null });
  });
});

describe('searchVariants', () => {
  it('adds a light stem so spelling variants match', () => {
    expect(searchVariants('Lasagne')).toEqual(['Lasagne', 'Lasag']);
    expect(searchVariants('chicken curry')).toEqual(['chicken curry', 'chicken', 'chick']);
  });
});
