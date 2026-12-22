/**
 * Shopping widget: the checklist (12 Oct mockup) — rows, ticking, number left,
 * "+ Add", wide and narrow layouts — and the 8A budget bar, which shows only
 * when a budget and a current-list estimate exist.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
// List names go through the product dictionary (8 Oct); identity here, no i18n boot.
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => n }));
// Empty-state example photos come from the For-you rail (8 Oct); none here.
jest.mock('@/widgets/data/recipes', () => ({ useExampleRecipeImages: () => [], useLocalizedRecipeTitles: (e: { id: string; title: string }[]) => Object.fromEntries(e.map((x) => [x.id, x.title])), useRecipesWidgetData: () => ({ status: 'empty' }), readyCountOf: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (key === 'widgets.shopping.budget_of') return `${opts?.total} of ${opts?.budget}`;
      if (key === 'widgets.shopping.budget_over') return `${opts?.amount} over`;
      if (key === 'widgets.shopping.count') return `${opts?.count} left`;
      if (key === 'widgets.shopping.left_to_buy') return `${opts?.count} left to buy`;
      return key;
    },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { text: '#fff', textSecondary: '#aaa', textTertiary: '#777', cardBorder: '#333', divider: '#444', deepTurquoise: '#32C0B5', critical: '#FF6B6B', whiteGlacier: '#FFFFFF', graphiteNight: '#1E1E1E' },
    isDark: true,
  }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('../WidgetFrame', () => ({
  WidgetFrame: ({ children }: { children: React.ReactNode }) => children,
}));

const mockToggle = jest.fn();
const mockShopping: Record<string, unknown> = {};
jest.mock('@/store/useShoppingListStore', () => ({
  useShoppingListStore: (sel: (s: unknown) => unknown) => sel(mockShopping),
}));
const mockUser: Record<string, unknown> = { settings: {} };
jest.mock('@/store/useUserStore', () => ({
  useUserStore: (sel: (s: unknown) => unknown) => sel(mockUser),
}));

import { ShoppingWidget, budgetLine, checklistRows } from '../widgets/ShoppingWidget';

/** Native views only (each component's testID also sits on the view it renders). */
const host = (tr: TestRenderer.ReactTestRenderer, test: (id: string) => boolean) =>
  tr.root.findAll((n) => typeof n.type === 'string' && typeof n.props.testID === 'string' && test(n.props.testID)).map((n) => n.props.testID as string);

const estimate = { listId: 'l1', totalMinor: 4800, currency: 'EUR' };

describe('budgetLine', () => {
  it('is null without a budget, without an estimate, or for another list', () => {
    expect(budgetLine(estimate, 'l1', undefined, 'EUR')).toBeNull();
    expect(budgetLine(null, 'l1', 60, 'EUR')).toBeNull();
    expect(budgetLine(estimate, 'l2', 60, 'EUR')).toBeNull();
  });

  it('shares the budget under and flags the overrun', () => {
    const under = budgetLine(estimate, 'l1', 60, 'EUR');
    expect(under).toMatchObject({ share: 0.8, over: false, overAmount: null });
    expect(under?.total).toContain('48');
    expect(under?.budget).toContain('60');

    const over = budgetLine({ ...estimate, totalMinor: 6600 }, 'l1', 60, 'EUR');
    expect(over).toMatchObject({ share: 1, over: true });
    expect(over?.overAmount).toContain('6');
  });
});

const item = (id: string, name: string, is_checked = false) => ({ id, name, quantity: 1, unit: 'pcs', is_checked });

describe('checklistRows', () => {
  it('open products in list order, plus the ones ticked here, at most max', () => {
    const items = [item('a', 'Salmon'), item('b', 'Lemons', true), item('c', 'Spinach'), item('d', 'Yogurt'), item('e', 'Mint')] as never[];
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    expect(ids(checklistRows(items, new Set(), 4))).toEqual(['a', 'c', 'd', 'e']);
    expect(ids(checklistRows(items, new Set(['b']), 4))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(checklistRows(items, new Set(), 3))).toEqual(['a', 'c', 'd']);
  });
});

