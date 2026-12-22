/**
 * S21 smoke: the week page shows Holo's card and "Plan my week" without a
 * plan and asks the server only on that tap; with a plan it lays out seven
 * columns of photo slots, a slot opens its sheet with the recipe photo and
 * "Open recipe", an ungrounded dish shows "—" and cannot be logged, and
 * "Log meal" sends one idempotent request. Adding to the shopping list is
 * previewed first and writes only the ticked lines. The kcal card averages
 * the grounded dishes per meal and per day, each day column carries its
 * total, and the week is written into the Recipes page plan once per plan.
 */
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@/components/trainer/bubble/TrainerBubbleHost', () => ({ TrainerBubbleHost: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A', divider: '#333' },
  }),
}));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button">
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/components/ui/ScreenBackground', () => {
  const { View } = require('react-native');
  return { ScreenBackground: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View testID="holo-hologram" /> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { Text } = require('react-native');
  return { HoloEmoji: () => <Text>holo</Text> };
});
jest.mock('@/utils/reportAiContent', () => ({ presentReportAiDialog: jest.fn() }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) }, getFullImageUrl: (u: string) => u }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/kcal/helpers', () => ({ localDate: () => '2026-10-07', newIdempotencyKey: () => 'key-0000000001' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' }, user: { id: 'u1' } }) } }));
const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn(), loading: jest.fn(() => 'toast-1') };
jest.mock('@/store/useHoloToastStore', () => ({
  holoToast: {
    success: (...a: unknown[]) => mockToast.success(...(a as [])),
    error: (...a: unknown[]) => mockToast.error(...(a as [])),
    info: (...a: unknown[]) => mockToast.info(...(a as [])),
    loading: (...a: unknown[]) => mockToast.loading(...(a as [])),
  },
}));
const mockAddItem = jest.fn(async () => undefined);
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: { getState: () => ({ currentListId: 'list-1', createList: jest.fn(), addItem: (...a: unknown[]) => mockAddItem(...(a as [])) }) } }));
const mockMirror = jest.fn(async () => ({ added: 3, replaced: 0, skipped: 0 }));
jest.mock('@/plan/mirrorToCookingPlan', () => ({ mirrorWeekToCookingPlan: (...a: unknown[]) => mockMirror(...(a as [])) }));
jest.mock('@/utils/cleanIngredientName', () => ({ cleanIngredientName: (n: string) => n }));
jest.mock('@/utils/shoppingCategory', () => ({ getShoppingCategoryFromIngredient: () => 'produce' }));
jest.mock('@/utils/recipeShoppingQuantity', () => ({ toShoppingQuantity: (_n: string, q: number, u: string) => ({ quantity: q, unit: u }) }));

const mockApi = {
  fetchToday: jest.fn(async () => ({ ok: true, data: { date: '2026-10-07', plan_id: null, start_date: null, end_date: null, slots: { breakfast: null, lunch: null, dinner: null } } })),
  fetchCurrentWeek: jest.fn(async () => ({ ok: true, data: null as unknown })),
  generateWeek: jest.fn(async () => ({ ok: false, reason: 'provider' })),
  logSlot: jest.fn(async () => ({ ok: false, reason: 'server' })),
};
// Lazy delegates: the factory runs while the hoisted imports load, before `mockApi` exists.
jest.mock('@/plan/planApi', () => ({
  fetchToday: (...a: unknown[]) => mockApi.fetchToday(...(a as [])),
  fetchCurrentWeek: (...a: unknown[]) => mockApi.fetchCurrentWeek(...(a as [])),
  generateWeek: (...a: unknown[]) => mockApi.generateWeek(...(a as [])),
  logSlot: (...a: unknown[]) => mockApi.logSlot(...(a as [])),
}));

import { MealPlanWeekScreen } from '../MealPlanWeekScreen';
import { usePlanStore } from '@/plan/usePlanStore';
import type { PlanMeal, PlanWeek } from '@/plan/types';

