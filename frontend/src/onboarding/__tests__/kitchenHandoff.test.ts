jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: () => undefined }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('./../wow', () => ({ startWow: jest.fn() }));
const mockAdd = jest.fn(async (item: any) => ({ item, merged: false, justAdded: {} }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: { getState: () => ({ addItem: mockAdd }) } }));
jest.mock('@/recipes/rotation', () => ({ cookableFromPool: jest.fn(), fetchForYou: jest.fn(), localDate: jest.fn() }));
jest.mock('@/lib/emoji/resolveProductEmoji', () => ({ resolveProductEmoji: () => '🥚' }));

import { useOnboardingStore } from '../useOnboardingStore';
import { addOnboardingKitchen } from '../useOnboardingHandoff';

beforeEach(() => {
  mockAdd.mockClear();
  useOnboardingStore.setState({ kitchen: [] });
});

it('puts the kitchen picked before sign-in into the fridge once, after sign-in', async () => {
  useOnboardingStore.getState().toggleKitchen('eggs');
  useOnboardingStore.getState().toggleKitchen('milk');
  expect(await addOnboardingKitchen(undefined)).toBe(0);
  expect(useOnboardingStore.getState().kitchen).toEqual(['eggs', 'milk']);
  expect(await addOnboardingKitchen('token')).toBe(2);
  expect(mockAdd.mock.calls.map((c: any[]) => c[0].name)).toEqual(['Eggs', 'Milk']);
  expect(useOnboardingStore.getState().kitchen).toEqual([]);
  expect(await addOnboardingKitchen('token')).toBe(0);
  expect(mockAdd).toHaveBeenCalledTimes(2);
});
