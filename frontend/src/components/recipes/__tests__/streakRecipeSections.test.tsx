/**
 * The streak recipes' sections on the recipe page: which recipes get them,
 * the three nutrition views (per 100 g first) and the allergens line.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { text: '#fff', textTertiary: '#888', divider: '#333', critical: '#f55' } }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Card', () => ({ Card: ({ children }: { children: React.ReactNode }) => children }));

import { StreakAllergensCard, StreakNutritionCard, isStreakRecipe, servingsText, streakNutritionViews } from '../StreakRecipeSections';
import { STREAK_REWARDS } from '@/streak/rewards';

/** Day 3's first dietary-safe recipe as the library served it (20 Oct 2026), before it became a toast; the figures only exercise the arithmetic. */
const SAFE_DAY_3 = { calories: 244, protein: 10.5, carbs: 30.7, fats: 10.3, servings: 2, total_weight_g: 450 };

const textOf = (r: TestRenderer.ReactTestRenderer, id: string) => {
  const node = r.root.findAll((n) => n.props.testID === id && typeof n.props.children !== 'undefined')[0];
  return [node.props.children].flat().join('');
};

describe('streak recipe sections', () => {
  it('apply to both recipes of every milestone and nothing else', () => {
    for (const r of STREAK_REWARDS) {
      expect(isStreakRecipe(r.id)).toBe(true);
      expect(isStreakRecipe(r.safeId)).toBe(true);
    }
    expect(isStreakRecipe('5aaac674-1235-4330-9080-007c18e7b623')).toBe(false);
    expect(isStreakRecipe(undefined)).toBe(false);
  });

  it('derive per 100 g and the whole recipe from the served per-serving values', () => {
    const v = streakNutritionViews(SAFE_DAY_3, 4)!;
    expect(v.perServing).toEqual({ kcal: 244, protein: 10.5, carbs: 30.7, fat: 10.3, grams: 225 });
    expect(v.per100g).toEqual({ kcal: 108, protein: 4.7, carbs: 13.6, fat: 4.6, grams: 100 });
    expect(v.whole).toEqual({ kcal: 976, protein: 42, carbs: 122.8, fat: 41.2, grams: 900 });
    expect(streakNutritionViews({ ...SAFE_DAY_3, total_weight_g: null }, 2)!.per100g).toBeNull();
    expect(streakNutritionViews({ ...SAFE_DAY_3, calories: 0 }, 2)).toBeNull();
  });

  it('open on per 100 g and switch to per serving and the whole recipe', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<StreakNutritionCard recipe={SAFE_DAY_3} servings={2} />);
    });
    expect(textOf(r, 'streak-nutrition-kcal')).toBe('108');
    act(() => r.root.findAll((n) => n.props.testID === 'streak-nutrition-perServing' && n.props.onPress)[0].props.onPress());
    expect(textOf(r, 'streak-nutrition-kcal')).toBe('244');
    act(() => r.root.findAll((n) => n.props.testID === 'streak-nutrition-whole' && n.props.onPress)[0].props.onPress());
    expect(textOf(r, 'streak-nutrition-kcal')).toBe('488');
    act(() => r.unmount());
  });

  it('say "no major allergens" for an empty reviewed list and list the rest', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<StreakAllergensCard allergens={[]} />);
    });
    expect(r.root.findAll((n) => n.props.children === 'recipeDetailScreen.streak.noAllergens').length).toBeGreaterThan(0);
    act(() => r.update(<StreakAllergensCard allergens={['Dairy', 'Eggs']} />));
    expect(r.root.findAll((n) => n.props.testID === 'streak-allergens').length).toBeGreaterThan(0);
    expect(r.root.findAll((n) => n.props.children === 'recipeDetailScreen.streak.noAllergens')).toEqual([]);
    expect(r.root.findAll((n) => n.props.children === 'profile.allergiesList.dairy').length).toBeGreaterThan(0);
    act(() => r.unmount());
  });

  it('on Android, write "1 serving" and the locale plural forms as plain text', () => {
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      const en = require('@/i18n/locales/en.json').recipeDetailScreen;
      const ua = require('@/i18n/locales/ua.json').recipeDetailScreen;
      const tFor = (res: Record<string, string>) => (k: string, o?: any) => res[k.replace('recipeDetailScreen.', '')] ?? o?.defaultValue ?? k;
      expect(servingsText(tFor(en), 1, 'en')).toBe('1 serving');
      expect(servingsText(tFor(en), 2, 'en')).toBe('2 servings');
      expect([1, 3, 5, 21].map((n) => servingsText(tFor(ua), n, 'ua'))).toEqual(['1 порція', '3 порції', '5 порцій', '21 порція']);
    } finally {
      Platform.OS = os;
    }
  });
});
