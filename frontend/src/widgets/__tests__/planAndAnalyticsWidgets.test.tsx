/**
 * S21 widget bodies: the Meal plan widget's v2 data state (today's slots,
 * current slot highlighted at 08:00 / 13:00 / 19:00, "—" for an ungrounded
 * dish, "+" on empty slots). Pure mappings are tested on their own. The
 * Analytics widget (12 Oct) is tested in analytics/__tests__.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo }) }));
// Empty-state example photos come from the For-you rail (8 Oct); none here.
// The title hook is a seam: by default it hands back what it was given, a test can answer in another language.
const mockLocalizedTitles = jest.fn((e: { id: string; title: string }[]) => Object.fromEntries(e.map((x) => [x.id, x.title])));
jest.mock('@/widgets/data/recipes', () => ({ useExampleRecipeImages: () => [], useLocalizedRecipeTitles: (e: { id: string; title: string }[]) => mockLocalizedTitles(e), useRecipesWidgetData: () => ({ status: 'empty' }), readyCountOf: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && 'count' in opts ? `${key}:${opts.count}` : key),
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A' },
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ getFullImageUrl: (u: string) => u, apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
// 12 Oct: Free sees the Analytics widget as Standard does; its tap goes to Pricing.
const mockSub: { planId: string } = { planId: 'standard' };
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel(mockSub) }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { success: jest.fn(), error: jest.fn() } }));
const mockSheet = jest.fn();
jest.mock('@/widgets/ReplaceMealSheet', () => ({ ReplaceMealSheet: (p: Record<string, unknown>) => { mockSheet(p); return null; } }));
jest.mock('@/store/useMealPlanStore', () => ({ useMealPlanStore: (sel: (s: unknown) => unknown) => sel({ currentPlan: null, isLoading: false }) }));

const mockCooking: { value: unknown[] } = { value: [] };
jest.mock('@/store/useCookingPlanStore', () => ({
  PLAN_DAYS: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  useCookingPlanStore: (sel: (s: unknown) => unknown) => sel({ plannedRecipes: mockCooking.value }),
}));
const mockPlanData: { value: unknown } = { value: { status: 'empty' } };
jest.mock('@/widgets/data/plan', () => ({ ...jest.requireActual('@/widgets/data/plan'), usePlanWidgetData: () => mockPlanData.value }));

import { MealPlanWidget } from '../widgets/MealPlanWidget';
import { cookingPlanSlots, toPlanWidgetData } from '../data/plan';
import { localDate } from '@/kcal/helpers';
import type { PlanMeal } from '@/plan/types';

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

const textOf = (r: TestRenderer.ReactTestRenderer, testID: string): string => {
  const node = r.root.findAll((n) => n.props.testID === testID)[0];
  const parts: string[] = [];
  const walk = (n: any) => {
    if (typeof n === 'string') parts.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n?.props?.children != null) walk(n.props.children);
  };
  walk(node.props.children);
  return parts.join('');
};

const today = localDate();
const meal = (over: Partial<PlanMeal>): PlanMeal => ({
  version: 2,
  date: today,
  mealType: 'lunch',
  recipeKey: 'plan-soup',
  recipeTitle: 'Soup',
  ingredients: [],
  prepTime: 20,
  nutrition: { kcal: 420, protein_g: 20, carbs_g: 50, fat_g: 10 },
  nutrition_source: 'db',
  logged_meal_id: null,
  ...over,
});

describe('Meal plan widget v2', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  mockPopTo.mockClear();
    mockSub.planId = 'premium';
    mockPlanData.value = {
      status: 'data',
      planId: 'p1',
      date: today,
      slots: { breakfast: meal({ mealType: 'breakfast', recipeTitle: 'Oats', nutrition: null, nutrition_source: 'unavailable' }), lunch: meal({}), dinner: null },
      updatedAt: Date.now(),
    };
  });

  it.each([
    [8, 'breakfast'],
    [13, 'lunch'],
    [19, 'dinner'],
  ])('at %i:00 highlights %s', (hour, slot) => {
    const r = render(<MealPlanWidget size="large" hour={hour} />);
    expect(r.root.findAllByProps({ testID: `widget-meal_plan-${slot}-active` }).length).toBeGreaterThan(0);
    for (const other of ['breakfast', 'lunch', 'dinner'].filter((s) => s !== slot)) {
      expect(r.root.findAllByProps({ testID: `widget-meal_plan-${other}-active` })).toHaveLength(0);
    }
  });

  it('shows database kcal, "—" for an ungrounded dish, and "+" on the empty slot', () => {
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(textOf(r, 'widget-meal_plan-lunch-kcal')).toBe('widgets.meal_plan.kcal:420');
    expect(textOf(r, 'widget-meal_plan-breakfast-kcal')).toBe('—');
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-dinner-add' }).length).toBeGreaterThan(0);
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan-dinner-add' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
  });

  it('tapping a library dish opens its recipe; a dish without a library id opens the plan on the Recipes page (10 Oct)', () => {
    (mockPlanData.value as any).slots.lunch = meal({ source: 'library', recipe_id: 'rid-1' });
    const r = render(<MealPlanWidget size="large" hour={13} />);
    const open = (slot: string) => act(() => r.root.findAll((n) => n.props.testID === `widget-meal_plan-${slot}-open` && typeof n.props.onPress === 'function')[0].props.onPress());
    open('lunch');
    expect(mockNavigate).toHaveBeenLastCalledWith('RecipeDetail', { recipeId: 'rid-1', source: 'meal_plan' });
    open('breakfast');
    expect(mockPopTo).toHaveBeenLastCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
  });

  it('asks the library for the app-language title of a server-plan library dish and shows it (13 Oct)', () => {
    (mockPlanData.value as any).slots.lunch = meal({ source: 'library', recipe_id: 'rid-1', recipeTitle: 'Thai Cabbage Mango Slaw' });
    mockLocalizedTitles.mockImplementationOnce((e) => Object.fromEntries(e.map((x) => [x.id, x.id === 'rid-1' ? 'Тайський салат з капусти та манго' : x.title])));
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(mockLocalizedTitles).toHaveBeenLastCalledWith([{ id: 'rid-1', title: 'Thai Cabbage Mango Slaw' }]);
    expect(r.root.findByProps({ testID: 'widget-meal_plan-lunch-open' }).props.accessibilityLabel).toBe('Тайський салат з капусти та манго');
    // A model-written dish has no library id and keeps its title.
    expect(r.root.findByProps({ testID: 'widget-meal_plan-breakfast-open' }).props.accessibilityLabel).toBe('Oats');
  });

  it('marks a logged slot', () => {
    (mockPlanData.value as any).slots.lunch = meal({ logged_meal_id: 'm1' });
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(textOf(r, 'widget-meal_plan-lunch-kcal')).toContain('mealPlanV2.status.logged');
  });

  it('without a plan shows the three slots with a picture and "+" (8 Oct), not the empty sentence', () => {
    mockPlanData.value = { status: 'empty' };
    mockCooking.value = [];
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-empty' })).toHaveLength(0);
    for (const slot of ['breakfast', 'lunch', 'dinner']) expect(r.root.findAllByProps({ testID: `widget-meal_plan-${slot}-add` }).length).toBeGreaterThan(0);
    // Every slot shows a picture even before For-you answers: one of our bundled library photos (15 Oct).
    for (const slot of ['breakfast', 'lunch', 'dinner']) expect(r.root.findAllByProps({ testID: `widget-meal_plan-${slot}-example` }).length).toBeGreaterThan(0);
    // The "+" really adds (15 Oct): it opens the add sheet for that slot and today, not the plan page.
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan-dinner-add' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSheet).toHaveBeenLastCalledWith(expect.objectContaining({ slot: 'dinner', entryId: undefined, visible: true }));
    // The card itself still opens the plan page.
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
  });

  it.each(['free', 'standard'])('on %s it is the locked frame: example slots without "+", one line, and the whole card opens Premium plans (2 Nov)', (plan) => {
    mockSub.planId = plan;
    const onSeePlans = jest.fn();
    const r = render(<MealPlanWidget size="large" hour={13} onSeePlans={onSeePlans} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-open' })).toHaveLength(0);
    for (const slot of ['breakfast', 'lunch', 'dinner']) expect(r.root.findAllByProps({ testID: `widget-meal_plan-${slot}-example` }).length).toBeGreaterThan(0);
    expect(r.root.findAll((n) => n.props.name === 'add')).toHaveLength(0);
    expect(JSON.stringify(r.toJSON())).toContain('widgets.meal_plan.locked_line');
    expect(JSON.stringify(r.toJSON())).not.toContain('widgets.see_plans');
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenLastCalledWith('Pricing', { source: 'locked_feature', sourceFeature: 'widget_meal_plan', requiredPlan: 'premium' });
    expect(onSeePlans).not.toHaveBeenCalled();
  });

  it("Premium sees the plan, not the lock, even when Home's planner has today's recipes", () => {
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(JSON.stringify(r.toJSON())).not.toContain('widgets.meal_plan.locked_line');
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-open' }).length).toBeGreaterThan(0);
  });

  it('when the server answers locked, Premium sees the same locked frame that opens Premium plans', () => {
    mockPlanData.value = { status: 'locked' };
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(JSON.stringify(r.toJSON())).toContain('widgets.meal_plan.locked_line');
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockNavigate).toHaveBeenLastCalledWith('Pricing', { source: 'locked_feature', sourceFeature: 'widget_meal_plan', requiredPlan: 'premium' });
  });

  it("without a v2 plan shows today's Recipes-planner recipe and opens Recipes (8 Oct)", () => {
    const dayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
    mockPlanData.value = { status: 'empty' };
    mockCooking.value = [{ day: dayKey, recipeId: 'r-sardine', recipe: { id: 'r-sardine', title: 'Sardine tapas bowl', cookTime: 11, calories: 620 } }];
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-empty' })).toHaveLength(0);
    expect(textOf(r, 'widget-meal_plan-lunch-active')).toContain('Sardine tapas bowl');
    // Planner slots carry remove/replace instead of a kcal line, and never the model's 620.
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-kcal' })).toHaveLength(0);
    expect(textOf(r, 'widget-meal_plan-lunch-active')).not.toContain('620');
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan-dinner-add' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockSheet).toHaveBeenLastCalledWith(expect.objectContaining({ slot: 'dinner', entryId: undefined }));
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
    mockCooking.value = [];
  });

  it('a filled slot shows the recipe photo, or the Holo chef picture when the dish has none (8 Oct)', () => {
    const dayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
    mockPlanData.value = { status: 'empty' };
    mockCooking.value = [{ day: dayKey, recipeId: 'r-sardine', recipe: { id: 'r-sardine', title: 'Sardine tapas bowl', image_url: 'https://img/sardine.jpg' } }];
    const r = render(<MealPlanWidget size="large" hour={13} />);
    const photo = r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-photo' }).find((n) => typeof n.type === 'string') ?? r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-photo' })[0];
    expect(photo.props.source.uri).toContain('sardine.jpg');
    mockCooking.value = [];

    // v2 dish from the server: no photo → bundled Holo chef picture (a require()d asset, not a remote uri).
    mockPlanData.value = { status: 'data', planId: 'p1', date: localDate(new Date()), updatedAt: Date.now(), slots: { breakfast: null, lunch: meal({ recipeKey: 'k-soup', recipeTitle: 'Lentil soup' }), dinner: null } };
    const r2 = render(<MealPlanWidget size="large" hour={13} />);
    const chef = r2.root.findAllByProps({ testID: 'widget-meal_plan-lunch-photo' })[0];
    expect(chef.props.source).toBeTruthy();
    expect(chef.props.source.uri).toBeUndefined();
  });
});

describe('cookingPlanSlots', () => {
  const thu = new Date(2026, 9, 8, 11, 0); // Thursday
  const entry = (day: string, id: string, meal_type?: string) => ({ day, recipeId: id, recipe: { id, title: id, meal_type } as any }) as any;
  it("places today's entries by meal type, the rest from the current slot on, and ignores other days", () => {
    const out = cookingPlanSlots([entry('thu', 'a'), entry('thu', 'b', 'breakfast'), entry('fri', 'c'), entry('thu', 'd')], thu, 'lunch');
    expect(out?.breakfast?.recipeTitle).toBe('b');
    expect(out?.lunch?.recipeTitle).toBe('a');
    expect(out?.dinner?.recipeTitle).toBe('d');
    expect(out?.lunch).toMatchObject({ nutrition: null, nutrition_source: 'unavailable', logged_meal_id: null });
    expect(cookingPlanSlots([entry('fri', 'c')], thu, 'lunch')).toBeNull();
  });
  it('puts a recipe on the meal the user chose, over its own type, and keeps snacks off the widget', () => {
    const chosen = (id: string, mealSlot: string, meal_type?: string) => ({ ...entry('thu', id, meal_type), mealSlot });
    const out = cookingPlanSlots([chosen('cod', 'lunch', 'dinner'), chosen('nuts', 'snack'), entry('thu', 'soup', 'lunch'), entry('thu', 'x')], thu, 'breakfast');
    expect(out?.lunch?.recipeTitle).toBe('cod');
    // 'soup' is a lunch recipe but lunch is taken by a choice, so it fills the next free slot.
    expect(out?.breakfast?.recipeTitle).toBe('soup');
    expect(out?.dinner?.recipeTitle).toBe('x');
    expect(Object.values(out ?? {}).some((m) => m?.recipeTitle === 'nuts')).toBe(false);
  });
});

describe('toPlanWidgetData', () => {
  const now = Date.now();
  const snap = { date: today, plan_id: 'p1', start_date: today, end_date: today, slots: { breakfast: null, lunch: meal({}), dinner: null } };
  it('loading until the first answer, empty without a plan, data for today, stale after 15 minutes', () => {
    expect(toPlanWidgetData({ today: null, fetchedAt: null, status: 'idle', now })).toEqual({ status: 'loading' });
    expect(toPlanWidgetData({ today: { ...snap, plan_id: null }, fetchedAt: now, status: 'ready', now })).toEqual({ status: 'empty' });
    expect(toPlanWidgetData({ today: snap, fetchedAt: now, status: 'ready', now }).status).toBe('data');
    expect(toPlanWidgetData({ today: snap, fetchedAt: now - 16 * 60_000, status: 'ready', now }).status).toBe('stale');
    expect(toPlanWidgetData({ today: snap, fetchedAt: now, status: 'error', now }).status).toBe('error');
    expect(toPlanWidgetData({ today: snap, fetchedAt: now, status: 'locked', now })).toEqual({ status: 'locked' });
  });

  it("a snapshot from another day is not today's plan", () => {
    expect(toPlanWidgetData({ today: { ...snap, date: '2020-01-01' }, fetchedAt: now, status: 'ready', now })).toEqual({ status: 'empty' });
  });
});
