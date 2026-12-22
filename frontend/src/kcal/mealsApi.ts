/**
 * Thin wrappers over the S3/S4 server endpoints. Every call returns a
 * discriminated result so screens never branch on HTTP details. Nothing here
 * logs food names or nutrition values.
 */

import i18next from 'i18next';
import * as Crypto from 'expo-crypto';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { EligibleRecipe, Food, GoalBody, LogMealBody, Meal, MealDay, MealSummary, MealWeek, NutritionGoal, SavedMeal, SavedMealItem, UpdateMealBody, WeightGoalBody } from './types';

export type ApiFail = { ok: false; reason: 'locked' | 'network' | 'provider' | 'invalid' | 'not_found' | 'rate_limited' | 'server' | 'unavailable'; requiredPlan?: 'standard' | 'premium'; message?: string };
export type ApiResult<T> = { ok: true; data: T } | ApiFail;

const token = () => useAuthStore.getState().session?.access_token;

function fail(res: { code?: string; errorCode?: string; message?: string }): ApiFail {
  const code = res.code ?? res.errorCode ?? '';
  if (code === 'feature_locked' || code === 'PREMIUM_REQUIRED') return { ok: false, reason: 'locked', message: res.message };
  if (code === 'PROVIDER_UNAVAILABLE' || code === 'COMMIT_STORE_UNAVAILABLE') return { ok: false, reason: 'provider', message: res.message };
  if (code === 'SAVED_MEALS_UNAVAILABLE') return { ok: false, reason: 'unavailable', message: res.message };
  if (code === 'RATE_LIMITED' || code === 'rate_limit_exceeded') return { ok: false, reason: 'rate_limited', message: res.message };
  if (code === 'NOT_FOUND' || code === 'RECIPE_NOT_ELIGIBLE') return { ok: false, reason: 'not_found', message: res.message };
  if (code.startsWith('INVALID') || code === 'ITEM_UNMATCHED' || code === 'KEY_REUSED') return { ok: false, reason: 'invalid', message: res.message };
  if (!code) return { ok: false, reason: 'network', message: res.message };
  return { ok: false, reason: 'server', message: res.message };
}

