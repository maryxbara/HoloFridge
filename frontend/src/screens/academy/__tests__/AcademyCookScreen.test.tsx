/**
 * Cook mission (screen 12) and Complete (screen 13): the screen stays awake,
 * "From your fridge" shows what is at home with amber only for ending soon,
 * the step timer runs, and "Did you use these?" takes out only the confirmed
 * items, writes each rescue under the consume key and sends only those keys.
 * A failed stock update keeps the user on the screen and pays nothing.
 * The Done screen has its own tests (AcademyDoneScreen.test.tsx).
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), popTo: jest.fn() };
let mockParams: Record<string, unknown> = { nodeId: 'u1.d7.egg', date: '2026-11-09' };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }), useIsFocused: () => true, createNavigationContainerRef: () => ({ isReady: () => false }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en', exists: () => false } }),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en', exists: () => false } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#0A0A0A' } }),
}));
let mockReduce = true;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('@/hooks/useProductTranslation', () => ({ useProductTranslation: () => ({ getTranslatedName: (n: string) => n }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), impactAsync: jest.fn(), NotificationFeedbackType: { Success: 'success' }, ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/services/expoNotifications', () => ({ loadNotifications: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, FadeInDown: { delay: () => ({ duration: () => 'fade-in' }) }, useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: (f: () => object) => f(), withTiming: (v: unknown) => v };
});
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/utils/currencyConversion', () => ({ formatPrice: (v: number, c: string) => `${v.toFixed(2)} ${c}` }));
jest.mock('@/services/supabase', () => ({ supabase: {} }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() }, getFullImageUrl: (u: string) => u, getCoverThumbnailImageUrl: (u: string) => u }));
jest.mock('@/store/useAuthStore', () => {
  const state = { user: { id: 'u1' }, session: { access_token: 't', user: { id: 'u1' } } };
  const hook = (sel: (s: unknown) => unknown) => sel(state);
  hook.getState = () => state;
  return { useAuthStore: hook };
});
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: { currency: { code: 'EUR' } } }) }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: (sel: (s: unknown) => unknown) => sel({ language: 'en' }) }));
const mockAchievements: { data: { summary: { level: number } } | null; fetch: jest.Mock } = { data: { summary: { level: 1 } }, fetch: jest.fn(async () => undefined) };
jest.mock('@/achievements/useAchievementsV2', () => {
  const hook = (sel: (s: unknown) => unknown) => sel(mockAchievements);
  hook.getState = () => mockAchievements;
  return { useAchievementsV2: hook };
});
jest.mock('@/streak/useAvoided', () => ({ useAvoided: () => new Set() }));
const mockInventory = { items: [] as unknown[], fetchItems: jest.fn(async () => undefined) };
jest.mock('@/store/useInventoryStore', () => {
  const hook = (sel: (s: unknown) => unknown) => sel(mockInventory);
  hook.getState = () => mockInventory;
  return { useInventoryStore: hook };
});
jest.mock('@/services/recipeLibraryApi', () => ({ getRecipesByIds: jest.fn(async () => []), getRecipeLibrarySuggestions: jest.fn(async () => ({ recipes: [] })) }));
jest.mock('@/store/useRecipeStore', () => ({ ...jest.requireActual('@/store/useRecipeStore'), cuisineDishForQuery: () => null, fetchSearchPage: jest.fn(async () => ({ recipes: [{ id: 'r42', title: 'Borscht', image_url: null }], next: null })) }));
jest.mock('@/kcal/stockApi', () => ({ consumeFromFridge: jest.fn(async () => ({ ok: true, data: { events: [], created: [], deleted: [], shelf_moved: false } })) }));
let mockKeyN = 0;
jest.mock('@/kcal/mealsApi', () => ({ makeIdempotencyKey: () => `key-${(mockKeyN += 1)}` }));
jest.mock('@/services/insightEventTracker', () => ({ trackInventoryConsumed: jest.fn() }));
jest.mock('@/rescue/outcomes', () => ({
  outcomeRow: (user_id: string, item: { id: string }, outcome: string, currency: string, idempotency_key: string) => ({ user_id, inventory_item_id: item.id, outcome, currency, idempotency_key }),
  recordRescueOutcome: jest.fn(async () => true),
}));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  postMatch: jest.fn(async (names: string[]) => ({ ok: true, data: { keys: names.map((n) => (/egg/i.test(n) ? 'eggs' : /feta/i.test(n) ? 'feta' : null)) } })),
}));

import { useKeepAwake } from 'expo-keep-awake';
import { consumeFromFridge } from '@/kcal/stockApi';
import { recordRescueOutcome } from '@/rescue/outcomes';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { addDays, localDate } from '@/academy/lesson';
import { AcademyCookScreen } from '../AcademyCookScreen';

// Local calendar days, as the screen reads them: a UTC date is still today just after local midnight.
const tomorrow = () => addDays(localDate(), 1);
const inTwoWeeks = () => addDays(localDate(), 14);
const fridge = () => [
  { id: 'egg1', name: 'Eggs', quantity: 6, unit: 'pcs', expiration_date: tomorrow(), price_per_unit: 0.3, category: 'dairy' },
  { id: 'milk', name: 'Milk', quantity: 1, unit: 'l', expiration_date: tomorrow(), price_per_unit: 1, category: 'dairy' },
];

let tree: TestRenderer.ReactTestRenderer;
const all = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string');
const byId = (id: string) => all(id)[0] ?? tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const press = async (id: string) => {
  await act(async () => {
    byId(id).props.onPress();
  });
};
const render = async (el: React.ReactElement = <AcademyCookScreen />) => {
  await act(async () => {
    tree = TestRenderer.create(el);
  });
};
const complete = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockReduce = true;
  mockKeyN = 0;
  mockParams = { nodeId: 'u1.d7.egg', date: '2026-11-09' };
  mockInventory.items = fridge();
  mockAchievements.data = { summary: { level: 1 } };
  useAcademyStore.getState().reset();
  complete.mockResolvedValue({ node_id: 'u1.d7.egg', xp: 30, correct: null, total: null, rescued_count: 1, today: {}, already: false, new_cards: ['eggs'] });
  useAcademyStore.setState({ complete } as never);
});
afterEach(() => act(() => tree?.unmount()));

describe('AcademyCookScreen (12)', () => {
  it('stays awake, lists what is at home, and frames only ending products as rescues', async () => {
    await render();
    expect(useKeepAwake).toHaveBeenCalled();
    expect(texts()).toContain('academy.cook.from_fridge');
    expect(texts()).toContain('academy.mission.perfect_egg.i1');
    expect(texts()).toContain('academy.cook.ends_tomorrow');
    expect(texts()).not.toContain('Milk');
    expect(texts()).toContain('academy.cook.rescues{"count":1,"n":1}');
    expect(texts()).toContain('academy.cook.step{"n":1,"total":5}');
    expect(texts()).toContain('academy.holo.cook_egg');
  });

  it('shows no rescue pill when nothing ends soon', async () => {
    mockInventory.items = [{ ...fridge()[0], expiration_date: inTwoWeeks() }];
    await render();
    expect(has('academy-cook-rescues')).toBe(false);
    expect(texts()).toContain('academy.cook.fresh');
  });

  it('runs the step timer and shows its source line', async () => {
    await render();
    await press('button-academy.cook.next');
    await press('button-academy.cook.next');
    expect(texts()).toContain('academy.mission.perfect_egg.s3');
    expect(texts()).toContain('academy.source.fsis');
    expect(byId('academy-cook-timer').props.accessibilityLabel).toBe('academy.cook.timer_idle{"time":"10:00"}');
    await press('academy-cook-timer');
    expect(byId('academy-cook-timer').props.accessibilityLabel).toContain('academy.cook.timer_running');
    await press('academy-cook-timer');
    expect(byId('academy-cook-timer').props.accessibilityLabel).toContain('academy.cook.timer_idle');
  });

  it('takes out what the user confirms, records the rescue under the same key, and pays for it', async () => {
    await render();
    for (let i = 0; i < 4; i++) await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    expect(has('academy-cook-confirm')).toBe(true);
    await press('button-academy.cook.save');
    expect(consumeFromFridge).toHaveBeenCalledWith({ mode: 'remove', items: [{ inventory_item_id: 'egg1', used: 6 }] }, 'key-1');
    expect(recordRescueOutcome).toHaveBeenCalledWith({ user_id: 'u1', inventory_item_id: 'egg1', outcome: 'rescued_cooked', currency: 'EUR', idempotency_key: 'key-1' });
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1.d7.egg' }), '2026-11-09', ['key-1']);
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', { nodeId: 'u1.d7.egg', xp: 30, offline: false, rescued: 1, saved: 1.8, currency: 'EUR', newCards: ['Eggs'] });
  });

  it('offers the previous step as a quiet text button from step 2 on', async () => {
    await render();
    expect(has('academy-cook-back')).toBe(false);
    await press('button-academy.cook.next');
    expect(has('academy-cook-back')).toBe(true);
    expect(has('button-academy.cook.back')).toBe(false);
    expect(byId('academy-cook-back').props.accessibilityRole).toBe('button');
    expect(texts()).toContain('academy.cook.back');
    await press('academy-cook-back');
    expect(has('academy-cook-back')).toBe(false);
  });

  it('passes a library recipe title on as the dish of the Done title', async () => {
    const { getRecipesByIds } = jest.requireMock('@/services/recipeLibraryApi') as { getRecipesByIds: jest.Mock };
    getRecipesByIds.mockResolvedValueOnce([{ id: 'r1', title: 'Omelette', ingredients: [{ name: 'Eggs' }], instructions: ['Beat the eggs.', 'Cook them.'] }]);
    mockParams = { nodeId: 'u1.d3.cook', date: '2026-11-09' };
    await render();
    await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    await press('button-academy.cook.save');
    expect(mockNav.replace).toHaveBeenCalledWith('AcademyDone', expect.objectContaining({ nodeId: 'u1.d3.cook', dish: 'Omelette' }));
  });

  it('cooks the current rank recipe on day 21, loading the rank first when it is not known yet', async () => {
    const { getRecipesByIds } = jest.requireMock('@/services/recipeLibraryApi') as { getRecipesByIds: jest.Mock };
    const { RANK_RECIPES } = jest.requireActual('@/achievements/rankRecipes') as typeof import('@/achievements/rankRecipes');
    mockAchievements.data = null;
    mockAchievements.fetch.mockImplementationOnce(async () => {
      mockAchievements.data = { summary: { level: 8 } };
    });
    mockParams = { nodeId: 'u3.d21.dish', date: '2026-11-09' };
    await render();
    expect(mockAchievements.fetch).toHaveBeenCalled();
    expect(getRecipesByIds.mock.calls[0][0]).toEqual([RANK_RECIPES.find((r) => r.rank === 'sous_chef')!.id]);
  });

  it('from a product card, cooks a library recipe with that product off the path', async () => {
    const { getRecipeLibrarySuggestions } = jest.requireMock('@/services/recipeLibraryApi') as { getRecipeLibrarySuggestions: jest.Mock };
    getRecipeLibrarySuggestions.mockResolvedValueOnce({
      recipes: [
        { id: 'r8', title: 'Salad', ingredients: [{ name: 'Lettuce' }], instructions: ['Toss it.'] },
        { id: 'r9', title: 'Omelette', ingredients: [{ name: 'Eggs' }], instructions: ['Beat the eggs.', 'Cook them.'] },
      ],
    });
    mockParams = { productKey: 'eggs', productNames: ['Eggs'] };
    await render();
    expect(texts()).toContain('Omelette');
    await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    await press('button-academy.cook.save');
    expect(consumeFromFridge).toHaveBeenCalledWith({ mode: 'remove', items: [{ inventory_item_id: 'egg1', used: 6 }] }, 'key-1');
    expect(recordRescueOutcome).toHaveBeenCalledWith(expect.objectContaining({ inventory_item_id: 'egg1', outcome: 'rescued_cooked' }));
    expect(complete).not.toHaveBeenCalled();
    expect(mockNav.replace).not.toHaveBeenCalled();
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it('another dish can be any recipe from the base, found by name', async () => {
    const { getRecipeLibrarySuggestions, getRecipesByIds } = jest.requireMock('@/services/recipeLibraryApi') as { getRecipeLibrarySuggestions: jest.Mock; getRecipesByIds: jest.Mock };
    getRecipeLibrarySuggestions.mockResolvedValue({
      recipes: [
        { id: 'r8', title: 'Salad', ingredients: [{ name: 'Lettuce' }], instructions: ['Toss it.'] },
        { id: 'r9', title: 'Omelette', ingredients: [{ name: 'Eggs' }], instructions: ['Beat the eggs.', 'Cook them.'] },
      ],
    });
    getRecipesByIds.mockResolvedValueOnce([{ id: 'r42', title: 'Borscht', ingredients: [{ name: 'Beetroot' }], instructions: ['Cook the beets.'] }]);
    mockParams = { productKey: 'eggs', productNames: ['Eggs'] };
    await render();
    await press('academy-cook-swap');
    await act(async () => {
      byId('academy-cook-find').props.onChangeText('borsch');
    });
    await act(async () => {
      byId('academy-cook-find').props.onSubmitEditing();
    });
    const { fetchSearchPage } = jest.requireMock('@/store/useRecipeStore') as { fetchSearchPage: jest.Mock };
    expect(byId('academy-cook-find').props.value).toBe('borsch');
    expect(fetchSearchPage).toHaveBeenCalled();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(texts()).toContain('Borscht');
    await press('academy-cook-found-r42');
    expect(getRecipesByIds).toHaveBeenLastCalledWith(['r42'], 't', 'en');
    expect(texts()).toContain('Borscht');
    expect(has('academy-cook-find')).toBe(false);
  });

  it('from a product card with no matching recipe, opens Recipes filtered by the product', async () => {
    const { getRecipeLibrarySuggestions } = jest.requireMock('@/services/recipeLibraryApi') as { getRecipeLibrarySuggestions: jest.Mock };
    getRecipeLibrarySuggestions.mockResolvedValueOnce({ recipes: [{ id: 'r8', title: 'Salad', ingredients: [{ name: 'Lettuce' }], instructions: ['Toss it.'] }] });
    mockParams = { productKey: 'eggs', productNames: ['Eggs'] };
    await render();
    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { selectedItems: ['Eggs'] } });
    expect(complete).not.toHaveBeenCalled();
  });

  it('records a product ending in 3 days as used, with no rescue XP, like the Rescue mission', async () => {
    const inThreeDays = new Date(Date.now() + 3 * 86_400_000);
    const d = `${inThreeDays.getFullYear()}-${String(inThreeDays.getMonth() + 1).padStart(2, '0')}-${String(inThreeDays.getDate()).padStart(2, '0')}`;
    mockInventory.items = [{ ...fridge()[0], expiration_date: d }];
    complete.mockResolvedValue({ node_id: 'u1.d7.egg', xp: 25, correct: null, total: null, rescued_count: 0, today: {}, already: false, new_cards: [] });
    await render();
    expect(has('academy-cook-rescues')).toBe(false);
    for (let i = 0; i < 4; i++) await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    await press('button-academy.cook.save');
    expect(recordRescueOutcome).toHaveBeenCalledWith(expect.objectContaining({ inventory_item_id: 'egg1', outcome: 'used' }));
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1.d7.egg' }), '2026-11-09', []);
  });

  it('leaves a product the user switches off in the fridge', async () => {
    await render();
    for (let i = 0; i < 4; i++) await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    await act(async () => {
      byId('academy-cook-used-egg1').props.onValueChange(false);
    });
    await press('button-academy.cook.save');
    expect(consumeFromFridge).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith(expect.anything(), '2026-11-09', []);
  });

  it('stays on the screen and pays nothing when the fridge could not be updated', async () => {
    (consumeFromFridge as jest.Mock).mockResolvedValueOnce({ ok: false, reason: 'network' });
    const say = jest.spyOn(require('react-native').AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await render();
    for (let i = 0; i < 4; i++) await press('button-academy.cook.next');
    await press('button-academy.cook.finish');
    await press('button-academy.cook.save');
    expect(texts()).toContain('academy.cook.error');
    expect(say).toHaveBeenCalledWith('academy.cook.error');
    say.mockRestore();
    expect(recordRescueOutcome).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    await press('button-academy.cook.save');
    expect((consumeFromFridge as jest.Mock).mock.calls[1][1]).toBe('key-1');
    expect(complete).toHaveBeenCalled();
  });

  it('turns the fridge rescue into a plan mission when fewer than 2 products are at home', async () => {
    mockParams = { nodeId: 'u1.d5.rescue', date: '2026-11-09' };
    mockInventory.items = [fridge()[0]];
    await render();
    expect(has('academy-cook-empty')).toBe(true);
    await press('button-academy.cook.add_products');
    expect(mockNav.navigate).toHaveBeenCalledWith('AddItem');
  });
});
