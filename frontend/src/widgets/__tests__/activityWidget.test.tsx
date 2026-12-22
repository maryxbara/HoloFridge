/**
 * Activity widget large body (A4 "7-day mini chart", mockup
 * `activity-widget-large.png`): seven steps bars oldest-first, no bar for a
 * day without samples, the week average in the legend, workout minutes in the
 * detail line. The small size keeps its three lines. A revoked OS permission
 * renders the reconnect empty state.
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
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
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: () => true }));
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
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  const MockSvg = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  const MockCircle = () => <View />;
  return {
    __esModule: true,
    default: MockSvg,
    Svg: MockSvg,
    Circle: MockCircle,
    Rect: MockCircle,
    Path: MockCircle,
    G: MockSvg,
  };
});
const mockOpen = jest.fn();
jest.mock('@/health/flow', () => ({ openHealthConnection: (nav: unknown) => mockOpen(nav) }));
const mockData: { value: unknown } = { value: { status: 'empty', connected: false } };
jest.mock('@/widgets/data/activity', () => ({ useActivityWidgetData: () => mockData.value }));

import { ActivityWidget, averageSteps, stepBarHeights } from '../widgets/ActivityWidget';

const render = (el: React.ReactElement): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  return r;
};

const texts = (r: TestRenderer.ReactTestRenderer): string[] => {
  const out: string[] = [];
  const walk = (n: any) => {
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n?.props?.children != null) walk(n.props.children);
  };
  r.root.findAll((n) => n.type === 'Text').forEach((n) => walk(n.props.children));
  return out;
};

const days = [
  { date: '2026-10-06', steps: 4000 },
  { date: '2026-10-07', steps: 8000 },
  { date: '2026-10-08', steps: 2000 },
  { date: '2026-10-09', steps: null },
  { date: '2026-10-10', steps: 0 },
  { date: '2026-10-11', steps: 6000 },
  { date: '2026-10-12', steps: 6420 },
];
const data = { status: 'data', connected: true, activeKcal: 380, loggedKcal: 0, steps: 6420, workouts: 1, workoutMinutes: 40, loggedWorkouts: 0, loggedMinutes: 0, partial: false, source: 'healthkit', updatedAt: 1, days };

describe('step bars', () => {
  it('scale to the best day, draw nothing for no samples and a stub for an observed zero', () => {
    const h = stepBarHeights(days, 40);
    expect(h[1]).toBe(40);
    expect(h[0]).toBe(20);
    expect(h[3]).toBe(0);
    expect(h[4]).toBe(4);
    expect(averageSteps(days)).toBe(Math.round((4000 + 8000 + 2000 + 0 + 6000 + 6420) / 6));
    expect(averageSteps([{ date: '2026-10-12', steps: null }])).toBeNull();
  });
});

describe('ActivityWidget', () => {
  it('large: seven bars oldest-first, week average, minutes metric card; small: no bars, no minutes', () => {
    mockData.value = data;
    const large = render(<ActivityWidget size="large" />);
    const bars = large.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('widget-activity-bar-') && n.type === 'View');
    expect(bars.map((b) => b.props.testID)).toEqual(days.map((d) => `widget-activity-bar-${d.date}`));
    expect(bars[3].props.style.flat().find((s: any) => s && 'height' in s).height).toBe(0);
    const t = texts(large);
    expect(t).toContain('widgets.activity.week_avg:4403');
    // Premium layout: minutes shown as metric card with value and short label
    expect(t.join(' ')).toContain('widgets.activity.min_short');
    expect(t.join(' ')).toContain('40');
    expect(t).toContain('widgets.activity.source.healthkit');

    const small = render(<ActivityWidget size="small" />);
    expect(small.root.findAllByProps({ testID: 'widget-activity-bars' })).toHaveLength(0);
    // Small size doesn't show minutes metric card
    expect(small.root.findAllByProps({ testID: 'widget-activity-tiles-minutes' })).toHaveLength(0);
    expect(texts(small)).toContain('widgets.activity.source.healthkit');
  });

  it('a revoked OS permission shows the reconnect title (the sentence too when large); tapping the card routes through the health flow', () => {
    mockData.value = { status: 'permission_lost', connected: true };
    const r = render(<ActivityWidget size="small" />);
    expect(texts(r)).toContain('widgets.activity.lost_title');
    expect(texts(r)).not.toContain('widgets.activity.permission_lost');
    expect(texts(r)).not.toContain('widgets.activity.reconnect');
    expect(r.root.findAll((n) => n.props.testID === 'widget-activity-empty-photo')).toHaveLength(0);
    const card = r.root.findAll((n) => n.props.testID === 'widget-activity-empty' && typeof n.props.onPress === 'function')[0];
    expect(card.props.accessibilityHint).toBe('widgets.activity.reconnect');
    expect(StyleSheet.flatten(card.props.style).flexGrow).toBeUndefined();
    const area = r.root.findAll((n) => n.props.testID === 'widget-activity-empty-area' && typeof n.type === 'string')[0];
    expect(StyleSheet.flatten(area.props.style)).toMatchObject({ flexGrow: 1, justifyContent: 'center' });
    act(() => card.props.onPress());
    expect(mockOpen).toHaveBeenCalled();
    const large = render(<ActivityWidget size="large" />);
    expect(texts(large)).toEqual(expect.arrayContaining(['widgets.activity.lost_title', 'widgets.activity.permission_lost']));
  });
});
