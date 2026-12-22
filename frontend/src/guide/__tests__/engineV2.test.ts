/**
 * S14 device side: activity cards never carry a health value, the merge keeps
 * the server ranking, the red dot clears when cards are seen, quick actions
 * order by use, and every card type resolves to one navigation target.
 */

jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() })); // navigate.ts resolves cards to recipes (8 Oct)
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: false })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
jest.mock('@/store/useHealthConsentStore', () => ({ useHealthConsentStore: { getState: () => ({ accepted: true, connected: true }) } }));
jest.mock('@/health', () => ({ useActivityCache: { getState: () => ({ today: null }) } }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));

import { apiClient } from '@/services/api';
import { openHealthConnection } from '@/health/flow';
import { activityCards, mergeCards, ACTIVE_DAY_KCAL } from '../activityRules';
import { hasUnseen, orderQuickActions, pruneDismissed, selectWidgetCards, useGuideStore } from '../store';
import { QUICK_ACTIONS, runCardAction, runQuickAction } from '../navigate';
import type { Card, CardType } from '../rules';

const NOW = '2026-10-06T17:30:00.000Z';
const card = (type: CardType, prio: number, over: Partial<Card> = {}): Card => ({ type, prio, page: 'home', params: {}, widget: 'fridge', destination: 'none', ...over });
const summary = (activeKcal: number | null) => ({ activeKcal, steps: null, workouts: null, source: 'healthkit' as const, readAt: Date.now(), partial: false });

describe('activityCards', () => {
  const base = { tier: 'premium' as const, accepted: true, connected: true, today: summary(ACTIVE_DAY_KCAL), hour: 16, dismissals: {}, nowIso: NOW };

  it('active day after 15:00 → active_day_bigger_dinner with no health value in params', () => {
    const cards = activityCards('home', base);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ type: 'active_day_bigger_dinner', widget: 'activity', destination: 'recipes' });
    expect(JSON.stringify(cards[0].params)).not.toContain(String(ACTIVE_DAY_KCAL));
  });

  it('not connected → connect_health; below the threshold, too early or unknown → nothing', () => {
    expect(activityCards('home', { ...base, connected: false })[0]?.type).toBe('connect_health');
    expect(activityCards('home', { ...base, today: summary(ACTIVE_DAY_KCAL - 1) })).toEqual([]);
    expect(activityCards('home', { ...base, hour: 14 })).toEqual([]);
    expect(activityCards('home', { ...base, today: summary(null) })).toEqual([]);
  });

  it('Premium only, Home and Profile only, dismissals respected', () => {
    expect(activityCards('home', { ...base, tier: 'standard' })).toEqual([]);
    expect(activityCards('kcal', base)).toEqual([]);
    expect(activityCards('home', { ...base, dismissals: { active_day_bigger_dinner: NOW } })).toEqual([]);
  });
});

describe('mergeCards', () => {
  it('keeps the server ranking, slots device cards by prio, drops duplicates and caps', () => {
    const server = [card('expiring_recipe', 1), card('favourite_restock', 4, { widget: 'shopping' })];
    const device = [card('active_day_bigger_dinner', 3, { widget: 'activity' }), card('expiring_recipe', 1)];
    expect(mergeCards(server, device).map((c) => c.type)).toEqual(['expiring_recipe', 'active_day_bigger_dinner', 'favourite_restock']);
    expect(mergeCards(server, device, 2)).toHaveLength(2);
  });
});

