/**
 * "Scan your fridge" first run (onboarding/wow.ts): after sign-in, AI consent
 * if needed → the welcome scan → items saved → the welcome recipe → Pricing
 * 'post_wow' once back on Home. Declining consent opens the tap grid, with
 * 'post_wow' after its reveal; an account the allowance does not cover goes
 * straight to 'post_wow'; Premium scans as usual. Whoever has seen 'post_wow'
 * never gets 'post_login_soft'.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNav = { navigate: jest.fn(), replace: jest.fn(), dispatch: jest.fn() };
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
jest.mock('@/services/api', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
const mockGenerate = jest.fn();
jest.mock('@/services/holoRecipeGenerator', () => ({
  generateHoloRecipeFromIngredients: (...args: unknown[]) => mockGenerate(...args),
}));
const mockRecipeStore = { setHoloRecipeIngredients: jest.fn(), setHoloRecipeUnusedProducts: jest.fn(), setCurrentRecipe: jest.fn() };
jest.mock('@/store/useRecipeStore', () => ({ useRecipeStore: { getState: () => mockRecipeStore } }));
jest.mock('@/store/useUserStore', () => ({
  useUserStore: { getState: () => ({ updateSettings: jest.fn(), saveSettings: jest.fn() }) },
}));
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

import { useTourStore } from '@/features/tour/useTourStore';
import { useOnboardingStore } from '../useOnboardingStore';
import { useOnboardingHandoff } from '../useOnboardingHandoff';
import { softPaywallDecision, SOFT_PAYWALL_SEEN_ID } from '../useSoftPaywall';
import { continueWowAfterConsent, finishWowScan, openPostWow, startWow, useWowReturn } from '../wow';

const POST_WOW = ['Pricing', { source: 'post_wow' }];
const SCAN = ['Scan', { mode: 'multi' }];

function entitlements({ tier = 'free', consent = true, scan = true, recipe = true } = {}) {
  return { success: true, data: { tier, consent: { ai: { accepted: consent } }, welcome: { scan, recipe } } };
}

/** What a `navigation.dispatch(fn)` did to a stack of Home → Scan → results. */
function lastReset() {
  const call = mockNav.dispatch.mock.calls.at(-1);
  if (!call) return null;
  const state = { routes: [{ key: 'main', name: 'Main' }, { key: 's', name: 'Scan' }, { key: 'm', name: 'MultiScanResults' }], index: 2 };
  const action = call[0](state);
  return { names: action.payload.routes.map((r: any) => r.name), top: action.payload.routes[action.payload.index] };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  useOnboardingStore.setState({ wowStage: null, wowRecipe: false, softPaywallPending: false, pendingFillAction: null, pendingPlan: null, completedAt: null });
  useTourStore.setState({ userKey: 'u1', initialized: true, seenStepIds: [] });
});

describe('after sign-in, from "Scan your fridge"', () => {
  it('Home opens the scan for a new account with consent, with the recipe still to come', async () => {
    jest.useFakeTimers();
    mockGet.mockResolvedValue(entitlements());
    useOnboardingStore.getState().complete('fridge');
    function Home() {
      useOnboardingHandoff();
      return null;
    }

    await act(async () => { TestRenderer.create(<Home />); });
    await act(async () => { jest.advanceTimersByTime(500); });
    jest.useRealTimers();

    expect(mockGet).toHaveBeenCalledWith('/api/me/entitlements', 'tok', false);
    expect(mockNav.navigate).toHaveBeenCalledWith(...SCAN);
    expect(useOnboardingStore.getState()).toMatchObject({ wowStage: 'scan', wowRecipe: true, pendingFillAction: null });
  });

  it('asks for AI consent first when it is not given', async () => {
    mockGet.mockResolvedValue(entitlements({ consent: false }));

    await startWow(mockNav, 'tok');

    expect(mockNav.navigate).toHaveBeenCalledWith('AIConsent', { then: 'wow' });
    expect(useOnboardingStore.getState().wowStage).toBe('consent');
  });

  it('an existing account (no welcome allowance) goes straight to post_wow', async () => {
    mockGet.mockResolvedValue(entitlements({ scan: false, recipe: false }));

    await startWow(mockNav, 'tok');

    expect(mockNav.navigate).toHaveBeenCalledWith(...POST_WOW);
    expect(mockNav.navigate).not.toHaveBeenCalledWith(...SCAN);
    expect(useOnboardingStore.getState().wowStage).toBeNull();
  });

  it('an account that could not be read is not given a scan', async () => {
    mockGet.mockRejectedValue(new Error('offline'));

    await startWow(mockNav, 'tok');

    expect(mockNav.navigate).toHaveBeenCalledWith(...POST_WOW);
  });

  it('Premium scans as usual and is shown no plan page', async () => {
    mockGet.mockResolvedValue(entitlements({ tier: 'premium', scan: false, recipe: false }));

    await startWow(mockNav, 'tok');

    expect(mockNav.navigate).toHaveBeenCalledWith(...SCAN);
    expect(mockNav.navigate).toHaveBeenCalledTimes(1);
    expect(useOnboardingStore.getState().wowStage).toBeNull();
  });
});

describe('the consent answer', () => {
  it('declining opens the tap grid in place of the consent screen; post_wow waits for its reveal', () => {
    useOnboardingStore.getState().setWow('consent', true);

    continueWowAfterConsent(mockNav, false);

    expect(mockNav.replace).toHaveBeenCalledWith('QuickFridge', { then: 'post_wow' });
    expect(mockNav.replace).not.toHaveBeenCalledWith(...SCAN);
    expect(mockNav.replace).not.toHaveBeenCalledWith(...POST_WOW);
    expect(mockNav.navigate).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().wowStage).toBe('quick');
  });

  it('allowing continues to the scan', () => {
    useOnboardingStore.getState().setWow('consent', true);

    continueWowAfterConsent(mockNav, true);

    expect(mockNav.replace).toHaveBeenCalledWith(...SCAN);
    expect(useOnboardingStore.getState().wowStage).toBe('scan');
  });
});

