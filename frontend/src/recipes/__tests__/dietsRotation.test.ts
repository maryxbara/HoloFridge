/**
 * S17 pure helpers: diet goal mapping ↔ Profile's diet_type vocabulary, the
 * goals store (tap = primary saved via settings; Edit = primary + secondary),
 * and the rail / entry card helpers.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockSettings: { dietType?: string } = {};
// saveSettings is the user's own change: applied locally and sent as diet_type
// (null when cleared) by the user store — see settingsPersistence.test.ts.
const mockSaveSettings = jest.fn((patch: { dietType?: string }) => {
  mockSettings.dietType = patch.dietType;
});
jest.mock('@/store/useUserStore', () => ({
  useUserStore: Object.assign((sel: (s: unknown) => unknown) => sel({ settings: mockSettings }), {
    getState: () => ({ settings: mockSettings, saveSettings: mockSaveSettings }),
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
// rotation.ts re-scores rows against the fridge; these helpers never read it.
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [] }), getProductMergeKey: () => '' }));

import { DIET_GOALS, PROFILE_DIET_KEYS, allGoals, chipOrder, dietTypeFromGoal, goalFromDietType, useDietGoalsStore } from '../diets';
import { dinnerKcalBound, fridgeNames, heroMetaParts, localDate, railBadge } from '../rotation';
import { recipeTimeKcalMeta } from '@/utils/recipeCardMeta';

beforeEach(() => {
  mockSaveSettings.mockClear();
  mockSettings.dietType = undefined;
  useDietGoalsStore.setState({ secondary: [] });
});

describe('diet goals', () => {
  it('maps Profile keys both ways', () => {
    expect(goalFromDietType('glutenFree')).toBe('gluten_free');
    expect(goalFromDietType('vegetarian')).toBe('vegetarian');
    expect(goalFromDietType(undefined)).toBeNull();
    expect(dietTypeFromGoal('sugar_free')).toBe('sugarFree');
    expect(dietTypeFromGoal('balanced')).toBeNull();
    expect(allGoals('vegan', ['high_protein', 'vegan'])).toEqual(['vegan', 'high_protein']);
    expect(chipOrder(['paleo'])).toHaveLength(9);
    expect(chipOrder(['keto'])).toHaveLength(8);
  });

  it('reads the therapeutic and religious diets in every spelling, and round-trips every goal through Profile', () => {
    expect(goalFromDietType('gaps')).toBe('gaps');
    expect(goalFromDietType('lowFodmap')).toBe('low_fodmap');
    expect(goalFromDietType('Low-FODMAP')).toBe('low_fodmap');
    expect(goalFromDietType('kidney')).toBe('renal');
    expect(goalFromDietType('kosher')).toBe('kosher');
    expect(goalFromDietType('whatever')).toBeNull();
    for (const g of DIET_GOALS) expect(goalFromDietType(dietTypeFromGoal(g) ?? 'balanced')).toBe(g);
    // Profile offers "None" plus every goal except Balanced, in chip order, as diet_type spells it.
    expect(PROFILE_DIET_KEYS.slice(0, 4)).toEqual(['none', 'high_protein', 'low_carb', 'vegetarian']);
    expect(PROFILE_DIET_KEYS).toContain('glutenFree');
    expect(PROFILE_DIET_KEYS).toContain('gaps');
    expect(PROFILE_DIET_KEYS).toHaveLength(DIET_GOALS.length);
  });

  it('tap saves the primary to diet_type; tapping it again clears to Balanced', async () => {
    await useDietGoalsStore.getState().pick('keto');
    expect(mockSaveSettings).toHaveBeenLastCalledWith({ dietType: 'keto' });
    await useDietGoalsStore.getState().pick('keto');
    expect(mockSaveSettings).toHaveBeenLastCalledWith({ dietType: undefined });
  });

  it('Edit keeps the first goal as primary and the rest on the device', async () => {
    await useDietGoalsStore.getState().setAll(['balanced', 'vegetarian', 'high_protein', 'high_protein']);
    expect(mockSaveSettings).toHaveBeenLastCalledWith({ dietType: 'vegetarian' });
    expect(useDietGoalsStore.getState().secondary).toEqual(['high_protein']);
  });
});

describe('rail and entry helpers', () => {
  it('badge: expiring beats all-in-fridge beats missing', () => {
    expect(railBadge({ matched: 2, total: 2, expiring_used: 1 })).toBe('expiring');
    expect(railBadge({ matched: 2, total: 2, expiring_used: 0 })).toBe('all');
    expect(railBadge({ matched: 1, total: 2, expiring_used: 0 })).toBe('missing');
  });

  it('hero meta joins only known parts', () => {
    expect(heroMetaParts({ minutes: '15 min', kcal: null, expiring: 'uses 2' })).toBe('15 min · uses 2');
    expect(heroMetaParts({})).toBe('');
  });

  it('recipe time/kcal line prefers per 100 g, the same way recipe cards do', () => {
    const t = (key: string, opts?: Record<string, unknown>) =>
      key === 'recipeDetailScreen.units.kcalPer100g' ? 'Kcal/100g' : `${key}:${opts?.count ?? ''}`;
    expect(recipeTimeKcalMeta(t, { minutes: 22, kcalPer100g: 135, kcal: 9200 })).toBe(
      'recipesV2.hero.minutes:22 · 135 Kcal/100g',
    );
    expect(recipeTimeKcalMeta(t, { minutes: 15, kcalPer100g: null, kcal: 420 })).toBe(
      'recipesV2.hero.minutes:15 · recipesV2.hero.kcal:420',
    );
    expect(recipeTimeKcalMeta(t, {})).toBe('');
  });

  it('fridge names and kcal bound', () => {
    expect(fridgeNames(['Eggs', 'Spinach', 'Eggs', 'Chicken', 'Tomatoes', 'Milk', 'Feta', ' '])).toEqual({ head: ['Eggs', 'Spinach', 'Chicken', 'Tomatoes'], more: 2 });
    expect(dinnerKcalBound(null)).toBe(500);
    expect(dinnerKcalBound(120)).toBe(500);
    expect(dinnerKcalBound(862)).toBe(850);
    expect(localDate(new Date(2026, 0, 5, 23))).toBe('2026-01-05');
  });
});