describe('store helpers', () => {
  it('hasUnseen ignores the tip and clears for 24 h after markSeen', () => {
    const state = useGuideStore.getState();
    const cards = [card('expiring_recipe', 1), card('tip', 99, { widget: null })];
    const s1 = { ...state, cards: { ...state.cards, home: cards }, seen: {} };
    expect(hasUnseen(s1, 'home')).toBe(true);
    expect(hasUnseen({ ...s1, cards: { ...s1.cards, home: [cards[1]] } }, 'home')).toBe(false);
    const t0 = Date.now();
    expect(hasUnseen({ ...s1, seen: { expiring_recipe: t0 } }, 'home', t0 + 1000)).toBe(false);
    expect(hasUnseen({ ...s1, seen: { expiring_recipe: t0 } }, 'home', t0 + 25 * 3600_000)).toBe(true);
  });

  it('selectWidgetCards narrows to the widget, at most three', () => {
    const state = useGuideStore.getState();
    const home = [card('expiring_recipe', 1), card('past_date_review', 3), card('inventory_check', 5), card('favourite_restock', 4, { widget: 'shopping' })];
    expect(selectWidgetCards({ ...state, cards: { ...state.cards, home } }, 'home', 'fridge').map((c) => c.type)).toEqual(['expiring_recipe', 'past_date_review', 'inventory_check']);
  });

  it('orderQuickActions: most used first, default order for ties', () => {
    expect(orderQuickActions({}, QUICK_ACTIONS)).toEqual(QUICK_ACTIONS);
    expect(orderQuickActions({ scan_barcode: 3, ask_holo: 3, log_meal: 1 }, QUICK_ACTIONS).slice(0, 3)).toEqual(['scan_barcode', 'ask_holo', 'log_meal']);
  });

  it('pruneDismissed drops entries older than 7 days and junk', () => {
    const now = Date.parse(NOW);
    const d = { a: new Date(now - 6 * 86400_000).toISOString(), b: new Date(now - 8 * 86400_000).toISOString(), c: 'nope' };
    expect(Object.keys(pruneDismissed(d, now))).toEqual(['a']);
  });

  it('load merges server and device cards; dismiss echoes locally and posts once', async () => {
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: true, data: { cards: [card('expiring_recipe', 1), card('favourite_restock', 4, { widget: 'shopping' })] } });
    useGuideStore.getState().reset();
    await useGuideStore.getState().load('home');
    expect(useGuideStore.getState().cards.home.map((c) => c.type)).toEqual(['expiring_recipe', 'favourite_restock']);
    expect((apiClient.get as jest.Mock).mock.calls[0][0]).toMatch(/^\/api\/guide\/cards\?page=home&hour=\d+&weekday=\d&offset=-?\d+$/);

    useGuideStore.getState().dismiss(useGuideStore.getState().cards.home[0]);
    expect(useGuideStore.getState().cards.home.map((c) => c.type)).toEqual(['favourite_restock']);
    expect(useGuideStore.getState().dismissed.expiring_recipe).toBeTruthy();
    expect(apiClient.post).toHaveBeenCalledWith('/api/guide/dismiss', { card_type: 'expiring_recipe' }, 't', 10000, { userAction: true });

    // A second load within the refresh window is a no-op (one GET per page per minute).
    await useGuideStore.getState().load('home');
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });
});

describe('runCardAction', () => {
  const nav = () => ({ navigate: jest.fn(), popTo: jest.fn() });
  const opened = (n: ReturnType<typeof nav>) => n.navigate.mock.calls.length + n.popTo.mock.calls.length;

  it('every typed card lands on one screen; tip and pinned_suggestion are left to the page', () => {
    const types: CardType[] = ['expiring_recipe', 'inventory_check', 'past_date_review', 'dinner_within_kcal', 'protein_low', 'photo_lunch', 'cook_it_anyway', 'favourite_restock', 'budget_swap', 'weekly_list', 'slot_due', 'slot_empty', 'connect_kcal', 'active_day_bigger_dinner'];
    for (const type of types) {
      const n = nav();
      expect(runCardAction(card(type, 1, { params: { recipe_key: 'r1', slot: 'lunch' }, itemIds: ['a'] }), n)).toBe(true);
      expect(opened(n)).toBe(1);
    }
    expect(runCardAction(card('tip', 99), nav())).toBe(false);
    expect(runCardAction(card('pinned_suggestion', 1), nav())).toBe(false);
  });

  it('specific destinations', () => {
    let n = nav();
    runCardAction(card('expiring_recipe', 1, { itemIds: ['a', 'b'] }), n);
    expect(n.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { useExpiringItems: true, selectedItems: ['a', 'b'] } });
    n = nav();
    runCardAction(card('photo_lunch', 4), n);
    expect(n.navigate).toHaveBeenCalledWith('PhotoMeal', { slot: 'lunch' });
    n = nav();
    runCardAction(card('slot_due', 2, { params: { slot: 'dinner', title: 'Soup', minutes: 10 } }), n);
    expect(n.navigate).toHaveBeenCalledWith('LogMeal', { slot: 'dinner' });
    n = nav();
    runCardAction(card('connect_health', 4), n);
    expect(openHealthConnection).toHaveBeenCalled();
  });

  it('quick actions each navigate once', () => {
    for (const key of QUICK_ACTIONS) {
      const n = nav();
      runQuickAction(key, n, 'premium');
      expect(opened(n)).toBe(1);
    }
  });
});
