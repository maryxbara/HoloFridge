/**
 * 13 Oct: one failed `/api/recipes/for-you` (a DNS blip at launch) left the hero
 * card and the Home Recipes widget without a recipe all day. An error is retried
 * once shortly after, again on focus, and on pull-to-refresh.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), put: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [] }), getProductMergeKey: () => '' }));
let mockFocused = true;
jest.mock('@/hooks/useSafeIsFocused', () => ({ useSafeIsFocused: () => mockFocused }));

import { FOR_YOU_RETRY_MS, refreshForYou, resetForYouCache, useForYou } from '../rotation';

const item = { id: 'r1', recipe_key: 'r1', title: 'Soup', image_url: '/soup.jpg', matched: 2, total: 3, missing: [], expiring_used: 0 };
const ok = { success: true, data: { items: [item], date: '2026-10-13', fridge_pool: [] } };
const fail = { success: false, code: 'NETWORK' };

const flush = () => act(async () => {});

/** Minimal renderHook on react-test-renderer: `result.current` is the last hook value. */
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
  jest.useFakeTimers();
  mockGet.mockReset();
  resetForYouCache();
  mockFocused = true;
});
afterEach(() => jest.useRealTimers());

describe('For-you rail after a failed fetch', () => {
  it('retries by itself after FOR_YOU_RETRY_MS and then shows the recipes', async () => {
    mockGet.mockResolvedValueOnce(fail).mockResolvedValueOnce(ok);
    const { result } = renderHook(() => useForYou(true, []));
    await flush();
    expect(result.current.status).toBe('error');
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(FOR_YOU_RETRY_MS);
    });
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('ready');
    expect(result.current.status === 'ready' && result.current.items[0].title).toBe('Soup');
  });

  it('does not loop: a second failure waits for the next focus, which retries at once', async () => {
    mockGet.mockResolvedValue(fail);
    const { result, rerender } = renderHook(() => useForYou(true, []));
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(FOR_YOU_RETRY_MS);
    });
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(2);
    await act(async () => {
      jest.advanceTimersByTime(FOR_YOU_RETRY_MS * 10);
    });
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('error');

    mockFocused = false;
    rerender();
    await flush();
    mockGet.mockResolvedValue(ok);
    mockFocused = true;
    rerender();
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(3);
    expect(result.current.status).toBe('ready');
  });

  it('a ready answer stays cached; pull-to-refresh fetches again', async () => {
    mockGet.mockResolvedValue(ok);
    const { result, rerender } = renderHook(() => useForYou(true, []));
    await flush();
    expect(result.current.status).toBe('ready');
    rerender();
    await flush();
    expect(mockGet).toHaveBeenCalledTimes(1);

    await act(async () => {
      await refreshForYou();
    });
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
