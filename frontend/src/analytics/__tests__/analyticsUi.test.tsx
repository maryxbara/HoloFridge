/**
 * Analytics on screen (12 Oct), all from the fixture user: the one Home widget
 * and its four tabs, the page, the details pages and their actions, the report
 * chat, and the report — the same numbers on every surface, no request and no
 * model call on Free and Standard, Premium's words or a silent fallback.
 */

import React from 'react';
import { Alert, Share, StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), popTo: jest.fn(), replace: jest.fn(), goBack: jest.fn() };
let mockRouteParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockRouteParams }),
  useIsFocused: () => true,
}));
jest.mock('react-i18next', () => {
  const t = (key: string, opts?: Record<string, unknown>) => (opts ? `${key}(${Object.entries(opts).map(([k, v]) => `${k}=${v}`).join(',')})` : key);
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', warning: '#F5C156', divider: '#333', luxuryBlack: '#0A0A0A' },
    shadows: { glowTurquoise: {} },
  }),
}));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
let mockReduceMotion = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: ({ testID }: { testID?: string }) => <View testID={testID} />, Line: () => null };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/ui/HoloEmoji', () => ({ HoloEmoji: () => null }));
jest.mock('@/lib/emoji/resolveProductEmoji', () => ({ resolveProductEmoji: () => 'emoji_0001' }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress, leading }: { title: string; onPress: () => void; leading?: React.ReactNode }) => (
      <TouchableOpacity onPress={onPress} testID="button">
        {leading}
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@/components/profile/SettingsSheet', () => ({ SettingsPageHeader: ({ right }: { right?: React.ReactNode }) => <>{right ?? null}</> }));
jest.mock('@/components/shopping/BudgetRing', () => {
  const { Text } = require('react-native');
  return { BudgetRing: ({ label, testID }: { label: string; testID?: string }) => <Text testID={testID}>{label}</Text> };
});
jest.mock('@/components/holo/chatV2/HoloDisc', () => {
  const { View } = require('react-native');
  return { HoloDisc: () => <View testID="holo-disc" /> };
});
jest.mock('@/components/holo/HoloHologram', () => {
  const { View } = require('react-native');
  return { HoloHologram: () => <View testID="holo-hologram" /> };
});
jest.mock('@/components/holo/chatV2/ScopedChatParts', () => {
  const { View } = require('react-native');
  return { HoloAnswerBubble: ({ children, testID }: { children: React.ReactNode; testID?: string }) => <View testID={testID}>{children}</View> };
});
jest.mock('@/components/holo/chatV2/AnswerPrimitives', () => {
  const { Text, TouchableOpacity, View } = require('react-native');
  return {
    AnswerNote: ({ text, testID }: { text: string; testID?: string }) => <Text testID={testID}>{text}</Text>,
    RowPill: ({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) => (
      <TouchableOpacity onPress={onPress} testID={testID}>
        <Text>{label}</Text>
      </TouchableOpacity>
    ),
    TypingDots: ({ testID }: { testID?: string }) => <View testID={testID} />,
    useChatV2Palette: () => ({ text: '#fff', muted: '#888', primary: '#40E0D0', onPrimary: '#000', userText: '#000', holoBubble: '#111', holoBubbleBorder: '#222' }),
  };
});
jest.mock('@/components/holo/SuggestionBubbles', () => {
  const { Text, TouchableOpacity, View } = require('react-native');
  return {
    SuggestionBubbles: ({ visible, items = [], testID }: { visible: boolean; items?: { key: string; eyebrow: string; text: string; onPress: () => void }[]; testID?: string }) =>
      visible ? (
        <View testID={testID}>
          {items.map((i) => (
            <TouchableOpacity key={i.key} onPress={i.onPress} testID={`${testID}-item-${i.key}`}>
              <Text>{`${i.eyebrow}: ${i.text}`}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null,
  };
});
jest.mock('@/components/holo/HoloTrigger', () => {
  const { TouchableOpacity } = require('react-native');
  return { HoloTrigger: ({ onPress, testID }: { onPress: (a: unknown) => void; testID?: string }) => <TouchableOpacity onPress={() => onPress({ x: 0, y: 0, width: 1, height: 1 })} testID={testID ?? 'holo-trigger'} /> };
});
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/utils/productDetection', () => ({ enrichForRecipeSearch: (names: string[]) => names.map((name) => ({ name })) }));
let mockPermissionStatus = 'granted';
jest.mock('@/services/localNotificationService', () => ({
  syncLocalNotifications: jest.fn(async () => undefined),
  getNotificationPermissionStatus: jest.fn(async () => mockPermissionStatus),
}));
// Library photo and app-language title per recipe id; empty by default, a test fills it.
const mockRecipePhotos: { value: Record<string, { image: unknown; title: string | null }> } = { value: {} };
jest.mock('@/analytics/useRecipePhotos', () => ({ useRecipePhotos: () => mockRecipePhotos.value }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
const mockCapture = jest.fn();
const mockShareFile = jest.fn();
const mockSaveFile = jest.fn();
jest.mock('@/analytics/share/exportStory', () => ({
  captureStory: (...a: unknown[]) => mockCapture(...a),
  shareStoryFile: (...a: unknown[]) => mockShareFile(...a),
  saveStoryFile: (...a: unknown[]) => mockSaveFile(...a),
}));
jest.mock('@/widgets/data/recipes', () => ({ useExampleRecipeImages: () => [1, 2, 3] }));
jest.mock('@/services/api', () => ({ apiClient: { post: jest.fn(), put: jest.fn() }, getFullImageUrl: (u: string) => u }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'test-token' } }) } }));

const mockUser = { settings: { notificationsEnabled: true, daysBeforeExpiry: 2 }, updateSettings: jest.fn(), saveSettings: jest.fn() };
jest.mock('@/store/useUserStore', () => {
  const hook = (sel: (s: unknown) => unknown) => sel(mockUser);
  hook.getState = () => mockUser;
  return { useUserStore: hook };
});
const mockInventory = { items: [] as unknown[], updateItem: jest.fn(async () => undefined) };
jest.mock('@/store/useInventoryStore', () => {
  const hook = (sel: (s: unknown) => unknown) => sel(mockInventory);
  hook.getState = () => mockInventory;
  return { useInventoryStore: hook };
});

// On-device extras the share stories read: today's plate, the badges, the streak, product emoji.
const mockKcal: { today: unknown } = { today: null };
jest.mock('@/kcal/useKcalStore', () => ({ useKcalStore: (sel: (s: unknown) => unknown) => sel(mockKcal) }));
const mockAchievements: { data: unknown } = { data: null };
jest.mock('@/achievements/useAchievementsV2', () => ({ useAchievementsV2: (sel: (s: unknown) => unknown) => sel(mockAchievements) }));
jest.mock('@/streak/useStreakStore', () => ({ useStreakStore: (sel: (s: { best: number }) => unknown) => sel({ best: 0 }) }));

const mockSub: { planId: string } = { planId: 'premium' };
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: { planId: string }) => unknown) => sel(mockSub) }));

