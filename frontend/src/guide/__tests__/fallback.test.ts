/**
 * Holo feels real, Phase 1: with no card waiting, Holo still says one real
 * thing. First match wins: yesterday (rescue, cooked recipe, dinner at home),
 * today's find, the jar, the streak, then the time of day.
 */

const mockFetchRescued = jest.fn();
const mockFetchOutcomes = jest.fn();
jest.mock('@/rescue/outcomes', () => ({ fetchRescuedBetween: (...a: unknown[]) => mockFetchRescued(...a), fetchOutcomesBetween: (...a: unknown[]) => mockFetchOutcomes(...a) }));
const mockEvents = jest.fn();
jest.mock('@/services/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'select', 'eq', 'gte', 'lt']) chain[m] = jest.fn(() => chain);
  chain.order = jest.fn(() => ({ then: (fn: (r: unknown) => unknown) => Promise.resolve(mockEvents()).then(fn) }));
  return { supabase: chain };
});
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: () => null }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: () => null }));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/widgets/data/recipes', () => ({ cachedLocalizedTitle: (id: string, lang: string) => (lang === 'ua' && id === 'r1' ? 'Паста' : null) }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (n: string) => (n === 'Milk' ? 'Молоко' : n) }));
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/features/subscription/entitlements', () => ({ canUseFeature: () => true }));

import { holoFallback, yesterdayKey, type FallbackInput } from '../fallback';
import { fallbackText } from '../copy';
import { runFallbackTarget } from '../navigate';
import { useFallbackData } from '../useHoloFallback';
import { useStreakStore } from '@/streak/useStreakStore';

const at = (h: number) => new Date(2026, 10, 6, h, 0);
const base: FallbackInput = { now: at(15), rescued: [], cooked: [], checkins: [], find: null, jar: { amount: 0, currency: 'UAH' }, streak: 0 };

