import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
let mockParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }), useIsFocused: () => true, useRoute: () => ({ params: mockParams }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en' } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333' },
    shadows: { level2: {} },
  }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/holo/chatV2/HoloDisc', () => ({ HoloDisc: () => null }));
jest.mock('@/components/ui/Modal', () => ({ Modal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null) }));
jest.mock('@/components/ui/KeyboardAvoidingView', () => {
  const { View } = require('react-native');
  return { KeyboardAvoidingView: View };
});
jest.mock('@/components/ui/AmountTextInput', () => {
  const { TextInput } = require('react-native');
  return { AmountTextInput: TextInput };
});
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityState={{ disabled: !!disabled }} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/store/useAuthStore', () => {
  const hook = (sel: (s: { user: unknown }) => unknown) => sel({ user: { id: 'u1' } });
  return { useAuthStore: hook };
});
const mockSaveSettings = jest.fn();
let mockSettings: Record<string, unknown> = {};
jest.mock('@/store/useUserStore', () => ({
  useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: mockSettings, saveSettings: mockSaveSettings }),
}));
let mockRows: unknown[] | null = [];
jest.mock('@/rescue/outcomes', () => ({ fetchOutcomesBetween: jest.fn(async () => mockRows) }));
let mockInsights = { moneySavedMonth: 0, hasData: false };
const mockFetchInsights = jest.fn(async () => undefined);
jest.mock('@/store/useInsightsStore', () => ({
  useInsightsStore: (sel: (s: unknown) => unknown) => sel({ summary: mockInsights, fetchInsights: mockFetchInsights }),
}));
let mockAnalytics: { byPeriod: Record<string, unknown>; status: Record<string, string> } = { byPeriod: {}, status: {} };
const mockLoadPeriod = jest.fn(async () => undefined);
jest.mock('@/analytics/useAnalyticsStore', () => ({
  useAnalyticsStore: (sel: (s: unknown) => unknown) => sel({ ...mockAnalytics, load: mockLoadPeriod }),
}));
jest.mock('@/utils/currencyConversion', () => ({ ...jest.requireActual('@/utils/currencyConversion'), convertPrice: (usd: number) => usd }));

import { HolosJarScreen } from '../HolosJarScreen';

const thisMonth = (day: number) => new Date(new Date().getFullYear(), new Date().getMonth(), day, 12).toISOString();
const lastMonth = (day: number) => new Date(new Date().getFullYear(), new Date().getMonth() - 1, day, 12).toISOString();
const row = (outcome: string, value: number | null, created_at: string) => ({ outcome, value, currency: value === null ? null : 'EUR', created_at });

async function render() {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<HolosJarScreen />);
  });
  return r;
}
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string');
const text = (r: TestRenderer.ReactTestRenderer, id: string) => {
  const node = r.root.findAll((n) => n.props.testID === id)[0];
  const parts: string[] = [];
  const walk = (c: unknown): void => {
    if (typeof c === 'string' || typeof c === 'number') parts.push(String(c));
    else if (Array.isArray(c)) c.forEach(walk);
    else if (c && typeof c === 'object' && 'props' in (c as object)) walk((c as { props: { children?: unknown } }).props.children);
  };
  walk(node.props.children);
  return parts.join('');
};
const fillOf = (r: TestRenderer.ReactTestRenderer) => {
  const node = r.root.findAll((n) => n.props.testID === 'jar-visual-fill')[0];
  return [node.props.style].flat(3).find((s: { height?: string }) => s && s.height !== undefined).height;
};

beforeEach(() => {
  mockSettings = { currency: { code: 'EUR' } };
  mockRows = [];
  mockSaveSettings.mockClear();
  mockNavigate.mockClear();
  mockInsights = { moneySavedMonth: 0, hasData: false };
  mockFetchInsights.mockClear();
  mockParams = undefined;
  mockAnalytics = { byPeriod: {}, status: {} };
  mockLoadPeriod.mockClear();
});