const mockLoad = jest.fn(async () => undefined);
const mockStore: { byPeriod: Record<string, unknown>; status: Record<string, string> } = { byPeriod: {}, status: {} };
jest.mock('@/analytics/useAnalyticsStore', () => ({
  useAnalyticsStore: (sel: (s: unknown) => unknown) => sel({ ...mockStore, load: mockLoad }),
}));
jest.mock('@/analytics/useAnalyticsFormat', () => {
  const format = {
    money: (b: number | null) => (b == null ? '—' : `€${b}`),
    saved: (b: number | null, r: unknown[]) => (b == null && r.length === 0 ? '—' : `≈€${b ?? 0}+${r.length}`),
    count: (n: number | null) => (n == null ? '—' : String(n)),
    amount: (p: { qty?: number | null; unit?: string | null }) => (p.qty != null ? `${p.qty} ${p.unit}` : ''),
    name: (n: string) => n,
    day: (d: string) => `day:${d}`,
    weekday: (d: string) => `wd:${d}`,
    weekdayLetter: (d: string) => d.slice(-2),
    dayMonth: (d: string) => d.slice(5),
    range: (a: string, b: string) => `${a}..${b}`,
    kcal: (n: number) => String(Math.round(n)),
  };
  return { useAnalyticsFormat: () => format };
});

import { apiClient } from '@/services/api';
import { syncLocalNotifications } from '@/services/localNotificationService';
import { AnalyticsWidget } from '@/widgets/widgets/AnalyticsWidget';
import { AnalyticsScreen } from '@/screens/analytics/AnalyticsScreen';
import { AnalyticsDetailsScreen } from '@/screens/analytics/AnalyticsDetailsScreen';
import { AnalyticsChatScreen } from '@/screens/analytics/AnalyticsChatScreen';
import { AnalyticsReportScreen } from '@/screens/analytics/AnalyticsReportScreen';
import { AnalyticsShareScreen } from '@/screens/analytics/AnalyticsShareScreen';
import { holoToast } from '@/store/useHoloToastStore';
import { reminderActive, useAnalyticsPrefs } from '../useAnalyticsPrefs';
import { computeAnalytics } from '../summary';
import { NOW, fixtureAnalytics } from './fixtureUser';

type R = TestRenderer.ReactTestRenderer;
const post = apiClient.post as jest.Mock;
const put = apiClient.put as jest.Mock;

const mounted: R[] = [];
const render = (el: React.ReactElement): R => {
  let r!: R;
  act(() => {
    r = TestRenderer.create(el);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  act(() => mounted.splice(0).forEach((r) => r.unmount()));
});
const byId = (r: R, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string');
const has = (r: R, id: string) => byId(r, id).length > 0;
const allText = (r: R): string => {
  const out: string[] = [];
  const walk = (n: any) => {
    if (n == null) return;
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n.children) n.children.forEach(walk);
  };
  walk(r.toJSON());
  return out.join('|');
};
const textOf = (r: R, id: string): string => {
  const out: string[] = [];
  const walk = (n: any) => {
    if (typeof n === 'string') out.push(n);
    else if (n?.children) n.children.forEach(walk);
  };
  const json = r.toJSON();
  const find = (n: any): any => {
    if (!n || typeof n === 'string') return null;
    if (Array.isArray(n)) return n.map(find).find(Boolean) ?? null;
    if (n.props?.testID === id) return n;
    return n.children ? find(n.children) : null;
  };
  walk(find(json));
  return out.join('');
};
/** Taps a widget's Holo button with the position the trigger measures. */
const openHolo = (r: R, id: string) => act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress({ x: 0, y: 0, width: 32, height: 32 }));
const press = (r: R, id: string) => act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
/** The values of a StatTiles row, in order. */
const instText = (n: any): string => (typeof n === 'string' ? n : n.children.map(instText).join(''));
const tileValues = (r: R, id: string): string[] =>
  r.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && n.props.testID.startsWith(`${id}-`))
    .map((tile) => instText(tile.findAll((n) => n.type === 'Text')[0]));
/** Reports a width for a chart's plot, as the device would on first layout. */
const layout = (r: R, chartId: string) =>
  act(() => byId(r, chartId)[0].findAll((n) => typeof n.props.onLayout === 'function')[0].props.onLayout({ nativeEvent: { layout: { width: 280, height: 56, x: 0, y: 0 } } }));
const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
/** Taps the confirm button of the last Alert. */
const confirmAlert = async () => {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as { onPress?: () => void }[];
  await act(async () => {
    buttons[buttons.length - 1].onPress?.();
  });
};

