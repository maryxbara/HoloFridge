/**
 * The plan page on Home for an account on Free on the third and seventh local
 * calendar day after setup only, at most once on each: per account, only once
 * the plan has come from the server in this app session, and never while a
 * first-run step is pending.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
let mockFocused = true;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, isFocused: () => mockFocused }),
  useIsFocused: () => mockFocused,
}));
// Built inside the factory: the onboarding store reads storage while it is imported.
jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    mem,
    zustandStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    },
  };
});
jest.mock('@/store/useAuthStore', () => {
  const { create } = require('zustand');
  return { useAuthStore: create(() => ({ user: null as { id: string; created_at?: string } | null })) };
});
jest.mock('@/store/useSubscriptionStore', () => {
  const { create } = require('zustand');
  return { useSubscriptionStore: create(() => ({ planId: 'free', lastFetchedAt: null as number | null })) };
});

import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useOnboardingStore } from '../useOnboardingStore';
import {
  calendarDaysSince,
  dailyPaywallDecision,
  dailyPaywallKey,
  localDay,
  useDailyPaywall,
  type DailyPaywallInputs,
} from '../useDailyPaywall';

const mockMem: Map<string, string> = (jest.requireMock('@/utils/storage') as { mem: Map<string, string> }).mem;

const DAY = 24 * 60 * 60 * 1000;
const TODAY = '2099-10-29';
const READY: DailyPaywallInputs = {
  userId: 'u1',
  planFetched: true,
  planId: 'free',
  onboardingHydrated: true,
  firstRunPending: false,
  // Late evening, so a 24-hour count would still say day 2.
  onboardedAt: new Date(2099, 9, 26, 23, 30).getTime(),
  today: TODAY,
};

describe('localDay', () => {
  it('is the local calendar day, zero-padded', () => {
    expect(localDay(new Date(2099, 0, 5, 23, 59))).toBe('2099-01-05');
    expect(localDay(new Date(2099, 9, 29, 0, 1))).toBe('2099-10-29');
  });
});

describe('calendarDaysSince', () => {
  it('counts local calendar days, not 24-hour spans', () => {
    expect(calendarDaysSince(new Date(2099, 9, 29, 0, 1).getTime(), TODAY)).toBe(0);
    expect(calendarDaysSince(new Date(2099, 9, 28, 23, 59).getTime(), TODAY)).toBe(1);
    expect(calendarDaysSince(new Date(2099, 9, 22, 6).getTime(), TODAY)).toBe(7);
  });

  it('is not thrown off by a daylight-saving change in between', () => {
    expect(calendarDaysSince(new Date(2099, 2, 25, 12).getTime(), '2099-04-01')).toBe(7);
    expect(calendarDaysSince(new Date(2099, 9, 25, 12).getTime(), '2099-11-01')).toBe(7);
  });
});

describe('dailyPaywallDecision', () => {
  it('is due for a Free account once everything has loaded, on day 3', () => {
    expect(dailyPaywallDecision(READY)).toBe('check');
  });

  it('only on day 3 and day 7 after setup', () => {
    const due = Array.from({ length: 31 }, (_, n) => n).filter((n) =>
      dailyPaywallDecision({ ...READY, onboardedAt: new Date(2099, 9, 29 - n, 9).getTime() }) === 'check',
    );
    expect(due).toEqual([3, 7]);
  });

  it('never without a day to count from', () => {
    expect(dailyPaywallDecision({ ...READY, onboardedAt: null })).toBe('drop');
  });

  it('waits for the account, a fresh plan, stored first-run state and pending first-run steps', () => {
    expect(dailyPaywallDecision({ ...READY, userId: null })).toBe('wait');
    expect(dailyPaywallDecision({ ...READY, planFetched: false })).toBe('wait');
    expect(dailyPaywallDecision({ ...READY, onboardingHydrated: false })).toBe('wait');
    expect(dailyPaywallDecision({ ...READY, firstRunPending: true })).toBe('wait');
  });

  it('never for a paying account, nor on the day setup finished', () => {
    expect(dailyPaywallDecision({ ...READY, planId: 'standard' })).toBe('drop');
    expect(dailyPaywallDecision({ ...READY, planId: 'premium' })).toBe('drop');
    expect(dailyPaywallDecision({ ...READY, onboardedAt: new Date(2099, 9, 29, 8).getTime() })).toBe('drop');
  });
});

describe('useDailyPaywall on Home', () => {
  function Home() {
    useDailyPaywall();
    return null;
  }

  function setUp({ plan = 'free', fetchedAt = Date.now() as number | null } = {}) {
    useOnboardingStore.setState({
      completedAt: Date.now() - 3 * DAY,
      pendingPlan: null,
      pendingFillAction: null,
      softPaywallPending: false,
      wowStage: null,
    });
    useAuthStore.setState({ user: { id: 'u1' } });
    useSubscriptionStore.setState({ planId: plan, lastFetchedAt: fetchedAt });
  }

  const mounted: TestRenderer.ReactTestRenderer[] = [];

  async function mountHome() {
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<Home />); });
    await act(async () => { jest.advanceTimersByTime(500); });
    mounted.push(r);
    return r;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2099, 9, 29, 10));
    mockNavigate.mockClear();
    mockMem.clear();
    mockFocused = true;
  });
  afterEach(() => {
    act(() => { mounted.splice(0).forEach((r) => r.unmount()); });
    jest.useRealTimers();
  });

  it('opens Pricing with source daily on day 3, once', async () => {
    setUp();

    const r = await mountHome();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'daily' });
    expect(mockMem.get(dailyPaywallKey('u1'))).toBe(TODAY);

    act(() => r.unmount());
    await mountHome();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('then not until day 7, once, and never after', async () => {
    setUp();
    const days: number[] = [];
    for (let day = 3; day <= 12; day++) {
      jest.setSystemTime(new Date(2099, 9, 26 + day, 9));
      useSubscriptionStore.setState({ lastFetchedAt: Date.now() });
      for (let visit = 0; visit < 2; visit++) {
        const before = mockNavigate.mock.calls.length;
        const r = await mountHome();
        if (mockNavigate.mock.calls.length > before) days.push(day);
        act(() => r.unmount());
      }
    }
    expect(days).toEqual([3, 7]);
  });

  it('counts from the account\'s creation when this phone never ran setup', async () => {
    setUp();
    useOnboardingStore.setState({ completedAt: null });
    useAuthStore.setState({ user: { id: 'u1', created_at: new Date(2099, 9, 22, 18).toISOString() } });

    await mountHome();

    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'daily' });
  });

  it('not on a day between', async () => {
    setUp();
    useOnboardingStore.setState({ completedAt: Date.now() - 5 * DAY });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockMem.has(dailyPaywallKey('u1'))).toBe(false);
  });

  it('is kept per account', async () => {
    setUp();
    mockMem.set(dailyPaywallKey('someone-else'), TODAY);

    await mountHome();

    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'daily' });
  });

  it('a paying account never sees it', async () => {
    setUp({ plan: 'premium' });
    await mountHome();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('waits for this session\'s plan, not the one kept on the phone', async () => {
    setUp({ fetchedAt: 1 });

    await mountHome();
    expect(mockNavigate).not.toHaveBeenCalled();

    await act(async () => { useSubscriptionStore.setState({ lastFetchedAt: Date.now() }); });
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', { source: 'daily' });
  });

  it('not on the day setup finished', async () => {
    setUp();
    useOnboardingStore.setState({ completedAt: Date.now() - 60 * 60 * 1000 });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('not while a first-run offer is still to come', async () => {
    setUp();
    useOnboardingStore.setState({ softPaywallPending: true });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockMem.has(dailyPaywallKey('u1'))).toBe(false);
  });

  it('not while Home is out of focus', async () => {
    setUp();
    mockFocused = false;

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockMem.has(dailyPaywallKey('u1'))).toBe(false);
  });
});
