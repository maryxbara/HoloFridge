/**
 * /api/academy/v3 (V3_SPEC.md, Mariia 13 Nov): behind academy_v2 and day 21,
 * lessons in order, 10 XP once per lesson, the level exam only after all 50
 * lessons (10 questions, pass at 8, one attempt a local day, 30 XP once, the
 * certificate on the first pass), a level open once the one below it is
 * certified, v2 certificates included.
 */
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import express from 'express';
import request from 'supertest';
import { createAcademyRoutes } from '../../src/routes/academyRoutes';
import { createAcademyService, type AcademyStore, type CertificateRow, type ExamAttemptRow } from '../../src/academy/service';
import { createV3Service, type V3Content } from '../../src/academy/v3';
import { requiredNodes, type AnswerRow, type CompletionRow } from '../../src/academy/progress';
import { V3_MAP, levelTotal, unitsOf } from '../../src/academy/content/v3/map';
import { grade, playQuestion } from '../../src/academy/content/v3/play';
import { v3Entry, v3Lesson, v3Lessons } from '../../src/academy/content/v3/load';
import type { V3Lesson, V3Question, V3Source } from '../../src/academy/content/v3/schema';

const U = '00000000-0000-4000-8000-0000000000aa';
type Row = CompletionRow & { user_id: string; idempotency_key: string };

function memoryStore() {
  const s = {
    completions: [] as Row[],
    answers: [] as (AnswerRow & { user_id: string; node_id: string; idempotency_key: string; local_date?: string })[],
    attempts: [] as (ExamAttemptRow & { user_id: string; idempotency_key: string })[],
    certificates: [] as (CertificateRow & { user_id: string })[],
  };
  let clock = 0;
  const unused = async () => {
    throw new Error('not used by V3');
  };
  const store = {
    completions: async (u: string) => s.completions.filter((c) => c.user_id === u),
    async insertCompletion(r: Row) {
      if (s.completions.some((c) => c.user_id === r.user_id && (c.node_id === r.node_id || c.idempotency_key === r.idempotency_key))) return 'duplicate';
      s.completions.push(r);
      return 'ok';
    },
    async insertAnswer(r: (typeof s.answers)[number]) {
      if (s.answers.some((a) => a.user_id === r.user_id && a.idempotency_key === r.idempotency_key)) return 'duplicate';
      s.answers.push({ ...r, answered_at: String((clock += 1)).padStart(6, '0') });
      return 'ok';
    },
    answersOn: async (u: string, n: string, d: string) => s.answers.filter((a) => a.user_id === u && a.node_id === n && a.local_date === d),
    examAttempts: async (u: string) => s.attempts.filter((a) => a.user_id === u),
    async insertExamAttempt(r: (typeof s.attempts)[number]) {
      if (s.attempts.some((a) => a.user_id === r.user_id && ((a.node_id === r.node_id && a.local_date === r.local_date) || a.idempotency_key === r.idempotency_key))) return 'duplicate';
      s.attempts.push(r);
      return 'ok';
    },
    certificates: async (u: string) => s.certificates.filter((c) => c.user_id === u).map(({ user_id: _u, ...c }) => c),
    async insertCertificate(r: { user_id: string; subject: CertificateRow['subject']; level: CertificateRow['level']; score: number }) {
      if (s.certificates.some((c) => c.user_id === r.user_id && c.subject === r.subject && c.level === r.level)) return 'duplicate';
      const code = { fridge: 'FR', cooking: 'CO', shopping: 'SH', nutrition: 'NU', movement: 'MO' }[r.subject];
      s.certificates.push({ ...r, issued_at: now.toISOString(), number: `HA-${code}-${r.level[0].toUpperCase()}-${String(s.certificates.length + 1).padStart(6, '0')}` });
      return 'ok';
    },
    event: async () => undefined,
    answers: unused,
  } as unknown as AcademyStore;
  return { s, store };
}

