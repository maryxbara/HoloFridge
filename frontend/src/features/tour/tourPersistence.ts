/**
 * Guided Tour — Supabase persistence
 *
 * Seen step ids are stored per user in `user_settings.tour_seen_steps`
 * (TEXT[]). The local zustand cache is authoritative for the session; the
 * server copy makes the "nothing ever repeats" guarantee hold across devices
 * and reinstalls. All failures degrade silently to local-only behaviour.
 */

import { supabase } from '@/services/supabase';

/**
 * Fetch the server-side seen set.
 * Returns:
 *  - string[]  → the stored set (possibly empty = initialized, nothing seen)
 *  - null      → user has no stored value yet (needs baseline initialization)
 *  - undefined → fetch failed (do not treat as uninitialized)
 */
export async function fetchServerSeenSteps(
  userId: string,
): Promise<string[] | null | undefined> {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('tour_seen_steps')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      // 42703 = undefined column: the tour migration hasn't been applied to
      // this Supabase project yet. Treat as "not initialized" so the tour
      // still works locally; writes fail silently until the column exists.
      if ((error as { code?: string }).code === '42703') return null;
      return undefined;
    }
    const value = (data as { tour_seen_steps?: string[] | null } | null)
      ?.tour_seen_steps;
    return Array.isArray(value) ? value : null;
  } catch {
    return undefined;
  }
}

/** Upsert the seen set for the user. Fire-and-forget safe. */
export async function pushServerSeenSteps(
  userId: string,
  seenStepIds: string[],
): Promise<void> {
  try {
    await supabase
      .from('user_settings')
      .upsert(
        { user_id: userId, tour_seen_steps: seenStepIds },
        { onConflict: 'user_id' },
      );
  } catch {
    // Local cache still holds the truth for this device.
  }
}
