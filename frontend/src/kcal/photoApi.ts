/**
 * Photo meal (A6, S6b). Capture → compress (1,280 px long edge, JPEG 0.7) →
 * signed upload to the private `meal-photos/{uid}/{uuid}.jpg` → analyze →
 * preview → confirm with one Idempotency-Key per attempt.
 *
 * Nothing here logs paths, URLs or nutrition values.
 */

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { apiClient } from '@/services/api';
import { useLanguageStore } from '@/store/useLanguageStore';
import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import type { FoodSource, Meal, MealSlot } from './types';
import type { ApiFail, ApiResult } from './mealsApi';

export const PHOTO_LONG_EDGE = 1280;
export const PHOTO_QUALITY = 0.7;

export interface PreviewItem {
  idx: number;
  name: string;
  name_en: string;
  grams: number;
  confidence: 'low' | 'med' | 'high';
  /** 'ai': no database had it; Holo's own estimate, checked by the server. */
  db_source: FoodSource | 'ai' | 'unmatched';
  db_ref: string | null;
  food_name: string | null;
  inventory_item_id: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  presets: [number, number, number];
  /** Counted as the closest everyday food (`food_name`); the dish itself had no match. */
  estimate?: boolean;
  /** The realistic gram range and the most probable amount (server, photo rows only). */
  grams_min?: number;
  grams_max?: number;
  grams_recommended?: number;
}

export interface PhotoPreview {
  preview_id: string;
  items: PreviewItem[];
  totals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  kcal_low: number | null;
  kcal_high: number | null;
  /** The meal at every row's grams_min / grams_max (server); absent on older and typed previews. */
  range?: { kcal_min: number; kcal_max: number } | null;
  /** The meal at every row's grams_recommended (server). */
  recommended?: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  is_estimate: true;
  expires_in: number;
}

export type ConfirmItem =
  | {
      idx: number;
      grams: number;
      db_source?: FoodSource;
      db_ref?: string;
      inventory_item_id?: string | null;
    }
  /** The row replaced with the user's own product: their name and per-100 g values, the server does the arithmetic. */
  | {
      idx: number;
      grams: number;
      db_source: 'user';
      name: string;
      per_100g: { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number };
      inventory_item_id?: string | null;
    };

export type PhotoFail = ApiFail | { ok: false; reason: 'not_food' | 'limit' | 'consent' | 'expired'; message?: string };
export type PhotoResult<T> = { ok: true; data: T } | PhotoFail;

const token = () => useAuthStore.getState().session?.access_token;

function fail(res: { code?: string; errorCode?: string; message?: string }): PhotoFail {
  const code = res.code ?? res.errorCode ?? '';
  switch (code) {
    case 'NOT_FOOD':
      return { ok: false, reason: 'not_food', message: res.message };
    case 'AI_LIMIT_REACHED':
      return { ok: false, reason: 'limit', message: res.message };
    case 'AI_CONSENT_REQUIRED':
      return { ok: false, reason: 'consent', message: res.message };
    case 'PREVIEW_EXPIRED':
      return { ok: false, reason: 'expired', message: res.message };
    case 'feature_locked':
      return { ok: false, reason: 'locked', message: res.message };
    case 'PROVIDER_UNAVAILABLE':
    case 'STORAGE_UNAVAILABLE':
    case 'COMMIT_STORE_UNAVAILABLE':
      return { ok: false, reason: 'provider', message: res.message };
    case 'PHOTO_NOT_FOUND':
    case 'MEAL_NOT_FOUND':
      return { ok: false, reason: 'not_found', message: res.message };
  }
  if (code.startsWith('INVALID') || code === 'ITEM_UNMATCHED' || code === 'KEY_REUSED') return { ok: false, reason: 'invalid', message: res.message };
  if (!code) return { ok: false, reason: 'network', message: res.message };
  return { ok: false, reason: 'server', message: res.message };
}

