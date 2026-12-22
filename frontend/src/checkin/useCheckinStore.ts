/**
 * Evening check-ins (`holo_checkins`): this week's rows for the signed-in
 * account, and which evening the sheet is open for. Written straight to
 * Supabase under the own-row policy, like `rescue_outcomes`. One row per
 * local day; the first answer stays, a second tap only shows the reply again.
 */

import { create } from 'zustand';
import { dayKey, parseDay, type CheckinOutcome, type CheckinRow } from './checkin';

/**
 * Reached lazily: the notification services and Home import this store, and
 * an eager import would put the native storage module in their graph.
 */
function db() {
  return require('@/services/supabase').supabase;
}

/** Enough history for "this week" from any evening, Sunday included. */
const HISTORY_DAYS = 8;
const REFRESH_MS = 60_000;

interface CheckinState {
  userId: string | null;
  rows: CheckinRow[];
  loadedAt: number;
  /** The evening the sheet is open for (YYYY-MM-DD); null when closed. */
  sheetDay: string | null;

  load: (userId: string, force?: boolean) => Promise<void>;
  /** Saves the evening's answer unless one exists; returns the row that stands. */
  record: (userId: string, day: string, outcome: CheckinOutcome) => Promise<CheckinRow>;
  openSheet: (day?: string) => void;
  closeSheet: () => void;
  reset: () => void;
}

export function checkinIdempotencyKey(day: string): string {
  return `checkin:${day}`;
}

function historyFrom(now: Date = new Date()): string {
  const from = parseDay(dayKey(now));
  from.setDate(from.getDate() - HISTORY_DAYS);
  return dayKey(from);
}

export const useCheckinStore = create<CheckinState>((set, get) => ({
  userId: null,
  rows: [],
  loadedAt: 0,
  sheetDay: null,

  load: async (userId, force = false) => {
    const state = get();
    if (state.userId !== userId) set({ userId, rows: [], loadedAt: 0 });
    else if (!force && Date.now() - state.loadedAt < REFRESH_MS) return;
    try {
      const { data, error } = await db()
        .from('holo_checkins')
        .select('day, outcome')
        .eq('user_id', userId)
        .gte('day', historyFrom());
      if (error) throw error;
      if (get().userId !== userId) return;
      const server = (data ?? []) as CheckinRow[];
      // A tap that is still on its way stays until the server has it.
      const pending = get().rows.filter((r) => !server.some((s) => s.day === r.day));
      set({ rows: [...server, ...pending], loadedAt: Date.now() });
    } catch (error) {
      console.warn('[Checkin] could not load:', (error as Error)?.message);
    }
  },

  record: async (userId, day, outcome) => {
    if (get().userId !== userId) set({ userId, rows: [], loadedAt: 0 });
    const existing = get().rows.find((r) => r.day === day);
    if (existing) return existing;

    const row: CheckinRow = { day, outcome };
    set((s) => ({ rows: [...s.rows, row] }));
    try {
      const { error } = await db()
        .from('holo_checkins')
        .upsert(
          { user_id: userId, day, outcome, idempotency_key: checkinIdempotencyKey(day) },
          { onConflict: 'user_id,day', ignoreDuplicates: true },
        );
      if (error) throw error;
      // Another device may have answered first; its answer is the one that stands.
      const { data } = await db()
        .from('holo_checkins')
        .select('day, outcome')
        .eq('user_id', userId)
        .eq('day', day)
        .maybeSingle();
      const stored = data as CheckinRow | null;
      if (stored && stored.outcome !== outcome && get().userId === userId) {
        set((s) => ({ rows: s.rows.map((r) => (r.day === day ? stored : r)) }));
        return stored;
      }
    } catch (error) {
      console.warn('[Checkin] answer not saved:', (error as Error)?.message);
    }
    return row;
  },

  openSheet: (day) => set({ sheetDay: day ?? dayKey() }),
  closeSheet: () => set({ sheetDay: null }),
  reset: () => set({ userId: null, rows: [], loadedAt: 0, sheetDay: null }),
}));

/** True when the account has answered for that evening. */
export function answeredOn(state: Pick<CheckinState, 'rows'>, day: string): boolean {
  return state.rows.some((r) => r.day === day);
}
