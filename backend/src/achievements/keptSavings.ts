/**
 * Savings badges, once earned, stay earned. Their thresholds follow the user's
 * currency on the 1-2-5 steps (`localThreshold`), so they can move; the first
 * time a Savings badge is earned it is recorded in `user_achievements` as
 * `v2_saved_*` (the table's lowest tier, kept out of the legacy list).
 *
 * The first read under these thresholds also records the badges the old rule
 * already gave — 50 / 100 / 500 in the user's own currency — and then a marker
 * row, so that happens once per user. When the record cannot be read, the old
 * rule still counts for that response and nothing is written.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { BADGES, type BadgeKey } from './catalog.js';
import type { BadgeProgress, KeptBadge } from './engine.js';

type Client = Pick<SupabaseClient, 'from'>;

export const KEPT_PREFIX = 'v2_';
export const KEPT_MARKER = 'v2_savings_thresholds';
const TIER = 'bronze';
const SAVINGS = BADGES.filter((b) => b.family === 'savings');
const SAVINGS_KEYS = new Set<BadgeKey>(SAVINGS.map((b) => b.key));

export interface KeptSavings {
  earned: Map<BadgeKey, KeptBadge>;
  /** The old rule's badges have been recorded for this user. */
  migrated: boolean;
}

export interface KeptRow {
  user_id: string;
  achievement_type: string;
  tier: string;
  seen: boolean;
  metadata: Record<string, unknown>;
}

export async function loadKeptSavings(client: Client, userId: string): Promise<KeptSavings | null> {
  const { data, error } = await client
    .from('user_achievements')
    .select('achievement_type, metadata')
    .eq('user_id', userId)
    .in('achievement_type', [KEPT_MARKER, ...SAVINGS.map((b) => KEPT_PREFIX + b.key)]);
  if (error) return null;
  const earned = new Map<BadgeKey, KeptBadge>();
  let migrated = false;
  for (const row of (data ?? []) as { achievement_type: string; metadata: Record<string, unknown> | null }[]) {
    if (row.achievement_type === KEPT_MARKER) {
      migrated = true;
      continue;
    }
    const key = row.achievement_type.slice(KEPT_PREFIX.length) as BadgeKey;
    const target = Number(row.metadata?.target);
    // Without a usable target the badge stays earned but shows today's threshold.
    earned.set(key, target > 0 ? { target, currency: String(row.metadata?.currency ?? '') } : { target: 0, currency: '' });
  }
  return { earned, migrated };
}

/** The badges to count as earned before evaluating: the recorded ones, plus the old rule's until they are recorded. */
export function keptBefore(loaded: KeptSavings | null, savedLocal: number, currency: string): Map<BadgeKey, KeptBadge> {
  const kept = new Map(loaded?.earned ?? []);
  if (loaded?.migrated) return kept;
  for (const b of SAVINGS) if (!kept.has(b.key) && savedLocal >= b.target) kept.set(b.key, { target: b.target, currency });
  return kept;
}

/** Savings badges earned in `badges` and not yet recorded, plus the marker on the first read. */
export function rowsToRecord(userId: string, loaded: KeptSavings, badges: readonly BadgeProgress[], currency: string): KeptRow[] {
  const rows: KeptRow[] = badges
    .filter((b) => SAVINGS_KEYS.has(b.key) && b.earned && !loaded.earned.has(b.key))
    .map((b) => ({ user_id: userId, achievement_type: KEPT_PREFIX + b.key, tier: TIER, seen: true, metadata: { target: b.target, currency } }));
  if (!loaded.migrated) rows.push({ user_id: userId, achievement_type: KEPT_MARKER, tier: TIER, seen: true, metadata: {} });
  return rows;
}

export async function recordKeptSavings(client: Client, rows: readonly KeptRow[]): Promise<void> {
  if (rows.length === 0) return;
  await client.from('user_achievements').upsert(rows as KeptRow[], { onConflict: 'user_id,achievement_type,tier', ignoreDuplicates: true });
}
