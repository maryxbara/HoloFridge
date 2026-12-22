/**
 * Coach space (behind coach_space; a missing flag row counts as off; user ids
 * in COACH_TESTER_IDS pass while it is off).
 *
 *   GET  /api/coach/today?date=YYYY-MM-DD     → { link, today }
 *   GET  /api/coach/week?date=YYYY-MM-DD      → { link, week }
 *   GET  /api/coach/progress?date=YYYY-MM-DD  → { link, progress }
 *   GET  /api/coach/workout/:dayId            → { workout, sets, stats }
 *   POST /api/coach/workout/:dayId/sets       { item_id, set_index, kg, reps }   Idempotency-Key
 *   POST /api/coach/workout/:dayId/done       { date }                            Idempotency-Key → { doneAt, stats }
 *   GET  /api/coach/list/missing?from&to[&slot] → { names, bySlot }
 *   POST /api/coach/list/missing              { from, to, slot? }                 Idempotency-Key
 *   POST /api/coach/weight                    { date, kg }                        Idempotency-Key
 *
 * Without a trainer link every read answers `link: null` and nothing else.
 * Ticks and Done stay in Holo: the contract has no event for them yet. A weight
 * is stored only while the client shares weight.daily; the daily summaries job
 * sends it from there.
 */

import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { commitIdempotent, idempotent, type IdempotencyDeps, type IdempotentRequest } from '../actions/idempotency.js';
import { MEAL_SLOTS, addDays, coachProgress, coachToday, coachWeek, isDay, isSlot, missingFoods, foodsAtHome, workoutOf, workoutStats, type CoachMeal, type MealSlot } from '../coach/plan.js';
import { createCoachStore, type CoachStore } from '../coach/store.js';
import type { TrainingDayRow } from '../coach/plan.js';
import { isCoachTester } from '../coach/testers.js';
import { sendWorkoutLogged } from '../coach/workoutLogged.js';
import { CHECKIN_SCOPE, readCheckin, sendCheckin } from '../coach/checkin.js';

export const COACH_FLAG = 'coach_space';
export const WEIGHT_SCOPE = 'weight.daily';
/** A list request covers at most two weeks of the plan. */
const MAX_RANGE_DAYS = 14;

export interface CoachRouteDeps extends IdempotencyDeps {
  store?: CoachStore;
  flag?: (key: string) => Promise<boolean>;
  now?: () => Date;
  /** Sends a finished day to the trainer under training.sets; tests pass a stub. */
  sendWorkout?: typeof sendWorkoutLogged;
  sendCheckin?: typeof sendCheckin;
}

const fail = (res: Response, status: number, code: string) => res.status(status).json({ success: false, code });

