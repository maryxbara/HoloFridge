/**
 * Remove and replace on the Home Meal plan widget (8 Oct, mockup
 * `docs/mockups/meal-plan-widget-remove-replace.png`): planner slots carry −
 * and ⇄; remove offers undo; the replace sheet shows Holo's pick and others
 * for the same meal, swaps only on a tap, and leaves the plan alone on failure.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo }) }));
jest.mock('@/widgets/data/recipes', () => ({ useExampleRecipeImages: () => [], useLocalizedRecipeTitles: (e: { id: string; title: string }[]) => Object.fromEntries(e.map((x) => [x.id, x.title])) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, opts?: Record<string, unknown>) => (opts && 'title' in opts ? `${key}:${opts.title}` : key) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string) => u }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: 'premium' }) }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => ({ language: 'en' }) } }));
jest.mock('@/store/useRecipeStore', () => ({ normalizeRecipe: (r: any) => ({ ...r, normalized: true }) }));
jest.mock('@/store/useMealPlanStore', () => ({ useMealPlanStore: (sel: (s: unknown) => unknown) => sel({ currentPlan: null, isLoading: false }) }));
jest.mock('@/widgets/data/plan', () => ({ ...jest.requireActual('@/widgets/data/plan'), usePlanWidgetData: () => ({ status: 'empty' }) }));

const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('@/store/useHoloToastStore', () => ({
  get holoToast() {
    return mockToast;
  },
}));
const mockLimit = jest.fn();
jest.mock('@/services/limitErrorToast', () => ({ surfaceLimitError: (...a: unknown[]) => mockLimit(...a) }));
const mockGetByIds = jest.fn();
jest.mock('@/services/recipeLibraryApi', () => ({ getRecipesByIds: (...a: unknown[]) => mockGetByIds(...a) }));
const mockForYou: { value: any[] } = { value: [] };
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => mockForYou.value }));

jest.mock('@/store/useCookingPlanStore', () => {
  const state: any = {
    plannedRecipes: [],
    removeEntry: jest.fn((id: string) => { state.plannedRecipes = state.plannedRecipes.filter((e: any) => e.entryId !== id); }),
    addToPlan: jest.fn((recipe: any, day: string, mealSlot?: string) => {
      state.plannedRecipes = [...state.plannedRecipes, { entryId: `new-${recipe.id}`, recipeId: recipe.id, recipe, day, mealSlot }];
      return true;
    }),
    setEntryServings: jest.fn(),
    replaceEntry: jest.fn(() => true),
  };
  const hook: any = (sel: (s: unknown) => unknown) => sel(state);
  hook.getState = () => state;
  return { PLAN_DAYS: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], useCookingPlanStore: hook };
});

import { MealPlanWidget } from '../widgets/MealPlanWidget';
import { ReplaceMealSheet } from '../ReplaceMealSheet';
import { replacementCandidates } from '../data/plan';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';

const plan = () => useCookingPlanStore.getState() as any;

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};
const press = (r: TestRenderer.ReactTestRenderer, testID: string) =>
  act(() => r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0].props.onPress());
const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;

const todayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
const item = (id: string, meal_type: string, matched = 1, total = 4) => ({ id, recipe_key: id, title: id, image_url: null, cuisine: null, meal_type, protein_g: null, minutes: 20, kcal_per_serving: null, kcal_per_100g: null, matched, total, expiring_used: 0, missing: [], ingredient_names: [] });

beforeEach(() => {
  jest.clearAllMocks();
  plan().plannedRecipes = [{ entryId: 'e-cod', recipeId: 'cod', recipe: { id: 'cod', title: 'Cod bowl' }, day: todayKey, mealSlot: 'lunch', servings: 3 }];
  mockForYou.value = [];
});

describe('replacementCandidates', () => {
  it('keeps the meal, skips what is already planned, puts fridge-covered recipes first, and stops at five', () => {
    const items = [item('a', 'lunch', 1, 4), item('b', 'Lunch', 3, 4), item('c', 'dinner', 4, 4), item('d', 'lunch', 2, 4), item('cod', 'lunch', 4, 4), ...['e', 'f', 'g', 'h'].map((id) => item(id, 'lunch'))];
    const out = replacementCandidates(items as any, 'lunch', new Set(['cod']));
    expect(out.map((r) => r.id)).toEqual(['b', 'd', 'a', 'e', 'f']);
  });
});

describe('Meal plan widget remove / replace', () => {
  it('shows − and ⇄ on a planner slot, not on the empty ones', () => {
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(has(r, 'widget-meal_plan-lunch-remove')).toBe(true);
    expect(has(r, 'widget-meal_plan-lunch-replace')).toBe(true);
    expect(has(r, 'widget-meal_plan-dinner-remove')).toBe(false);
  });

  it('remove takes it off the plan and the toast puts it back with its meal and servings', () => {
    const r = render(<MealPlanWidget size="large" hour={13} />);
    press(r, 'widget-meal_plan-lunch-remove');
    expect(plan().removeEntry).toHaveBeenCalledWith('e-cod');
    expect(mockToast.success).toHaveBeenCalledWith('widgets.meal_plan.undo', expect.objectContaining({ title: 'widgets.meal_plan.removed.lunch' }));

    act(() => mockToast.success.mock.calls[0][1].onPress());
    expect(plan().addToPlan).toHaveBeenCalledWith(expect.objectContaining({ id: 'cod' }), todayKey, 'lunch');
    expect(plan().setEntryServings).toHaveBeenCalledWith('new-cod', 3);
  });

  it('replace opens the sheet for that meal', () => {
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByType(ReplaceMealSheet)).toHaveLength(0);
    press(r, 'widget-meal_plan-lunch-replace');
    const sheet = r.root.findByType(ReplaceMealSheet);
    expect(sheet.props).toMatchObject({ slot: 'lunch', day: todayKey, entryId: 'e-cod', currentTitle: 'Cod bowl' });
  });
});

describe('ReplaceMealSheet', () => {
  const sheet = (onClose = jest.fn()) => render(<ReplaceMealSheet visible slot="lunch" day={todayKey as any} entryId="e-cod" currentTitle="Cod bowl" onClose={onClose} />);
  const choose = async (r: TestRenderer.ReactTestRenderer, testID: string) => {
    await act(async () => {
      await r.root.findAll((n) => n.props.testID === testID && typeof n.props.onPress === 'function')[0].props.onPress();
    });
  };

  it("offers Holo's pick and others for the meal, and swaps only on a tap", async () => {
    mockForYou.value = [item('soup', 'lunch', 3, 4), item('salad', 'lunch'), item('cod', 'lunch', 4, 4), item('pie', 'dinner')];
    mockGetByIds.mockResolvedValue([{ id: 'soup', title: 'soup' }]);
    const onClose = jest.fn();
    const r = sheet(onClose);
    expect(has(r, 'replace-meal-pick')).toBe(true);
    expect(has(r, 'replace-meal-option-salad')).toBe(true);
    expect(has(r, 'replace-meal-option-cod')).toBe(false);
    expect(has(r, 'replace-meal-option-pie')).toBe(false);
    expect(plan().replaceEntry).not.toHaveBeenCalled();

    await choose(r, 'replace-meal-pick');
    expect(mockGetByIds).toHaveBeenCalledWith(['soup'], 't', 'en');
    expect(plan().replaceEntry).toHaveBeenCalledWith('e-cod', expect.objectContaining({ id: 'soup', normalized: true }), 'lunch');
    expect(onClose).toHaveBeenCalled();
  });

  it('leaves the plan alone and says so when the recipe cannot be loaded', async () => {
    mockForYou.value = [item('soup', 'lunch')];
    mockGetByIds.mockRejectedValue(new Error('offline'));
    const onClose = jest.fn();
    const r = sheet(onClose);
    await choose(r, 'replace-meal-pick');
    expect(plan().replaceEntry).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith('widgets.meal_plan.replace_failed');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with nothing else for the meal says so, and still opens the library filtered to it', () => {
    const r = sheet();
    expect(has(r, 'replace-meal-empty')).toBe(true);
    press(r, 'replace-meal-library');
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { filters: { mealType: 'lunch' } } });
  });

  describe('as the add sheet for an empty slot (15 Oct)', () => {
    it('the "+" on an empty widget slot opens it for that slot and today', () => {
      const r = render(<MealPlanWidget size="large" hour={13} />);
      press(r, 'widget-meal_plan-dinner-add');
      const s = r.root.findByType(ReplaceMealSheet);
      expect(s.props).toMatchObject({ slot: 'dinner', day: todayKey });
      expect(s.props.entryId).toBeUndefined();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('adds the tapped recipe to that day and meal instead of replacing', async () => {
      mockForYou.value = [item('pie', 'dinner', 3, 4), item('stew', 'dinner')];
      mockGetByIds.mockResolvedValue([{ id: 'pie', title: 'pie' }]);
      const onClose = jest.fn();
      const r = render(<ReplaceMealSheet visible slot="dinner" day={todayKey as any} onClose={onClose} />);
      expect(r.root.findAll((n) => n.props.testID === 'replace-meal-pick').length).toBeGreaterThan(0);
      await choose(r, 'replace-meal-pick');
      expect(plan().addToPlan).toHaveBeenCalledWith(expect.objectContaining({ id: 'pie', normalized: true }), todayKey, 'dinner');
      expect(plan().replaceEntry).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });

    it('says it could not add when the recipe cannot be loaded', async () => {
      mockForYou.value = [item('pie', 'dinner')];
      mockGetByIds.mockRejectedValue(new Error('offline'));
      const r = render(<ReplaceMealSheet visible slot="dinner" day={todayKey as any} onClose={jest.fn()} />);
      await choose(r, 'replace-meal-pick');
      expect(plan().addToPlan).not.toHaveBeenCalled();
      expect(mockToast.error).toHaveBeenCalledWith('widgets.meal_plan.add_failed');
    });
  });
});
