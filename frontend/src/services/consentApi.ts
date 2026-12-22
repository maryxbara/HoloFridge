/**
 * Consent routes (Holo upgrade S8, B4.6, R-answers Q11). The server stamps the
 * time and stores the version the user saw. AI consent and health consent are
 * two separate answers and never touch each other's columns.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

/** Must match backend/src/consent/versions.ts; bumped together when the text changes. */
export const AI_CONSENT_VERSION = '2026-11';
export const HEALTH_CONSENT_VERSION = '2026-10';

export type ProcessorKey = 'openai_eu' | 'google_vision' | 'fatsecret' | 'open_food_facts' | 'usda';

export interface ConsentState {
  ai: { accepted: boolean | null; at: string | null; version: string | null; current_version: string; needs_update: boolean; processors: { key: ProcessorKey; role: string; region: string; personalData: boolean }[] };
  health: { accepted: boolean; at: string | null; version: string | null; current_version: string; connected: boolean };
}

export type ConsentResult = { ok: true; data: ConsentState } | { ok: false; reason: 'network' | 'server' | 'unauthorized' | 'consent_required' };

const token = () => useAuthStore.getState().session?.access_token;

function fail(res: { code?: string; errorCode?: string; error?: string }): ConsentResult {
  const code = res.code ?? res.errorCode ?? res.error ?? '';
  if (code === 'authentication_required') return { ok: false, reason: 'unauthorized' };
  if (code === 'HEALTH_CONSENT_REQUIRED') return { ok: false, reason: 'consent_required' };
  return { ok: false, reason: code ? 'server' : 'network' };
}

export async function fetchConsent(): Promise<ConsentResult> {
  const res = await apiClient.get<ConsentState>('/api/consent', token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function postAiConsent(accepted: boolean): Promise<ConsentResult> {
  const res = await apiClient.post<ConsentState>('/api/consent/ai', { accepted, version: AI_CONSENT_VERSION }, token(), 10000, { userAction: true });
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function postHealthConsent(accepted: boolean): Promise<ConsentResult> {
  const res = await apiClient.post<ConsentState>('/api/consent/health', { accepted, version: HEALTH_CONSENT_VERSION }, token(), 10000, { userAction: true });
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/** Only the boolean ever leaves the device (B4.5). */
export async function postHealthConnection(connected: boolean): Promise<{ ok: true } | { ok: false; reason: 'network' | 'server' | 'unauthorized' | 'consent_required' }> {
  const res = await apiClient.post<null>('/api/consent/health/connection', { connected }, token(), 10000, { userAction: true });
  return res.success ? { ok: true } : (fail(res as any) as any);
}
