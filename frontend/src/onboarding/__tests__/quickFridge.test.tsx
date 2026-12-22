/**
 * "What's in your fridge?" (QuickFridgeScreen): tapped products become the
 * same inventory rows manual add saves, never twice; the reveal counts the
 * For-you fridge pool the way the Recipes entry card does; the first run puts
 * the grid in front of the plan page, which follows the reveal.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), replace: jest.fn(), dispatch: jest.fn(), popTo: jest.fn() };
let mockFocused = true;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useIsFocused: () => mockFocused,
  CommonActions: { reset: (state: unknown) => ({ type: 'RESET', payload: state }) },
}));
jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    zustandStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    },
  };
});
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args), post: jest.fn(), put: jest.fn() } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));
const mockPush = jest.fn(async () => {});
jest.mock('@/features/tour/tourPersistence', () => ({
  fetchServerSeenSteps: jest.fn(async () => []),
  pushServerSeenSteps: (...args: unknown[]) => mockPush(...(args as [])),
}));
jest.mock('@/store/useAuthStore', () => {
  const { create } = require('zustand');
  return {
    useAuthStore: create(() => ({
      user: { id: 'u1' } as { id: string } | null,
      session: { access_token: 'tok' } as { access_token: string } | null,
    })),
  };
});
jest.mock('@/store/useSubscriptionStore', () => {
  const { create } = require('zustand');
  return { useSubscriptionStore: create(() => ({ planId: 'free', lastFetchedAt: Date.now() as number | null })) };
});

import { INVENTORY_CATEGORIES } from '@/config/constants';
import { InventoryLimitError } from '@/features/subscription/inventoryLimit';
import { useTourStore } from '@/features/tour/useTourStore';
import type { ForYouItem } from '@/recipes/rotation';
import { useOnboardingStore } from '../useOnboardingStore';
import { SOFT_PAYWALL_SEEN_ID } from '../useSoftPaywall';
import { leaveQuickFridge, openQuickFridge, useWowReturn } from '../wow';
import {
  QUICK_FRIDGE_IDS,
  createQuickFridgeSaver,
  loadQuickFridgeReveal,
  quickFridgeCardVisible,
  quickFridgeProducts,
  revealFromPool,
  toQuickFridgeItem,
  type QuickFridgeAdd,
} from '../quickFridge';

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  useOnboardingStore.setState({ wowStage: null, wowRecipe: false, softPaywallPending: false });
  useTourStore.setState({ userKey: 'u1', initialized: true, seenStepIds: [] });
});

describe('the grid', () => {
  it('is the 24 everyday products from the manual-add catalog, named through i18n', () => {
    const products = quickFridgeProducts();
    expect(products.map((p) => p.id)).toEqual([...QUICK_FRIDGE_IDS]);
    expect(products).toHaveLength(24);
    for (const p of products) expect(p.nameKey).toMatch(/^products\./);
  });

  it('saves a tapped product the way manual add does: 1 pcs, catalog category and location, expiry left to the store', () => {
    const milk = quickFridgeProducts().find((p) => p.id === 'milk')!;
    expect(toQuickFridgeItem(milk)).toMatchObject({
      name: 'Milk',
      category: INVENTORY_CATEGORIES.DAIRY_EGGS,
      location: 'fridge',
      quantity: 1,
      unit: 'pcs',
      is_open: false,
      expiration_date: null,
      price_per_unit: null,
      nutrition_source: null,
    });
    expect(typeof toQuickFridgeItem(milk).emoji).toBe('string');
  });
});

describe('saving', () => {
  const ok: QuickFridgeAdd = async (item) => ({ item: { id: item.name } as any, merged: false, justAdded: {} as any });

  it('sends each selected product once, in grid order, with the storage rules placing it', async () => {
    const add = jest.fn(ok);
    const save = createQuickFridgeSaver(add);

    const result = await save(['eggs', 'milk']);

    expect(add.mock.calls.map(([item]) => item.name)).toEqual(['Eggs', 'Milk']);
    expect(add.mock.calls[0][1]).toEqual({ locationSource: 'auto' });
    expect(result).toEqual({ savedIds: ['eggs', 'milk'], limitError: null });
  });

  it('a double tap never adds twice: the second call shares the first, later calls add nothing', async () => {
    const add = jest.fn(ok);
    const save = createQuickFridgeSaver(add);

    const [a, b] = await Promise.all([save(['eggs', 'milk']), save(['eggs', 'milk'])]);
    await save(['eggs', 'milk', 'butter']);

    expect(add).toHaveBeenCalledTimes(2);
    expect(a).toBe(b);
  });

  it('stops at the plan limit, and a retry sends only what was not saved', async () => {
    let allow = 1;
    const add = jest.fn<ReturnType<QuickFridgeAdd>, Parameters<QuickFridgeAdd>>(async (item, opts) => {
      if (allow-- <= 0) throw new InventoryLimitError(50, 'standard');
      return ok(item, opts);
    });
    const save = createQuickFridgeSaver(add);

    const first = await save(['eggs', 'milk', 'butter']);
    expect(first.savedIds).toEqual(['eggs']);
    expect(first.limitError).toBeInstanceOf(InventoryLimitError);

    allow = 10;
    const second = await save(['eggs', 'milk', 'butter']);
    expect(second).toEqual({ savedIds: ['eggs', 'milk', 'butter'], limitError: null });
    expect(add.mock.calls.map(([item]) => item.name)).toEqual(['Eggs', 'Milk', 'Milk', 'Butter']);
  });

  it('a failed save can be retried without re-adding the products that made it', async () => {
    let fail = true;
    const add = jest.fn<ReturnType<QuickFridgeAdd>, Parameters<QuickFridgeAdd>>(async (item, opts) => {
      if (item.name === 'Milk' && fail) throw new Error('offline');
      return ok(item, opts);
    });
    const save = createQuickFridgeSaver(add);

    await expect(save(['eggs', 'milk'])).rejects.toThrow('offline');
    fail = false;
    await save(['eggs', 'milk']);

    expect(add.mock.calls.map(([item]) => item.name)).toEqual(['Eggs', 'Milk', 'Milk']);
  });
});

describe('the reveal', () => {
  const row = (id: string, ingredient_names: string[]): ForYouItem => ({
    id,
    recipe_key: id,
    title: id,
    image_url: null,
    cuisine: null,
    minutes: null,
    kcal_per_serving: null,
    matched: 0,
    total: 0,
    expiring_used: 0,
    missing: [],
    ingredient_names,
  });
  const fridge = ['Eggs', 'Milk', 'Butter', 'Tomatoes', 'Onions'];
  const pool = [
    row('two-short', ['Eggs', 'Milk', 'Spinach', 'Feta']),
    row('complete', ['Eggs', 'Milk', 'Butter']),
    row('too-far', ['Beef', 'Rice', 'Peas', 'Corn']),
    row('one-short', ['Tomatoes', 'Onions', 'Basil']),
    row('complete-2', ['Tomatoes', 'Eggs']),
  ];

  it('counts the pool rows within two ingredients, re-scored against the fridge, and shows the three most complete', () => {
    const reveal = revealFromPool(pool, fridge);
    expect(reveal.count).toBe(4);
    expect(reveal.recipes.map((r) => r.id)).toEqual(['complete', 'complete-2', 'one-short']);
  });

  it('is 0 when nothing fits', () => {
    expect(revealFromPool([row('too-far', ['Beef', 'Rice', 'Peas', 'Corn'])], fridge)).toEqual({ count: 0, recipes: [] });
  });

  it('reads the For-you fridge pool, and a failed read is a calm 0', async () => {
    mockGet.mockResolvedValueOnce({ success: true, data: { items: [], date: '2026-11-02', fridge_pool: pool } });
    const reveal = await loadQuickFridgeReveal(fridge, [], 'en');
    expect(mockGet.mock.calls[0][0]).toMatch(/^\/api\/recipes\/for-you\?/);
    expect(reveal.count).toBe(4);

    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await loadQuickFridgeReveal(fridge, [], 'en')).toEqual({ count: 0, recipes: [] });
  });
});

describe("Home's empty-fridge card", () => {
  const base = { userId: 'u1', loadedFor: 'u1', ownCount: 0, familyCount: 0 };

  it('shows for an empty fridge that has loaded for this account', () => {
    expect(quickFridgeCardVisible(base)).toBe(true);
  });

  it('not before the load, after another account loaded, with products, or with family products shown', () => {
    expect(quickFridgeCardVisible({ ...base, loadedFor: null })).toBe(false);
    expect(quickFridgeCardVisible({ ...base, loadedFor: 'someone-else' })).toBe(false);
    expect(quickFridgeCardVisible({ ...base, userId: null })).toBe(false);
    expect(quickFridgeCardVisible({ ...base, ownCount: 1 })).toBe(false);
    expect(quickFridgeCardVisible({ ...base, familyCount: 3 })).toBe(false);
  });
});

describe('first run: the grid stands in front of the plan page', () => {
  it('opening it marks the run, so the plan page is not lost', () => {
    openQuickFridge(mockNav, 'post_wow', 'replace');
    expect(mockNav.replace).toHaveBeenCalledWith('QuickFridge', { then: 'post_wow' });
    expect(useOnboardingStore.getState().wowStage).toBe('quick');
  });

  it('"See recipes" goes to the Recipes tab, then post_wow on top, and ends the run', () => {
    useOnboardingStore.setState({ wowStage: 'quick', softPaywallPending: true });

    leaveQuickFridge(mockNav, 'Recipes', 'post_wow');

    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes' });
    expect(mockNav.navigate).toHaveBeenCalledWith('Pricing', { source: 'post_wow' });
    expect(mockNav.popTo.mock.invocationCallOrder[0]).toBeLessThan(mockNav.navigate.mock.invocationCallOrder[0]);
    expect(useOnboardingStore.getState().wowStage).toBeNull();
    expect(useTourStore.getState().seenStepIds).toContain(SOFT_PAYWALL_SEEN_ID);
  });

  it('"I\'ll do it later": Home, then post_login_soft', () => {
    useOnboardingStore.setState({ wowStage: 'quick' });

    leaveQuickFridge(mockNav, 'Home', 'post_login_soft');

    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Home' });
    expect(mockNav.navigate).toHaveBeenCalledWith('Pricing', { source: 'post_login_soft' });
    expect(useOnboardingStore.getState().wowStage).toBeNull();
  });

  it("from Home's card there is no plan page", () => {
    leaveQuickFridge(mockNav, 'Recipes');
    expect(mockNav.popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes' });
    expect(mockNav.navigate).not.toHaveBeenCalled();
  });

  it('backing out of the grid to Home still ends on post_wow', async () => {
    jest.useFakeTimers();
    function Home() {
      useWowReturn();
      return null;
    }
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<Home />); });
    useOnboardingStore.setState({ wowStage: 'quick' });

    mockFocused = false;
    await act(async () => { r.update(<Home />); });
    mockFocused = true;
    await act(async () => { r.update(<Home />); });
    await act(async () => { jest.advanceTimersByTime(500); });
    jest.useRealTimers();

    expect(mockNav.navigate).toHaveBeenCalledWith('Pricing', { source: 'post_wow' });
  });
});
