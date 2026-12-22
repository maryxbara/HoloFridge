/**
 * Coach space progress from what is on this phone: the weigh-ins the person
 * logged (health/weightLog.ts) and the progress photos (progressPhotos.ts).
 * No measurement data exists in Holo, so there is no measurement figure.
 */

import type { WeighIn } from '@/health/weightLog';
import type { CoachProgress, CoachToday, CoachWeek, CoachWorkoutStats } from './types';

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

export const weekDays = (anyDay: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(anyDay), i));

export interface WeightSummary {
  latest: WeighIn | null;
  /** Latest minus the last weigh-in on or before 4 weeks earlier; null without one. */
  change4w: number | null;
  /** Oldest first: the last weigh-in of each of the 8 weeks up to this one, or null. */
  weeks: { from: string; kg: number | null }[];
}

export function weightSummary(entries: readonly WeighIn[], today: string): WeightSummary {
  const sorted = [...entries].filter((e) => e.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1] ?? null;
  const cutoff = latest ? addDays(latest.date, -28) : null;
  const before = cutoff ? [...sorted].reverse().find((e) => e.date <= cutoff) ?? null : null;
  const thisMonday = mondayOf(today);
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const from = addDays(thisMonday, (i - 7) * 7);
    const to = addDays(from, 6);
    const last = [...sorted].reverse().find((e) => e.date >= from && e.date <= to);
    return { from, kg: last ? last.kg : null };
  });
  return {
    latest,
    change4w: latest && before ? Math.round((latest.kg - before.kg) * 10) / 10 : null,
    weeks,
  };
}

/**
 * The chart's points: the weeks that have a weigh-in, oldest first, and the
 * change from the first to the last of them. `change` and `weeks` are null
 * with fewer than two weeks of data.
 */
export function weightLine(weeks: WeightSummary['weeks']): { points: { index: number; kg: number }[]; change: number | null; weeks: number | null } {
  const points = weeks.flatMap((w, index) => (w.kg != null ? [{ index, kg: w.kg }] : []));
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || first.index === last.index) return { points, change: null, weeks: null };
  return { points, change: Math.round((last.kg - first.kg) * 10) / 10, weeks: last.index - first.index };
}

/** Days of the week (Monday first) with a workout marked done, as dates. */
export function doneDays(week: CoachWeek | null): Set<string> {
  if (!week) return new Set();
  const days = new Set(weekDays(week.from));
  const all = [...week.days.flatMap((d) => d.workouts), ...week.training];
  return new Set(all.flatMap((w) => (w.status === 'done' && w.doneAt && days.has(w.doneAt.slice(0, 10)) ? [w.doneAt.slice(0, 10)] : [])));
}

/** Dated training days in the week; 0 when the trainer left every day undated. */
export const plannedThisWeek = (week: CoachWeek | null): number => (week ? week.days.reduce((n, d) => n + d.workouts.length, 0) : 0);

export interface ProgressRing {
  /** The number in the ring. */
  n: number;
  /** What it counts against; null for this week's count alone (an empty ring). */
  total: number | null;
  share: number;
  kind: 'week' | 'plan' | 'count';
}

/**
 * The Progress ring, one rule for the Progress tab and the Home widget: this
 * week against its dated training days; with every day undated, the plan as
 * a whole; with no plan total, this week's count and an empty ring.
 */
export function progressRing(week: CoachWeek | null, p: CoachProgress | null): ProgressRing {
  const planned = plannedThisWeek(week);
  const thisWeek = p?.workoutsThisWeek ?? 0;
  if (planned) return { n: thisWeek, total: planned, share: thisWeek / planned, kind: 'week' };
  if (p && p.planTotal > 0) return { n: p.planDone, total: p.planTotal, share: p.planDone / p.planTotal, kind: 'plan' };
  return { n: thisWeek, total: null, share: 0, kind: 'count' };
}

/** Preview Coach only (the server computes the real ones): the same rules as backend workoutStats. */
export function localWorkoutStats(sets: readonly { kg: number | null; reps: number | null; at: number }[], endAt: number | null): CoachWorkoutStats {
  const weighed = sets.filter((s) => s.kg != null && s.reps != null);
  return {
    sets: sets.length,
    kgLifted: weighed.length ? Math.round(weighed.reduce((sum, s) => sum + (s.kg as number) * (s.reps as number), 0)) : null,
    seconds: sets.length && endAt != null ? Math.max(0, Math.round((endAt - Math.min(...sets.map((s) => s.at))) / 1000)) : null,
  };
}

/** "Next: Upper body, Friday." The day only when the trainer dated it. */
/** `weekday`: 'short' ("Sat") where the line has a small widget's width. */
export function nextLine(t: (key: string, o?: Record<string, unknown>) => string, locale: string, next: { title: string; date: string | null } | null | undefined, weekday: 'long' | 'short' = 'long'): string | null {
  if (!next) return null;
  if (!next.date) return t('coach.rest.next', { title: next.title });
  const day = new Intl.DateTimeFormat(locale, { weekday, timeZone: 'UTC' }).format(new Date(`${next.date}T00:00:00Z`));
  return t('coach.rest.next_day', { title: next.title, day });
}

/** Which of the three Coach states today is in; the card and widgets are never empty. */
export const dayState = (today: CoachToday | null | undefined): 'workout' | 'rest' | 'none' => (today?.workout ? 'workout' : today?.restDay ? 'rest' : 'none');

/** 41:20, or 1:05:20 past an hour. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Weigh-ins and progress photos dated this week (one per kind per day counts once). */
export function checkInsThisWeek(weighIns: readonly { date: string }[], photos: readonly { date: string }[], today: string): number {
  const days = new Set(weekDays(today));
  return new Set(weighIns.filter((w) => days.has(w.date)).map((w) => `w${w.date}`)).size + new Set(photos.filter((p) => days.has(p.date)).map((p) => `p${p.date}`)).size;
}
