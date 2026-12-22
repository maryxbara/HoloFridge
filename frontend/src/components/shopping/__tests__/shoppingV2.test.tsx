/**
 * S18 block smoke: rows render with their own buttons, Add fires once and
 * only on tap, Review shows the preview before anything is written, Apply
 * passes only the selected swaps; filters switch and show the budget bar.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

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
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View> };
});
jest.mock('expo-blur', () => ({ BlurView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/utils/money', () => ({ formatMoney: (m: { amount: number; currency: string }) => `${m.currency} ${m.amount.toFixed(2)}` }));

import { ReadyForWeekBlock, type WeekRow } from '../ReadyForWeekBlock';
import { ShoppingFilters } from '../ShoppingFilters';
import { SourceBadge } from '../SourceBadge';
import type { PreviewResult } from '@/shopping/budget';

const renderers: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  renderers.push(r);
  return r;
};
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type === 'string')[0];
const press = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress();
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(require('react-native').Text).map((n) => String(Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children));

afterEach(() => renderers.splice(0).forEach((r) => act(() => r.unmount())));

const ROWS: WeekRow[] = [
  { key: 'favourite', emoji: '🥛', action: 'add', text: 'Milk is nearly out, add it?' },
  { key: 'recipe', emoji: '🧀', action: 'add', text: "Tonight's recipe needs feta." },
  { key: 'budget', emoji: '€', action: 'review', text: '€6 over budget, I can swap a few items.' },
];
const PREVIEW: PreviewResult = {
  ok: true,
  preview: {
    currency: 'EUR',
    total_minor: 1800,
    budget_minor: 1200,
    over_minor: 600,
    after_minor: 1150,
    swaps: [
      { item_id: 'a', from: 'Salmon', to: 'Cod', from_minor: 1200, to_minor: 700, ratio: 1, save_minor: 500 },
      { item_id: 'b', from: 'Greek yogurt', to: 'Kefir', from_minor: 400, to_minor: 250, ratio: 1, save_minor: 150 },
    ],
  },
};

describe('ReadyForWeekBlock', () => {
  it('renders three rows; Add fires once per row and nothing without a tap', () => {
    const onAdd = jest.fn();
    const r = render(<ReadyForWeekBlock rows={ROWS} onAdd={onAdd} onPreview={jest.fn()} onApply={jest.fn()} />);
    expect(texts(r)).toEqual(expect.arrayContaining(ROWS.map((x) => x.text)));
    expect(onAdd).not.toHaveBeenCalled();
    act(() => press(r, 'week-block-add-favourite'));
    act(() => press(r, 'week-block-add-favourite'));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith(ROWS[0]);
    expect(texts(r)).toContain('shoppingV2.week.added');
  });

  it('Review shows the preview; Apply passes only the selected swaps', async () => {
    const onPreview = jest.fn(async () => PREVIEW);
    const onApply = jest.fn(async () => undefined);
    const r = render(<ReadyForWeekBlock rows={ROWS} onAdd={jest.fn()} onPreview={onPreview} onApply={onApply} />);
    await act(async () => {
      press(r, 'week-block-review');
    });
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
    expect(byId(r, 'budget-review-sheet')).toBeTruthy();
    expect(texts(r)).toContain('shoppingV2.review.apply:2');
    act(() => press(r, 'review-swap-b'));
    expect(texts(r)).toContain('shoppingV2.review.apply:1');
    await act(async () => {
      press(r, 'review-apply');
    });
    expect(onApply).toHaveBeenCalledWith([PREVIEW.ok && PREVIEW.preview.swaps[0]]);
  });

  it('hides itself with no rows and routes a locked preview to onLocked', async () => {
    const r0 = render(<ReadyForWeekBlock rows={[]} onAdd={jest.fn()} onPreview={jest.fn()} onApply={jest.fn()} />);
    expect(r0.toJSON()).toBeNull();
    const onLocked = jest.fn();
    const r = render(<ReadyForWeekBlock rows={[ROWS[2]]} onAdd={jest.fn()} onPreview={async () => ({ ok: false, reason: 'locked' })} onApply={jest.fn()} onLocked={onLocked} />);
    await act(async () => {
      press(r, 'week-block-review');
    });
    expect(onLocked).toHaveBeenCalled();
  });
});

describe('ShoppingFilters + SourceBadge', () => {
  it('switches filters, toggles off on a second tap, shows the budget bar only for Budget', () => {
    const onChange = jest.fn();
    const r = render(<ShoppingFilters active={null} onChange={onChange} lineNames={['Milk']} totalMinor={1800} budgetMinor={1200} overText="€6 over" />);
    expect(byId(r, 'shopping-filters-budget-bar')).toBeUndefined();
    act(() => press(r, 'shopping-filters-essentials'));
    expect(onChange).toHaveBeenCalledWith('essentials');
    const r2 = render(<ShoppingFilters active="budget" onChange={onChange} lineNames={['Milk']} totalMinor={1800} budgetMinor={1200} overText="€6 over" />);
    expect(byId(r2, 'shopping-filters-budget-bar')).toBeTruthy();
    expect(texts(r2)).toContain('€6 over');
    act(() => press(r2, 'shopping-filters-budget'));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('budget bar names the usual week when the target is derived, not set (8 Oct)', () => {
    const r = render(<ShoppingFilters active="budget" onChange={jest.fn()} lineNames={['Milk']} totalMinor={900} budgetMinor={1200} budgetIsUsual overText={null} />);
    expect(texts(r)).toContain('shoppingV2.budget.within_usual');
    const r2 = render(<ShoppingFilters active="budget" onChange={jest.fn()} lineNames={['Milk']} totalMinor={900} budgetMinor={1200} overText={null} />);
    expect(texts(r2)).toContain('shoppingV2.budget.within');
    const r3 = render(<ShoppingFilters active="budget" onChange={jest.fn()} lineNames={['Milk']} totalMinor={900} budgetMinor={null} overText={null} />);
    expect(texts(r3)).toContain('shoppingV2.budget.no_budget');
  });

  it('badge renders Holo / recipe and nothing for manual', () => {
    expect(render(<SourceBadge kind={null} />).toJSON()).toBeNull();
    expect(texts(render(<SourceBadge kind="holo" />))).toContain('shoppingV2.badge.holo');
    expect(texts(render(<SourceBadge kind="recipe" />))).toContain('shoppingV2.badge.recipe');
  });
});
