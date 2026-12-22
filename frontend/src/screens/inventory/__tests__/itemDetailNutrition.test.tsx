/**
 * Product details: the nutrition card says where its numbers came from, can
 * show them for the whole quantity, shows the lookup while it runs, and says so
 * when nothing reliable was found instead of inventing numbers. A place the
 * user picked that the rules call unsafe gets a hint; only a tap moves it.
 */

import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockRoute: { params: Record<string, unknown> } = { params: {} };
let mockRowId = 0;
const mockEnrich = jest.fn();

jest.mock('@/components/trainer/bubble/TrainerBubbleHost', () => ({ TrainerBubbleHost: () => null }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let row: Record<string, unknown> | null = null;
      const query: Record<string, unknown> = {};
      Object.assign(query, {
        select: () => query,
        eq: () => query,
        update: () => query,
        insert: (values: Record<string, unknown>) => {
          row = { id: `row_${++mockRowId}`, ...values };
          return query;
        },
        single: async () => ({ data: table === 'users' ? { id: 'u1' } : row, error: null }),
        then: (resolve: (value: { error: null }) => unknown) => resolve({ error: null }),
      });
      return query;
    },
  },
}));
jest.mock('@/services/inventoryNutritionApi', () => ({
  ENRICH_MAX_IDS: 25,
  enrichInventoryNutrition: (...args: unknown[]) => mockEnrich(...args),
}));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ user: { id: 'u1' }, session: { access_token: 't' } }) },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn() }),
  useRoute: () => mockRoute,
  useFocusEffect: () => undefined,
  createNavigationContainerRef: () => ({ isReady: () => false, navigate: jest.fn() }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));
