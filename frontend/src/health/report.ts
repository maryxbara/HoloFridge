/**
 * Activity analytics and Holo's words for them (13 Oct; mockup
 * `docs/screens/redesign/activity-page.png` frames D and E). Everything is a
 * pure function over the on-device activity cache and the logged workouts:
 * this week against the week before, one Holo line for the Analytics tab, the
 * report's headline, rows and one tip.
 *
 * Health values never leave the phone (A7), so unlike the kitchen report there
 * is no Premium step that sends the numbers to the server for wording: every
 * plan reads the same fixed sentences, each an i18n key with the numbers as
 * params, one sentence, no exclamation marks.
 */

import type { ActivityDay } from './types';
import { dayRanges } from './types';
import { workoutKcal, workoutsBetween, workoutTotals, type Body, type WorkoutEntry, type WorkoutTotals } from './workouts';

export type ActivityGoal = 'move' | 'train' | 'weight';
export const ACTIVITY_GOALS: readonly ActivityGoal[] = ['move', 'train', 'weight'];

export interface ActivityReportAnswers {
  /** Empty when the user skipped the question. */
  goals: ActivityGoal[];
  compare: boolean;
}

export interface Line {
  key: string;
  params?: Record<string, string | number>;
}

export interface ActivitySeriesDay {
  date: string;
  steps: number | null;
  activeKcal: number | null;
  /** Health-store workouts plus logged ones that day. */
  workouts: number;
}

export interface ActivityPeriod {
  from: string;
  to: string;
  /** Steps a day over the days with samples; null when no day has any. */
  stepsAvg: number | null;
  /** Days with step samples. */
  stepsDays: number;
  /** Days with steps above zero or any workout. */
  activeDays: number;
  activeKcalAvg: number | null;
  /** Health-store workouts in the period. */
  workouts: number;
  workoutMinutes: number;
  logged: WorkoutTotals;
  series: ActivitySeriesDay[];
  hasData: boolean;
}

export interface ActivityAnalytics {
  current: ActivityPeriod;
  previous: ActivityPeriod;
}

export const PERIOD_DAYS = 7;

function periodOf(dates: readonly string[], byDate: ReadonlyMap<string, ActivityDay>, entries: readonly WorkoutEntry[]): ActivityPeriod {
  const from = dates[0];
  const to = dates[dates.length - 1];
  const logged = workoutsBetween(entries, from, to);
  let stepsSum = 0;
  let stepsDays = 0;
  let kcalSum = 0;
  let kcalDays = 0;
  let workouts = 0;
  let workoutMinutes = 0;
  let activeDays = 0;
  const series: ActivitySeriesDay[] = dates.map((date) => {
    const s = byDate.get(date)?.summary ?? null;
    const loggedToday = logged.filter((e) => e.date === date).length;
    if (s?.steps != null) {
      stepsSum += s.steps;
      stepsDays += 1;
    }
    if (s?.activeKcal != null) {
      kcalSum += s.activeKcal;
      kcalDays += 1;
    }
    const w = s?.workouts?.count ?? 0;
    workouts += w;
    workoutMinutes += s?.workouts?.minutes ?? 0;
    if ((s?.steps ?? 0) > 0 || w > 0 || loggedToday > 0) activeDays += 1;
    return { date, steps: s?.steps ?? null, activeKcal: s?.activeKcal ?? null, workouts: w + loggedToday };
  });
  const totals = workoutTotals(logged);
  return {
    from,
    to,
    stepsAvg: stepsDays ? Math.round(stepsSum / stepsDays) : null,
    stepsDays,
    activeDays,
    activeKcalAvg: kcalDays ? Math.round(kcalSum / kcalDays) : null,
    workouts,
    workoutMinutes,
    logged: totals,
    series,
    hasData: stepsDays > 0 || kcalDays > 0 || workouts > 0 || totals.count > 0,
  };
}

/** This week (the 7 days ending now) and the 7 before, from whatever the cache holds. */
export function activityAnalytics(days: readonly ActivityDay[], entries: readonly WorkoutEntry[], now: Date = new Date()): ActivityAnalytics {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const dates = dayRanges(now, PERIOD_DAYS * 2).map((r) => r.date);
  return {
    current: periodOf(dates.slice(PERIOD_DAYS), byDate, entries),
    previous: periodOf(dates.slice(0, PERIOD_DAYS), byDate, entries),
  };
}

