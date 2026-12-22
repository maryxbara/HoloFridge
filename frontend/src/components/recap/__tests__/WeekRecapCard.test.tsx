import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en' } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222' } }),
}));
jest.mock('@/components/holo/chatV2/HoloDisc', () => ({ HoloDisc: () => null }));
jest.mock('expo-linear-gradient', () => {
  const { View } = require('react-native');
  return { LinearGradient: (p: { children?: React.ReactNode }) => <View>{p.children}</View> };
});
jest.mock('@/components/lux/LineIcon', () => ({ LineIcon: () => null }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => `«${name}»` }));
jest.mock('@/components/ui/Button', () => {
  const { Text, TouchableOpacity } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <TouchableOpacity onPress={onPress} testID={`button-${title}`}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});

import { WeekRecapCard } from '../WeekRecapCard';
import type { WeekRecap } from '@/recap/recap';

const WEEK = { start: '2026-10-26', end: '2026-11-01' };
const full: WeekRecap = { week: WEEK, dinners: 5, stats: { rescued: 2, thrown: 0, kept: 6.4 }, line: { key: 'home.recap.line.calm' }, quiet: false };

const render = (recap: WeekRecap, onOpenJar = jest.fn(), onClose = jest.fn()) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<WeekRecapCard recap={recap} currency="EUR" onOpenJar={onOpenJar} onClose={onClose} />);
  });
  return r;
};
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const textOf = (r: TestRenderer.ReactTestRenderer, id: string) => {
  const parts: string[] = [];
  const walk = (n: TestRenderer.ReactTestInstance | string): void => {
    if (typeof n === 'string') parts.push(n);
    else n.children.forEach(walk);
  };
  walk(r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0]);
  return parts.join('');
};

describe('WeekRecapCard', () => {
  it('mockup: the week, 5 of 7 home dinners, rescued / thrown / kept, the line, both buttons', () => {
    const onOpenJar = jest.fn();
    const onClose = jest.fn();
    const r = render(full, onOpenJar, onClose);
    const day = (d: Date) => d.toLocaleDateString('en', { day: 'numeric', month: 'short' });
    expect(textOf(r, 'home-recap-eyebrow')).toBe('home.recap.eyebrow_short');
    expect(textOf(r, 'home-recap-range')).toBe(`${day(new Date(2026, 9, 26, 12))} – ${day(new Date(2026, 10, 1, 12))}`);
    expect(r.root.findAll((n) => n.props.testID === 'home-recap-dinners' && 'accessibilityLabel' in n.props)[0].props.accessibilityLabel).toBe('home.recap.ring_label{"count":5}');
    expect(textOf(r, 'home-recap-rescued')).toBe('2home.recap.rescued');
    expect(textOf(r, 'home-recap-thrown')).toBe('0home.recap.thrown');
    expect(textOf(r, 'home-recap-kept')).toBe('6.40€home.recap.kept');
    expect(textOf(r, 'home-recap-line')).toBe('home.recap.line.calm');
    act(() => r.root.findByProps({ testID: 'button-home.recap.open_jar' }).props.onPress());
    act(() => r.root.findAll((n) => n.props.testID === 'home-recap-close' && typeof n.type !== 'string')[0].props.onPress());
    expect(onOpenJar).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('no check-ins: no ring row; no priced item: no kept', () => {
    const r = render({ ...full, dinners: null, stats: { rescued: 1, thrown: 1, kept: null }, line: { key: 'home.recap.line.busy_item', item: 'Milk' } });
    expect(has(r, 'home-recap-dinners')).toBe(false);
    expect(has(r, 'home-recap-kept')).toBe(false);
    expect(textOf(r, 'home-recap-line')).toBe('home.recap.line.busy_item{"item":"«Milk»"}');
  });

  it('no data at all: one quiet line and Close', () => {
    const r = render({ week: WEEK, dinners: null, stats: null, line: { key: 'home.recap.line.quiet' }, quiet: true });
    expect(has(r, 'home-recap-dinners')).toBe(false);
    expect(has(r, 'home-recap-stats')).toBe(false);
    expect(textOf(r, 'home-recap-line')).toBe('home.recap.line.quiet');
    expect(has(r, 'button-home.recap.open_jar')).toBe(false);
    expect(has(r, 'home-recap-close')).toBe(true);
    expect(has(r, 'home-recap-speech')).toBe(true);
  });
});
