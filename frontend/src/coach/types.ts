/**
 * Coach space shapes, as /api/coach answers them (backend/src/coach/plan.ts).
 * Everything comes from the trainer's plans in Legram; numbers are the
 * trainer's own, never recomputed here.
 */

import type { ImageSourcePropType } from 'react-native';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type CoachTab = 'today' | 'plan' | 'progress' | 'messages';

/** The movement's start and end. The contract carries none yet; only Preview Coach has them. */
export interface CoachPhotos {
  start: ImageSourcePropType;
  end: ImageSourcePropType;
}

export interface CoachExercise {
  id: string;
  title: string;
  note: string | null;
  sets: number | null;
  reps: number | null;
  seconds: number | null;
  kg: number | null;
  restSec: number | null;
  /** Legram library id (ex_001…) when the exercise is from the library. */
  ref?: string | null;
  photos?: CoachPhotos | null;
}

export interface CoachWorkoutStats {
  sets: number;
  kgLifted: number | null;
  seconds: number | null;
}

export interface CoachWorkout {
  id: string;
  title: string;
  dayIndex: number;
  status: 'planned' | 'done' | 'skipped';
  doneAt: string | null;
  exercises: CoachExercise[];
}

export interface CoachMeal {
  slot: MealSlot;
  title: string;
  foods: { name: string; grams: number | null }[];
  kcal: number | null;
}

export interface PendingMealPlan {
  id: string;
  title: string;
}

export interface CoachToday {
  workout: CoachWorkout | null;
  meals: CoachMeal[];
  pendingMealPlan: PendingMealPlan | null;
  /** The next planned session from the trainer's calendar (session.scheduled, Dec 2026). */
  nextSession: { title: string; startsAt: string; durationMin: number } | null;
  /** No workout today while a training plan exists; `next` only when a later day is dated. */
  restDay?: { next: { title: string; date: string } | null } | null;
}

export interface CoachWeekDay {
  date: string;
  meals: CoachMeal[];
  workouts: CoachWorkout[];
}

export interface CoachWeek {
  from: string;
  days: CoachWeekDay[];
  training: CoachWorkout[];
  pendingMealPlan: PendingMealPlan | null;
}

export interface CoachProgress {
  workoutsThisWeek: number;
  planDone: number;
  planTotal: number;
}

export interface CoachLink {
  trainerName: string | null;
  sharesWeight?: boolean;
  /** The client shares the weekly check-in with the trainer (checkin.weekly). */
  sharesCheckin?: boolean;
}

export interface CoachSet {
  item_id: string;
  set_index: number;
  kg: number | null;
  reps: number | null;
  done_at?: string | null;
}
