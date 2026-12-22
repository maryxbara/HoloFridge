/**
 * The Chef's Table: the collection lists the dishes, a dish shows its parts,
 * Holo's order starts the longest part first, and below Premium the dish
 * shows the plan page instead of the steps.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en' } }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/store/useAuthStore', () => {
  const state = { session: { access_token: 't' }, user: { id: 'u1' } };
  const useAuthStore = (sel: (s: unknown) => unknown) => sel(state);
  useAuthStore.getState = () => state;
  return { useAuthStore };
});
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [{ id: 'i1', name: 'Duck' }], fetchItems: jest.fn() }) }));
const mockAddItem = jest.fn().mockResolvedValue(undefined);
jest.mock('@/store/useShoppingListStore', () => ({
  assertShoppingRoomFor: jest.fn(),
  useShoppingListStore: (sel: (s: unknown) => unknown) => sel({ addItem: mockAddItem, currentListId: 'list1', createList: jest.fn() }),
}));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: unknown) => unknown) => sel({ planId: 'premium' }) }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { loading: jest.fn(() => 'toast'), success: jest.fn(), error: jest.fn(), hide: jest.fn() } }));
const mockAlert = jest.fn();
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: (...a: unknown[]) => mockAlert(...a) }));
jest.mock('@/features/subscription/useShoppingLimitGate', () => ({ useShoppingLimitGate: () => () => false }));
jest.mock('@/features/subscription/entitlements', () => ({ canUseFeature: () => ({ allowed: true }), getRequiredPlan: () => 'premium' }));
jest.mock('@/recipes/fridgeMatch', () => ({ isAlwaysAtHome: (n: string) => n === 'salt' }));
jest.mock('@/utils/productDetection', () => ({ isSameOrVariantProduct: (a: string, b: string) => a.toLowerCase() === b.toLowerCase() }));
jest.mock('@/utils/recipeShoppingQuantity', () => ({ toShoppingQuantity: (_n: string, q: number) => ({ quantity: Math.max(1, Math.ceil(q / 100)), unit: 'pcs' }) }));
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockStore[k] ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore[k] = v;
  }),
}));
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: { country: 'DE' } }) }));
jest.mock('@/utils/currencyConversion', () => ({ formatPrice: (v: number, c: string) => `${v.toFixed(2)} ${c}` }));
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));

import { cookOrder } from '@/recipes/chefsTable';
import { ChefsTableScreen } from '../ChefsTableScreen';
import { ChefsDishScreen } from '../ChefsDishScreen';

const card = {
  id: 'duck-cherry',
  n: 1,
  category: 'meat',
  level: 'advanced',
  photo: 'duck-cherry',
  serves: 2,
  minutes: { prep: 30, cook: 60, total: 90 },
  parts: 3,
  title: 'Duck breast, cherry jus',
  line: 'Crisp skin.',
  kcal: 1158,
};
const dish = {
  ...card,
  parts: [
    { id: 'base', minutes: 35, title: 'The duck', steps: ['Score the skin.'], technique: { name: 'Rendering', text: 'A cold start.' } },
    { id: 'garnish', minutes: 25, title: 'Celeriac purée', steps: ['Simmer.'], technique: null },
    { id: 'sauce', minutes: 20, title: 'Cherry jus', steps: ['Reduce.'], technique: null },
  ],
  note: null,
  safety: { text: 'Cook to 74 °C.', source: { title: 'FoodSafety.gov', url: 'https://www.foodsafety.gov' } },
  ingredients: [
    { key: 'duck', grams: 400, pieces: null, name: '2 duck breasts, skin on', usda: 'Duck, raw' },
    { key: 'cherries', grams: 120, pieces: null, name: 'Dark cherries', usda: 'Cherries, sweet, raw' },
    { key: 'salt', grams: 0.5, pieces: null, name: 'Salt', usda: 'Salt, table' },
  ],
  plating: ['A swoosh.', 'Five slices.'],
  nutrition: { kcal: 1158, protein_g: 29.5, fat_g: 98.1, carbs_g: 31.5, source: 'USDA', counted: 9, of: 9, basis: 'Raw weights.' },
  budget: { country: 'DE', currency: 'EUR', shop_minor: 1200, per_serving_minor: 600, priced: 7, of: 9, source: 'Holo price book' },
};

let tree: TestRenderer.ReactTestRenderer;
const find = (id: string) => tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const words = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
beforeEach(() => jest.clearAllMocks());
afterEach(() => act(() => tree?.unmount()));

it("Holo's order starts the longest part first, so every part ends together", () => {
  expect(cookOrder(dish.parts as never)).toEqual([
    { id: 'base', title: 'The duck', startAt: 0 },
    { id: 'garnish', title: 'Celeriac purée', startAt: 10 },
    { id: 'sauce', title: 'Cherry jus', startAt: 15 },
  ]);
});

it('the collection lists the dishes and opens one', async () => {
  mockGet.mockResolvedValue({ success: true, data: { title: 'The Chef’s Table.', line: 'Each plate.', dishes: [card] } });
  await act(async () => {
    tree = TestRenderer.create(<ChefsTableScreen />);
  });
  expect(mockGet.mock.calls[0][0]).toBe('/api/recipes/chefs-table?lang=en');
  await act(async () => find('chefs-dish-duck-cherry').props.onPress());
  expect(mockNav.navigate).toHaveBeenCalledWith('ChefsDish', { id: 'duck-cherry', card });
});

it('a Premium dish shows what to buy, nutrition with its source, the budget, the parts and the plating', async () => {
  mockParams = { id: 'duck-cherry', card };
  mockGet.mockResolvedValue({ success: true, data: dish });
  await act(async () => {
    tree = TestRenderer.create(<ChefsDishScreen />);
  });
  expect(mockGet.mock.calls[0][0]).toBe('/api/recipes/chefs-table/duck-cherry?lang=en&country=DE');
  expect(words()).toContain('Score the skin.');
  expect(has('chefs-technique')).toBe(true);
  expect(words()).toContain('6.00 EUR');
  expect(words()).toContain('chefs.start_first');
  await act(async () => find('chefs-tab-sauce').props.onPress());
  expect(words()).toContain('chefs.start_at{"count":15}');
  await act(async () => find('chefs-tab-plating').props.onPress());
  expect(words()).toContain('Five slices.');
  expect(words()).toContain('chefs.cook_line_plating');
});

it('every part opens on its photo, the plating on the finished plate', async () => {
  mockParams = { id: 'duck-cherry', card };
  mockGet.mockResolvedValue({ success: true, data: dish });
  await act(async () => {
    tree = TestRenderer.create(<ChefsDishScreen />);
  });
  expect(has('chefs-part-photo')).toBe(true);
  expect(words()).toContain('chefs.hours_minutes{"h":1,"m":"30"}');
});

it('marks what is already in the kitchen and adds only the rest to the shopping list', async () => {
  mockParams = { id: 'duck-cherry', card };
  mockGet.mockResolvedValue({ success: true, data: dish });
  await act(async () => {
    tree = TestRenderer.create(<ChefsDishScreen />);
  });
  // Duck is in the fridge, salt is always at home, cherries are to get.
  expect(words()).toContain('chefs.fridge_have{"have":2,"of":3}');
  expect(find('chefs-ing-cherries').props.accessibilityLabel).toBe('Dark cherries, chefs.to_get');
  expect(find('chefs-ing-duck').props.accessibilityLabel).toBe('2 duck breasts, skin on, chefs.in_fridge');
  await act(async () => find('chefs-add-missing').props.onPress());
  expect(mockAlert).toHaveBeenCalledTimes(1);
  const confirm = (mockAlert.mock.calls[0][2] as { onPress?: () => void }[])[1];
  await act(async () => confirm.onPress!());
  expect(mockAddItem).toHaveBeenCalledTimes(1);
  expect(mockAddItem).toHaveBeenCalledWith('list1', expect.objectContaining({ name: 'Dark cherries', source: 'recipe', recipe_name: 'Duck breast, cherry…' }));
});

it('the bookmark saves the dish on the phone', async () => {
  mockParams = { id: 'duck-cherry', card };
  mockGet.mockResolvedValue({ success: true, data: dish });
  await act(async () => {
    tree = TestRenderer.create(<ChefsDishScreen />);
  });
  expect(find('chefs-save').props.icon).toBe('bookmark-outline');
  await act(async () => find('chefs-save').props.onPress());
  expect(find('chefs-save').props.icon).toBe('bookmark');
});

it('below Premium, the dish shows its photo and title and the plan page', async () => {
  mockParams = { id: 'duck-cherry', card };
  mockGet.mockResolvedValue({ success: false, code: 'PREMIUM_REQUIRED' });
  await act(async () => {
    tree = TestRenderer.create(<ChefsDishScreen />);
  });
  expect(has('chefs-locked')).toBe(true);
  expect(words()).toContain('Duck breast, cherry jus.');
  expect(words()).not.toContain('Score the skin.');
  await act(async () => find('chefs-see-premium').props.onPress());
  expect(mockNav.navigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
});