/** Day totals, meals and the goal. `offset` = device getTimezoneOffset() so the server slices the civil day. */
export async function fetchDay(date: string, offsetMinutes: number = new Date().getTimezoneOffset(), lang: string | undefined = i18next.language): Promise<ApiResult<MealDay>> {
  const langQ = lang ? `&lang=${encodeURIComponent(lang)}` : '';
  const res = await apiClient.get<MealDay>(`/api/meals?date=${encodeURIComponent(date)}&offset=${offsetMinutes}${langQ}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/** S16: seven civil days from `start` with per-day totals and the target. */
export async function fetchWeek(start: string, offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<MealWeek>> {
  const res = await apiClient.get<MealWeek>(`/api/meals/week?start=${encodeURIComponent(start)}&offset=${offsetMinutes}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/** Analytics: meal totals for the civil days `from`..`to` (inclusive, ≤ 92 days). Standard and up. */
export async function fetchMealSummary(from: string, to: string, offsetMinutes: number = new Date().getTimezoneOffset()): Promise<ApiResult<MealSummary>> {
  const res = await apiClient.get<MealSummary>(`/api/meals/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&offset=${offsetMinutes}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/** S16 saved meals: `unavailable` until the table exists (S21); the client hides the section then. */
export async function fetchSavedMeals(): Promise<ApiResult<SavedMeal[]>> {
  const res = await apiClient.get<{ meals: SavedMeal[] }>('/api/saved-meals', token(), false);
  return res.success && res.data ? { ok: true, data: res.data.meals } : fail(res as any);
}

export async function createSavedMeal(body: { name: string; items: SavedMealItem[] }): Promise<ApiResult<SavedMeal>> {
  const res = await apiClient.post<{ meal: SavedMeal }>('/api/saved-meals', body, token(), 15000, { userAction: true });
  return res.success && res.data?.meal ? { ok: true, data: res.data.meal } : fail(res as any);
}

export async function deleteSavedMeal(id: string): Promise<ApiResult<null>> {
  const res = await apiClient.delete<null>(`/api/saved-meals/${encodeURIComponent(id)}`, token(), { userAction: true });
  return res.success ? { ok: true, data: null } : fail(res as any);
}

export async function logMeal(body: LogMealBody, idempotencyKey: string): Promise<ApiResult<Meal>> {
  const res = await apiClient.post<{ meal: Meal }>('/api/meals', body, token(), 15000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success && res.data?.meal ? { ok: true, data: res.data.meal } : fail(res as any);
}

/** Edit a logged meal (slot, grams per kept item, or the recipe portion). The server recomputes every number. */
export async function updateMeal(id: string, body: UpdateMealBody, idempotencyKey: string): Promise<ApiResult<Meal>> {
  const res = await apiClient.patch<{ meal: Meal }>(`/api/meals/${encodeURIComponent(id)}`, body, token(), 15000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success && res.data?.meal ? { ok: true, data: res.data.meal } : fail(res as any);
}

export async function deleteMeal(id: string): Promise<ApiResult<null>> {
  const res = await apiClient.delete<null>(`/api/meals/${encodeURIComponent(id)}`, token(), { userAction: true });
  return res.success ? { ok: true, data: null } : fail(res as any);
}

export async function fetchEligibleRecipes(q: string, lang: string | undefined = i18next.language): Promise<ApiResult<EligibleRecipe[]>> {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (lang) params.set('lang', lang);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await apiClient.get<{ recipes: EligibleRecipe[] }>(`/api/meals/recipes${query}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data.recipes } : fail(res as any);
}

export async function searchFoods(q: string, mode: 'fridge' | 'meal', language?: string): Promise<ApiResult<{ items: Food[]; attribution: string }>> {
  const code = (language ?? '').slice(0, 2).toLowerCase();
  const lang = /^[a-z]{2}$/.test(code) ? `&language=${code === 'ua' ? 'uk' : code}` : '';
  const res = await apiClient.get<{ items: Food[]; attribution: string }>(`/api/foods/search?q=${encodeURIComponent(q)}&mode=${mode}${lang}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function lookupBarcode(gtin: string): Promise<ApiResult<{ food: Food; attribution: string }>> {
  const res = await apiClient.get<{ food: Food; attribution: string }>(`/api/foods/barcode/${encodeURIComponent(gtin)}`, token(), false);
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function fetchGoal(): Promise<ApiResult<NutritionGoal | null>> {
  const res = await apiClient.get<{ goal: NutritionGoal | null }>('/api/nutrition/goal', token(), false);
  return res.success && res.data ? { ok: true, data: res.data.goal } : fail(res as any);
}

export async function saveGoal(body: GoalBody): Promise<ApiResult<NutritionGoal>> {
  const res = await apiClient.put<{ goal: NutritionGoal }>('/api/nutrition/goal', body, token(), { userAction: true });
  return res.success && res.data?.goal ? { ok: true, data: res.data.goal } : fail(res as any);
}

/** Goal weight + pace (13 Oct); `apply` is the only thing that changes the kcal target. */
export async function saveWeightGoal(body: WeightGoalBody): Promise<ApiResult<NutritionGoal>> {
  const res = await apiClient.put<{ goal: NutritionGoal }>('/api/nutrition/weight-goal', body, token(), { userAction: true });
  return res.success && res.data?.goal ? { ok: true, data: res.data.goal } : fail(res as any);
}

/** One key per Log meal attempt; a retry of the same attempt reuses it (B4.5). */
export function makeIdempotencyKey(): string {
  try {
    return `meal-${Crypto.randomUUID()}`;
  } catch {
    return `meal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}
