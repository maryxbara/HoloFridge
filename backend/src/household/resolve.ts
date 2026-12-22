/**
 * household_id (R-answers Q1): the user's accepted family group when there is
 * one, otherwise the user's own id — a household of one. NOT NULL everywhere
 * it is stored (meals, stock_events).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';

export async function resolveHouseholdId(userId: string, db: any = defaultSupabase): Promise<string> {
  // One accepted group per user in practice; `limit(1)` keeps the answer
  // deterministic if that ever changes (same pattern as useFamilyStore).
  const { data, error } = await db.from('family_members').select('family_group_id').eq('user_id', userId).eq('status', 'accepted').limit(1);
  const groupId = Array.isArray(data) ? data[0]?.family_group_id : null;
  if (error || !groupId) return userId;
  return String(groupId);
}
