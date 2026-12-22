/**
 * /api/academy client. Writes carry an Idempotency-Key chosen once by the
 * outbox, so a retry after a lost connection is replayed, never paid twice.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import type { AcademyCertificate, AcademyState, Choice, CompleteResult, LessonPayload } from './lesson';

export const token = () => useAuthStore.getState().session?.access_token;

export type AcademyFailReason = 'network' | 'locked' | 'invalid' | 'disabled' | 'server';
export type AcademyResult<T> = { ok: true; data: T } | { ok: false; reason: AcademyFailReason; code?: string };

/** A failure the same request can never fix: drop it from the outbox. */
export function isFinal(reason: AcademyFailReason): boolean {
  return reason === 'locked' || reason === 'invalid';
}

function fail(res: { code?: string; errorCode?: string }): { ok: false; reason: AcademyFailReason; code?: string } {
  const code = res.code ?? res.errorCode ?? '';
  if (!code) return { ok: false, reason: 'network' };
  if (code === 'FEATURE_DISABLED') return { ok: false, reason: 'disabled', code };
  if (['NODE_LOCKED', 'PREMIUM_REQUIRED', 'PATH_NOT_FINISHED', 'ALREADY_PREMIUM', 'GIFT_ALREADY_CLAIMED', 'PRACTICE_LIMIT', 'TASK_NOT_DONE', 'LESSON_LOCKED', 'LEVEL_LOCKED', 'EXAM_LOCKED', 'EXAM_TRIED_TODAY', 'EXAM_NOT_READY', 'DAILY_LIMIT', 'FILM_REQUIRED', 'FILM_NOT_NEEDED'].includes(code)) return { ok: false, reason: 'locked', code };
  if (code.startsWith('INVALID') || ['KEY_REUSED', 'IDEMPOTENCY_KEY_REQUIRED', 'QUESTION_NOT_FOUND', 'NODE_NOT_FOUND', 'NODE_DATE_MISMATCH', 'LESSON_NOT_FOUND', 'LEVEL_NOT_FOUND'].includes(code)) return { ok: false, reason: 'invalid', code };
  return { ok: false, reason: 'server', code };
}

export const wrap = <T>(res: { success: boolean; data?: T; code?: string; errorCode?: string }): AcademyResult<T> =>
  res.success && res.data !== undefined ? { ok: true, data: res.data } : fail(res);

export async function fetchAccess(): Promise<AcademyResult<{ academy: boolean; gift: boolean; v2?: boolean; preview?: boolean }>> {
  return wrap(await apiClient.get('/api/academy/access', token(), false));
}

/** academy_v2 only; the server answers 503 while the flag is off. */
export async function fetchCertificates(): Promise<AcademyResult<{ certificates: AcademyCertificate[] }>> {
  return wrap(await apiClient.get('/api/academy/certificates', token(), false));
}

/** The active free action streak in days (academy_v2 only), for the Home rank widget. */
export async function fetchStreak(): Promise<AcademyResult<{ days: number }>> {
  return wrap(await apiClient.get('/api/academy/streak', token(), false));
}

export async function fetchState(date: string): Promise<AcademyResult<AcademyState>> {
  return wrap(await apiClient.get(`/api/academy/state?date=${date}`, token(), false));
}

export async function fetchLesson(nodeId: string, date: string, lang: string): Promise<AcademyResult<LessonPayload>> {
  return wrap(await apiClient.get(`/api/academy/lesson/${encodeURIComponent(nodeId)}?date=${date}&lang=${encodeURIComponent(lang)}`, token(), false));
}

export interface AnswerBody {
  node_id: string;
  date: string;
  question_key: string;
  choice: Choice;
  first_try: boolean;
}

export async function postAnswer(body: AnswerBody, key: string): Promise<AcademyResult<{ correct: boolean; answer: Choice; new_card: string | null }>> {
  return wrap(await apiClient.post('/api/academy/answer', body, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

export interface CompleteBody {
  node_id: string;
  date: string;
  rescue_keys?: string[];
  /** A First Week task done before the node was reached; the server checks it. */
  auto?: true;
  /** A milestone video played to the end; only then it pays its XP. */
  watched?: true;
}

export async function postComplete(body: CompleteBody, key: string): Promise<AcademyResult<CompleteResult>> {
  return wrap(await apiClient.post('/api/academy/complete', body, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

export async function postGift(featureKey: string, key: string): Promise<AcademyResult<{ feature_key: string; granted_at: string; expires_at: string }>> {
  return wrap(await apiClient.post('/api/academy/gift', { feature_key: featureKey }, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

/** Testers only (the server checks ACADEMY_TESTER_IDS): opens the next path day now. */
export async function postTesterNextDay(date: string, key: string): Promise<AcademyResult<{ moved: number }>> {
  return wrap(await apiClient.post('/api/academy/tester/next-day', { date }, token(), 10000, { headers: { 'Idempotency-Key': key } }));
}

/** Catalog keys for names (fridge items, recipe ingredients), in order; null when unknown. */
export async function postMatch(names: string[]): Promise<AcademyResult<{ keys: (string | null)[] }>> {
  return wrap(await apiClient.post('/api/academy/match', { names }, token(), 10000));
}

export type AtlasChip = 'veg' | 'fruit' | 'dairy' | 'fish' | 'meat' | 'grains' | 'legumes' | 'nuts' | 'herbs' | 'other';

export interface AtlasEntry {
  product_key: string;
  number: number;
  chip: AtlasChip;
  learned: boolean;
  /** Null for a locked card, which shows "?". */
  name: string | null;
}

export interface ShelfWindow {
  min_days: number;
  max_days: number;
}

export interface ProductCard {
  product_key: string;
  number: number;
  chip: AtlasChip;
  name: string;
  learned: boolean;
  cooked: boolean;
  storage: { place: 'fridge' | 'counter' | 'freezer' | null; fridge: ShelfWindow | null; freezer: ShelfWindow | null; pantry: ShelfWindow | null; note_key: string | null; source_ref: string } | null;
  per_100g: { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null; fibre: number | null; sugars: number | null; source_ref: string } | null;
}

const apiLang = (lang: string) => encodeURIComponent(lang === 'uk' ? 'ua' : lang);

export async function fetchAtlas(lang: string): Promise<AcademyResult<{ total: number; learned: number; products: AtlasEntry[] }>> {
  return wrap(await apiClient.get(`/api/academy/atlas?lang=${apiLang(lang)}`, token(), false));
}

export async function fetchProduct(productKey: string, lang: string): Promise<AcademyResult<ProductCard>> {
  return wrap(await apiClient.get(`/api/academy/product/${encodeURIComponent(productKey)}?lang=${apiLang(lang)}`, token(), false));
}
