/**
 * "Scan your fridge" on the ready screen: the first run a new account gets
 * before the plan page.
 *
 * After sign-in: AI consent if it is not given yet, then a fridge photo scan
 * and one recipe from what was saved, both on the account's one-time welcome
 * allowance (backend utils/welcomeAllowance.ts), then Pricing 'post_wow' when
 * the user is back on Home. Declining consent opens the "What's in your fridge?"
 * tap grid and its recipe reveal first, then that page (QuickFridgeScreen); an
 * account the allowance does not cover goes straight to it. Premium scans as
 * usual and sees no plan page.
 *
 * The server decides what is free; this only chooses the screens. Where the run
 * is lives in the onboarding store (`wowStage`), so a restart mid-run still
 * ends on the plan page.
 */

import { useEffect, useRef } from 'react';
import { CommonActions, StackActions, useIsFocused, useNavigation } from '@react-navigation/native';
import { useOnboardingStore } from './useOnboardingStore';

// Required where they are used, not at the top: the handoff and Home import
// this module, and the API client, the stores behind it and the recipe
// services are not needed until a run starts.
const tourStore = () =>
  (require('@/features/tour/useTourStore') as typeof import('@/features/tour/useTourStore')).useTourStore;
const softPaywallSeenId = () =>
  (require('./useSoftPaywall') as typeof import('./useSoftPaywall')).SOFT_PAYWALL_SEEN_ID;

type Nav = {
  navigate: (...args: any[]) => void;
  dispatch: (action: any) => void;
  replace?: (...args: any[]) => void;
  popTo?: (...args: any[]) => void;
};

export interface WelcomeState {
  tier: string;
  aiConsent: boolean;
  scan: boolean;
  recipe: boolean;
  /** Welcome Holo chat messages left (Free only). */
  chat: number;
}

const SCAN_ROUTE: [string, Record<string, unknown>] = ['Scan', { mode: 'multi' }];

/** The account's plan, consent and welcome allowance, from the server; null when it could not be read. */
export async function fetchWelcome(token: string): Promise<WelcomeState | null> {
  try {
    const { apiClient } = require('@/services/api') as typeof import('@/services/api');
    const res = await apiClient.get<any>('/api/me/entitlements', token, false);
    const data = res?.data?.data ?? res?.data;
    if (!res?.success || !data?.tier) return null;
    return {
      tier: data.tier,
      aiConsent: data.consent?.ai?.accepted === true,
      scan: data.welcome?.scan === true,
      recipe: data.welcome?.recipe === true,
      chat: typeof data.welcome?.chat === 'number' && data.welcome.chat > 0 ? Math.floor(data.welcome.chat) : 0,
    };
  } catch {
    return null;
  }
}

async function applyPendingConsent(): Promise<boolean> {
  try {
    const { applyPendingAiConsent } =
      require('@/services/pendingAiConsent') as typeof import('@/services/pendingAiConsent');
    return await applyPendingAiConsent();
  } catch {
    return false;
  }
}

/**
 * Record the soft offer as seen, so 'post_login_soft' never follows 'post_wow'
 * on any device. Waits for the account's seen set: a mark made before it loads
 * is overwritten by the first server read.
 */
function markSoftPaywallSeen(): void {
  useOnboardingStore.getState().clearSoftPaywall();
  const useTourStore = tourStore();
  const seenId = softPaywallSeenId();
  if (useTourStore.getState().initialized) {
    useTourStore.getState().markSeen(seenId);
    return;
  }
  const unsubscribe = useTourStore.subscribe((s) => {
    if (!s.initialized) return;
    unsubscribe();
    s.markSeen(seenId);
  });
}

/**
 * End the run on the plan page. `replace` swaps out the screen it is called
 * from; `leaveScan` also drops the scan screens, so closing the page lands on Home.
 */
export function openPostWow(navigation: Nav, how: 'navigate' | 'replace' | 'leaveScan' = 'navigate'): void {
  useOnboardingStore.getState().setWow(null, false);
  markSoftPaywallSeen();
  const params = { source: 'post_wow' };
  if (how === 'leaveScan') leaveScan(navigation, { name: 'Pricing', params });
  else if (how === 'replace' && navigation.replace) navigation.replace('Pricing', params);
  else navigation.navigate('Pricing', params);
}

/** The ready screen's "Scan your fridge", once there is a session (useOnboardingHandoff). */
export async function startWow(navigation: Nav, token: string): Promise<void> {
  const welcome = await fetchWelcome(token);
  // A yes from the privacy screen is consent, but only once the server has it:
  // the scan is refused with AI_CONSENT_REQUIRED until then.
  if (!welcome?.aiConsent && (await applyPendingConsent()) && welcome) welcome.aiConsent = true;
  const { useSubscriptionStore } = require('@/store/useSubscriptionStore') as typeof import('@/store/useSubscriptionStore');
  const premium = welcome ? welcome.tier === 'premium' : useSubscriptionStore.getState().planId === 'premium';
  if (premium) {
    navigation.navigate(...SCAN_ROUTE);
    return;
  }
  if (!welcome?.scan) {
    openPostWow(navigation);
    return;
  }
  if (!welcome.aiConsent) {
    useOnboardingStore.getState().setWow('consent', welcome.recipe);
    navigation.navigate('AIConsent', { then: 'wow' });
    return;
  }
  useOnboardingStore.getState().setWow('scan', welcome.recipe);
  navigation.navigate(...SCAN_ROUTE);
}

