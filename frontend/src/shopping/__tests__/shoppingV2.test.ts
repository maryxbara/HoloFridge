/**
 * S18 pure helpers: essentials / favourites / budget filter composition, the
 * marks store, origin badges, the client's budget math on server prices.
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));

import { apiClient } from '@/services/api';
import { applyShoppingFilter, badgeFor, favouriteToRestock, fetchHabits, mergeKeys, nameKey, splitQuantities, useShoppingMarksStore } from '../essentials';
import { budgetShare, overBy, swapQuantity, totalSaving } from '../budget';

const line = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, quantity: 1, unit: 'pieces', source: 'manual', ...over });
const ITEMS = [line('1', 'Milk 2%'), line('2', 'Eggs', { source: 'recipe', recipe_id: 'r', recipe_name: 'Omelette' }), line('3', 'Feta', { source: 'recipe' }), line('4', 'Spinach')];

beforeEach(() => useShoppingMarksStore.setState({ essential: [], favourite: [], holo: [] }));

describe('filters on one list', () => {
  it('essentials = server-derived or marked; favourites = marked; null = everything', () => {
    const base = { items: ITEMS, essentialKeys: ['spinach'], favouriteKeys: ['feta'], serverEssentials: [{ name: 'Milk 2%', times: 4 }] };
    expect(applyShoppingFilter({ ...base, filter: null }).map((i) => i.id)).toEqual(['1', '2', '3', '4']);
    expect(applyShoppingFilter({ ...base, filter: 'essentials' }).map((i) => i.id)).toEqual(['1', '4']);
    expect(applyShoppingFilter({ ...base, filter: 'favourites' }).map((i) => i.id)).toEqual(['3']);
  });

  it('favourites also come from the server-derived habits (8 Oct), marks stay as override', () => {
    const base = { items: ITEMS, essentialKeys: [], favouriteKeys: ['feta'], serverEssentials: [], serverFavourites: [{ name: 'Eggs', times: 3 }] };
    expect(applyShoppingFilter({ ...base, filter: 'favourites' }).map((i) => i.id)).toEqual(['2', '3']);
    expect(mergeKeys(['feta'], [{ name: ' Feta ', times: 2 }, { name: 'Eggs', times: 3 }])).toEqual(['feta', 'eggs']);
    expect(favouriteToRestock(mergeKeys([], [{ name: 'Oat milk', times: 2 }]), ['Eggs'], ['feta'])).toBe('oat milk');
  });

  it('fetchHabits maps the server payload and tolerates a missing suggestion', async () => {
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: true, data: { essentials: [{ name: 'Milk', times: 3 }], favourites: [], weekly_budget_suggestion: 50, currency: 'EUR' } });
    expect(await fetchHabits('EUR')).toEqual({ essentials: [{ name: 'Milk', times: 3 }], favourites: [], weeklyBudgetSuggestion: 50, currency: 'EUR' });
    expect((apiClient.get as jest.Mock).mock.calls[0][0]).toBe('/api/shopping/habits?currency=EUR');
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: true, data: { essentials: [], favourites: [] } });
    expect((await fetchHabits('EUR'))?.weeklyBudgetSuggestion).toBeNull();
    (apiClient.get as jest.Mock).mockResolvedValueOnce({ success: false });
    expect(await fetchHabits('EUR')).toBeNull();
  });

  it('budget keeps every line, most expensive first, unknown prices last', () => {
    const priceByKey = new Map([
      ['eggs', 300],
      ['feta', 450],
      ['milk 2%', 120],
    ]);
    const out = applyShoppingFilter({ items: ITEMS, filter: 'budget', essentialKeys: [], favouriteKeys: [], serverEssentials: [], priceByKey });
    expect(out.map((i) => i.id)).toEqual(['3', '2', '1', '4']);
  });
});

describe('marks and badges', () => {
  it('toggles by normalised name and caps the Holo list', () => {
    const s = useShoppingMarksStore.getState();
    s.toggleEssential(' Milk  2% ');
    s.toggleFavourite('Feta');
    s.toggleFavourite('feta');
    s.markHolo(['Kefir', 'kefir', '']);
    expect(useShoppingMarksStore.getState().essential).toEqual(['milk 2%']);
    expect(useShoppingMarksStore.getState().favourite).toEqual([]);
    expect(useShoppingMarksStore.getState().holo).toEqual(['kefir']);
    expect(nameKey('  Greek   Yogurt ')).toBe('greek yogurt');
  });

  it('badge: Holo beats recipe; recipe only when the name chip is absent; manual none', () => {
    expect(badgeFor(ITEMS[0], ['milk 2%'])).toBe('holo');
    expect(badgeFor(ITEMS[1], [], true)).toBeNull();
    expect(badgeFor(ITEMS[2], [])).toBe('recipe');
    expect(badgeFor(ITEMS[3], [])).toBeNull();
    expect(splitQuantities({ name: 'Feta', quantity: 2, source: 'recipe' }, [])).toEqual({ qty_manual: 0, qty_generated: 2 });
    expect(splitQuantities({ name: 'Spinach', quantity: 3, source: 'manual' }, [])).toEqual({ qty_manual: 3, qty_generated: 0 });
  });

  it('restock hint skips favourites already on the list or at home', () => {
    expect(favouriteToRestock(['milk 2%', 'feta', 'kefir'], ['Feta'], ['Milk 2%'])).toBe('kefir');
    expect(favouriteToRestock(['feta'], ['feta'], [])).toBeNull();
  });
});

describe('budget math on server prices', () => {
  it('share, delta, saving and swap quantity', () => {
    expect(budgetShare(1800, 1200)).toBe(1);
    expect(budgetShare(600, 1200)).toBe(0.5);
    expect(budgetShare(600, null)).toBeNull();
    expect(overBy(1800, 1200)).toBe(600);
    expect(overBy(900, 1200)).toBe(0);
    const swaps = [
      { item_id: 'a', from: 'Salmon', to: 'Cod', from_minor: 1200, to_minor: 700, ratio: 1, save_minor: 500 },
      { item_id: 'b', from: 'Greek yogurt', to: 'Kefir', from_minor: 400, to_minor: 250, ratio: 1, save_minor: 150 },
    ];
    expect(totalSaving(swaps, new Set(['a', 'b']))).toBe(650);
    expect(totalSaving(swaps, new Set(['b']))).toBe(150);
    expect(swapQuantity(2, 1.5)).toBe(3);
    expect(swapQuantity(1, 0)).toBe(1);
  });
});
