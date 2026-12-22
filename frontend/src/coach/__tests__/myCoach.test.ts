import { estimateMinutes, latestFromCoach, mealsInFridge, mealsKcal } from '../myCoach';
import type { CoachMeal, CoachWorkout } from '../types';
import type { ThreadMessage } from '@/services/trainerApi';

const ex = (o: Partial<CoachWorkout['exercises'][number]>) => ({ id: 'e', title: 'Squat', note: null, sets: 3, reps: 10, seconds: null, kg: null, restSec: 90, ...o });
const workout = (exercises: CoachWorkout['exercises']): CoachWorkout => ({ id: 'd1', title: 'Legs', dayIndex: 0, status: 'planned', doneAt: null, exercises });
const meal = (slot: CoachMeal['slot'], foods: string[], kcal: number | null = 400): CoachMeal => ({ slot, title: slot, foods: foods.map((name) => ({ name, grams: 100 })), kcal });

describe('My Coach numbers', () => {
  it('estimates minutes only from a complete prescription', () => {
    expect(estimateMinutes(workout(Array.from({ length: 6 }, () => ex({}))))).toBe(35);
    expect(estimateMinutes(workout([ex({ sets: null })]))).toBeNull();
    expect(estimateMinutes(workout([ex({ reps: null, seconds: null })]))).toBeNull();
    expect(estimateMinutes(workout([]))).toBeNull();
  });

  it('sums kcal only when every meal has one', () => {
    expect(mealsKcal([meal('breakfast', []), meal('lunch', [], 600)])).toBe(1000);
    expect(mealsKcal([meal('breakfast', []), meal('lunch', [], null)])).toBeNull();
  });

  it('counts meals the fridge covers, by whole words', () => {
    const meals = [meal('breakfast', ['Eggs', 'Oats']), meal('lunch', ['Chicken breast']), meal('dinner', ['Salmon']), meal('snack', [])];
    expect(mealsInFridge(meals, ['eggs', 'Oats', 'Chicken breast fillet'])).toEqual({ have: 2, total: 3 });
    expect(mealsInFridge([meal('snack', [])], ['eggs'])).toBeNull();
  });

  it('finds the newest trainer message', () => {
    const m = (id: string, sender: ThreadMessage['sender']) => ({ id, sender } as ThreadMessage);
    expect(latestFromCoach([m('1', 'trainer'), m('2', 'client')])?.id).toBe('1');
    expect(latestFromCoach([m('1', 'client')])).toBeNull();
  });
});