/** A full Easy fridge level: 50 lessons in the map's units, four questions and a bridge each. */
const L = (en: string) => ({ en, ua: `${en} (ua)` });
function fullLevel(): V3Content {
  const ids = unitsOf('fridge', 'easy').flatMap((u) => Array.from({ length: u.lessons }, (_, i) => ({ unit: u.unit, n: i + 1, id: `fh1-${u.unit}-${i + 1}` })));
  const sources: Record<string, V3Source> = { s1: { title: 'FDA — Cold facts', url: 'https://www.fda.gov/' } };
  const lessons: V3Lesson[] = ids.map(({ unit, n, id }, i) => ({
    id,
    track: 'fridge',
    level: 1,
    unit,
    n,
    premium: n === 5 && (unit === 7 || unit === 10),
    title: L(`Lesson ${id}.`),
    media: { cover: `cover_${id}.jpg` },
    questions: [
      { type: 'choice', q: L(`Pick for ${id}?`), options: [L('Right'), L('Wrong'), L('Also wrong')], answer: 0, why: L('Because.'), source: 's1' },
      { type: 'truefalse', q: L(`True for ${id}?`), answer: true, why: L('Because.'), source: 's1' },
      { type: 'order', q: L('Put in order.'), items: [L('First'), L('Second'), L('Third')], why: L('Because.'), source: 's1' },
      { type: 'match', q: L('Match.'), pairs: [[L('Fish'), L('Bottom')], [L('Mince'), L('Bottom')], [L('Herbs'), L('Door')]], why: L('Because.'), source: 's1' },
      { type: 'bridge', route: 'home.inventory.add', action: L('Add one item.'), recallNext: L(`You did ${id}.`), nextLessonId: ids[i + 1]?.id ?? 'fh2-1-1' },
    ],
  }));
  const byId = new Map(lessons.map((l) => [l.id, { lesson: l, sources }]));
  return { entry: (id) => byId.get(id) ?? null, lessons: (track, level) => (track === 'fridge' && level === 1 ? lessons : []) };
}

let now = new Date('2026-11-13T12:00:00Z');
const today = () => now.toISOString().slice(0, 10);
let flags: Record<string, boolean>;
let mem: ReturnType<typeof memoryStore>;
/** Premium unless a test says otherwise, so the daily limit stays out of the way. */
let userPlan: 'free' | 'standard' | 'premium' = 'premium';
let filmList: string[] = [];

function app(content?: V3Content) {
  mem = memoryStore();
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    (req as any).user = { id: req.header('x-user') };
    next();
  });
  const service = createAcademyService({ store: mem.store, now: () => now, plan: async () => 'free', aiConsent: async () => false, keyForName: async () => null });
  const v3 = createV3Service({ store: mem.store, now: () => now, content, plan: async () => userPlan, films: async () => filmList });
  a.use('/api/academy', createAcademyRoutes({ service, v3, supabase: commitsDb(), flag: async (k) => flags[k] ?? false }));
  return a;
}

function commitsDb() {
  const rows: Record<string, unknown>[] = [];
  return {
    from: () => ({
      select: () => {
        const f: Record<string, unknown> = {};
        const q = {
          eq: (k: string, v: unknown) => ((f[k] = v), q),
          maybeSingle: async () => ({ data: rows.find((r) => Object.entries(f).every(([k, v]) => r[k] === v)) ?? null, error: null }),
        };
        return q;
      },
      insert: async (row: Record<string, unknown>) => (rows.push(row), { error: null }),
    }),
  };
}

let keyN = 0;
const key = () => `v3-test-${(keyN += 1)}`;
const post = (a: express.Express, url: string, body: object, k: string | null = key()) => {
  const r = request(a).post(`/api/academy${url}`).set('x-user', U);
  return (k ? r.set('Idempotency-Key', k) : r).send(body);
};
const get = (a: express.Express, url: string) => request(a).get(`/api/academy${url}`).set('x-user', U);

function finishPath() {
  for (let d = 1; d <= 21; d += 1) {
    const date = new Date(Date.parse('2026-10-01T00:00:00Z') + (d - 1) * 86_400_000).toISOString().slice(0, 10);
    for (const n of requiredNodes(d)) mem.s.completions.push({ user_id: U, node_id: n.id, day: d, kind: n.kind, xp: 10, local_date: date, idempotency_key: `seed:${n.id}` });
  }
}
const doneLessons = (ids: string[]) => {
  for (const id of ids) mem.s.completions.push({ user_id: U, node_id: `v3:${id}`, day: null, kind: 'lesson', xp: 10, local_date: '2026-11-01', idempotency_key: `seed:${id}` });
};
/** Only the first shipped fridge lesson: 4 questions, too few for an exam. */
const firstLessonOnly = (): V3Content => ({
  entry: (id) => (id === 'fh1-1-1' ? v3Entry(id) : null),
  lessons: (track, level) => (track === 'fridge' && level === 1 ? v3Lessons(track, level).slice(0, 1) : []),
});

const allEasyFridge = () => unitsOf('fridge', 'easy').flatMap((u) => Array.from({ length: u.lessons }, (_, i) => `fh1-${u.unit}-${i + 1}`));

beforeEach(() => {
  now = new Date('2026-11-13T12:00:00Z');
  flags = { academy_v1: true, academy_v2: true };
  userPlan = 'premium';
  filmList = [];
  delete process.env.ACADEMY_V2_FORCE;
  delete process.env.ACADEMY_TESTER_IDS;
});

