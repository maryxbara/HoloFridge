/**
 * /api/academy (spec 14, 25): gated by academy_v1 except for testers, an
 * Idempotency-Key on every write, XP computed on the server, rescues counted
 * only when the client already wrote them, practice and basket ids dated, and
 * the Chef's gift claimable once after day 21.
 */
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { createAcademyRoutes } from '../../src/routes/academyRoutes';
import { createAcademyService, type AcademyStore, type CertificateRow, type ExamAttemptRow, type GiftRow, type ProgressRow, type RescueRow } from '../../src/academy/service';
import { localSources } from '../../src/academy/content/localFacts';
import { buildFactIndex } from '../../src/academy/content/generate';
import { l2 } from '../../src/academy/content/rules';
import { requiredNodes, type AnswerRow, type AtlasRow, type CompletionRow } from '../../src/academy/progress';

const root = path.join(__dirname, '../../..');
const { rows: FACTS, common: COMMON } = localSources(path.join(root, 'backend/src/data/foodkeeper-v128.json'), path.join(root, 'backend/src/data/academy-fdc-snapshot.json'));

const U = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';

type Row = CompletionRow & { user_id: string; idempotency_key: string };

function memoryStore() {
  const s = {
    progress: new Map<string, ProgressRow>(),
    completions: [] as Row[],
    answers: [] as (AnswerRow & { user_id: string; node_id: string; idempotency_key: string; local_date?: string })[],
    attempts: [] as (ExamAttemptRow & { user_id: string; idempotency_key: string })[],
    certificates: [] as (CertificateRow & { user_id: string })[],
    atlas: new Map<string, AtlasRow>(),
    gifts: new Map<string, GiftRow>(),
    rescues: [] as (RescueRow & { user_id: string })[],
    inventory: [] as { user_id: string; product_key: string | null; name: string; expiration_date: string | null }[],
    /** `${user}|${task}` already done in the app; the test user has filled the fridge. */
    tasks: new Set<string>([`${U}|fill`]),
    events: [] as { user_id: string; type: string; metadata: Record<string, unknown> }[],
  };
  let clock = 0;
  const store: AcademyStore = {
    facts: async () => FACTS,
    fridgeCounts: async () => new Map([...COMMON].map((k) => [k, 3])),
    names: async () => new Map([['apples', { en: 'Apples', ua: 'Яблука' }]]),
    inventory: async (u) => s.inventory.filter((i) => i.user_id === u),
    progress: async (u) => s.progress.get(u) ?? null,
    saveProgress: async (r) => void s.progress.set(r.user_id, r),
    completions: async (u) => s.completions.filter((c) => c.user_id === u),
    async insertCompletion(r) {
      if (s.completions.some((c) => c.user_id === r.user_id && (c.node_id === r.node_id || c.idempotency_key === r.idempotency_key))) return 'duplicate';
      s.completions.push(r as Row);
      return 'ok';
    },
    answers: async (u, n) => s.answers.filter((a) => a.user_id === u && a.node_id === n),
    async insertAnswer(r) {
      if (s.answers.some((a) => a.user_id === r.user_id && a.idempotency_key === r.idempotency_key)) return 'duplicate';
      s.answers.push({ ...r, answered_at: String((clock += 1)).padStart(6, '0') });
      return 'ok';
    },
    answersOn: async (u, n, d) => s.answers.filter((a) => a.user_id === u && a.node_id === n && a.local_date === d),
    examAttempts: async (u) => s.attempts.filter((a) => a.user_id === u),
    async insertExamAttempt(r) {
      if (s.attempts.some((a) => a.user_id === r.user_id && ((a.node_id === r.node_id && a.local_date === r.local_date) || a.idempotency_key === r.idempotency_key))) return 'duplicate';
      s.attempts.push(r);
      return 'ok';
    },
    certificates: async (u) => s.certificates.filter((c) => c.user_id === u).map(({ user_id: _u, ...c }) => c),
    async insertCertificate(r) {
      if (s.certificates.some((c) => c.user_id === r.user_id && c.subject === r.subject && c.level === r.level)) return 'duplicate';
      const code = { fridge: 'FR', cooking: 'CO', shopping: 'SH', nutrition: 'NU', movement: 'MO' }[r.subject];
      s.certificates.push({ ...r, issued_at: now.toISOString(), number: `HA-${code}-${r.level[0].toUpperCase()}-${String(s.certificates.length + 1).padStart(6, '0')}` });
      return 'ok';
    },
    atlas: async (u) => [...s.atlas].filter(([k]) => k.startsWith(`${u}|`)).map(([, v]) => v),
    saveAtlas: async (u, r) => void s.atlas.set(`${u}|${r.product_key}`, r),
    gift: async (u) => s.gifts.get(u) ?? null,
    async insertGift(r) {
      if (s.gifts.has(r.user_id)) return 'duplicate';
      s.gifts.set(r.user_id, { feature_key: r.feature_key, granted_at: r.granted_at, expires_at: r.expires_at });
      return 'ok';
    },
    rescues: async (u, keys) => s.rescues.filter((r) => r.user_id === u && keys.includes(r.idempotency_key)),
    taskDone: async (u, t) => s.tasks.has(`${u}|${t}`),
    event: async (u, type, metadata) => void s.events.push({ user_id: u, type, metadata }),
    hasEvent: async (u, type) => s.events.some((e) => e.user_id === u && e.type === type),
    async moveCompletions(u, ids, to) {
      for (const c of s.completions) if (c.user_id === u && ids.includes(c.node_id)) c.local_date = to;
    },
    async raiseCompletionXp(u, n, from, to) {
      const row = s.completions.find((c) => c.user_id === u && c.node_id === n && c.xp === from);
      if (row) row.xp = to;
      return Boolean(row);
    },
  };
  return { s, store };
}

