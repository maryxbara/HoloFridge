/**
 * Finishes the first-run flow once the user reaches Home.
 *
 * 1. Writes the setup answers where Holo reads them: locally into the user
 *    settings (`useUserStore` wiped them while there was no session) and, with
 *    a session, to `user_settings` via PUT /api/users/settings, which is what
 *    the chat context and the recipe engine use. Handed over once there is a
 *    session; from then on the user store keeps them unsent until they land.
 * 2. Opens what the ready screen's tap asked for: a plan picked on the plan
 *    page goes back to Pricing so it can be bought on this account, with the
 *    fill action as the return route; a fill action on its own opens the scan
 *    or voice screen directly (the same routes the guide uses — never AddItem
 *    with a `mode` that redirects, which renders blank once its redirect target
 *    is closed). Receipt and barcode are the exceptions: AddItem runs them in
 *    place, because the receipt review list and the live barcode scanner live
 *    there.
 *    "Scan your fridge" starts the first run instead (onboarding/wow.ts).
 */

import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '@/store/useAuthStore';
import { selectAnswers, useOnboardingStore } from './useOnboardingStore';
import { toServerSettings, toUserSettings, type FillAction } from './setup';
import { startWow } from './wow';

/** Where each ready-screen action lands, as `[route, params]`. */
export function fillActionRoute(action: FillAction): [string, Record<string, unknown> | undefined] {
  switch (action) {
    case 'fridge':
      return ['Scan', { mode: 'multi' }];
    case 'receipt':
      return ['AddItem', { mode: 'receipt' }];
    case 'barcode':
      return ['AddItem', { mode: 'barcode' }];
    case 'voice':
      return ['HoloVoice', undefined];
  }
}

export async function syncOnboardingAnswers(token: string | undefined): Promise<void> {
  const store = useOnboardingStore.getState();
  if (!store.completedAt || store.syncedAt !== null) return;
  const answers = selectAnswers(store);
  // Required here, not at the top: the user store pulls in the Supabase client,
  // and Home (which calls this hook) should not pay for that before it is needed.
  const { useUserStore } = require('@/store/useUserStore') as typeof import('@/store/useUserStore');
  useUserStore.getState().updateSettings(toUserSettings(answers));
  if (!token) return;
  // "Everything" and nothing to avoid are saved too, so they clear an older value.
  const server = toServerSettings(answers);
  useUserStore.getState().saveSettings({ dietType: server.diet_type ?? undefined, allergies: server.allergies });
  useOnboardingStore.getState().markSynced();
}

/**
 * "What's in your kitchen?" was answered before there was an account: put
 * those products in the fridge now, through the same saver the tap grid uses
 * (one add per product, the manual-add defaults). Taken once; a product the
 * plan's limit stops is left out, as on the grid.
 */
export async function addOnboardingKitchen(token: string | undefined): Promise<number> {
  if (!token) return 0;
  const ids = useOnboardingStore.getState().takeKitchen();
  if (!ids.length) return 0;
  const { createQuickFridgeSaver } = require('./quickFridge') as typeof import('./quickFridge');
  const { useInventoryStore } = require('@/store/useInventoryStore') as typeof import('@/store/useInventoryStore');
  try {
    const save = createQuickFridgeSaver((item, opts) => useInventoryStore.getState().addItem(item, opts));
    const result = await save(ids);
    return result.savedIds.length;
  } catch {
    return 0;
  }
}

export function useOnboardingHandoff(): void {
  const navigation = useNavigation<any>();
  const token = useAuthStore((s) => s.session?.access_token);
  useEffect(() => {
    syncOnboardingAnswers(token);
    void addOnboardingKitchen(token);

    const store = useOnboardingStore.getState();
    // The first run reads the account from the server, so it waits for the session.
    if (store.pendingFillAction === 'fridge' && !token) return;
    const plan = store.takePendingPlan();
    const fill = store.takePendingFillAction();
    if (!plan && !fill) {
      // "I have a coach": the Trainer code opens once, right after sign-in.
      if (!token || !store.coachOfferPending) return;
      const coachId = setTimeout(() => {
        if (useOnboardingStore.getState().takeCoachOffer()) navigation.navigate('Trainer');
      }, 400);
      return () => clearTimeout(coachId);
    }

    // Let the tab screen settle before pushing a route over it.
    const id = setTimeout(() => {
      if (plan) {
        const [returnRoute, returnParams] = fill ? fillActionRoute(fill) : [undefined, undefined];
        navigation.navigate('Pricing', { source: 'post_login', requiredPlan: plan, returnRoute, returnParams });
      } else if (fill === 'fridge' && token) {
        void startWow(navigation, token);
      } else if (fill) {
        const [route, params] = fillActionRoute(fill);
        navigation.navigate(route, params);
      }
    }, 400);
    return () => clearTimeout(id);
    // Runs once per Home mount and once more when a session arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
}
