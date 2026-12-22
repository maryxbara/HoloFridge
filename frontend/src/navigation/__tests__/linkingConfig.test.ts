/**
 * The phone Home Screen widgets' links land on the page their in-app widget
 * opens; holo-fridge://kcal is the Kcal day, not the meal logger.
 */

import { getStateFromPath } from '@react-navigation/core';
import { LINKING_CONFIG } from '@/navigation/linkingConfig';
import { WIDGET_DEEP_LINKS } from '@/widgets/phone/types';

const open = (url: string) => {
  const state = getStateFromPath(url.replace('holo-fridge://', ''), LINKING_CONFIG);
  const route = state?.routes[0];
  const nested = (route?.state as { routes: { name: string }[] } | undefined)?.routes[0]?.name;
  return nested ? `${route!.name}/${nested}` : route?.name;
};

it('holo-fridge://kcal opens the Kcal day page, as the in-app widget does', () => {
  expect(open(WIDGET_DEEP_LINKS.kcal)).toBe('KcalDay');
});

it('every phone widget link resolves to a screen', () => {
  expect(Object.fromEntries(Object.entries(WIDGET_DEEP_LINKS).map(([k, url]) => [k, open(url)]))).toEqual({
    inventory: 'Main/Home',
    shopping: 'Main/ShoppingList',
    kcal: 'KcalDay',
    scan: 'Scan',
    mealPlan: 'MealPlanWeek',
    analytics: 'Analytics',
    cookNow: 'CookNow',
    quickFridge: 'QuickFridge',
    pricing: 'Pricing',
  });
});

it('a recipe link still opens that recipe', () => {
  expect(getStateFromPath('recipe/r-1', LINKING_CONFIG)?.routes[0]).toMatchObject({ name: 'RecipeDetail', params: { recipeId: 'r-1' } });
});
