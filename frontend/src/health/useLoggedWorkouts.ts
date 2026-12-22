/**
 * The hand-logged workouts with their kcal estimates filled from the person's
 * measurements (kcal goal row). One hook so the Activity page, the report, the
 * Analytics Move tab and the kcal day all count the same numbers. Everything
 * here stays on the phone (A7).
 */

import { useMemo } from 'react';
import { useKcalStore } from '@/kcal/useKcalStore';
import { bodyFromGoal, useWorkoutLog, withEstimates, workoutsOn, workoutTotals, type WorkoutEntry } from './workouts';

export function useLoggedWorkouts(): WorkoutEntry[] {
  const entries = useWorkoutLog((s) => s.entries);
  const goal = useKcalStore((s) => s.goal);
  return useMemo(() => withEstimates(entries, bodyFromGoal(goal)), [entries, goal]);
}

/** Kcal burnt in the workouts logged on `date`; 0 when none has an estimate. */
export function useBurntOn(date: string): number {
  const entries = useLoggedWorkouts();
  return useMemo(() => workoutTotals(workoutsOn(entries, date)).kcal ?? 0, [entries, date]);
}
