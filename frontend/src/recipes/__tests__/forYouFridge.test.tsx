/**
 * 2 Nov: the Recipes entry card read "0 recipes from your fridge" while the
 * cards above it showed ✓5. The fridge pool was fetched once a day, from the
 * fridge as it was then. A changed fridge now fetches it again, and the card
 * counts with the same helper as the QuickFridge reveal.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), put: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
const mockFridge: { items: { name: string }[] } = { items: [] };
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel(mockFridge), getProductMergeKey: () => '' }));
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => true }));

import { cookableFromPool, resetForYouCache, useFridgeCookable, type ForYouItem } from '../rotation';
import { revealFromPool } from '@/onboarding/quickFridge';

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
const pool = [row('omelette', ['Eggs', 'Milk', 'Butter']), row('salad', ['Tomatoes', 'Onions', 'Basil']), row('stew', ['Beef', 'Rice', 'Peas', 'Corn'])];
const answer = (fridge_pool: ForYouItem[]) => ({ success: true, data: { items: [], date: '2026-11-02', fridge_pool } });

const flush = () => act(async () => {});

function renderHook<T>(hook: () => T): { result: { readonly current: T }; rerender: () => void } {
  const box: { value: T } = { value: undefined as unknown as T };
  const Probe: React.FC = () => {
    box.value = hook();
    return null;
  };
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(React.createElement(Probe));
  });
  return {
    result: {
      get current() {
        return box.value;
      },
    },
    rerender: () => act(() => tree.update(React.createElement(Probe))),
  };
}

beforeEach(() => {
  mockGet.mockReset();
  resetForYouCache();
  mockFridge.items = [];
});

describe('"N recipes from your fridge"', () => {
  it('fetches the pool again when the fridge changes, keeping the last answer on screen meanwhile', async () => {
    mockGet.mockResolvedValueOnce(answer([]));
    const { result, rerender } = renderHook(() => useFridgeCookable(true, []));
    await flush();
    expect(result.current.items).toHaveLength(0);

    let resolve!: (v: unknown) => void;
    mockGet.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    mockFridge.items = [{ name: 'Eggs' }, { name: 'Milk' }, { name: 'Tomatoes' }, { name: 'Onions' }];
    rerender();
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');

    await act(async () => resolve(answer(pool)));
    expect(result.current.items.map((i) => i.id)).toEqual(['omelette', 'salad']);
  });

  it('does not fetch again for the same fridge in another order or case', async () => {
    mockGet.mockResolvedValue(answer(pool));
    mockFridge.items = [{ name: 'Eggs' }, { name: 'Milk' }];
    const { rerender } = renderHook(() => useFridgeCookable(true, []));
    await flush();
    mockFridge.items = [{ name: 'milk' }, { name: 'Eggs' }];
    rerender();
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('keeps the answer when a refetch for a changed fridge fails', async () => {
    mockGet.mockResolvedValueOnce(answer(pool)).mockResolvedValueOnce({ success: false, code: 'NETWORK' });
    mockFridge.items = [{ name: 'Eggs' }, { name: 'Milk' }];
    const { result, rerender } = renderHook(() => useFridgeCookable(true, []));
    await flush();
    mockFridge.items = [{ name: 'Eggs' }, { name: 'Milk' }, { name: 'Butter' }];
    rerender();
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');
    expect(result.current.items.map((i) => i.id)).toEqual(['omelette']);
  });

  it('scores the pool against the names the screen passes, the ones its cards match with', async () => {
    mockGet.mockResolvedValue(answer(pool));
    mockFridge.items = [{ name: 'Eggs' }];
    const cardNames = ['Eggs', 'Tomatoes', 'Onions'];
    const { result } = renderHook(() => useFridgeCookable(true, [], cardNames));
    await flush();
    expect(result.current.items.map((i) => i.id)).toEqual(['omelette', 'salad']);
  });

  it('counts exactly what the QuickFridge reveal counts', () => {
    const fridge = ['Eggs', 'Tomatoes', 'Onions'];
    expect(revealFromPool(pool, fridge).count).toBe(cookableFromPool(pool, fridge).length);
  });
});
