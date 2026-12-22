/**
 * Edit quick actions (9 Oct, like Apple Health "Edit List"): the chosen list
 * on top in the user's order, every action by section below, up to six, and
 * every action opens a screen that exists.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
const mockGoBack = jest.fn();
const mockInfo = jest.fn();
let mockRouteParams: { menu?: string } | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo, goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', critical: '#FF6B6B', card: '#111', cardBorder: '#222' } }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockFamily = {
  myGroups: [] as unknown[],
  showFamilyItems: false,
  showFamilyShoppingItems: false,
  showFamilyCookingPlan: false,
  toggleFamilyItems: jest.fn(() => { mockFamily.showFamilyItems = !mockFamily.showFamilyItems; }),
  toggleFamilyShoppingItems: jest.fn(() => { mockFamily.showFamilyShoppingItems = !mockFamily.showFamilyShoppingItems; }),
  toggleFamilyCookingPlan: jest.fn(() => { mockFamily.showFamilyCookingPlan = !mockFamily.showFamilyCookingPlan; }),
  fetchFamilyInventory: jest.fn(async () => undefined),
};
jest.mock('@/store/useFamilyStore', () => ({ useFamilyStore: { getState: () => mockFamily } }));
jest.mock('i18next', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
jest.mock('@/store/useHealthConsentStore', () => ({ useHealthConsentStore: { getState: () => ({ accepted: true, connected: true }) } }));
jest.mock('@/health', () => ({ useActivityCache: { getState: () => ({ today: null }) } }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { get info() { return mockInfo; } } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-draggable-flatlist', () => {
  const { ScrollView, View } = require('react-native');
  return {
    NestableScrollContainer: ({ children }: { children: React.ReactNode }) => <ScrollView>{children}</ScrollView>,
    ScaleDecorator: ({ children }: { children: React.ReactNode }) => children,
    NestableDraggableFlatList: ({ data, renderItem, keyExtractor }: any) => (
      <View>
        {data.map((item: unknown, i: number) => (
          <View key={keyExtractor(item)}>{renderItem({ item, drag: jest.fn(), isActive: false, getIndex: () => i })}</View>
        ))}
      </View>
    ),
  };
});

import { EditQuickActionsScreen } from '../EditQuickActionsScreen';
import { useGuideStore, pinnedQuickActions } from '@/guide/store';
import { ALL_QUICK_ACTIONS, FRIDGE_QUICK_ACTIONS, MAX_QUICK_ACTIONS, QUICK_ACTIONS, QUICK_ACTION_FEATURES, quickOptionsFor, runQuickAction, toggleFamilyMode } from '@/guide/navigate';
import { getRequiredPlan } from '@/features/subscription/entitlements';

const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<EditQuickActionsScreen />);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  mounted.splice(0).forEach((r) => act(() => r.unmount()));
});
const tap = (r: TestRenderer.ReactTestRenderer, id: string) =>
  act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
const pinnedIds = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('edit-quick-pinned-') && typeof n.type === 'string').map((n) => n.props.testID.replace('edit-quick-pinned-', ''));

beforeEach(() => {
  mockNavigate.mockClear();
  mockPopTo.mockClear();
  mockInfo.mockClear();
  mockRouteParams = undefined;
  useGuideStore.getState().reset();
});

describe('EditQuickActionsScreen', () => {
  it('starts with the default six on top and lists every action by section', () => {
    const r = render();
    expect(pinnedIds(r)).toEqual(QUICK_ACTIONS);
    for (const s of ['fridge', 'food', 'recipes', 'shopping', 'family', 'holo']) expect(r.root.findAllByProps({ testID: `edit-quick-section-${s}` }).length).toBeGreaterThan(0);
    for (const key of ALL_QUICK_ACTIONS) expect(r.root.findAllByProps({ testID: `edit-quick-${key}` }).length).toBeGreaterThan(0);
  });

  it('a pinned action is taken off, a new one is added at the end', () => {
    const r = render();
    tap(r, 'edit-quick-remove-photo_meal');
    tap(r, 'edit-quick-open_fridge');
    expect(pinnedIds(r)).toEqual(['log_meal', 'add_product', 'scan_barcode', 'add_to_list', 'ask_holo', 'open_fridge']);
    tap(r, 'edit-quick-open_fridge');
    expect(pinnedIds(r)).not.toContain('open_fridge');
  });

  it('holds at most six and says so instead of adding a seventh', () => {
    const r = render();
    tap(r, 'edit-quick-open_fridge');
    expect(pinnedIds(r)).toHaveLength(MAX_QUICK_ACTIONS);
    expect(mockInfo).toHaveBeenCalledWith('quick.full');
  });

  it('VoiceOver can move a row up and down', () => {
    const r = render();
    const row = r.root.findAll((n) => n.props.testID === 'edit-quick-pinned-log_meal' && typeof n.props.onAccessibilityAction === 'function')[0];
    act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: 'moveUp' } }));
    expect(pinnedIds(r).slice(0, 2)).toEqual(['log_meal', 'photo_meal']);
  });

  it('a drag saves the new order', () => {
    useGuideStore.getState().setQuickOrder(['ask_holo', 'photo_meal']);
    expect(pinnedQuickActions(useGuideStore.getState())).toEqual(['ask_holo', 'photo_meal']);
  });
});

describe('EditQuickActionsScreen for the fridge page (10 Oct)', () => {
  beforeEach(() => {
    mockRouteParams = { menu: 'fridge' };
  });

  it('starts with the six product actions and offers only Fridge, Shopping and Family', () => {
    const r = render();
    expect(pinnedIds(r)).toEqual(FRIDGE_QUICK_ACTIONS);
    for (const s of ['fridge', 'shopping', 'family']) expect(r.root.findAllByProps({ testID: `edit-quick-section-${s}` }).length).toBeGreaterThan(0);
    for (const s of ['food', 'recipes', 'holo']) expect(r.root.findAllByProps({ testID: `edit-quick-section-${s}` })).toHaveLength(0);
    for (const key of ['open_fridge', 'photo_meal', 'ask_holo', 'open_shopping', 'talk_holo']) expect(r.root.findAllByProps({ testID: `edit-quick-${key}` })).toHaveLength(0);
    // The product actions (10 Oct) and Family mode are all on offer.
    for (const key of ['add_to_list', 'scan_product', 'voice_add', 'open_freezer', 'open_pantry', 'recently_deleted', 'family_mode']) {
      expect(r.root.findAllByProps({ testID: `edit-quick-${key}` }).length).toBeGreaterThan(0);
    }
  });

  it('edits the fridge list without touching Home\'s', () => {
    const r = render();
    tap(r, 'edit-quick-remove-scan_multi');
    tap(r, 'edit-quick-add_to_list');
    expect(pinnedIds(r)).toEqual(['add_product', 'update_inventory', 'scan_receipt', 'search_fridge', 'expiring_soon', 'add_to_list']);
    const state = useGuideStore.getState();
    expect(pinnedQuickActions(state, 'fridge')).toEqual(['add_product', 'update_inventory', 'scan_receipt', 'search_fridge', 'expiring_soon', 'add_to_list']);
    expect(state.quickPinned).toBeNull();
    expect(pinnedQuickActions(state)).toEqual(QUICK_ACTIONS);
  });

  it('VoiceOver moves a fridge row', () => {
    const r = render();
    const row = r.root.findAll((n) => n.props.testID === 'edit-quick-pinned-update_inventory' && typeof n.props.onAccessibilityAction === 'function')[0];
    act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: 'moveUp' } }));
    expect(pinnedIds(r).slice(0, 2)).toEqual(['update_inventory', 'add_product']);
    expect(useGuideStore.getState().quickPinned).toBeNull();
  });
});

describe('quick action list', () => {
  it('drops keys an older build does not know', () => {
    expect(pinnedQuickActions({ quickPinned: ['ask_holo', 'gone' as never] })).toEqual(['ask_holo']);
    expect(pinnedQuickActions({ quickPinned: null })).toEqual(QUICK_ACTIONS);
  });

  it('the fridge menu keeps only product actions, whatever was saved', () => {
    expect(pinnedQuickActions({ quickPinned: null, fridgeQuickPinned: null }, 'fridge')).toEqual(FRIDGE_QUICK_ACTIONS);
    expect(pinnedQuickActions({ quickPinned: null }, 'fridge')).toEqual(FRIDGE_QUICK_ACTIONS);
    expect(pinnedQuickActions({ quickPinned: null, fridgeQuickPinned: ['ask_holo', 'scan_receipt', 'open_fridge'] }, 'fridge')).toEqual(['scan_receipt']);
    useGuideStore.getState().setQuickOrder(['photo_meal', 'search_fridge'], 'fridge');
    expect(useGuideStore.getState().fridgeQuickPinned).toEqual(['search_fridge']);
    expect(useGuideStore.getState().toggleQuickAction('ask_holo', 'fridge')).toBe(false);
    expect(quickOptionsFor('fridge')).not.toContain('open_fridge');
    for (const key of quickOptionsFor('fridge')) expect(ALL_QUICK_ACTIONS).toContain(key);
  });

  it('every action opens something (Family mode switches instead, once there is a group)', () => {
    mockFamily.myGroups = [{ id: 'g1' }];
    for (const key of ALL_QUICK_ACTIONS) {
      const navigate = jest.fn();
      const popTo = jest.fn();
      runQuickAction(key, { navigate, popTo }, 'premium');
      if (key === 'family_mode') expect(mockFamily.toggleFamilyItems).toHaveBeenCalled();
      else expect(navigate.mock.calls.length + popTo.mock.calls.length).toBeGreaterThan(0);
    }
    mockFamily.myGroups = [];
  });

  it('the new product actions land where the products are', () => {
    const navigate = jest.fn();
    runQuickAction('open_freezer', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('Inventory', { storage: 'freezer' });
    runQuickAction('open_pantry', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('Inventory', { storage: 'pantry' });
    runQuickAction('scan_product', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('Scan', { mode: 'product' });
    runQuickAction('recently_deleted', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('RecentlyDeleted');
    runQuickAction('voice_add', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('HoloVoice');
    runQuickAction('scan_receipt', { navigate }, 'premium');
    expect(navigate).toHaveBeenCalledWith('AddItem', { mode: 'receipt' });
  });
});

describe('quick actions below the plan', () => {
  const pricing = (feature: string, requiredPlan: string) => ['Pricing', { source: 'locked_feature', sourceFeature: feature, requiredPlan }];

  it('free opens the plan page for every Standard and Premium action, and the rest as usual', () => {
    mockFamily.myGroups = [{ id: 'g1' }];
    mockFamily.toggleFamilyItems.mockClear();
    for (const key of ALL_QUICK_ACTIONS) {
      const navigate = jest.fn();
      runQuickAction(key, { navigate, popTo: jest.fn() }, 'free');
      const feature = QUICK_ACTION_FEATURES[key];
      if (feature && getRequiredPlan(feature) !== 'free') expect(navigate).toHaveBeenCalledWith(...pricing(feature, getRequiredPlan(feature)));
      else expect(navigate.mock.calls.every(([route]) => route !== 'Pricing')).toBe(true);
    }
    expect(mockFamily.toggleFamilyItems).not.toHaveBeenCalled();
    mockFamily.myGroups = [];
  });

  it('standard opens its own features and the plan page only for Premium ones', () => {
    const navigate = jest.fn();
    runQuickAction('add_to_list', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith('AddShoppingItem');
    runQuickAction('log_meal', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith('LogMeal');
    runQuickAction('recently_deleted', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith('RecentlyDeleted');
    runQuickAction('photo_meal', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith(...pricing('meal.photo', 'premium'));
    // Barcode is on every plan (14 Dec 2026): it opens the scanner, never the plan page.
    runQuickAction('scan_barcode', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith('AddItem', { mode: 'barcode' });
    runQuickAction('scan_barcode', { navigate }, 'free');
    expect(navigate).toHaveBeenLastCalledWith('AddItem', { mode: 'barcode' });
    runQuickAction('voice_add', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith(...pricing('voice.add_items', 'premium'));
    runQuickAction('my_recipes', { navigate }, 'standard');
    expect(navigate).toHaveBeenLastCalledWith(...pricing('recipes.my_recipes', 'premium'));
  });

  it('every mapped feature is one some plan sells, except list add and barcode, which Free has', () => {
    const onFree = new Set(['shopping.manual_add', 'scan.barcode']);
    for (const feature of Object.values(QUICK_ACTION_FEATURES)) {
      if (onFree.has(feature!)) expect(getRequiredPlan(feature!)).toBe('free');
      else expect(getRequiredPlan(feature!)).not.toBe('free');
    }
  });
});

describe('Family mode quick action (10 Oct)', () => {
  beforeEach(() => {
    mockFamily.myGroups = [{ id: 'g1' }];
    mockFamily.showFamilyItems = false;
    mockFamily.showFamilyShoppingItems = true;
    mockFamily.showFamilyCookingPlan = false;
    mockFamily.toggleFamilyItems.mockClear();
    mockFamily.toggleFamilyShoppingItems.mockClear();
    mockFamily.toggleFamilyCookingPlan.mockClear();
    mockFamily.fetchFamilyInventory.mockClear();
  });

  it('turns fridge, shopping and cooking plan sharing on together and says so', () => {
    const navigate = jest.fn();
    expect(toggleFamilyMode({ navigate })).toBe(true);
    expect(mockFamily.showFamilyItems).toBe(true);
    expect(mockFamily.showFamilyShoppingItems).toBe(true);
    expect(mockFamily.showFamilyCookingPlan).toBe(true);
    expect(mockFamily.toggleFamilyShoppingItems).not.toHaveBeenCalled();
    expect(mockFamily.fetchFamilyInventory).toHaveBeenCalled();
    expect(mockInfo).toHaveBeenCalledWith('quick.family_mode_on');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('turns everything off again without fetching', () => {
    mockFamily.showFamilyItems = true;
    expect(toggleFamilyMode({ navigate: jest.fn() })).toBe(false);
    expect(mockFamily.showFamilyItems).toBe(false);
    expect(mockFamily.showFamilyShoppingItems).toBe(false);
    expect(mockFamily.fetchFamilyInventory).not.toHaveBeenCalled();
    expect(mockInfo).toHaveBeenCalledWith('quick.family_mode_off');
  });

  it('without a group, it opens Profile instead', () => {
    mockFamily.myGroups = [];
    const navigate = jest.fn();
    const popTo = jest.fn();
    expect(toggleFamilyMode({ navigate, popTo })).toBeNull();
    expect(popTo).toHaveBeenCalledWith('Main', { screen: 'Profile' });
    expect(navigate).not.toHaveBeenCalled();
    expect(mockFamily.toggleFamilyItems).not.toHaveBeenCalled();
  });
});