describe('ShoppingWidget', () => {
  beforeEach(() => {
    mockToggle.mockReset().mockResolvedValue(undefined);
    Object.assign(mockShopping, {
      lists: [{ id: 'l1', items: [item('a', 'Salmon'), item('b', 'Spinach'), item('c', 'Lemons', true), item('d', 'Greek yogurt'), item('e', 'Mint')] }],
      currentListId: 'l1',
      isLoading: false,
      error: null,
      lastEstimate: null,
      toggleItem: mockToggle,
    });
    mockUser.settings = { currency: { code: 'EUR' } };
    mockNavigate.mockReset();
  });

  const find = (tr: TestRenderer.ReactTestRenderer, id: string) => tr.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id)[0];
  const rows = (tr: TestRenderer.ReactTestRenderer) => host(tr, (id) => id.startsWith('widget-shopping-row-'));
  // 13 Oct: count is now at widget-shopping-count at the top, not in a stat area.
  const countText = (tr: TestRenderer.ReactTestRenderer) => find(tr, 'widget-shopping-count').props.children as string;
  const press = (tr: TestRenderer.ReactTestRenderer, id: string) =>
    tr.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress();

  it('large: four open products as rows, the number left and "+ Add" beside them; no bar without a budget', () => {
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="large" />); });
    expect(rows(tr)).toEqual(['widget-shopping-row-a', 'widget-shopping-row-b', 'widget-shopping-row-d', 'widget-shopping-row-e']);
    expect(find(tr, 'widget-shopping-name-d').props.children).toBe('Greek yogurt');
    expect(countText(tr)).toBe('4 left');
    expect(host(tr, (id) => id === 'widget-shopping-side')).toHaveLength(1);
    expect(host(tr, (id) => id === 'widget-shopping-budget')).toHaveLength(0);

    act(() => press(tr, 'widget-shopping-add'));
    expect(mockNavigate).toHaveBeenCalledWith('AddShoppingItem');
  });

  it('small: three rows', () => {
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="small" />); });
    expect(rows(tr)).toHaveLength(3);
  });

  it('a tick is the user tap: saved once, struck through at once, stays in its row, counted off', async () => {
    let resolve!: () => void;
    mockToggle.mockReturnValueOnce(new Promise<void>((r) => { resolve = r; }));
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="large" />); });
    expect(mockToggle).not.toHaveBeenCalled();

    act(() => press(tr, 'widget-shopping-check-b'));
    act(() => press(tr, 'widget-shopping-check-b'));
    expect(mockToggle).toHaveBeenCalledTimes(1);
    expect(mockToggle).toHaveBeenCalledWith('b');
    expect(find(tr, 'widget-shopping-check-b').props.accessibilityState).toEqual({ checked: true });
    expect(countText(tr)).toBe('3 left');

    // The store saves it; the row stays, struck through.
    (mockShopping.lists as { items: { id: string; is_checked: boolean }[] }[])[0].items[1].is_checked = true;
    mockShopping.lists = [...(mockShopping.lists as unknown[])];
    await act(async () => { resolve(); });
    act(() => tr.update(<ShoppingWidget size="large" />));
    expect(rows(tr)).toContain('widget-shopping-row-b');
    const nameStyle = Object.assign({}, ...[find(tr, 'widget-shopping-name-b').props.style].flat().filter(Boolean));
    expect(nameStyle.textDecorationLine).toBe('line-through');
    expect(countText(tr)).toBe('3 left');
  });

  it('a failed save un-ticks the row', async () => {
    mockToggle.mockRejectedValueOnce(new Error('offline'));
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="large" />); });
    await act(async () => { press(tr, 'widget-shopping-check-a'); });
    expect(find(tr, 'widget-shopping-check-a').props.accessibilityState).toEqual({ checked: false });
    expect(countText(tr)).toBe('4 left');
  });

  it('narrow (half width): no side column, the number left at the top', () => {
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="small" />); });
    act(() => find(tr, 'widget-shopping-body').props.onLayout({ nativeEvent: { layout: { width: 160 } } }));
    expect(host(tr, (id) => id === 'widget-shopping-side')).toHaveLength(0);
    expect(host(tr, (id) => id === 'widget-shopping-add')).toHaveLength(0);
    // 13 Oct: count now at the top, not in a footer.
    expect(find(tr, 'widget-shopping-count').props.children).toBe('4 left');
  });

  it('adds the bar when the list is priced against a budget', () => {
    mockShopping.lastEstimate = estimate;
    mockUser.settings = { currency: { code: 'EUR' }, weeklyBudget: 60 };
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="small" />); });
    expect(rows(tr)).toHaveLength(3);
    const fill = tr.root.findByProps({ testID: 'widget-shopping-budget-fill' });
    const style = Object.assign({}, ...[fill.props.style].flat());
    expect(style.width).toBe('80%');
    expect(style.backgroundColor).toBe('#32C0B5');
    const text = tr.root.findByProps({ testID: 'widget-shopping-budget-text' }).props.children as string;
    expect(text).toContain(' of ');
    expect(text).not.toContain('over');
  });

  it('turns the bar critical and says how much over', () => {
    mockShopping.lastEstimate = { ...estimate, totalMinor: 6600 };
    mockUser.settings = { currency: { code: 'EUR' }, weeklyBudget: 60 };
    let tr!: TestRenderer.ReactTestRenderer;
    act(() => { tr = TestRenderer.create(<ShoppingWidget size="small" />); });
    const fill = tr.root.findByProps({ testID: 'widget-shopping-budget-fill' });
    const style = Object.assign({}, ...[fill.props.style].flat());
    expect(style.width).toBe('100%');
    expect(style.backgroundColor).toBe('#FF6B6B');
    expect(tr.root.findByProps({ testID: 'widget-shopping-budget-text' }).props.children).toContain('over');
  });
});
