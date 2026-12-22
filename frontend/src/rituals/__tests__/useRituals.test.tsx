import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
let mockUser: { id: string } | null = { id: 'u1' };
jest.mock('@/store/useAuthStore', () => {
  const hook = (sel: (s: { user: unknown }) => unknown) => sel({ user: mockUser });
  (hook as any).getState = () => ({ user: mockUser });
  return { useAuthStore: hook };
});
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: { settings: null }) => unknown) => sel({ settings: null }) }));
let mockItems: unknown[] = [];
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: { items: unknown[] }) => unknown) => sel({ items: mockItems }) }));
jest.mock('@/services/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ gte: async () => ({ data: [], error: null }) }) }) }) },
}));
const mockFetchRescued = jest.fn(async (_userId: string, _since: string): Promise<number | null> => 1);
jest.mock('@/rescue/outcomes', () => ({ fetchRescuedCount: (userId: string, since: string) => mockFetchRescued(userId, since) }));
let mockRoute = 'Home';
const mockListeners: (() => void)[] = [];
jest.mock('@/navigation/navigationRef', () => ({
  navigationRef: {
    isReady: () => true,
    getCurrentRoute: () => ({ name: mockRoute }),
    addListener: (_: string, fn: () => void) => {
      mockListeners.push(fn);
      return () => mockListeners.splice(mockListeners.indexOf(fn), 1);
    },
  },
}));

import { useRituals } from '../useRituals';
import { useRitualsStore } from '../useRitualsStore';
import { installRitualTracker } from '../tracker';
import { dayKey } from '@/checkin/checkin';
import type { Rituals } from '../rituals';

let latest: Rituals | null = null;
const Probe = ({ focused }: { focused: boolean }) => {
  latest = useRituals(focused);
  return null;
};
const today = dayKey(new Date());
const navigate = (name: string) => {
  mockRoute = name;
  mockListeners.forEach((fn) => fn());
};

beforeEach(() => {
  mockUser = { id: 'u1' };
  mockItems = [];
  mockFetchRescued.mockClear();
  useRitualsStore.getState().reset();
});

describe('installRitualTracker', () => {
  it('notes Look inside when the Inventory opens, signed in only, once per install', () => {
    const stop = installRitualTracker();
    expect(installRitualTracker()).toBeInstanceOf(Function);
    expect(mockListeners).toHaveLength(1);
    navigate('Recipes');
    expect(useRitualsStore.getState().lookedDay).toBeNull();
    mockUser = null;
    navigate('Inventory');
    expect(useRitualsStore.getState().lookedDay).toBeNull();
    mockUser = { id: 'u1' };
    navigate('Inventory');
    expect(useRitualsStore.getState().lookedDay).toBe(today);
    stop();
    expect(mockListeners).toHaveLength(0);
  });
});

describe('useRituals', () => {
  it('reads today’s Rescue outcomes from local midnight on focus, and nothing out of focus', async () => {
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused={false} />);
    });
    expect(mockFetchRescued).not.toHaveBeenCalled();
    expect(latest?.rescue).toBe('nothing');
    mockItems = [{ id: 'm', name: 'milk', quantity: 1, location: 'fridge', expiration_date: today }];
    await act(async () => {
      r.update(<Probe focused />);
    });
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    expect(mockFetchRescued).toHaveBeenCalledWith('u1', midnight.toISOString());
    expect(latest?.rescue).toBe('rescued');
    expect(latest?.endsToday?.name).toBe('milk');
    act(() => useRitualsStore.getState().markLooked(today));
    expect(latest?.look).toBe(true);
    expect(latest?.done).toBe(2);
    r.unmount();
  });

  it('signed out: no rituals', async () => {
    mockUser = null;
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused />);
    });
    expect(latest).toBeNull();
    r.unmount();
  });
});