describe('HolosJarScreen', () => {
  it('mockup: kept amount, of the goal, vs last month, both rows, the goal row and the Holo line', async () => {
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 50, jarGoalCurrency: 'EUR' };
    mockRows = [row('rescued_cooked', 20, thisMonth(2)), row('used', 11, thisMonth(3)), row('rescued_frozen', null, thisMonth(4)), row('wasted', 4.1, thisMonth(5)), row('used', 24, lastMonth(10))];
    const r = await render();
    expect(text(r, 'jar-amount')).toBe('31.00€');
    expect(text(r, 'jar-of-goal')).toBe('jar.of_goal{"goal":"50.00€"}');
    expect(text(r, 'jar-vs-month')).toMatch(/^jar\.vs_month\{"diff":"\+7\.00€","month":".+"\}$/);
    expect(text(r, 'jar-rescued')).toContain('jar.items{"count":3}');
    expect(text(r, 'jar-rescued-value')).toBe('31.00€');
    expect(text(r, 'jar-thrown')).toContain('jar.items{"count":1} · jar.honest_count');
    expect(text(r, 'jar-thrown-value')).toBe('4.10€');
    expect(text(r, 'jar-goal-row')).toContain('jar.goal_row');
    expect(text(r, 'jar-holo-line')).toBe('jar.to_goal{"amount":"19.00€"}');
    expect(fillOf(r)).toBe('62%');
    expect(byId(r, 'jar-empty')).toHaveLength(0);
  });

  it('no goal: no "of your goal", no Holo line, a "Set a goal" row, and the jar measured against last month', async () => {
    mockRows = [row('used', 6, thisMonth(2)), row('used', 12, lastMonth(10))];
    const r = await render();
    expect(byId(r, 'jar-of-goal')).toHaveLength(0);
    expect(byId(r, 'jar-holo-line')).toHaveLength(0);
    expect(text(r, 'jar-goal-row')).toBe('jar.set_goal');
    expect(text(r, 'jar-vs-month')).toContain('"diff":"−6.00€"');
    expect(fillOf(r)).toBe('50%');
  });

  it('a goal in another currency counts as no goal', async () => {
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 50, jarGoalCurrency: 'USD' };
    mockRows = [row('used', 6, thisMonth(2))];
    const r = await render();
    expect(text(r, 'jar-goal-row')).toBe('jar.set_goal');
  });

  it('no priced last month: no "vs" pill, and a priced rescue fills half', async () => {
    mockRows = [row('used', 3, thisMonth(2)), row('used', null, lastMonth(10))];
    const r = await render();
    expect(byId(r, 'jar-vs-month')).toHaveLength(0);
    expect(fillOf(r)).toBe('50%');
  });

  it('rows without a price count, and no number is shown for them', async () => {
    mockRows = [row('used', null, thisMonth(2)), row('wasted', null, thisMonth(3))];
    const r = await render();
    expect(byId(r, 'jar-amount')).toHaveLength(0);
    expect(byId(r, 'jar-rescued-value')).toHaveLength(0);
    expect(byId(r, 'jar-thrown-value')).toHaveLength(0);
    expect(text(r, 'jar-rescued')).toContain('jar.items{"count":1}');
    expect(fillOf(r)).toBe('0%');
  });

  it('nothing at all this month: the empty jar, its line and the Rescue mission button', async () => {
    mockRows = [row('used', 12, lastMonth(10))];
    const r = await render();
    expect(text(r, 'jar-empty')).toBe('jar.empty');
    expect(fillOf(r)).toBe('0%');
    expect(byId(r, 'jar-rescued')).toHaveLength(0);
    act(() => r.root.findByProps({ testID: 'button-rescue.home.action' }).props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('RescueMission');
  });

  it('the insights estimate plus the real amount: ≈ on the total, both split rows, fill and goal use the total', async () => {
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 50, jarGoalCurrency: 'EUR' };
    mockInsights = { moneySavedMonth: 207.5, hasData: true };
    mockRows = [row('rescued_cooked', 20, thisMonth(2)), row('used', 11, thisMonth(3))];
    const r = await render();
    expect(text(r, 'jar-amount')).toBe('common.approx{"amount":"238.50€"}');
    expect(text(r, 'jar-of-goal')).toBe('jar.goal_met{"amount":"50.00€"}');
    expect(text(r, 'jar-split-cooking-value')).toBe('common.approx{"amount":"207.50€"}');
    expect(text(r, 'jar-split-rescued-value')).toBe('31.00€');
    expect(byId(r, 'jar-estimate')).toHaveLength(0);
    expect(text(r, 'jar-holo-line')).toBe('jar.goal_reached{"amount":"238.50€"}');
    expect(fillOf(r)).toBe('100%');
    expect(mockFetchInsights).not.toHaveBeenCalled();
  });

  it('no real amount but an estimate: the big number is the estimate, the rescued row hides, the jar fills from the total', async () => {
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 100, jarGoalCurrency: 'EUR' };
    mockInsights = { moneySavedMonth: 207.5, hasData: true };
    const r = await render();
    expect(text(r, 'jar-amount')).toBe('common.approx{"amount":"207.50€"}');
    expect(text(r, 'jar-of-goal')).toBe('jar.goal_met{"amount":"100.00€"}');
    expect(text(r, 'jar-split-cooking-value')).toBe('common.approx{"amount":"207.50€"}');
    expect(byId(r, 'jar-split-rescued')).toHaveLength(0);
    expect(byId(r, 'jar-empty')).toHaveLength(0);
    expect(byId(r, 'button-rescue.home.action')).toHaveLength(0);
    expect(fillOf(r)).toBe('100%');
  });

  it('no estimate: no ≈, the cooking row hides, insights not loaded yet are fetched for the user', async () => {
    mockRows = [row('used', 6, thisMonth(2))];
    const r = await render();
    expect(text(r, 'jar-amount')).toBe('6.00€');
    expect(byId(r, 'jar-split-cooking')).toHaveLength(0);
    expect(text(r, 'jar-split-rescued-value')).toBe('6.00€');
    expect(byId(r, 'jar-estimate')).toHaveLength(0);
    expect(mockFetchInsights).toHaveBeenCalledWith('u1', undefined);
  });

  it('a read that fails shows one quiet line and no numbers', async () => {
    mockRows = null;
    const r = await render();
    expect(text(r, 'jar-error')).toBe('jar.error');
    expect(byId(r, 'jar-visual')).toHaveLength(0);
  });

  it('the goal sheet saves the typed goal with the currency, and "No goal" clears both', async () => {
    mockRows = [row('used', 6, thisMonth(2))];
    const r = await render();
    act(() => r.root.findAll((n) => n.props.testID === 'jar-goal-row' && n.props.onPress)[0].props.onPress());
    const save = () => r.root.findByProps({ testID: 'button-jar.sheet.save' });
    expect(save().props.disabled).toBe(true);
    act(() => r.root.findAll((n) => n.props.testID === 'jar-goal-input' && n.props.onChangeText)[0].props.onChangeText('40,5'));
    expect(save().props.disabled).toBe(false);
    act(() => save().props.onPress());
    expect(mockSaveSettings).toHaveBeenLastCalledWith({ jarGoal: 40.5, jarGoalCurrency: 'EUR' });
    act(() => r.root.findAll((n) => n.props.testID === 'jar-goal-row' && n.props.onPress)[0].props.onPress());
    act(() => r.root.findByProps({ testID: 'button-jar.sheet.no_goal' }).props.onPress());
    expect(mockSaveSettings).toHaveBeenLastCalledWith({ jarGoal: null, jarGoalCurrency: null });
  });

  const periodData = (estimateBase: number | null, rescues: unknown[], previousRescues: unknown[] = []) => ({
    range: { from: new Date(2026, 9, 9), to: new Date(2026, 10, 8) },
    previousRange: { from: new Date(2026, 8, 9), to: new Date(2026, 9, 9) },
    current: { fridge: { estimateBase, rescues } },
    previous: { fridge: { estimateBase: null, rescues: previousRescues } },
  });

  it('from Analytics Month: the period estimate plus its rescues, the period in the eyebrow, no calendar-month reads', async () => {
    mockParams = { period: 'month' };
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 50, jarGoalCurrency: 'EUR' };
    mockInsights = { moneySavedMonth: 1.3, hasData: true };
    mockAnalytics = { byPeriod: { month: { data: periodData(15.77, [row('used', 1.3, thisMonth(2))], [row('used', 1, lastMonth(2))]) } }, status: { month: 'ready' } };
    const { fetchOutcomesBetween } = jest.requireMock('@/rescue/outcomes');
    fetchOutcomesBetween.mockClear();
    const r = await render();
    expect(mockLoadPeriod).toHaveBeenCalledWith('month');
    expect(text(r, 'jar-amount')).toBe('common.approx{"amount":"17.07€"}');
    expect(text(r, 'jar-split-cooking-value')).toBe('common.approx{"amount":"15.77€"}');
    expect(text(r, 'jar-of-goal')).toBe('jar.of_goal{"goal":"50.00€"}');
    expect(text(r, 'jar-eyebrow')).toMatch(/^jar\.eyebrow\{"month":".*9.* – .*7.*"\}$/);
    expect(text(r, 'jar-vs-month')).toMatch(/"month":".*9.* – .*8.*"/);
    expect(fetchOutcomesBetween).not.toHaveBeenCalled();
    expect(mockFetchInsights).not.toHaveBeenCalled();
  });

  it('from Analytics 3 months: the monthly goal is kept in its row but not measured against the period', async () => {
    mockParams = { period: 'quarter' };
    mockSettings = { currency: { code: 'EUR' }, jarGoal: 50, jarGoalCurrency: 'EUR' };
    mockAnalytics = { byPeriod: { quarter: { data: periodData(131.57, []) } }, status: { quarter: 'ready' } };
    const r = await render();
    expect(text(r, 'jar-amount')).toBe('common.approx{"amount":"131.57€"}');
    expect(byId(r, 'jar-of-goal')).toHaveLength(0);
    expect(byId(r, 'jar-holo-line')).toHaveLength(0);
    expect(text(r, 'jar-goal-row')).toContain('jar.goal_row');
  });

  it('from Analytics, a period that fails to load shows the quiet error line', async () => {
    mockParams = { period: 'month' };
    mockAnalytics = { byPeriod: {}, status: { month: 'error' } };
    const r = await render();
    expect(text(r, 'jar-error')).toBe('jar.error');
  });
});
