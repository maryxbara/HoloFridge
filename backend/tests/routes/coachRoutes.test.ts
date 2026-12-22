/**
 * /api/coach: off unless the flag row is on; no link answers link: null;
 * set ticks are checked against the trainer's plan; Done keeps the first time;
 * the missing list adds only what is missing; a weight needs weight.daily;
 * every write replays on the same Idempotency-Key.
 */

import express from 'express';
import request from 'supertest';
import { createCoachRoutes } from '../../src/routes/coachRoutes';
import type { CoachStore, SetRow } from '../../src/coach/store';
import type { EnvelopeItem, PlanRow, TrainingDayRow } from '../../src/coach/plan';

const commits: Record<string, any>[] = [];
function commitsDb() {
  const from = (table: string) => {
    if (table !== 'action_commits') throw new Error(`unexpected table ${table}`);
    const filters: [string, unknown][] = [];
    const b: any = {
      select: () => b,
      eq: (c: string, v: unknown) => (filters.push([c, v]), b),
      maybeSingle: async () => ({ data: commits.find((r) => filters.every(([c, v]) => r[c] === v)) ?? null, error: null }),
      insert: async (row: Record<string, any>) => (commits.push(row), { error: null }),
    };
    return b;
  };
  return { from };
}

const exercise = (id: string, sets: number): EnvelopeItem => ({
  id,
  kind: 'exercise',
  snapshot: { title: id, instructions: null },
  prescription: { sets, reps: 10, seconds: null, load_kg: 20, rest_sec: null, tempo: null },
  nutrition: { meal: null, grams: null, kcal: null },
});

const plans: PlanRow[] = [
  { id: 'tp1', status: 'accepted', received_at: '2026-11-01T08:00:00Z', decided_at: '2026-11-02T08:00:00Z', envelope: { type: 'training', title: 'T', days: [] } },
  {
    id: 'mp1',
    status: 'accepted',
    received_at: '2026-11-11T08:00:00Z',
    decided_at: '2026-11-12T08:00:00Z',
    envelope: {
      type: 'meal',
      title: 'M',
      days: [
        {
          id: 'd1',
          title: 'D1',
          items: [
            { id: 'f1', kind: 'food', snapshot: { title: 'Oats', instructions: null }, prescription: { sets: null, reps: null, seconds: null, load_kg: null, rest_sec: null, tempo: null }, nutrition: { meal: 'breakfast', grams: 80, kcal: 300 } },
            { id: 'f2', kind: 'food', snapshot: { title: 'Milk', instructions: null }, prescription: { sets: null, reps: null, seconds: null, load_kg: null, rest_sec: null, tempo: null }, nutrition: { meal: 'breakfast', grams: 200, kcal: 120 } },
          ],
        },
      ],
    },
  },
];

function fakeStore(opts: { linked?: boolean; scopes?: string[] } = {}) {
  const days: TrainingDayRow[] = [{ id: 'day1', pending_plan_id: 'tp1', day_index: 0, date: null, title: 'Legs', items: [exercise('squat', 3)], status: 'planned', done_at: null }];
  const sets: SetRow[] = [];
  const weights: { day: string; kg: number }[] = [];
  const added: string[][] = [];
  const store: CoachStore = {
    link: async () => (opts.linked === false ? null : { trainerName: 'Anna', scopes: opts.scopes ?? ['training_plan.write'] }),
    plans: async () => plans,
    trainingDays: async () => days,
    sets: async () => sets,
    saveSet: async (_u, _d, s) => {
      sets.push(s);
    },
    markDone: async (_u, id, at) => {
      const d = days.find((x) => x.id === id)!;
      d.status = 'done';
      d.done_at = at;
    },
    saveWeight: async (_u, day, kg) => {
      weights.push({ day, kg });
    },
    fridgeNames: async () => ['milk'],
    listNames: async () => [],
    addToList: async (_u, names) => {
      added.push(names);
    },
  };
  return { store, days, sets, weights, added };
}

function app(store: CoachStore, on = true) {
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => {
    req.user = { id: 'u1' };
    next();
  });
  a.use('/api/coach', createCoachRoutes({ store, flag: async () => on, now: () => new Date('2026-11-12T09:00:00Z'), supabase: commitsDb() }));
  return a;
}

let n = 0;
const key = () => `test-key-${++n}-abcdef`;

beforeEach(() => {
  commits.length = 0;
});