function commitsDb() {
  const rows: Record<string, unknown>[] = [];
  return {
    rows,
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

let now = new Date('2026-11-09T12:00:00Z');
const today = () => now.toISOString().slice(0, 10);
let plans: Record<string, 'free' | 'standard' | 'premium'>;
/** The plan the user holds when a test sets it apart from `plans` (the plan that applies, a Premium week included). */
let ownPlans: Record<string, 'free' | 'standard' | 'premium'>;
let flags: Record<string, boolean>;
let mem: ReturnType<typeof memoryStore>;

const consent = new Set<string>();
function app(streak?: (userId: string) => Promise<number>) {
  mem = memoryStore();
  const service = createAcademyService({ store: mem.store, now: () => now, plan: async (u) => plans[u] ?? 'free', ownPlan: async (u) => ownPlans[u] ?? plans[u] ?? 'free', aiConsent: async (u) => consent.has(u), keyForName: async (n) => (n.toLowerCase().includes('apple') ? 'apples' : null) });
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => {
    (req as any).user = { id: req.header('x-user') };
    next();
  });
  a.use('/api/academy', createAcademyRoutes({ service, supabase: commitsDb(), flag: async (k) => flags[k] ?? false, streak }));
  return a;
}

let keyN = 0;
const key = () => `academy-test-${(keyN += 1)}`;
const post = (a: express.Express, url: string, body: object, user = U, k: string | null = key()) => {
  const r = request(a).post(`/api/academy${url}`).set('x-user', user);
  return (k ? r.set('Idempotency-Key', k) : r).send(body);
};
const get = (a: express.Express, url: string, user = U) => request(a).get(`/api/academy${url}`).set('x-user', user);

function finishPath(user = U) {
  for (let d = 1; d <= 21; d += 1) {
    const date = new Date(Date.parse('2026-10-01T00:00:00Z') + (d - 1) * 86_400_000).toISOString().slice(0, 10);
    for (const n of requiredNodes(d)) mem.s.completions.push({ user_id: user, node_id: n.id, day: d, kind: n.kind, xp: 10, local_date: date, idempotency_key: `seed:${n.id}` });
  }
}

beforeEach(() => {
  now = new Date('2026-11-09T12:00:00Z');
  plans = {};
  ownPlans = {};
  consent.clear();
  flags = { academy_v1: true, academy_gift_v1: true };
  delete process.env.ACADEMY_TESTER_IDS;
});

describe('access and gates', () => {
  it('stays closed while the flags are off, except for testers', async () => {
    flags = {};
    const a = app();
    expect((await get(a, '/access')).body.data).toEqual({ academy: false, gift: false, v2: false });
    expect((await get(a, `/state?date=${today()}`)).status).toBe(503);
    process.env.ACADEMY_TESTER_IDS = ` ${OTHER}, ${U} `;
    expect((await get(a, '/access')).body.data).toEqual({ academy: true, gift: true, v2: true });
    expect((await get(a, `/state?date=${today()}`)).status).toBe(200);
    expect((await get(a, `/state?date=${today()}`, OTHER)).status).toBe(200);
  });

  it('gives testers academy_v2 while its flag is off; everyone else follows the flag', async () => {
    process.env.ACADEMY_TESTER_IDS = U;
    flags = { academy_v1: true, academy_v2: false };
    const a = app();
    expect((await get(a, '/access')).body.data).toEqual({ academy: true, gift: true, v2: true });
    expect((await get(a, `/state?date=${today()}`)).body.data.v2).toBeDefined();
    expect((await get(a, '/certificates')).status).toBe(200);
    expect((await get(a, '/access', OTHER)).body.data.v2).toBe(false);
    expect((await get(a, `/state?date=${today()}`, OTHER)).body.data.v2).toBeUndefined();
    expect((await get(a, '/certificates', OTHER)).status).toBe(503);
    flags = { academy_v1: true, academy_v2: true };
    expect((await get(a, '/access', OTHER)).body.data.v2).toBe(true);
    expect((await get(a, '/certificates', OTHER)).status).toBe(200);
  });

  describe('ACADEMY_V2_FORCE (local runs only)', () => {
    const saved = { force: process.env.ACADEMY_V2_FORCE, env: process.env.NODE_ENV };
    afterEach(() => {
      if (saved.force === undefined) delete process.env.ACADEMY_V2_FORCE;
      else process.env.ACADEMY_V2_FORCE = saved.force;
      process.env.NODE_ENV = saved.env;
    });

    it('turns academy_v2 on outside production while the flag row stays off', async () => {
      flags = { academy_v1: true, academy_v2: false };
      process.env.ACADEMY_V2_FORCE = '1';
      process.env.NODE_ENV = 'development';
      const a = app();
      expect((await get(a, '/access')).body.data).toMatchObject({ v2: true, preview: true });
      expect((await get(a, `/state?date=${today()}`)).body.data.v2).toBeDefined();
      expect((await get(a, '/certificates')).status).toBe(200);
    });

    it('is ignored in production', async () => {
      flags = { academy_v1: true, academy_v2: false };
      process.env.ACADEMY_V2_FORCE = '1';
      process.env.NODE_ENV = 'production';
      const a = app();
      expect((await get(a, '/access')).body.data.v2).toBe(false);
      expect((await get(a, '/access')).body.data).not.toHaveProperty('preview');
      expect((await get(a, '/certificates')).status).toBe(503);
    });

    it('needs exactly 1', async () => {
      flags = { academy_v1: true, academy_v2: false };
      process.env.NODE_ENV = 'development';
      for (const value of ['true', '0', '']) {
        process.env.ACADEMY_V2_FORCE = value;
        expect((await get(app(), '/access')).body.data.v2).toBe(false);
        expect((await get(app(), '/access')).body.data).not.toHaveProperty('preview');
      }
    });

    it('does not open the Academy itself: without academy_v1 or a tester, v2 stays off', async () => {
      flags = {};
      process.env.ACADEMY_V2_FORCE = '1';
      process.env.NODE_ENV = 'development';
      expect((await get(app(), '/access')).body.data).toEqual({ academy: false, gift: false, v2: false });
    });
  });

  it('keeps the gift behind its own flag', async () => {
    flags = { academy_v1: true };
    const a = app();
    expect((await get(a, '/access')).body.data).toEqual({ academy: true, gift: false, v2: false });
    expect((await post(a, '/gift', { feature_key: 'scan.barcode' })).status).toBe(503);
  });

  it('accepts only a local date within a day of the server clock', async () => {
    const a = app();
    expect((await get(a, '/state?date=2026-11-10')).status).toBe(200);
    expect((await get(a, '/state?date=2026-11-08')).status).toBe(200);
    expect((await get(a, '/state?date=2026-11-12')).body.code).toBe('INVALID_DATE');
    expect((await get(a, '/state')).status).toBe(400);
  });

  it('requires an Idempotency-Key on every write', async () => {
    const a = app();
    process.env.ACADEMY_TESTER_IDS = U;
    for (const url of ['/answer', '/complete', '/gift', '/tester/next-day']) expect((await post(a, url, {}, U, null)).body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('matches names to catalog keys in order, behind the same flag', async () => {
    const a = app();
    const res = await post(a, '/match', { names: ['Green apples', 'Dragon fruit'] }, U, null);
    expect(res.body.data).toEqual({ keys: ['apples', null] });
    expect((await post(a, '/match', { names: [] }, U, null)).status).toBe(400);
    expect((await post(a, '/match', { names: Array(41).fill('x') }, U, null)).status).toBe(400);
    flags = {};
    expect((await post(a, '/match', { names: ['apple'] }, U, null)).status).toBe(503);
  });
});

describe('state and lessons', () => {
  it('starts a new user on day 1 with the Atlas size from the facts', async () => {
    const res = await get(app(), `/state?date=${today()}`);
    expect(res.body.data).toMatchObject({ progress: { days_completed: 0 }, today: { current_day: 1, unlocked_day: 1 }, completions: [], xp: 0, gift: null, gift_available: false });
    expect(res.body.data.atlas.total).toBeGreaterThan(100);
  });

  it('serves the same lesson all day, one day ahead for the cache, and no further', async () => {
    const a = app();
    const one = await get(a, `/lesson/u1.d2.sort?date=${today()}&lang=uk`);
    expect(one.status).toBe(200);
    expect(one.body.data.lesson.questions).toHaveLength(6);
    expect((await get(a, `/lesson/u1.d2.sort?date=${today()}&lang=uk`)).body).toEqual(one.body);
    for (const q of one.body.data.lesson.questions) expect(one.body.data.names[q.product_key]).toBeTruthy();
    expect((await get(a, `/lesson/u1.d1.fill?date=${today()}`)).status).toBe(200);
    expect((await get(a, `/lesson/u1.d3.cook?date=${today()}`)).body.code).toBe('NODE_LOCKED');
    expect((await get(a, `/lesson/nope?date=${today()}`)).status).toBe(404);
  });

  it('puts the user’s own fridge first in own-product lessons', async () => {
    const a = app();
    finishPath();
    mem.s.completions = mem.s.completions.filter((c) => (c.day ?? 0) <= 14);
    const url = `/lesson/u3.d15.audit?date=${today()}`;
    const shown = (await get(a, url)).body.data.lesson.questions.map((q: { product_key: string }) => q.product_key);
    const index = buildFactIndex(FACTS, COMMON);
    const mine = [...index.facts].find(([k, f]) => l2(f).ok && !shown.includes(k))![0];
    mem.s.inventory.push({ user_id: U, product_key: mine, name: mine, expiration_date: '2026-11-10' });
    const res = await get(a, url);
    expect(res.body.data.lesson.questions[0]).toMatchObject({ product_key: mine, from: 'own' });
    expect(res.body.data.lesson.questions.slice(1).every((q: { from: string }) => q.from === 'common')).toBe(true);
  });
});

describe('atlas', () => {
  it('lists every Atlas product, names only the learned ones, and opens only learned cards', async () => {
    const a = app();
    const index = buildFactIndex(FACTS, COMMON);
    const learnedKey = index.l3[0].product_key;
    mem.s.atlas.set(`${U}|${learnedKey}`, { product_key: learnedKey, facts_correct: ['storage_place', 'kcal', 'fat'], cooked: false, mastered_at: '2026-11-08T10:00:00Z' });
    const list = (await get(a, '/atlas?lang=en')).body.data;
    expect(list.total).toBe((await get(a, `/state?date=${today()}`)).body.data.atlas.total);
    expect(list.learned).toBe(1);
    const mine = list.products.find((p: { product_key: string }) => p.product_key === learnedKey);
    expect(mine).toMatchObject({ learned: true, name: expect.any(String) });
    expect(list.products.filter((p: { learned: boolean; name: string | null }) => !p.learned && p.name !== null)).toEqual([]);
    const card = (await get(a, `/product/${learnedKey}?lang=en`)).body.data;
    expect(card).toMatchObject({ product_key: learnedKey, learned: true, number: mine.number, per_100g: { source_ref: expect.stringMatching(/^fdc:/) } });
    const locked = list.products.find((p: { learned: boolean }) => !p.learned).product_key;
    expect((await get(a, `/product/${locked}`)).body.code).toBe('CARD_LOCKED');
    expect((await get(a, '/product/nope_nope')).status).toBe(404);
    expect((await get(a, '/product/DROP%20TABLE')).status).toBe(400);
  });
});

describe('answers', () => {
  it('checks the answer on the server, records it once, and grows the Atlas', async () => {
    const a = app();
    const q = (await get(a, `/lesson/u1.d2.sort?date=${today()}`)).body.data.lesson.questions[0];
    const wrong = q.options.find((o: string) => o !== q.answer);
    const k = key();
    const body = { node_id: 'u1.d2.sort', date: today(), question_key: q.key, choice: wrong, first_try: true };
    const first = await post(a, '/answer', body, U, k);
    expect(first.body.data).toEqual({ correct: false, answer: q.answer, new_card: null });
    expect((await post(a, '/answer', body, U, k)).headers['idempotent-replay']).toBe('true');
    expect(mem.s.answers).toHaveLength(1);
    expect((await post(a, '/answer', { ...body, first_try: false }, U, k)).body.code).toBe('KEY_REUSED');

    await post(a, '/answer', { ...body, choice: q.answer, first_try: false });
    expect([...mem.s.atlas.values()]).toEqual([expect.objectContaining({ product_key: q.product_key, facts_correct: ['storage'] })]);
  });

  it('refuses a question the node does not ask', async () => {
    const a = app();
    const res = await post(a, '/answer', { node_id: 'u1.d2.sort', date: today(), question_key: 'L3:kcal:apples:pears', choice: 'apples', first_try: true });
    expect(res.body.code).toBe('QUESTION_NOT_FOUND');
    expect((await post(a, '/answer', { node_id: 'u1.d2.sort', date: today() })).body.code).toBe('INVALID_BODY');
  });
});

describe('complete', () => {
  it('pays a cook mission only for rescues already written by the client (a product merely used is no rescue), once', async () => {
    const a = app();
    const at = `${today()}T10:00:00Z`;
    mem.s.rescues.push(
      { user_id: U, idempotency_key: 'rescue-ok-1', outcome: 'rescued_cooked', created_at: at, item_name_snapshot: 'Apple' },
      { user_id: U, idempotency_key: 'rescue-wasted', outcome: 'wasted', created_at: at, item_name_snapshot: 'Milk' },
      { user_id: U, idempotency_key: 'used-today', outcome: 'used', created_at: at, item_name_snapshot: 'Rice' },
      { user_id: U, idempotency_key: 'rescue-old-1', outcome: 'used', created_at: '2026-10-01T10:00:00Z', item_name_snapshot: 'Bread' },
      { user_id: OTHER, idempotency_key: 'rescue-other', outcome: 'used', created_at: at, item_name_snapshot: 'Eggs' },
    );
    const body = { node_id: 'u1.d1.fill', date: today(), rescue_keys: ['rescue-ok-1', 'rescue-wasted', 'used-today', 'rescue-old-1', 'rescue-other', 'rescue-missing'] };
    const res = await post(a, '/complete', body, U, 'academy:u1.d1.fill');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ node_id: 'u1.d1.fill', xp: 30, rescued_count: 1, already: false, today: { days_completed: 1, done_today: true, next_opens_on: '2026-11-10' } });
    expect(mem.s.atlas.get(`${U}|apples`)).toMatchObject({ cooked: true });
    expect(mem.s.progress.get(U)).toMatchObject({ days_completed: 1, last_active_date: today() });

    const again = await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() });
    expect(again.body.data).toMatchObject({ xp: 30, already: true });
    expect(mem.s.completions).toHaveLength(1);
  });

  it('opens day 2 tomorrow and scores its lesson from the answers', async () => {
    const a = app();
    await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() });
    expect((await post(a, '/complete', { node_id: 'u1.d2.sort', date: today() })).body.code).toBe('NODE_LOCKED');

    now = new Date('2026-11-10T09:00:00Z');
    const qs = (await get(a, `/lesson/u1.d2.sort?date=${today()}`)).body.data.lesson.questions;
    for (const [i, q] of qs.entries()) {
      await post(a, '/answer', { node_id: 'u1.d2.sort', date: today(), question_key: q.key, choice: i < 4 ? q.answer : q.options.find((o: string) => o !== q.answer), first_try: true });
    }
    const res = await post(a, '/complete', { node_id: 'u1.d2.sort', date: today() });
    expect(res.body.data).toMatchObject({ xp: 18, correct: 4, total: 6 });
    const state = (await get(a, `/state?date=${today()}`)).body.data;
    expect(state.xp).toBe(25 + 18);
    expect(state.completions.map((c: { node_id: string }) => c.node_id)).toEqual(['u1.d1.fill', 'u1.d2.sort']);
  });

  it('adds 50 to the completion that finishes the path', async () => {
    const a = app();
    finishPath();
    const last = mem.s.completions.pop()!;
    mem.s.completions = mem.s.completions.filter((c) => c.day !== 21);
    now = new Date('2026-11-09T12:00:00Z');
    const d21 = requiredNodes(21);
    for (const n of d21.slice(0, -1)) mem.s.completions.push({ user_id: U, node_id: n.id, day: 21, kind: n.kind, xp: 5, local_date: today(), idempotency_key: `seed2:${n.id}` });
    const n = d21[d21.length - 1];
    expect(n.id).toBe(last.node_id);
    const res = await post(a, '/complete', { node_id: n.id, date: today(), ...(n.kind === 'video' ? { watched: true } : {}) });
    expect(res.body.data.xp).toBe((n.kind === 'video' ? 5 : 25) + 50);
    expect(res.body.data.today.finished).toBe(true);
    expect(mem.s.progress.get(U)?.finished_at).toBeTruthy();
  });

  describe('a milestone video pays 5 only when watched to the end', () => {
    const VIDEO = 'u2.d11.video';
    const open = () => {
      const a = app();
      finishPath();
      mem.s.completions = mem.s.completions.filter((c) => c.node_id !== VIDEO);
      return a;
    };
    const row = () => mem.s.completions.find((c) => c.node_id === VIDEO);

    it('skipped: completes the node for 0 XP', async () => {
      const a = open();
      const res = await post(a, '/complete', { node_id: VIDEO, date: today() });
      expect(res.body.data).toMatchObject({ node_id: VIDEO, xp: 0, already: false });
    });

    it('watched: 5 XP', async () => {
      const a = open();
      expect((await post(a, '/complete', { node_id: VIDEO, date: today(), watched: true })).body.data).toMatchObject({ xp: 5, already: false });
    });

    it('skipped, then watched on a replay: 5 XP once', async () => {
      const a = open();
      await post(a, '/complete', { node_id: VIDEO, date: today() });
      const before = (await get(a, `/state?date=${today()}`)).body.data.xp;
      const later = await post(a, '/complete', { node_id: VIDEO, date: today(), watched: true });
      expect(later.body.data).toMatchObject({ xp: 5, already: true });
      expect((await get(a, `/state?date=${today()}`)).body.data.xp).toBe(before + 5);
      const again = await post(a, '/complete', { node_id: VIDEO, date: today(), watched: true });
      expect(again.body.data).toMatchObject({ xp: 5, already: true });
      expect(row()?.xp).toBe(5);
      expect(mem.s.completions.filter((c) => c.node_id === VIDEO)).toHaveLength(1);
    });

    it('watched twice: still 5', async () => {
      const a = open();
      await post(a, '/complete', { node_id: VIDEO, date: today(), watched: true });
      const again = await post(a, '/complete', { node_id: VIDEO, date: today(), watched: true });
      expect(again.body.data).toMatchObject({ xp: 5, already: true });
      expect(row()?.xp).toBe(5);
    });

    it('a replay of a lesson or cook never adds XP, and watched is only literally true', async () => {
      const a = open();
      const res = await post(a, '/complete', { node_id: 'u1.d2.sort', date: today(), watched: true });
      expect(res.body.data.already).toBe(true);
      expect(mem.s.completions.find((c) => c.node_id === 'u1.d2.sort')?.xp).toBe(10);
      expect((await post(a, '/complete', { node_id: VIDEO, date: today(), watched: false })).body.code).toBe('INVALID_BODY');
    });
  });

  it('keeps practice for Premium, dated, three a day; the basket waits for Game mode', async () => {
    const a = app();
    const p = (n: number, date = today()) => `practice.${date}.${n}`;
    expect((await get(a, `/lesson/${p(1)}?date=${today()}`)).body.code).toBe('PREMIUM_REQUIRED');
    plans[U] = 'premium';
    expect((await get(a, `/lesson/${p(1)}?date=${today()}`)).body.data.lesson.questions).toHaveLength(5);
    expect((await get(a, `/lesson/${p(1, '2026-11-08')}?date=${today()}`)).body.code).toBe('NODE_DATE_MISMATCH');
    for (const n of [1, 2, 3]) expect((await post(a, '/complete', { node_id: p(n), date: today() })).body.data.xp).toBe(5);
    expect(mem.s.completions.map((c) => c.day)).toEqual([null, null, null]);
    expect((await post(a, '/complete', { node_id: p(4), date: today() })).status).toBe(404);
    expect((await get(a, `/lesson/basket.${today()}?date=${today()}`)).body.code).toBe('FEATURE_DISABLED');
  });
});