const entry = (data = fixtureAnalytics()) => ({ data, loadedAt: NOW.getTime() });
const EMPTY = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'ready', current: { from: '', to: '', days: 7, logged_days: 0, meals: 0, totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, per_day: null, daily: [], target: 1400 }, previous: null } });

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.byPeriod = { week: entry(), month: entry() };
  mockStore.status = {};
  mockSub.planId = 'premium';
  mockRouteParams = {};
  mockReduceMotion = false;
  mockUser.settings = { notificationsEnabled: true, daysBeforeExpiry: 2 };
  mockInventory.items = [];
  useAnalyticsPrefs.getState().reset();
  post.mockResolvedValue({ success: true, data: { fallback: true } });
  put.mockResolvedValue({ success: true, data: {} });
  (global as any).fetch = jest.fn();
});

describe('AnalyticsWidget — one widget, four tabs', () => {
  it('fridge tab: this week, used / wasted / saved, 7 bars, Holo line; taps go to Analytics, the chat and the fridge', () => {
    const r = render(<AnalyticsWidget size="large" />);
    expect(mockLoad).toHaveBeenCalledWith('week');
    expect(allText(r)).toContain('widgets.names.analytics · analytics.periods.this.week');
    expect(mockLoad).not.toHaveBeenCalledWith('month');
    expect(tileValues(r, 'widget-analytics-fridge-tiles')).toEqual(['4', '2', '≈€24.5+0']);
    expect(byId(r, 'widget-analytics-fridge-chart-bar-6')).toHaveLength(1);
    expect(byId(r, 'widget-analytics-fridge-chart-bar-7')).toHaveLength(0);
    expect(has(r, 'widget-analytics-note')).toBe(false);

    press(r, 'widget-analytics');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('Analytics');
    expect(textOf(r, 'widget-analytics-bubbles')).toBe('');
    openHolo(r, 'widget-analytics-holo');
    expect(mockNav.navigate).toHaveBeenCalledTimes(1);
    expect(textOf(r, 'widget-analytics-bubbles')).toBe(
      'analytics.areas.fridge: analytics.holo.fridge.wasted(name=Bananas)' +
        'analytics.title: analytics.holo.summary.better(pct=67,change=27)' +
        'analytics.chat.title: analytics.askHolo',
    );
    press(r, 'widget-analytics-bubbles-item-note');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsDetails', { area: 'fridge', period: 'week' });
    openHolo(r, 'widget-analytics-holo');
    press(r, 'widget-analytics-bubbles-item-report');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsChat');
    expect(has(r, 'widget-analytics-open')).toBe(false);
    press(r, 'widget-analytics-fridge-tiles-saved');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('HolosJar');
  });

  it('a nearly empty week shows the month when the month has more', () => {
    mockStore.byPeriod = { week: entry(EMPTY) };
    const r = render(<AnalyticsWidget size="large" />);
    expect(mockLoad).toHaveBeenCalledWith('month');
    expect(allText(r)).toContain('analytics.periods.this.week');

    mockStore.byPeriod = { week: entry(EMPTY), month: entry(fixtureAnalytics()) };
    const m = render(<AnalyticsWidget size="large" />);
    expect(allText(m)).toContain('widgets.names.analytics · analytics.periods.this.month');
    expect(tileValues(m, 'widget-analytics-fridge-tiles')).toEqual(['4', '2', '≈€24.5+0']);
    openHolo(m, 'widget-analytics-holo');
    press(m, 'widget-analytics-bubbles-item-note');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsDetails', { area: 'fridge', period: 'month' });
  });

  it('the tab is remembered and the pane keeps one height', () => {
    const r = render(<AnalyticsWidget size="large" />);
    const heights: number[] = [];
    for (const tab of ['fridge', 'kcal', 'shopping', 'recipes']) {
      press(r, `widget-analytics-tabs-${tab}`);
      const pane = r.root.findAll((n) => n.props.testID === `widget-analytics-pane-${tab}` && typeof n.type === 'string')[0];
      heights.push(StyleSheet.flatten(pane.props.style).height);
    }
    expect(new Set(heights).size).toBe(1);
    expect(heights[0]).toBe(180);
    const labels = r.root.findAll((n) => n.type === 'Text' && String(n.props.children).startsWith('analytics.areas.')).map((n) => n.props.children);
    expect(labels).toEqual(['analytics.areas.recipes']);
    expect(useAnalyticsPrefs.getState().widgetTab).toBe('recipes');
    expect(has(render(<AnalyticsWidget size="large" />), 'widget-analytics-pane-recipes')).toBe(true);
  });

  it('kcal tab: average / target / on track, a target line, tap a day for day · kcal · meals', () => {
    useAnalyticsPrefs.getState().setWidgetTab('kcal');
    const r = render(<AnalyticsWidget size="large" />);
    expect(tileValues(r, 'widget-analytics-kcal-tiles')).toEqual(['1380', '1400', '4/6']);
    layout(r, 'widget-analytics-kcal-chart');
    expect(has(r, 'widget-analytics-kcal-chart-target')).toBe(true);
    press(r, 'widget-analytics-kcal-chart-col-2');
    expect(textOf(r, 'widget-analytics-kcal-chart-tip')).toBe('analytics.chart.dayTip(day=wd:2026-10-08,kcal=1600,count=3)');
  });

  it('shopping: bought / from list / spent and the top three; recipes: the last two cooked', () => {
    useAnalyticsPrefs.getState().setWidgetTab('shopping');
    const r = render(<AnalyticsWidget size="large" />);
    expect(tileValues(r, 'widget-analytics-shopping-tiles')).toEqual(['4', '3', '—']);
    expect(textOf(r, 'widget-analytics-shopping-top')).toBe('Bananasanalytics.times(count=2)Limeanalytics.times(count=1)Orangesanalytics.times(count=1)');

    press(r, 'widget-analytics-tabs-recipes');
    expect(tileValues(r, 'widget-analytics-recipes-tiles')).toEqual(['2', '4', '1']);
    expect(textOf(r, 'widget-analytics-recipes-last')).toBe('Chickpea bowlwd:2026-10-09Salmon & veganalytics.recipes.dayFromFridge(day=wd:2026-10-06)');
  });

  it('Free: kcal is a quiet plan line; nothing recorded: a card with the area tile, title and line, then one action', () => {
    mockStore.byPeriod = { week: entry(fixtureAnalytics({ status: 'locked' })) };
    useAnalyticsPrefs.getState().setWidgetTab('kcal');
    const r = render(<AnalyticsWidget size="large" />);
    expect(has(r, 'widget-analytics-kcal-locked')).toBe(true);

    mockStore.byPeriod = { week: entry(EMPTY) };
    useAnalyticsPrefs.getState().setWidgetTab('fridge');
    const e = render(<AnalyticsWidget size="large" />);
    expect(has(e, 'widget-analytics-fridge-tiles')).toBe(false);
    const pane = e.root.findAll((n) => n.props.testID === 'widget-analytics-pane-fridge' && typeof n.type === 'string')[0];
    expect(pane.props.style.height).toBeUndefined();
    expect(pane.props.style.overflow).toBeUndefined();
    expect(textOf(e, 'widget-analytics-fridge-empty')).toBe('analytics.widget.empty.fridge.titleanalytics.widget.empty.fridge.line');
    const fridgeCard = e.root.findAll((n) => n.props.testID === 'widget-analytics-fridge-empty' && typeof n.props.onPress === 'function')[0];
    expect(fridgeCard.props.accessibilityHint).toBe('quick.open_fridge');
    expect(e.root.findAll((n) => n.props.testID === 'button')).toHaveLength(0);
    expect(has(e, 'widget-analytics-fridge-empty-photo')).toBe(true);
    press(e, 'widget-analytics-tabs-shopping');
    press(e, 'widget-analytics-shopping-empty');
    expect(mockNav.popTo).toHaveBeenLastCalledWith('Main', { screen: 'ShoppingList' });
    press(e, 'widget-analytics-tabs-kcal');
    press(e, 'widget-analytics-kcal-empty');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('KcalDay');
  });
});