/** Whole-percent change, null when there is nothing to compare against. */
function pct(now: number, before: number | null): number | null {
  if (before == null || !(before > 0)) return null;
  return Math.round(((now - before) / before) * 100);
}

/* ------------------------------------------------------------ Holo notes */

/** The Analytics tab's one line. */
export function activityNote(a: ActivityAnalytics): Line {
  const cur = a.current;
  const prev = a.previous;
  if (!cur.hasData) return { key: 'activity.holo.empty' };
  const workoutsNow = cur.workouts + cur.logged.count;
  const workoutsBefore = prev.workouts + prev.logged.count;
  if (workoutsNow > workoutsBefore && workoutsBefore >= 0 && workoutsNow > 0) return { key: 'activity.holo.more_workouts', params: { count: workoutsNow - workoutsBefore } };
  if (cur.stepsAvg != null) {
    const change = pct(cur.stepsAvg, prev.stepsAvg);
    if (change != null && change >= 10) return { key: 'activity.holo.more_steps', params: { count: cur.stepsAvg - (prev.stepsAvg ?? 0) } };
    if (change != null && change <= -10) return { key: 'activity.holo.fewer_steps', params: { count: (prev.stepsAvg ?? 0) - cur.stepsAvg } };
    if (change != null) return { key: 'activity.holo.steady', params: { count: cur.stepsAvg } };
    return { key: 'activity.holo.first_week', params: { count: cur.stepsAvg } };
  }
  return { key: 'activity.holo.keep' };
}

/* ---------------------------------------------------------------- report */

export type ActivityRowKey = 'steps' | 'active_kcal' | 'workouts' | 'logged';

export interface ActivityRow {
  key: ActivityRowKey;
  /** The number as a raw value; the screen formats it. */
  value: number;
  /** Signed change in the row's own unit; null when nothing to compare. */
  change: number | null;
  current: number[];
  previous: number[];
}

export interface WeightGoalContext {
  weightKg: number | null;
  goalWeightKg: number | null;
  weeks: number | null;
  suggestedKcal: number | null;
  applied: boolean;
}

export type ActivityTipAction = { kind: 'addWorkout'; type?: 'walk' } | { kind: 'weightGoal' } | { kind: 'connect' };

export interface ActivityReport {
  headline: Line;
  rows: ActivityRow[];
  tip: { goal: ActivityGoal; line: Line; action: ActivityTipAction; actionLabel: string };
}

const GOAL_ROWS: Record<ActivityGoal, ActivityRowKey> = { move: 'steps', train: 'workouts', weight: 'active_kcal' };

function headlineFor(goal: ActivityGoal, a: ActivityAnalytics, weight: WeightGoalContext, compare: boolean): Line {
  const cur = a.current;
  const prev = a.previous;
  switch (goal) {
    case 'move': {
      if (cur.stepsAvg == null) return { key: 'activity.report.headline.move.no_steps', params: { days: cur.activeDays, total: PERIOD_DAYS } };
      const diff = prev.stepsAvg != null ? cur.stepsAvg - prev.stepsAvg : null;
      if (compare && diff != null && Math.abs(diff) >= 200) {
        return { key: diff > 0 ? 'activity.report.headline.move.more' : 'activity.report.headline.move.fewer', params: { days: cur.activeDays, total: PERIOD_DAYS, count: Math.abs(diff) } };
      }
      return { key: 'activity.report.headline.move.plain', params: { days: cur.activeDays, total: PERIOD_DAYS, count: cur.stepsAvg } };
    }
    case 'train': {
      const count = cur.workouts + cur.logged.count;
      if (count === 0) return { key: 'activity.report.headline.train.none' };
      return { key: 'activity.report.headline.train.some', params: { count, minutes: cur.workoutMinutes + cur.logged.minutes } };
    }
    case 'weight': {
      if (weight.goalWeightKg == null || weight.weightKg == null) return { key: 'activity.report.headline.weight.none' };
      if (weight.weeks == null || weight.weeks === 0) return { key: 'activity.report.headline.weight.keep', params: { kg: weight.goalWeightKg } };
      return { key: 'activity.report.headline.weight.some', params: { kg: Math.abs(weight.goalWeightKg - weight.weightKg), count: weight.weeks } };
    }
  }
}

