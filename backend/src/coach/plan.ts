/**
 * Coach space: what the client sees of the trainer's plans, read from what the
 * bridge already stored. Nothing here is invented:
 *
 * - Training: the days of the newest accepted training plan, in the trainer's
 *   order. `training_plan_days.date` stays null (materialise.ts: the day is the
 *   client's to choose), so "today's workout" is a dated day for today when
 *   there is one, else the first day not done yet.
 * - Meals: the newest accepted meal plan, laid out the way materialise.ts laid
 *   it out on accept — consecutive UTC days from the day it was accepted.
 * - The trainer's own numbers (kcal per food) are shown as sent, never
 *   recomputed; a meal with a food without kcal has no total.
 * - Sessions: the contract has no event that brings one to Holo, so there is
 *   no next session (docs/bridge/coach-space-contract-proposal.md).
 * - Exercise photos: the contract carries none (proposal §6), so none here.
 */

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const isSlot = (v: unknown): v is MealSlot => typeof v === 'string' && (MEAL_SLOTS as readonly string[]).includes(v);

export interface EnvelopeItem {
  id: string;
  kind: 'exercise' | 'food';
  ref_id?: string | null;
  snapshot: { title: string; instructions: string | null };
  prescription: { sets: number | null; reps: number | null; seconds: number | null; load_kg: number | null; rest_sec: number | null; tempo: string | null };
  nutrition: { meal: MealSlot | null; grams: number | null; kcal: number | null };
}

export interface EnvelopeDay {
  id: string;
  title: string;
  items: EnvelopeItem[];
}

export interface PlanRow {
  id: string;
  status: 'pending' | 'accepted' | 'declined';
  received_at: string;
  decided_at: string | null;
  envelope: { type: 'training' | 'meal'; title: string; days: EnvelopeDay[] };
}

export interface TrainingDayRow {
  id: string;
  pending_plan_id: string;
  day_index: number;
  date: string | null;
  title: string;
  items: EnvelopeItem[];
  status: 'planned' | 'done' | 'skipped';
  done_at: string | null;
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
  /** Legram library id (ex_001…) when the exercise is from the library, for its photos and names. */
  ref?: string | null;
}

export interface CoachWorkout {
  id: string;
  title: string;
  dayIndex: number;
  status: TrainingDayRow['status'];
  doneAt: string | null;
  exercises: CoachExercise[];
}

export interface CoachMeal {
  slot: MealSlot;
  title: string;
  foods: { name: string; grams: number | null }[];
  /** The trainer's kcal for the portion, summed; null when a food has none. */
  kcal: number | null;
}

export interface CoachNextSession {
  title: string;
  startsAt: string;
  durationMin: number;
}

export interface CoachToday {
  workout: CoachWorkout | null;
  meals: CoachMeal[];
  /** A meal plan the client has not accepted yet: "Add to my week" accepts it. */
  pendingMealPlan: { id: string; title: string } | null;
  /** The next planned session from the trainer's calendar (session.scheduled, Dec 2026), or null. */
  nextSession: CoachNextSession | null;
  /**
   * No workout today while a training plan exists. `next` is the next dated
   * training day still planned; null when there is none (undated days are
   * the client's to choose, so one of them would be today's workout).
   */
  restDay: { next: { title: string; date: string } | null } | null;
}

/** What the Done screen shows, from the sets the client logged. */
export interface WorkoutStats {
  sets: number;
  /** kg × reps over the sets that have both; null when none has. */
  kgLifted: number | null;
  /** From the first logged set to Done; null without a set or a Done time. */
  seconds: number | null;
}

export interface CoachWeekDay {
  date: string;
  meals: CoachMeal[];
  workouts: CoachWorkout[];
}

export interface CoachWeek {
  from: string;
  days: CoachWeekDay[];
  /** Training days without a date, in the trainer's order. */
  training: CoachWorkout[];
  pendingMealPlan: { id: string; title: string } | null;
}

export interface CoachProgress {
  workoutsThisWeek: number;
  planDone: number;
  planTotal: number;
}

const SLOT_ORDER = MEAL_SLOTS;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week the day falls in. */
export function mondayOf(day: string): string {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}

const newest = (rows: PlanRow[], type: 'training' | 'meal', status: PlanRow['status']) =>
  rows
    .filter((r) => r.envelope?.type === type && r.status === status)
    .sort((a, b) => (b.decided_at ?? b.received_at).localeCompare(a.decided_at ?? a.received_at))[0] ?? null;

/** 3 Dec 2026: Legram's public library ids (ex_001…) are shared with the app's exercise photos and names. */
export const libraryRef = (ref: string | null | undefined): string | null => (ref && /^ex_\d{3,4}$/.test(ref) ? ref : null);

export function workoutOf(row: TrainingDayRow): CoachWorkout {
  return {
    id: row.id,
    title: row.title,
    dayIndex: row.day_index,
    status: row.status,
    doneAt: row.done_at,
    exercises: (row.items ?? [])
      .filter((i) => i.kind === 'exercise')
      .map((i) => ({
        id: i.id,
        title: i.snapshot.title,
        note: i.snapshot.instructions,
        sets: i.prescription.sets,
        reps: i.prescription.reps,
        seconds: i.prescription.seconds,
        kg: i.prescription.load_kg,
        restSec: i.prescription.rest_sec,
        ...(libraryRef(i.ref_id) ? { ref: libraryRef(i.ref_id) } : {}),
      })),
  };
}

