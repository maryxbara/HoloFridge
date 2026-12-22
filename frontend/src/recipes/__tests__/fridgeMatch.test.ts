/**
 * 8 Oct: one fridge-match engine for every surface. The badge on a For-you
 * card and the "To Get" list on the recipe page are computed the same way, so
 * "2 missing" on the card can never become three on the page.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
// The real inventory store (its getProductMergeKey drives ingredient merging) over a mocked AsyncStorage.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));

import { fridgeMatch, ingredientNamesOf } from '../fridgeMatch';
import { isCookableItem, withFridge, type ForYouItem } from '../rotation';

const item = (over: Partial<ForYouItem>): ForYouItem => ({
  id: 'r1',
  recipe_key: 'k1',
  title: 'Plate',
  image_url: null,
  cuisine: null,
  minutes: null,
  kcal_per_serving: null,
  matched: 0,
  total: 0,
  expiring_used: 0,
  missing: [],
  ...over,
});

describe('fridgeMatch', () => {
  it('counts the recipe page way: cleaned, merged names against the fridge', () => {
    const m = fridgeMatch(['Tomatoes (650 g)', 'Cucumber', 'Olive Oil', 'Eggplant', 'Lemon Juice', 'Salt', 'Tomatoes'], ['Tomatoes', 'Cucumber', 'Olive oil']);
    expect(m.total).toBe(6); // the second "Tomatoes" merges into the first
    expect(m.matched).toBe(3);
    expect(m.missing).toEqual(['Eggplant', 'Lemon Juice', 'Salt']);
  });

  it('reads ingredient names from strings and objects', () => {
    expect(ingredientNamesOf(['Eggs', { name: 'Milk' }, { name: '' }, null])).toEqual(['Eggs', 'Milk']);
    expect(ingredientNamesOf('nope')).toEqual([]);
  });
});

describe('withFridge', () => {
  it('replaces the server numbers with the device match when names are present, keeps them otherwise', () => {
    const server = item({ matched: 4, total: 6, missing: ['Eggplant', 'Lemon Juice'], ingredient_names: ['Tomatoes', 'Cucumber', 'Olive Oil', 'Eggplant', 'Lemon Juice', 'Salt'] });
    const legacy = item({ id: 'r2', matched: 1, total: 2, missing: ['x'] });
    const [a, b] = withFridge([server, legacy], ['Tomatoes', 'Cucumber', 'Olive oil']);
    expect(a.matched).toBe(3);
    expect(a.total).toBe(6);
    expect(a.missing).toEqual(['Eggplant', 'Lemon Juice', 'Salt']);
    expect(b).toBe(legacy);
  });

  it('isCookableItem: covered, or at most two ingredients to buy', () => {
    expect(isCookableItem({ matched: 3, total: 3 })).toBe(true);
    expect(isCookableItem({ matched: 4, total: 6 })).toBe(true);
    expect(isCookableItem({ matched: 3, total: 6 })).toBe(false);
    expect(isCookableItem({ matched: 0, total: 0 })).toBe(false);
  });
});
