/**
 * Startup prefetch: a signed-in user's shopping lists load with the fridge, so
 * the Home Shopping widget does not say "empty" before the Shopping tab is opened.
 */

const mockFetchLists = jest.fn(async () => undefined);
const mockFetchItems = jest.fn(async () => undefined);
const mockAuth: { user: { id: string; email?: string; user_metadata?: object } | null } = { user: { id: 'u1' } };

jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => mockAuth } }));
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: { getState: () => ({ fetchLists: mockFetchLists }) } }));
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: { getState: () => ({ fetchItems: mockFetchItems }) } }));
jest.mock('@/store/useRecipeStore', () => ({ useRecipeStore: { getState: () => ({ fetchRecipes: jest.fn(async () => undefined) }) } }));
jest.mock('@/store/useUserStore', () => ({
  useUserStore: { getState: () => ({ fetchProfile: jest.fn(async () => undefined), fetchSettings: jest.fn(async () => undefined) }) },
}));

import { prefetchCommonData, resetPrefetchStatus } from '../prefetch';

describe('prefetchCommonData', () => {
  beforeEach(() => {
    resetPrefetchStatus();
    mockFetchLists.mockClear();
    mockFetchItems.mockClear();
  });

  it('loads the shopping lists with the fridge for a signed-in user, once', async () => {
    mockAuth.user = { id: 'u1' };
    await prefetchCommonData();
    await prefetchCommonData();
    expect(mockFetchItems).toHaveBeenCalledWith('u1', { maxAgeMs: 30_000 });
    expect(mockFetchLists).toHaveBeenCalledTimes(1);
    expect(mockFetchLists).toHaveBeenCalledWith('u1');
  });

  it('loads nothing while signed out', async () => {
    mockAuth.user = null;
    await prefetchCommonData();
    expect(mockFetchLists).not.toHaveBeenCalled();
  });
});
