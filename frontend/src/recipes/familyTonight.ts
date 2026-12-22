/**
 * Tonight in a family (14 Dec 2026, Mariia): "Cook this" writes the member's
 * own `family_tonight` row for that local day; the others read it (RLS: same
 * accepted family), so Cook now and the Tonight widget say "Lukas chose
 * Creamy mushroom pasta" instead of suggesting a second dinner. Nothing is
 * written outside a family group. Best effort both ways: a failed read or
 * write leaves the phone's own pick in place.
 */

import { create } from 'zustand';
import { dayKey } from '@/checkin/checkin';
import { useAuthStore } from '@/store/useAuthStore';

/** Reached lazily, like the check-in store: the stores importing this stay free of the client in tests. */
function db() {
  return require('@/services/supabase').supabase;
}

export interface FamilyTonightPick {
  recipeId: string;
  title: string;
  /** First name of the member who chose it. */
  by: string;
  day: string;
}

const FRESH_MS = 60_000;

interface FamilyTonightState {
  pick: FamilyTonightPick | null;
  loadedAt: number;
  load: (force?: boolean) => Promise<void>;
  share: (recipeId: string, title: string) => Promise<void>;
}

/** In a family group; the family store is reached lazily (it brings the API client). */
const inFamily = (): boolean => {
  try {
    const { useFamilyStore } = require('@/store/useFamilyStore') as typeof import('@/store/useFamilyStore');
    return (useFamilyStore.getState().myGroups ?? []).length > 0;
  } catch {
    return false;
  }
};

/** The first word of a name, or nothing: "Lukas Baranauskas" → "Lukas". */
export function firstName(full: string | null | undefined): string {
  return (full ?? '').trim().split(/\s+/)[0] ?? '';
}

export const useFamilyTonight = create<FamilyTonightState>((set, get) => ({
  pick: null,
  loadedAt: 0,
  load: async (force = false) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId || !inFamily()) {
      if (get().pick) set({ pick: null });
      return;
    }
    if (!force && Date.now() - get().loadedAt < FRESH_MS) return;
    const day = dayKey();
    try {
      const { data, error } = await db()
        .from('family_tonight')
        .select('user_id, recipe_id, title, updated_at')
        .eq('day', day)
        .neq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1);
      if (error) throw error;
      const row = (data ?? [])[0] as { user_id: string; recipe_id: string; title: string } | undefined;
      if (!row) {
        set({ pick: null, loadedAt: Date.now() });
        return;
      }
      const { data: user } = await db().from('users').select('full_name, username').eq('id', row.user_id).maybeSingle();
      const by = firstName(user?.full_name) || user?.username || '';
      set({ pick: { recipeId: row.recipe_id, title: row.title, by, day }, loadedAt: Date.now() });
    } catch {
      set({ loadedAt: Date.now() });
    }
  },
  share: async (recipeId, title) => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId || !inFamily()) return;
    try {
      await db()
        .from('family_tonight')
        .upsert({ user_id: userId, day: dayKey(), recipe_id: recipeId, title: title.slice(0, 200), updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' });
    } catch {
      // Best effort: the phone's own pick still stands.
    }
  },
}));

/** Today's pick by another member, or null (a pick from yesterday does not count). */
export function familyPickToday(pick: FamilyTonightPick | null): FamilyTonightPick | null {
  return pick && pick.day === dayKey() ? pick : null;
}
