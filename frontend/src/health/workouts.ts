/**
 * Workouts the user logs by hand on the Activity page (13 Oct, Mariia;
 * mockup `docs/screens/redesign/activity-page.png` frame B). They live on the
 * device only, like the HealthKit / Health Connect values (A7): nothing here
 * is sent, and the kcal goal never changes because of them.
 *
 * Burnt kcal is a deterministic estimate, never a model output:
 *   kcal = MET × (BMR / 24) × hours
 * MET values from the Compendium of Physical Activities, one per intensity;
 * BMR is Mifflin-St Jeor from the person's sex, weight, height and age, so the
 * same run costs a 90 kg man more than a 55 kg woman. That is the usual
 * "corrected MET" (RMR-scaled) form; the plain MET × kg × h form assumes one
 * kcal per kg per hour for everyone. Rounded to 5 kcal: an estimate should
 * not look exact.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

export type WorkoutType = 'walk' | 'run' | 'cycling' | 'strength' | 'swim' | 'yoga' | 'dance' | 'other';
export type WorkoutIntensity = 'easy' | 'moderate' | 'hard';

export const WORKOUT_TYPES: readonly WorkoutType[] = ['walk', 'run', 'cycling', 'strength', 'swim', 'yoga', 'dance', 'other'];
export const WORKOUT_INTENSITIES: readonly WorkoutIntensity[] = ['easy', 'moderate', 'hard'];

/** Compendium codes, rounded: walking 2.8 / 3.5 / 4.3 (2.5–4 mph), running 7 / 9.8 / 11.5 (5–7 mph), … */
export const WORKOUT_MET: Record<WorkoutType, Record<WorkoutIntensity, number>> = {
  walk: { easy: 2.8, moderate: 3.5, hard: 4.3 },
  run: { easy: 7.0, moderate: 9.8, hard: 11.5 },
  cycling: { easy: 4.0, moderate: 6.8, hard: 10.0 },
  strength: { easy: 3.5, moderate: 5.0, hard: 6.0 },
  swim: { easy: 4.8, moderate: 7.0, hard: 9.8 },
  yoga: { easy: 2.5, moderate: 3.0, hard: 4.0 },
  dance: { easy: 3.5, moderate: 5.0, hard: 7.3 },
  other: { easy: 3.0, moderate: 4.5, hard: 6.0 },
};

export const WORKOUT_MINUTES_MIN = 5;
export const WORKOUT_MINUTES_MAX = 300;

export interface Body {
  sex: 'male' | 'female';
  weightKg: number;
  heightCm: number;
  ageYears: number;
}

/** Mifflin-St Jeor, the same constants as the server's nutrition/math.ts. */
export function bmr(body: Body): number {
  const base = 10 * body.weightKg + 6.25 * body.heightCm - 5 * body.ageYears;
  return body.sex === 'male' ? base + 5 : base - 161;
}

export function ageFromBirthYear(birthYear: number, now: Date = new Date()): number {
  return now.getFullYear() - birthYear;
}

/** The person as the kcal goal row stores them; null while any of the four is missing. */
export function bodyFromGoal(goal: { sex?: 'male' | 'female' | null; birth_year?: number | null; height_cm?: number | null; weight_kg?: number | null } | null | undefined, now: Date = new Date()): Body | null {
  if (!goal || !goal.sex || goal.birth_year == null || goal.height_cm == null || goal.weight_kg == null) return null;
  return { sex: goal.sex, weightKg: goal.weight_kg, heightCm: goal.height_cm, ageYears: ageFromBirthYear(goal.birth_year, now) };
}

/** Estimated kcal for one workout, rounded to 5; null when minutes are out of range. */
export function workoutKcal(type: WorkoutType, intensity: WorkoutIntensity, minutes: number, body: Body): number | null {
  if (!Number.isFinite(minutes) || minutes < WORKOUT_MINUTES_MIN || minutes > WORKOUT_MINUTES_MAX) return null;
  const perHour = (WORKOUT_MET[type][intensity] * bmr(body)) / 24;
  return Math.max(5, Math.round((perHour * minutes) / 60 / 5) * 5);
}

export interface WorkoutEntry {
  id: string;
  /** Local day YYYY-MM-DD. */
  date: string;
  /** "HH:mm" local, when the user set it. */
  startedAt: string | null;
  type: WorkoutType;
  intensity: WorkoutIntensity;
  minutes: number;
  /** The estimate at the time of logging; kept so a later weight change does not rewrite history. */
  kcal: number | null;
  createdAt: number;
}

interface WorkoutLogState {
  entries: WorkoutEntry[];
  add: (entry: Omit<WorkoutEntry, 'id' | 'createdAt'>) => WorkoutEntry;
  remove: (id: string) => void;
  reset: () => void;
}

/** Entries older than this are dropped on write; the report looks back 14 days, Analytics 30. */
export const KEEP_DAYS = 90;

function newId(): string {
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cutoffDay(now: Date): string {
  const d = new Date(now);
  d.setDate(d.getDate() - KEEP_DAYS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const useWorkoutLog = create<WorkoutLogState>()(
  persist(
    (set, get) => ({
      entries: [],
      add: (entry) => {
        const row: WorkoutEntry = { ...entry, id: newId(), createdAt: Date.now() };
        const keep = cutoffDay(new Date());
        set({ entries: [...get().entries.filter((e) => e.date >= keep), row].sort((a, b) => (a.date === b.date ? (a.startedAt ?? '').localeCompare(b.startedAt ?? '') : a.date.localeCompare(b.date))) });
        return row;
      },
      remove: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
      reset: () => set({ entries: [] }),
    }),
    { name: 'holo-workout-log', storage: createJSONStorage(() => zustandStorage), partialize: (s) => ({ entries: s.entries }) },
  ),
);

/** Entries of one local day, in start order. */
export function workoutsOn(entries: readonly WorkoutEntry[], date: string): WorkoutEntry[] {
  return entries.filter((e) => e.date === date);
}

/** Entries with `from <= date <= to` (both YYYY-MM-DD). */
export function workoutsBetween(entries: readonly WorkoutEntry[], from: string, to: string): WorkoutEntry[] {
  return entries.filter((e) => e.date >= from && e.date <= to);
}

/**
 * Entries saved before the person had measurements carry no estimate; once the
 * kcal goal has them, the estimate is filled in on read (13 Oct, Mariia: "not
 * counting kcal burnt"). Entries with a stored estimate keep it.
 */
export function withEstimates(entries: readonly WorkoutEntry[], body: Body | null): WorkoutEntry[] {
  if (!body) return [...entries];
  return entries.map((e) => (e.kcal != null ? e : { ...e, kcal: workoutKcal(e.type, e.intensity, e.minutes, body) }));
}

export interface WorkoutTotals {
  count: number;
  minutes: number;
  /** Sum of the estimates that exist; null when none of the entries has one. */
  kcal: number | null;
}

export function workoutTotals(entries: readonly WorkoutEntry[]): WorkoutTotals {
  let kcal: number | null = null;
  let minutes = 0;
  for (const e of entries) {
    minutes += e.minutes;
    if (e.kcal != null) kcal = (kcal ?? 0) + e.kcal;
  }
  return { count: entries.length, minutes, kcal };
}
