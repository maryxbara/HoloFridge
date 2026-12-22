/**
 * "Choose a day" sheet, meal plan by meal (8 Oct): planning a day picks the
 * recipe's own meal, the four meal chips show under every planned day, and a
 * tap on another chip moves the recipe there.
 */

jest.useFakeTimers();

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => (key.startsWith('kcal.slot.') ? key.split('.')[2] : key) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', cardBorder: '#222', background: '#0A0A0A' },
  }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 1, getHoloChefContentPosition: () => 'center' }));
jest.mock('@/services/api', () => ({ getCoverThumbnailImageUrl: (u: string) => u }));
jest.mock('@/services/limitErrorToast', () => ({ surfaceLimitError: jest.fn() }));
jest.mock('@/services/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: null }) } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

import { AddToPlanModal } from '../AddToPlanModal';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';
import type { Recipe } from '@/store/useRecipeStore';

const cod = { id: 'cod', title: 'Baked Cod', meal_type: 'dinner' } as Recipe;

const render = (): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<AddToPlanModal visible recipe={cod} onClose={() => {}} />);
  });
  return r;
};
// A pressable shows up twice in the tree (component and host); one hit is enough.
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function').slice(0, 1);
const press = (r: TestRenderer.ReactTestRenderer, id: string) => act(() => byId(r, id)[0].props.onPress());
const thuEntry = () => useCookingPlanStore.getState().plannedRecipes.find((e) => e.day === 'thu');

beforeEach(() => useCookingPlanStore.setState({ plannedRecipes: [] }));

it("plans the day on the recipe's own meal and shows the chips only under planned days", () => {
  const r = render();
  expect(r.root.findAll((n) => n.props.testID === 'plan-meal-picker-thu')).toHaveLength(0);

  press(r, 'plan-day-thu');

  expect(thuEntry()?.mealSlot).toBe('dinner');
  expect(byId(r, 'plan-meal-thu-dinner-chosen')).toHaveLength(1);
  expect(['breakfast', 'lunch', 'snack'].every((s) => byId(r, `plan-meal-thu-${s}`).length === 1)).toBe(true);
  expect(r.root.findAll((n) => n.props.testID === 'plan-meal-picker-fri')).toHaveLength(0);
});

it('moves the recipe to another meal on a chip tap, and unplans the day on a second day tap', () => {
  const r = render();
  press(r, 'plan-day-thu');

  press(r, 'plan-meal-thu-lunch');
  expect(thuEntry()?.mealSlot).toBe('lunch');
  expect(byId(r, 'plan-meal-thu-lunch-chosen')).toHaveLength(1);

  press(r, 'plan-day-thu');
  expect(thuEntry()).toBeUndefined();
});