export function createCoachRoutes(deps: CoachRouteDeps = {}) {
  const router = Router();
  const store = deps.store ?? createCoachStore();
  const now = deps.now ?? (() => new Date());
  const flag =
    deps.flag ??
    (async (key: string) => {
      const { data } = await (deps.supabase ?? defaultSupabase).from('feature_flags').select('enabled').eq('key', key).maybeSingle();
      return data?.enabled === true;
    });

  router.use(async (req: AuthRequest, res, next) => {
    if (isCoachTester(req.user?.id)) return next();
    const on = await flag(COACH_FLAG).catch(() => false);
    return on ? next() : fail(res, 503, 'FEATURE_DISABLED');
  });

  const dayOf = (v: unknown) => (isDay(v) ? v : now().toISOString().slice(0, 10));
  const run = (h: (req: AuthRequest, res: Response) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      await h(req, res);
    } catch (err) {
      logger.error({ code: (err as { code?: string })?.code }, '[coach] request failed');
      if (!res.headersSent) fail(res, 500, 'COACH_FAILED');
    }
  };

  const linked = async (req: AuthRequest, res: Response) => {
    const link = await store.link(req.user!.id);
    if (!link) res.json({ success: true, data: { link: null } });
    return link;
  };

  router.get('/today', run(async (req, res) => {
    const link = await linked(req, res);
    if (!link) return;
    const id = req.user!.id;
    const [plans, days, next] = await Promise.all([
      store.plans(id), store.trainingDays(id),
      store.nextSession ? store.nextSession(id, new Date(now().getTime() - 60 * 60_000).toISOString()).catch(() => null) : Promise.resolve(null),
    ]);
    res.json({ success: true, data: { link: { trainerName: link.trainerName, sharesWeight: link.scopes.includes(WEIGHT_SCOPE), sharesCheckin: link.scopes.includes(CHECKIN_SCOPE) }, today: coachToday(dayOf(req.query.date), plans, days, next) } });
  }));

  router.get('/week', run(async (req, res) => {
    const link = await linked(req, res);
    if (!link) return;
    const id = req.user!.id;
    const [plans, days] = await Promise.all([store.plans(id), store.trainingDays(id)]);
    res.json({ success: true, data: { link: { trainerName: link.trainerName }, week: coachWeek(dayOf(req.query.date), plans, days) } });
  }));

  router.get('/progress', run(async (req, res) => {
    const link = await linked(req, res);
    if (!link) return;
    const id = req.user!.id;
    const [plans, days] = await Promise.all([store.plans(id), store.trainingDays(id)]);
    res.json({ success: true, data: { link: { trainerName: link.trainerName, sharesWeight: link.scopes.includes(WEIGHT_SCOPE), sharesCheckin: link.scopes.includes(CHECKIN_SCOPE) }, progress: coachProgress(dayOf(req.query.date), plans, days) } });
  }));

  const dayFor = async (userId: string, dayId: string) => (await store.trainingDays(userId)).find((d) => d.id === dayId) ?? null;

  /**
   * "Last time" under a set (mockup Holo · Today): for each exercise of this
   * day, the heaviest logged set of the newest earlier done day that had the
   * same exercise. Only this client's own rows; nothing is sent anywhere.
   */
  const previousSets = async (userId: string, day: TrainingDayRow): Promise<Record<string, { kg: number | null; reps: number | null }>> => {
    const out: Record<string, { kg: number | null; reps: number | null }> = {};
    const mine = (day.items ?? []).filter((i) => i.kind === 'exercise');
    if (!mine.length) return out;
    const keyOf = (i: { ref_id?: string | null; snapshot: { title: string } }) => (i.ref_id || i.snapshot.title || '').toLowerCase();
    const earlier = (await store.trainingDays(userId))
      .filter((d) => d.id !== day.id && d.status === 'done' && d.done_at)
      .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
      .slice(0, 12);
    for (const item of mine) {
      const key = keyOf(item);
      for (const d of earlier) {
        const match = (d.items ?? []).find((i) => i.kind === 'exercise' && keyOf(i) === key);
        if (!match) continue;
        const rows = (await store.sets(userId, d.id)).filter((x) => x.item_id === match.id && (x.kg !== null || x.reps !== null));
        if (!rows.length) continue;
        const best = rows.sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0]!;
        out[item.id] = { kg: best.kg, reps: best.reps };
        break;
      }
    }
    return out;
  };

  router.get('/workout/:dayId', run(async (req, res) => {
    if (!(await store.link(req.user!.id))) return fail(res, 404, 'NOT_LINKED');
    const day = await dayFor(req.user!.id, req.params.dayId);
    if (!day) return fail(res, 404, 'NOT_FOUND');
    const sets = await store.sets(req.user!.id, day.id);
    res.json({ success: true, data: { workout: workoutOf(day), sets, stats: day.status === 'done' ? workoutStats(sets, day.done_at) : null, previous: await previousSets(req.user!.id, day) } });
  }));

  const num = (v: unknown, max: number) => (v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);

  router.post('/workout/:dayId/sets', idempotent('coach_set', deps), run(async (req, res) => {
    const userId = req.user!.id;
    if (!(await store.link(userId))) return fail(res, 404, 'NOT_LINKED');
    const day = await dayFor(userId, req.params.dayId);
    if (!day) return fail(res, 404, 'NOT_FOUND');
    const b = req.body ?? {};
    const exercise = workoutOf(day).exercises.find((e) => e.id === b.item_id);
    const setIndex = Number.isInteger(b.set_index) && b.set_index >= 0 && b.set_index < Math.min(50, exercise?.sets ?? 50) ? (b.set_index as number) : -1;
    const kg = num(b.kg, 500);
    const reps = num(b.reps, 999);
    if (!exercise || setIndex < 0 || kg === undefined || reps === undefined) return fail(res, 400, 'BAD_SET');
    const set = { item_id: exercise.id, set_index: setIndex, kg: kg === null ? null : Math.round(kg * 10) / 10, reps: reps === null ? null : Math.round(reps) };
    await store.saveSet(userId, day.id, set);
    return commitIdempotent(req as IdempotentRequest, res, 200, { success: true, data: { set } }, deps);
  }));

  router.post('/workout/:dayId/done', idempotent('coach_done', deps), run(async (req, res) => {
    const userId = req.user!.id;
    if (!(await store.link(userId))) return fail(res, 404, 'NOT_LINKED');
    const day = await dayFor(userId, req.params.dayId);
    if (!day) return fail(res, 404, 'NOT_FOUND');
    const at = day.done_at ?? now().toISOString();
    if (day.status !== 'done') await store.markDone(userId, day.id, at);
    const daySets = await store.sets(userId, day.id);
    const stats = workoutStats(daySets, at);
    // The trainer sees the sets in LEGRAM only when the client shares them (training.sets).
    await (deps.sendWorkout ?? sendWorkoutLogged)(userId, day, daySets, at, now().toISOString().slice(0, 10))
      .catch((err: unknown) => logger.warn({ err, dayId: day.id }, '[coach] workout.logged failed'));
    return commitIdempotent(req as IdempotentRequest, res, 200, { success: true, data: { id: day.id, status: 'done', doneAt: at, stats } }, deps);
  }));

  const rangeMeals = async (userId: string, from: string, to: string): Promise<CoachMeal[]> => {
    const [plans, days] = await Promise.all([store.plans(userId), store.trainingDays(userId)]);
    const meals: CoachMeal[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) meals.push(...coachToday(d, plans, days).meals);
    return meals;
  };
  const range = (q: Record<string, unknown>): [string, string] | null => {
    const from = q.from;
    const to = q.to ?? q.from;
    if (!isDay(from) || !isDay(to) || to < from || addDays(from, MAX_RANGE_DAYS - 1) < to) return null;
    return [from, to];
  };
  /** `slot` narrows the range to one meal; anything else that is not a slot is refused. */
  const slotOf = (v: unknown): MealSlot | null | undefined => (v === undefined || v === null || v === '' ? null : isSlot(v) ? v : undefined);
  const missing = async (userId: string, from: string, to: string, slot: MealSlot | null) => {
    const [meals, fridge, list] = await Promise.all([rangeMeals(userId, from, to), store.fridgeNames(userId), store.listNames(userId)]);
    const bySlot: Partial<Record<MealSlot, string[]>> = {};
    for (const s of MEAL_SLOTS) {
      const names = missingFoods(meals.filter((m) => m.slot === s), fridge, list);
      if (names.length) bySlot[s] = names;
    }
    const shown = slot ? meals.filter((m) => m.slot === slot) : meals;
    return { names: missingFoods(shown, fridge, list), bySlot, atHome: foodsAtHome(shown, fridge) };
  };

  router.get('/list/missing', run(async (req, res) => {
    if (!(await store.link(req.user!.id))) return fail(res, 404, 'NOT_LINKED');
    const r = range(req.query as Record<string, unknown>);
    if (!r) return fail(res, 400, 'BAD_RANGE');
    const slot = slotOf(req.query.slot);
    if (slot === undefined) return fail(res, 400, 'BAD_SLOT');
    res.json({ success: true, data: await missing(req.user!.id, r[0], r[1], slot) });
  }));

  router.post('/list/missing', idempotent('coach_list', deps), run(async (req, res) => {
    const userId = req.user!.id;
    if (!(await store.link(userId))) return fail(res, 404, 'NOT_LINKED');
    const r = range(req.body ?? {});
    if (!r) return fail(res, 400, 'BAD_RANGE');
    const slot = slotOf(req.body?.slot);
    if (slot === undefined) return fail(res, 400, 'BAD_SLOT');
    const { names } = await missing(userId, r[0], r[1], slot);
    if (names.length) await store.addToList(userId, names);
    return commitIdempotent(req as IdempotentRequest, res, 200, { success: true, data: { added: names } }, deps);
  }));

  /** The weekly check-in (mockup Holo · Check-in): to the trainer only under checkin.weekly. */
  router.post('/checkin', idempotent('coach_checkin', deps), run(async (req, res) => {
    const body = readCheckin(req.body);
    if (!body) return fail(res, 400, 'BAD_CHECKIN');
    const sent = await (deps.sendCheckin ?? sendCheckin)(req.user!.id, body);
    if (sent === 'not_linked') return fail(res, 404, 'NOT_LINKED');
    if (sent === 'not_shared') return fail(res, 403, 'NOT_SHARED');
    if (sent === 'failed') return fail(res, 503, 'NOT_SENT');
    return commitIdempotent(req as IdempotentRequest, res, 200, { success: true, data: { week_start: body.week_start } }, deps);
  }));

  router.post('/weight', idempotent('coach_weight', deps), run(async (req, res) => {
    const userId = req.user!.id;
    const link = await store.link(userId);
    if (!link) return fail(res, 404, 'NOT_LINKED');
    if (!link.scopes.includes(WEIGHT_SCOPE)) return fail(res, 403, 'NOT_SHARED');
    const { date, kg } = req.body ?? {};
    if (!isDay(date) || typeof kg !== 'number' || !Number.isFinite(kg) || kg < 20 || kg > 400) return fail(res, 400, 'BAD_WEIGHT');
    const value = Math.round(kg * 10) / 10;
    await store.saveWeight(userId, date, value);
    return commitIdempotent(req as IdempotentRequest, res, 200, { success: true, data: { date, kg: value } }, deps);
  }));

  return router;
}

export const coachRoutes = createCoachRoutes();