const meal = (date: string, mealType: PlanMeal['mealType'], over: Partial<PlanMeal> = {}): PlanMeal => ({
  version: 2,
  date,
  mealType,
  recipeKey: `plan-${mealType}-${date}`,
  recipeTitle: `${mealType} ${date}`,
  ingredients: [
    { name: 'Eggs', name_en: 'eggs', grams: 120, inventory_item_id: 'inv-1', db_source: 'fatsecret', db_ref: 'e' },
    { name: 'Spinach', name_en: 'spinach', grams: 80, inventory_item_id: null, db_source: 'fatsecret', db_ref: 's' },
    { name: 'Feta', name_en: 'feta', grams: 40, inventory_item_id: null, db_source: 'off', db_ref: 'f' },
  ],
  prepTime: 20,
  nutrition: { kcal: 380, protein_g: 25, carbs_g: 6, fat_g: 28 },
  nutrition_source: 'db',
  logged_meal_id: null,
  source: 'library',
  recipe_id: `rid-${mealType}`,
  image_url: `https://img/${mealType}.jpg`,
  ...over,
});

const plan: PlanWeek = {
  id: 'p1',
  start_date: '2026-10-05',
  end_date: '2026-10-11',
  created_at: '2026-10-05T00:00:00Z',
  meals: [meal('2026-10-07', 'lunch'), meal('2026-10-07', 'dinner', { nutrition: null, nutrition_source: 'unavailable' }), meal('2026-10-09', 'breakfast')],
};

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const render = async (): Promise<TestRenderer.ReactTestRenderer> => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<MealPlanWeekScreen />);
  });
  await flush();
  return r;
};

const press = async (r: TestRenderer.ReactTestRenderer, testID: string) => {
  const node = r.root.findAll((n) => n.props.testID === testID)[0];
  const target = typeof node.props.onPress === 'function' ? node : node.findAll((n) => typeof n.props.onPress === 'function')[0];
  await act(async () => {
    await target.props.onPress();
  });
  await flush();
};

beforeEach(() => {
  jest.clearAllMocks();
  usePlanStore.getState().reset();
  mockApi.fetchCurrentWeek.mockResolvedValue({ ok: true, data: null });
});