describe('/api/coach', () => {
  it('answers 503 FEATURE_DISABLED with the flag off', async () => {
    const res = await request(app(fakeStore().store, false)).get('/api/coach/today?date=2026-11-12');
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('FEATURE_DISABLED');
  });

  it('lets a coach tester in with the flag off, and only the tester', async () => {
    const before = process.env.COACH_TESTER_IDS;
    try {
      process.env.COACH_TESTER_IDS = 'someone-else, u1';
      expect((await request(app(fakeStore().store, false)).get('/api/coach/today?date=2026-11-12')).status).toBe(200);
      process.env.COACH_TESTER_IDS = 'someone-else';
      expect((await request(app(fakeStore().store, false)).get('/api/coach/today?date=2026-11-12')).status).toBe(503);
    } finally {
      if (before === undefined) delete process.env.COACH_TESTER_IDS;
      else process.env.COACH_TESTER_IDS = before;
    }
  });

  it('answers link: null without a trainer, and nothing else', async () => {
    const res = await request(app(fakeStore({ linked: false }).store)).get('/api/coach/today?date=2026-11-12');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ link: null });
  });

  it('today: workout, meals, sharesWeight from the granted scopes, no-store', async () => {
    const res = await request(app(fakeStore({ scopes: ['weight.daily'] }).store)).get('/api/coach/today?date=2026-11-12');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.link).toEqual({ trainerName: 'Anna', sharesWeight: true, sharesCheckin: false });
    expect(res.body.data.today.workout.id).toBe('day1');
    expect(res.body.data.today.meals[0]).toMatchObject({ slot: 'breakfast', title: 'Oats, Milk', kcal: 420 });
  });

  it('sets: needs an Idempotency-Key, checks the exercise and the set index, replays', async () => {
    const f = fakeStore();
    const a = app(f.store);
    expect((await request(a).post('/api/coach/workout/day1/sets').send({ item_id: 'squat', set_index: 0, kg: 20, reps: 10 })).status).toBe(400);
    for (const bad of [{ item_id: 'nope', set_index: 0 }, { item_id: 'squat', set_index: 3 }, { item_id: 'squat', set_index: 0, kg: 501 }, { item_id: 'squat', set_index: 0, reps: -1 }]) {
      const r = await request(a).post('/api/coach/workout/day1/sets').set('Idempotency-Key', key()).send(bad);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('BAD_SET');
    }
    const k = key();
    const body = { item_id: 'squat', set_index: 2, kg: 22.46, reps: 8 };
    const first = await request(a).post('/api/coach/workout/day1/sets').set('Idempotency-Key', k).send(body);
    expect(first.status).toBe(200);
    expect(first.body.data.set).toEqual({ item_id: 'squat', set_index: 2, kg: 22.5, reps: 8 });
    const again = await request(a).post('/api/coach/workout/day1/sets').set('Idempotency-Key', k).send(body);
    expect(again.headers['idempotent-replay']).toBe('true');
    expect(f.sets).toHaveLength(1);
  });

  it('sets and workout: another day is not found', async () => {
    const a = app(fakeStore().store);
    expect((await request(a).get('/api/coach/workout/other')).status).toBe(404);
    expect((await request(a).post('/api/coach/workout/other/sets').set('Idempotency-Key', key()).send({ item_id: 'squat', set_index: 0 })).status).toBe(404);
  });

  it('done: marks the day done once and keeps the first time', async () => {
    const f = fakeStore();
    const a = app(f.store);
    const r1 = await request(a).post('/api/coach/workout/day1/done').set('Idempotency-Key', key()).send({ date: '2026-11-12' });
    expect(r1.body.data).toEqual({ id: 'day1', status: 'done', doneAt: '2026-11-12T09:00:00.000Z', stats: { sets: 0, kgLifted: null, seconds: null } });
    f.days[0].done_at = '2026-11-12T08:00:00.000Z';
    const r2 = await request(a).post('/api/coach/workout/day1/done').set('Idempotency-Key', key()).send({ date: '2026-11-12' });
    expect(r2.body.data.doneAt).toBe('2026-11-12T08:00:00.000Z');
  });

  it('done: stats from the logged sets, time from the first set to Done; the workout read carries them once done', async () => {
    const f = fakeStore();
    f.sets.push(
      { item_id: 'squat', set_index: 0, kg: 20, reps: 10, done_at: '2026-11-12T08:20:00.000Z' },
      { item_id: 'squat', set_index: 1, kg: 22.5, reps: 8, done_at: '2026-11-12T08:24:00.000Z' },
      { item_id: 'squat', set_index: 2, kg: null, reps: 8, done_at: '2026-11-12T08:27:00.000Z' },
    );
    const a = app(f.store);
    expect((await request(a).get('/api/coach/workout/day1')).body.data.stats).toBeNull();
    const r = await request(a).post('/api/coach/workout/day1/done').set('Idempotency-Key', key()).send({ date: '2026-11-12' });
    expect(r.body.data.stats).toEqual({ sets: 3, kgLifted: 380, seconds: 40 * 60 });
    expect((await request(a).get('/api/coach/workout/day1')).body.data.stats).toEqual({ sets: 3, kgLifted: 380, seconds: 40 * 60 });
  });

  it('missing list per meal: bySlot on the read, a slot adds only that meal; a bad slot is refused', async () => {
    const f = fakeStore();
    const a = app(f.store);
    const shown = await request(a).get('/api/coach/list/missing?from=2026-11-12&to=2026-11-12');
    expect(shown.body.data.bySlot).toEqual({ breakfast: ['Oats'] });
    expect((await request(a).get('/api/coach/list/missing?from=2026-11-12&slot=lunch')).body.data.names).toEqual([]);
    const none = await request(a).post('/api/coach/list/missing').set('Idempotency-Key', key()).send({ from: '2026-11-12', slot: 'dinner' });
    expect(none.body.data.added).toEqual([]);
    expect(f.added).toEqual([]);
    const one = await request(a).post('/api/coach/list/missing').set('Idempotency-Key', key()).send({ from: '2026-11-12', slot: 'breakfast' });
    expect(one.body.data.added).toEqual(['Oats']);
    expect(f.added).toEqual([['Oats']]);
    expect((await request(a).get('/api/coach/list/missing?from=2026-11-12&slot=brunch')).body.code).toBe('BAD_SLOT');
    expect((await request(a).post('/api/coach/list/missing').set('Idempotency-Key', key()).send({ from: '2026-11-12', slot: 5 })).body.code).toBe('BAD_SLOT');
  });

  it('missing list: shows then adds only foods not in the fridge or the list; range is checked', async () => {
    const f = fakeStore();
    const a = app(f.store);
    const shown = await request(a).get('/api/coach/list/missing?from=2026-11-12&to=2026-11-12');
    expect(shown.body.data.names).toEqual(['Oats']);
    expect(f.added).toEqual([]);
    const posted = await request(a).post('/api/coach/list/missing').set('Idempotency-Key', key()).send({ from: '2026-11-12', to: '2026-11-12' });
    expect(posted.body.data.added).toEqual(['Oats']);
    expect(f.added).toEqual([['Oats']]);
    expect((await request(a).get('/api/coach/list/missing?from=2026-11-12&to=2026-11-30')).body.code).toBe('BAD_RANGE');
    expect((await request(a).get('/api/coach/list/missing?from=2026-11-12&to=2026-11-11')).status).toBe(400);
  });

  it('weight: refused without weight.daily, stored once a day with it', async () => {
    const off = fakeStore();
    const r = await request(app(off.store)).post('/api/coach/weight').set('Idempotency-Key', key()).send({ date: '2026-11-12', kg: 70 });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('NOT_SHARED');
    expect(off.weights).toEqual([]);

    const on = fakeStore({ scopes: ['weight.daily'] });
    const a = app(on.store);
    expect((await request(a).post('/api/coach/weight').set('Idempotency-Key', key()).send({ date: '2026-11-12', kg: 19 })).body.code).toBe('BAD_WEIGHT');
    expect((await request(a).post('/api/coach/weight').set('Idempotency-Key', key()).send({ date: 'today', kg: 70 })).status).toBe(400);
    const ok = await request(a).post('/api/coach/weight').set('Idempotency-Key', key()).send({ date: '2026-11-12', kg: 70.04 });
    expect(ok.body.data).toEqual({ date: '2026-11-12', kg: 70 });
    expect(on.weights).toEqual([{ day: '2026-11-12', kg: 70 }]);
  });

  it('writes without a link are refused', async () => {
    const a = app(fakeStore({ linked: false }).store);
    expect((await request(a).post('/api/coach/weight').set('Idempotency-Key', key()).send({ date: '2026-11-12', kg: 70 })).status).toBe(404);
    expect((await request(a).post('/api/coach/list/missing').set('Idempotency-Key', key()).send({ from: '2026-11-12' })).status).toBe(404);
  });
});
