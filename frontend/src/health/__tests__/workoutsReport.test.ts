/**
 * 13 Oct: logged workouts cost kcal by MET × BMR / 24 × hours (so weight, age
 * and sex matter), the log keeps its entries by day, and the activity report
 * is a rule over this week against the week before. No model, no server.
 */
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

import { bmr, bodyFromGoal, useWorkoutLog, withEstimates, workoutKcal, workoutsOn, workoutTotals, WORKOUT_MET, type Body, type WorkoutEntry } from '../workouts';
import { activityAnalytics, activityNote, activityRows, buildActivityReport } from '../report';
import { localDayKey } from '../types';
import type { ActivityDay, ActivitySummary } from '../types';

const NOW = new Date('2026-10-13T18:00:00');
const man: Body = { sex: 'male', weightKg: 80, heightCm: 180, ageYears: 30 };
const woman: Body = { sex: 'female', weightKg: 55, heightCm: 165, ageYears: 45 };

describe('workoutKcal', () => {
  it('MET × BMR/24 × hours, rounded to 5; the same run costs the heavier person more', () => {
    expect(bmr(man)).toBe(1780);
    // run moderate 9.8 MET, 30 min: 9.8 × 1780 / 24 × 0.5 = 363.4 → 365
    expect(workoutKcal('run', 'moderate', 30, man)).toBe(365);
    const hers = workoutKcal('run', 'moderate', 30, woman)!;
    expect(hers).toBeLessThan(365);
    expect(hers % 5).toBe(0);
  });
  it('intensity raises the MET for every type; minutes out of range give null', () => {
    for (const t of Object.keys(WORKOUT_MET) as (keyof typeof WORKOUT_MET)[]) {
      expect(WORKOUT_MET[t].easy).toBeLessThan(WORKOUT_MET[t].moderate);
      expect(WORKOUT_MET[t].moderate).toBeLessThan(WORKOUT_MET[t].hard);
    }
    expect(workoutKcal('walk', 'easy', 4, man)).toBeNull();
    expect(workoutKcal('walk', 'easy', 301, man)).toBeNull();
    expect(workoutKcal('walk', 'easy', 5, man)).toBeGreaterThanOrEqual(5);
  });
  it('bodyFromGoal needs all four fields', () => {
    expect(bodyFromGoal(null)).toBeNull();
    expect(bodyFromGoal({ sex: 'male', birth_year: 1996, height_cm: 180, weight_kg: null })).toBeNull();
    expect(bodyFromGoal({ sex: 'male', birth_year: 1996, height_cm: 180, weight_kg: 80 }, NOW)).toEqual(man);
  });
});

describe('withEstimates', () => {
  it('fills the estimate of entries saved before measurements existed; stored ones stay', () => {
    const entries: WorkoutEntry[] = [
      { id: 'a', createdAt: 1, date: '2026-10-13', startedAt: null, type: 'run', intensity: 'moderate', minutes: 30, kcal: null },
      { id: 'b', createdAt: 2, date: '2026-10-13', startedAt: null, type: 'walk', intensity: 'easy', minutes: 30, kcal: 100 },
    ];
    expect(withEstimates(entries, null).map((e) => e.kcal)).toEqual([null, 100]);
    expect(withEstimates(entries, man).map((e) => e.kcal)).toEqual([365, 100]);
    expect(workoutTotals(withEstimates(entries, man)).kcal).toBe(465);
  });
});

describe('workout log', () => {
  it('adds in day order, filters by day, totals minutes and kcal', () => {
    useWorkoutLog.getState().reset();
    const a = useWorkoutLog.getState().add({ date: '2026-10-13', startedAt: '18:10', type: 'strength', intensity: 'easy', minutes: 20, kcal: 90 });
    useWorkoutLog.getState().add({ date: '2026-10-13', startedAt: '07:40', type: 'run', intensity: 'moderate', minutes: 30, kcal: 310 });
    useWorkoutLog.getState().add({ date: '2026-10-12', startedAt: null, type: 'walk', intensity: 'easy', minutes: 40, kcal: null });
    const today = workoutsOn(useWorkoutLog.getState().entries, '2026-10-13');
    expect(today.map((e) => e.startedAt)).toEqual(['07:40', '18:10']);
    expect(workoutTotals(today)).toEqual({ count: 2, minutes: 50, kcal: 400 });
    expect(workoutTotals(workoutsOn(useWorkoutLog.getState().entries, '2026-10-12'))).toEqual({ count: 1, minutes: 40, kcal: null });
    useWorkoutLog.getState().remove(a.id);
    expect(useWorkoutLog.getState().entries).toHaveLength(2);
  });
});