describe('items saved → the welcome recipe', () => {
  it('makes the recipe from the saved products on the allowance and opens it over Home', async () => {
    useOnboardingStore.getState().setWow('scan', true);
    mockGenerate.mockResolvedValue({ recipe: { id: 'holo_1' }, unusedProducts: [] });

    await finishWowScan(mockNav, ['Eggs', ' Spinach ']);

    expect(mockGenerate).toHaveBeenCalledWith(['Eggs', 'Spinach'], { welcome: true });
    expect(mockRecipeStore.setCurrentRecipe).toHaveBeenCalledWith({ id: 'holo_1' });
    expect(lastReset()).toEqual({
      names: ['Main', 'RecipeDetail'],
      top: expect.objectContaining({ name: 'RecipeDetail', params: { recipeId: 'holo_1', source: 'holoHome' } }),
    });
    // The plan page waits until the recipe is closed.
    expect(mockNav.navigate).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().wowStage).toBe('paywall');
  });

  it('a recipe that could not be made opens post_wow, with the scan screens gone', async () => {
    useOnboardingStore.getState().setWow('scan', true);
    mockGenerate.mockRejectedValue(new Error('feature_locked'));

    await finishWowScan(mockNav, ['Eggs']);

    expect(lastReset()?.names).toEqual(['Main', 'Pricing']);
    expect(lastReset()?.top.params).toEqual({ source: 'post_wow' });
    expect(useOnboardingStore.getState().wowStage).toBeNull();
  });

  it('with no welcome recipe left there is no second free call', async () => {
    useOnboardingStore.getState().setWow('scan', false);

    await finishWowScan(mockNav, ['Eggs']);

    expect(mockGenerate).not.toHaveBeenCalled();
    expect(lastReset()?.top.params).toEqual({ source: 'post_wow' });
  });
});

describe('back on Home', () => {
  function Home() {
    useWowReturn();
    return null;
  }

  async function mount() {
    let r!: TestRenderer.ReactTestRenderer;
    await act(async () => { r = TestRenderer.create(<Home />); });
    return r;
  }

  async function blurAndReturn(r: TestRenderer.ReactTestRenderer) {
    mockFocused = false;
    await act(async () => { r.update(<Home />); });
    mockFocused = true;
    await act(async () => { r.update(<Home />); });
    await act(async () => { jest.advanceTimersByTime(500); });
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('closing the recipe opens post_wow, once', async () => {
    const r = await mount();
    useOnboardingStore.getState().setWow('paywall');

    await blurAndReturn(r);

    expect(mockNav.navigate).toHaveBeenCalledTimes(1);
    expect(mockNav.navigate).toHaveBeenCalledWith(...POST_WOW);
    await blurAndReturn(r);
    expect(mockNav.navigate).toHaveBeenCalledTimes(1);
  });

  it('leaving the scan without scanning also ends on post_wow', async () => {
    const r = await mount();
    useOnboardingStore.getState().setWow('scan', true);

    await blurAndReturn(r);

    expect(mockNav.navigate).toHaveBeenCalledWith(...POST_WOW);
  });

  it('not while the recipe is still being made', async () => {
    const r = await mount();
    useOnboardingStore.getState().setWow('recipe', true);

    await blurAndReturn(r);

    expect(mockNav.navigate).not.toHaveBeenCalled();
  });

  it('a run a restart interrupted ends on post_wow at the next Home', async () => {
    useOnboardingStore.getState().setWow('recipe', true);

    await mount();
    await act(async () => { jest.advanceTimersByTime(500); });

    expect(mockNav.navigate).toHaveBeenCalledWith(...POST_WOW);
  });

  it('nothing outside a run', async () => {
    const r = await mount();
    await blurAndReturn(r);
    expect(mockNav.navigate).not.toHaveBeenCalled();
  });
});

describe("post_wow suppresses post_login_soft", () => {
  const decisionFor = () =>
    softPaywallDecision({
      pending: true,
      userId: 'u1',
      tourUserKey: 'u1',
      tourInitialized: true,
      seenIds: useTourStore.getState().seenStepIds,
      planFetched: true,
      planId: 'free',
    });

  it('marks the soft offer seen for the account and drops the pending flag', () => {
    useOnboardingStore.setState({ softPaywallPending: true });
    expect(decisionFor()).toBe('show');

    openPostWow(mockNav);

    expect(useTourStore.getState().seenStepIds).toContain(SOFT_PAYWALL_SEEN_ID);
    expect(mockPush).toHaveBeenCalledWith('u1', expect.arrayContaining([SOFT_PAYWALL_SEEN_ID]));
    expect(useOnboardingStore.getState().softPaywallPending).toBe(false);
    expect(decisionFor()).toBe('drop');
  });

  it('waits for the seen set to load rather than having the mark overwritten', () => {
    useTourStore.setState({ initialized: false, seenStepIds: [] });

    openPostWow(mockNav);
    expect(useTourStore.getState().seenStepIds).not.toContain(SOFT_PAYWALL_SEEN_ID);

    act(() => { useTourStore.setState({ initialized: true, seenStepIds: ['home_intro'] }); });
    expect(useTourStore.getState().seenStepIds).toEqual(['home_intro', SOFT_PAYWALL_SEEN_ID]);
  });
});