describe('First Week tasks (spec 4.2, 25.2)', () => {
  const seedDays = (upTo: number, user = U) => {
    for (let d = 1; d <= upTo; d += 1) {
      for (const n of requiredNodes(d)) mem.s.completions.push({ user_id: user, node_id: n.id, day: d, kind: n.kind, xp: 10, local_date: `2026-11-0${d}`, idempotency_key: `seed:${n.id}` });
    }
  };

  it('finishes Fill only once the fridge holds five products', async () => {
    const a = app();
    mem.s.tasks.clear();
    const res = await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() }, U, 'academy:u1.d1.fill');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TASK_NOT_DONE');
    expect(mem.s.completions).toHaveLength(0);

    mem.s.tasks.add(`${U}|fill`);
    const ok = await post(a, '/complete', { node_id: 'u1.d1.fill', date: today(), auto: true }, U, 'academy:u1.d1.fill');
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ node_id: 'u1.d1.fill', xp: 25, already: false });
  });

  it('auto-completes the list day when a list already exists, with XP once', async () => {
    const a = app();
    seedDays(3);
    const body = { node_id: 'u1.d4.list', date: today(), auto: true };
    expect((await post(a, '/complete', body, U, 'academy:u1.d4.list')).body.code).toBe('TASK_NOT_DONE');

    mem.s.tasks.add(`${U}|list`);
    const res = await post(a, '/complete', body, U, 'academy:u1.d4.list');
    expect(res.body.data).toMatchObject({ node_id: 'u1.d4.list', xp: 10, already: false, today: { days_completed: 4, done_today: true } });
    expect((await post(a, '/complete', body, U, 'academy:u1.d4.list')).headers['idempotent-replay']).toBe('true');
    expect((await post(a, '/complete', body)).body.data).toMatchObject({ already: true });
    expect(mem.s.completions.filter((c) => c.node_id === 'u1.d4.list')).toHaveLength(1);
  });

  it('auto-completes the first rescue from a rescue made before, and never ahead of the path', async () => {
    const a = app();
    mem.s.tasks.add(`${U}|rescue`);
    seedDays(3);
    expect((await post(a, '/complete', { node_id: 'u1.d5.rescue', date: today(), auto: true })).body.code).toBe('NODE_LOCKED');

    mem.s.completions = [];
    seedDays(4);
    const res = await post(a, '/complete', { node_id: 'u1.d5.rescue', date: today(), auto: true });
    expect(res.body.data).toMatchObject({ node_id: 'u1.d5.rescue', xp: 25, rescued_count: 0 });
  });

  it('lets a list lesson or a rescue mission finish the usual way, without the task', async () => {
    const a = app();
    seedDays(3);
    expect((await post(a, '/complete', { node_id: 'u1.d4.list', date: today() })).status).toBe(200);
  });

  it('refuses auto on a node First Week does not cover, and checks only this account', async () => {
    const a = app();
    expect((await post(a, '/complete', { node_id: 'u1.d1.fill', date: today(), auto: true }, OTHER)).body.code).toBe('TASK_NOT_DONE');
    now = new Date('2026-11-10T09:00:00Z');
    seedDays(1);
    expect((await post(a, '/complete', { node_id: 'u1.d2.sort', date: today(), auto: true })).body.code).toBe('INVALID_AUTO');
    expect((await post(a, '/complete', { node_id: 'u1.d2.sort', date: today(), auto: false })).body.code).toBe('INVALID_BODY');
  });
});

