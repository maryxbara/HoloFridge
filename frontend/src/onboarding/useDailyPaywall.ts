/**
 * The plan page, opened on Home for an account on Free on two days only: the
 * third and the seventh local calendar day after setup finished (the day it
 * finished is day 0). Never on any other day.
 *
 * Days are counted from the onboarding store's `completedAt`; a phone that
 * never ran setup (signed in to an existing account) counts from the
 * account's creation instead, and with neither it is never opened.
 *
 * At most once on each of those days, per account on this phone: the day it
 * was last opened is kept on the device under the account's id. Nothing is
 * decided until the plan has come from the server in this app session — the
 * plan kept on the phone can predate a purchase made on another device — and
 * until the first-run state has been read back from storage.
 *
 * The first-run offers own the day setup finished (useOnboardingHandoff,
 * useSoftPaywall, onboarding/wow.ts), and any of their steps still pending
 * holds this back, so the page is never opened twice in a row.
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import type { PlanId } from '@/features/subscription/plans';
import { zustandStorage } from '@/utils/storage';
import { useOnboardingStore } from './useOnboardingStore';

const APP_STARTED_AT = Date.now();

export const dailyPaywallKey = (userId: string) => `@holo_fridge:daily_paywall_day:${userId}`;

/** The local calendar day, e.g. "2026-10-29". */
export function localDay(at: Date = new Date()): string {
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const day = String(at.getDate()).padStart(2, '0');
  return `${at.getFullYear()}-${month}-${day}`;
}

/** The local calendar days after setup on which the plan page opens. */
export const DAILY_PAYWALL_DAYS: readonly number[] = [3, 7];

/** Whole local calendar days from `from` to the day `today` ("2026-10-29"); DST-safe. */
export function calendarDaysSince(from: number, today: string): number {
  const [y, m, d] = today.split('-').map(Number);
  const start = new Date(from);
  const startMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  return Math.round((new Date(y, m - 1, d).getTime() - startMidnight) / 86_400_000);
}

export interface DailyPaywallInputs {
  userId: string | null;
  /** The plan came from the server in this app session. */
  planFetched: boolean;
  planId: PlanId;
  onboardingHydrated: boolean;
  firstRunPending: boolean;
  /** When setup finished on this phone, else when the account was created; null when neither is known. */
  onboardedAt: number | null;
  today: string;
}

/** 'check': due, unless it was already opened today. 'wait': not known yet. 'drop': not today. */
export function dailyPaywallDecision(s: DailyPaywallInputs): 'check' | 'wait' | 'drop' {
  if (!s.userId || !s.planFetched || !s.onboardingHydrated) return 'wait';
  if (s.planId !== 'free') return 'drop';
  if (s.firstRunPending) return 'wait';
  if (s.onboardedAt === null) return 'drop';
  if (!DAILY_PAYWALL_DAYS.includes(calendarDaysSince(s.onboardedAt, s.today))) return 'drop';
  return 'check';
}

function parseTime(iso: string | null | undefined): number | null {
  const at = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(at) ? at : null;
}

function useOnboardingHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useOnboardingStore.persist.hasHydrated());
  useEffect(() => {
    if (hydrated) return;
    if (useOnboardingStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useOnboardingStore.persist.onFinishHydration(() => setHydrated(true));
  }, [hydrated]);
  return hydrated;
}

/** Today, re-read whenever the app comes back to the foreground. */
function useToday(): string {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(localDay());
    });
    return () => sub.remove();
  }, []);
  return today;
}

export function useDailyPaywall(): void {
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const planFetched = useSubscriptionStore((s) => s.lastFetchedAt !== null && s.lastFetchedAt >= APP_STARTED_AT);
  const planId = useSubscriptionStore((s) => s.planId);
  const firstRunPending = useOnboardingStore(
    (s) => s.pendingPlan !== null || s.pendingFillAction !== null || s.softPaywallPending || s.wowStage !== null,
  );
  const completedAt = useOnboardingStore((s) => s.completedAt);
  const accountCreatedAt = useAuthStore((s) => s.user?.created_at ?? null);
  const onboardedAt = completedAt ?? parseTime(accountCreatedAt);
  const onboardingHydrated = useOnboardingHydrated();
  const today = useToday();

  const decision = dailyPaywallDecision({
    userId, planFetched, planId, onboardingHydrated, firstRunPending, onboardedAt, today,
  });

  useEffect(() => {
    if (!isFocused || decision !== 'check' || !userId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    Promise.resolve(zustandStorage.getItem(dailyPaywallKey(userId)))
      .then((openedOn) => {
        if (cancelled || openedOn === today) return;
        // Let Home settle before pushing a route over it, as the handoff does.
        timer = setTimeout(() => {
          if (navigation.isFocused && !navigation.isFocused()) return;
          void zustandStorage.setItem(dailyPaywallKey(userId), today);
          navigation.navigate('Pricing', { source: 'daily' });
        }, 400);
      })
      .catch(() => { /* unreadable: try again on the next focus */ });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [decision, isFocused, userId, today, navigation]);
}