const summary = (over: Partial<ActivitySummary>): ActivitySummary => ({ activeKcal: null, steps: null, workouts: null, source: 'healthkit', readAt: NOW.getTime(), partial: false, ...over });
const dayAt = (daysAgo: number): string => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  return localDayKey(d);
};
/** 14 days: last week 5 000 a day, this week 6 000 a day, one health workout this week, a gap on day 3. */
const days: ActivityDay[] = Array.from({ length: 14 }, (_, i) => {
  const ago = 13 - i;
  const thisWeek = ago < 7;
  if (ago === 3) return { date: dayAt(ago), summary: summary({}) };
  return { date: dayAt(ago), summary: summary({ steps: thisWeek ? 6000 : 5000, activeKcal: thisWeek ? 380 : 420, workouts: ago === 1 ? { count: 1, minutes: 40 } : { count: 0, minutes: 0 } }) };
});
const logged: WorkoutEntry[] = [
  { id: 'a', date: dayAt(0), startedAt: '07:40', type: 'run', intensity: 'moderate', minutes: 30, kcal: 310, createdAt: 1 },
  { id: 'b', date: dayAt(9), startedAt: null, type: 'walk', intensity: 'easy', minutes: 30, kcal: 100, createdAt: 1 },
];

describe('activityAnalytics', () => {
  it('splits the cache into this week and the one before and counts days, workouts and logged entries', () => {
    const a = activityAnalytics(days, logged, NOW);
    expect(a.current.series).toHaveLength(7);
    expect(a.current.from).toBe(dayAt(6));
    expect(a.current.to).toBe(dayAt(0));
    expect(a.current.stepsAvg).toBe(6000);
    expect(a.current.stepsDays).toBe(6);
    expect(a.current.activeDays).toBe(6);
    expect(a.current.workouts).toBe(1);
    expect(a.current.logged).toEqual({ count: 1, minutes: 30, kcal: 310 });
    expect(a.current.series.find((d) => d.date === dayAt(3))).toMatchObject({ steps: null, activeKcal: null, workouts: 0 });
    expect(a.current.series[6].workouts).toBe(1);
    expect(a.previous.stepsAvg).toBe(5000);
    expect(a.previous.logged.count).toBe(1);
    expect(a.previous.hasData).toBe(true);
  });
  it('an empty cache is a week of nulls, not zeros', () => {
    const a = activityAnalytics([], [], NOW);
    expect(a.current.hasData).toBe(false);
    expect(a.current.stepsAvg).toBeNull();
    expect(a.current.series.every((d) => d.steps === null)).toBe(true);
  });
});

describe('Holo lines', () => {
  it('note: more workouts first, then steps against last week', () => {
    expect(activityNote(activityAnalytics(days, logged, NOW))).toEqual({ key: 'activity.holo.more_workouts', params: { count: 1 } });
    const noWorkouts = days.map((d) => ({ ...d, summary: { ...d.summary, workouts: null } }));
    expect(activityNote(activityAnalytics(noWorkouts, [], NOW))).toEqual({ key: 'activity.holo.more_steps', params: { count: 1000 } });
    expect(activityNote(activityAnalytics([], [], NOW))).toEqual({ key: 'activity.holo.empty' });
  });
  it('rows: steps, active kcal, workouts (health + logged) with changes, logged kcal when any', () => {
    const rows = activityRows(activityAnalytics(days, logged, NOW), true);
    expect(rows.map((r) => r.key)).toEqual(['steps', 'active_kcal', 'workouts', 'logged']);
    expect(rows[0]).toMatchObject({ value: 6000, change: 1000 });
    expect(rows[1]).toMatchObject({ value: 380, change: -40 });
    expect(rows[2]).toMatchObject({ value: 2, change: 1 });
    expect(rows[3]).toMatchObject({ value: 310, change: 210 });
    expect(activityRows(activityAnalytics(days, logged, NOW), false).every((r) => r.change === null)).toBe(true);
  });
  it('report: headline per goal, the goal row first, one tip with an action', () => {
    const a = activityAnalytics(days, logged, NOW);
    const noGoal = { weightKg: 80, goalWeightKg: null, weeks: null, suggestedKcal: null, applied: false };
    const move = buildActivityReport({ goals: ['move'], compare: true }, a, noGoal, man);
    expect(move.headline).toEqual({ key: 'activity.report.headline.move.more', params: { days: 6, total: 7, count: 1000 } });
    expect(move.rows[0].key).toBe('steps');
    expect(move.tip.line.key).toBe('activity.report.tip.move.walk');
    expect(move.tip.line.params?.count).toBe(workoutKcal('walk', 'moderate', 20, man));
    expect(move.tip.action).toEqual({ kind: 'addWorkout', type: 'walk' });

    const train = buildActivityReport({ goals: ['train'], compare: false }, a, noGoal, null);
    expect(train.headline).toEqual({ key: 'activity.report.headline.train.some', params: { count: 2, minutes: 70 } });
    expect(train.rows[0].key).toBe('workouts');

    const weight = buildActivityReport({ goals: ['weight'], compare: false }, a, { weightKg: 80, goalWeightKg: 76, weeks: 8, suggestedKcal: 2210, applied: false }, man);
    expect(weight.headline).toEqual({ key: 'activity.report.headline.weight.some', params: { kg: 4, count: 8 } });
    expect(weight.tip).toMatchObject({ line: { key: 'activity.report.tip.weight.apply', params: { count: 2210 } }, action: { kind: 'weightGoal' } });

    const empty = buildActivityReport({ goals: [], compare: true }, activityAnalytics([], [], NOW), noGoal, null);
    expect(empty.headline.key).toBe('activity.report.headline.empty');
    expect(empty.tip.line.key).toBe('activity.report.tip.move.walk_plain');
  });
});
