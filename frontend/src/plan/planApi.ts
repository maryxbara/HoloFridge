/**
 * Meal plan v2 API (S21): `/api/meal-plans/week|today|:id/slots/:slot/log`.
 * Same result shape as kcal/mealsApi so screens handle failures the same way.
 * Mutations carry an Idempotency-Key; nothing here computes nutrition.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { ApiFail, ApiResult } from '@/kcal/mealsApi';
import type { Meal } from '@/kcal/types';
import type { MealSlot, PlanMeal, PlanToday, PlanWeek } from './types';

const token = () => useAuthStore.getState().session?.access_token;
/**
 * The language the app is showing, sent with every plan call so dish titles
 * come back in it: a stored plan keeps the title it was written with, and the
 * saved server setting can lag behind the device (13 Oct). The server maps the
 * app's 'ua' to the library's 'uk'. Required lazily, as `syncLanguageToServer`
 * does: the language store initialises i18next, which the widget tests mock.
 */
const lang = (): string => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useLanguageStore } = require('@/store/useLanguageStore') as typeof import('@/store/useLanguageStore');
    return useLanguageStore.getState().language || 'en';
  } catch {
    return 'en';
  }
};

function fail(res: { code?: string; errorCode?: string; error?: string; message?: string; requiredPlan?: 'standard' | 'premium' }): ApiFail {
  const code = res.code ?? res.errorCode ?? res.error ?? '';
  if (code === 'feature_locked' || code === 'PREMIUM_REQUIRED') return { ok: false, reason: 'locked', requiredPlan: res.requiredPlan ?? 'premium', message: res.message };
  if (code === 'AI_CONSENT_REQUIRED') return { ok: false, reason: 'locked', message: res.message };
  if (code === 'PROVIDER_UNAVAILABLE' || code === 'COMMIT_STORE_UNAVAILABLE') return { ok: false, reason: 'provider', message: res.message };
  if (code === 'NO_INVENTORY' || code === 'PLAN_SLOT_UNGROUNDED') return { ok: false, reason: 'unavailable', message: res.message };
  if (code === 'ai_cost_cap_reached' || code === 'RATE_LIMITED' || code === 'rate_limit_exceeded') return { ok: false, reason: 'rate_limited', message: res.message };
  if (code === 'NOT_FOUND') return { ok: false, reason: 'not_found', message: res.message };
  if (code.startsWith('INVALID') || code === 'ITEM_UNMATCHED' || code === 'KEY_REUSED' || code === 'IDEMPOTENCY_KEY_REQUIRED') return { ok: false, reason: 'invalid', message: res.message };
  if (!code) return { ok: false, reason: 'network', message: res.message };
  return { ok: false, reason: 'server', message: res.message };
}

export async function fetchToday(offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<PlanToday>> {
  const res = await apiClient.get<PlanToday>(`/api/meal-plans/today?offset=${offsetMinutes}&lang=${encodeURIComponent(lang())}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/** The v2 plan covering today, or null when there is none. */
export async function fetchCurrentWeek(offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<PlanWeek | null>> {
  const res = await apiClient.get<{ date: string; plan: PlanWeek | null }>(`/api/meal-plans/week/current?offset=${offsetMinutes}&lang=${encodeURIComponent(lang())}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data.plan } : fail(res as any);
}

/** One model call on the server; Premium + AI consent. 30 s: seven days take a while. */
export async function generateWeek(startDate: string, idempotencyKey: string, offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<PlanWeek>> {
  const res = await apiClient.post<{ plan: PlanWeek }>('/api/meal-plans/week', { start_date: startDate, offset: offsetMinutes, lang: lang() }, token(), 30000, {
    userAction: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return res.success && res.data?.plan ? { ok: true, data: res.data.plan } : fail(res as any);
}

/** Holo re-picks one date's three slots (10 Oct); the plan covering it comes back, or a new one-day plan. */
export async function generateDay(date: string, idempotencyKey: string, offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<PlanWeek>> {
  const res = await apiClient.post<{ plan: PlanWeek; date: string }>('/api/meal-plans/day', { date, offset: offsetMinutes, lang: lang() }, token(), 30000, {
    userAction: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return res.success && res.data?.plan ? { ok: true, data: res.data.plan } : fail(res as any);
}

export async function logSlot(planId: string, slot: MealSlot, body: { date: string; portion?: 0.5 | 1 | 1.5; recipe_key?: string }, idempotencyKey: string): Promise<ApiResult<{ meal: Meal; plan_meal: PlanMeal }>> {
  const res = await apiClient.post<{ meal: Meal; plan_meal: PlanMeal }>(`/api/meal-plans/${encodeURIComponent(planId)}/slots/${slot}/log`, body, token(), 15000, {
    userAction: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return res.success && res.data?.meal ? { ok: true, data: res.data } : fail(res as any);
}
