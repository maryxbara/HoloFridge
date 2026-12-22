/**
 * Skills (02), Atlas (03) and product card (04): stats and track rows with
 * VoiceOver labels, locked cards as "?" that open nothing, and a product
 * card that hides every section it has no sourced data for.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockNav = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn() };
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  useFocusEffect: (f: () => void) => require('react').useEffect(f, []),
  createNavigationContainerRef: () => ({ isReady: () => false }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k), i18n: { language: 'en', exists: (k: string) => k.startsWith('academy.note.') } }),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en', exists: () => false } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', glowTurquoise: '#A6F5E8', warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', background: '#0A0A0A' } }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return { Button: ({ title, onPress }: { title: string; onPress: () => void }) => <TouchableOpacity onPress={onPress} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity> };
});
jest.mock('@/components/profile/LevelCard', () => {
  const { Text } = require('react-native');
  return { LevelCard: ({ rankName, testID }: { rankName: string; testID: string }) => <Text testID={testID}>{rankName}</Text> };
});
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: require('react-native').View }, useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: (f: () => object) => f(), withTiming: (v: unknown) => v }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));
jest.mock('@/utils/currencyConversion', () => ({ formatPrice: (v: number, c: string) => `${v.toFixed(2)} ${c}` }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => {
  const state = { user: { id: 'u1', email: 'sam@example.com' }, session: { access_token: 't', user: { id: 'u1' } } };
  const hook = (sel: (s: unknown) => unknown) => sel(state);
  hook.getState = () => state;
  return { useAuthStore: hook };
});
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: (sel: (s: unknown) => unknown) => sel({ language: 'en' }) }));
const mockInventory = { items: [] as unknown[] };
jest.mock('@/store/useInventoryStore', () => ({ stemCanonicalKey: (k: string) => k.replace(/s$/, ''), useInventoryStore: (sel: (s: unknown) => unknown) => sel(mockInventory) }));
let mockTips: unknown[] | null = null;
jest.mock('@/find/useHoloFind', () => ({ useHoloFindData: () => ({ tips: mockTips, saved: null }) }));
jest.mock('@/achievements/useAchievementsV2', () => ({ useAchievementsV2: (sel: (s: unknown) => unknown) => sel({ data: { summary: { totalXp: 165, level: 2 } } }) }));
jest.mock('@/achievements/useSavingsCurrency', () => ({ useSavingsCurrency: () => 'EUR' }));
jest.mock('@/streak/useStreakStore', () => ({ useStreakStore: (sel: (s: unknown) => unknown) => sel({ count: 9 }) }));
jest.mock('@/jar/useJar', () => ({ useJar: () => ({ status: 'ready', current: { kept: 12.4, keptPriced: 3 } }) }));
jest.mock('@/academy/api', () => ({
  ...jest.requireActual('@/academy/api'),
  fetchState: jest.fn(async () => ({ ok: false, reason: 'network' })),
  fetchAtlas: jest.fn(),
  fetchProduct: jest.fn(),
  postMatch: jest.fn(async (names: string[]) => ({ ok: true, data: { keys: names.map((n) => (/avocado/i.test(n) ? 'avocado' : null)) } })),
}));

import * as api from '@/academy/api';
import { addDays, localDate } from '@/academy/lesson';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { AcademySkillsScreen } from '../AcademySkillsScreen';
import { AcademyAtlasScreen } from '../AcademyAtlasScreen';
import { AcademyProductScreen } from '../AcademyProductScreen';

let tree: TestRenderer.ReactTestRenderer;
const byId = (id: string) => tree.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string')[0] ?? tree.root.findAll((n) => n.props.testID === id)[0];
const has = (id: string) => tree.root.findAll((n) => n.props.testID === id).length > 0;
const texts = () => tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const render = async (el: React.ReactElement) => {
  await act(async () => {
    tree = TestRenderer.create(el);
  });
};
// Local tomorrow, as the screen reads it: a UTC date is still today just after local midnight.
const soon = () => addDays(localDate(), 1);

beforeEach(() => {
  jest.clearAllMocks();
  mockInventory.items = [];
  useAcademyStore.getState().reset();
});
afterEach(() => act(() => tree?.unmount()));

describe('AcademySkillsScreen (02)', () => {
  it('shows the rank card, three stats and six labelled tracks', async () => {
    useAcademyStore.setState({
      owner: 'u1',
      state: { progress: { days_completed: 1, started_at: null, finished_at: null }, today: { days_completed: 1, unlocked_day: 2, current_day: 2, done_today: false, next_opens_on: null, finished: false }, completions: [{ node_id: 'u1.d1.fill', day: 1, kind: 'cook', xp: 25, local_date: '2026-11-08' }], xp: 25, atlas: { learned: 38, total: 240, cards: [] }, gift: null, gift_available: false, plan: 'free' },
    });
    await render(<AcademySkillsScreen />);
    expect(texts()).toContain('achievementsV2.ranks.apprentice.name');
    expect(byId('academy-skills-atlas').props.accessibilityLabel).toBe('38 academy.skills.learned');
    expect(texts()).toContain('≈ 12.40 EUR');
    expect(byId('academy-skills-track-fridge').props.accessibilityLabel).toMatch(/^academy\.track\.fridge, academy\.skills\.level_of/);
    expect(byId('academy-skills-track-plan').props.accessibilityLabel).toBe('academy.track.plan, academy.skills.new');
    await act(async () => byId('academy-skills-score').props.onPress());
    expect(has('academy-skills-info')).toBe(true);
    await act(async () => byId('academy-skills-atlas').props.onPress());
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyAtlas');
  });
});

describe('AcademyAtlasScreen (03)', () => {
  it('counts what is learned, filters by chip, and keeps locked cards closed', async () => {
    (api.fetchAtlas as jest.Mock).mockResolvedValue({
      ok: true,
      data: { total: 3, learned: 1, products: [{ product_key: 'avocado', number: 1, chip: 'fruit', learned: true, name: 'Avocado' }, { product_key: 'beets', number: 2, chip: 'veg', learned: false, name: null }, { product_key: 'eggs', number: 3, chip: 'dairy', learned: false, name: null }] },
    });
    await render(<AcademyAtlasScreen />);
    expect(texts()).toContain('academy.atlas.title{"n":1,"total":3}');
    expect(byId('academy-atlas-beets').props.accessibilityLabel).toBe('academy.atlas.locked');
    expect(byId('academy-atlas-beets').props.onPress).toBeUndefined();
    await act(async () => byId('academy-atlas-chip-veg').props.onPress());
    expect(has('academy-atlas-avocado')).toBe(false);
    await act(async () => byId('academy-atlas-chip-all').props.onPress());
    await act(async () => byId('academy-atlas-avocado').props.onPress());
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyProduct', { productKey: 'avocado' });
  });
});

describe('AcademyProductScreen (04)', () => {
  const card = {
    product_key: 'avocado',
    number: 7,
    chip: 'fruit',
    name: 'Avocado',
    learned: true,
    cooked: false,
    storage: { place: 'counter', fridge: { min_days: 3, max_days: 4 }, freezer: null, pantry: null, note_key: 'academy.note.fk_9_pantry', source_ref: 'foodkeeper:v128:9' },
    per_100g: { kcal: 160, protein: 2, fat: 14.7, carbs: 8.5, fibre: 6.7, sugars: 0.7, source_ref: 'fdc:1' },
  };

  it('shows sourced sections and an amber at-home pill when it ends soon', async () => {
    mockParams = { productKey: 'avocado' };
    mockInventory.items = [{ id: 'a1', name: 'Avocado', quantity: 1, expiration_date: soon() }];
    (api.fetchProduct as jest.Mock).mockResolvedValue({ ok: true, data: card });
    await render(<AcademyProductScreen />);
    expect(texts()).toContain('academy.atlas.card{"n":"07","category":"academy.atlas.cat.fruit"}');
    expect(has('academy-product-ripeness')).toBe(true);
    expect(texts()).toContain('academy.card.place_counter academy.card.window_fridge{"window":"academy.card.days_range{\\"min\\":3,\\"count\\":4}"} academy.note.fk_9_pantry');
    expect(texts()).toContain('academy.source.fsis');
    expect(texts()).toContain('academy.compare.kcal_value{"value":"160"}');
    expect(texts()).toContain('academy.atlas.home_count{"count":1} · academy.cook.ends_tomorrow');
    expect(has('academy-product-finds')).toBe(false);
    await act(async () => byId('button-academy.card.cook_now').props.onPress());
    expect(mockNav.navigate).toHaveBeenCalledWith('AcademyCook', { productKey: 'avocado', productNames: ['Avocado'] });
  });

  it("shows Holo's finds that name the product, and only those", async () => {
    mockTips = [
      { id: 't1', n: 1, productKeys: ['avocados'], category: null, text: { en: 'An avocado ripens faster next to a banana.', ua: 'Авокадо' } },
      { id: 't2', n: 2, productKeys: ['eggs'], category: null, text: { en: 'Eggs keep best in their box.' } },
      { id: 't3', n: 3, productKeys: [], category: 'vegetables_fruits', text: { en: 'A category tip.' } },
    ];
    mockParams = { productKey: 'avocado' };
    (api.fetchProduct as jest.Mock).mockResolvedValue({ ok: true, data: card });
    await render(<AcademyProductScreen />);
    expect(has('academy-product-finds')).toBe(true);
    expect(texts()).toContain('academy.card.finds');
    expect(texts()).toContain('An avocado ripens faster next to a banana.');
    expect(texts()).not.toContain('Eggs keep best in their box.');
    expect(texts()).not.toContain('A category tip.');
    mockTips = null;
  });

  it('hides what has no data, and the cook button when it is not at home', async () => {
    mockParams = { productKey: 'eggs' };
    (api.fetchProduct as jest.Mock).mockResolvedValue({ ok: true, data: { ...card, product_key: 'eggs', name: 'Eggs', storage: null, per_100g: null } });
    await render(<AcademyProductScreen />);
    expect(has('academy-product-store')).toBe(false);
    expect(has('academy-product-per100')).toBe(false);
    expect(has('academy-product-ripeness')).toBe(false);
    expect(has('academy-product-home')).toBe(false);
    expect(has('button-academy.card.cook_now')).toBe(false);
  });
});
