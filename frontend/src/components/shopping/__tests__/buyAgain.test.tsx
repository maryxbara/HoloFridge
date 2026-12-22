/**
 * Buy again blocks (buyagain-03/04/05): each control reports its tap to the
 * screen; in-list rows offer no add; the sheet and the toast run nothing on
 * their own.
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
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { BuyAgainBanner, BuyAgainLearningCard, BuyAgainRow, BuyAgainSectionCard, LastShopCard, type LastShopCardProps } from '../BuyAgainCards';
import { BuyAgainItemSheet, type BuyAgainItemSheetProps } from '../BuyAgainItemSheet';
import { BuyAgainToast } from '../BuyAgainToast';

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

describe('BuyAgainRow', () => {
  const base = { id: 'milk', title: 'Milk 2% · 1 l', emoji: '🥛', detail: 'every 5 days', priceLabel: '1.19€', showDivider: true, addLabel: 'Add' };

  it('shows the amber part, the price and a + that only adds', () => {
    const onAdd = jest.fn();
    const onPress = jest.fn();
    const r = render(<BuyAgainRow {...base} urgent="runs out Fri" inList={false} onAdd={onAdd} onPress={onPress} />);
    expect(texts(r).join('|')).toContain('runs out Fri');
    expect(texts(r)).toContain('1.19€');
    press(r, 'buyagain-row-milk-add');
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    press(r, 'buyagain-row-milk');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('in the list: a check instead of +', () => {
    const r = render(<BuyAgainRow {...base} detail="in list · every 5 days" inList onAdd={jest.fn()} onPress={jest.fn()} />);
    expect(has(r, 'buyagain-row-milk-inlist')).toBe(true);
    expect(has(r, 'buyagain-row-milk-add')).toBe(false);
  });
});

describe('BuyAgainSectionCard and banner', () => {
  it('runs the Add N action, or shows the note', () => {
    const onPress = jest.fn();
    const r = render(
      <BuyAgainSectionCard title="Due this week" subline="8.40€ · 4 items" action={{ label: 'Add 3', onPress }} testID="sec">
        <></>
      </BuyAgainSectionCard>,
    );
    press(r, 'sec-action');
    expect(onPress).toHaveBeenCalledTimes(1);
    const done = render(
      <BuyAgainSectionCard title="Due this week" note="All in list ✓" testID="sec2">
        <></>
      </BuyAgainSectionCard>,
    );
    expect(texts(done)).toContain('All in list ✓');
    expect(has(done, 'sec2-action')).toBe(false);
  });

  it('banner hides Add all when there is nothing to add', () => {
    const onAction = jest.fn();
    const r = render(<BuyAgainBanner text="4 things you buy often run out this week." actionLabel="Add all" onAction={onAction} />);
    press(r, 'buyagain-banner-action');
    expect(onAction).toHaveBeenCalledTimes(1);
    const none = render(<BuyAgainBanner text="4 things" actionLabel={null} onAction={onAction} testID="b2" />);
    expect(has(none, 'b2-action')).toBe(false);
  });
});

describe('BuyAgainLearningCard', () => {
  it('fills one segment per shop', () => {
    const r = render(<BuyAgainLearningCard title="I'm learning what you buy." body="After two shops…" progress={{ done: 1, total: 2, label: '1 of 2 shops' }} />);
    expect(has(r, 'buyagain-progress-0-on')).toBe(true);
    expect(has(r, 'buyagain-progress-1-off')).toBe(true);
    expect(texts(r)).toContain('1 of 2 shops');
  });

  it('after two shops with no usuals: the one line, no bars', () => {
    const r = render(<BuyAgainLearningCard title="I'm learning what you buy." body="Still learning your usuals, a few more shops and I'll know them." progress={null} />);
    expect(has(r, 'buyagain-progress-0-on')).toBe(false);
    expect(has(r, 'buyagain-progress-0-off')).toBe(false);
    expect(texts(r)).toContain("Still learning your usuals, a few more shops and I'll know them.");
  });
});

describe('LastShopCard', () => {
  const props = (over: Partial<LastShopCardProps> = {}): LastShopCardProps => ({
    dateLabel: 'Saturday, 4 Oct',
    metaLabel: '18 items',
    totalLabel: '52.30€',
    expanded: true,
    onToggle: jest.fn(),
    chips: [{ key: 'salmon', label: 'Salmon' }, { key: 'spinach', label: 'Spinach' }],
    choosing: false,
    onChipPress: jest.fn(),
    moreLabel: '+12 more',
    onMore: jest.fn(),
    primaryLabel: 'Add whole trip',
    onPrimary: jest.fn(),
    secondaryLabel: 'Choose items',
    onSecondary: jest.fn(),
    chipAddLabel: 'Add',
    ...over,
  });

  it('reports chip, more, both buttons and the collapse', () => {
    const p = props();
    const r = render(<LastShopCard {...p} />);
    press(r, 'buyagain-chip-salmon');
    expect(p.onChipPress).toHaveBeenCalledWith('salmon');
    press(r, 'buyagain-chip-more');
    press(r, 'buyagain-trip-primary');
    press(r, 'buyagain-trip-secondary');
    press(r, 'buyagain-trip-toggle');
    expect(p.onMore).toHaveBeenCalledTimes(1);
    expect(p.onPrimary).toHaveBeenCalledTimes(1);
    expect(p.onSecondary).toHaveBeenCalledTimes(1);
    expect(p.onToggle).toHaveBeenCalledTimes(1);
  });

  it('collapsed: header only', () => {
    const r = render(<LastShopCard {...props({ expanded: false })} />);
    expect(has(r, 'buyagain-chip-salmon')).toBe(false);
    expect(has(r, 'buyagain-trip-primary')).toBe(false);
  });

  it('choosing: chips are checkboxes and Add is off with nothing picked', () => {
    const r = render(<LastShopCard {...props({ choosing: true, chips: [{ key: 'salmon', label: 'Salmon', selected: true }], primaryLabel: 'Add 0', primaryDisabled: true })} />);
    const chip = find(r, 'buyagain-chip-salmon');
    expect(chip.props.accessibilityRole).toBe('checkbox');
    expect(chip.props.accessibilityState).toEqual({ checked: true });
    expect(find(r, 'buyagain-trip-primary').props.disabled).toBe(true);
  });
});

describe('BuyAgainItemSheet', () => {
  const props = (over: Partial<BuyAgainItemSheetProps> = {}): BuyAgainItemSheetProps => ({
    visible: true,
    title: 'Milk 2% · 1 l',
    emoji: '🥛',
    runsOut: 'Runs out on Friday',
    priceLabel: '1.19€',
    timelineTitle: 'Last 30 days · 6 times',
    cadenceText: 'every ~5 days',
    slots: Array.from({ length: 30 }, (_, i) => i % 5 === 4),
    startLabel: '9 Sep',
    endLabel: 'today',
    tiles: [{ value: '1.19€', label: 'Est. price' }, { value: '4 Oct', label: 'Last bought' }, { value: '1 l', label: 'Usual size' }],
    addLabel: 'Add to list',
    inList: false,
    onAdd: jest.fn(),
    notUsualLabel: 'Not a usual',
    onNotUsual: jest.fn(),
    footer: 'Holo learns this from your shops, you can change it any time.',
    closeLabel: 'Close',
    onClose: jest.fn(),
    ...over,
  });

  it('draws one bar per purchase day and the three tiles', () => {
    const r = render(<BuyAgainItemSheet {...props()} />);
    expect(r.root.findAll((n) => n.props.testID === 'buyagain-sheet-bar' && typeof n.type === 'string').length).toBe(6);
    expect(texts(r)).toEqual(expect.arrayContaining(['Est. price', 'Last bought', 'Usual size', 'Runs out on Friday']));
  });

  it('reports Add, Not a usual and close', () => {
    const p = props();
    const r = render(<BuyAgainItemSheet {...p} />);
    press(r, 'buyagain-sheet-add');
    press(r, 'buyagain-sheet-not-usual');
    press(r, 'buyagain-sheet-backdrop');
    expect(p.onAdd).toHaveBeenCalledTimes(1);
    expect(p.onNotUsual).toHaveBeenCalledTimes(1);
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it('already in the list: Add is off', () => {
    const r = render(<BuyAgainItemSheet {...props({ inList: true, addLabel: 'In list ✓' })} />);
    expect(find(r, 'buyagain-sheet-add').props.disabled).toBe(true);
  });

  it('renders nothing when hidden', () => {
    const r = render(<BuyAgainItemSheet {...props({ visible: false })} />);
    expect(r.toJSON()).toBeNull();
  });
});

describe('BuyAgainToast', () => {
  it('shows the text and reports Undo', () => {
    const onUndo = jest.fn();
    const r = render(<BuyAgainToast text="3 added · 4.98€ to your list." undoLabel="Undo" onUndo={onUndo} bottom={90} />);
    expect(texts(r)).toContain('3 added · 4.98€ to your list.');
    press(r, 'buyagain-toast-undo');
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
