/**
 * Stock events (Holo upgrade S6a, B3.3 "Stock is derived, events are the truth").
 *
 * Every quantity change in the new flows goes through `apply_stock_events`, a
 * SQL function (migration 20261006150000) that locks the rows, compares the
 * version the client saw, refuses a negative result and writes the quantity and
 * one `stock_events` row per item in one transaction. This module is the typed
 * doorway to it and maps the function's SQLSTATEs to outcomes the routes answer:
 *
 *   P0409 VERSION_CONFLICT → { status: 'conflict', items }    (409, current numbers)
 *   P0422 NEGATIVE_STOCK   → { status: 'negative_stock', item } (422)
 *   P0404                  → { status: 'not_found' }
 *   42883 / PGRST202       → { status: 'unavailable' }  (function not applied yet → 503)
 *
 * `recordLegacyChange` is the bridge for the pre-existing `/api/inventory/deduct`
 * path, which still updates quantity directly: it appends the matching event so
 * the history is complete, best-effort, and can never fail the request. Direct
 * quantity writes are deprecated from here on; the trigger stays in
 * compatibility mode until the released clients have moved (rollout rule).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export type StockKind = 'consume' | 'discard' | 'correct' | 'purchase';
export type SourceKind = 'meal' | 'recipe_cook' | 'manual' | 'receipt';

export interface ApplyItem {
  inventory_item_id: string;
  /** The version the client's preview was built on. */
  version: number;
  /** Signed, in the item's unit. Consume is negative. */
  delta: number;
}

export interface StockItemState {
  inventory_item_id: string;
  name: string;
  current: number;
  unit: string;
  version: number;
}

export interface StockEventRow {
  id: string;
  household_id: string;
  actor_id: string;
  inventory_item_id: string;
  item_name_snapshot: string | null;
  delta: number;
  unit: string;
  kind: StockKind | 'reversal';
  source_kind: SourceKind | 'reversal' | null;
  source_id: string | null;
  reverses_event_id: string | null;
  action_id: string | null;
  created_at: string;
}

export type ApplyOutcome =
  | { status: 'applied'; events: StockEventRow[]; items: StockItemState[] }
  | { status: 'conflict'; items: StockItemState[] }
  | { status: 'negative_stock'; item: Partial<StockItemState> & { delta?: number } }
  | { status: 'not_found'; inventory_item_id?: string }
  | { status: 'invalid'; code: string }
  | { status: 'unavailable' }
  | { status: 'error'; code?: string };

export type ReverseOutcome =
  | { status: 'reversed'; event: StockEventRow; item: StockItemState }
  | { status: 'already_reversed' }
  | { status: 'inconsistent'; detail: Record<string, unknown> }
  | { status: 'not_found' }
  | { status: 'invalid'; code: string }
  | { status: 'unavailable' }
  | { status: 'error'; code?: string };

function parseDetail(err: { details?: string; detail?: string } | null | undefined): any {
  const raw = err?.details ?? err?.detail;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isMissingFunction(err: { code?: string; message?: string }): boolean {
  return err.code === '42883' || err.code === 'PGRST202' || /function .* does not exist|Could not find the function/i.test(err.message ?? '');
}

export async function applyStockEvents(
  input: { actorId: string; householdId: string; items: ApplyItem[]; kind: StockKind; sourceKind: SourceKind | null; sourceId: string | null; actionId: string | null },
  db: any = defaultSupabase,
): Promise<ApplyOutcome> {
  const { data, error } = await db.rpc('apply_stock_events', {
    p_actor: input.actorId,
    p_household: input.householdId,
    p_items: input.items.map((i) => ({ inventory_item_id: i.inventory_item_id, version: i.version, delta: round2(i.delta) })),
    p_kind: input.kind,
    p_source_kind: input.sourceKind,
    p_source_id: input.sourceId,
    p_action_id: input.actionId,
  });
  if (error) {
    const detail = parseDetail(error);
    switch (error.code) {
      case 'P0409':
        return { status: 'conflict', items: Array.isArray(detail) ? detail : [] };
      case 'P0422':
        return { status: 'negative_stock', item: detail ?? {} };
      case 'P0404':
        return { status: 'not_found', inventory_item_id: detail?.inventory_item_id };
      case 'P0400':
        return { status: 'invalid', code: String(error.message ?? 'INVALID') };
    }
    if (isMissingFunction(error)) {
      logger.warn('apply_stock_events is not applied on this database (migration 20261006150000)');
      return { status: 'unavailable' };
    }
    logger.error({ code: error.code }, 'apply_stock_events failed');
    return { status: 'error', code: error.code };
  }
  return { status: 'applied', events: data?.events ?? [], items: data?.items ?? [] };
}

export async function reverseStockEvent(input: { eventId: string; actorId: string; actionId: string | null }, db: any = defaultSupabase): Promise<ReverseOutcome> {
  const { data, error } = await db.rpc('reverse_stock_event', { p_event_id: input.eventId, p_actor: input.actorId, p_action_id: input.actionId });
  if (error) {
    const detail = parseDetail(error);
    switch (error.code) {
      case 'P0409':
        return { status: 'already_reversed' };
      case 'P0422':
        return { status: 'inconsistent', detail: detail ?? {} };
      case 'P0404':
        return { status: 'not_found' };
      case 'P0400':
        return { status: 'invalid', code: String(error.message ?? 'INVALID') };
    }
    if (isMissingFunction(error)) {
      logger.warn('reverse_stock_event is not applied on this database (migration 20261006150000)');
      return { status: 'unavailable' };
    }
    logger.error({ code: error.code }, 'reverse_stock_event failed');
    return { status: 'error', code: error.code };
  }
  return { status: 'reversed', event: data.event, item: data.item };
}

/**
 * Append-only record of a quantity change made by a legacy direct write
 * (the deduct path). No CAS, no quantity write, never throws.
 */
export async function recordLegacyChange(
  input: { actorId: string; householdId: string; inventoryItemId: string; itemName: string | null; delta: number; unit: string | null; kind: StockKind; sourceKind: SourceKind; sourceId: string | null },
  db: any = defaultSupabase,
): Promise<void> {
  if (!input.delta || !Number.isFinite(input.delta)) return;
  try {
    const { error } = await db.from('stock_events').insert({
      household_id: input.householdId,
      actor_id: input.actorId,
      inventory_item_id: input.inventoryItemId,
      item_name_snapshot: input.itemName,
      delta: round2(input.delta),
      unit: input.unit ?? 'pcs',
      kind: input.kind,
      source_kind: input.sourceKind,
      source_id: input.sourceId,
    });
    if (error) logger.warn({ code: error.code }, 'stock_events legacy record failed');
  } catch (err) {
    logger.warn({ code: (err as { code?: string })?.code }, 'stock_events legacy record threw');
  }
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