describe('AnalyticsScreen', () => {
  it('Holo summary, four cards with sources, the fridge card expands in place', async () => {
    const r = render(<AnalyticsScreen />);
    expect(mockLoad).toHaveBeenCalledWith('week');
    // Board A1: the used-in-time ring leads the summary.
    expect(textOf(r, 'analytics-summary')).toBe('67%analytics.ring.used_in_timeanalytics.periods.this.weekanalytics.holo.summary.better(pct=67,change=27)');
    expect(tileValues(r, 'analytics-fridge-tiles')).toEqual(['4', '2', '≈€24.5+0']);
    press(r, 'analytics-fridge-tiles-saved');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('HolosJar');
    expect(textOf(r, 'analytics-kcal-average')).toBe('analytics.kcal.averageOf(average=1380,target=1400)');
    for (const area of ['fridge', 'kcal', 'shopping', 'recipes']) expect(textOf(r, `analytics-${area}-source`)).toBe(`analytics.source.${area}(range=2026-10-06..2026-10-12)`);

    expect(has(r, 'analytics-fridge-expanded')).toBe(false);
    press(r, 'analytics-fridge-toggle');
    expect(has(r, 'analytics-wasted-1')).toBe(true);
    press(r, 'analytics-freeze-next');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsDetails', { area: 'fridge', period: 'week', filter: 'wasted' });
    press(r, 'analytics-buy-smaller');
    await confirmAlert();
    expect(Object.keys(useAnalyticsPrefs.getState().buyLess).sort()).toEqual(['bananas', 'lemons']);
  });

  it('tap a day on the kcal card; Details opens each area; the period reloads; Ask Holo on every plan', () => {
    mockSub.planId = 'free';
    const r = render(<AnalyticsScreen />);
    press(r, 'analytics-kcal-chart-col-0');
    expect(textOf(r, 'analytics-kcal-chart-tip')).toBe('analytics.chart.dayTip(day=wd:2026-10-06,kcal=1300,count=2)');
    press(r, 'analytics-recipes-details');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsDetails', { area: 'recipes', period: 'week' });
    mockStore.byPeriod = { ...mockStore.byPeriod, month: entry({ ...fixtureAnalytics(), period: 'month' }) };
    press(r, 'analytics-period-month');
    expect(mockLoad).toHaveBeenLastCalledWith('month');
    press(r, 'analytics-fridge-tiles-saved');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('HolosJar', { period: 'month' });
    const inButton = (x: R, id: string) => byId(x, 'analytics-ask')[0].findAll((n) => n.props.testID === id && typeof n.type === 'string').length;
    expect(textOf(r, 'analytics-ask')).toBe('analytics.askHolo');
    expect(inButton(r, 'holo-hologram')).toBe(1);
    press(r, 'button');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('AnalyticsChat');

    mockReduceMotion = true;
    const still = render(<AnalyticsScreen />);
    expect(inButton(still, 'holo-hologram')).toBe(0);
    expect(inButton(still, 'holo-disc')).toBe(1);
  });
});