jest.mock('expo-blur', () => ({ BlurView: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const { ScrollView, TouchableOpacity } = require('react-native');
  return { ScrollView, TouchableOpacity };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text: RNText } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <RNText onPress={onPress}>{title}</RNText> };
});
jest.mock('@/components/ui/Modal', () => ({ Modal: () => null }));
jest.mock('@/components/ui/KeyboardAwareScrollView', () => ({ KeyboardAwareScrollView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/TextInput', () => ({ TextInput: () => null }));
jest.mock('@/components/ui/AmountTextInput', () => ({ AmountTextInput: () => null }));
jest.mock('@/components/ui/HoloEmoji', () => ({ HoloEmoji: () => null }));
jest.mock('@/components/ui/EmojiGrid', () => ({ EmojiGrid: () => null }));
jest.mock('@/components/EmojiPicker/EmojiPicker', () => ({ ALL_PICKER_EMOJI_IDS: [] }));
jest.mock('@/components/ui/ScrollArrows', () => ({ ScrollArrows: () => null }));
jest.mock('@/components/ui/ProductSizeEditor', () => ({ ProductSizeEditor: () => null }));
jest.mock('@/components/food/ProductSuggestionChips', () => ({ ProductSuggestionChips: () => null }));
jest.mock('@/hooks/useScrollArrows', () => ({ useScrollArrows: () => ({ scrollRef: { current: null }, scrollProps: {}, arrowProps: {} }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: new Proxy({ scheme: 'dark' }, { get: (target, key) => (key === 'scheme' ? 'dark' : '#123456') }) }),
}));
jest.mock('@/hooks/useMeasurementSystem', () => ({
  useMeasurementSystem: () => ({
    isImperial: false,
    translateUnit: (u: string) => u,
    formatWithUnit: (q: number, u: string) => `${q} ${u}`,
  }),
}));
jest.mock('@/hooks/useProductTranslation', () => ({
  useProductTranslation: () => ({ getTranslatedName: (n: string) => n }),
  getCanonicalKey: (n: string) => n.toLowerCase(),
}));
jest.mock('@/utils/productSizeInfo', () => ({ getProductSizeTarget: () => null }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/store/useJustAddedStore', () => ({ useJustAddedStore: { getState: () => ({ noteHighlight: jest.fn() }) } }));
jest.mock('@/store/useSelectedItemsStore', () => ({ useSelectedItemsStore: (sel: (s: { addItem: () => void }) => unknown) => sel({ addItem: jest.fn() }) }));
jest.mock('@/store/useFamilyStore', () => {
  const state = { familyItems: [], canDeleteProduct: () => ({ allowed: true }), ensureCanDeleteProducts: async () => ({ permission: 'own' }) };
  const useFamilyStore = (sel: (s: typeof state) => unknown) => sel(state);
  useFamilyStore.getState = () => state;
  return { useFamilyStore };
});
jest.mock('@/store/useUserStore', () => {
  const state = { settings: { language: 'en' }, isPremium: true };
  const useUserStore = (sel?: (s: typeof state) => unknown) => (sel ? sel(state) : state);
  useUserStore.getState = () => state;
  return { useUserStore };
});

import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { ItemDetailScreen } from '../ItemDetailScreen';

const ID = '6f1c2a8e-0000-4000-8000-0000000000a1';

const item = (overrides: Partial<InventoryItem> = {}): InventoryItem =>
  ({
    id: ID,
    user_id: 'u1',
    name: 'Basmati rice',
    category: 'grains_pasta',
    location: 'pantry',
    quantity: 1,
    unit: 'kg',
    is_open: false,
    expiration_date: null,
    price_per_unit: null,
    use_first_score: 0,
    created_at: '2026-10-20T10:00:00Z',
    updated_at: '2026-10-20T10:00:00Z',
    calories_per_100g: 351,
    protein_per_100g: 8,
    carbs_per_100g: 77,
    fat_per_100g: 1,
    nutrition_source: 'database',
    ...overrides,
  }) as InventoryItem;

let renderer: TestRenderer.ReactTestRenderer | null = null;

async function open(stored: InventoryItem) {
  useInventoryStore.setState({ items: [stored], nutritionLookups: [] });
  mockRoute.params = { itemId: stored.id };
  await act(async () => {
    renderer = TestRenderer.create(<ItemDetailScreen />);
  });
  return renderer!;
}

const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
const has = (r: TestRenderer.ReactTestRenderer, text: string) => texts(r).some((s) => s.includes(text));
const press = async (r: TestRenderer.ReactTestRenderer, text: string) => {
  const node = r.root.findAll((n) => n.props.onPress && n.findAllByType(Text).some((c) => [].concat(c.props.children).join('') === text))[0];
  await act(async () => {
    node.props.onPress();
  });
};

beforeEach(() => {
  mockEnrich.mockReset();
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe('values from a database', () => {
  it('shows per 100 g without naming where the values came from, and the whole pack on a tap', async () => {
    const r = await open(item());

    expect(has(r, '351 profile.insights.kcalUnit')).toBe(true);
    expect(has(r, 'inventory.nutritionState.source.database')).toBe(false);

    await press(r, '1 kg');

    expect(has(r, '3510 profile.insights.kcalUnit')).toBe(true);
    expect(has(r, '770 g')).toBe(true);
  });

  it('offers no whole-quantity view when the weight is unknown', async () => {
    const r = await open(item({ name: 'Mystery box', unit: 'pcs', quantity: 3 }));

    expect(has(r, '351 profile.insights.kcalUnit')).toBe(true);
    expect(has(r, '100 g')).toBe(false);
  });

  it('reads per 100 ml for a drink measured by volume', async () => {
    const r = await open(item({ name: 'Oat milk', category: 'drinks', unit: 'l', calories_per_100g: 46 }));

    expect(has(r, '100 ml')).toBe(true);
  });
});

describe('an estimate', () => {
  it('marks every number and says how to correct it', async () => {
    const r = await open(item({ name: 'Berbere', unit: 'g', quantity: 50, calories_per_100g: 290, nutrition_source: 'estimated' }));

    expect(has(r, '≈ 290 profile.insights.kcalUnit')).toBe(true);
    expect(has(r, '≈ 8 g')).toBe(true);
    expect(has(r, 'inventory.nutritionState.source.estimated')).toBe(false);
    expect(has(r, 'inventory.nutritionState.estimateNote')).toBe(true);
  });
});

describe('no values yet', () => {
  const empty = () =>
    item({ name: "Grandma's soup", category: 'ready_meals_leftovers', unit: 'l', calories_per_100g: null, protein_per_100g: null, carbs_per_100g: null, fat_per_100g: null, nutrition_source: null });

  it('shows the lookup while it runs, then says nothing reliable was found', async () => {
    let answer!: (value: unknown) => void;
    mockEnrich.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const r = await open(empty());

    expect(mockEnrich).toHaveBeenCalledWith([ID], 'en');
    expect(has(r, 'inventory.nutritionState.lookingUp')).toBe(true);

    await act(async () => {
      answer([{ id: ID, status: 'unavailable', item: { ...empty(), nutrition_source: 'unavailable', nutrition_checked_at: '2026-10-20T10:00:05Z' } }]);
    });

    expect(has(r, 'inventory.nutritionState.lookingUp')).toBe(false);
    expect(has(r, 'inventory.nutritionState.notFound')).toBe(true);
    expect(has(r, 'inventory.nutritionState.addFromPack')).toBe(true);
    expect(has(r, 'profile.insights.kcalUnit')).toBe(false);
  });
});

describe('a place the user picked that is unsafe', () => {
  const chicken = () =>
    item({
      user_id: 'u1',
      id: '6f1c2a8e-0000-4000-8000-000000000101',
      name: 'Chicken breast',
      category: 'meat_fish_protein',
      location: 'pantry',
      location_source: 'user',
      suggested_location: 'fridge',
    });


  it('is moved only by the tap', async () => {
    const r = await open(chicken());

    expect(has(r, 'inventory.locationHint.fridge')).toBe(true);
    expect(useInventoryStore.getState().items[0].location).toBe('pantry');

    await press(r, 'inventory.locationHint.moveTo.fridge');

    expect(useInventoryStore.getState().items[0]).toMatchObject({ location: 'fridge', suggested_location: null });
    expect(has(r, 'inventory.locationHint.fridge')).toBe(false);
  });

  it('stays put, and the hint goes, when the user keeps it', async () => {
    const r = await open(chicken());

    await press(r, 'inventory.locationHint.keepIn.pantry');

    expect(useInventoryStore.getState().items[0]).toMatchObject({ location: 'pantry', suggested_location: null });
    expect(has(r, 'inventory.locationHint.fridge')).toBe(false);
  });

  it('says nothing about a place the rules chose', async () => {
    const r = await open({ ...chicken(), location_source: 'auto' });

    expect(has(r, 'inventory.locationHint.fridge')).toBe(false);
  });
});
