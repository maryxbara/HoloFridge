/**
 * The data behind Holo's fallback line (`fallback.ts`), shared by every bubble
 * host. Read when a host mounts, so the line is ready by the time the bubble
 * opens: yesterday once per account and day, the jar again after a minute.
 * A failed read is not kept, the next open tries again.
 */

import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { currentCount, dayKey, useStreakStore } from '@/streak/useStreakStore';
import { jarMonths, tally } from '@/jar/jar';
import { useTodaysFind } from '@/find/useHoloFind';
import { holoFallbacks, type FallbackLine } from './fallback';

const JAR_REFRESH_MS = 60_000;

interface Yesterday {
  rescued: { name: string }[];
  cooked: { name: string; recipeId: string | null }[];
}

interface FallbackData {
  /** `userId|today` the rows belong to. */
  key: string | null;
  yesterday: Yesterday | null;
  jarKept: number | null;
  jarCurrency: string | null;
  jarAt: number;
  refresh: (userId: string, currency: string, now?: Date) => void;
}

/** Reached lazily: hosts are imported by screens whose tests have no Supabase. */
function db() {
  return require('@/services/supabase').supabase;
}

async function readYesterday(userId: string, now: Date): Promise<Yesterday | null> {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const { fetchRescuedBetween } = require('@/rescue/outcomes') as typeof import('@/rescue/outcomes');
  const [rescued, cooked] = await Promise.all([
    fetchRescuedBetween(userId, from, until),
    db()
      .from('user_events')
      .select('recipe_id, recipe_name, occurred_at')
      .eq('user_id', userId)
      .eq('event_type', 'recipe_cooked')
      .gte('occurred_at', from.toISOString())
      .lt('occurred_at', until.toISOString())
      .order('occurred_at', { ascending: false })
      .then(({ data, error }: { data: { recipe_id: string | null; recipe_name: string | null }[] | null; error: unknown }) =>
        error ? null : (data ?? []).map((r) => ({ name: r.recipe_name ?? '', recipeId: r.recipe_id })),
      ),
  ]);
  if (rescued === null || cooked === null) return null;
  return { rescued, cooked };
}

async function readJarKept(userId: string, currency: string, now: Date): Promise<number | null> {
  const { fetchOutcomesBetween } = require('@/rescue/outcomes') as typeof import('@/rescue/outcomes');
  const months = jarMonths(now);
  const rows = await fetchOutcomesBetween(userId, months.thisStart, months.nextStart);
  return rows === null ? null : tally(rows, currency).kept;
}

const inFlight = new Set<string>();

export const useFallbackData = create<FallbackData>((set, get) => ({
  key: null,
  yesterday: null,
  jarKept: null,
  jarCurrency: null,
  jarAt: 0,
  refresh: (userId, currency, now = new Date()) => {
    const key = `${userId}|${dayKey(now)}`;
    if (get().key !== key) set({ key, yesterday: null, jarKept: null, jarCurrency: null, jarAt: 0 });
    const state = get();
    if (!state.yesterday && !inFlight.has(`y|${key}`)) {
      inFlight.add(`y|${key}`);
      void readYesterday(userId, now)
        .then((yesterday) => {
          if (yesterday && get().key === key) set({ yesterday });
        })
        .catch(() => undefined)
        .finally(() => inFlight.delete(`y|${key}`));
    }
    const jarFresh = state.jarCurrency === currency && Date.now() - state.jarAt < JAR_REFRESH_MS;
    if (!jarFresh && !inFlight.has(`j|${key}`)) {
      inFlight.add(`j|${key}`);
      void readJarKept(userId, currency, now)
        .then((kept) => {
          if (kept !== null && get().key === key) set({ jarKept: kept, jarCurrency: currency, jarAt: Date.now() });
        })
        .catch(() => undefined)
        .finally(() => inFlight.delete(`j|${key}`));
    }
  },
}));

/** Holo's line for an empty bubble; `active` re-reads stale data (the bubble just opened). */
export function useHoloFallback(active: boolean): FallbackLine {
  return useHoloFallbacks(active)[0];
}

/**
 * Yesterday's rescues, cooked recipes and this week's check-ins have all loaded
 * for this account and day, so no yesterday line means nothing happened.
 */
export function useYesterdayKnown(): boolean {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const key = useFallbackData((s) => s.key);
  const yesterday = useFallbackData((s) => s.yesterday);
  const checkinOwner = useCheckinStore((s) => s.userId);
  const checkinsAt = useCheckinStore((s) => s.loadedAt);
  return !!userId && key === `${userId}|${dayKey(new Date())}` && yesterday !== null && checkinOwner === userId && checkinsAt > 0;
}

/** Every fallback line that has data, in order (the header Holo steps through them tap by tap). */
export function useHoloFallbacks(active: boolean): FallbackLine[] {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const currency = useUserStore((s) => s.settings?.currency?.code) || 'EUR';
  const refresh = useFallbackData((s) => s.refresh);
  const key = useFallbackData((s) => s.key);
  const yesterday = useFallbackData((s) => s.yesterday);
  const jarKept = useFallbackData((s) => s.jarKept);
  const jarCurrency = useFallbackData((s) => s.jarCurrency);
  const checkinOwner = useCheckinStore((s) => s.userId);
  const checkinRows = useCheckinStore((s) => s.rows);
  const loadCheckins = useCheckinStore((s) => s.load);
  const lastDay = useStreakStore((s) => s.lastDay);
  const count = useStreakStore((s) => s.count);
  const restWeek = useStreakStore((s) => s.restWeek);
  const find = useTodaysFind(true);

  useEffect(() => {
    if (!userId) return;
    refresh(userId, currency);
    if (active) void loadCheckins(userId);
  }, [active, userId, currency, refresh, loadCheckins]);

  const now = new Date();
  const today = dayKey(now);
  const mine = !!userId && key === `${userId}|${today}`;
  const hour = now.getHours();
  return useMemo(
    () =>
      holoFallbacks({
        now: new Date(),
        rescued: mine ? yesterday?.rescued ?? null : null,
        cooked: mine ? yesterday?.cooked ?? null : null,
        checkins: userId && checkinOwner === userId ? checkinRows : null,
        find: find ? { tipId: find.tip.id } : null,
        jar: mine && jarKept !== null && jarCurrency === currency ? { amount: jarKept, currency } : null,
        streak: currentCount({ lastDay, count, restWeek }, today),
      }),
    // `hour` keeps the time-of-day line current without re-deriving every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mine, yesterday, userId, checkinOwner, checkinRows, find, jarKept, jarCurrency, currency, lastDay, count, restWeek, today, hour],
  );
}