describe('AnalyticsDetailsScreen', () => {
  it('fridge: ring and one sentence, wasted rows with freeze / buy less / remind sooner / recipe ideas, each after a confirm', async () => {
    mockRouteParams = { area: 'fridge', period: 'week' };
    mockInventory.items = [{ id: 'inv-bananas', name: 'bananas', location: 'fridge', quantity: 3 }];
    const r = render(<AnalyticsDetailsScreen />);
    expect(textOf(r, 'details-ring')).toBe('67%');
    expect(textOf(r, 'details-hero')).toBe('analytics.details.fridge.heroSaved(used=4,wasted=2,money=€4.5)');
    expect(textOf(r, 'details-tip')).toBe('analytics.areas.fridgeanalytics.tips.fridge.once(name=Bananas)');
    expect(r.root.findAll((n) => n.props.testID === 'details-tip' && n.props.contentStyle).length).toBe(1);

    expect(has(r, 'details-freeze-1')).toBe(false);
    press(r, 'details-freeze-0');
    expect(mockInventory.updateItem).not.toHaveBeenCalled();
    await confirmAlert();
    expect(mockInventory.updateItem).toHaveBeenCalledWith('inv-bananas', { location: 'freezer' });

    expect(has(r, 'details-remind-0')).toBe(false);
    press(r, 'details-remind-1');
    expect(alertSpy).toHaveBeenLastCalledWith('analytics.remind.title', 'analytics.remind.body(from=2,count=3)', expect.any(Array));
    await confirmAlert();
    // Sent as days_before_expiry by the user store, offline included.
    expect(mockUser.saveSettings).toHaveBeenCalledWith({ daysBeforeExpiry: 3 });

    press(r, 'details-buyless-0');
    await confirmAlert();
    expect(has(r, 'details-buyless-on-0')).toBe(true);

    press(r, 'details-recipes-1');
    expect(mockNav.popTo).toHaveBeenLastCalledWith('Main', { screen: 'Recipes', params: { selectedItems: [{ name: 'Lemons' }] } });
  });

  it('kcal: days on track in the ring, logged days newest first, each opens its day', () => {
    mockRouteParams = { area: 'kcal', period: 'week' };
    const r = render(<AnalyticsDetailsScreen />);
    expect(textOf(r, 'details-ring')).toBe('4/6');
    expect(has(r, 'details-day-5')).toBe(true);
    expect(has(r, 'details-day-6')).toBe(false);
    press(r, 'details-day-0');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('KcalDay', { date: '2026-10-11' });
    press(r, 'details-filters-offTrack');
    expect(has(r, 'details-day-1')).toBe(true);
    expect(has(r, 'details-day-2')).toBe(false);
  });
});

describe('AnalyticsChatScreen — three questions', () => {
  it('period, goals (several), compare → the report; the answers are kept for next time; no plan gate', () => {
    mockSub.planId = 'free';
    const r = render(<AnalyticsChatScreen />);
    expect(mockNav.replace).not.toHaveBeenCalled();
    expect(has(r, 'analytics-chat-same')).toBe(false);
    press(r, 'analytics-chat-period-month');
    expect(has(r, 'analytics-chat-q-goals')).toBe(true);
    press(r, 'analytics-chat-goal-balanced');
    press(r, 'analytics-chat-goal-cook');
    press(r, 'analytics-chat-next');
    expect(textOf(r, 'analytics-chat-a-goals')).toContain('analytics.chat.goals.balanced, analytics.chat.goals.cook');
    press(r, 'analytics-chat-compare-yes');
    const answers = { period: 'month', goals: ['balanced', 'cook'], compare: true };
    expect(mockNav.replace).toHaveBeenCalledWith('AnalyticsReport', { answers });
    expect(useAnalyticsPrefs.getState().lastAnswers).toEqual(answers);
  });

  it('"change" reopens a question; Skip leaves goals empty; "Same as last time" goes straight to the report', () => {
    const r = render(<AnalyticsChatScreen />);
    press(r, 'analytics-chat-period-week');
    press(r, 'analytics-chat-a-period-change');
    expect(has(r, 'analytics-chat-period-quarter')).toBe(true);
    press(r, 'analytics-chat-period-quarter');
    press(r, 'analytics-chat-skip');
    expect(textOf(r, 'analytics-chat-a-goals')).toContain('analytics.chat.goals.none');
    press(r, 'analytics-chat-compare-no');
    expect(mockNav.replace).toHaveBeenLastCalledWith('AnalyticsReport', { answers: { period: 'quarter', goals: [], compare: false } });

    const again = render(<AnalyticsChatScreen />);
    press(again, 'analytics-chat-same');
    expect(mockNav.replace).toHaveBeenLastCalledWith('AnalyticsReport', { answers: { period: 'quarter', goals: [], compare: false } });
  });
});

