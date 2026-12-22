/**
 * "Add to list" under a Holo answer: it writes to the list the user has open
 * (the one Holo read), and a line already open there is not added again.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ colors: { scheme: 'dark', deepTurquoise: '#32C0B5' } }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: Record<string, unknown>) => (options && typeof options === 'object' && 'count' in options ? `${key}:${options.count}` : key) }),
}));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/services/api', () => ({ apiClient: {} }));

const mockAddItem = jest.fn(async () => undefined);
const mockSetCurrentList = jest.fn();
const line = (name: string, is_checked = false) => ({ id: name, name, quantity: 1, unit: 'pcs', is_checked });
let mockStore: Record<string, unknown> = {};
jest.mock('@/store/useShoppingListStore', () => ({ useShoppingListStore: (sel: (s: unknown) => unknown) => sel(mockStore) }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: Object.assign(() => ({ user: null }), { getState: () => ({ user: null }) }) }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: (sel: (s: unknown) => unknown) => sel({ planId: 'premium' }) }));
const mockToast = { loading: jest.fn(() => 'toast'), success: jest.fn(), error: jest.fn() };
jest.mock('@/store/useHoloToastStore', () => ({
  holoToast: {
    loading: (...a: unknown[]) => mockToast.loading(...(a as [])),
    success: (...a: unknown[]) => mockToast.success(...(a as [])),
    error: (...a: unknown[]) => mockToast.error(...(a as [])),
  },
}));

import { useHoloQuickActionRunner, type HoloQuickAction } from '../HoloQuickActions';

let run: ((action: HoloQuickAction) => Promise<void>) | null = null;
function Harness() {
  run = useHoloQuickActionRunner();
  return null;
}

beforeEach(() => {
  mockStore = {
    lists: [
      { id: 'newest', name: 'Newest', items: [] },
      { id: 'open', name: 'Open', items: [line('Milk'), line('Bread', true)] },
    ],
    currentListId: 'open',
    createList: jest.fn(),
    setCurrentList: mockSetCurrentList,
    addItem: mockAddItem,
    fetchLists: jest.fn(),
    fetchListItems: jest.fn(),
  };
  mockAddItem.mockClear();
  mockSetCurrentList.mockClear();
  mockToast.success.mockClear();
});

async function add(items: string[]) {
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<Harness />);
  });
  await act(async () => {
    await run!({ id: 'shopping:add', label: 'Add', run: { kind: 'add_to_shopping', items } });
  });
  act(() => renderer.unmount());
}

describe('Holo "Add to list"', () => {
  it('adds to the open list and skips what is already open on it', async () => {
    await add(['Milk (1 L)', 'Bread', 'Rice (400 g)']);
    expect(mockSetCurrentList).toHaveBeenCalledWith('open');
    // Milk is open on the list; Bread was ticked off, so it is bought again.
    expect(mockAddItem.mock.calls.map((c: any[]) => [c[0], c[1].name])).toEqual([
      ['open', 'Bread'],
      ['open', 'Rice'],
    ]);
    expect(mockToast.success).toHaveBeenCalledWith('holoToast.shopping.added:2', { id: 'toast' });
  });

  it('a second tap adds nothing and says so', async () => {
    await add(['Milk']);
    expect(mockAddItem).not.toHaveBeenCalled();
    expect(mockToast.success).toHaveBeenCalledWith('holoToast.shopping.alreadyOnList', { id: 'toast' });
  });

  it('with no open list it uses the newest', async () => {
    mockStore = { ...mockStore, currentListId: 'gone' };
    await add(['Milk']);
    expect(mockAddItem.mock.calls.map((c: any[]) => c[0])).toEqual(['newest']);
  });
});