function tipFor(goal: ActivityGoal, a: ActivityAnalytics, weight: WeightGoalContext, body: Body | null): ActivityReport['tip'] {
  const cur = a.current;
  switch (goal) {
    case 'move': {
      const kcal = body ? workoutKcal('walk', 'moderate', 20, body) : null;
      if (kcal != null) return { goal, line: { key: 'activity.report.tip.move.walk', params: { count: kcal } }, action: { kind: 'addWorkout', type: 'walk' }, actionLabel: 'activity.report.actions.add_walk' };
      return { goal, line: { key: 'activity.report.tip.move.walk_plain' }, action: { kind: 'addWorkout', type: 'walk' }, actionLabel: 'activity.report.actions.add_walk' };
    }
    case 'train': {
      if (cur.workouts + cur.logged.count === 0) return { goal, line: { key: 'activity.report.tip.train.log' }, action: { kind: 'addWorkout' }, actionLabel: 'activity.report.actions.add_workout' };
      return { goal, line: { key: 'activity.report.tip.train.keep', params: { count: cur.workouts + cur.logged.count } }, action: { kind: 'addWorkout' }, actionLabel: 'activity.report.actions.add_workout' };
    }
    case 'weight': {
      if (weight.goalWeightKg == null) return { goal, line: { key: 'activity.report.tip.weight.set' }, action: { kind: 'weightGoal' }, actionLabel: 'activity.report.actions.weight_goal' };
      if (weight.suggestedKcal == null) return { goal, line: { key: 'activity.report.tip.weight.measurements' }, action: { kind: 'weightGoal' }, actionLabel: 'activity.report.actions.weight_goal' };
      if (weight.applied) return { goal, line: { key: 'activity.report.tip.weight.applied', params: { count: weight.suggestedKcal } }, action: { kind: 'weightGoal' }, actionLabel: 'activity.report.actions.weight_goal' };
      return { goal, line: { key: 'activity.report.tip.weight.apply', params: { count: weight.suggestedKcal } }, action: { kind: 'weightGoal' }, actionLabel: 'activity.report.actions.weight_goal' };
    }
  }
}

export function activityRows(a: ActivityAnalytics, compare: boolean): ActivityRow[] {
  const cur = a.current;
  const prev = a.previous;
  const rows: ActivityRow[] = [];
  const series = (p: ActivityPeriod, pick: (d: ActivitySeriesDay) => number | null) => p.series.map((d) => pick(d) ?? 0);
  if (cur.stepsAvg != null) {
    rows.push({ key: 'steps', value: cur.stepsAvg, change: compare && prev.stepsAvg != null ? cur.stepsAvg - prev.stepsAvg : null, current: series(cur, (d) => d.steps), previous: series(prev, (d) => d.steps) });
  }
  if (cur.activeKcalAvg != null) {
    rows.push({ key: 'active_kcal', value: cur.activeKcalAvg, change: compare && prev.activeKcalAvg != null ? cur.activeKcalAvg - prev.activeKcalAvg : null, current: series(cur, (d) => d.activeKcal), previous: series(prev, (d) => d.activeKcal) });
  }
  const workoutsNow = cur.workouts + cur.logged.count;
  const workoutsBefore = prev.workouts + prev.logged.count;
  rows.push({ key: 'workouts', value: workoutsNow, change: compare ? workoutsNow - workoutsBefore : null, current: series(cur, (d) => d.workouts), previous: series(prev, (d) => d.workouts) });
  if (cur.logged.count > 0) {
    rows.push({ key: 'logged', value: cur.logged.kcal ?? 0, change: compare && prev.logged.count > 0 ? (cur.logged.kcal ?? 0) - (prev.logged.kcal ?? 0) : null, current: [], previous: [] });
  }
  return rows;
}

export function buildActivityReport(answers: ActivityReportAnswers, a: ActivityAnalytics, weight: WeightGoalContext, body: Body | null): ActivityReport {
  const goals: ActivityGoal[] = answers.goals.length ? answers.goals : ['move'];
  const order = goals.map((g) => GOAL_ROWS[g]);
  const rows = activityRows(a, answers.compare).sort((x, y) => (order.indexOf(x.key) === -1 ? 9 : order.indexOf(x.key)) - (order.indexOf(y.key) === -1 ? 9 : order.indexOf(y.key)));
  return {
    headline: a.current.hasData || goals[0] === 'weight' ? headlineFor(goals[0], a, weight, answers.compare) : { key: 'activity.report.headline.empty' },
    rows,
    tip: tipFor(goals[0], a, weight, body),
  };
}