describe('AnalyticsReportScreen', () => {
  const answers = { period: 'week', goals: ['balanced'], compare: true };

  it.each(['free', 'standard'])('%s: the fixed report, with no request and no model call', async (plan) => {
    mockSub.planId = plan;
    if (plan === 'free') mockStore.byPeriod = { week: entry(fixtureAnalytics({ status: 'locked' })) };
    mockRouteParams = { answers };
    const r = render(<AnalyticsReportScreen />);
    await act(async () => undefined);
    expect(post).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
    expect((global as any).fetch).not.toHaveBeenCalled();
    expect(has(r, 'report-typing')).toBe(false);
    expect(textOf(r, 'report-headline')).toBe(plan === 'free' ? 'analytics.report.headline.balanced.locked' : 'analytics.report.headline.balanced.onTrack(n=4,total=6)');
    expect(has(r, 'report-tip')).toBe(true);
  });

  it('Premium: Holo writes headline and tip from the numbers only; typing while it does', async () => {
    let resolve!: (v: unknown) => void;
    post.mockReturnValue(new Promise((res) => (resolve = res)));
    mockRouteParams = { answers };
    const r = render(<AnalyticsReportScreen />);
    expect(has(r, 'report-typing')).toBe(true);
    expect(has(r, 'report-tip')).toBe(false);
    await act(async () => resolve({ success: true, data: { headline: 'Four of six days near your target.', tip: 'Add a protein to breakfast this week.' } }));
    expect(textOf(r, 'report-headline')).toBe('Four of six days near your target.');
    expect(textOf(r, 'report-tip')).toBe('Add a protein to breakfast this week.');

    expect(post).toHaveBeenCalledTimes(1);
    const [path, body] = post.mock.calls[0];
    expect(path).toBe('/api/analytics/report');
    expect(body).toMatchObject({ period: 'week', goals: ['balanced'], compare: true, language: 'en', range: { from: '2026-10-06', to: '2026-10-12' } });
    expect(body.numbers).toMatchObject({ kcal_avg: 1380, days_on_track: 4, used: 4, wasted: 2 });
    expect(JSON.stringify(body)).not.toMatch(/Bananas|Lemons|Salmon|Chickpea|Milk/);

    // The 8:00 reminder repeats the tip as Holo worded it, with the language it was written in.
    const toggle = r.root.findAll((n) => n.props.testID === 'report-remind' && typeof n.props.onValueChange === 'function')[0].props.onValueChange;
    await act(async () => toggle(true));
    expect(useAnalyticsPrefs.getState().reminder.tip).toEqual({
      key: 'analytics.report.tip.balanced.protein',
      params: { pct: 18 },
      text: 'Add a protein to breakfast this week.',
      language: 'en',
    });
  });

  it.each([
    ['a fallback', () => post.mockResolvedValue({ success: true, data: { fallback: true } })],
    ['an error', () => post.mockRejectedValue(new Error('network'))],
    ['a failed response', () => post.mockResolvedValue({ success: false, error: 'limit' })],
  ])('Premium: %s falls back silently to the fixed words', async (_label, arrange) => {
    arrange();
    mockRouteParams = { answers };
    const r = render(<AnalyticsReportScreen />);
    await act(async () => undefined);
    expect(textOf(r, 'report-headline')).toBe('analytics.report.headline.balanced.onTrack(n=4,total=6)');
    expect(textOf(r, 'report-tip')).toBe('analytics.report.tip.balanced.protein(pct=18)');
    expect(allText(r)).not.toMatch(/AI/);
  });

  it('Reduce Motion: a still "…" instead of typing dots', () => {
    mockReduceMotion = true;
    post.mockReturnValue(new Promise(() => undefined));
    mockRouteParams = { answers };
    const r = render(<AnalyticsReportScreen />);
    expect(has(r, 'report-typing')).toBe(false);
    expect(allText(r)).toContain('…');
  });

  it('rows ▲▼ expand into a chart; the 8:00 reminder; share; ask again', async () => {
    mockSub.planId = 'standard';
    mockRouteParams = { answers };
    const r = render(<AnalyticsReportScreen />);
    expect(textOf(r, 'report-row-kcal-change')).toBe('▼ 120');
    expect(textOf(r, 'report-row-used-change')).toBe('▲ 27%');
    expect(has(r, 'report-chart-kcal')).toBe(false);
    press(r, 'report-row-kcal');
    expect(has(r, 'report-chart-kcal')).toBe(true);
    expect(textOf(r, 'report-source')).toBe('analytics.report.source(range=2026-10-06..2026-10-12)');

    mockUser.settings = { notificationsEnabled: false, daysBeforeExpiry: 2 };
    const toggle = () => r.root.findAll((n) => n.props.testID === 'report-remind' && typeof n.props.onValueChange === 'function')[0].props.onValueChange;
    act(() => toggle()(true));
    expect(alertSpy).toHaveBeenLastCalledWith('analytics.report.notificationsOff');
    expect(useAnalyticsPrefs.getState().reminder.on).toBe(false);
    mockUser.settings = { notificationsEnabled: true, daysBeforeExpiry: 2 };
    await act(async () => toggle()(true));
    expect(useAnalyticsPrefs.getState().reminder).toMatchObject({ on: true, source: 'analytics', tip: { key: 'analytics.report.tip.balanced.protein', params: { pct: 18 } } });
    expect(useAnalyticsPrefs.getState().reminder.tip?.text).toBeUndefined();
    expect(syncLocalNotifications).toHaveBeenCalledWith({ requestPermission: true });
    expect(r.root.findAll((n) => n.props.testID === 'report-remind' && typeof n.props.onValueChange === 'function')[0].props.value).toBe(true);
    // The Activity report's switch stands for its own tip, so it reads off.
    expect(reminderActive(useAnalyticsPrefs.getState().reminder, 'activity')).toBe(false);

    // A phone that refuses notifications leaves the switch off and says why.
    await act(async () => toggle()(false));
    mockPermissionStatus = 'denied';
    await act(async () => toggle()(true));
    expect(useAnalyticsPrefs.getState().reminder.on).toBe(false);
    expect(alertSpy).toHaveBeenLastCalledWith('analytics.report.notificationsOff');
    mockPermissionStatus = 'granted';

    // Share opens the pictures page with the page's own headline and the text fallback.
    press(r, 'report-share');
    const [screen, params] = mockNav.navigate.mock.calls.at(-1) as [string, { answers: unknown; headline: string; text: string }];
    expect(screen).toBe('AnalyticsShare');
    expect(params.answers).toEqual(answers);
    expect(params.headline).toBe('analytics.report.headline.balanced.onTrack(n=4,total=6)');
    expect(params.text).toContain('analytics.report.rows.kcal: 1380 (▼ 120)');

    press(r, 'report-again');
    expect(mockNav.replace).toHaveBeenLastCalledWith('AnalyticsChat');
  });
});

describe('the report reminder switch', () => {
  const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0);
  it('reads on for its own report until the last 8:00 of its week; a reminder set before reports were told apart counts for both', () => {
    const reminder = { on: true, tip: { key: 'k' }, since: '2026-10-12', source: 'activity' as const };
    expect(reminderActive(reminder, 'activity', at(2026, 10, 12))).toBe(true);
    expect(reminderActive(reminder, 'analytics', at(2026, 10, 12))).toBe(false);
    expect(reminderActive(reminder, 'activity', at(2026, 10, 19, 7))).toBe(true);
    expect(reminderActive(reminder, 'activity', at(2026, 10, 19, 9))).toBe(false);
    expect(reminderActive({ ...reminder, source: undefined }, 'analytics', at(2026, 10, 13))).toBe(true);
    expect(reminderActive({ ...reminder, on: false }, 'activity', at(2026, 10, 13))).toBe(false);
  });
});