describe('holoFallback: first match wins', () => {
  it('yesterday\'s rescue comes first, the latest one named and the rest counted', () => {
    const all = { ...base, rescued: [{ name: 'Milk' }, { name: 'Eggs' }, { name: 'Kefir' }], cooked: [{ name: 'Pasta', recipeId: 'r1' }], jar: { amount: 120, currency: 'UAH' }, streak: 5 };
    expect(holoFallback(all)).toEqual({ id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue_more', params: { item: 'Milk', count: 2 }, target: { kind: 'rescue' } });
    expect(holoFallback({ ...all, rescued: [{ name: 'Milk' }] })).toEqual({ id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue', params: { item: 'Milk' }, target: { kind: 'rescue' } });
  });

  it('then the recipe cooked yesterday, which opens that recipe, or only closes without an id', () => {
    expect(holoFallback({ ...base, cooked: [{ name: 'Pasta', recipeId: 'r1' }] })).toMatchObject({ id: 'yesterday_cooked', params: { recipe: 'Pasta' }, target: { kind: 'recipe', recipeId: 'r1' } });
    expect(holoFallback({ ...base, cooked: [{ name: 'Pasta', recipeId: null }] }).target).toBeNull();
    // An event without a name says nothing about the dish; the next line takes over.
    expect(holoFallback({ ...base, cooked: [{ name: ' ', recipeId: 'r1' }] }).id).toBe('afternoon');
  });

  it('then a dinner checked in as cooked at home; eating out or skipping falls through', () => {
    const y = yesterdayKey(base.now);
    expect(y).toBe('2026-11-05');
    expect(holoFallback({ ...base, checkins: [{ day: y, outcome: 'cooked' }] })).toEqual({ id: 'yesterday_home', key: 'guide.fallback.yesterday_home', target: null });
    expect(holoFallback({ ...base, checkins: [{ day: y, outcome: 'ate_out' }] }).id).toBe('afternoon');
    expect(holoFallback({ ...base, checkins: [{ day: '2026-11-06', outcome: 'cooked' }] }).id).toBe('afternoon');
  });

  it('then today\'s find, the jar above zero, two or more days in a row', () => {
    expect(holoFallback({ ...base, find: { tipId: 't1' }, jar: { amount: 50, currency: 'UAH' } })).toMatchObject({ id: 'find', target: { kind: 'find' } });
    expect(holoFallback({ ...base, jar: { amount: 50, currency: 'UAH' }, streak: 3 })).toEqual({ id: 'jar', key: 'guide.fallback.jar', params: { amount: 50, currency: 'UAH' }, target: { kind: 'jar' } });
    expect(holoFallback({ ...base, streak: 3 })).toEqual({ id: 'streak', key: 'guide.fallback.streak', params: { count: 3 }, target: { kind: 'streak' } });
    expect(holoFallback({ ...base, streak: 1 }).id).toBe('afternoon');
  });

  it('data not read yet never blocks the line: the time of day is always there', () => {
    expect(holoFallback({ ...base, rescued: null, cooked: null, checkins: null, jar: null }).id).toBe('afternoon');
  });

  it('time of day: morning 06–12, afternoon 12–18, evening 18–24, night 00–06; never "good morning" at night', () => {
    expect([5, 6, 11, 12, 17, 18, 23, 0].map((h) => holoFallback({ ...base, now: at(h) }).id)).toEqual(['night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night']);
    expect(holoFallback({ ...base, now: at(2) })).toEqual({ id: 'night', key: 'guide.fallback.night', target: null });
    expect(holoFallback({ ...base, now: at(8) })).toEqual({ id: 'morning', key: 'guide.fallback.morning', target: null });
  });
});

describe('fallbackText', () => {
  const t = ((key: string, p?: Record<string, unknown>) => `${key}|${JSON.stringify(p ?? {})}`) as never;

  it('shows the product in the user\'s language, the recipe\'s own title and the money in the user\'s format', () => {
    expect(fallbackText(t, holoFallback({ ...base, rescued: [{ name: 'Milk' }] }), 'ua')).toContain('"item":"Молоко"');
    expect(fallbackText(t, holoFallback({ ...base, cooked: [{ name: 'Pasta', recipeId: 'r1' }] }), 'ua')).toContain('"recipe":"Паста"');
    expect(fallbackText(t, holoFallback({ ...base, cooked: [{ name: 'Pasta', recipeId: 'r1' }] }), 'en')).toContain('"recipe":"Pasta"');
    expect(fallbackText(t, holoFallback({ ...base, jar: { amount: 120, currency: 'UAH' } }), 'ua')).toMatch(/"amount":"[^"]*120/);
  });
});

describe('runFallbackTarget: each line opens its screen', () => {
  const navigation = { navigate: jest.fn(), popTo: jest.fn() };
  beforeEach(() => navigation.navigate.mockClear());

  it('rescue, recipe, jar, streak sheet; the time of day only closes', () => {
    expect(runFallbackTarget({ kind: 'rescue' }, navigation)).toBe(true);
    expect(navigation.navigate).toHaveBeenLastCalledWith('RescueMission');
    runFallbackTarget({ kind: 'recipe', recipeId: 'r1' }, navigation);
    expect(navigation.navigate).toHaveBeenLastCalledWith('RecipeDetail', { recipeId: 'r1' });
    runFallbackTarget({ kind: 'jar' }, navigation);
    expect(navigation.navigate).toHaveBeenLastCalledWith('HolosJar');
    expect(useStreakStore.getState().sheetOpen).toBe(false);
    runFallbackTarget({ kind: 'streak' }, navigation);
    expect(useStreakStore.getState().sheetOpen).toBe(true);
    expect(navigation.popTo).toHaveBeenLastCalledWith('Main', { screen: 'Home' });
    navigation.navigate.mockClear();
    expect(runFallbackTarget(null, navigation)).toBe(false);
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});

describe('useFallbackData', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));
  beforeEach(() => {
    mockFetchRescued.mockReset();
    mockFetchOutcomes.mockReset();
    mockEvents.mockReset();
    useFallbackData.setState({ key: null, yesterday: null, jarKept: null, jarCurrency: null, jarAt: 0 });
  });

  it('reads yesterday once per account and day, and the month\'s kept value in the user\'s currency', async () => {
    const now = new Date(2026, 10, 6, 9, 0);
    mockFetchRescued.mockResolvedValue([{ name: 'Milk', at: 'x' }]);
    mockEvents.mockReturnValue({ data: [{ recipe_id: 'r1', recipe_name: 'Pasta' }], error: null });
    mockFetchOutcomes.mockResolvedValue([{ outcome: 'rescued_cooked', value: 40, currency: 'UAH', created_at: 'x' }, { outcome: 'used', value: 9, currency: 'EUR', created_at: 'x' }]);
    useFallbackData.getState().refresh('u1', 'UAH', now);
    await flush();
    const [, from, until] = mockFetchRescued.mock.calls[0];
    expect([from, until]).toEqual([new Date(2026, 10, 5), new Date(2026, 10, 6)]);
    expect(useFallbackData.getState()).toMatchObject({ key: 'u1|2026-11-06', yesterday: { rescued: [{ name: 'Milk' }], cooked: [{ name: 'Pasta', recipeId: 'r1' }] }, jarKept: 40, jarCurrency: 'UAH' });
    useFallbackData.getState().refresh('u1', 'UAH', now);
    await flush();
    expect(mockFetchRescued).toHaveBeenCalledTimes(1);
    expect(mockFetchOutcomes).toHaveBeenCalledTimes(1);
  });

  it('a failed read is not kept: the next open tries again', async () => {
    const now = new Date(2026, 10, 6, 9, 0);
    mockFetchRescued.mockResolvedValueOnce(null).mockResolvedValue([]);
    mockEvents.mockReturnValue({ data: [], error: null });
    mockFetchOutcomes.mockResolvedValue([]);
    useFallbackData.getState().refresh('u1', 'UAH', now);
    await flush();
    expect(useFallbackData.getState().yesterday).toBeNull();
    useFallbackData.getState().refresh('u1', 'UAH', now);
    await flush();
    expect(mockFetchRescued).toHaveBeenCalledTimes(2);
    expect(useFallbackData.getState().yesterday).toEqual({ rescued: [], cooked: [] });
  });
});
