/**
 * /api/coach client (coach_space). Reads answer `link: null` without a
 * trainer. Writes carry an Idempotency-Key chosen once per tap, so a retry is
 * replayed, never applied twice.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { newKey } from '@/academy/outbox';
import { exerciseMedia } from '@/components/trainings/ExerciseMotion';
import { exerciseRef } from '@/trainings/plans';
import type { CoachLink, CoachProgress, CoachSet, CoachToday, CoachWeek, CoachWorkout, CoachWorkoutStats, MealSlot } from './types';

const token = () => useAuthStore.getState().session?.access_token;

export type CoachResult<T> = { ok: true; data: T } | { ok: false; code: string };

const wrap = <T>(res: { success: boolean; data?: T; code?: string; errorCode?: string }): CoachResult<T> =>
  res.success && res.data !== undefined ? { ok: true, data: res.data } : { ok: false, code: res.code ?? res.errorCode ?? 'NETWORK' };

export const coachKey = () => newKey('coach');

// 3 Dec 2026 (Mariia: "all exercises from Legram need to be with photos"): Legram sends
// titles, not photos. A title from the Legram library gets its start/end photos here.
export function withExercisePhotos<W extends CoachWorkout | null | undefined>(w: W): W {
  if (!w) return w;
  return {
    ...w,
    exercises: w.exercises.map((e) => {
      if (e.photos) return e;
      const media = exerciseMedia(e.ref) ?? exerciseMedia(exerciseRef(e.title));
      return media ? { ...e, photos: { start: media[0], end: media[1] } } : e;
    }),
  } as W;
}

const photoDay = <T extends { workout?: CoachWorkout | null; workouts?: CoachWorkout[] }>(d: T): T => ({
  ...d,
  ...(d.workout !== undefined ? { workout: withExercisePhotos(d.workout) } : {}),
  ...(d.workouts ? { workouts: d.workouts.map((w) => withExercisePhotos(w)) } : {}),
});


const post = <T>(path: string, body: unknown, key: string) =>
  apiClient.post<T>(path, body, token(), 10000, { headers: { 'Idempotency-Key': key } }).then((r) => wrap<T>(r as never));

export async function fetchCoachToday(date: string): Promise<CoachResult<{ link: CoachLink | null; today?: CoachToday }>> {
  const r = wrap<{ link: CoachLink | null; today?: CoachToday }>(await apiClient.get(`/api/coach/today?date=${date}`, token(), false) as never);
  return r.ok && r.data.today ? { ok: true, data: { ...r.data, today: photoDay(r.data.today) } } : r;
}

export async function fetchCoachWeek(date: string): Promise<CoachResult<{ link: CoachLink | null; week?: CoachWeek }>> {
  const r = wrap<{ link: CoachLink | null; week?: CoachWeek }>(await apiClient.get(`/api/coach/week?date=${date}`, token(), false) as never);
  return r.ok && r.data.week ? { ok: true, data: { ...r.data, week: { ...r.data.week, days: r.data.week.days.map(photoDay) } } } : r;
}

export async function fetchCoachProgress(date: string): Promise<CoachResult<{ link: CoachLink | null; progress?: CoachProgress }>> {
  return wrap(await apiClient.get(`/api/coach/progress?date=${date}`, token(), false));
}

/** Last time's heaviest set per exercise of this day (item id → kg, reps). */
export type CoachPrevious = Record<string, { kg: number | null; reps: number | null }>;

export async function fetchCoachWorkout(dayId: string): Promise<CoachResult<{ workout: CoachWorkout; sets: CoachSet[]; stats?: CoachWorkoutStats | null; previous?: CoachPrevious }>> {
  const r = wrap<{ workout: CoachWorkout; sets: CoachSet[]; stats?: CoachWorkoutStats | null; previous?: CoachPrevious }>(await apiClient.get(`/api/coach/workout/${encodeURIComponent(dayId)}`, token(), false) as never);
  return r.ok ? { ok: true, data: { ...r.data, workout: withExercisePhotos(r.data.workout) } } : r;
}

export const postCoachSet = (dayId: string, set: CoachSet, key: string) => post<{ set: CoachSet }>(`/api/coach/workout/${encodeURIComponent(dayId)}/sets`, set, key);

export const postCoachDone = (dayId: string, date: string, key: string) =>
  post<{ id: string; status: 'done'; doneAt: string; stats?: CoachWorkoutStats }>(`/api/coach/workout/${encodeURIComponent(dayId)}/done`, { date }, key);

export async function fetchCoachMissing(from: string, to: string): Promise<CoachResult<{ names: string[]; bySlot?: Partial<Record<MealSlot, string[]>>; atHome?: number }>> {
  return wrap(await apiClient.get(`/api/coach/list/missing?from=${from}&to=${to}`, token(), false));
}

/** `slot`: only that meal's missing foods. */
export const postCoachMissing = (from: string, to: string, key: string, slot?: MealSlot) =>
  post<{ added: string[] }>('/api/coach/list/missing', slot ? { from, to, slot } : { from, to }, key);

/** Only while the client shares weight with the trainer; the server refuses it otherwise. */
export const postCoachWeight = (date: string, kg: number, key: string) => post<{ date: string; kg: number }>('/api/coach/weight', { date, kg }, key);

/** The weekly check-in (1–5 each, an optional note). The server refuses it unless the client shares check-ins. */
export const postCoachCheckin = (body: { week_start: string; energy: number | null; sleep: number | null; stress: number | null; note: string | null }, key: string) =>
  post<{ week_start: string }>('/api/coach/checkin', body, key);