describe('gates', () => {
  it('answers 503 while academy_v2 is off, and 503 for academy_v1 off', async () => {
    flags.academy_v2 = false;
    const a = app();
    finishPath();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(503);
    expect((await post(a, '/v3/complete', { lesson_id: 'fh1-1-1', date: today() })).status).toBe(503);
    flags = { academy_v1: false, academy_v2: true };
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(503);
  });

  it('lets ACADEMY_TESTER_IDS through with academy_v2 off; everyone else gets 503', async () => {
    flags = { academy_v1: false, academy_v2: false };
    process.env.ACADEMY_TESTER_IDS = `someone-else, ${U}`;
    const a = app();
    finishPath();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(200);
    expect((await request(a).get(`/api/academy/v3/tracks?date=${today()}`).set('x-user', 'not-a-tester')).status).toBe(503);
  });

  it('opens from day 1, alongside the 21 days (the Challenge and Academy switch)', async () => {
    const a = app();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(200);
    finishPath();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(200);
  });

  it('opens before day 21 for an Academy tester, and for everyone else: tracks, a lesson and its completion', async () => {
    process.env.ACADEMY_TESTER_IDS = U;
    const a = app();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(200);
    expect((await get(a, `/v3/lesson/fh1-1-1?date=${today()}`)).status).toBe(200);
    expect((await post(a, '/v3/complete', { lesson_id: 'fh1-1-1', date: today() })).status).toBe(200);
    expect(mem.s.completions.some((c) => c.node_id === 'v3:fh1-1-1')).toBe(true);
    const other = await request(a).get(`/api/academy/v3/tracks?date=${today()}`).set('x-user', 'not-a-tester');
    expect(other.status).toBe(200);
  });

  it('opens every shipped level to an Academy tester without a certificate; everyone else still needs one', async () => {
    process.env.ACADEMY_TESTER_IDS = U;
    const a = app();
    const fridge = (await get(a, `/v3/tracks?date=${today()}`)).body.data.tracks[0];
    expect(fridge.levels.map((l: { name: string; open: boolean }) => [l.name, l.open])).toEqual([['easy', true], ['middle', true], ['hard', true], ['pro', true]]);
    expect(fridge.level).toBe(1);
    expect((await get(a, `/v3/lesson/fh2-1-1?date=${today()}`)).body.data.lesson).toMatchObject({ id: 'fh2-1-1' });
    expect((await post(a, '/v3/complete', { lesson_id: 'fh2-1-1', date: today() })).status).toBe(200);
    // With all 4 levels shipped, testers can access any level
    expect((await get(a, `/v3/level/fridge/hard?date=${today()}`)).status).toBe(200);
    expect((await get(a, `/v3/level/fridge/pro?date=${today()}`)).status).toBe(200);
    finishPath();
    delete process.env.ACADEMY_TESTER_IDS;
    expect((await get(a, `/v3/level/fridge/middle?date=${today()}`)).body.code).toBe('LEVEL_LOCKED');
  });

  it('needs an Idempotency-Key on every write', async () => {
    const a = app();
    finishPath();
    for (const [url, body] of [
      ['/v3/complete', { lesson_id: 'fh1-1-1', date: today() }],
      ['/v3/exam/answer', { track: 'fridge', level: 'easy', date: today(), question_key: 'v3x:fh1-1-1:0', choice: '0', first_try: true }],
      ['/v3/exam/complete', { track: 'fridge', level: 'easy', date: today() }],
    ] as const) {
      expect((await post(a, url, body, null)).status).toBe(400);
    }
    expect(mem.s.completions.some((c) => c.node_id.startsWith('v3:'))).toBe(false);
  });
});