/** The plan page the tap grid stands in front of. */
export type QuickFridgeThen = 'post_wow' | 'post_login_soft';

/**
 * The tap grid in front of the plan page. Leaving it any other way (back to
 * Home, a restart) still ends on the plan page: `useWowReturn` sees 'quick'.
 */
export function openQuickFridge(navigation: Nav, then: QuickFridgeThen, how: 'navigate' | 'replace' = 'navigate'): void {
  useOnboardingStore.getState().setWow('quick');
  const params = { then };
  if (how === 'replace' && navigation.replace) navigation.replace('QuickFridge', params);
  else navigation.navigate('QuickFridge', params);
}

/**
 * After the reveal: back to the tab the user chose, then the plan page when the
 * grid stood in front of one. Opened from Home's card (`then` unset): the tab only.
 */
export function leaveQuickFridge(navigation: Nav, tab: 'Home' | 'Recipes', then?: QuickFridgeThen): void {
  if (navigation.popTo) navigation.popTo('Main', { screen: tab });
  else navigation.dispatch(StackActions.popTo('Main', { screen: tab }));
  if (then === 'post_wow') {
    openPostWow(navigation);
  } else if (then === 'post_login_soft') {
    useOnboardingStore.getState().setWow(null);
    navigation.navigate('Pricing', { source: 'post_login_soft' });
  }
}

/** The consent screen's answer, when it was opened by the run. */
export function continueWowAfterConsent(navigation: Nav, accepted: boolean): void {
  if (!accepted) {
    openQuickFridge(navigation, 'post_wow', 'replace');
    return;
  }
  useOnboardingStore.getState().setWow('scan');
  if (navigation.replace) navigation.replace(...SCAN_ROUTE);
  else navigation.navigate(...SCAN_ROUTE);
}

export function isWowScan(): boolean {
  return useOnboardingStore.getState().wowStage === 'scan';
}

/** Drop the scan screens from the stack and put `route` on top, without passing through Home. */
function leaveScan(navigation: Nav, route: { name: string; params?: Record<string, unknown> }): void {
  navigation.dispatch((state: any) => {
    const routes = state.routes.filter((r: any) => r.name !== 'Scan' && r.name !== 'MultiScanResults');
    const next = [...routes, { key: `${route.name}-wow-${Date.now()}`, ...route }];
    return CommonActions.reset({ ...state, routes: next, index: next.length - 1 });
  });
}

/**
 * The scanned products are saved: make the welcome recipe from them and open
 * it. The plan page follows when the user is back on Home; a recipe that
 * could not be made opens it straight away.
 */
export async function finishWowScan(navigation: Nav, productNames: string[]): Promise<void> {
  const store = useOnboardingStore.getState();
  const names = productNames.map((n) => n.trim()).filter(Boolean);
  if (!store.wowRecipe || names.length === 0) {
    openPostWow(navigation, 'leaveScan');
    return;
  }
  store.setWow('recipe');
  try {
    const { generateHoloRecipeFromIngredients } =
      require('@/services/holoRecipeGenerator') as typeof import('@/services/holoRecipeGenerator');
    const { useRecipeStore } = require('@/store/useRecipeStore') as typeof import('@/store/useRecipeStore');
    const { recipe, unusedProducts } = await generateHoloRecipeFromIngredients(names, { welcome: true });
    const recipes = useRecipeStore.getState();
    recipes.setHoloRecipeIngredients(names);
    recipes.setHoloRecipeUnusedProducts(unusedProducts);
    recipes.setCurrentRecipe(recipe);
    useOnboardingStore.getState().setWow('paywall');
    leaveScan(navigation, { name: 'RecipeDetail', params: { recipeId: recipe.id, source: 'holoHome' } });
  } catch {
    openPostWow(navigation, 'leaveScan');
  }
}

/**
 * On Home: the plan page once the run is over. Fires when Home is returned
 * to with the run past its last screen, and on the first focus after a
 * restart that interrupted it. Not while the recipe is being made: that
 * screen is still in front.
 */
export function useWowReturn(): void {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const wasFocused = useRef<boolean | null>(null);

  useEffect(() => {
    const first = wasFocused.current === null;
    const returned = wasFocused.current === false;
    wasFocused.current = isFocused;
    if (!isFocused || (!first && !returned)) return;

    const stage = useOnboardingStore.getState().wowStage;
    if (!stage || (!first && stage === 'recipe')) return;
    const id = setTimeout(() => openPostWow(navigation), 400);
    return () => clearTimeout(id);
  }, [isFocused, navigation]);
}
