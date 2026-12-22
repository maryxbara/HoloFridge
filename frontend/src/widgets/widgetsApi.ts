/**
 * `/api/widgets` client. GET seeds the tier defaults on the server the first
 * time; PUT replaces the layout and answers 204, 400 INVALID_LAYOUT or
 * 403 ENTITLEMENT_REQUIRED (enabling a widget above the tier).
 */

import { apiClient } from '@/services/api';
import { normalizePlanId } from '@/features/subscription/plans';
import type { Tier, UserWidget } from './registry';

export type FetchLayoutResult = { ok: true; tier: Tier; widgets: UserWidget[] } | { ok: false; reason: 'network' | 'server' };

/**
 * apiClient keeps only `code` / `errorCode` from an error body, so the refused
 * widget is worked out by the caller from the layout it tried to save.
 */
export type SaveLayoutResult = { ok: true } | { ok: false; reason: 'entitlement' | 'invalid' | 'network' | 'server' };

export async function fetchWidgetLayout(token: string): Promise<FetchLayoutResult> {
  const res = await apiClient.get<{ tier?: string; widgets?: UserWidget[] }>('/api/widgets', token, false);
  if (!res.success || !res.data || !Array.isArray(res.data.widgets)) {
    return { ok: false, reason: res.code || res.errorCode ? 'server' : 'network' };
  }
  return { ok: true, tier: normalizePlanId(res.data.tier), widgets: res.data.widgets };
}

export async function saveWidgetLayout(token: string, layout: readonly UserWidget[]): Promise<SaveLayoutResult> {
  const res = await apiClient.put<unknown>('/api/widgets', layout, token);
  if (res.success) return { ok: true };
  const code = res.errorCode ?? res.code;
  if (code === 'ENTITLEMENT_REQUIRED') return { ok: false, reason: 'entitlement' };
  if (code === 'INVALID_LAYOUT') return { ok: false, reason: 'invalid' };
  return { ok: false, reason: code ? 'server' : 'network' };
}
