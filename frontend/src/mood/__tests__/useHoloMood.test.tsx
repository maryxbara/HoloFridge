import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/store/useAuthStore', () => {
  const state = { user: { id: 'u1' } };
  const hook = (sel: (s: typeof state) => unknown) => sel(state);
  (hook as any).getState = () => state;
  return { useAuthStore: hook };
});
jest.mock('@/store/useUserStore', () => ({ useUserStore: (sel: (s: { settings: null }) => unknown) => sel({ settings: null }) }));
let mockItems: unknown[] = [];
jest.mock('@/store/useInventoryStore', () => ({ useInventoryStore: (sel: (s: { items: unknown[] }) => unknown) => sel({ items: mockItems }) }));
jest.mock('@/services/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ gte: async () => ({ data: [], error: null }) }) }) }) },
}));

import { useHoloMood } from '../useHoloMood';
import { useMoodStore } from '../useMoodStore';
import { useStreakStore, dayKey, addDays } from '@/streak/useStreakStore';
import type { HomeMoodState } from '../holoMood';

let latest: HomeMoodState | null = null;
const Probe = ({ focused, awake = false }: { focused: boolean; awake?: boolean }) => {
  latest = useHoloMood(focused, false, awake);
  return null;
};

// Holo sleeps at night: the tests read the clock at today's 15:00 unless they set an hour.
const atHour = (hour: number) => {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d;
};
const clockAt = (hour: number) =>
  jest.useFakeTimers({ now: atHour(hour), doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask'] });
afterEach(() => jest.useRealTimers());

const today = dayKey(new Date());
const far = (n: number) => ({ id: `i${n}`, name: `rice${n}`, quantity: 1, location: 'pantry', expiration_date: addDays(today, 40) });

beforeEach(() => {
  clockAt(15);
  mockItems = [far(1)];
  useMoodStore.getState().reset();
  useStreakStore.getState().reset();
});

describe('useHoloMood', () => {
  it('sleepy once per gap: on the visit that sees it, gone after leaving Home, not again for the same gap', async () => {
    useStreakStore.setState({ days: [addDays(today, -3), today], lastDay: today, count: 1 });
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused />);
    });
    expect(latest?.mood).toBe('sleepy');
    expect(useMoodStore.getState().sleepyShownFor).toBe(`${addDays(today, -3)}>${today}`);

    await act(async () => r.update(<Probe focused={false} />));
    await act(async () => r.update(<Probe focused />));
    expect(latest?.mood).not.toBe('sleepy');
    act(() => r.unmount());
  });

  it('no sleepy after a two-day gap', async () => {
    useStreakStore.setState({ days: [addDays(today, -2), today], lastDay: today, count: 1 });
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused />);
    });
    expect(latest?.mood).not.toBe('sleepy');
    act(() => r.unmount());
  });

  it('at night he is asleep and a sleepy gap waits for the day, woken or not', async () => {
    clockAt(2);
    useStreakStore.setState({ days: [addDays(today, -3), today], lastDay: today, count: 1 });
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused />);
    });
    expect(latest).toEqual({ mood: 'asleep', line: { key: 'home.mood.asleep', action: 'sheet' } });
    await act(async () => r.update(<Probe focused awake />));
    expect(latest?.mood).toBe('glowing');
    expect(useMoodStore.getState().sleepyShownFor).toBeNull();
    act(() => r.unmount());
  });

  it('an empty fridge has no mood', async () => {
    mockItems = [];
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      r = TestRenderer.create(<Probe focused />);
    });
    expect(latest).toBeNull();
    act(() => r.unmount());
  });
});