/** Resize to the long edge and re-encode; returns a local file URI. */
export async function compressPhoto(uri: string, size?: { width: number; height: number }): Promise<string> {
  const landscape = !size || size.width >= size.height;
  const result = await ImageManipulator.manipulateAsync(uri, [{ resize: landscape ? { width: PHOTO_LONG_EDGE } : { height: PHOTO_LONG_EDGE } }], {
    compress: PHOTO_QUALITY,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
}

export async function requestUploadUrl(): Promise<PhotoResult<{ bucket: string; path: string; token: string }>> {
  const res = await apiClient.post<{ bucket: string; path: string; token: string }>('/api/meals/photo/upload-url', {}, token(), 15000, { userAction: true });
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

/**
 * The compressed file as an upload body. On the phone this is the raw bytes:
 * storage-js wraps a `Blob` in multipart `FormData`, and React Native's
 * `FormData` cannot carry a Blob part, so a Blob upload fails before it leaves
 * the device (same reason the avatar upload in ProfileScreen reads bytes). A
 * typed array goes out as a plain PUT body, which RN's fetch supports. The web
 * build keeps the Blob, where both work.
 */
async function uploadBody(uri: string): Promise<Blob | Uint8Array> {
  if (Platform.OS === 'web') return (await fetch(uri)).blob();
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Compress + upload. Returns the storage path to analyze. */
export async function uploadPhoto(localUri: string, size?: { width: number; height: number }): Promise<PhotoResult<{ path: string }>> {
  const target = await requestUploadUrl();
  if (!target.ok) return target;
  try {
    const compressed = await compressPhoto(localUri, size);
    const body = await uploadBody(compressed);
    const { error } = await supabase.storage.from(target.data.bucket).uploadToSignedUrl(target.data.path, target.data.token, body, { contentType: 'image/jpeg', upsert: false });
    if (error) return { ok: false, reason: 'provider' };
    return { ok: true, data: { path: target.data.path } };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** `includeFamily`: the app shows family items, so plate items may link to a family member's fridge items. */
export async function analyzePhoto(path: string, opts: { includeFamily?: boolean } = {}): Promise<PhotoResult<PhotoPreview>> {
  // Item names come back in the app language (same source of truth as chat).
  const language = useLanguageStore.getState().language || 'en';
  const body = opts.includeFamily ? { path, language, include_family: true } : { path, language };
  const res = await apiClient.post<PhotoPreview>('/api/meals/photo/analyze', body, token(), 45000, { userAction: true });
  return res.success && res.data ? { ok: true, data: res.data } : fail(res as any);
}

export async function confirmPhotoMeal(body: { preview_id: string; slot: MealSlot; items: ConfirmItem[] }, idempotencyKey: string): Promise<PhotoResult<{ meal: Meal; offer_fridge_update: boolean }>> {
  const res = await apiClient.post<{ meal: Meal; offer_fridge_update: boolean }>('/api/meals/photo/confirm', body, token(), 20000, { userAction: true, headers: { 'Idempotency-Key': idempotencyKey } });
  return res.success && res.data?.meal ? { ok: true, data: res.data } : fail(res as any);
}

/** Client-side mirror of the server range rule, for live updates while the user moves gram chips. */
export function previewTotals(items: readonly (Pick<PreviewItem, 'idx' | 'grams' | 'kcal' | 'confidence'> & { db_source: string })[], grams: Record<number, number>): { kcal: number; low: number | null; high: number | null } {
  let kcal = 0;
  let low = 0;
  let high = 0;
  let hasLow = false;
  for (const it of items) {
    if (it.db_source === 'unmatched') continue;
    const g = grams[it.idx] ?? it.grams;
    // Rounded per row, as the server totals a meal, so the figure on screen is the one logged.
    const k = it.grams > 0 ? Math.round((it.kcal * g) / it.grams) : 0;
    kcal += k;
    if (it.confidence === 'low') {
      hasLow = true;
      low += k * 0.7;
      high += k * 1.3;
    } else {
      low += k;
      high += k;
    }
  }
  const r = (n: number) => Math.round(n);
  return { kcal: r(kcal), low: hasLow ? r(low) : null, high: hasLow ? r(high) : null };
}

export type { ApiResult };