describe('analytics (spec 17, decision 16)', () => {
  const types = () => mem.s.events.map((e) => e.type);

  it('writes one node_completed per completion, never on a replay, and never an answer event', async () => {
    const a = app();
    await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() }, U, 'academy:u1.d1.fill');
    await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() }, U, 'academy:u1.d1.fill');
    await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() });
    expect(mem.s.events).toEqual([{ user_id: U, type: 'academy_node_completed', metadata: { node_id: 'u1.d1.fill', kind: 'cook', xp: 25, accuracy: null, rescued: 0 } }]);

    now = new Date('2026-11-10T09:00:00Z');
    const q = (await get(a, `/lesson/u1.d2.sort?date=${today()}`)).body.data.lesson.questions[0];
    await post(a, '/answer', { node_id: 'u1.d2.sort', date: today(), question_key: q.key, choice: q.answer, first_try: true });
    expect(types().filter((t) => t === 'academy_answer')).toEqual([]);
  });

  it('marks an auto completion and records accuracy for a lesson', async () => {
    const a = app();
    for (const n of requiredNodes(1)) mem.s.completions.push({ user_id: U, node_id: n.id, day: 1, kind: n.kind, xp: 25, local_date: '2026-11-01', idempotency_key: `seed:${n.id}` });
    const qs = (await get(a, `/lesson/u1.d2.sort?date=${today()}`)).body.data.lesson.questions;
    for (const [i, q] of qs.entries()) {
      await post(a, '/answer', { node_id: 'u1.d2.sort', date: today(), question_key: q.key, choice: i < 3 ? q.answer : q.options.find((o: string) => o !== q.answer), first_try: true });
    }
    mem.s.events = mem.s.events.filter((e) => e.type !== 'academy_atlas_card_earned');
    await post(a, '/complete', { node_id: 'u1.d2.sort', date: today() });
    expect(mem.s.events.at(-1)).toMatchObject({ type: 'academy_node_completed', metadata: { node_id: 'u1.d2.sort', kind: 'lesson', accuracy: 0.5 } });

    mem.s.completions = [];
    mem.s.events = [];
    await post(a, '/complete', { node_id: 'u1.d1.fill', date: today(), auto: true });
    expect(mem.s.events[0].metadata).toMatchObject({ node_id: 'u1.d1.fill', auto: true });
  });

  it('writes day21_finished with the completion that finishes the path', async () => {
    const a = app();
    finishPath();
    const last = mem.s.completions.pop()!;
    mem.s.completions = mem.s.completions.filter((c) => c.day !== 21);
    for (const n of requiredNodes(21)) if (n.id !== last.node_id) mem.s.completions.push({ user_id: U, node_id: n.id, day: 21, kind: n.kind, xp: 10, local_date: today(), idempotency_key: `seed:${n.id}` });
    await post(a, '/complete', { node_id: last.node_id, date: today() });
    expect(types()).toEqual(expect.arrayContaining(['academy_node_completed', 'academy_day21_finished']));
  });

  it('writes gift_claimed, and gift_converted once when Premium follows within 14 days', async () => {
    const a = app();
    finishPath();
    await post(a, '/gift', { feature_key: 'scan.barcode' });
    expect(mem.s.events).toEqual([{ user_id: U, type: 'academy_gift_claimed', metadata: { feature: 'scan.barcode' } }]);

    await get(a, `/state?date=${today()}`);
    expect(types()).not.toContain('academy_gift_converted');

    plans[U] = 'premium';
    now = new Date('2026-11-20T12:00:00Z');
    await get(a, `/state?date=${today()}`);
    await get(a, `/state?date=${today()}`);
    expect(mem.s.events.filter((e) => e.type === 'academy_gift_converted')).toEqual([{ user_id: U, type: 'academy_gift_converted', metadata: { feature: 'scan.barcode' } }]);
  });

  it('does not count Premium bought after 14 days', async () => {
    const a = app();
    finishPath();
    await post(a, '/gift', { feature_key: 'scan.barcode' });
    plans[U] = 'premium';
    now = new Date('2026-11-24T12:00:01Z');
    await get(a, `/state?date=${today()}`);
    expect(types()).not.toContain('academy_gift_converted');
  });

  it('never fails a request when the analytics write fails', async () => {
    const a = app();
    mem.store.event = async () => {
      throw new Error('down');
    };
    const res = await post(a, '/complete', { node_id: 'u1.d1.fill', date: today() });
    expect(res.status).toBe(200);
  });
});

