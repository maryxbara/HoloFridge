/**
 * Free with Holo films (2 Dec 2026, Mariia): a Free account watches one of our short films to
 * open a little more of a capped feature, for the rest of the month (or the day, for a daily
 * cap), up to FILM_DAILY_CAP films a day. The server keeps the record (/api/films) and applies
 * it to the limits it enforces; this store mirrors it so the app's own limits move too
 * (entitlements.getFeatureLimit adds `filmBonus`).
 */

import { create } from 'zustand';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { setFilmBonus, setFilmPasses } from './filmBonus';

/** Mirrors backend/src/utils/filmRewards.ts. */
export const FILM_FEATURES: Readonly<Record<string, { per: number; max: number; window: 'month' | 'day' | 'pass' }>> = {
  'inventory.manual_add': { per: 10, max: 50, window: 'month' },
  'inventory.expiry_dates': { per: 10, max: 50, window: 'month' },
  'recipes.favorite': { per: 3, max: 12, window: 'month' },
  'recipes.custom_manual': { per: 1, max: 4, window: 'month' },
  'recipes.meal_plan': { per: 3, max: 18, window: 'month' },
  'shopping.manual_add': { per: 10, max: 40, window: 'month' },
  'recipes.open': { per: 5, max: 25, window: 'day' },
  'recipes.base_match_from_products': { per: 5, max: 25, window: 'day' },
  // Locked on Free, no model: one film opens it as on Standard for 24 hours (4 Dec 2026).
  'kcal.log': { per: 1, max: 1, window: 'pass' },
  'shopping.buy_again': { per: 1, max: 1, window: 'pass' },
  'inventory.just_used': { per: 1, max: 1, window: 'pass' },
  'inventory.recently_deleted': { per: 1, max: 1, window: 'pass' },
  'inventory.reorder_sections': { per: 1, max: 1, window: 'pass' },
};
export const FILM_DAILY_CAP = 5;

export interface FilmServerState {
  today: number;
  cap: number;
  resetsAt: string;
  bonus: Record<string, number>;
  /** Locked features a film opened, with when each pass ends (ISO). */
  passes: Record<string, string>;
  /** Storage path of the next film (academy-media/films/…), or null when none is uploaded. */
  film: string | null;
}

interface FilmStore extends FilmServerState {
  loaded: boolean;
  load: () => Promise<void>;
  /** Records a watched film. Returns the refusal reason, or null on success. */
  reward: (feature: string) => Promise<string | null>;
  reset: () => void;
}

const EMPTY: FilmServerState = { today: 0, cap: FILM_DAILY_CAP, resetsAt: '', bonus: {}, passes: {}, film: null };
const token = () => useAuthStore.getState().session?.access_token;

export const useFilmStore = create<FilmStore>((set) => ({
  ...EMPTY,
  loaded: false,
  load: async () => {
    const t = token();
    if (!t) return;
    const r = await apiClient.get<FilmServerState>('/api/films/state', t, false).catch(() => null);
    if (r?.success && r.data) set({ ...EMPTY, ...r.data, loaded: true });
  },
  reward: async (feature) => {
    const t = token();
    if (!t) return 'no_session';
    const r = await apiClient.post<FilmServerState & { reason?: string }>('/api/films/reward', { feature }, t).catch(() => null);
    if (r?.success && r.data && !(r.data as any).reason) {
      set({ ...EMPTY, ...r.data, loaded: true });
      return null;
    }
    const reason = ((r as any)?.data?.reason ?? (r as any)?.error?.reason ?? 'server') as string;
    void useFilmStore.getState().load();
    return reason;
  },
  reset: () => set({ ...EMPTY, loaded: false }),
}));

// Mirror the bonus into the import-free registry the entitlement helpers read.
useFilmStore.subscribe((st, prev) => {
  if (st.bonus !== prev.bonus) setFilmBonus(st.bonus);
  if (st.passes !== prev.passes) setFilmPasses(st.passes ?? {});
});

export function isFilmFeature(featureKey: string | undefined | null): boolean {
  return !!featureKey && featureKey in FILM_FEATURES;
}
