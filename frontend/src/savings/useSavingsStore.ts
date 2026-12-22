/**
 * This month's and this week's savings (savings.ts), read from the user's own
 * rows: `rescue_outcomes` and `user_events` 'inventory_consumed'. Held in
 * memory only; Home re-reads it on focus and after a saving moment, and the
 * weekly notification reads the week from here.
 */

import { create } from 'zustand';
import { monthStart, summarize, weekStart, type ConsumedEventSource, type OutcomeSource, type SavingsSummary } from './savings';

/** Re-read at most this often unless forced. */
const FRESH_MS = 60 * 1000;

export interface SavingsState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  month: SavingsSummary | null;
  week: SavingsSummary | null;
  /** Local month start the month figure is for (ms). */
  monthOf: number;
  /** Local Monday the week figure is for (ms). */
  weekOf: number;
  currency: string | null;
  userId: string | null;
  loadedAt: number;
  load: (currency: string, force?: boolean) => Promise<void>;
  reset: () => void;
}

let inFlight: Promise<void> | null = null;

/** The signed-in account. Required lazily, like the client below. */
function currentUserId(): string | null {
  try {
    const { useAuthStore } = require('@/store/useAuthStore') as typeof import('@/store/useAuthStore');
    return useAuthStore.getState().user?.id ?? null;
  } catch {
    return null;
  }
}

async function readRows(userId: string, since: Date): Promise<{ outcomes: OutcomeSource[]; events: ConsumedEventSource[] } | null> {
  // Required lazily: the notification scheduler imports this store, and its tests run without the client.
  const { supabase } = require('@/services/supabase') as typeof import('@/services/supabase');
  const [o, e] = await Promise.all([
    supabase
      .from('rescue_outcomes')
      .select('inventory_item_id, item_name_snapshot, outcome, value, currency, expiration_date, created_at')
      .eq('user_id', userId)
      .gte('created_at', since.toISOString()),
    supabase
      .from('user_events')
      .select('product_id, product_name, occurred_at, currency, metadata')
      .eq('user_id', userId)
      .eq('event_type', 'inventory_consumed')
      .gte('occurred_at', since.toISOString())
      .limit(2000),
  ]);
  if (o.error || e.error) return null;
  return { outcomes: (o.data ?? []) as OutcomeSource[], events: (e.data ?? []) as ConsumedEventSource[] };
}

export const useSavingsStore = create<SavingsState>((set, get) => ({
  status: 'idle',
  month: null,
  week: null,
  monthOf: 0,
  weekOf: 0,
  currency: null,
  userId: null,
  loadedAt: 0,

  load: async (currency, force = false) => {
    const userId = currentUserId();
    if (!userId) {
      if (get().userId) get().reset();
      return;
    }
    const now = new Date();
    const mStart = monthStart(now);
    const wStart = weekStart(now);
    const s = get();
    const same = s.userId === userId && s.currency === currency && s.monthOf === mStart.getTime() && s.weekOf === wStart.getTime();
    if (!force && same && s.status === 'ready' && Date.now() - s.loadedAt < FRESH_MS) return;
    if (inFlight) return inFlight;
    if (!same) set({ status: 'loading', month: null, week: null });
    inFlight = (async () => {
      try {
        const since = new Date(Math.min(mStart.getTime(), wStart.getTime()));
        const rows = await readRows(userId, since);
        if (currentUserId() !== userId) return;
        if (!rows) {
          set({ status: get().month ? 'ready' : 'error' });
          return;
        }
        const until = new Date(Date.now() + 60_000);
        set({
          status: 'ready',
          month: summarize(rows.outcomes, rows.events, currency, mStart, until),
          week: summarize(rows.outcomes, rows.events, currency, wStart, until),
          monthOf: mStart.getTime(),
          weekOf: wStart.getTime(),
          currency,
          userId,
          loadedAt: Date.now(),
        });
      } catch {
        set({ status: get().month ? 'ready' : 'error' });
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  },

  reset: () => set({ status: 'idle', month: null, week: null, monthOf: 0, weekOf: 0, currency: null, userId: null, loadedAt: 0 }),
}));

/** After a saving moment: re-read soon, so Home and the weekly note follow. */
export function refreshSavingsSoon(currency?: string): void {
  const c = currency ?? useSavingsStore.getState().currency;
  if (!c) return;
  // The event row is written a moment after the tap.
  setTimeout(() => void useSavingsStore.getState().load(c, true), 2500);
}