describe('gift', () => {
  it('opens one Premium feature for 7 days after day 21, once', async () => {
    const a = app();
    plans[U] = 'standard';
    expect((await post(a, '/gift', { feature_key: 'scan.barcode' })).body.code).toBe('PATH_NOT_FINISHED');
    finishPath();
    expect((await get(a, `/state?date=${today()}`)).body.data.gift_available).toBe(true);
    expect((await post(a, '/gift', { feature_key: 'recipes.unlimited' })).body.code).toBe('INVALID_FEATURE');

    expect((await post(a, '/gift', { feature_key: 'chat.premium_holo' })).body.code).toBe('AI_CONSENT_REQUIRED');
    consent.add(U);
    const res = await post(a, '/gift', { feature_key: 'chat.premium_holo' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ feature_key: 'chat.premium_holo', granted_at: now.toISOString(), expires_at: '2026-11-16T12:00:00.000Z' });
    expect((await post(a, '/gift', { feature_key: 'scan.barcode' })).body.code).toBe('GIFT_ALREADY_CLAIMED');
    const state = (await get(a, `/state?date=${today()}`)).body.data;
    expect(state).toMatchObject({ gift: { feature_key: 'chat.premium_holo', active: true }, gift_available: false });
  });

  it('opens Barcode scan without AI consent, since it reaches no model', async () => {
    const a = app();
    finishPath();
    expect((await post(a, '/gift', { feature_key: 'scan.barcode' })).status).toBe(201);
  });

  it('opens the Premium week without AI consent: each AI feature still asks when it is used', async () => {
    const a = app();
    finishPath();
    const res = await post(a, '/gift', { feature_key: 'premium.week' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ feature_key: 'premium.week', granted_at: now.toISOString(), expires_at: '2026-11-16T12:00:00.000Z' });
    expect(mem.s.events).toEqual([{ user_id: U, type: 'academy_gift_claimed', metadata: { feature: 'premium.week' } }]);
  });

  it('during the Premium week the user is on Premium, yet it is not counted as bought; buying it is', async () => {
    const a = app();
    finishPath();
    await post(a, '/gift', { feature_key: 'premium.week' });
    plans[U] = 'premium';
    ownPlans[U] = 'free';
    const state = (await get(a, `/state?date=${today()}`)).body.data;
    expect(state).toMatchObject({ plan: 'premium', gift: { feature_key: 'premium.week', active: true }, gift_available: false });
    expect(mem.s.events.map((e) => e.type)).not.toContain('academy_gift_converted');
    ownPlans[U] = 'premium';
    await get(a, `/state?date=${today()}`);
    expect(mem.s.events.filter((e) => e.type === 'academy_gift_converted')).toEqual([{ user_id: U, type: 'academy_gift_converted', metadata: { feature: 'premium.week' } }]);
  });

  it('is not offered to Premium', async () => {
    const a = app();
    plans[U] = 'premium';
    finishPath();
    expect((await get(a, `/state?date=${today()}`)).body.data.gift_available).toBe(false);
    expect((await post(a, '/gift', { feature_key: 'scan.barcode' })).body.code).toBe('ALREADY_PREMIUM');
  });
});

