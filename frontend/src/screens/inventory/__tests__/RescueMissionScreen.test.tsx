/**
 * Rescue mission: Holo's recipe shows its photo and opens the recipe, and so
 * does Cook it. Back on Rescue the item counts as cooked only once cooking took
 * it out of the fridge; nothing is removed from here. With no recipe, Cook it
 * opens Recipes for the item.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockNav = { navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn(), addListener: jest.fn() };
let mockFocus: (() => void) | null = null;
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' },
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/FitText', () => {
  const { Text } = require('react-native');
  return { FitText: Text };
});
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/features/tour/TourAnchor', () => ({ TourAnchor: () => null }));
jest.mock('@/features/tour/TourScrollHost', () => ({ TourScrollHost: () => null }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/hooks/useMeasurementSystem', () => ({ useMeasurementSystem: () => ({ formatWithUnit: (q: number) => String(q) }) }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { id: 'u1' } }) }));
jest.mock('@/store/useUserStore', () => {
  const state = { settings: { currency: { code: 'EUR' } } };
  const hook = (sel: (s: unknown) => unknown) => sel(state);
  hook.getState = () => state;
  return { useUserStore: hook };
});
jest.mock('@/store/useInventoryStore', () => {
  const { create } = require('zustand');
  return { useInventoryStore: create(() => ({ items: [], fetchItems: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn() })) };
});
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
let mockIdea: unknown = null;
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [] }));
jest.mock('@/rescue/mission', () => ({
  ...jest.requireActual('@/rescue/mission'),
  rescueItems: (items: unknown[]) => items,
  rescueIdea: () => mockIdea,
}));
const mockRecord = jest.fn(async () => true);
jest.mock('@/rescue/outcomes', () => ({
  ...jest.requireActual('@/rescue/outcomes'),
  fetchKeptToday: async () => 0,
  recordRescueOutcome: (row: unknown) => mockRecord(row),
}));
const mockConsume = jest.fn(async () => ({ ok: true }));
jest.mock('@/kcal/stockApi', () => ({ consumeFromFridge: (...a: unknown[]) => mockConsume(...a) }));
jest.mock('@/services/insightEventTracker', () => ({ trackInventoryConsumed: jest.fn() }));
jest.mock('@/services/api', () => ({ getCoverThumbnailImageUrl: (url: string, w: number) => `${url}?w=${w}` }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 7 }));

import { useInventoryStore } from '@/store/useInventoryStore';
import { RescueMissionScreen } from '../RescueMissionScreen';

const oranges = { id: 'i1', name: 'Oranges', quantity: 1, unit: 'pcs', location: 'fridge', category: 'fruit', expiration_date: null, price: 2 };
const milk = { id: 'i2', name: 'Milk', quantity: 1, unit: 'l', location: 'fridge', category: 'dairy', expiration_date: null, price: 1 };
const recipe = { id: 'r9', title: 'Moroccan Carrot Orange Quinoa', image_url: 'https://cdn/x.jpg', minutes: 19, missing: ['quinoa'] };

const fetchItems = jest.fn(async () => undefined);
const setFridge = (items: unknown[]) => useInventoryStore.setState({ items, fetchItems } as never);

async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<RescueMissionScreen />);
  });
  return r;
}
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string')[0];
const backHere = async () => {
  await act(async () => {
    mockFocus?.();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockNav.addListener.mockImplementation((_e: string, cb: () => void) => {
    mockFocus = cb;
    return () => {
      mockFocus = null;
    };
  });
  mockIdea = recipe;
  setFridge([oranges, milk]);
});

it("shows the recipe's photo; the row and Cook it open the recipe and remove nothing", async () => {
  const r = await render();
  expect(byId(r, 'rescue-idea-photo').props.source).toEqual({ uri: 'https://cdn/x.jpg?w=42' });
  act(() => byId(r, 'rescue-idea').props.onPress());
  expect(mockNav.navigate).toHaveBeenLastCalledWith('RecipeDetail', { recipeId: 'r9' });
  act(() => byId(r, 'button-rescue.actions.cook').props.onPress());
  expect(mockNav.navigate).toHaveBeenCalledTimes(2);
  expect(mockConsume).not.toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();
});

it('no recipe photo: Holo-chef art', async () => {
  mockIdea = { ...recipe, image_url: null };
  const r = await render();
  expect(byId(r, 'rescue-idea-photo').props.source).toBe(7);
});

it('back from the recipe with the item cooked out of the fridge: counted as cooked, next card', async () => {
  const r = await render();
  act(() => byId(r, 'button-rescue.actions.cook').props.onPress());
  fetchItems.mockImplementationOnce(async () => {
    setFridge([milk]);
  });
  await backHere();
  expect(fetchItems).toHaveBeenCalledWith('u1');
  expect(mockRecord).toHaveBeenCalledTimes(1);
  expect(mockRecord.mock.calls[0][0]).toMatchObject({ inventory_item_id: 'i1', outcome: 'rescued_cooked' });
  expect(byId(r, 'rescue-card-i2')).toBeDefined();
});

it('back from the recipe without cooking it: same card, nothing recorded', async () => {
  const r = await render();
  act(() => byId(r, 'rescue-idea').props.onPress());
  await backHere();
  expect(mockRecord).not.toHaveBeenCalled();
  expect(byId(r, 'rescue-card-i1')).toBeDefined();
  // A later return without opening the recipe again does not count either.
  setFridge([milk]);
  await backHere();
  expect(mockRecord).not.toHaveBeenCalled();
});

it('no recipe for the item: Cook it opens Recipes for it, without a second tab bar', async () => {
  mockIdea = null;
  const r = await render();
  act(() => byId(r, 'button-rescue.actions.cook').props.onPress());
  expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { selectedItems: ['Oranges'] } });
  expect(mockNav.navigate).not.toHaveBeenCalled();
  expect(mockConsume).not.toHaveBeenCalled();
});

it('Already used still removes it from here', async () => {
  const r = await render();
  await act(async () => {
    byId(r, 'button-rescue.actions.used').props.onPress();
  });
  expect(mockConsume).toHaveBeenCalledTimes(1);
  expect(mockRecord.mock.calls[0][0]).toMatchObject({ inventory_item_id: 'i1', outcome: 'used' });
});
