/**
 * POST /api/inventory/nutrition/enrich (backend nutrition/enrich.ts): the
 * server fills empty per-100 nutrition on the caller's own fridge items from
 * the food databases, and for Premium with AI allowed from the model, labelled
 * 'estimated'. It writes only rows whose four values are still empty, so a
 * value the user saves meanwhile always wins.
 */

import * as Crypto from 'expo-crypto';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

/** The server's per-request ceiling. */
export const ENRICH_MAX_IDS = 25;

export type EnrichStatus = 'kept' | 'too_soon' | 'filled' | 'unavailable' | 'retry_later' | 'not_found' | 'changed';

export interface EnrichedNutrition {
  id: string;
  calories_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fat_per_100g: number | null;
  nutrition_source: string | null;
  nutrition_ref: string | null;
  nutrition_checked_at: string | null;
  nutrition_flags: string[] | null;
}

export interface EnrichResult {
  id: string;
  status: EnrichStatus;
  item: EnrichedNutrition | null;
}

function idempotencyKey(): string {
  try {
    return `enrich-${Crypto.randomUUID()}`;
  } catch {
    return `enrich-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

const toNumber = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Postgres numerics arrive as strings; the store keeps numbers. */
function parseItem(raw: any): EnrichedNutrition | null {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    calories_per_100g: toNumber(raw.calories_per_100g),
    protein_per_100g: toNumber(raw.protein_per_100g),
    carbs_per_100g: toNumber(raw.carbs_per_100g),
    fat_per_100g: toNumber(raw.fat_per_100g),
    nutrition_source: raw.nutrition_source ?? null,
    nutrition_ref: raw.nutrition_ref ?? null,
    nutrition_checked_at: raw.nutrition_checked_at ?? null,
    nutrition_flags: Array.isArray(raw.nutrition_flags) ? raw.nutrition_flags : null,
  };
}

/** Null when signed out, offline or the server could not answer. */
export async function enrichInventoryNutrition(ids: string[], language?: string | null): Promise<EnrichResult[] | null> {
  const token = useAuthStore.getState().session?.access_token;
  if (!token || ids.length === 0) return null;
  const body = { ids: ids.slice(0, ENRICH_MAX_IDS), ...(language ? { language } : {}) };
  const res = await apiClient.post<{ items?: unknown[] }>('/api/inventory/nutrition/enrich', body, token, 30000, {
    headers: { 'Idempotency-Key': idempotencyKey() },
  });
  if (!res.success || !Array.isArray(res.data?.items)) return null;
  return res.data.items
    .map((r: any) => (r && typeof r.id === 'string' ? { id: r.id, status: r.status as EnrichStatus, item: parseItem(r.item) } : null))
    .filter((r): r is EnrichResult => r !== null);
}