describe('tester time travel', () => {
  /** Every required node of `day` done on `date`, as the app would have sent them. */
  function doDay(day: number, date = today(), user = U) {
    for (const n of requiredNodes(day)) mem.s.completions.push({ user_id: user, node_id: n.id, day, kind: n.kind, xp: 10, local_date: date, idempotency_key: `walk:${n.id}` });
  }

  it('is refused to anyone not in ACADEMY_TESTER_IDS, flag on or not, and changes nothing', async () => {
    const a = app();
    process.env.ACADEMY_TESTER_IDS = OTHER;
    doDay(1);
    const res = await post(a, '/tester/next-day', { date: today() });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('NOT_TESTER');
    expect(mem.s.completions.every((c) => c.local_date === today())).toBe(true);
    expect((await get(a, `/state?date=${today()}`)).body.data.today).toMatchObject({ current_day: 1, done_today: true });
  });

  it('opens the next day for a tester with the flags off, and a repeat never skips two', async () => {
    flags = {};
    process.env.ACADEMY_TESTER_IDS = U;
    const a = app();
    doDay(1);
    expect((await get(a, `/state?date=${today()}`)).body.data.today).toMatchObject({ current_day: 1, done_today: true, next_opens_on: '2026-11-10' });

    const first = await post(a, '/tester/next-day', { date: today() });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ moved: requiredNodes(1).length, today: { current_day: 2, done_today: false, unlocked_day: 2 } });

    const again = await post(a, '/tester/next-day', { date: today() });
    expect(again.body.data).toMatchObject({ moved: 0, today: { current_day: 2, unlocked_day: 2 } });
    expect(mem.s.completions.filter((c) => c.user_id === U).every((c) => c.local_date === '2026-11-08')).toBe(true);
  });

  it('walks all 21 days in one session, and the gift opens at the end', async () => {
    flags = {};
    process.env.ACADEMY_TESTER_IDS = U;
    const a = app();
    for (let d = 1; d <= 21; d += 1) {
      expect((await get(a, `/state?date=${today()}`)).body.data.today.current_day).toBe(d);
      doDay(d);
      if (d < 21) expect((await post(a, '/tester/next-day', { date: today() })).body.data.today.current_day).toBe(d + 1);
    }
    const s = (await get(a, `/state?date=${today()}`)).body.data;
    expect(s.today).toMatchObject({ finished: true, days_completed: 21 });
    expect(s.gift_available).toBe(true);
  });

  it('accepts only a valid local date', async () => {
    process.env.ACADEMY_TESTER_IDS = U;
    const a = app();
    expect((await post(a, '/tester/next-day', {})).body.code).toBe('INVALID_BODY');
    expect((await post(a, '/tester/next-day', { date: '2026-11-20' })).body.code).toBe('INVALID_DATE');
  });
});

