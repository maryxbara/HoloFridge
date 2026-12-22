/**
 * In-store mode (03): rows report ticks, picking reports Not found instead,
 * Skip and the bottom actions only report their taps.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: {
      scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', mintTeal: '#6FD6CB', warning: '#F5A524',
      card: '#111', cardBorder: '#222', divider: '#333', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A',
    },
  }),
}));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('@/components/ui/HoloEmoji', () => {
  const { Text } = require('react-native');
  return { HoloEmoji: ({ emoji }: { emoji: string }) => <Text>{emoji}</Text> };
});
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: View, Circle: View };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-blur', () => {
  const { View } = require('react-native');
  return { BlurView: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});

import { InStoreActions, InStoreAisle, InStoreHeader, InStoreProgressCard, type InStoreAisleProps } from '../InStoreMode';

const renderers: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  renderers.push(r);
  return r;
};
const find = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const press = (r: TestRenderer.ReactTestRenderer, id: string) => act(() => find(r, id).props.onPress());
const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root.findAllByType(require('react-native').Text).map((n) => {
    const c = n.props.children;
    return (Array.isArray(c) ? c : [c]).map((x: unknown) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '')).join('');
  });

afterEach(() => renderers.splice(0).forEach((r) => act(() => r.unmount())));

const rows = [
  { id: 'milk', name: 'Milk 2%', emoji: '🥛', quantityLabel: '1 l', inCart: false, notFound: false, note: null },
  { id: 'parm', name: 'Parmesan', emoji: '🧀', quantityLabel: '100 g', inCart: false, notFound: true, note: null },
  { id: 'butter', name: 'Butter', emoji: '🧈', quantityLabel: '250 g', inCart: true, notFound: false, note: null },
];
const aisle = (over: Partial<InStoreAisleProps> = {}): InStoreAisleProps => ({
  title: 'Dairy & eggs',
  positionLabel: 'Aisle 4 of 7',
  rows,
  onToggle: jest.fn(),
  picking: false,
  pickHint: 'Tap the item you could not find.',
  onPick: jest.fn(),
  notFoundLabel: 'Not found, still on your list',
  next: { label: 'Next: Fish & meat · 2 items', skipLabel: 'Skip aisle', onSkip: jest.fn() },
  ...over,
});

describe('InStoreHeader', () => {
  it('shows the kicker in capitals with the title, and exit only reports', () => {
    const onExit = jest.fn();
    const r = render(<InStoreHeader kicker="In store" title="Shopping list" exitA11y="Exit" onExit={onExit} holo={null} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['IN STORE', 'Shopping list']));
    press(r, 'shopping-store-exit');
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});

describe('InStoreProgressCard', () => {
  it('draws done/total in the ring with the money lines', () => {
    const r = render(<InStoreProgressCard done={5} total={12} inCartLabel="in cart" title="€22 so far" subline="€25 left of your €47 estimate" />);
    expect(texts(r)).toEqual(expect.arrayContaining(['5/12', 'in cart', '€22 so far', '€25 left of your €47 estimate']));
  });

  it('shows no subline without money', () => {
    const r = render(<InStoreProgressCard done={0} total={3} inCartLabel="in cart" title="0 of 3 in your cart" subline={null} />);
    expect(texts(r)).not.toContain('€25 left of your €47 estimate');
  });
});

describe('InStoreAisle', () => {
  it('shows the aisle, its position, quantities, the not-found mark and the next aisle', () => {
    const r = render(<InStoreAisle {...aisle()} />);
    const all = texts(r).join('|');
    for (const s of ['Dairy & eggs', 'Aisle 4 of 7', '1 l', '100 g', '250 g', 'Not found, still on your list', 'Next: Fish & meat · 2 items', 'Skip aisle ›']) {
      expect(all).toContain(s);
    }
    expect(has(r, 'instore-row-parm-notfound')).toBe(true);
    expect(has(r, 'instore-row-milk-notfound')).toBe(false);
  });

  it('a row tap ticks; while picking it reports Not found instead', () => {
    const props = aisle();
    const r = render(<InStoreAisle {...props} />);
    press(r, 'instore-row-milk');
    expect(props.onToggle).toHaveBeenCalledWith('milk');
    expect(props.onPick).not.toHaveBeenCalled();

    const picking = aisle({ picking: true });
    const r2 = render(<InStoreAisle {...picking} />);
    expect(texts(r2)).toContain('Tap the item you could not find.');
    press(r2, 'instore-row-milk');
    expect(picking.onPick).toHaveBeenCalledWith('milk');
    expect(picking.onToggle).not.toHaveBeenCalled();
  });

  it('a Not found card (06b) lists Holo’s options; Use and Keep on list only report', () => {
    const onUse = jest.fn();
    const onKeep = jest.fn();
    const suggest = {
      holo: null,
      line: 'These work just as well.',
      options: [
        { key: 'store:grana padano', name: 'Grana Padano', emoji: '🧀', detail: 'Same shelf', price: '€2.90' },
        { key: 'fridge:feta', name: 'Feta', emoji: '🧀', detail: 'In your fridge · 120 g', price: '€0' },
      ],
      useLabel: 'Use',
      keepLabel: 'Keep on list',
      onUse,
      onKeep,
    };
    const r = render(<InStoreAisle {...aisle({ rows: rows.map((row) => (row.id === 'parm' ? { ...row, suggest } : row)) })} />);
    const all = texts(r).join('|');
    for (const s of ['Parmesan', 'Not found, still on your list', 'These work just as well.', 'Grana Padano', 'Same shelf', '€2.90', 'Feta', 'In your fridge · 120 g', 'Keep on list']) {
      expect(all).toContain(s);
    }
    // The row stays (still tickable); Holo's bubble sits under it.
    expect(has(r, 'instore-suggest-parm')).toBe(true);
    expect(has(r, 'instore-row-parm')).toBe(true);
    press(r, 'instore-use-parm-fridge:feta');
    expect(onUse).toHaveBeenCalledWith('fridge:feta');
    press(r, 'instore-keep-parm');
    expect(onKeep).toHaveBeenCalledTimes(1);
  });

  it('a card with no options shows Holo’s line and Keep on list only', () => {
    const suggest = { holo: null, line: 'I have no swap for this one.', options: [], useLabel: 'Use', keepLabel: 'Keep on list', onUse: jest.fn(), onKeep: jest.fn() };
    const r = render(<InStoreAisle {...aisle({ rows: [{ ...rows[1], suggest }] })} />);
    expect(texts(r)).toContain('I have no swap for this one.');
    expect(r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('instore-use-'))).toHaveLength(0);
    expect(has(r, 'instore-keep-parm')).toBe(true);
  });

  it('Skip reports; no next aisle hides the line', () => {
    const props = aisle();
    const r = render(<InStoreAisle {...props} />);
    press(r, 'instore-skip');
    expect(props.next!.onSkip).toHaveBeenCalledTimes(1);
    const r2 = render(<InStoreAisle {...aisle({ next: null })} />);
    expect(has(r2, 'instore-skip')).toBe(false);
  });
});

describe('InStoreActions', () => {
  it('Not found and Done shopping only report; picking turns Not found into Cancel', () => {
    const onNotFound = jest.fn();
    const onDone = jest.fn();
    const r = render(<InStoreActions bottom={20} notFoundLabel="Not found" doneLabel="Done shopping" picking={false} cancelLabel="Cancel" onNotFound={onNotFound} onDone={onDone} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Not found', 'Done shopping']));
    press(r, 'instore-notfound');
    press(r, 'instore-done');
    expect(onNotFound).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    const r2 = render(<InStoreActions bottom={20} notFoundLabel="Not found" doneLabel="Done shopping" picking cancelLabel="Cancel" onNotFound={onNotFound} onDone={onDone} />);
    expect(texts(r2)).toContain('Cancel');
  });
});
