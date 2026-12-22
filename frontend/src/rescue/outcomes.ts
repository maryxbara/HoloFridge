/**
 * Rescue outcomes (`rescue_outcomes`): one row per tap, written straight to
 * Supabase under the user's own-row policy, like `user_events`. The tap's
 * Idempotency-Key is the row's unique key, so a retry never writes twice.
 *
 * `value` is the user's own price × quantity in their currency; an item
 * without a price is recorded with no value, never an estimate.
 */

import { supabase } from '@/services/supabase';
import type { InventoryItem } from '@/store/useInventoryStore';
import { itemWorth, type RescueOutcome } from './mission';

export interface RescueOutcomeRow {
  user_id: string;
  inventory_item_id: string;
  item_name_snapshot: string;
  outcome: RescueOutcome;
  quantity: number;
  unit: string;
  value: number | null;
  currency: string | null;
  expiration_date: string | null;
  idempotency_key: string;
}

/** Outcomes that keep the food, and so its value, out of the bin. */
export function keepsValue(outcome: RescueOutcome): boolean {
  return outcome !== 'wasted';
}

export function outcomeRow(userId: string, item: InventoryItem, outcome: RescueOutcome, currency: string, idempotencyKey: string): RescueOutcomeRow {
  const value = itemWorth(item);
  return {
    user_id: userId,
    inventory_item_id: item.id,
    item_name_snapshot: item.name,
    outcome,
    quantity: Math.round(Number(item.quantity) * 100) / 100,
    unit: item.unit || 'pcs',
    value,
    currency: value === null ? null : currency,
    expiration_date: item.expiration_date ? item.expiration_date.slice(0, 10) : null,
    idempotency_key: idempotencyKey,
  };
}

type RecordedListener = (row: RescueOutcomeRow) => void;
const recorded = new Set<RecordedListener>();

/** Told once a row is written, so the server already counts it (the Academy rescue guide). */
export function onRescueRecorded(listener: RecordedListener): () => void {
  recorded.add(listener);
  return () => void recorded.delete(listener);
}

/** Best effort: the fridge has already changed, so a failed write is logged, never shown. */
export async function recordRescueOutcome(row: RescueOutcomeRow): Promise<boolean> {
  const { error } = await supabase.from('rescue_outcomes').upsert(row, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true });
  if (error) console.warn('[Rescue] outcome not recorded:', error.message);
  else recorded.forEach((l) => l(row));
  return !error;
}

/**
 * A restore from Recently Deleted means the item was not thrown away after all:
 * remove its 'wasted' row, full or partial restore alike. Best effort, a
 * failure is logged and never blocks the restore.
 */
export async function voidWastedOutcome(userId: string, inventoryItemId: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('rescue_outcomes')
      .delete()
      .eq('user_id', userId)
      .eq('inventory_item_id', inventoryItemId)
      .eq('outcome', 'wasted');
    if (error) console.warn('[Rescue] wasted outcome not removed:', error.message);
  } catch (error) {
    console.warn('[Rescue] wasted outcome not removed:', (error as Error)?.message);
  }
}

/** Items cooked, frozen or used through the mission since `since`; null when it cannot be read. */
export async function fetchRescuedCount(userId: string, since: string): Promise<number | null> {
  const { count, error } = await supabase
    .from('rescue_outcomes')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('outcome', ['rescued_cooked', 'rescued_frozen', 'used'])
    .gte('created_at', since);
  return error ? null : count ?? 0;
}

export interface OutcomeTally {
  outcome: RescueOutcome;
  value: number | string | null;
  currency: string | null;
  created_at: string;
}

/** Every outcome from `from` up to (not including) `until`; null when it cannot be read. */
export async function fetchOutcomesBetween(userId: string, from: Date, until: Date): Promise<OutcomeTally[] | null> {
  const { data, error } = await supabase
    .from('rescue_outcomes')
    .select('outcome, value, currency, created_at')
    .eq('user_id', userId)
    .gte('created_at', from.toISOString())
    .lt('created_at', until.toISOString());
  return error ? null : ((data ?? []) as OutcomeTally[]);
}

/** Names of the items rescued (cooked, frozen or used) from `from` up to `until`, latest first; null when they cannot be read. */
export async function fetchRescuedBetween(userId: string, from: Date, until: Date): Promise<{ name: string; at: string }[] | null> {
  const { data, error } = await supabase
    .from('rescue_outcomes')
    .select('item_name_snapshot, created_at')
    .eq('user_id', userId)
    .neq('outcome', 'wasted')
    .gte('created_at', from.toISOString())
    .lt('created_at', until.toISOString())
    .order('created_at', { ascending: false });
  if (error) return null;
  return ((data ?? []) as { item_name_snapshot: string; created_at: string }[]).map((r) => ({ name: r.item_name_snapshot, at: r.created_at }));
}

/**
 * Value kept today before `until` (when the screen opened, so this session's
 * taps are not counted twice), in `currency` only. Null when it cannot be read.
 */
export async function fetchKeptToday(userId: string, currency: string, until: Date): Promise<number | null> {
  const start = new Date(until);
  start.setHours(0, 0, 0, 0);
  const { data, error } = await supabase
    .from('rescue_outcomes')
    .select('value')
    .eq('user_id', userId)
    .eq('currency', currency)
    .neq('outcome', 'wasted')
    .gte('created_at', start.toISOString())
    .lt('created_at', until.toISOString());
  if (error) return null;
  const sum = (data ?? []).reduce((s: number, r: { value: number | string | null }) => s + (Number(r.value) || 0), 0);
  return Math.round(sum * 100) / 100;
}
