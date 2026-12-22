import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: any) => (o?.count !== undefined ? `${k}:${o.count}` : k), i18n: { language: 'en' } }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark' } }) }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: any) => children }));
jest.mock('expo-haptics', () => ({ selectionAsync: () => Promise.resolve(), notificationAsync: () => Promise.resolve(), NotificationFeedbackType: {} }));
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  const C = (p: any) => <View {...p} />;
  return { __esModule: true, default: C, Svg: C, Path: C, Circle: C, Rect: C, Line: C, Polyline: C, Defs: C, RadialGradient: C, Stop: C };
});
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const mockItems = [
  { id: 'a', name: 'Spinach', category: 'vegetables_fruits', location: 'fridge', quantity: 150, unit: 'g', is_open: false, expiration_date: day(1) },
  { id: 'b', name: 'Milk', category: 'dairy_eggs', location: 'fridge', quantity: 1, unit: 'l', is_open: true, expiration_date: day(-2) },
];
const mockMarkAsUsed = jest.fn(() => Promise.resolve());
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: (sel: any) => sel({ items: mockItems, fetchItems: jest.fn(), updateItem: jest.fn(() => Promise.resolve()), deleteItem: jest.fn(() => Promise.resolve()), markAsUsed: mockMarkAsUsed }),
}));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: (sel: any) => sel({ user: { id: 'u' } }) }));
jest.mock('@/store/useFamilyStore', () => ({ useFamilyStore: (sel: any) => sel({ showFamilyItems: false, familyItems: [], ensureCanDeleteProducts: async () => ({ permission: { allowed: true } }) }) }));
jest.mock('@/utils/familyAwareInventory', () => ({ mergeFamilyAwareInventory: (a: any) => a }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/utils/asyncSafety', () => ({ reportActionError: jest.fn() }));
const mockFromLibrary = jest.fn(async () => true);
const mockFromHolo = jest.fn(async () => true);
jest.mock('@/inventory/useCookFromProducts', () => ({ useCookFromProducts: () => ({ fromLibrary: mockFromLibrary, fromHolo: mockFromHolo, busy: null, canGenerate: true }) }));
jest.mock('@/components/ui/HoloScanLoadingOverlay', () => ({ HoloScanLoadingOverlay: () => null }));
// "Your usuals" has its own test (components/inventory/__tests__/usualsCard.test.tsx).
jest.mock('@/components/inventory/UsualsCard', () => ({ UsualsCard: () => null, UsualsSheet: () => null, useHasUsuals: () => false }));

import FridgeV2Screen from '../FridgeV2Screen';

const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string')[0] ?? r.root.findAll((n) => n.props.testID === id)[0];
const press = (r: TestRenderer.ReactTestRenderer, id: string) => {
  let n: any = byId(r, id);
  while (n && !n.props.onPress) n = n.parent;
  return act(async () => {
    await n.props.onPress();
  });
};

describe('FridgeV2Screen', () => {
  it('shows the count, Ends soon, the past-date card and opens a product', async () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<FridgeV2Screen />);
    });
    expect(byId(r, 'fridge-v2-section-soon')).toBeTruthy();
    expect(byId(r, 'fridge-v2-review')).toBeTruthy();
    await press(r, 'fridge-v2-row-a');
    expect(mockNavigate).toHaveBeenCalledWith('ItemDetail', { itemId: 'a' });
  });

  it('reviews a past-date product: Used it', async () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<FridgeV2Screen />);
    });
    await press(r, 'fridge-v2-review');
    await press(r, 'fridge-v2-review-used');
    expect(mockMarkAsUsed).toHaveBeenCalledWith('b');
  });

  it('chooses products to cook with, then asks the library and Holo', async () => {
    mockNavigate.mockClear();
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<FridgeV2Screen />);
    });
    await press(r, 'fridge-v2-cook');
    await press(r, 'fridge-v2-row-a');
    expect(mockNavigate).not.toHaveBeenCalledWith('ItemDetail', { itemId: 'a' });
    await press(r, 'fridge-v2-cook-holo');
    expect(mockFromHolo).toHaveBeenCalledWith([mockItems.find((i: any) => i.id === 'a')!.name]);
  });
});