describe('share pictures page', () => {
  const answers = { period: 'week' as const, goals: ['waste' as const], compare: true };
  const params = { answers, headline: 'Holo headline', text: 'the report as text' };
  // The zero-waste run counts days from the real clock to the fixture's last wasted item,
  // so pin "today" to the fixture's NOW (12 Oct) or the challenge story appears a day later.
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'queueMicrotask'] });
  });
  afterEach(() => jest.useRealTimers());
  beforeEach(() => {
    mockStore.byPeriod = { week: { data: fixtureAnalytics(), fetchedAt: 1 } };
    mockStore.status = { week: 'ready' };
    mockRouteParams = params;
    mockCapture.mockReset().mockResolvedValue('file:///tmp/story.png');
    mockShareFile.mockReset().mockResolvedValue(true);
    mockSaveFile.mockReset().mockResolvedValue('saved');
    mockInventory.items = [];
    mockKcal.today = null;
    mockAchievements.data = null;
    mockRecipePhotos.value = {};
  });

  it('names library recipes in the app language, and every cook has a picture: the library photo or one of our recipe photos (13 Oct)', () => {
    mockRecipePhotos.value = { r2: { image: { uri: 'https://img/chickpea.jpg' }, title: 'Миска з нутом', libraryPhoto: true }, r1: { image: 7, title: null, libraryPhoto: false } };
    const r = render(<AnalyticsShareScreen />);
    // From my fridge: the latest cook (r2) is titled afresh and shows its library photo.
    expect(textOf(r, 'story-recipe-name')).toBe('Миска з нутом');
    expect(byId(r, 'story-recipe-photo')[0].props.source).toEqual({ uri: 'https://img/chickpea.jpg' });
    // Dinners: r1 has no translation and keeps its logged name; with no library photo it shows one of ours, not the Holo chef stand-in.
    expect(textOf(r, 'story-dinner-0')).toBe('WD:2026-10-06Salmon & veg');
    expect([1, 2, 3]).toContain(byId(r, 'story-dinner-0-photo')[0].props.source);
    expect(textOf(r, 'story-dinner-1')).toBe('WD:2026-10-09Миска з нутом');
    // A cook the library does not know still gets a picture, never a bare tile.
    mockRecipePhotos.value = {};
    const r2 = render(<AnalyticsShareScreen />);
    expect([1, 2, 3]).toContain(byId(r2, 'story-recipe-photo')[0].props.source);
    expect([1, 2, 3]).toContain(byId(r2, 'story-dinner-0-photo')[0].props.source);
  });

  it("the person's own stories from the report, dark by default (app theme), light on tap", () => {
    const r = render(<AnalyticsShareScreen />);
    expect(byId(r, 'share-dots')[0].props.children).toHaveLength(7);
    expect(textOf(r, 'story-statement-big')).toBe('analytics.share.statement.waste.big(count=4)');
    expect(textOf(r, 'story-statement-sub')).toBe('analytics.share.statement.waste.subMoney(pct=67,money=€4.5)');
    // The products behind the number are named on the picture.
    expect(textOf(r, 'story-statement-names')).toBe('EggsCheeseTomatoesanalytics.share.more(count=1)');
    expect(textOf(r, 'story-recipe-name')).toBe('Chickpea bowl');
    expect(textOf(r, 'story-recipe-servings')).toContain('2');
    expect(textOf(r, 'story-tile-wasted-before')).toContain('3');
    expect(textOf(r, 'story-tile-wasted-after')).toContain('2');
    expect(textOf(r, 'story-dinner-0')).toBe('WD:2026-10-06Salmon & veg');
    expect(textOf(r, 'story-haul-bought')).toBe('analytics.share.haul.bought(count=4)');
    expect(textOf(r, 'story-haul-chips')).toContain('Bananas');
    expect(textOf(r, 'story-type-title')).toBe('analytics.share.kitchenType.list.title');
    expect(textOf(r, 'story-type-most-used')).toBe('analytics.share.kitchenType.mostUsed(names=Eggs, Cheese, Tomatoes)');
    expect(textOf(r, 'story-holo-says')).toBe('Holo headline');
    expect(allText(r)).toContain('ANALYTICS.SHARE.FOOTER');
    expect(byId(r, 'share-scheme-dark')[0].props.accessibilityState).toEqual({ selected: true });
    press(r, 'share-scheme-light');
    expect(byId(r, 'share-scheme-light')[0].props.accessibilityState).toEqual({ selected: true });
  });

  it("the fridge tonight, today's plate and the latest badge come from the device and join the row", () => {
    mockInventory.items = [
      { name: 'Feta', location: 'fridge', quantity: 200, unit: 'g', use_first_score: 9, expiration_date: '2026-10-13' },
      { name: 'Spinach', location: 'fridge', quantity: 1, unit: 'pcs', use_first_score: 7, expiration_date: null, emoji: 'emoji_0001' },
      { name: 'spinach', location: 'fridge', quantity: 2, unit: 'pcs', use_first_score: 6, expiration_date: null },
      { name: 'Rice', location: 'pantry', quantity: 1, unit: 'kg', use_first_score: 1, expiration_date: null },
      { name: 'Tomatoes', location: 'fridge', quantity: 4, unit: 'pcs', use_first_score: 5, expiration_date: null },
      { name: 'Gone', location: 'fridge', quantity: 0, unit: 'pcs', use_first_score: 10, expiration_date: null },
    ];
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    mockKcal.today = {
      date,
      target: 1650,
      totals: { kcal: 1380, protein_g: 72, carbs_g: 160, fat_g: 48 },
      meals: [
        { eaten_at: `${date}T08:00:00Z`, items: [{ name: 'Oats' }], recipe: null },
        { eaten_at: `${date}T19:00:00Z`, items: [], recipe: { id: 'r1', title: 'Salmon & veg', image_url: 'https://img/salmon.jpg' } },
      ],
    };
    mockAchievements.data = { plan: 'premium', badges: [{ key: 'first_save', value: 1, target: 1, earned: true, unknown: false }, { key: 'clean_shelf', value: 7, target: 7, earned: true, unknown: false }] };

    const r = render(<AnalyticsShareScreen />);
    expect(byId(r, 'share-dots')[0].props.children).toHaveLength(10);
    // Fridge first, use-first order, one tile per name; the empty one and the pantry left out.
    expect(textOf(r, 'story-fridge-0')).toBe('Feta200 g');
    expect(textOf(r, 'story-fridge-1')).toBe('Spinach1 pcs');
    expect(textOf(r, 'story-fridge-2')).toBe('Tomatoes4 pcs');
    expect(byId(r, 'story-fridge-3')).toHaveLength(0);
    expect(allText(r)).toContain('analytics.share.fridge.line(first=Feta,second=Spinach)');
    // The plate as the server stored it; the photo is the recipe meal's.
    expect(textOf(r, 'story-plate-kcal')).toBe('1380');
    expect(textOf(r, 'story-plate-protein')).toContain('72 inventory.units.g');
    expect(byId(r, 'story-plate-items')).toHaveLength(0);
    // The latest badge earned, the rare one.
    expect(textOf(r, 'story-badge-title')).toBe('achievementsV2.badges.clean_shelf.title');
  });

  it('Share captures the shown story at 1080 × 1920 and hands the file to the share sheet; Save writes it to the library', async () => {
    const r = render(<AnalyticsShareScreen />);
    await act(async () => r.root.findAll((n) => n.props.testID === 'button' && n.props.children?.[1]?.props?.children === 'analytics.share.share')[0].props.onPress());
    expect(mockCapture).toHaveBeenCalledWith(expect.anything(), 'holo-statement-2026-10-06-2026-10-12');
    expect(mockShareFile).toHaveBeenCalledWith('file:///tmp/story.png', 'analytics.share.title');

    await act(async () => r.root.findAll((n) => n.props.testID === 'button' && n.props.children?.[1]?.props?.children === 'analytics.share.save')[0].props.onPress());
    expect(mockSaveFile).toHaveBeenCalledWith('file:///tmp/story.png');
    expect(holoToast.success).toHaveBeenCalledWith('analytics.share.saved');
  });

  it('without the picture modules (older build) Share falls back to the text; "Share as text" always does', async () => {
    mockCapture.mockResolvedValue(null);
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const r = render(<AnalyticsShareScreen />);
    await act(async () => r.root.findAll((n) => n.props.testID === 'button' && n.props.children?.[1]?.props?.children === 'analytics.share.share')[0].props.onPress());
    expect(mockShareFile).not.toHaveBeenCalled();
    expect(shareSpy).toHaveBeenLastCalledWith({ message: 'the report as text' });
    await act(async () => byId(r, 'share-as-text')[0].props.onPress());
    expect(shareSpy).toHaveBeenCalledTimes(2);

    mockCapture.mockResolvedValue('file:///tmp/story.png');
    mockSaveFile.mockResolvedValue('denied');
    await act(async () => r.root.findAll((n) => n.props.testID === 'button' && n.props.children?.[1]?.props?.children === 'analytics.share.save')[0].props.onPress());
    expect(alertSpy).toHaveBeenLastCalledWith('analytics.share.saveDenied');
  });
});

