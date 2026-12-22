/**
 * Preview Coach (dev builds only): seeded Coach data so every state can be
 * seen without a trainer, a link or the network. Names and numbers are
 * examples; nothing here is saved or sent.
 */

import type { WeighIn } from '@/health/weightLog';
import type { ThreadMessage } from '@/services/trainerApi';
import { weekDays } from './progress';
import type { CoachLink, CoachMeal, CoachPhotos, CoachProgress, CoachToday, CoachWeek, CoachWorkout, MealSlot } from './types';

type T = (key: string) => string;

export const PREVIEW_DAY_ID = 'preview-day-1';

/** Legram's sample photos (handoff/coach-space/lux/sample-photos), as they came: 960×536. */
export const PREVIEW_PHOTOS: Record<'squat' | 'deadlift', CoachPhotos> = {
  squat: { start: require('../assets/coach/samples/goblet_squat_start.webp'), end: require('../assets/coach/samples/goblet_squat_end.webp') },
  deadlift: { start: require('../assets/coach/samples/romanian_deadlift_start.webp'), end: require('../assets/coach/samples/romanian_deadlift_end.webp') },
};

export function previewWorkout(t: T, status: CoachWorkout['status'] = 'planned'): CoachWorkout {
  return {
    id: PREVIEW_DAY_ID,
    title: t('coach.preview.workout'),
    dayIndex: 0,
    status,
    doneAt: null,
    exercises: [
      { id: 'ex-1', title: t('coach.preview.exercise_squat'), note: t('coach.preview.exercise_note'), sets: 3, reps: 12, seconds: null, kg: 12, restSec: 60, photos: PREVIEW_PHOTOS.squat },
      { id: 'ex-2', title: t('coach.preview.exercise_deadlift'), note: null, sets: 3, reps: 10, seconds: null, kg: 20, restSec: 90, photos: PREVIEW_PHOTOS.deadlift },
    ],
  };
}

export function previewMeals(t: T): CoachMeal[] {
  return [
    { slot: 'breakfast', title: t('coach.preview.meal_oats'), foods: [{ name: t('coach.preview.meal_oats'), grams: 250 }], kcal: 420 },
    { slot: 'lunch', title: t('coach.preview.meal_soup'), foods: [{ name: t('coach.preview.meal_soup'), grams: 350 }], kcal: 510 },
    { slot: 'dinner', title: t('coach.preview.meal_salmon'), foods: [{ name: t('coach.preview.meal_salmon'), grams: 400 }], kcal: null },
  ];
}

/** Three thread messages, oldest first, as the thread endpoint answers them. */
export function previewMessages(t: T, today: string): ThreadMessage[] {
  const senders: ThreadMessage['sender'][] = ['trainer', 'client', 'trainer'];
  return senders.map((sender, i) => ({
    id: `preview-msg-${i + 1}`,
    btMessageId: `preview-bt-${i + 1}`,
    sender,
    kind: 'text',
    cardType: null,
    body: { text: t(`coach.preview.message_${i + 1}`) },
    replyToBtId: null,
    clientAction: null,
    delivery: 'sent',
    createdAt: `${today}T0${7 + i}:00:00Z`,
    readAt: null,
  }));
}

export interface CoachPreview {
  link: CoachLink;
  today: CoachToday;
  week: CoachWeek;
  progress: CoachProgress;
  unread: number;
  weighIns: WeighIn[];
  missing: string[];
  missingBySlot: Partial<Record<MealSlot, string[]>>;
  messages: ThreadMessage[];
}

/**
 * `empty`: no plan from the trainer. `rest`: a plan, but no workout today,
 * the next one in two days.
 */
export function previewCoach(t: T, today: string, opts: { pending?: boolean; empty?: boolean; rest?: boolean } = {}): CoachPreview {
  const workout = opts.empty || opts.rest ? null : previewWorkout(t);
  const meals = opts.empty ? [] : previewMeals(t);
  const pending = opts.pending ? { id: 'preview-plan', title: t('coach.preview.plan_title') } : null;
  const days = weekDays(today);
  const second = { ...previewWorkout(t), id: 'preview-day-2', dayIndex: 1, title: t('coach.preview.workout_2') };
  const inTwoDays = new Date(`${today}T00:00:00Z`);
  inTwoDays.setUTCDate(inTwoDays.getUTCDate() + 2);
  const restDay = opts.rest ? { next: { title: second.title, date: inTwoDays.toISOString().slice(0, 10) } } : null;
  const doneDates = days.filter((d) => d < today).slice(0, 2);
  const laterDate = days.find((d) => d > today) ?? null;
  const doneThisWeek = opts.empty ? 0 : doneDates.length;
  const weighIns = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (7 - i) * 7);
    return { date: d.toISOString().slice(0, 10), kg: Math.round((69.6 - i * 0.2) * 10) / 10 };
  });
  return {
    link: { trainerName: t('coach.preview.trainer_name'), sharesWeight: false },
    today: { workout, meals, pendingMealPlan: pending, nextSession: null, restDay },
    week: {
      from: days[0],
      days: days.map((date) => ({
        date,
        meals: date === today ? meals : [],
        workouts: opts.empty
          ? []
          : doneDates.includes(date)
            ? [{ ...second, id: `preview-done-${date}`, status: 'done' as const, doneAt: `${date}T08:00:00Z` }]
            : date === laterDate
              ? [{ ...second, id: `preview-later-${date}` }]
              : [],
      })),
      training: opts.empty ? [] : [workout ?? previewWorkout(t), second],
      pendingMealPlan: pending,
    },
    progress: { workoutsThisWeek: doneThisWeek, planDone: opts.empty ? 0 : 2, planTotal: opts.empty ? 0 : 8 },
    unread: opts.empty ? 0 : 1,
    weighIns: opts.empty ? [] : weighIns,
    missing: opts.empty ? [] : [t('coach.preview.missing_lentils'), t('coach.preview.missing_salmon')],
    missingBySlot: opts.empty ? {} : { lunch: [t('coach.preview.missing_lentils')], dinner: [t('coach.preview.missing_salmon')] },
    messages: opts.empty ? [] : previewMessages(t, today),
  };
}
