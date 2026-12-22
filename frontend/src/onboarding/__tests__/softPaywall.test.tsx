/**
 * "I'll do it later" on the ready screen → the tap grid, then the plan page,
 * once on Home after sign-in, recorded server-side as 'soft_paywall' in
 * tour_seen_steps. A fill
 * action, a paying account, or an account that has already seen it: never.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
let mockFocused = true;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useIsFocused: () => mockFocused,
}));
const mockPush = jest.fn(async () => {});
jest.mock('@/features/tour/tourPersistence', () => ({
  fetchServerSeenSteps: jest.fn(async () => []),
  pushServerSeenSteps: (...args: unknown[]) => mockPush(...(args as [])),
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
jest.mock('@/store/useAuthStore', () => {
  const { create } = require('zustand');
  return { useAuthStore: create(() => ({ user: null as { id: string } | null })) };
});
jest.mock('@/store/useSubscriptionStore', () => {
  const { create } = require('zustand');
  return { useSubscriptionStore: create(() => ({ planId: 'free', lastFetchedAt: null as number | null })) };
});

import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useTourStore } from '@/features/tour/useTourStore';
import { useOnboardingStore } from '../useOnboardingStore';
import { softPaywallDecision, useSoftPaywall, SOFT_PAYWALL_SEEN_ID, type SoftPaywallInputs } from '../useSoftPaywall';

const READY: SoftPaywallInputs = {
  pending: true,
  userId: 'u1',
  tourUserKey: 'u1',
  tourInitialized: true,
  seenIds: [],
  planFetched: true,
  planId: 'free',
};

describe('softPaywallDecision', () => {
  it('shows for a later-chooser on Free once everything has loaded', () => {
    expect(softPaywallDecision(READY)).toBe('show');
  });

  it('waits until the seen set and the plan have come from the server for this account', () => {
    expect(softPaywallDecision({ ...READY, tourInitialized: false })).toBe('wait');
    expect(softPaywallDecision({ ...READY, tourUserKey: 'someone-else' })).toBe('wait');
    expect(softPaywallDecision({ ...READY, planFetched: false })).toBe('wait');
    expect(softPaywallDecision({ ...READY, userId: null })).toBe('wait');
  });

  it('never for a paying account, one that has seen it, or a user who did not choose later', () => {
    expect(softPaywallDecision({ ...READY, planId: 'premium' })).toBe('drop');
    expect(softPaywallDecision({ ...READY, planId: 'standard' })).toBe('drop');
    expect(softPaywallDecision({ ...READY, seenIds: [SOFT_PAYWALL_SEEN_ID] })).toBe('drop');
    expect(softPaywallDecision({ ...READY, pending: false })).toBe('drop');
  });
});

describe('onboarding store', () => {
  it('"I\'ll do it later" sets the flag; a fill action does not', () => {
    useOnboardingStore.getState().complete(null);
    expect(useOnboardingStore.getState().softPaywallPending).toBe(true);
    useOnboardingStore.getState().complete('receipt');
    expect(useOnboardingStore.getState().softPaywallPending).toBe(false);
  });
});

describe('useSoftPaywall on Home', () => {
  function Home() {
    useSoftPaywall();
    return null;
  }

  function setUp({ plan = 'free', seen = [] as string[], later = true } = {}) {
    useOnboardingStore.setState({ softPaywallPending: later });
    useAuthStore.setState({ user: { id: 'u1' } });
    useTourStore.setState({ userKey: 'u1', initialized: true, seenStepIds: seen });
    useSubscriptionStore.setState({ planId: plan, lastFetchedAt: Date.now() });
  }

  async function mountHome() {
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<Home />); });
    await act(async () => { jest.advanceTimersByTime(500); });
    return r;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    mockNavigate.mockClear();
    mockPush.mockClear();
    mockFocused = true;
  });
  afterEach(() => jest.useRealTimers());

  it('opens the tap grid once, in front of post_login_soft, and records it server-side', async () => {
    setUp();

    const r = await mountHome();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('QuickFridge', { then: 'post_login_soft' });
    expect(useOnboardingStore.getState().wowStage).toBe('quick');
    expect(useTourStore.getState().seenStepIds).toContain(SOFT_PAYWALL_SEEN_ID);
    expect(mockPush).toHaveBeenCalledWith('u1', expect.arrayContaining([SOFT_PAYWALL_SEEN_ID]));
    expect(useOnboardingStore.getState().softPaywallPending).toBe(false);

    act(() => r.unmount());
    await mountHome();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('a paying account never sees it, and the flag is dropped', async () => {
    setUp({ plan: 'premium' });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().softPaywallPending).toBe(false);
  });

  it('an account that already saw it (another phone, a reinstall) does not see it again', async () => {
    setUp({ seen: ['home_intro', SOFT_PAYWALL_SEEN_ID] });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('a fill-action user never sees it', async () => {
    setUp({ later: false });

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('waits for the plan to load, then shows', async () => {
    setUp();
    useSubscriptionStore.setState({ lastFetchedAt: null });

    await mountHome();
    expect(mockNavigate).not.toHaveBeenCalled();

    await act(async () => { useSubscriptionStore.setState({ lastFetchedAt: Date.now() }); });
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(mockNavigate).toHaveBeenCalledWith('QuickFridge', { then: 'post_login_soft' });
  });

  it('not while Home is out of focus', async () => {
    setUp();
    mockFocused = false;

    await mountHome();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().softPaywallPending).toBe(true);
  });
});
