/**
 * S17 Recipes top section smoke: the hero shows the pick and a quiet lock on
 * Next below Premium, the rail renders badges and marks a tapped recipe seen,
 * the entry cards carry the fridge count, and a diet chip tap saves the goal.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && 'count' in opts ? `${key}:${opts.count}` : key),
  }),
}));
// PickHeroCard → rotation → fridgeMatch → productIcons reaches the real i18n module (13 Oct,
// product icons in every language); the mocked react-i18next has no plugin for it.
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en', t: (k: string) => k, getResourceBundle: () => undefined } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
const mockStorage: Record<string, string> = {};
jest.mock('@/utils/storage', () => ({
  zustandStorage: {
    getItem: async (k: string) => mockStorage[k] ?? null,
    setItem: async (k: string, v: string) => {
      mockStorage[k] = v;
    },
    removeItem: () => undefined,
  },
}));
const mockPost = jest.fn(async () => ({ success: true }));
const mockGet = jest.fn(async () => ({ success: true, data: { date: '2026-10-07', items: [] } }));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string) => u, apiClient: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), put: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" testID={`btn-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: Object.assign((sel: (s: unknown) => unknown) => sel({ session: { access_token: 't' } }), { getState: () => ({ session: { access_token: 't' } }) }),
}));
const mockSettings: { dietType?: string } = {};
const mockSaveSettings = jest.fn((p: { dietType?: string }) => {
  mockSettings.dietType = p.dietType;
});
jest.mock('@/store/useUserStore', () => ({
  useUserStore: Object.assign((sel: (s: unknown) => unknown) => sel({ settings: mockSettings }), { getState: () => ({ settings: mockSettings, saveSettings: mockSaveSettings }) }),
}));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [{ id: 'i1', name: 'Eggs', expiration_date: null }, { id: 'i2', name: 'Spinach', expiration_date: null }] }),
}));
jest.mock('@/guide/store', () => ({ useGuideStore: (sel: (s: unknown) => unknown) => sel({ cards: { recipes: [{ type: 'cook_it_anyway', params: { recipe: 'Creamy pasta', recipe_key: 'rk', swaps: 2 } }] }, load: jest.fn() }) }));
jest.mock('@/guide/guideApi', () => ({ dailyRecipeToRecipe: (d: unknown) => d, fetchGuideCard: jest.fn(async () => null) }));
jest.mock('@/widgets/data/recipes', () => ({ useRecipesWidgetData: () => ({ status: 'empty' }), refreshPick: jest.fn(async () => ({ ok: false, reason: 'network' })) }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 1 }));
const mockLibrary: { recipes: { id: string; title: string; image_url?: string; prepTime?: number; cookTime?: number; calories: number | null }[] } = { recipes: [] };
jest.mock('@/store/useRecipeStore', () => ({ useRecipeStore: (sel: (s: typeof mockLibrary) => unknown) => sel(mockLibrary) }));
jest.mock('@/widgets/widgets/FridgeWidget', () => ({ expiringWithin: () => [] }));
// The product dictionary pulls in `@/i18n`, which would initialise i18next against the mock above.
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => name }));

import { PickHeroCard } from '../PickHeroCard';
import { ForYouRail } from '../ForYouRail';
import { EntryCards } from '../EntryCards';
import { DietChips } from '../DietChips';
import { RecipesTopV2 } from '../RecipesTopV2';
import { resetForYouCache, resetHeroCursor } from '@/recipes/rotation';
import { useDietGoalsStore } from '@/recipes/diets';

const renderers: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  renderers.push(r);
  return r;
};
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0];
const press = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress();

beforeEach(() => {
  for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  mockNavigate.mockClear();
  mockPost.mockClear();
  mockGet.mockClear();
  mockSaveSettings.mockClear();
  mockSettings.dietType = undefined;
  resetForYouCache();
  resetHeroCursor();
  useDietGoalsStore.setState({ secondary: [] });
});
afterEach(() => {
  renderers.splice(0).forEach((r) => act(() => r.unmount()));
});

describe('PickHeroCard', () => {
  it('shows title + meta, Cook, and a quiet lock on Next below Premium', () => {
    const onNext = jest.fn();
    const r = render(<PickHeroCard pick={{ title: 'Spinach & feta omelette', minutes: 15, kcal: 420, expiringUsed: 2 }} nextLocked onCook={jest.fn()} onNext={onNext} />);
    expect(byId(r, 'pick-hero-title').props.children).toBe('Spinach & feta omelette');
    const texts = r.root.findAllByType(require('react-native').Text).map((n) => String(n.props.children));
    expect(texts).toContain('recipesV2.hero.minutes:15 · recipesV2.hero.kcal:420 · recipesV2.hero.expiring:2');
    expect(texts).toContain('recipesV2.hero.locked');
    act(() => press(r, 'pick-hero-next'));
    expect(onNext).toHaveBeenCalled();
  });

  it('shows the rail\'s "✓ N" badge on the photo when the fridge has some of the ingredients', () => {
    const r = render(<PickHeroCard pick={{ title: 'Tabbouleh bowl', matched: 3 }} nextLocked={false} onCook={jest.fn()} onNext={jest.fn()} />);
    const badge = byId(r, 'pick-hero-badge');
    expect(badge.props.accessibilityLabel).toBe('recipesV2.for_you.badge_ready:3');
    expect(badge.findAllByType(require('react-native').Text).map((n) => n.props.children)).toContain('3');
    const none = render(<PickHeroCard pick={{ title: 'Tabbouleh bowl', matched: 0 }} nextLocked={false} onCook={jest.fn()} onNext={jest.fn()} />);
    expect(none.root.findAll((n) => n.props.testID === 'pick-hero-badge')).toHaveLength(0);
  });

  it('renders the empty line when there is no pick', () => {
    const r = render(<PickHeroCard pick={null} nextLocked={false} onCook={jest.fn()} onNext={jest.fn()} />);
    expect(byId(r, 'pick-hero-empty').props.children).toBe('recipesV2.hero.empty');
  });

  it('always shows a recipe photo: a bundled library photo while loading or without a pick (15 Oct)', () => {
    const r = render(<PickHeroCard pick={null} loading nextLocked={false} onCook={jest.fn()} onNext={jest.fn()} />);
    expect(byId(r, 'pick-hero-photo').props.source).toBeTruthy();
    expect(byId(r, 'pick-hero-empty').props.children).toBe('recipesV2.hero.loading');
  });
});

describe('ForYouRail + EntryCards', () => {
  it('rail shows the badge on the photo, the recipe page numbers in the meta line, and opens on tap', () => {
    const onOpen = jest.fn();
    const items = [
      { id: 'a', recipe_key: 'ka', title: 'Omelette', image_url: null, cuisine: null, minutes: 15, kcal_per_serving: 420, matched: 2, total: 2, expiring_used: 2, missing: [] },
      { id: 'b', recipe_key: 'kb', title: 'Stew', image_url: null, cuisine: null, minutes: 24, kcal_per_serving: 720, kcal_per_100g: 69, matched: 3, total: 4, expiring_used: 0, missing: ['lentils'] },
    ];
    const r = render(<ForYouRail state={{ status: 'ready', items, date: '2026-10-07' }} onOpen={onOpen} />);
    const texts = r.root.findAllByType(require('react-native').Text).map((n) => String(n.props.children));
    // Badge pill over the photo (8 Oct: back from the meta line).
    // Last Text in the pill: the icon (Ionicons) is a Text too in jest.
    const badge = (i: number) => r.root.findAllByProps({ testID: `for-you-badge-${i}` })[0].findAllByType(require('react-native').Text).slice(-1)[0].props.children;
    expect(badge(0)).toBe('recipesV2.for_you.badge_expiring:2');
    expect(badge(1)).toBe('3'); // "✓ 3": what the fridge covers, never the missing count (8 Oct)
    expect(r.root.findAllByProps({ testID: 'for-you-badge-1' })[0].props.accessibilityLabel).toBe('recipesV2.for_you.badge_ready:3');
    // Meta line: cook time + kcal per 100 g when the batch weight is known, per serving otherwise.
    expect(texts).toContain('recipesV2.hero.minutes:24 · 69 recipeDetailScreen.units.kcalPer100g');
    expect(texts).toContain('recipesV2.hero.minutes:15 · recipesV2.hero.kcal:420');
    expect(r.root.findAllByProps({ testID: 'for-you-meta-1' }).length).toBeGreaterThan(0);
    act(() => press(r, 'for-you-item-1'));
    expect(onOpen).toHaveBeenCalledWith(items[1]);
  });

  it('rail is hidden when empty; entry cards show the count and names', () => {
    const r0 = render(<ForYouRail state={{ status: 'ready', items: [], date: '2026-10-07' }} onOpen={jest.fn()} />);
    expect(r0.toJSON()).toBeNull();
    const onFridge = jest.fn();
    const r = render(<EntryCards cookableCount={12} fridgeItemNames={['Eggs', 'Spinach', 'Chicken', 'Tomatoes', 'Milk']} dinnerKcal={500} onFromFridge={onFridge} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    const texts = r.root.findAllByType(require('react-native').Text).map((n) => String(n.props.children));
    expect(texts).toContain('recipesV2.entry.from_fridge:12');
    expect(texts).toContain('recipesV2.entry.names_more:1');
    expect(texts).toContain('recipesV2.entry.dinners_under:500');
    act(() => press(r, 'entry-fridge'));
    expect(onFridge).toHaveBeenCalled();
  });
});

describe('DietChips', () => {
  it('shows eight chips, Balanced on by default, and a tap saves the goal', async () => {
    const r = render(<DietChips />);
    const chips = r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('diet-chips-') && n.props.testID !== 'diet-chips-edit' && typeof n.type === 'string');
    expect(chips).toHaveLength(8);
    expect(byId(r, 'diet-chips-balanced').props.accessibilityState).toEqual({ selected: true });
    await act(async () => {
      press(r, 'diet-chips-keto');
    });
    expect(mockSaveSettings).toHaveBeenCalledWith({ dietType: 'keto' });
  });

  it('Edit exposes the extra goals', () => {
    const r = render(<DietChips />);
    act(() => press(r, 'diet-chips-edit'));
    expect(byId(r, 'diet-chips-paleo')).toBeTruthy();
    expect(byId(r, 'diet-chips-gluten_free')).toBeTruthy();
  });
});

describe('RecipesTopV2', () => {
  it('when the rail has nothing, the hero is the first library recipe with a photo and Cook opens it (15 Oct)', async () => {
    mockGet.mockResolvedValueOnce({ success: false });
    mockLibrary.recipes = [
      { id: 'no-photo', title: 'Plain toast', calories: 120 },
      { id: 'lib-1', title: 'Greek salad', image_url: 'https://x/greek.jpg', prepTime: 10, cookTime: 5, calories: 310 },
    ];
    const r = render(<RecipesTopV2 isPremium={false} showKcal onNextPickFailed={jest.fn()} cookableCount={0} dinnerKcal={500} onFromFridge={jest.fn()} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    await act(async () => {});
    expect(byId(r, 'pick-hero-title').props.children).toBe('Greek salad');
    expect(byId(r, 'pick-hero-photo').props.source).toEqual({ uri: 'https://x/greek.jpg' });
    expect(byId(r, 'pick-hero-empty')).toBeUndefined();
    act(() => press(r, 'btn-recipesV2.hero.cook'));
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'lib-1' });
    mockLibrary.recipes = [];
  });

  it('composes hero from the rail, swap row from the guide card, and marks seen on open', async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: {
        date: '2026-10-07',
        items: [
          { id: 'a', recipe_key: 'ka', title: 'Omelette', image_url: null, cuisine: null, minutes: 15, kcal_per_serving: 420, matched: 2, total: 2, expiring_used: 1, missing: [] },
          { id: 'b', recipe_key: 'kb', title: 'Stew', image_url: null, cuisine: null, minutes: 35, kcal_per_serving: 510, matched: 4, total: 4, expiring_used: 0, missing: [] },
        ],
      },
    });
    const r = render(<RecipesTopV2 isPremium={false} showKcal onNextPickFailed={jest.fn()} cookableCount={3} dinnerKcal={500} onFromFridge={jest.fn()} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    await act(async () => {});
    expect(byId(r, 'pick-hero-title').props.children).toBe('Omelette');
    // The rail skips the hero's row.
    expect(byId(r, 'for-you-item-0')).toBeTruthy();
    expect(byId(r, 'for-you-item-1')).toBeUndefined();
    expect(byId(r, 'swap-row')).toBeTruthy();
    act(() => press(r, 'swap-row'));
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'rk', openSwaps: true });
    act(() => press(r, 'for-you-item-0'));
    expect(mockPost).toHaveBeenCalledWith('/api/recipes/seen', { recipe_key: 'kb', cooked: false }, 't', 10000, { userAction: true });
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'b' });
    act(() => press(r, 'pick-hero-next'));
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
  });

  it('hero is a library recipe with its photo; Next idea moves to the next rail row without a model call (8 Oct)', async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: {
        date: '2026-10-08',
        items: [
          { id: 'a', recipe_key: 'ka', title: 'Omelette', image_url: 'https://img/a.jpg', cuisine: null, minutes: 15, kcal_per_serving: 420, matched: 2, total: 2, expiring_used: 1, missing: [] },
          { id: 'b', recipe_key: 'kb', title: 'Stew', image_url: 'https://img/b.jpg', cuisine: null, minutes: 35, kcal_per_serving: 510, matched: 4, total: 4, expiring_used: 0, missing: [] },
        ],
      },
    });
    const r = render(<RecipesTopV2 isPremium showKcal onNextPickFailed={jest.fn()} cookableCount={3} dinnerKcal={500} onFromFridge={jest.fn()} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    await act(async () => {});
    expect(byId(r, 'pick-hero-title').props.children).toBe('Omelette');
    expect(r.root.findAllByType(require('react-native').Image).some((n) => n.props.source?.uri === 'https://img/a.jpg')).toBe(true);
    const getCalls = mockGet.mock.calls.length;
    act(() => press(r, 'pick-hero-next'));
    expect(byId(r, 'pick-hero-title').props.children).toBe('Stew');
    expect(mockGet.mock.calls.length).toBe(getCalls);
    expect(mockPost).not.toHaveBeenCalled();
    // The rail now shows the row the hero left.
    act(() => press(r, 'for-you-item-0'));
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'a' });
    // Cook opens the library recipe itself, never a generated copy.
    act(() => press(r, 'btn-recipesV2.hero.cook'));
    expect(mockNavigate).toHaveBeenLastCalledWith('RecipeDetail', { recipeId: 'b' });
    await act(async () => {});
    expect(JSON.parse(mockStorage['holo.recipes.heroCursor'])).toMatchObject({ index: 1 });
  });

  it('hero keeps the Next idea position across a relaunch and reads kcal per 100 g like the rail (8 Oct)', async () => {
    const items = [
      { id: 'a', recipe_key: 'ka', title: 'Omelette', image_url: null, cuisine: null, minutes: 15, kcal_per_serving: 420, kcal_per_100g: 150, matched: 2, total: 2, expiring_used: 0, missing: [] },
      { id: 'b', recipe_key: 'kb', title: 'Bowl', image_url: null, cuisine: null, minutes: 19, kcal_per_serving: 920, kcal_per_100g: 135, matched: 4, total: 4, expiring_used: 0, missing: [] },
    ];
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    mockStorage['holo.recipes.heroCursor'] = JSON.stringify({ key: `${date}|`, index: 1 });
    mockGet.mockResolvedValueOnce({ success: true, data: { date, items } });
    const r = render(<RecipesTopV2 isPremium showKcal onNextPickFailed={jest.fn()} cookableCount={3} dinnerKcal={500} onFromFridge={jest.fn()} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    await act(async () => {});
    expect(byId(r, 'pick-hero-title').props.children).toBe('Bowl');
    const texts = r.root.findAllByType(require('react-native').Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children));
    expect(texts).toContain('recipesV2.hero.minutes:19 · 135 recipeDetailScreen.units.kcalPer100g');
    expect(texts).not.toContain('recipesV2.hero.minutes:19 · recipesV2.hero.kcal:920');
  });

  it('free sees cook time but no kcal on the hero or the rail', async () => {
    const items = [
      { id: 'a', recipe_key: 'ka', title: 'Omelette', image_url: null, cuisine: null, minutes: 22, kcal_per_serving: 420, kcal_per_100g: 111, matched: 2, total: 2, expiring_used: 0, missing: [] },
      { id: 'b', recipe_key: 'kb', title: 'Bowl', image_url: null, cuisine: null, minutes: 18, kcal_per_serving: 520, matched: 4, total: 4, expiring_used: 0, missing: [] },
    ];
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    delete mockStorage['holo.recipes.heroCursor'];
    mockGet.mockResolvedValueOnce({ success: true, data: { date, items } });
    const r = render(<RecipesTopV2 isPremium={false} showKcal={false} onNextPickFailed={jest.fn()} cookableCount={3} dinnerKcal={500} onFromFridge={jest.fn()} onPlanWeek={jest.fn()} onDinnersUnder={jest.fn()} />);
    await act(async () => {});
    const texts = r.root.findAllByType(require('react-native').Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children)));
    expect(texts).toContain('recipesV2.hero.minutes:22');
    expect(texts).toContain('recipesV2.hero.minutes:18');
    expect(texts.some((s) => s.includes('kcalPer100g') || s.includes('recipesV2.hero.kcal'))).toBe(false);
  });
});