export function mealsOf(day: EnvelopeDay): CoachMeal[] {
  const bySlot = new Map<MealSlot, EnvelopeItem[]>();
  for (const item of day.items) {
    if (item.kind !== 'food') continue;
    const slot = item.nutrition.meal ?? 'snack';
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), item]);
  }
  return SLOT_ORDER.filter((s) => bySlot.has(s)).map((slot) => {
    const items = bySlot.get(slot)!;
    const known = items.every((i) => typeof i.nutrition.kcal === 'number');
    return {
      slot,
      title: items.map((i) => i.snapshot.title).join(', '),
      foods: items.map((i) => ({ name: i.snapshot.title, grams: i.nutrition.grams })),
      kcal: known ? Math.round(items.reduce((s, i) => s + (i.nutrition.kcal as number), 0)) : null,
    };
  });
}

/** The accepted meal plan's day for a date, laid out from the accept day as on accept. */
function mealDay(plan: PlanRow | null, date: string): EnvelopeDay | null {
  if (!plan?.decided_at) return null;
  const start = plan.decided_at.slice(0, 10);
  const index = plan.envelope.days.findIndex((_, i) => addDays(start, i) === date);
  return index >= 0 ? plan.envelope.days[index] : null;
}

/** The training days of the newest accepted training plan, in order. */
function currentTraining(plans: PlanRow[], days: TrainingDayRow[]): TrainingDayRow[] {
  const plan = newest(plans, 'training', 'accepted');
  if (!plan) return [];
  return days.filter((d) => d.pending_plan_id === plan.id).sort((a, b) => a.day_index - b.day_index);
}

const pendingOf = (plans: PlanRow[]) => {
  const p = newest(plans, 'meal', 'pending');
  return p ? { id: p.id, title: p.envelope.title } : null;
};

export function coachToday(today: string, plans: PlanRow[], days: TrainingDayRow[], nextSession: CoachNextSession | null = null): CoachToday {
  const training = currentTraining(plans, days);
  const pick =
    training.find((d) => d.date === today) ??
    training.find((d) => d.done_at?.slice(0, 10) === today) ??
    training.find((d) => d.status === 'planned' && d.date === null) ??
    null;
  const meal = mealDay(newest(plans, 'meal', 'accepted'), today);
  const next = training
    .filter((d): d is TrainingDayRow & { date: string } => d.status === 'planned' && d.date !== null && d.date > today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  return {
    workout: pick ? workoutOf(pick) : null,
    meals: meal ? mealsOf(meal) : [],
    pendingMealPlan: pendingOf(plans),
    nextSession,
    restDay: !pick && training.length ? { next: next ? { title: next.title, date: next.date } : null } : null,
  };
}

export function workoutStats(sets: readonly { kg: number | null; reps: number | null; done_at?: string | null }[], doneAt: string | null): WorkoutStats {
  const weighed = sets.filter((s) => s.kg != null && s.reps != null);
  const times = sets.map((s) => (s.done_at ? Date.parse(s.done_at) : NaN)).filter((n) => Number.isFinite(n));
  const end = doneAt ? Date.parse(doneAt) : NaN;
  return {
    sets: sets.length,
    kgLifted: weighed.length ? Math.round(weighed.reduce((sum, s) => sum + (s.kg as number) * (s.reps as number), 0)) : null,
    seconds: times.length && Number.isFinite(end) ? Math.max(0, Math.round((end - Math.min(...times)) / 1000)) : null,
  };
}

export function coachWeek(anyDay: string, plans: PlanRow[], days: TrainingDayRow[]): CoachWeek {
  const from = mondayOf(anyDay);
  const training = currentTraining(plans, days);
  const mealPlan = newest(plans, 'meal', 'accepted');
  return {
    from,
    days: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(from, i);
      const meal = mealDay(mealPlan, date);
      return { date, meals: meal ? mealsOf(meal) : [], workouts: training.filter((d) => d.date === date).map(workoutOf) };
    }),
    training: training.filter((d) => d.date === null).map(workoutOf),
    pendingMealPlan: pendingOf(plans),
  };
}

export function coachProgress(anyDay: string, plans: PlanRow[], days: TrainingDayRow[]): CoachProgress {
  const from = mondayOf(anyDay);
  const to = addDays(from, 6);
  const training = currentTraining(plans, days);
  const inWeek = (d: TrainingDayRow) => {
    const day = d.done_at?.slice(0, 10);
    return Boolean(day && day >= from && day <= to);
  };
  return {
    workoutsThisWeek: days.filter((d) => d.status === 'done' && inWeek(d)).length,
    planDone: training.filter((d) => d.status === 'done').length,
    planTotal: training.length,
  };
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Foods of the plan's days in the range that are neither in the fridge nor on
 * an unchecked list row, by name, once each, in plan order.
 */
/** How many of the plan's foods in these meals are already in the fridge (mockup Holo · Shopping). */
export function foodsAtHome(meals: CoachMeal[], fridge: readonly string[]): number {
  const have = new Set(fridge.map(norm));
  const seen = new Set<string>();
  for (const m of meals) for (const f of m.foods) { const k = norm(f.name); if (k && have.has(k)) seen.add(k); }
  return seen.size;
}

export function missingFoods(meals: CoachMeal[], fridge: readonly string[], list: readonly string[]): string[] {
  const have = new Set([...fridge, ...list].map(norm));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of meals) {
    for (const f of m.foods) {
      const k = norm(f.name);
      if (!k || have.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(f.name.trim());
    }
  }
  return out;
}
