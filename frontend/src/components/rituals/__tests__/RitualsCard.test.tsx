import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && Object.keys(o).length ? `${k}${JSON.stringify(o)}` : k) }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', luxuryBlack: '#0A0A0A', divider: '#333', card: '#111', cardBorder: '#222', surface: '#121212' } }),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: (p: { name: string }) => {
    const { View } = require('react-native');
    return <View testID={`ion-${p.name}`} />;
  },
  MaterialCommunityIcons: (p: { name: string; size: number; color: string }) => {
    const { View } = require('react-native');
    return <View testID={`mci-${p.name}`} accessibilityHint={`${p.size} ${p.color}`} />;
  },
}));
jest.mock('@/components/holo/SuggestionBubbles', () => ({ SuggestionBubbles: () => null }));
let mockReduce = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});

import { RitualsCard } from '../RitualsCard';
import type { Rituals } from '@/rituals/rituals';

const base: Rituals = { look: false, rescue: null, checkin: false, checkinAt: '19:30', done: 0, endsToday: null };
const handlers = () => ({ onLook: jest.fn(), onRescue: jest.fn(), onCheckin: jest.fn() });
const render = (rituals: Rituals, h = handlers(), footer?: React.ReactNode, celebrate?: React.ComponentProps<typeof RitualsCard>['celebrate']) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<RitualsCard rituals={rituals} {...h} footer={footer} celebrate={celebrate} />);
  });
  return r;
};
const tile = (r: TestRenderer.ReactTestRenderer, key: string) => r.root.findAll((n) => n.props.testID === `home-rituals-${key}` && 'accessibilityLabel' in n.props)[0];
const has = (r: TestRenderer.ReactTestRenderer, testID: string) => r.root.findAll((n) => n.props.testID === testID).length > 0;
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map((n) => n.props.children);

describe('RitualsCard', () => {
  it('nothing done: the title, "0 of 3", three photo cards with their tag and name, Open on the first two, the evening waiting dashed for its time', () => {
    const h = handlers();
    const r = render(base, h);
    expect(texts(r)).toEqual(
      expect.arrayContaining(['home.rituals.title', 'pw.rituals.count{"done":0}', 'HOME.RITUALS.TILE.LOOK', 'HOME.RITUALS.TILE.RESCUE', 'HOME.RITUALS.TILE.CHECKIN', 'home.rituals.look', 'home.rituals.rescue', 'home.rituals.checkin']),
    );
    expect(texts(r).filter((c) => c === 'home.rituals.tile.open')).toHaveLength(2);
    expect(tile(r, 'look').props.accessibilityLabel).toBe('home.rituals.tile.look, home.rituals.look');
    expect(tile(r, 'checkin').props.accessibilityLabel).toBe('home.rituals.tile.checkin, home.rituals.checkin, home.rituals.at{"time":"19:30"}');
    // Each card has its bundled photo and no tick before it is done.
    expect(r.root.findAll((n) => typeof n.type !== 'string' && 'contentFit' in n.props, { deep: false })).toHaveLength(3);
    expect(['look', 'rescue', 'checkin'].some((k) => has(r, `home-rituals-${k}-check`))).toBe(false);
    // Before its time the evening card shows a dashed clock and is not a button.
    const later = r.root.findAll((n) => n.props.testID === 'home-rituals-checkin-later')[0];
    expect(later.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ borderStyle: 'dashed' })]));
    expect(tile(r, 'checkin').props.onPress).toBeUndefined();
    act(() => tile(r, 'look').props.onPress());
    act(() => tile(r, 'rescue').props.onPress());
    expect(h.onLook).toHaveBeenCalledTimes(1);
    expect(h.onRescue).toHaveBeenCalledTimes(1);
  });

  it('the check-in open: no clock, Open, and it opens tonight', () => {
    const h = handlers();
    const r = render({ ...base, checkinAt: null }, h);
    expect(has(r, 'home-rituals-checkin-later')).toBe(false);
    expect(texts(r).filter((c) => c === 'home.rituals.tile.open')).toHaveLength(3);
    expect(tile(r, 'checkin').props.accessibilityLabel).toBe('home.rituals.tile.checkin, home.rituals.checkin');
    act(() => tile(r, 'checkin').props.onPress());
    expect(h.onCheckin).toHaveBeenCalledTimes(1);
  });

  it('done tiles: the turquoise check and Done, and they still open; nothing to rescue is said and not tappable', () => {
    const h = handlers();
    const r = render({ ...base, look: true, rescue: 'nothing', checkin: true, checkinAt: null, done: 3 }, h);
    for (const key of ['look', 'rescue', 'checkin']) expect(has(r, `home-rituals-${key}-check`)).toBe(true);
    expect(texts(r)).toContain('pw.rituals.count{"done":3}');
    expect(tile(r, 'look').props.accessibilityLabel).toBe('home.rituals.tile.look, home.rituals.look, home.rituals.done');
    expect(tile(r, 'rescue').props.accessibilityLabel).toBe('home.rituals.tile.rescue, home.rituals.rescue, home.rituals.nothing_to_rescue');
    expect(tile(r, 'rescue').props.onPress).toBeUndefined();
    act(() => tile(r, 'checkin').props.onPress());
    expect(h.onCheckin).toHaveBeenCalledTimes(1);
    expect(texts(r)).not.toContain('home.rituals.tile.open');
  });

  it('a rescued item reads Done; the footer sits under the card', () => {
    const { View } = require('react-native');
    const r = render({ ...base, rescue: 'rescued', done: 1 }, handlers(), <View testID="footer" />);
    expect(tile(r, 'rescue').props.accessibilityLabel).toBe('home.rituals.tile.rescue, home.rituals.rescue, home.rituals.done');
    expect(has(r, 'footer')).toBe(true);
    expect(has(render(base), 'footer')).toBe(false);
  });

  it('a ritual just done: five mint dots rise from its circle only; reduce motion shows the plain circle', () => {
    const flat = (n: TestRenderer.ReactTestInstance) => Object.assign({}, ...[n.props.style].flat(Infinity).filter(Boolean));
    const dots = (r: TestRenderer.ReactTestRenderer, key: string) =>
      r.root.findAll((n) => n.props.testID === `home-rituals-${key}-check`)[0].findAll((n) => n.props.pointerEvents === 'none' && flat(n).width === 5);
    const done = { ...base, look: true, checkin: true, checkinAt: null, done: 2 };
    const r = render(done, handlers(), undefined, { key: 'look', id: 1 });
    expect(dots(r, 'look').length).toBeGreaterThanOrEqual(5);
    expect(dots(r, 'checkin')).toHaveLength(0);
    expect(dots(render(done), 'look')).toHaveLength(0);
    mockReduce = true;
    try {
      expect(dots(render(done, handlers(), undefined, { key: 'look', id: 1 }), 'look')).toHaveLength(0);
    } finally {
      mockReduce = false;
    }
  });

  it('the cross by the count hides the card; without onHide there is none', () => {
    const onHide = jest.fn();
    const r = render(base, { ...handlers(), onHide } as ReturnType<typeof handlers>);
    const hide = r.root.findAll((n) => n.props.testID === 'home-rituals-hide' && 'accessibilityLabel' in n.props)[0];
    expect(hide.props.accessibilityLabel).toBe('home.rituals.hide');
    act(() => hide.props.onPress());
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(has(render(base), 'home-rituals-hide')).toBe(false);
  });
});