describe('tracks and levels', () => {
  it('lists 5 tracks with 4 levels, totals from the map, Easy open and the rest locked', async () => {
    const a = app();
    finishPath();
    const data = (await get(a, `/v3/tracks?date=${today()}&lang=ua`)).body.data;
    expect(data.tracks.map((t: { track: string }) => t.track)).toEqual(['fridge', 'kitchen', 'shopping', 'nutrition', 'sport']);
    const fridge = data.tracks[0];
    expect(fridge).toMatchObject({ name: 'Холодильник і дім', teacher: 'holo', level: 1, done: 0 });
    expect(fridge.levels.map((l: { name: string; open: boolean; total: number }) => [l.name, l.open, l.total])).toEqual([
      ['easy', true, levelTotal('fridge', 'easy')],
      ['middle', false, levelTotal('fridge', 'middle')],
      ['hard', false, levelTotal('fridge', 'hard')],
      ['pro', false, levelTotal('fridge', 'pro')],
    ]);
    expect(data.tracks[3]).toMatchObject({ track: 'nutrition', teacher: 'legram' });
  });

  it('a v2 certificate opens the next level: foundations opens Middle', async () => {
    const a = app();
    finishPath();
    mem.s.certificates.push({ user_id: U, subject: 'fridge', level: 'foundations', score: 9, issued_at: now.toISOString(), number: 'HA-FR-F-000001' });
    const fridge = (await get(a, `/v3/tracks?date=${today()}`)).body.data.tracks[0];
    expect(fridge.levels.map((l: { open: boolean }) => l.open)).toEqual([true, true, false, false]);
    expect(fridge.level).toBe(2);
    expect((await get(a, `/v3/level/fridge/middle?date=${today()}`)).status).toBe(200);
    expect((await get(a, `/v3/level/fridge/hard?date=${today()}`)).body.code).toBe('LEVEL_LOCKED');
    expect((await get(a, `/v3/level/fridge/expert?date=${today()}`)).status).toBe(404);
  });

  it('shows the shipped lessons of a level, the first open, with its bridge', async () => {
    const a = app();
    finishPath();
    const data = (await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data;
    expect(data.units).toHaveLength(10);
    expect(data.units[0].lessons).toHaveLength(5);
    expect(data.units[0].lessons[0]).toEqual(expect.objectContaining({ id: 'fh1-1-1', state: 'open', bridge_route: 'home.inventory.add', questions: 5 }));
    expect(data.units[0].lessons.slice(1).map((l: { state: string }) => l.state)).toEqual(['locked', 'locked', 'locked', 'locked']);
    expect(data.exam).toMatchObject({ open: false, ready: true, questions: 10, pass: 8, passed: false });
  });
});

describe('lessons', () => {
  it('serves a lesson with answers, the source title cut at " — ", and the poster of a film', async () => {
    const a = app();
    finishPath();
    const l = (await get(a, `/v3/lesson/fh1-1-1?date=${today()}`)).body.data.lesson;
    expect(l).toMatchObject({ id: 'fh1-1-1', teacher: 'holo', recall: null, done: false });
    expect(l.questions[0]).toMatchObject({ type: 'choice', answer: 0, source: { title: 'FoodSafety.gov' } });
    expect(l.questions[4]).toMatchObject({ type: 'bridge', route: 'home.inventory.add', next_lesson_id: 'fh1-1-2' });
    const order = v3Lessons('nutrition', 1).map((x) => x.id);
    const film = v3Lessons('nutrition', 1).find((x) => x.media.video);
    if (film) doneLessons(order.slice(0, order.indexOf(film.id)));
    if (film) expect((await get(a, `/v3/lesson/${film.id}?date=${today()}`)).body.data.lesson.media.poster).toMatch(/_poster\.jpg$/);
  });

  it('sends the lesson’s guide in the asked language, and null without one', async () => {
    const plain = app(firstLessonOnly());
    finishPath();
    expect((await get(plain, `/v3/lesson/fh1-1-1?date=${today()}`)).body.data.lesson.guide).toBeNull();
    const a = app();
    finishPath();
    doneLessons(v3Lessons('fridge', 1).slice(0, 5).map((l) => l.id));
    const guide = (await get(a, `/v3/lesson/fh1-2-1?date=${today()}&lang=ua`)).body.data.lesson.guide;
    expect(guide).toMatchObject({ who: 'holo', intro: 'Спершу дві речі.', mid_beat_after: 2, reactions: { bridge: 'Я покажу, де це.' } });
    expect(guide.teach.length).toBeGreaterThan(0);
  });

  it('keeps lessons in order: the second opens once the first is done, with its recall line', async () => {
    const a = app(fullLevel());
    finishPath();
    expect((await get(a, `/v3/lesson/fh1-1-2?date=${today()}`)).body.code).toBe('LESSON_LOCKED');
    expect((await post(a, '/v3/complete', { lesson_id: 'fh1-1-2', date: today() })).body.code).toBe('LESSON_LOCKED');
    const done = (await post(a, '/v3/complete', { lesson_id: 'fh1-1-1', date: today() })).body.data;
    expect(done).toEqual({ lesson_id: 'fh1-1-1', xp: 10, already: false, next_lesson_id: 'fh1-1-2', level_end: false, exam_open: false });
    const next = (await get(a, `/v3/lesson/fh1-1-2?date=${today()}`)).body.data.lesson;
    expect(next.recall).toBe('You did fh1-1-1.');
  });

  it('pays 10 XP once, as a v3: row the path never counts', async () => {
    const a = app(fullLevel());
    finishPath();
    await post(a, '/v3/complete', { lesson_id: 'fh1-1-1', date: today() });
    const again = (await post(a, '/v3/complete', { lesson_id: 'fh1-1-1', date: today() })).body.data;
    expect(again).toMatchObject({ xp: 10, already: true });
    expect(mem.s.completions.filter((c) => c.node_id === 'v3:fh1-1-1')).toEqual([expect.objectContaining({ xp: 10, kind: 'lesson', day: null })]);
  });

  it('rejects unknown and malformed ids', async () => {
    const a = app();
    finishPath();
    expect((await get(a, `/v3/lesson/fh1-9-9?date=${today()}`)).status).toBe(404);
    expect((await post(a, '/v3/complete', { lesson_id: '../x', date: today() })).status).toBe(400);
  });
});

describe('level exam', () => {
  const rightChoice = (q: { type: string; answer?: unknown; items?: { id: number }[]; left?: string[]; right?: { id: number; text: string }[] }, key: string, content: V3Content) => {
    const [, lessonId, i] = /^v3x:(.+):(\d)$/.exec(key)!;
    const src = content.entry(lessonId)!.lesson.questions[Number(i)] as V3Question;
    if (src.type === 'order') return [...q.items!].sort((x, y) => x.id - y.id).map((x) => String(x.id));
    if (src.type === 'match') return src.pairs.map((p) => String(q.right!.find((r) => r.text === p[1].en)!.id));
    if (src.type === 'truefalse') return String(src.answer);
    return String(src.answer);
  };
  const wrongChoice = (q: { type: string; items?: { id: number }[]; right?: { id: number }[] }) => {
    if (q.type === 'order') return [...q.items!].sort((x, y) => y.id - x.id).map((x) => String(x.id));
    if (q.type === 'match') return q.right!.map(() => String(q.right!.find((r) => r.id === 2)!.id));
    if (q.type === 'truefalse') return 'false';
    return '2';
  };
  const take = async (a: express.Express, content: V3Content, wrong: number, count = 10) => {
    const exam = (await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.data;
    let left = wrong;
    for (const q of exam.questions.slice(0, count)) {
      const miss = left > 0;
      if (miss) left -= 1;
      const res = await post(a, '/v3/exam/answer', { track: 'fridge', level: 'easy', date: today(), question_key: q.key, choice: miss ? wrongChoice(q) : rightChoice(q, q.key, content), first_try: true });
      expect(res.body.data.correct).toBe(!miss);
    }
    return post(a, '/v3/exam/complete', { track: 'fridge', level: 'easy', date: today() });
  };

  it('stays locked until all 50 lessons are done', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge().slice(0, 49));
    expect((await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.code).toBe('EXAM_LOCKED');
    doneLessons(allEasyFridge().slice(49));
    expect((await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data.exam).toMatchObject({ open: true, ready: true });
  });

  it('serves Middle units 1 to 10 and opens the exam once all 50 lessons are done', async () => {
    const a = app();
    finishPath();
    mem.s.certificates.push({ user_id: U, subject: 'fridge', level: 'foundations', score: 9, issued_at: now.toISOString(), number: 'HA-FR-F-000001' });
    expect((await get(a, `/v3/lesson/fh2-1-1?date=${today()}`)).body.data.lesson).toMatchObject({ id: 'fh2-1-1', done: false });
    const shipped = v3Lessons('fridge', 2).map((l) => l.id);
    expect(shipped).toHaveLength(50);
    doneLessons(shipped.slice(0, 49));
    const level = (await get(a, `/v3/level/fridge/middle?date=${today()}`)).body.data;
    expect(level.units.map((u: { lessons: unknown[] }) => u.lessons.length)).toEqual([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
    expect(level.exam).toMatchObject({ required: 50, open: false, ready: true });
    expect((await get(a, `/v3/exam/fridge/middle?date=${today()}`)).body.code).toBe('EXAM_LOCKED');
    doneLessons([shipped[49]]);
    expect((await get(a, `/v3/level/fridge/middle?date=${today()}`)).body.data.exam).toMatchObject({ open: true });
  });

  it('says not ready while a level ships fewer than 10 questions', async () => {
    const a = app(firstLessonOnly());
    finishPath();
    doneLessons(allEasyFridge());
    expect((await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.code).toBe('EXAM_NOT_READY');
  });

  it('sends 10 questions without answers, the same all day', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge());
    const one = (await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.data;
    const two = (await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.data;
    expect(one.questions).toHaveLength(10);
    expect(one.questions.map((q: { key: string }) => q.key)).toEqual(two.questions.map((q: { key: string }) => q.key));
    for (const q of one.questions) {
      expect(q).not.toHaveProperty('answer');
      expect(q).not.toHaveProperty('why');
    }
  });

  it('passes at 8: 30 XP, the Easy certificate, the next level open; the day is used up', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge());
    const res = (await take(a, content, 2)).body.data;
    expect(res).toMatchObject({ xp: 30, correct: 8, total: 10, passed: true, already: false, certificate_new: true, subject: 'fridge', level: 'foundations' });
    expect(res.certificate).toMatchObject({ number: 'HA-FR-F-000001', score: 8 });
    expect((await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.code).toBe('EXAM_TRIED_TODAY');
    expect((await post(a, '/v3/exam/complete', { track: 'fridge', level: 'easy', date: today() })).body.data).toMatchObject({ xp: 0, already: true });
    const levels = (await get(a, `/v3/tracks?date=${today()}`)).body.data.tracks[0].levels;
    expect(levels.map((l: { open: boolean }) => l.open)).toEqual([true, true, false, false]);
  });

  it('fails at 7, then a retake the next day passes: 30 XP once, one certificate', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge());
    expect((await take(a, content, 3)).body.data).toMatchObject({ xp: 30, correct: 7, passed: false, certificate: null });
    now = new Date(now.getTime() + 86_400_000);
    expect((await take(a, content, 0)).body.data).toMatchObject({ xp: 0, correct: 10, passed: true, certificate_new: true });
    expect(mem.s.certificates).toHaveLength(1);
    expect(mem.s.completions.filter((c) => c.node_id === 'v3:fridge:easy:exam').reduce((s, c) => s + c.xp, 0)).toBe(30);
  });

  it('needs all 10 answers and grades only today’s questions', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge());
    expect((await take(a, content, 0, 9)).body.code).toBe('EXAM_INCOMPLETE');
    const stray = await post(a, '/v3/exam/answer', { track: 'fridge', level: 'easy', date: today(), question_key: 'v3x:fh1-9-9:0', choice: '0', first_try: true });
    expect(stray.status).toBe(404);
  });

  it('returns the answer, why and source with each graded answer', async () => {
    const content = fullLevel();
    const a = app(content);
    finishPath();
    doneLessons(allEasyFridge());
    const q = (await get(a, `/v3/exam/fridge/easy?date=${today()}`)).body.data.questions[0];
    const res = (await post(a, '/v3/exam/answer', { track: 'fridge', level: 'easy', date: today(), question_key: q.key, choice: wrongChoice(q), first_try: true })).body.data;
    expect(res).toMatchObject({ correct: false, why: 'Because.', source: { title: 'FDA', url: 'https://www.fda.gov/' } });
    expect(res.answer).toBeDefined();
  });

  it('ACADEMY_V2_FORCE opens V3 before day 21, for the local Preview', async () => {
    process.env.ACADEMY_V2_FORCE = '1';
    flags.academy_v2 = false;
    const a = app();
    expect((await get(a, `/v3/tracks?date=${today()}`)).status).toBe(200);
    delete process.env.ACADEMY_V2_FORCE;
  });
});

