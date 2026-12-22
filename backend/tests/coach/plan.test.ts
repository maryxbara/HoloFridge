import { addDays, coachProgress, coachToday, coachWeek, mealsOf, missingFoods, mondayOf, workoutStats, type EnvelopeItem, type PlanRow, type TrainingDayRow } from '../../src/coach/plan';

const exercise = (id: string, title: string, sets = 3): EnvelopeItem => ({
  id,
  kind: 'exercise',
  snapshot: { title, instructions: null },
  prescription: { sets, reps: 10, seconds: null, load_kg: 20, rest_sec: 60, tempo: null },
  nutrition: { meal: null, grams: null, kcal: null },
});
const food = (id: string, title: string, meal: EnvelopeItem['nutrition']['meal'], kcal: number | null): EnvelopeItem => ({
  id,
  kind: 'food',
  snapshot: { title, instructions: null },
  prescription: { sets: null, reps: null, seconds: null, load_kg: null, rest_sec: null, tempo: null },
  nutrition: { meal, grams: 100, kcal },
});

const trainingPlan: PlanRow = {
  id: 'tp1',
  status: 'accepted',
  received_at: '2026-11-01T08:00:00Z',
  decided_at: '2026-11-02T08:00:00Z',
  envelope: { type: 'training', title: 'Strength', days: [] },
};
const mealPlan: PlanRow = {
  id: 'mp1',
  status: 'accepted',
  received_at: '2026-11-08T08:00:00Z',
  decided_at: '2026-11-10T08:00:00Z',
  envelope: {
    type: 'meal',
    title: 'Week 1',
    days: [
      { id: 'd1', title: 'Day 1', items: [food('f1', 'Oats', 'breakfast', 300)] },
      { id: 'd2', title: 'Day 2', items: [food('f2', 'Salmon', 'dinner', 400), food('f3', 'Rice', 'dinner', null), food('f4', 'Eggs', 'breakfast', 200)] },
      { id: 'd3', title: 'Day 3', items: [food('f5', 'Soup', 'lunch', 350)] },
    ],
  },
};
const pendingMeal: PlanRow = { ...mealPlan, id: 'mp2', status: 'pending', decided_at: null, received_at: '2026-11-11T08:00:00Z', envelope: { ...mealPlan.envelope, title: 'Week 2' } };

const day = (id: string, i: number, over: Partial<TrainingDayRow> = {}): TrainingDayRow => ({
  id,
  pending_plan_id: 'tp1',
  day_index: i,
  date: null,
  title: `Day ${i + 1}`,
  items: [exercise(`${id}-e1`, 'Squat'), exercise(`${id}-e2`, 'Row')],
  status: 'planned',
  done_at: null,
  ...over,
});

