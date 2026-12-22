/**
 * S14 surfaces: the trigger's red dot, the bubbles (≤ 3, tap → navigate +
 * close, open → seen), the sheet (rows with "OPENS …", inline Add, Later) and
 * the "+" menu (ordered by use, each item navigates and counts).
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() })); // navigate.ts resolves cards to recipes (8 Oct)
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo }) }));
const navigate = mockNavigate;
let mockFocused = true;
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocused }));
// Product names in card params go through the dictionary (8 Oct); identity here, no i18n init.
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => n }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (key: string, opts?: Record<string, unknown>) => {
      if (key.startsWith('guide.fallback.')) return `${key}:${opts?.item ?? opts?.recipe ?? opts?.count ?? ''}`;
      if (key.endsWith('.body')) return `body:${key.split('.')[1]}:${opts?.count ?? ''}`;
      if (key.endsWith('.action')) return `action:${key.split('.')[1]}`;
      if (key.startsWith('guide.opens.')) return key === 'guide.opens.none' ? '' : `opens ${key.split('.')[2]}`;
      if (key.startsWith('kcal.slot.')) return key.split('.')[2];
      return key;
    },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B', luxuryBlack: '#0A0A0A', warning: '#F5C156' },
  }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
jest.mock('@/store/useHealthConsentStore', () => ({ useHealthConsentStore: { getState: () => ({ accepted: true, connected: true }) } }));
jest.mock('@/health', () => ({ useActivityCache: { getState: () => ({ today: null }) } }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/holo/HoloHologram', () => ({ HoloHologram: () => null }));
// Holo's fallback line: its order is covered in guide/__tests__/fallback.test.ts; here only how it shows and where a tap goes.
let mockFallback: import('@/guide/fallback').FallbackLine = { id: 'evening', key: 'guide.fallback.evening', target: null };
jest.mock('@/guide/useHoloFallback', () => ({ useHoloFallback: () => mockFallback }));
const mockSetSheetOpen = jest.fn();
jest.mock('@/streak/useStreakStore', () => ({ useStreakStore: { getState: () => ({ setSheetOpen: mockSetSheetOpen }) } }));

import { AUTO_OPEN_DELAY_MS, HoloTrigger, PAT_HOLD_MS, WAKE_MS } from '../HoloTrigger';
import { SuggestionBubbles } from '../SuggestionBubbles';
import { WhatIdDoSheet } from '../WhatIdDoSheet';
import { QuickActionsFab } from '../QuickActionsFab';
import { localDay, useGuideStore } from '@/guide/store';
import type { Card, CardType } from '@/guide/rules';

const card = (type: CardType, prio: number, over: Partial<Card> = {}): Card => ({ type, prio, page: 'home', params: {}, widget: 'fridge', destination: 'recipe', ...over });

// Unmounted after each test so a staggered fly-in's delayed spring is stopped
// instead of firing after the file has finished and crashing the worker.
const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement, options?: TestRenderer.TestRendererOptions): TestRenderer.ReactTestRenderer => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el, options);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  act(() => mounted.splice(0).forEach((r) => r.unmount()));
});
const update = (r: TestRenderer.ReactTestRenderer, el: React.ReactElement) => act(() => r.update(el));

const texts = (r: TestRenderer.ReactTestRenderer): string[] =>
  r.root.findAll((n) => n.type === 'Text' && typeof n.props.children === 'string').map((n) => n.props.children as string);

beforeEach(() => {
  navigate.mockClear();
  useGuideStore.getState().reset();
});

describe('HoloTrigger', () => {
  it('shows the dot only when there is something new and reports an anchor on press', () => {
    const onPress = jest.fn();
    const r = render(<HoloTrigger hasNew onPress={onPress} testID="trig" />);
    // RN mocks View.measureInWindow as a no-op; stub the ring's instance.
    const ring = r.root.findAll((n) => n.props.testID === 'trig-ring' && n.instance)[0];
    ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 120, 32, 32);
    expect(r.root.findAllByProps({ testID: 'trig-dot' }).length).toBeGreaterThan(0);
    act(() => r.root.findAll((n) => n.props.testID === 'trig' && n.props.accessibilityRole === 'button')[0].props.onPress());
    expect(onPress).toHaveBeenCalledWith({ x: 300, y: 120, width: 32, height: 32 });
    update(r, <HoloTrigger hasNew={false} onPress={onPress} testID="trig" />);
    expect(r.root.findAllByProps({ testID: 'trig-dot' })).toHaveLength(0);
  });

  it('an urgent line: a small amber dot in place of the red one', () => {
    const r = render(<HoloTrigger hasNew alert onPress={jest.fn()} testID="trig" />);
    const dot = r.root.findAll((n) => n.props.testID === 'trig-alert' && !!n.props.style)[0];
    expect(StyleSheet.flatten(dot.props.style)).toMatchObject({ width: 8, height: 8, backgroundColor: '#F5C156' });
    expect(r.root.findAllByProps({ testID: 'trig-dot' })).toHaveLength(0);
    update(r, <HoloTrigger hasNew alert={false} onPress={jest.fn()} testID="trig" />);
    expect(r.root.findAllByProps({ testID: 'trig-alert' })).toHaveLength(0);
    expect(r.root.findAllByProps({ testID: 'trig-dot' }).length).toBeGreaterThan(0);
  });

  it('opens by itself after a short delay when autoOpen is set, and not when it is cleared first', () => {
    jest.useFakeTimers();
    try {
      const onPress = jest.fn();
      const r = render(<HoloTrigger autoOpen onPress={onPress} testID="trig" />);
      const ring = r.root.findAll((n) => n.props.testID === 'trig-ring' && n.instance)[0];
      ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 120, 32, 32);
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS - 1));
      expect(onPress).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(onPress).toHaveBeenCalledWith({ x: 300, y: 120, width: 32, height: 32 }, { auto: true });

      onPress.mockClear();
      update(r, <HoloTrigger autoOpen={false} onPress={onPress} testID="trig" />);
      update(r, <HoloTrigger autoOpen onPress={onPress} testID="trig" />);
      update(r, <HoloTrigger autoOpen={false} onPress={onPress} testID="trig" />);
      act(() => jest.advanceTimersByTime(AUTO_OPEN_DELAY_MS * 2));
      expect(onPress).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('a pat: held half a second he takes it (hearts rise), the release reports an anchor; a refused pat is an ordinary tap', () => {
    const onPress = jest.fn();
    const onPatEnd = jest.fn();
    let take = true;
    const onLongPress = jest.fn(() => take);
    const r = render(<HoloTrigger onPress={onPress} onLongPress={onLongPress} onPatEnd={onPatEnd} testID="trig" />);
    const ring = r.root.findAll((n) => n.props.testID === 'trig-ring' && n.instance)[0];
    ring.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(300, 120, 32, 32);
    const button = () => r.root.findAll((n) => n.props.testID === 'trig' && n.props.accessibilityRole === 'button')[0].props;
    expect(button().delayLongPress).toBe(PAT_HOLD_MS);
    expect(r.root.findAllByProps({ testID: 'trig-hearts' })).toHaveLength(0);

    act(() => button().onLongPress());
    expect(r.root.findAllByProps({ testID: 'trig-hearts' }).length).toBeGreaterThan(0);
    expect(onPatEnd).not.toHaveBeenCalled();
    act(() => button().onPressOut());
    expect(onPatEnd).toHaveBeenCalledWith({ x: 300, y: 120, width: 32, height: 32 });
    expect(onPress).not.toHaveBeenCalled();

    take = false;
    onPatEnd.mockClear();
    act(() => button().onLongPress());
    act(() => button().onPressOut());
    expect(onPress).toHaveBeenCalledWith({ x: 300, y: 120, width: 32, height: 32 });
    expect(onPatEnd).not.toHaveBeenCalled();
  });

  it('asleep: a small "z z" by him; waking cross-fades the sleeping look out over WAKE_MS', () => {
    jest.useFakeTimers();
    try {
      const sleeping = { glowColor: '#89D3FF', glowIntensity: 0.3, desaturate: true };
      const r = render(<HoloTrigger onPress={jest.fn()} testID="trig" asleep {...sleeping} />);
      expect(r.root.findAllByProps({ testID: 'trig-snore' }).length).toBeGreaterThan(0);
      expect(r.root.findAllByProps({ testID: 'trig-waking' })).toHaveLength(0);
      update(r, <HoloTrigger onPress={jest.fn()} testID="trig" asleep={false} glowIntensity={0.8} />);
      expect(r.root.findAllByProps({ testID: 'trig-snore' })).toHaveLength(0);
      const waking = r.root.findAll((n) => n.props.testID === 'trig-waking' && !!n.props.style)[0];
      expect(waking.findAll((n) => n.props.intensity === 0.3 && n.props.glowColor === '#89D3FF' && n.props.desaturate === true).length).toBeGreaterThan(0);
      act(() => jest.advanceTimersByTime(WAKE_MS));
      expect(r.root.findAllByProps({ testID: 'trig-waking' })).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('without a pat handler a hold stays a plain press', () => {
    const r = render(<HoloTrigger onPress={jest.fn()} testID="trig" />);
    const button = r.root.findAll((n) => n.props.testID === 'trig' && n.props.accessibilityRole === 'button')[0].props;
    expect(button.onLongPress).toBeUndefined();
    expect(button.onPressOut).toBeUndefined();
  });
});

describe('guide store: once-a-day opening', () => {
  it('remembers the local day a widget opened', () => {
    expect(useGuideStore.getState().openedOn.fridge).toBeUndefined();
    useGuideStore.getState().markOpened('fridge');
    expect(useGuideStore.getState().openedOn.fridge).toBe(localDay());
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('SuggestionBubbles', () => {
  const cards = [card('expiring_recipe', 1, { itemIds: ['a', 'b'] }), card('past_date_review', 3, { destination: 'inventory', params: { count: 2, first: 'Milk' } }), card('inventory_check', 5, { destination: 'inventory', params: { count: 30 } })];

  it('renders one bubble per card, marks them seen, and a tap navigates then closes', () => {
    const onClose = jest.fn();
    const r = render(<SuggestionBubbles visible anchor={{ x: 300, y: 200, width: 32, height: 32 }} cards={cards} onClose={onClose} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['body:expiring_recipe:', 'body:past_date_review:2', 'body:inventory_check:30', 'guide.bubbles_hint']));
    expect(Object.keys(useGuideStore.getState().seen).sort()).toEqual(['expiring_recipe', 'inventory_check', 'past_date_review']);
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-expiring_recipe' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { useExpiringItems: true, selectedItems: ['a', 'b'] } });
  });

  it('shows in-app notifications ahead of the cards, reads them on open, and a tap goes where the notification points', () => {
    const { useNotificationStore } = require('@/store/useNotificationStore');
    const n = (id: string, type: string, read: boolean, data: Record<string, unknown> = {}) => ({ id, type, title: `title ${id}`, body: `body ${id}`, data, read, created_at: new Date().toISOString() });
    useNotificationStore.setState({ notifications: [n('a', 'achievement_unlocked', false), n('b', 'recipe_suggestion', true, { recipeId: 'r1' })], unreadCount: 1 });
    const onClose = jest.fn();
    const r = render(<SuggestionBubbles visible anchor={null} cards={[cards[0]]} notifications={useNotificationStore.getState().notifications} onClose={onClose} />);
    const all = texts(r);
    expect(all).toEqual(expect.arrayContaining(['title a', 'body a', 'title b', 'body b', 'body:expiring_recipe:']));
    // Notifications come first, the card after them.
    expect(all.indexOf('body a')).toBeLessThan(all.indexOf('body:expiring_recipe:'));
    expect(useNotificationStore.getState().notifications.every((x: { read: boolean }) => x.read)).toBe(true);
    expect(useNotificationStore.getState().unreadCount).toBe(0);
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-notification-b' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'r1' });
    // No empty bubble while a notification is showing, even with no cards.
    expect(render(<SuggestionBubbles visible anchor={null} cards={[]} notifications={useNotificationStore.getState().notifications} onClose={() => {}} />).root.findAllByProps({ testID: 'suggestion-bubbles-empty' })).toHaveLength(0);
  });

  it('fades in and out, and with reduce motion just appears and goes', async () => {
    const { AccessibilityInfo, Modal } = require('react-native');
    const modal = (r: TestRenderer.ReactTestRenderer) => r.root.findByType(Modal).props.animationType;
    expect(modal(render(<SuggestionBubbles visible anchor={null} cards={cards} onClose={() => {}} />))).toBe('fade');
    const original = AccessibilityInfo.isReduceMotionEnabled;
    AccessibilityInfo.isReduceMotionEnabled = () => Promise.resolve(true);
    try {
      const r = render(<SuggestionBubbles visible anchor={null} cards={cards} onClose={() => {}} />);
      await act(async () => {});
      expect(modal(r)).toBe('none');
    } finally {
      AccessibilityInfo.isReduceMotionEnabled = original;
    }
  });

  it('renders nothing when hidden; the page can take over an action', () => {
    expect(render(<SuggestionBubbles visible={false} anchor={null} cards={cards} onClose={() => {}} />).toJSON()).toBeNull();
    const onAction = jest.fn(() => true);
    const r = render(<SuggestionBubbles visible anchor={null} cards={cards} onClose={() => {}} onAction={onAction} />);
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-expiring_recipe' }).props.onPress());
    expect(onAction).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('SuggestionBubbles: Holo always has something to say', () => {
  it('with nothing to suggest, shows Holo\'s line instead of an empty one, and a tap goes to its screen', () => {
    mockFallback = { id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue', params: { item: 'Milk' }, target: { kind: 'rescue' } };
    const onClose = jest.fn();
    const r = render(<SuggestionBubbles visible anchor={null} cards={[]} onClose={onClose} />);
    expect(texts(r)).toContain('guide.fallback.yesterday_rescue:Milk');
    expect(texts(r).some((x) => /bubbles_empty/.test(x))).toBe(false);
    expect(r.root.findAllByProps({ testID: 'suggestion-bubbles-empty-action' }).length).toBeGreaterThan(0);
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-empty' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('RescueMission');
  });

  it('the time-of-day line has no arrow and only closes', () => {
    mockFallback = { id: 'evening', key: 'guide.fallback.evening', target: null };
    const onClose = jest.fn();
    const r = render(<SuggestionBubbles visible anchor={null} cards={[]} onClose={onClose} />);
    expect(texts(r)).toContain('guide.fallback.evening:');
    expect(r.root.findAllByProps({ testID: 'suggestion-bubbles-empty-action' })).toHaveLength(0);
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-empty' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('SuggestionBubbles: the header Holo\'s line', () => {
  const item = { key: 'at_home:i1', icon: 'cart-outline' as const, eyebrow: 'Holo', text: 'Cucumber is already at home.', detail: 'Open list ›', arrow: false, onPress: jest.fn() };

  it('shows the link under the line instead of the round arrow, and the pill opens the sheet', () => {
    const onClose = jest.fn();
    const onSheet = jest.fn();
    const r = render(<SuggestionBubbles visible anchor={null} cards={[]} items={[item]} footer={{ label: 'guide.sheet_title', onPress: onSheet }} onClose={onClose} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Cucumber is already at home.', 'Open list ›', 'guide.sheet_title']));
    act(() => r.root.findByProps({ testID: 'suggestion-bubbles-footer' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(onSheet).toHaveBeenCalled();
  });

  it('closes by itself after autoCloseMs', () => {
    jest.useFakeTimers();
    try {
      const onClose = jest.fn();
      render(<SuggestionBubbles visible anchor={null} cards={[]} items={[item]} autoCloseMs={4000} onClose={onClose} />);
      act(() => jest.advanceTimersByTime(3999));
      expect(onClose).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('WhatIdDoSheet', () => {
  const cards = [card('expiring_recipe', 1), card('inventory_check', 5, { destination: 'inventory', params: { count: 22 } }), card('favourite_restock', 4, { widget: 'shopping', destination: 'shopping', inlineAction: 'add_to_list', params: { item: 'Milk' } }), card('tip', 99, { widget: null, destination: 'none' })];

  it('lists every non-tip card with its OPENS label, an inline Add where set, and Later closes', () => {
    const onClose = jest.fn();
    const r = render(<WhatIdDoSheet visible cards={cards} onClose={onClose} />);
    const all = texts(r);
    expect(all).toEqual(expect.arrayContaining(['guide.sheet_title', 'guide.sheet_subtitle', 'body:expiring_recipe:', 'body:inventory_check:22', 'OPENS RECIPE', 'OPENS INVENTORY', 'OPENS SHOPPING', 'guide.inline.add_to_list', 'guide.later']));
    expect(all).not.toContain('body:tip:');
    expect(r.root.findAllByProps({ testID: 'what-id-do-sheet-tip' })).toHaveLength(0);
    act(() => r.root.findByProps({ testID: 'what-id-do-sheet-favourite_restock' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('AddShoppingItem');
    act(() => r.root.findByProps({ testID: 'what-id-do-sheet-later' }).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('long press hides a card for a week through the store', () => {
    useGuideStore.setState((s) => ({ cards: { ...s.cards, home: cards } }));
    const r = render(<WhatIdDoSheet visible cards={cards} onClose={() => {}} />);
    act(() => r.root.findByProps({ testID: 'what-id-do-sheet-inventory_check' }).props.onLongPress());
    expect(useGuideStore.getState().dismissed.inventory_check).toBeTruthy();
    expect(useGuideStore.getState().cards.home.map((c) => c.type)).not.toContain('inventory_check');
  });

  it('with nothing to do, Holo\'s line is the one row and a tap goes to its screen', () => {
    mockFallback = { id: 'streak', key: 'guide.fallback.streak', params: { count: 4 }, target: { kind: 'streak' } };
    const onClose = jest.fn();
    const r = render(<WhatIdDoSheet visible cards={[]} onClose={onClose} />);
    expect(texts(r)).toContain('guide.fallback.streak:4');
    act(() => r.root.findByProps({ testID: 'what-id-do-sheet-fallback' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
    expect(mockSetSheetOpen).toHaveBeenCalledWith(true);
    expect(mockPopTo).toHaveBeenCalledWith('Main', { screen: 'Home' });
  });
});

describe('QuickActionsFab', () => {
  const menuLabels = (r: TestRenderer.ReactTestRenderer) => texts(r).filter((s) => s.startsWith('quick.') && !['quick.title', 'quick.open_a11y', 'quick.close_a11y', 'quick.edit'].includes(s));

  it('opens the default six, and an item navigates, counts and closes', () => {
    const r = render(<QuickActionsFab bottom={90} />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    expect(menuLabels(r)).toEqual(['quick.photo_meal', 'quick.log_meal', 'quick.add_product', 'quick.scan_barcode', 'quick.add_to_list', 'quick.ask_holo']);
    act(() => r.root.findByProps({ testID: 'quick-actions-scan_barcode' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('AddItem', { mode: 'barcode' });
    expect(useGuideStore.getState().quickCounts.scan_barcode).toBe(1);
    expect(r.root.findAllByProps({ testID: 'quick-actions-scan_barcode' })).toHaveLength(0);
  });

  it('shows the user\'s own actions in their order, whatever was used most (9 Oct)', () => {
    useGuideStore.setState({ quickCounts: { ask_holo: 50 }, quickPinned: ['open_fridge', 'kcal_today', 'ask_holo'] });
    const r = render(<QuickActionsFab bottom={90} />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    expect(menuLabels(r)).toEqual(['quick.open_fridge', 'quick.kcal_today', 'quick.ask_holo']);
    act(() => r.root.findByProps({ testID: 'quick-actions-kcal_today' }).props.onPress());
    expect(navigate).toHaveBeenCalledWith('KcalDay');
  });

  it('closes when another screen takes its place (a widget link), so the menu never covers it', () => {
    mockFocused = true;
    const r = render(<QuickActionsFab bottom={90} />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    expect(r.root.findAllByProps({ testID: 'quick-actions-scan_barcode' }).length).toBeGreaterThan(0);
    mockFocused = false;
    act(() => r.update(<QuickActionsFab bottom={90} />));
    expect(r.root.findAllByProps({ testID: 'quick-actions-scan_barcode' })).toHaveLength(0);
    mockFocused = true;
  });

  it('Edit closes the menu and opens the editor', () => {
    const r = render(<QuickActionsFab bottom={90} />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    act(() => r.root.findAll((n) => n.props.testID === 'quick-actions-edit' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(navigate).toHaveBeenCalledWith('EditQuickActions', { menu: 'home' });
    expect(r.root.findAllByProps({ testID: 'quick-actions-edit' })).toHaveLength(0);
  });

  it('the fridge menu is its own list of product actions and edits itself (10 Oct)', () => {
    useGuideStore.setState({ quickPinned: ['ask_holo', 'photo_meal'] });
    const r = render(<QuickActionsFab bottom={90} menu="fridge" />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    expect(menuLabels(r)).toEqual(['quick.add_product', 'quick.update_inventory', 'quick.scan_receipt', 'quick.scan_multi', 'quick.search_fridge', 'quick.expiring_soon']);
    act(() => r.root.findAll((n) => n.props.testID === 'quick-actions-edit' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(navigate).toHaveBeenCalledWith('EditQuickActions', { menu: 'fridge' });
  });

  it('steps aside while the page scrolls down: not tappable and hidden from screen readers', () => {
    let hiddenNow = false;
    const listeners = new Set<() => void>();
    const controller = { isHidden: () => hiddenNow, subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)) };
    const r = render(<QuickActionsFab bottom={90} scrollHide={controller} />);
    const slot = () => r.root.findAll((n) => n.props.testID === 'quick-actions-slot' && n.props.pointerEvents !== undefined)[0];
    expect(slot().props.pointerEvents).toBe('box-none');
    hiddenNow = true;
    act(() => listeners.forEach((l) => l()));
    expect(slot().props.pointerEvents).toBe('none');
    expect(slot().props.accessibilityElementsHidden).toBe(true);
    hiddenNow = false;
    act(() => listeners.forEach((l) => l()));
    expect(slot().props.pointerEvents).toBe('box-none');
  });

  it('exclude removes actions from the menu', () => {
    const r = render(<QuickActionsFab bottom={90} exclude={['ask_holo', 'photo_meal']} />);
    act(() => r.root.findByProps({ testID: 'quick-actions' }).props.onPress());
    expect(r.root.findAllByProps({ testID: 'quick-actions-ask_holo' })).toHaveLength(0);
    expect(r.root.findAllByProps({ testID: 'quick-actions-add_product' }).length).toBeGreaterThan(0);
  });
});