describe('lessons a day', () => {
  const finish = (a: express.Express, id: string) => post(a, '/v3/complete', { lesson_id: id, date: today() });

  it('Free: a film before every lesson, five a day; then "tomorrow" until local midnight', async () => {
    userPlan = 'free';
    const a = app();
    finishPath();
    expect((await get(a, `/v3/tracks?date=${today()}`)).body.data.today).toMatchObject({ plan: 'free', limit: 1, done: 0, left: 1, blocked: false, film: { slot: 0 } });
    expect((await get(a, `/v3/lesson/fh1-1-1?date=${today()}`)).body.code).toBe('FILM_REQUIRED');
    await post(a, '/v3/film', { date: today(), slot: 0 });
    expect((await finish(a, 'fh1-1-1')).body.data.xp).toBe(10);
    expect((await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data.today).toMatchObject({ done: 1, left: 4, blocked: false, film: { slot: 1 } });
    expect((await get(a, `/v3/lesson/fh1-1-2?date=${today()}`)).body.code).toBe('FILM_REQUIRED');
    const ids = ['fh1-1-2', 'fh1-1-3', 'fh1-1-4', 'fh1-1-5'];
    for (let i = 0; i < ids.length; i++) {
      await post(a, '/v3/film', { date: today(), slot: i + 1 });
      expect((await finish(a, ids[i])).body.data.xp).toBe(10);
    }
    expect((await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data.today).toMatchObject({ done: 5, left: 0, blocked: true, film: null });
    expect((await get(a, `/v3/lesson/fh1-2-1?date=${today()}`)).body.code).toBe('DAILY_LIMIT');
    expect((await post(a, '/v3/film', { date: today(), slot: 5 })).body.code).toBe('FILM_NOT_NEEDED');
    expect((await get(a, `/v3/lesson/fh1-1-1?date=${today()}`)).status).toBe(200);
    now = new Date('2026-11-14T08:00:00Z');
    expect((await get(a, `/v3/lesson/fh1-2-1?date=${today()}`)).body.code).toBe('FILM_REQUIRED');
  });

  it('Standard: three lessons without films, then up to five more with one film each', async () => {
    userPlan = 'standard';
    const a = app();
    finishPath();
    for (const id of ['fh1-1-1', 'fh1-1-2', 'fh1-1-3']) expect((await finish(a, id)).body.data.xp).toBe(10);
    expect((await get(a, `/v3/lesson/fh1-1-4?date=${today()}`)).body.code).toBe('FILM_REQUIRED');
    const t = (await get(a, `/v3/tracks?date=${today()}`)).body.data.today;
    expect(t).toMatchObject({ plan: 'standard', limit: 3, done: 3, left: 5, film: { slot: 3, video: null, poster: 'academy-media/films/poster.jpg', seconds: 10 } });
    expect((await post(a, '/v3/film', { date: today(), slot: 4 })).body.code).toBe('FILM_NOT_NEEDED');
    const watched = (await post(a, '/v3/film', { date: today(), slot: 3 })).body.data;
    expect(watched).toMatchObject({ slot: 3, already: false, today: { film: null } });
    expect((await post(a, '/v3/film', { date: today(), slot: 3 })).body.data.already).toBe(true);
    await finish(a, 'fh1-1-4');
    filmList = ['academy-media/films/a.mp4', 'academy-media/films/b.mp4'];
    expect((await get(a, `/v3/tracks?date=${today()}`)).body.data.today.film).toMatchObject({ slot: 4, video: expect.stringMatching(/^academy-media\/films\/[ab]\.mp4$/) });
  });

  it('Premium: no limit, no film', async () => {
    const a = app();
    finishPath();
    for (const id of ['fh1-1-1', 'fh1-1-2', 'fh1-1-3', 'fh1-1-4']) expect((await finish(a, id)).body.data.xp).toBe(10);
    expect((await get(a, `/v3/tracks?date=${today()}`)).body.data.today).toEqual({ plan: 'premium', limit: null, done: 4, left: null, blocked: false, film: null });
  });

  it('reads as another plan only for the local Preview (ACADEMY_V2_FORCE)', async () => {
    const a = app();
    finishPath();
    expect((await get(a, `/v3/tracks?date=${today()}&as=free`)).body.data.today.plan).toBe('premium');
    process.env.ACADEMY_V2_FORCE = '1';
    expect((await get(a, `/v3/tracks?date=${today()}&as=free`)).body.data.today.plan).toBe('free');
    expect((await get(a, `/v3/level/fridge/easy?date=${today()}&as=standard`)).body.data.today.plan).toBe('standard');
    expect((await get(a, `/v3/tracks?date=${today()}&as=gold`)).body.data.today.plan).toBe('premium');
    expect((await get(a, `/v3/lesson/fh1-3-2?date=${today()}&peek=1`)).body.data.lesson.id).toBe('fh1-3-2');
    expect(mem.s.completions.filter((c) => c.node_id.startsWith('v3:'))).toEqual([]);
    delete process.env.ACADEMY_V2_FORCE;
    expect((await get(a, `/v3/lesson/fh1-3-2?date=${today()}&peek=1`)).body.code).toBe('LESSON_LOCKED');
  });

  it('does not count the level exam as a lesson', async () => {
    userPlan = 'free';
    const a = app(fullLevel());
    finishPath();
    doneLessons(allEasyFridge().filter((id) => !['fh1-7-5', 'fh1-10-5'].includes(id)));
    mem.s.completions.push({ user_id: U, node_id: 'v3:sh1-1-1', day: null, kind: 'lesson', xp: 10, local_date: today(), idempotency_key: 'seed:today' });
    expect((await get(a, `/v3/exam/fridge/easy?date=${today()}`)).status).toBe(200);
  });
});

describe('Premium Lab', () => {
  it('locks lesson 5 of units 7 and 10 without Premium, skips it in the order, and opens the exam after the other 48', async () => {
    userPlan = 'standard';
    const a = app(fullLevel());
    finishPath();
    const all = allEasyFridge();
    doneLessons(all.slice(0, all.indexOf('fh1-7-4')));
    const level = (await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data;
    const labs = level.units.filter((u: { lab: unknown }) => u.lab).map((u: { lab: unknown }) => u.lab);
    expect(labs).toEqual([
      { id: 'fh1-7-5', n: 5, shipped: true, state: 'premium' },
      { id: 'fh1-10-5', n: 5, shipped: true, state: 'premium' },
    ]);
    expect(level.units[6].lessons.map((l: { id: string; state: string; premium: boolean }) => [l.id, l.state, l.premium])).toEqual([
      ['fh1-7-1', 'done', false], ['fh1-7-2', 'done', false], ['fh1-7-3', 'done', false], ['fh1-7-4', 'open', false], ['fh1-7-5', 'premium', true],
    ]);
    expect(level.exam).toMatchObject({ required: 48, open: false });
    expect((await get(a, `/v3/lesson/fh1-7-5?date=${today()}`)).body.code).toBe('PREMIUM_REQUIRED');
    expect((await post(a, '/v3/complete', { lesson_id: 'fh1-7-5', date: today() })).body.code).toBe('PREMIUM_REQUIRED');
    expect((await get(a, `/v3/lesson/fh1-7-4?date=${today()}`)).body.data.lesson.next.id).toBe('fh1-8-1');
    doneLessons(all.slice(all.indexOf('fh1-7-4')).filter((id) => !['fh1-7-5', 'fh1-10-5'].includes(id)));
    expect((await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data.exam).toMatchObject({ required: 48, open: true });
  });

  it('opens with Premium, in order, and the exam asks for all 50', async () => {
    const a = app(fullLevel());
    finishPath();
    const all = allEasyFridge();
    doneLessons(all.slice(0, all.indexOf('fh1-7-5')));
    const level = (await get(a, `/v3/level/fridge/easy?date=${today()}`)).body.data;
    expect(level.units[6].lab).toEqual({ id: 'fh1-7-5', n: 5, shipped: true, state: 'open' });
    expect(level.units[7].lessons[0].state).toBe('locked');
    expect(level.exam.required).toBe(50);
  });

  it('ends the level on lesson 4 of unit 10 without Premium and on lesson 5 with it: no next lesson while Middle is not shipped', async () => {
    userPlan = 'standard';
    const a = app(fullLevel());
    finishPath();
    const all = allEasyFridge();
    doneLessons(all.filter((id) => !['fh1-7-5', 'fh1-10-4', 'fh1-10-5'].includes(id)));
    const last = (await get(a, `/v3/lesson/fh1-10-4?date=${today()}`)).body.data.lesson;
    expect(last).toMatchObject({ level_end: true, next: null });
    const done = (await post(a, '/v3/complete', { lesson_id: 'fh1-10-4', date: today() })).body.data;
    expect(done).toMatchObject({ level_end: true, exam_open: true, next_lesson_id: 'fh1-10-5' });

    userPlan = 'premium';
    expect((await get(a, `/v3/lesson/fh1-10-4?date=${today()}`)).body.data.lesson).toMatchObject({ level_end: false, next: { id: 'fh1-10-5' } });
    doneLessons(['fh1-7-5']);
    expect((await get(a, `/v3/lesson/fh1-10-5?date=${today()}`)).body.data.lesson).toMatchObject({ level_end: true, next: null, questions: expect.arrayContaining([expect.objectContaining({ next_lesson_id: 'fh2-1-1' })]) });
    expect((await post(a, '/v3/complete', { lesson_id: 'fh1-10-5', date: today() })).body.data).toMatchObject({ level_end: true, exam_open: true, next_lesson_id: 'fh2-1-1' });
  });

  it('shows the 40 Lab lessons of the map, Easy\'s 10 shipped', async () => {
    const a = app();
    finishPath();
    let n = 0;
    for (const track of ['fridge', 'kitchen', 'shopping', 'nutrition', 'sport']) {
      const level = (await get(a, `/v3/level/${track}/easy?date=${today()}`)).body.data;
      for (const u of level.units) if (u.lab) {
        n += 1;
        expect([u.unit, u.lab.id, u.lab.shipped, u.lab.state]).toEqual([u.unit === 7 ? 7 : 10, expect.stringMatching(/-(7|10)-5$/), true, 'locked']);
      }
    }
    expect(n).toBe(10);
    expect(V3_MAP.units.filter((u) => u.premiumLabLesson).length).toBe(40);
  });
});

describe('grading', () => {
  const lesson = v3Lesson('fh1-1-1')!;
  it('grades the pilot by its own encoding', () => {
    const [choice, , tf, match] = lesson.questions as V3Question[];
    expect(grade(choice, '0')).toBe(true);
    expect(grade(choice, '1')).toBe(false);
    expect(grade(tf, 'true')).toBe(true);
    expect(grade(tf, 'false')).toBe(false);
    expect(grade(match, ['0', '1'])).toBe(true);
    expect(grade(match, ['1', '0'])).toBe(false);
  });

  it('grades a match with a repeated right side by its text', () => {
    const q: V3Question = { type: 'match', q: L('m'), pairs: [[L('Fish'), L('Bottom')], [L('Mince'), L('Bottom')], [L('Herbs'), L('Door')]], why: L('w'), source: 's' };
    expect(grade(q, ['1', '0', '2'])).toBe(true);
    expect(grade(q, ['2', '0', '1'])).toBe(false);
  });

  it('never deals an order or match out in its right order', () => {
    const q: V3Question = { type: 'order', q: L('o'), items: [L('a'), L('b'), L('c')], why: L('w'), source: 's' };
    for (let i = 0; i < 30; i += 1) {
      const p = playQuestion(q, `k${i}`, 'en', {}, { answers: false, seed: `seed${i}` });
      expect(p.type === 'order' && p.items.map((x) => x.id)).not.toEqual([0, 1, 2]);
    }
  });
});
