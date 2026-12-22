import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useAuthStore', () => {
  const hook = (sel: (s: { user: unknown }) => unknown) => sel({ user: { id: 'u1' } });
  return { useAuthStore: hook };
});
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: unknown) => unknown) => sel({ settings: { currency: { code: 'EUR' } } }) }));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: (sel: (s: unknown) => unknown) => sel({ items: [{ id: 'i1', name: 'Milk', quantity: 1, unit: 'l', location: 'fridge', expiration_date: '2026-11-04' }] }),
}));
let mockCheckins: unknown[] = [];
jest.mock('@/checkin/useCheckinStore', () => ({
  useCheckinStore: (sel: (s: unknown) => unknown) => sel({ rows: mockCheckins, userId: 'u1', loadedAt: 1, load: mockLoad }),
}));
const mockLoad = jest.fn(async () => undefined);
let mockOutcomes: unknown[] | null = [];
const mockFetch = jest.fn(async (_u: string, _from: Date, _until: Date) => mockOutcomes);
jest.mock('@/rescue/outcomes', () => ({ fetchOutcomesBetween: (u: string, from: Date, until: Date) => mockFetch(u, from, until) }));

import { useWeekRecap } from '../useWeekRecap';
import { useRecapStore } from '../useRecapStore';
import type { WeekRecap } from '../recap';

let latest: WeekRecap | null = null;
const Probe = ({ focused }: { focused: boolean }) => {
  latest = useWeekRecap(focused);
  return null;
};
async function mount(now: Date, focused = true) {
  jest.setSystemTime(now);
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<Probe focused={focused} />);
  });
  return r;
}

beforeEach(() => {
  jest.useFakeTimers();
  latest = null;
  mockCheckins = [{ day: '2026-10-27', outcome: 'cooked' }];
  mockOutcomes = [{ outcome: 'wasted', value: null, currency: null, created_at: '2026-10-28T12:00:00.000Z' }];
  mockFetch.mockClear();
  useRecapStore.getState().reset();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('useWeekRecap', () => {
  it('Monday: last week, from its rows, with the soonest-ending item on a busy week', async () => {
    const r = await mount(new Date(2026, 10, 2, 9));
    expect(mockFetch).toHaveBeenCalledWith('u1', new Date(2026, 9, 26), new Date(2026, 10, 2));
    expect(latest).toMatchObject({ week: { start: '2026-10-26', end: '2026-11-01' }, dinners: 1, stats: { rescued: 0, thrown: 1, kept: null }, line: { key: 'home.recap.line.busy_item', item: 'Milk' } });
    act(() => r.unmount());
  });

  it('appears at Sunday 10:00 while Home stays open, and is gone on Tuesday', async () => {
    const r = await mount(new Date(2026, 10, 1, 9, 30));
    expect(latest).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(30 * 60 * 1000);
    });
    expect(latest?.week).toEqual({ start: '2026-10-26', end: '2026-11-01' });
    await act(async () => {
      jest.advanceTimersByTime(38 * 60 * 60 * 1000);
    });
    expect(latest).toBeNull();
    act(() => r.unmount());
  });

  it('Close hides that week only', async () => {
    useRecapStore.getState().close('2026-10-26');
    const r = await mount(new Date(2026, 10, 2, 9));
    expect(latest).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
    act(() => r.unmount());
    const next = await mount(new Date(2026, 10, 8, 11));
    expect(latest?.week.start).toBe('2026-11-02');
    act(() => next.unmount());
  });

  it('nothing runs out of focus, and a read that fails shows no card', async () => {
    const r = await mount(new Date(2026, 10, 2, 9), false);
    expect(mockFetch).not.toHaveBeenCalled();
    act(() => r.unmount());
    mockOutcomes = null;
    const failed = await mount(new Date(2026, 10, 2, 9));
    expect(latest).toBeNull();
    act(() => failed.unmount());
  });
});