describe('the same numbers on every surface', () => {
  it('widget tiles, page tiles, details ring and report rows agree', () => {
    mockSub.planId = 'standard';
    const widget = render(<AnalyticsWidget size="large" />);
    const page = render(<AnalyticsScreen />);
    mockRouteParams = { area: 'fridge', period: 'week' };
    const details = render(<AnalyticsDetailsScreen />);
    mockRouteParams = { answers: { period: 'week', goals: ['waste'], compare: false } };
    const report = render(<AnalyticsReportScreen />);

    const widgetFridge = tileValues(widget, 'widget-analytics-fridge-tiles');
    expect(widgetFridge).toEqual(tileValues(page, 'analytics-fridge-tiles'));
    expect(textOf(details, 'details-ring')).toBe(textOf(report, 'report-row-used-value'));
    expect(textOf(details, 'details-hero')).toContain(`used=${widgetFridge[0]},wasted=${widgetFridge[1]}`);

    for (const area of ['shopping', 'recipes'] as const) {
      press(widget, `widget-analytics-tabs-${area}`);
      expect(tileValues(widget, `widget-analytics-${area}-tiles`)).toEqual(tileValues(page, `analytics-${area}-tiles`));
    }
    expect(textOf(report, 'report-row-bought-value')).toBe(tileValues(page, 'analytics-shopping-tiles')[0]);
    expect(textOf(report, 'report-row-cooked-value')).toBe(tileValues(page, 'analytics-recipes-tiles')[0]);

    press(widget, 'widget-analytics-tabs-kcal');
    const kcal = tileValues(widget, 'widget-analytics-kcal-tiles');
    expect(textOf(report, 'report-row-kcal-value')).toBe(kcal[0]);
    expect(textOf(page, 'analytics-kcal-average')).toBe(`analytics.kcal.averageOf(average=${kcal[0]},target=${kcal[1]})`);
    mockRouteParams = { area: 'kcal', period: 'week' };
    expect(textOf(render(<AnalyticsDetailsScreen />), 'details-ring')).toBe(kcal[2]);
  });
});