describe('without a plan', () => {
  it('shows the empty card; nothing is generated until the tap', async () => {
    const r = await render();
    expect(r.root.findAllByProps({ testID: 'plan-empty' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByProps({ testID: 'plan-holo' }).length).toBeGreaterThan(0);
    expect(r.root.findAllByProps({ testID: 'holo-hologram' }).length).toBeGreaterThan(0);
    expect(mockApi.generateWeek).not.toHaveBeenCalled();
    await press(r, 'plan-generate');
    expect(mockApi.generateWeek).toHaveBeenCalledWith('2026-10-07', 'key-0000000001');
    expect(mockToast.error).toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('sends a locked answer to the plans screen', async () => {
    mockApi.generateWeek.mockResolvedValueOnce({ ok: false, reason: 'locked' } as any);
    const r = await render();
    await press(r, 'plan-generate');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
    act(() => r.unmount());
  });
});

describe('with a plan', () => {
  beforeEach(() => {
    mockApi.fetchCurrentWeek.mockResolvedValue({ ok: true, data: plan });
  });

  it('lays out seven day columns with the recipe photos, and Holo counts the grounded dishes', async () => {
    const r = await render();
    const cols = new Set(r.root.findAll((n) => typeof n.props.testID === 'string' && /^plan-day-\d{4}-\d{2}-\d{2}$/.test(n.props.testID)).map((n) => n.props.testID));
    expect(cols.size).toBe(7);
    const holo = r.root.findAll((n) => n.props.testID === 'plan-holo')[0];
    expect(holo.props.subtitle).toContain('"grounded":2,"total":3');
    expect(holo.props.title).toBe('mealPlanV2.week_title');
    const photo = r.root.findAll((n) => n.props.testID === 'plan-slot-2026-10-07-lunch-photo')[0];
    expect(photo.props.source).toEqual({ uri: 'https://img/lunch.jpg' });
    act(() => r.unmount());
  });

  it('sums kcal per meal and per day from the grounded dishes only', async () => {
    const r = await render();
    const text = (id: string) => r.root.findAll((n) => n.props.testID === id)[0].findAllByType(Text).map((n) => String(n.props.children)).join(' ');
    // Lunch 380 (Wed) averages to 380; dinner is ungrounded; breakfast 380 (Fri); day = 380 + 380.
    expect(text('plan-kcal-lunch')).toContain('380');
    expect(text('plan-kcal-dinner')).toContain('—');
    expect(text('plan-kcal-day')).toContain('760');
    // Wednesday has one grounded dish of two, so its line is a floor; Friday is complete; Monday has nothing.
    expect(text('plan-day-2026-10-07-kcal')).toBe('mealPlanV2.kcal_at_least:{"count":380}');
    expect(text('plan-day-2026-10-09-kcal')).toBe('widgets.meal_plan.kcal:{"count":380}');
    expect(text('plan-day-2026-10-05-kcal')).toBe('—');
    act(() => r.unmount());
  });

  it('writes the week into the Recipes page plan once per plan', async () => {
    const r = await render();
    expect(mockMirror).toHaveBeenCalledTimes(1);
    expect(mockMirror).toHaveBeenCalledWith(plan.meals, 'en');
    expect(usePlanStore.getState().mirroredPlanId).toBe('p1');
    expect(mockToast.info).toHaveBeenCalledWith('mealPlanV2.toast.in_recipes');
    act(() => r.unmount());
    const again = await render();
    expect(mockMirror).toHaveBeenCalledTimes(1);
    act(() => again.unmount());
  });

  it('a slot sheet shows the photo and "Open recipe" opens the library recipe', async () => {
    const r = await render();
    await press(r, 'plan-slot-2026-10-07-lunch');
    expect(r.root.findAll((n) => n.props.testID === 'plan-sheet-photo')[0].props.source).toEqual({ uri: 'https://img/lunch.jpg' });
    await press(r, 'plan-open-recipe');
    expect(mockNavigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'rid-lunch', source: 'meal_plan' });
    expect(r.root.findAllByProps({ testID: 'plan-slot-sheet' })).toHaveLength(0);
    act(() => r.unmount());
  });

  it('an ungrounded dish shows "—" in its sheet and cannot be logged', async () => {
    const r = await render();
    await press(r, 'plan-slot-2026-10-07-dinner');
    expect(r.root.findAllByProps({ testID: 'plan-slot-sheet' }).length).toBeGreaterThan(0);
    const nutrition = r.root.findAll((n) => n.props.testID === 'plan-sheet-nutrition')[0];
    expect(String(nutrition.props.children)).toContain('—');
    const log = r.root.findAll((n) => n.props.testID === 'plan-log')[0].findAll((n) => n.props.accessibilityRole === 'button')[0];
    expect(log.props.disabled).toBe(true);
    act(() => r.unmount());
  });

  it('"Log meal" sends one idempotent request and marks the slot', async () => {
    mockApi.logSlot.mockResolvedValueOnce({ ok: true, data: { meal: { id: 'm1' }, plan_meal: { ...plan.meals[0], logged_meal_id: 'm1' } } } as any);
    const r = await render();
    await press(r, 'plan-slot-2026-10-07-lunch');
    await press(r, 'plan-log');
    expect(mockApi.logSlot).toHaveBeenCalledWith('p1', 'lunch', { date: '2026-10-07', portion: undefined, recipe_key: 'plan-lunch-2026-10-07' }, 'key-0000000001');
    expect(usePlanStore.getState().week?.meals[0].logged_meal_id).toBe('m1');
    expect(mockToast.success).toHaveBeenCalled();
    act(() => r.unmount());
  });

  it('adding to the shopping list previews the missing lines and writes only the ticked ones', async () => {
    const r = await render();
    await press(r, 'plan-slot-2026-10-07-lunch');
    await press(r, 'plan-add-missing');
    expect(r.root.findAllByProps({ testID: 'plan-preview-sheet' }).length).toBeGreaterThan(0);
    expect(mockAddItem).not.toHaveBeenCalled();
    // Eggs came from the fridge and is not offered; untick Feta.
    expect(r.root.findAllByProps({ testID: 'plan-preview-Eggs' })).toHaveLength(0);
    await press(r, 'plan-preview-Feta');
    await press(r, 'plan-preview-confirm');
    expect(mockAddItem).toHaveBeenCalledTimes(1);
    expect(mockAddItem.mock.calls[0][1]).toMatchObject({ name: 'Spinach', quantity: 80, unit: 'g', source: 'recipe', is_checked: false });
    act(() => r.unmount());
  });
});
