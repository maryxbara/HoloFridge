/**
 * Loads the last nine weeks of the user's own events (RLS keeps them to the
 * user) and computes the shopping challenges and tip. Read only. One load per
 * minute at most; a failed load keeps what was there.
 */
import { create } from 'zustand';
import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { CHALLENGE_EVENT_TYPES, CHALLENGE_HISTORY_DAYS, computeChallenges, type ChallengeEvent, type ChallengeState } from './challenges';

const FRESH_MS = 60_000;
const PAGE = 1000;

interface Store {
  state: ChallengeState | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  loadedAt: number;
  load: (force?: boolean) => Promise<void>;
}

export const useShoppingChallenges = create<Store>()((set, get) => ({
  state: null,
  status: 'idle',
  loadedAt: 0,
  load: async (force) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId || get().status === 'loading') return;
    if (!force && get().state && Date.now() - get().loadedAt < FRESH_MS) return;
    set({ status: 'loading' });
    try {
      const since = new Date(Date.now() - CHALLENGE_HISTORY_DAYS * 86_400_000).toISOString();
      const rows: ChallengeEvent[] = [];
      for (let page = 0; page < 5; page++) {
        const { data, error } = await supabase
          .from('user_events')
          .select('event_type, occurred_at, product_name, amount_base')
          .eq('user_id', userId)
          .in('event_type', CHALLENGE_EVENT_TYPES as unknown as string[])
          .gte('occurred_at', since)
          .order('occurred_at', { ascending: true })
          .range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as ChallengeEvent[]));
        if ((data ?? []).length < PAGE) break;
      }
      set({ state: computeChallenges(rows, new Date()), status: 'ready', loadedAt: Date.now() });
    } catch {
      set({ status: 'error' });
    }
  },
}));
