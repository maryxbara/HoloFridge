/**
 * S15 widget bodies: the pure helpers behind the numbers (never a model
 * number, never "unknown as 0") and the Meal plan widget's slot highlight.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo }) }));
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
// MealPlanWidget → data/recipes → rotation → fridgeMatch → productIcons reaches the real i18n
// module (13 Oct, product icons in every language); the mocked react-i18next has no plugin for it.
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en', t: (k: string) => k, getResourceBundle: () => undefined } }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
// S21: this file covers the legacy Meal plan body; the v2 body has its own test.
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (key: string) => key !== 'meal_plan_v2' }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <TouchableOpacity onPress={onPress} accessibilityRole="button">
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));

const mockInventory: { items: unknown[] } = { items: [] };
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: mockInventory.items, isLoading: false, error: null }) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
// The Recipes widget reads the diet goal (8 Oct: its pick is the For-you hero row).
jest.mock('@/store/useUserStore', () => ({
  useUserStore: Object.assign((sel: (s: unknown) => unknown) => sel({ settings: {} }), { getState: () => ({ settings: {}, updateSettings: jest.fn() }) }),
}));
const mockKcalData = jest.fn((_enabled?: boolean) => ({ status: 'empty' }));
jest.mock('@/widgets/data/kcal', () => ({ useKcalWidgetData: (enabled?: boolean) => mockKcalData(enabled) }));
// 2 Nov: Free sees the Analytics kcal lock on the Kcal widget and loads nothing.
const mockSub: { planId: string } = { planId: 'standard' };
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel(mockSub) }));
jest.mock('@/store/useFamilyStore', () => ({ useFamilyStore: (sel: (s: unknown) => unknown) => sel({ showFamilyItems: false, myGroups: [] }) }));
jest.mock('@/store/useCookingPlanStore', () => ({
  PLAN_DAYS: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  useCookingPlanStore: (sel: (s: unknown) => unknown) => sel({ plannedRecipes: [] }),
}));

const mockPlan: { currentPlan: unknown; isLoading: boolean } = { currentPlan: null, isLoading: false };
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/widgets/ReplaceMealSheet', () => ({ ReplaceMealSheet: () => null }));
jest.mock('@/store/useMealPlanStore', () => ({
  useMealPlanStore: (sel: (s: typeof mockPlan) => unknown) => sel(mockPlan),
}));

import { currentSlot, localDateKey, todaySlots, MealPlanWidget } from '../widgets/MealPlanWidget';
import { expiringWithin, pastDate, FridgeWidget } from '../widgets/FridgeWidget';
import { KcalWidget, macroLine } from '../widgets/KcalWidget';
import { ringShare } from '../KcalRing';
import { readyCountOf } from '../data/recipes';

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

describe('meal plan slots', () => {
  it('picks the slot by local hour', () => {
    expect(currentSlot(7)).toBe('breakfast');
    expect(currentSlot(10)).toBe('breakfast');
    expect(currentSlot(11)).toBe('lunch');
    expect(currentSlot(15)).toBe('lunch');
    expect(currentSlot(16)).toBe('dinner');
    expect(currentSlot(23)).toBe('dinner');
  });

  it('keeps only today and the first meal per slot', () => {
    const now = new Date(2026, 9, 7, 9);
    const today = localDateKey(now);
    const meals = [
      { date: today, mealType: 'lunch', recipeTitle: 'Soup', ingredients: [], cost: 0, prepTime: 0, calories: 400 },
      { date: today, mealType: 'lunch', recipeTitle: 'Second', ingredients: [], cost: 0, prepTime: 0, calories: 0 },
      { date: '2026-10-08', mealType: 'breakfast', recipeTitle: 'Tomorrow', ingredients: [], cost: 0, prepTime: 0, calories: 0 },
      { date: `${today}T12:00:00Z`, mealType: 'snack', recipeTitle: 'Apple', ingredients: [], cost: 0, prepTime: 0, calories: 0 },
    ] as const;
    const slots = todaySlots(meals as any, now);
    expect(slots.lunch?.recipeTitle).toBe('Soup');
    expect(slots.breakfast).toBeNull();
    expect(slots.dinner).toBeNull();
  });

  beforeEach(() => {
    mockSub.planId = 'premium';
  });
  afterEach(() => {
    mockSub.planId = 'standard';
  });

  it('highlights the current slot and shows "+" on the empty ones', () => {
    const today = localDateKey();
    mockPlan.currentPlan = { meals: [{ date: today, mealType: 'lunch', recipeTitle: 'Soup', ingredients: [], cost: 0, prepTime: 0, calories: 400 }] };
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-active' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-breakfast-add' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-dinner-add' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-add' })).toHaveLength(0);

    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan-dinner-add' && n.props.accessibilityRole === 'button')[0].props.onPress());
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } });
  });

  it('without a plan for today shows the three slots with a picture and "+" (8 Oct), not the empty sentence', () => {
    mockPlan.currentPlan = { meals: [{ date: '2020-01-01', mealType: 'lunch', recipeTitle: 'Old', ingredients: [], cost: 0, prepTime: 0, calories: 0 }] };
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-empty' })).toHaveLength(0);
    for (const slot of ['breakfast', 'lunch', 'dinner']) expect(r.root.findAllByProps({ testID: `widget-meal_plan-${slot}-add` }).length).toBeGreaterThan(0);
  });

  it('below Premium the legacy widget is the locked frame that opens Premium plans (2 Nov)', () => {
    mockSub.planId = 'standard';
    mockNavigate.mockClear();
  mockPopTo.mockClear();
    mockPlan.currentPlan = { meals: [{ date: localDateKey(), mealType: 'lunch', recipeTitle: 'Soup', ingredients: [], cost: 0, prepTime: 0, calories: 400 }] };
    const r = render(<MealPlanWidget size="large" hour={13} />);
    expect(r.root.findAllByProps({ testID: 'widget-meal_plan-lunch-photo' })).toHaveLength(0);
    expect(r.root.findAll((n) => n.props.name === 'add')).toHaveLength(0);
    act(() => r.root.findAll((n) => n.props.testID === 'widget-meal_plan' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(mockNavigate).toHaveBeenLastCalledWith('Pricing', { source: 'locked_feature', sourceFeature: 'widget_meal_plan', requiredPlan: 'premium' });
  });
});

describe('fridge counts', () => {
  const now = new Date(2026, 9, 7, 12);
  const item = (id: string, expiration_date: string | null, location = 'fridge') => ({ id, expiration_date, location }) as any;
  it('splits expiring-soon from past-date and ignores undated items', () => {
    const items = [item('a', '2026-10-06'), item('b', '2026-10-07'), item('c', '2026-10-09'), item('d', '2026-10-20'), item('e', null), item('f', 'not a date')];
    expect(expiringWithin(items, 3, now).map((i) => i.id)).toEqual(['b', 'c']);
    expect(pastDate(items, now).map((i) => i.id)).toEqual(['a']);
  });

  it('shows no "expiring soon" chip on Home; Holo says it instead (8 Oct)', () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    mockInventory.items = [{ id: 'm', name: 'Milk', expiration_date: tomorrow, location: 'fridge' }];
    try {
      const r = render(<FridgeWidget size="small" />);
      expect(r.root.findAllByProps({ testID: 'widget-fridge-count' }).length).toBeGreaterThan(0);
      expect(r.root.findAllByProps({ testID: 'widget-fridge-expiring' })).toHaveLength(0);
    } finally {
      mockInventory.items = [];
    }
  });
});

describe('kcal widget below Standard', () => {
  const tap = (r: TestRenderer.ReactTestRenderer) => act(() => r.root.findAll((n) => n.props.testID === 'widget-kcal' && typeof n.props.onPress === 'function')[0].props.onPress());
  const setTarget = (r: TestRenderer.ReactTestRenderer) => act(() => r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && n.props.testID !== 'widget-kcal')[0].props.onPress());

  it('Standard: opens the kcal day; "Set target" opens the goal page', () => {
    mockNavigate.mockClear();
  mockPopTo.mockClear();
    const r = render(<KcalWidget size="small" />);
    expect(r.root.findAllByProps({ testID: 'widget-kcal-empty' }).length).toBeGreaterThan(0);
    tap(r);
    expect(mockNavigate).toHaveBeenCalledWith('KcalDay');
    setTarget(r);
    expect(mockNavigate).toHaveBeenCalledWith('KcalGoal');
  });

  it('"N left" carries no soft hyphen in any locale: it is one line that shrinks, never broken mid-word', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(__dirname, '../../i18n/locales');
    for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.json'))) {
      const kcal = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).widgets.kcal;
      for (const [k, v] of Object.entries(kcal)) if (k.startsWith('remaining')) expect(v).not.toContain('\u00AD');
    }
  });

  it('Standard loads the day', () => {
    mockKcalData.mockClear();
    render(<KcalWidget size="small" />);
    expect(mockKcalData).toHaveBeenLastCalledWith(true);
  });

  it('Free: the locked frame with the Analytics kcal line, no data load; the whole card opens Standard plans (2 Nov)', () => {
    mockNavigate.mockClear();
  mockPopTo.mockClear();
    mockKcalData.mockClear();
    mockSub.planId = 'free';
    try {
      const r = render(<KcalWidget size="small" />);
      expect(mockKcalData).toHaveBeenLastCalledWith(false);
      expect(r.root.findAllByProps({ testID: 'widget-kcal-empty' })).toHaveLength(0);
      expect(JSON.stringify(r.toJSON())).toContain('analytics.empty.kcalLocked');
      expect(JSON.stringify(r.toJSON())).not.toContain('widgets.see_plans');
      tap(r);
      expect(mockNavigate).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'standard' }));
    } finally {
      mockSub.planId = 'standard';
    }
  });
});

describe('number helpers', () => {
  it('macro line shows only known macros and nothing when none', () => {
    expect(macroLine({ protein_g: 61.6, carbs_g: 140, fat_g: 38 })).toBe('P 62 · C 140 · F 38');
    expect(macroLine({ protein_g: 20 })).toBe('P 20');
    expect(macroLine({})).toBeNull();
    expect(macroLine({ protein_g: 20, fat_g: 5 }, { p: 'Б', c: 'У', f: 'Ж' })).toBe('Б 20 · Ж 5');
  });

  it('ring share clamps to [0, 1] and is 0 without a target', () => {
    expect(ringShare(500, 2000)).toBe(0.25);
    expect(ringShare(2500, 2000)).toBe(1);
    expect(ringShare(100, 0)).toBe(0);
    expect(ringShare(NaN, 2000)).toBe(0);
  });

  it('match percent is the share of ingredients already in the fridge', () => {
    expect(readyCountOf({ matched: 2, total: 3 })).toBe(2);
    expect(readyCountOf({ matched: 0, total: 0 })).toBeNull();
  });
});
