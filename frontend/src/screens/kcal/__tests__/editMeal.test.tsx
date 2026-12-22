/**
 * Edit meal (13 Oct): the page reads the meal from the store, Save sends only
 * what changed as PATCH /api/meals/:id with an Idempotency-Key and goes back,
 * leaving every item out disables Save, and Remove asks before DELETE.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockRouteParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: mockRouteParams }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k) }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', warning: '#F5C156', luxuryBlack: '#0A0A0A', fresh: '#3CCB7F', mintTeal: '#7EB7BF', goldDark: '#B8860B', whiteGlacier: '#FFFFFF' },
  }),
}));
jest.mock('@/kcal/useKcalPrefs', () => ({
  useKcalPrefs: (sel: (s: { showGrade: boolean; setShowGrade: (v: boolean) => void }) => unknown) => sel({ showGrade: true, setShowGrade: jest.fn() }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockGet = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a), patch: (...a: unknown[]) => mockPatch(...a), delete: (...a: unknown[]) => mockDelete(...a), post: jest.fn() } }));
const mockAlert = jest.fn();
jest.mock('@/store/useHoloPromptStore', () => ({ holoAlert: (...a: unknown[]) => mockAlert(...a) }));
jest.mock('@/components/holo/HoloTrigger', () => {
  const { TouchableOpacity } = require('react-native');
  return { HoloTrigger: ({ onPress, testID }: { onPress: (a: { x: number; y: number; width: number; height: number }) => void; testID?: string }) => (
    <TouchableOpacity onPress={() => onPress({ x: 0, y: 0, width: 32, height: 32 })} testID={testID} />
  ) };
});
jest.mock('@/components/holo/SuggestionBubbles', () => {
  const { View, Text } = require('react-native');
  return { SuggestionBubbles: ({ visible, items = [], testID }: { visible: boolean; items?: { key: string; text: string }[]; testID?: string }) =>
    visible ? <View testID={testID}>{items.map((i) => <Text key={i.key}>{i.text}</Text>)}</View> : null };
});
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityState={{ disabled: !!disabled }}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { EditMealScreen } from '../EditMealScreen';
import { useKcalStore } from '@/kcal/useKcalStore';
import { localDate } from '@/kcal/helpers';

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
const pressButton = (r: TestRenderer.ReactTestRenderer, wrapperID: string) => act(() => r.root.findAll((n) => n.props.testID === wrapperID)[0].findAll((n) => n.props.onPress && n.props.accessibilityState)[0].props.onPress());
const buttonDisabled = (r: TestRenderer.ReactTestRenderer, wrapperID: string) => r.root.findAll((n) => n.props.testID === wrapperID)[0].findAll((n) => n.props.onPress && n.props.accessibilityState)[0].props.accessibilityState.disabled;
const text = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID)[0].props.children;

const today = localDate();
const item = (id: string, name: string, grams: number, kcal: number) => ({ id, meal_id: 'm1', name, grams, input_amount: null, input_unit: 'g', confidence: 'high', db_source: 'fatsecret', db_ref: '1', kcal, protein_g: 0, carbs_g: 0, fat_g: 0 });
const product = { id: 'm1', slot: 'breakfast', eaten_at: `${today}T07:00:00.000Z`, kcal: 300, protein_g: 0, carbs_g: 0, fat_g: 0, kcal_low: null, kcal_high: null, source: 'product', recipe_key: null, inventory_updated: false, items: [item('a', 'Oats', 100, 200), item('b', 'Apple', 50, 100)] };
const recipe = { ...product, id: 'm2', slot: 'dinner', kcal: 160, source: 'recipe', recipe_key: 'borscht', recipe: { id: 'r', title: 'Borscht', image_url: null }, items: [{ ...item('r', 'Borscht', 1, 160), input_amount: 0.5, input_unit: 'serving' }] };
const dayData = { date: today, meals: [product, recipe], totals: { kcal: 460, protein_g: 0, carbs_g: 0, fat_g: 0 }, target: 2000, remaining: 1540, goal: null };

beforeEach(() => {
  jest.clearAllMocks();
  act(() => {
    useKcalStore.getState().reset();
    useKcalStore.setState({ today: dayData as any, status: 'ready', days: { [today]: dayData as any } });
  });
  mockGet.mockResolvedValue({ success: true, data: dayData });
  mockPatch.mockResolvedValue({ success: true, data: { meal: product } });
  mockDelete.mockResolvedValue({ success: true, data: null });
});

describe('EditMealScreen', () => {
  it('product meal: Save is off until something changes; sends slot and every kept row with an Idempotency-Key, then goes back', async () => {
    mockRouteParams = { mealId: 'm1', date: today };
    const r = render(<EditMealScreen />);
    expect(text(r, 'edit-meal-title')).toBe('Oats, apple');
    expect(text(r, 'edit-meal-kcal')).toBe('food.preview_kcal:300');
    expect(buttonDisabled(r, 'edit-meal-save')).toBe(true);

    press(r, 'edit-slot-lunch');
    press(r, 'edit-grams-a');
    act(() => r.root.findAll((n) => n.props.testID === 'edit-custom-a')[0].props.onChangeText('150'));
    expect(text(r, 'edit-meal-kcal')).toBe('food.preview_kcal:400');
    expect(buttonDisabled(r, 'edit-meal-save')).toBe(false);

    await act(async () => {
      pressButton(r, 'edit-meal-save');
    });
    expect(mockPatch).toHaveBeenCalledTimes(1);
    const [url, body, , , meta] = mockPatch.mock.calls[0];
    expect(url).toBe('/api/meals/m1');
    expect(body).toEqual({ slot: 'lunch', items: [{ id: 'a', grams: 150 }, { id: 'b', grams: 50 }] });
    expect(meta.headers['Idempotency-Key']).toBe('meal-uuid-1');
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('leaving every item out disables Save; leaving one out sends the other', async () => {
    mockRouteParams = { mealId: 'm1', date: today };
    const r = render(<EditMealScreen />);
    press(r, 'edit-remove-a');
    expect(text(r, 'edit-meal-kcal')).toBe('food.preview_kcal:100');
    press(r, 'edit-remove-b');
    expect(buttonDisabled(r, 'edit-meal-save')).toBe(true);
    press(r, 'edit-remove-b');
    await act(async () => {
      pressButton(r, 'edit-meal-save');
    });
    expect(mockPatch.mock.calls[0][1]).toEqual({ items: [{ id: 'b', grams: 50 }] });
  });

  it('recipe meal: the portion chips send a portion, never items', async () => {
    mockRouteParams = { mealId: 'm2', date: today };
    const r = render(<EditMealScreen />);
    expect(text(r, 'edit-meal-title')).toBe('Borscht');
    expect(r.root.findAll((n) => n.props.testID === 'edit-grams-r')).toHaveLength(0);
    press(r, 'edit-portion-1.5');
    expect(text(r, 'edit-meal-kcal')).toBe('food.preview_kcal:480');
    await act(async () => {
      pressButton(r, 'edit-meal-save');
    });
    expect(mockPatch.mock.calls[0][1]).toEqual({ portion: 1.5 });
  });

  it('a failed save explains and stays; Remove asks first, then deletes and goes back', async () => {
    mockRouteParams = { mealId: 'm1', date: today };
    mockPatch.mockResolvedValueOnce({ success: false, code: 'PROVIDER_UNAVAILABLE' });
    const r = render(<EditMealScreen />);
    press(r, 'edit-slot-snack');
    await act(async () => {
      pressButton(r, 'edit-meal-save');
    });
    expect(mockAlert).toHaveBeenCalledWith('kcal.edit_failed', 'error.provider');
    expect(mockGoBack).not.toHaveBeenCalled();

    pressButton(r, 'edit-meal-remove');
    const [title, , buttons] = mockAlert.mock.calls[1];
    expect(title).toBe('kcal.delete_title');
    expect(mockDelete).not.toHaveBeenCalled();
    await act(async () => {
      buttons.find((b: { text: string }) => b.text === 'common.delete').onPress();
    });
    expect(mockDelete).toHaveBeenCalledWith('/api/meals/m1', 't', { userAction: true });
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('an unknown meal goes straight back', () => {
    mockRouteParams = { mealId: 'nope', date: today };
    render(<EditMealScreen />);
    expect(mockGoBack).toHaveBeenCalled();
  });

  it("Holo's reading sits on the header hologram and only for this meal's slot", () => {
    mockRouteParams = { mealId: 'm1', date: today };
    const r = render(<EditMealScreen />);
    const host = (id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string');
    expect(host('holo-grade-holo').length).toBe(1);
    expect(host('holo-grade-note')).toHaveLength(0);
    press(r, 'edit-slot-lunch');
    expect(host('holo-grade-holo')).toHaveLength(0);
    press(r, 'edit-slot-breakfast');
    expect(host('holo-grade-holo').length).toBe(1);
  });
});
