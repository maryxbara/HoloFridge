/**
 * /api/academy/v3 client. A write's Idempotency-Key is chosen once by the
 * screen and kept for its retries, so a lost reply is replayed, never paid twice.
 */

import { apiClient } from '@/services/api';
import { token, wrap, type AcademyResult } from '../api';
import type { V3Choice, V3CompleteResult, V3Exam, V3ExamAnswer, V3ExamResult, V3FilmResult, V3LessonPayload, V3LevelName, V3LevelView, V3TrackId, V3Tracks } from './types';

/** `as`: the local Preview reads as another plan; the server ignores it outside ACADEMY_V2_FORCE. */
export type PreviewPlan = 'free' | 'standard' | 'premium';
const q = (date: string, lang: string, as?: PreviewPlan) => `date=${date}&lang=${encodeURIComponent(lang)}${as ? `&as=${as}` : ''}`;
const keyed = (key: string) => ({ headers: { 'Idempotency-Key': key } });

export async function fetchTracks(date: string, lang: string, as?: PreviewPlan): Promise<AcademyResult<V3Tracks>> {
  return wrap(await apiClient.get(`/api/academy/v3/tracks?${q(date, lang, as)}`, token(), false));
}

export async function fetchLevel(track: V3TrackId, level: V3LevelName, date: string, lang: string, as?: PreviewPlan): Promise<AcademyResult<V3LevelView>> {
  return wrap(await apiClient.get(`/api/academy/v3/level/${track}/${level}?${q(date, lang, as)}`, token(), false));
}

export async function fetchV3Lesson(id: string, date: string, lang: string, as?: PreviewPlan, peek = false): Promise<AcademyResult<V3LessonPayload>> {
  return wrap(await apiClient.get(`/api/academy/v3/lesson/${encodeURIComponent(id)}?${q(date, lang, as)}${peek ? '&peek=1' : ''}`, token(), false));
}

export async function postV3Complete(body: { lesson_id: string; date: string }, key: string): Promise<AcademyResult<V3CompleteResult>> {
  return wrap(await apiClient.post('/api/academy/v3/complete', body, token(), 10000, keyed(key)));
}

/** Standard: the film before lesson 2 or 3 was watched. */
export async function postV3Film(body: { date: string; slot: number }, key: string): Promise<AcademyResult<V3FilmResult>> {
  return wrap(await apiClient.post('/api/academy/v3/film', body, token(), 10000, keyed(key)));
}

export async function fetchV3Exam(track: V3TrackId, level: V3LevelName, date: string, lang: string): Promise<AcademyResult<V3Exam>> {
  return wrap(await apiClient.get(`/api/academy/v3/exam/${track}/${level}?${q(date, lang)}`, token(), false));
}

export interface V3AnswerBody {
  track: V3TrackId;
  level: V3LevelName;
  date: string;
  question_key: string;
  choice: V3Choice;
  first_try: boolean;
}

export async function postV3ExamAnswer(body: V3AnswerBody, key: string, lang: string): Promise<AcademyResult<V3ExamAnswer>> {
  return wrap(await apiClient.post(`/api/academy/v3/exam/answer?lang=${encodeURIComponent(lang)}`, body, token(), 10000, keyed(key)));
}

export async function postV3ExamComplete(body: { track: V3TrackId; level: V3LevelName; date: string }, key: string): Promise<AcademyResult<V3ExamResult>> {
  return wrap(await apiClient.post('/api/academy/v3/exam/complete', body, token(), 10000, keyed(key)));
}
