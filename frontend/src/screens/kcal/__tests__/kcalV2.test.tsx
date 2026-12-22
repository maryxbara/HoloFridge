/**
 * S16 screens: the Week view draws seven bars from server day totals and
 * opens a day on tap; the Day view shows four slot cards with "+ Add" opening
 * LogMeal on that slot, entry chips (Photo locked below Premium → plans),
 * and switches to Week on the control.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const flags: Record<string, boolean> = { kcal_v2: true, holo_guide: false, holo_guide_v2: false };
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => flags[k] !== false }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockReplace = jest.fn();
let mockRouteParams: Record<string, unknown> | undefined;
jest.mock('@/features/tour/useTourRecheck', () => ({ useTourRecheck: () => undefined }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, replace: mockReplace }),
  useRoute: () => ({ params: mockRouteParams }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', warning: '#F5C156', luxuryBlack: '#0A0A0A', fresh: '#3CCB7F', mintTeal: '#7EB7BF', goldDark: '#B8860B', whiteGlacier: '#FFFFFF' },
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
jest.mock('@/kcal/useKcalPrefs', () => ({
  useKcalPrefs: (sel: (s: { showGrade: boolean; setShowGrade: (v: boolean) => void }) => unknown) => sel({ showGrade: true, setShowGrade: jest.fn() }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), delete: jest.fn() } }));
let mockPlan = 'standard';
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel({ planId: mockPlan }) }));
jest.mock('@/features/subscription/plans', () => ({ normalizePlanId: (p: string) => p }));
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: jest.fn() }));
jest.mock('@/kcal/stockApi', () => ({ undoMealInventory: jest.fn() }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text } = require('react-native');
  return { Button: ({ title }: { title: string }) => <Text>{title}</Text> };
});
jest.mock('@/components/food/UpdateFridgeSheet', () => ({ UpdateFridgeSheet: () => null }));
jest.mock('@/components/holo/HoloTrigger', () => ({ HoloTrigger: () => null }));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
jest.mock('@/widgets/KcalRing', () => {
  const { View } = require('react-native');
  return { KcalRing: () => <View testID="ring" /> };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { KcalDayScreen } from '../KcalDayScreen';
import { useKcalStore } from '@/kcal/useKcalStore';
import { localDate, shiftDate } from '@/kcal/helpers';
import { weekStart } from '@/kcal/journal';

const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((r) => r.unmount());
  });
});
const press = (r: TestRenderer.ReactTestRenderer, testID: string) => act(() => r.root.findAll((n) => n.props.testID === testID && n.props.onPress)[0].props.onPress());
const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;

const today = localDate();
const dayData = {
  date: today,
  meals: [
    { id: 'm1', slot: 'breakfast', eaten_at: `${today}T07:00:00.000Z`, kcal: 410, protein_g: 0, carbs_g: 0, fat_g: 0, kcal_low: null, kcal_high: null, source: 'product', recipe_key: null, inventory_updated: false, items: [{ id: 'i', meal_id: 'm1', name: 'Oat bowl', grams: 300, input_amount: null, input_unit: 'g', confidence: 'high', db_source: 'fatsecret', db_ref: '1', kcal: 410, protein_g: 0, carbs_g: 0, fat_g: 0 }] },
    { id: 'm2', slot: 'lunch', eaten_at: `${today}T12:00:00.000Z`, kcal: 385, protein_g: 0, carbs_g: 0, fat_g: 0, kcal_low: null, kcal_high: null, source: 'product', recipe_key: null, inventory_updated: false, items: [] },
  ],
  totals: { kcal: 795, protein_g: 40, carbs_g: 90, fat_g: 20 },
  target: 2100,
  remaining: 1305,
  goal: { kcal_target: 2100, protein_g: 110, carbs_g: 230, fat_g: 70 },
};
const start = weekStart(today);
const weekData = { start, days: Array.from({ length: 7 }, (_, i) => ({ date: shiftDate(start, i), kcal: i === 0 ? 1800 : 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: i === 0 ? 2 : 0 })), target: 2100 };

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = undefined;
  mockPlan = 'standard';
  act(() => {
    useKcalStore.getState().reset();
    useKcalStore.setState({ today: dayData as any, status: 'ready', goal: dayData.goal as any, days: { [today]: dayData as any } });
  });
  mockGet.mockImplementation(async (url: string) => (url.startsWith('/api/meals/week') ? { success: true, data: weekData } : { success: true, data: dayData }));
});

describe('KcalDayV2 — day', () => {
  it('E1: every slot is there, "Add <meal>" opens LogMeal with the slot, "+" opens photo / product / recipe', async () => {
    const r = render(<KcalDayScreen />);
    await act(async () => {});
    for (const slot of ['breakfast', 'lunch', 'snack', 'dinner']) expect(has(r, `kcal-slot-${slot}`)).toBe(true);
    expect(has(r, 'meal-row-m1')).toBe(true);
    expect(has(r, 'holo-grade-toggle')).toBe(true);
    press(r, 'meal-row-m1');
    expect(mockNavigate).toHaveBeenCalledWith('EditMeal', { mealId: 'm1', date: today });
    const add = r.root.findAll((n) => typeof n.props.testID === 'string' && /^kcal-slot-[a-z]+-add$/.test(n.props.testID))[0];
    const slot = add.props.testID.split('-')[2];
    press(r, add.props.testID);
    expect(mockNavigate).toHaveBeenCalledWith('LogMeal', { date: today, slot });
    press(r, 'kcal-fab');
    press(r, 'kcal-entry-product');
    expect(mockNavigate).toHaveBeenCalledWith('LogMeal', { date: today, step: 'product' });
    press(r, 'kcal-fab');
    press(r, 'kcal-entry-recipe');
    expect(mockNavigate).toHaveBeenCalledWith('LogMeal', { date: today, step: 'recipe' });
  });

  it('Photo chip sends Standard to plans and Premium to the camera', async () => {
    const r = render(<KcalDayScreen />);
    await act(async () => {});
    press(r, 'kcal-fab');
    press(r, 'kcal-entry-photo');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'premium' }));
    mockPlan = 'premium';
    const p = render(<KcalDayScreen />);
    await act(async () => {});
    press(p, 'kcal-fab');
    press(p, 'kcal-entry-photo');
    expect(mockNavigate).toHaveBeenCalledWith('PhotoMeal', { date: today });
  });

  it('Free: the page replaces itself with the plan page and renders no journal (12 Oct)', async () => {
    mockPlan = 'free';
    const r = render(<KcalDayScreen />);
    await act(async () => {});
    expect(mockReplace).toHaveBeenCalledWith('Pricing', expect.objectContaining({ requiredPlan: 'standard', sourceFeature: 'kcal.log' }));
    expect(has(r, 'kcal-slot-breakfast')).toBe(false);
    expect(has(r, 'kcal-mode')).toBe(false);
    // Standard never sees the gate.
    mockPlan = 'standard';
    mockReplace.mockClear();
    const s = render(<KcalDayScreen />);
    await act(async () => {});
    expect(mockReplace).not.toHaveBeenCalled();
    expect(has(s, 'kcal-mode')).toBe(true);
  });
});

describe('KcalDayV2 — week', () => {
  it('Week shows seven bars from the server, next week is disabled at today, tapping a bar opens that day', async () => {
    const r = render(<KcalDayScreen />);
    await act(async () => {});
    press(r, 'kcal-mode-week');
    await act(async () => {});
    expect(has(r, 'kcal-week')).toBe(true);
    const bars = new Set(r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('kcal-week-day-') && n.props.onPress).map((n) => n.props.testID as string));
    expect(bars.size).toBe(7);
    expect(mockGet.mock.calls.some((c) => String(c[0]).startsWith(`/api/meals/week?start=${start}`))).toBe(true);
    const next = r.root.findAll((n) => n.props.testID === 'kcal-week-next')[0];
    expect(next.props.disabled).toBe(true);
    press(r, `kcal-week-day-${start}`);
    await act(async () => {});
    expect(has(r, 'kcal-week')).toBe(false);
    expect(mockGet.mock.calls.some((c) => String(c[0]).startsWith(`/api/meals?date=${start}`))).toBe(true);
  });

  it('with the flag off the S4 screen renders (no mode control)', () => {
    flags.kcal_v2 = false;
    const r = render(<KcalDayScreen />);
    expect(has(r, 'kcal-mode')).toBe(false);
    expect(has(r, 'kcal-goal')).toBe(true);
    flags.kcal_v2 = true;
  });
});
