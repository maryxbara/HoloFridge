/**
 * The plan page, offered once after the first sign-in to someone who left the
 * first-run ready screen with "I'll do it later".
 *
 * Shown once per account: "shown" is the id 'soft_paywall' in the tour's
 * per-user seen set (user_settings.tour_seen_steps), so a reinstall or a
 * second phone does not show it again. Nothing is decided until both the seen
 * set and the plan have come from the server for this account — a paying user
 * whose plan has not loaded yet, or an account whose seen set could not be
 * read, sees nothing. A fill action never sets the flag, so those users keep
 * their own flow (useOnboardingHandoff).
 *
 * The "What's in your fridge?" tap grid and its recipe reveal come first; the
 * plan page follows them (onboarding/wow.ts `leaveQuickFridge`).
 */

import { useEffect } from 'react';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useTourStore } from '@/features/tour/useTourStore';
import type { PlanId } from '@/features/subscription/plans';
import { useOnboardingStore } from './useOnboardingStore';
import { openQuickFridge } from './wow';

export const SOFT_PAYWALL_SEEN_ID = 'soft_paywall';

export interface SoftPaywallInputs {
  pending: boolean;
  userId: string | null;
  tourUserKey: string | null;
  tourInitialized: boolean;
  seenIds: readonly string[];
  planFetched: boolean;
  planId: PlanId;
}

/** 'wait': not known yet. 'drop': will never apply to this account. */
export function softPaywallDecision(s: SoftPaywallInputs): 'show' | 'wait' | 'drop' {
  if (!s.pending) return 'drop';
  if (!s.userId || s.tourUserKey !== s.userId || !s.tourInitialized || !s.planFetched) return 'wait';
  if (s.seenIds.includes(SOFT_PAYWALL_SEEN_ID)) return 'drop';
  if (s.planId !== 'free') return 'drop';
  return 'show';
}

export function useSoftPaywall(): void {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const pending = useOnboardingStore((s) => s.softPaywallPending);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const tourUserKey = useTourStore((s) => s.userKey);
  const tourInitialized = useTourStore((s) => s.initialized);
  const seenIds = useTourStore((s) => s.seenStepIds);
  const planFetched = useSubscriptionStore((s) => s.lastFetchedAt !== null);
  const planId = useSubscriptionStore((s) => s.planId);

  const decision = softPaywallDecision({ pending, userId, tourUserKey, tourInitialized, seenIds, planFetched, planId });

  useEffect(() => {
    if (!isFocused) return;
    if (decision === 'drop') {
      if (pending) useOnboardingStore.getState().clearSoftPaywall();
      return;
    }
    if (decision !== 'show') return;
    // Let Home settle before pushing a route over it, as the handoff does.
    const id = setTimeout(() => {
      useTourStore.getState().markSeen(SOFT_PAYWALL_SEEN_ID);
      useOnboardingStore.getState().clearSoftPaywall();
      openQuickFridge(navigation, 'post_login_soft');
    }, 400);
    return () => clearTimeout(id);
  }, [decision, isFocused, pending, navigation]);
}