describe('academy_v2', () => {
  type Q = { template: string; key: string; answer: string | string[]; options?: (string | { id: string })[]; products?: { product_key: string }[]; areas?: { id: string }[] };
  const right = (q: Q) => q.answer;
  /** A wrong choice per type; a mission has none. */
  const wrong = (q: Q): string | string[] => {
    if (Array.isArray(q.answer)) return [...q.answer].reverse();
    if (q.template === 'L3') return q.products!.find((p) => p.product_key !== q.answer)!.product_key;
    if (q.template === 'spot') return 'jar';
    if (q.template === 'photo') return (q.options as { id: string }[]).find((o) => o.id !== q.answer)!.id;
    return (q.options as string[]).find((o) => o !== q.answer)!;
  };
  const lessonOf = async (a: express.Express, nodeId: string) => (await get(a, `/lesson/${nodeId}?date=${today()}`)).body.data.lesson.questions as Q[];
  const answer = (a: express.Express, nodeId: string, q: Q, choice: string | string[], firstTry = true) => post(a, '/answer', { node_id: nodeId, date: today(), question_key: q.key, choice, first_try: firstTry });
  const open = (v2: boolean) => {
    flags = { academy_v1: true, academy_v2: v2 };
    const a = app();
    finishPath();
    return a;
  };
  const drop = (nodeId: string) => (mem.s.completions = mem.s.completions.filter((c) => c.node_id !== nodeId));

  it('off: no task, no exam, no certificates, and answers carry no local date', async () => {
    const a = open(false);
    expect(await lessonOf(a, 'u1.test')).toHaveLength(8);
    drop('u1.d2.sort');
    const qs = await lessonOf(a, 'u1.d2.sort');
    expect(qs).toHaveLength(6);
    expect(qs.every((q) => ['L1', 'L2', 'L3', 'L7'].includes(q.template))).toBe(true);
    expect((await answer(a, 'u1.d2.sort', { key: 'spot:milk_door' } as Q, 'milk')).body.code).toBe('QUESTION_NOT_FOUND');
    expect((await get(a, '/certificates')).status).toBe(503);
    expect((await get(a, `/state?date=${today()}`)).body.data.v2).toBeUndefined();
    await answer(a, 'u1.d2.sort', qs[0], right(qs[0]));
    expect(mem.s.answers[0]).not.toHaveProperty('local_date');
    expect((await get(a, '/access')).body.data.v2).toBe(false);
  });

  it('streak: read-only days for the signed-in user, and 503 with the flag off', async () => {
    const asked: string[] = [];
    const read = async (id: string) => (asked.push(id), 12);
    flags = { academy_v1: true, academy_v2: false };
    expect((await get(app(read), '/streak')).body).toEqual({ success: false, code: 'FEATURE_DISABLED' });
    expect(asked).toEqual([]);
    flags = { academy_v1: true, academy_v2: true };
    const res = await get(app(read), '/streak');
    expect(res.body).toEqual({ success: true, data: { days: 12 } });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(asked).toHaveLength(1);
  });

  it('a missing academy_v2 flag counts as off, unlike the v1 flags', async () => {
    flags = { academy_v1: true };
    expect((await get(app(), '/access')).body.data.v2).toBe(false);
  });

  it('on: adds the approved tasks, the art tasks included now that their pictures are delivered', async () => {
    const a = open(true);
    const templates = async (id: string) => (await lessonOf(a, id)).map((q) => q.template);
    expect((await templates('u1.d2.sort')).filter((t) => !t.startsWith('L')).sort()).toEqual(['match', 'spot']);
    expect((await templates('u1.d4.list')).filter((t) => !t.startsWith('L'))).toEqual(['build', 'mission']);
    expect((await templates('u1.d6.shelf')).filter((t) => !t.startsWith('L'))).toEqual(['mission', 'match']);
    expect((await templates('u2.d8.oil')).filter((t) => !t.startsWith('L')).sort()).toEqual(['photo', 'spot']);
    expect((await templates('u3.d17.plate')).filter((t) => !t.startsWith('L')).sort()).toEqual(['build', 'photo']);
    expect((await get(a, '/access')).body.data.v2).toBe(true);
  });

  it.each([
    ['spot', 'u1.d2.sort'],
    ['match', 'u1.d2.sort'],
    ['build', 'u1.d4.list'],
    ['photo', 'u2.d8.oil'],
  ])('%s: the server checks right, wrong, and the retry', async (type, nodeId) => {
    const a = open(true);
    const q = (await lessonOf(a, nodeId)).find((x) => x.template === type)!;
    expect((await answer(a, nodeId, q, wrong(q))).body.data).toMatchObject({ correct: false, answer: q.answer, new_card: null });
    expect((await answer(a, nodeId, q, right(q), false)).body.data.correct).toBe(true);
    expect(mem.s.answers.map((x) => [x.correct, x.first_try, x.local_date])).toEqual([
      [false, true, today()],
      [true, false, today()],
    ]);
  });

  it('mission: Done and Done without a photo are both right, anything else is not', async () => {
    const a = open(true);
    const q = (await lessonOf(a, 'u1.d6.shelf')).find((x) => x.template === 'mission')!;
    expect((await answer(a, 'u1.d6.shelf', q, 'done')).body.data.correct).toBe(true);
    expect((await answer(a, 'u1.d6.shelf', q, 'done_no_photo')).body.data.correct).toBe(true);
    expect((await answer(a, 'u1.d6.shelf', q, 'skip')).body.data.correct).toBe(false);
  });

  it('rejects a tampered answer: a forged choice, a wrong shape, or a task from another lesson', async () => {
    const a = open(true);
    const qs = await lessonOf(a, 'u1.d2.sort');
    const spot = qs.find((q) => q.template === 'spot')!;
    const match = qs.find((q) => q.template === 'match')!;
    expect((await answer(a, 'u1.d2.sort', spot, 'miss')).body.data.correct).toBe(false);
    expect((await answer(a, 'u1.d2.sort', spot, ['milk'])).body.data.correct).toBe(false);
    expect((await answer(a, 'u1.d2.sort', match, (match.answer as string[]).slice(0, 3))).body.data.correct).toBe(false);
    expect((await answer(a, 'u1.d2.sort', match, 'bottom_shelf')).body.data.correct).toBe(false);
    expect((await answer(a, 'u1.d2.sort', { key: 'build:balanced_plate' } as Q, 'salmon')).body.code).toBe('QUESTION_NOT_FOUND');
    expect((await answer(a, 'u1.d2.sort', { key: 'mission:milk_inside' } as Q, 'done')).body.code).toBe('QUESTION_NOT_FOUND');
    expect((await answer(a, 'u1.d2.sort', { key: 'spot:nope' } as Q, 'milk')).body.code).toBe('QUESTION_NOT_FOUND');
  });

  describe('XP stays what it is today', () => {
    const run = async (v2: boolean, nodeId: string, tasks: 'right' | 'wrong') => {
      const a = open(v2);
      drop(nodeId);
      let n = 0;
      for (const q of await lessonOf(a, nodeId)) {
        const paying = q.template.startsWith('L');
        await answer(a, nodeId, q, paying ? ((n += 1) % 3 === 0 ? wrong(q) : right(q)) : tasks === 'right' || q.template === 'mission' ? right(q) : wrong(q));
      }
      return (await post(a, '/complete', { node_id: nodeId, date: today() })).body.data;
    };
    it.each(['u1.d2.sort', 'u1.d4.list', 'u1.d6.shelf'])('%s pays the same with the flag on, whatever the tasks', async (nodeId) => {
      const before = await run(false, nodeId, 'right');
      for (const tasks of ['right', 'wrong'] as const) {
        const after = await run(true, nodeId, tasks);
        expect({ xp: after.xp, correct: after.correct, total: after.total }).toEqual({ xp: before.xp, correct: before.correct, total: before.total });
      }
      expect(before.xp).toBeGreaterThan(10);
    });
    it('a lesson answered all right still stops at its old maximum', async () => {
      const a = open(true);
      drop('u1.d2.sort');
      for (const q of await lessonOf(a, 'u1.d2.sort')) await answer(a, 'u1.d2.sort', q, right(q));
      expect((await post(a, '/complete', { node_id: 'u1.d2.sort', date: today() })).body.data).toMatchObject({ xp: 20, correct: 6, total: 6 });
    });
  });

  describe('level exam', () => {
    const take = async (a: express.Express, wrongCount: number, count = 10) => {
      const qs = await lessonOf(a, 'u1.test');
      let left = wrongCount;
      for (const q of qs.slice(0, count)) {
        const miss = left > 0 && q.template !== 'mission';
        if (miss) left -= 1;
        await answer(a, 'u1.test', q, miss ? wrong(q) : right(q));
      }
      return post(a, '/complete', { node_id: 'u1.test', date: today() });
    };
    const nextDay = () => (now = new Date(now.getTime() + 86_400_000));

    it('asks 10 questions of L1, L2, L3, L7, match and spot, and no mission, build or watch', async () => {
      const a = open(true);
      const qs = await lessonOf(a, 'u1.test');
      expect(qs).toHaveLength(10);
      expect(new Set(qs.map((q) => q.template))).toEqual(new Set(['L1', 'L2', 'L3', 'L7', 'match', 'spot']));
    });

    it('passes at 8: 30 XP and the certificate, once; the same day is used up', async () => {
      const a = open(true);
      const res = (await take(a, 2)).body.data;
      expect(res).toMatchObject({ xp: 30, correct: 8, total: 10, already: false, exam: { passed: true, pass: 8, correct: 8 }, certificate_new: true });
      expect(res.certificate).toMatchObject({ subject: 'fridge', level: 'foundations', score: 8, number: 'HA-FR-F-000001' });
      const again = (await post(a, '/complete', { node_id: 'u1.test', date: today() })).body.data;
      expect(again).toMatchObject({ xp: 0, already: true, certificate_new: false, exam: { passed: true } });
      expect(mem.s.attempts).toHaveLength(1);
      expect(mem.s.certificates).toHaveLength(1);
      expect(mem.s.completions.filter((c) => c.node_id === 'u1.test')).toEqual([expect.objectContaining({ xp: 30 })]);
      expect((await get(a, '/certificates')).body.data.certificates).toEqual([res.certificate]);
    });

    it('fails at 7, then a retake the next day passes: XP still once, certificate once', async () => {
      const a = open(true);
      const failed = (await take(a, 3)).body.data;
      expect(failed).toMatchObject({ xp: 30, correct: 7, exam: { passed: false }, certificate: null, certificate_new: false });
      expect((await get(a, `/state?date=${today()}`)).body.data.v2.exams[0]).toMatchObject({ node_id: 'u1.test', passed: false, tried_today: true, last: { correct: 7, passed: false } });

      nextDay();
      const passed = (await take(a, 0)).body.data;
      expect(passed).toMatchObject({ xp: 0, correct: 10, exam: { passed: true }, certificate_new: true, certificate: { number: 'HA-FR-F-000001', score: 10 } });
      nextDay();
      const third = (await take(a, 0)).body.data;
      expect(third).toMatchObject({ xp: 0, exam: { passed: true }, certificate_new: false, certificate: { number: 'HA-FR-F-000001' } });
      expect(mem.s.certificates).toHaveLength(1);
      expect(mem.s.attempts.map((x) => x.passed)).toEqual([false, true, true]);
      const xp = mem.s.completions.filter((c) => c.node_id === 'u1.test').reduce((s, c) => s + c.xp, 0);
      expect(xp).toBe(30);
      const st = (await get(a, `/state?date=${today()}`)).body.data.v2;
      expect(st.exams[0]).toMatchObject({ passed: true, tried_today: true });
      expect(st.certificates).toHaveLength(1);
    });

    it('scores only the day’s own answers, and needs all 10', async () => {
      const a = open(true);
      expect((await take(a, 0, 9)).body.code).toBe('EXAM_INCOMPLETE');
      nextDay();
      const res = (await take(a, 3)).body.data;
      expect(res).toMatchObject({ total: 10, correct: 7, exam: { passed: false } });
    });

    it('stays optional for finishing day 7', async () => {
      const a = open(true);
      expect(requiredNodes(7).map((n) => n.id)).not.toContain('u1.test');
      expect((await get(a, `/state?date=${today()}`)).body.data.today.finished).toBe(true);
    });
  });
});