describe('coach plan', () => {
  it('dates', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(mondayOf('2026-11-12')).toBe('2026-11-09');
    expect(mondayOf('2026-11-15')).toBe('2026-11-09');
  });

  it('groups foods by slot in order and keeps the trainer kcal only when every food has one', () => {
    const meals = mealsOf(mealPlan.envelope.days[1]);
    expect(meals.map((m) => m.slot)).toEqual(['breakfast', 'dinner']);
    expect(meals[0]).toMatchObject({ title: 'Eggs', kcal: 200 });
    expect(meals[1]).toMatchObject({ title: 'Salmon, Rice', kcal: null });
  });

  it('today: meals laid out from the accept day, the first planned undated workout, the newest pending meal plan', () => {
    const days = [day('a', 0, { status: 'done', done_at: '2026-11-10T18:00:00Z' }), day('b', 1), day('c', 2)];
    const t = coachToday('2026-11-11', [trainingPlan, mealPlan, pendingMeal], days);
    expect(t.meals.map((m) => m.title)).toEqual(['Eggs', 'Salmon, Rice']);
    expect(t.workout?.id).toBe('b');
    expect(t.workout?.exercises).toHaveLength(2);
    expect(t.pendingMealPlan).toEqual({ id: 'mp2', title: 'Week 2' });
    expect(t.nextSession).toBeNull();
  });

  it('today: a workout done today stays the day workout; a dated day wins', () => {
    const done = [day('a', 0, { status: 'done', done_at: '2026-11-11T07:00:00Z' }), day('b', 1)];
    expect(coachToday('2026-11-11', [trainingPlan], done).workout?.id).toBe('a');
    const dated = [day('a', 0), day('b', 1, { date: '2026-11-11' })];
    expect(coachToday('2026-11-11', [trainingPlan], dated).workout?.id).toBe('b');
  });

  it('today: nothing without accepted plans; days of another plan are ignored', () => {
    const t = coachToday('2026-11-11', [pendingMeal], [day('x', 0, { pending_plan_id: 'other' })]);
    expect(t.workout).toBeNull();
    expect(t.meals).toEqual([]);
  });

  it('today: rest day only while a training plan exists, with the next dated planned day when there is one', () => {
    expect(coachToday('2026-11-11', [trainingPlan], [day('a', 0)]).restDay).toBeNull();
    const allDone = [day('a', 0, { status: 'done', done_at: '2026-11-09T07:00:00Z' })];
    expect(coachToday('2026-11-11', [trainingPlan], allDone).restDay).toEqual({ next: null });
    const dated = [day('a', 0, { date: '2026-11-15', title: 'Upper body' }), day('b', 1, { date: '2026-11-13', title: 'Legs' }), day('c', 2, { date: '2026-11-10' })];
    const t = coachToday('2026-11-11', [trainingPlan], dated);
    expect(t.workout).toBeNull();
    expect(t.restDay).toEqual({ next: { title: 'Legs', date: '2026-11-13' } });
    expect(coachToday('2026-11-11', [mealPlan], []).restDay).toBeNull();
  });

  it('workout stats: sets, kg × reps over weighed sets, time from the first set to Done', () => {
    const sets = [
      { kg: 20, reps: 10, done_at: '2026-11-12T08:05:00Z' },
      { kg: 20, reps: 8, done_at: '2026-11-12T08:01:00Z' },
      { kg: null, reps: 12, done_at: '2026-11-12T08:09:00Z' },
    ];
    expect(workoutStats(sets, '2026-11-12T08:31:30Z')).toEqual({ sets: 3, kgLifted: 360, seconds: 30 * 60 + 30 });
    expect(workoutStats([{ kg: null, reps: 10 }], '2026-11-12T08:00:00Z')).toEqual({ sets: 1, kgLifted: null, seconds: null });
    expect(workoutStats([], null)).toEqual({ sets: 0, kgLifted: null, seconds: null });
  });

  it('week: seven days from Monday, undated training listed apart', () => {
    const w = coachWeek('2026-11-12', [trainingPlan, mealPlan], [day('a', 0), day('b', 1, { date: '2026-11-13' })]);
    expect(w.from).toBe('2026-11-09');
    expect(w.days.map((d) => d.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']);
    expect(w.days[1].meals.map((m) => m.title)).toEqual(['Oats']);
    expect(w.days[3].meals.map((m) => m.title)).toEqual(['Soup']);
    expect(w.days[4].workouts.map((x) => x.id)).toEqual(['b']);
    expect(w.training.map((x) => x.id)).toEqual(['a']);
  });

  it('progress: workouts done this week and plan done of total', () => {
    const days = [day('a', 0, { status: 'done', done_at: '2026-11-03T10:00:00Z' }), day('b', 1, { status: 'done', done_at: '2026-11-10T10:00:00Z' }), day('c', 2)];
    expect(coachProgress('2026-11-12', [trainingPlan], days)).toEqual({ workoutsThisWeek: 1, planDone: 2, planTotal: 3 });
  });

  it('missing foods: not in the fridge or the list, by normalised name, once each', () => {
    const meals = mealsOf(mealPlan.envelope.days[1]).concat(mealsOf(mealPlan.envelope.days[1]));
    expect(missingFoods(meals, ['  salmon '], ['RICE'])).toEqual(['Eggs']);
    expect(missingFoods(meals, [], [])).toEqual(['Eggs', 'Salmon', 'Rice']);
  });
});
