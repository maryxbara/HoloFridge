/**
 * Loads one Analytics period and the period before it: the user's
 * `user_events` and daily rollups straight from Supabase (RLS keeps them to
 * the user, as Profile's insights do) and the meal summaries from
 * `/api/meals/summary` on Standard and up. Then `computeAnalytics` — the one
 * function every Analytics surface reads. Read only; nothing here writes. A
 * failed load keeps what was there before.
 */

import { create } from 'zustand';
import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId, type PlanId } from '@/features/subscription/plans';
import { fetchMealSummary } from '@/kcal/mealsApi';
import { fetchOutcomesBetween } from '@/rescue/outcomes';
import { ANALYTICS_EVENT_TYPES, computeAnalytics, periodRange, type Analytics, type AnalyticsEvent, type AnalyticsPeriod, type KcalInput, type SavedRollup } from './summary';

const PAGE = 1000;
const MAX_PAGES = 10;
/** A second load of the same period within this window reuses the first. */
const FRESH_MS = 60_000;

export interface PeriodEntry {
  data: Analytics;
  loadedAt: number;
  /** The plan the kcal area was read under; a different plan now makes the entry stale. */
  plan: PlanId;
}

const currentPlan = (): PlanId => normalizePlanId(useSubscriptionStore.getState().planId);

interface AnalyticsState {
  byPeriod: Partial<Record<AnalyticsPeriod, PeriodEntry>>;
  status: Partial<Record<AnalyticsPeriod, 'loading' | 'ready' | 'error'>>;
  load: (period: AnalyticsPeriod, opts?: { force?: boolean }) => Promise<void>;
  reset: () => void;
}

async function readEvents(userId: string, sinceIso: string): Promise<AnalyticsEvent[]> {
  const out: AnalyticsEvent[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from('user_events')
      .select('event_type, occurred_at, product_id, quantity_g, product_name, recipe_id, recipe_name, servings, near_expiry, amount_base, metadata')
      .eq('user_id', userId)
      .in('event_type', ANALYTICS_EVENT_TYPES as unknown as string[])
      .gte('occurred_at', sinceIso)
      .order('occurred_at', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as AnalyticsEvent[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

async function readRollups(userId: string, sinceDate: string): Promise<SavedRollup[]> {
  const { data, error } = await supabase.from('daily_user_rollups').select('date, saved_waste_base, saved_cooking_base').eq('user_id', userId).gte('date', sinceDate);
  if (error) return [];
  return (data ?? []).map((r: any) => ({ date: r.date, saved_waste_base: Number(r.saved_waste_base) || 0, saved_cooking_base: Number(r.saved_cooking_base) || 0 }));
}

/** Kcal is Standard and up; Free is told so, not shown zeros. */
async function readKcal(period: AnalyticsPeriod, now: Date, plan: PlanId): Promise<KcalInput> {
  if (plan === 'free') return { status: 'locked' };
  const cur = periodRange(period, now, 0);
  const prev = periodRange(period, now, 1);
  const [a, b] = await Promise.all([fetchMealSummary(cur.fromDate, cur.toDate), fetchMealSummary(prev.fromDate, prev.toDate)]);
  if (!a.ok) return a.reason === 'locked' ? { status: 'locked' } : { status: 'unavailable' };
  return { status: 'ready', current: a.data, previous: b.ok ? b.data : null };
}

export const useAnalyticsStore = create<AnalyticsState>()((set, get) => ({
  byPeriod: {},
  status: {},

  load: async (period, opts) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;
    const st = get();
    if (st.status[period] === 'loading') return;
    const cached = st.byPeriod[period];
    const plan = currentPlan();
    if (!opts?.force && cached && cached.plan === plan && Date.now() - cached.loadedAt < FRESH_MS) return;

    set((s) => ({ status: { ...s.status, [period]: 'loading' } }));
    try {
      const now = new Date();
      const prev = periodRange(period, now, 1);
      const [events, rollups, kcal, rescues] = await Promise.all([
        readEvents(userId, prev.from.toISOString()),
        readRollups(userId, prev.fromDate),
        readKcal(period, now, plan).catch((): KcalInput => ({ status: 'unavailable' })),
        fetchOutcomesBetween(userId, prev.from, periodRange(period, now, 0).to).catch(() => null),
      ]);
      const data = computeAnalytics({ period, now, events, rollups, kcal, country: useUserStore.getState().settings?.country, rescues: rescues ?? [] });
      set((s) => ({ byPeriod: { ...s.byPeriod, [period]: { data, loadedAt: Date.now(), plan } }, status: { ...s.status, [period]: 'ready' } }));
    } catch {
      set((s) => ({ status: { ...s.status, [period]: 'error' } }));
      return;
    }
    // The plan resolved while this was loading (cold start): read it again under the real plan.
    if (currentPlan() !== plan) await get().load(period, { force: true });
  },

  reset: () => set({ byPeriod: {}, status: {} }),
}));

// The plan lands after the first load on a cold start (rehydration, then the
// server fetch) and changes on purchase or restore; loaded periods follow it.
useSubscriptionStore.subscribe((s, prev) => {
  if (normalizePlanId(s.planId) === normalizePlanId(prev.planId)) return;
  const { byPeriod, load } = useAnalyticsStore.getState();
  for (const period of Object.keys(byPeriod) as AnalyticsPeriod[]) void load(period, { force: true }).catch(() => {});
});
