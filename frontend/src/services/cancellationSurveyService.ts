/**
 * Cancellation survey API: the renewal state of the current subscription and
 * one answer (or skip) per paid period. Neither call changes a plan or access.
 *
 *   GET  /api/me/subscription
 *   POST /api/me/cancellation-feedback   Idempotency-Key
 */

import * as Crypto from 'expo-crypto';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

export const CANCELLATION_REASONS = [
  'too_expensive',
  'not_used_enough',
  'adding_takes_time',
  'missing_feature',
  'something_broke',
  'only_trying',
  'other',
] as const;

export type CancellationReason = (typeof CANCELLATION_REASONS)[number];
export type CancellationSource = 'in_app' | 'store_settings';

export interface SurveySubscription {
  active: boolean;
  /** The store's verified renewal setting; null until a store has reported it. */
  autoRenew: boolean | null;
  productId: string | null;
  currentPeriodEnd: string | null;
  /** An answer or a skip is already stored for this paid period. */
  feedbackThisPeriod: boolean;
}

function token(): string | undefined {
  return useAuthStore.getState().session?.access_token;
}

function feedbackKey(): string {
  try {
    return `cancel-${Crypto.randomUUID()}`;
  } catch {
    return `cancel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export async function fetchSurveySubscription(): Promise<SurveySubscription | null> {
  const accessToken = token();
  if (!accessToken) return null;
  try {
    const res = await apiClient.get<SurveySubscription>('/api/me/subscription', accessToken, false, 10000);
    if (!res.success || !res.data) return null;
    const d = res.data;
    return {
      active: d.active === true,
      autoRenew: typeof d.autoRenew === 'boolean' ? d.autoRenew : null,
      productId: d.productId ?? null,
      currentPeriodEnd: d.currentPeriodEnd ?? null,
      feedbackThisPeriod: d.feedbackThisPeriod === true,
    };
  } catch {
    return null;
  }
}

export async function submitCancellationFeedback(input: {
  reason: CancellationReason | 'skipped';
  source: CancellationSource;
  comment?: string;
}): Promise<boolean> {
  const accessToken = token();
  if (!accessToken) return false;
  const body: Record<string, string> = { reason: input.reason, source: input.source };
  const comment = input.comment?.trim();
  if (comment && input.reason !== 'skipped') body.comment = comment;
  try {
    const res = await apiClient.post('/api/me/cancellation-feedback', body, accessToken, 15000, {
      userAction: true,
      headers: { 'Idempotency-Key': feedbackKey() },
    });
    return !!res.success;
  } catch {
    return false;
  }
}
