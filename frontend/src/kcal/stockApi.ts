/**
 * S6a stock endpoints (B4.6). Preview is read-only; apply and reverse carry an
 * Idempotency-Key and only ever run from a user tap (Save / Undo).
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { makeIdempotencyKey, type ApiFail, type ApiResult } from './mealsApi';

export interface PreviewRow {
  inventory_item_id: string;
  name: string;
  current: number;
  version: number;
  /** null when the item unit and the meal unit cannot be lined up without guessing */
  decrement: number | null;
  unit: string;
  shortfall: number;
  reason?: 'unit';
}

export interface ApplyRow {
  inventory_item_id: string;
  version: number;
  decrement: number;
}

export interface StockEvent {
  id: string;
  inventory_item_id: string;
  item_name_snapshot: string | null;
  delta: number;
  unit: string;
  kind: string;
  created_at: string;
  reversed?: boolean;
}

export type StockFail = ApiFail | { ok: false; reason: 'conflict' | 'negative' | 'permission' | 'already_reversed' | 'inconsistent'; message?: string };
export type StockResult<T> = { ok: true; data: T } | StockFail;

const token = () => useAuthStore.getState().session?.access_token;

function fail(res: { code?: string; errorCode?: string; message?: string }): StockFail {
  const code = res.code ?? res.errorCode ?? '';
  switch (code) {
    case 'VERSION_CONFLICT':
      return { ok: false, reason: 'conflict', message: res.message };
    case 'NEGATIVE_STOCK':
      return { ok: false, reason: 'negative', message: res.message };
    case 'FAMILY_PERMISSION_DENIED':
      return { ok: false, reason: 'permission', message: res.message };
    case 'ALREADY_REVERSED':
      return { ok: false, reason: 'already_reversed', message: res.message };
    case 'INCONSISTENT_STOCK':
      return { ok: false, reason: 'inconsistent', message: res.message };
    case 'feature_locked':
      return { ok: false, reason: 'locked', message: res.message };
    case 'STOCK_RPC_UNAVAILABLE':
    case 'COMMIT_STORE_UNAVAILABLE':
      return { ok: false, reason: 'provider', message: res.message };
    case 'MEAL_NOT_FOUND':
    case 'ITEM_NOT_FOUND':
    case 'EVENT_NOT_FOUND':
      return { ok: false, reason: 'not_found', message: res.message };
  }
  if (code.startsWith('INVALID') || code === 'KEY_REUSED' || code === 'NOT_REVERSIBLE') return { ok: false, reason: 'invalid', message: res.message };
  if (!code) return { ok: false, reason: 'network', message: res.message };
  return { ok: false, reason: 'server', message: res.message };
}

export async function fetchInventoryPreview(mealId: string): Promise<StockResult<PreviewRow[]>> {
  const res = await apiClient.post<{ items: PreviewRow[] }>(`/api/meals/${encodeURIComponent(mealId)}/inventory-preview`, {}, token(), 15000, { userAction: true });
  return res.success && res.data ? { ok: true, data: res.data.items } : fail(res as any);
}

export async function applyInventory(mealId: string, apply: ApplyRow[], idempotencyKey: string): Promise<StockResult<{ events: StockEvent[] }>> {
  const res = await apiClient.post<{ events: StockEvent[] }>(`/api/meals/${encodeURIComponent(mealId)}/inventory-apply`, { apply }, token(), 15000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success && res.data ? { ok: true, data: { events: res.data.events } } : fail(res as any);
}

export interface ConsumeRow {
  inventory_item_id: string;
  /** What the screen showed, when known; otherwise the server reads the current one. */
  version?: number;
  /** Amount used, in the item's unit. */
  used: number;
  unit_size?: number | null;
  micro_use?: boolean;
  /** The product's open remainder on the Just Used shelf. */
  just_used?: { inventory_item_id: string; version?: number } | null;
}

export interface ConsumeResult {
  events: StockEvent[];
  created: string[];
  deleted: string[];
  shelf_moved: boolean;
}

/**
 * Used Ingredients → fridge. keep = "Keep rest in Just Used", remove =
 * "Remove completely". Only ever runs from that tap.
 */
export async function consumeFromFridge(
  body: { mode: 'keep' | 'remove'; meal_id?: string; items: ConsumeRow[] },
  idempotencyKey: string,
): Promise<StockResult<ConsumeResult>> {
  const res = await apiClient.post<ConsumeResult>('/api/stock/consume', body, token(), 15000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function fetchMealStockEvents(mealId: string): Promise<StockResult<StockEvent[]>> {
  const res = await apiClient.get<{ events: StockEvent[] }>(`/api/meals/${encodeURIComponent(mealId)}/stock-events`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data.events } : fail(res as any);
}

export async function reverseStockEvent(eventId: string, idempotencyKey: string): Promise<StockResult<null>> {
  const res = await apiClient.post<unknown>(`/api/stock-events/${encodeURIComponent(eventId)}/reverse`, {}, token(), 15000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success ? { ok: true, data: null } : fail(res as any);
}

/** Undo every live event of a meal, one key per event; stops at the first refusal. */
export async function undoMealInventory(mealId: string): Promise<StockResult<{ reversed: number }>> {
  const events = await fetchMealStockEvents(mealId);
  if (!events.ok) return events;
  let reversed = 0;
  for (const ev of events.data.filter((e) => !e.reversed)) {
    const res = await reverseStockEvent(ev.id, makeIdempotencyKey());
    if (!res.ok) return reversed > 0 && res.reason === 'already_reversed' ? { ok: true, data: { reversed } } : res;
    reversed += 1;
  }
  return { ok: true, data: { reversed } };
}
