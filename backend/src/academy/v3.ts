/**
 * Academy V3, the game after day 21 (handoff/endless-game/V3_SPEC.md, Mariia
 * 13 Nov), behind academy_v2 and the path's day 21:
 *
 * - The track picker: 5 tracks × 4 levels. A level opens once the one below it
 *   has its certificate; v2 certificates count (Easy = foundations, Middle =
 *   applied, Hard = mastery).
 * - Lessons go in order inside a level: one opens once the one before it is
 *   done. A done lesson pays the lesson XP of the existing engine, once.
 * - The level exam opens once all 50 lessons of the level are done: 10
 *   questions from that level's lessons, pass at 8, one attempt a local day,
 *   30 XP once; the first pass issues the certificate. No unit exams.
 *
 * - Lessons a local day (spec 3, Mariia 13 Nov): Free 1, Standard 3, Premium
 *   no limit; the count resets at local midnight. A Standard user's lessons 2
 *   and 3 each open after one in-house film from academy-media/films/ (any
 *   .mp4 there), or its poster for 20 seconds when there is none; the server
 *   records the film as a 0 XP "video" row. The level exam is not a lesson.
 * - Premium Lab: lesson 5 of the map's Lab units (7 and 10), Premium only; the
 *   lesson files mark it premium, the map's premiumLabLesson (4) is not used
 *   (Mariia 14 Nov). Without Premium it is skipped: the next lesson opens after
 *   the one before it, and the exam opens after the level's other lessons.
 * - Level end: the last lesson of unit 10 points to the next level's first
 *   lesson; while that is not shipped, the lesson says level_end and no next.
 *
 * Rows go to the v2 tables with "v3:" node ids, so the path's day count never
 * sees them.
 */

import { AcademyError, type AcademyStore, type ExamAttemptRow } from './service.js';
import { addDays, completionXp, dayState, lessonScore, type AnswerRow, type CompletionRow } from './progress.js';
import { V3_LEVELS, V3_PREFIX, V3_QUESTIONS, V3_TRACKS, levelName, type V3Lesson, type V3Level, type V3Question, type V3Source, type V3Track } from './content/v3/schema.js';
import { pick, v3Entry, v3GuideView, v3Lessons, type V3GuideView } from './content/v3/load.js';
import { v3Poster } from './content/v3/validate.js';
import { CERT_LEVEL, CERT_SUBJECT, V3_MAP, examNodeId, levelTotal, teacherOf, trackTotal, unitsOf, v3NodeId } from './content/v3/map.js';
import { answerOf, grade, playQuestion, seeded, shuffle, sourceLine, type Choice, type PlayQuestion } from './content/v3/play.js';
import { logger } from '../utils/logger.js';
import { getUserPlan } from '../utils/userTier.js';

export const V3_EXAM = { questions: 10, pass: 8 } as const;

export type V3Plan = 'free' | 'standard' | 'premium';
/** Lessons a local day; Premium has none. */
export const V3_DAILY: Readonly<Record<Exclude<V3Plan, 'premium'>, number>> = { free: 1, standard: 3 };
/**
 * Lessons a film can open on top of the day's own (4 Dec 2026, Mariia: "watch not more than
 * 5 times in a day to unblock"). Free: every lesson after one film, five a day in all.
 * Standard: three without films, then up to five more, one film each.
 */
export const V3_FILM_EXTRA: Readonly<Record<Exclude<V3Plan, 'premium'>, number>> = { free: 4, standard: 5 };
export const V3_FILMS_DIR = 'films';
export const V3_FILM_POSTER = 'academy-media/films/poster.jpg';
export const V3_FILM_SECONDS = 10; // our house films run 7–10 s (2 Dec 2026)
const filmNode = (date: string, slot: number) => `v3:film:${date}:${slot}`;
const isFilmRow = (c: CompletionRow) => c.node_id.startsWith('v3:film:');
const isLessonRow = (c: CompletionRow) => c.kind === 'lesson' && c.node_id.startsWith('v3:') && !isFilmRow(c);

/** The in-house films in academy-media/films/, as bucket paths; read at most every 10 minutes. */
export function filmsInStorage(db: any, bucket = 'academy-media', ttlMs = 10 * 60_000): () => Promise<string[]> {
  let cached: { at: number; films: string[] } | null = null;
  return async () => {
    if (cached && Date.now() - cached.at < ttlMs) return cached.films;
    const { data, error } = await db.storage.from(bucket).list(V3_FILMS_DIR, { limit: 100 });
    if (error) {
      logger.warn({ code: error.statusCode ?? error.code }, 'academy.v3_films_list_failed');
      return cached?.films ?? [];
    }
    const films = ((data ?? []) as { name?: string }[])
      .map((o) => o.name)
      .filter((n): n is string => typeof n === 'string' && /\.mp4$/i.test(n))
      .sort()
      .map((n) => `${bucket}/${V3_FILMS_DIR}/${n}`);
    cached = { at: Date.now(), films };
    return films;
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const levelNumber = (l: V3Level) => V3_LEVELS.indexOf(l) + 1;

const unitIds = (track: V3Track, level: V3Level, unit: number, lessons: number) =>
  Array.from({ length: lessons }, (_, i) => `${V3_PREFIX[track]}${levelNumber(level)}-${unit}-${i + 1}`);
/** Every lesson of a level in order, as the map plans them: shipped or not. */
const planned = (track: V3Track, level: V3Level): string[] => unitsOf(track, level).flatMap((u) => unitIds(track, level, u.unit, u.lessons));

export interface V3Content {
  entry(id: string): { lesson: V3Lesson; sources: Record<string, V3Source> } | null;
  /** Shipped lessons of a track and level (1 to 4), in order. */
  lessons(track: V3Track, level: number): V3Lesson[];
  /** The lesson's teach cards and teacher lines; none keeps the plain flow. */
  guide?(id: string, lang: string, sources: Record<string, V3Source>): V3GuideView | null;
}

export interface V3Deps {
  store: AcademyStore;
  now?: () => Date;
  /** Defaults to the files that ship with the server (content/v3/load.ts). */
  content?: V3Content;
  /** The user's own plan (sponsored_plan does not exist yet, so trainer clients follow theirs). */
  plan?: (userId: string) => Promise<V3Plan>;
  /** The in-house films for Standard; none means the poster for 20 seconds. */
  films?: () => Promise<string[]>;
}

export interface V3Opts {
  /** V3 opens before day 21: ACADEMY_V2_FORCE (local only, the Preview) and Academy testers. */
  open?: boolean;
  /** Academy testers: every level with shipped lessons is open, certificate or not. */
  levels?: boolean;
  /** ACADEMY_V2_FORCE only, reads only: show the Preview as this plan. */
  plan?: V3Plan;
  /** ACADEMY_V2_FORCE only, reads only: the Preview opens any lesson, locked or not. */
  peek?: boolean;
}

/** One exam question: a lesson and the index of one of its four questions. */
const examKey = (lessonId: string, i: number) => `v3x:${lessonId}:${i}`;

/** The Lab lesson's place in a Lab unit. */
export const V3_LAB_LESSON = 5;
/** Each Lab unit's Premium Lab lesson id. */
const labIds = (track: V3Track, level: V3Level): Set<string> =>
  new Set(unitsOf(track, level).flatMap((u) => (u.premiumLabLesson ? [unitIds(track, level, u.unit, u.lessons)[V3_LAB_LESSON - 1]] : [])));

export function createV3Service({ store, now = () => new Date(), content = { entry: v3Entry, lessons: v3Lessons, guide: v3GuideView }, plan = getUserPlan, films = async () => [] }: V3Deps) {
  const v3Lesson = (id: string) => content.entry(id)?.lesson ?? null;
  const v3Lessons = (track: V3Track, level: number) => content.lessons(track, level);
  function examQuestion(key: string): { lessonId: string; q: V3Question; sources: Record<string, V3Source> } | null {
    const m = /^v3x:([a-z]{2}\d-\d{1,2}-\d):(\d)$/.exec(key);
    const hit = m ? content.entry(m[1]) : null;
    const q = hit?.lesson.questions[Number(m![2])];
    return hit && q && q.type !== 'bridge' ? { lessonId: m![1], q, sources: hit.sources } : null;
  }

  function localDate(date: unknown): string {
    if (typeof date !== 'string' || !DATE_RE.test(date)) throw new AcademyError(400, 'INVALID_DATE');
    const utc = now().toISOString().slice(0, 10);
    if (date < addDays(utc, -1) || date > addDays(utc, 1)) throw new AcademyError(400, 'INVALID_DATE');
    return date;
  }

  async function base(userId: string, date: string, opts: V3Opts) {
    const [completions, certificates, userPlan] = await Promise.all([store.completions(userId), store.certificates(userId), opts.plan ?? plan(userId)]);
    const path = dayState(completions, date);
    if (!path.finished && !opts.open) throw new AcademyError(403, 'PATH_NOT_FINISHED');
    const done = new Set(completions.map((c) => c.node_id));
    const premium = userPlan === 'premium';
    const certified = (track: V3Track, level: V3Level) => certificates.find((c) => c.subject === CERT_SUBJECT[track] && c.level === CERT_LEVEL[level]) ?? null;
    const levelOpen = (track: V3Track, level: V3Level) =>
      level === 'easy' || Boolean(certified(track, V3_LEVELS[levelNumber(level) - 2])) || (opts.levels === true && v3Lessons(track, levelNumber(level)).length > 0);
    const isLab = (track: V3Track, level: V3Level, id: string) => labIds(track, level).has(id) || v3Lesson(id)?.premium === true;
    /** The lessons this user takes in order: without Premium the Lab is skipped. */
    const order = (track: V3Track, level: V3Level) => planned(track, level).filter((id) => premium || !isLab(track, level, id));
    const lessonsDone = (track: V3Track, level: V3Level) => planned(track, level).filter((id) => done.has(v3NodeId(id))).length;
    return { completions, certificates, path, done, plan: userPlan, premium, certified, levelOpen, isLab, order, lessonsDone };
  }
  type Base = Awaited<ReturnType<typeof base>>;

  /** Today's lessons against the plan, and the film due before the next one (Free: every lesson; Standard: lessons 4–6). */
  async function todayOf(userId: string, b: Base, date: string) {
    const lessons = b.completions.filter((c) => isLessonRow(c) && c.local_date === date).length;
    const watched = b.completions.filter((c) => c.node_id.startsWith(`v3:film:${date}:`)).length;
    // Free — a film before every lesson, up to five a day. Standard — three without films,
    // then up to five more, one film each (4 Dec 2026). Premium — no limit, no films.
    const limit = b.plan === 'premium' ? null : V3_DAILY[b.plan];
    const ceiling = limit === null ? null : limit + V3_FILM_EXTRA[b.plan as Exclude<V3Plan, 'premium'>];
    const blocked = ceiling !== null && lessons >= ceiling;
    const needsFilm = !blocked && (b.plan === 'free' ? watched <= lessons : b.plan === 'standard' && lessons >= (limit ?? 0) && watched < lessons - (limit ?? 0) + 1);
    const slot = needsFilm ? lessons : null;
    let film: { slot: number; video: string | null; poster: string; seconds: number } | null = null;
    if (slot !== null) {
      const list = await films().catch(() => []);
      const video = list.length ? list[Math.floor(seeded(`${userId}:${date}:${slot}`)() * list.length)] : null;
      film = { slot, video, poster: V3_FILM_POSTER, seconds: V3_FILM_SECONDS };
    }
    return { plan: b.plan, limit, done: lessons, left: ceiling === null || limit === null ? null : lessons < limit ? limit - lessons : Math.max(0, ceiling - lessons), blocked, film };
  }
  type Today = Awaited<ReturnType<typeof todayOf>>;

  /** A lesson not done yet can start only while today has room and its film is watched. */
  function gateToday(today: Today) {
    if (today.blocked) throw new AcademyError(409, 'DAILY_LIMIT');
    if (today.film) throw new AcademyError(409, 'FILM_REQUIRED');
  }

  const examPool = (track: V3Track, level: V3Level) =>
    v3Lessons(track, levelNumber(level)).flatMap((l) => l.questions.flatMap((q, i) => (q.type === 'bridge' ? [] : [examKey(l.id, i)])));
  /** Today's exam questions for this user: the same 10 all day, new ones tomorrow. */
  const examKeys = (userId: string, track: V3Track, level: V3Level, date: string): string[] =>
    shuffle(examPool(track, level), seeded(`${userId}:${track}:${level}:${date}`)).slice(0, V3_EXAM.questions);

  function lessonState(b: Base, track: V3Track, level: V3Level, id: string): 'done' | 'open' | 'locked' | 'premium' {
    if (b.done.has(v3NodeId(id))) return 'done';
    if (!b.premium && b.isLab(track, level, id)) return 'premium';
    if (!b.levelOpen(track, level)) return 'locked';
    const order = b.order(track, level);
    const i = order.indexOf(id);
    return i === 0 || (i > 0 && b.done.has(v3NodeId(order[i - 1]))) ? 'open' : 'locked';
  }

  function examState(b: Base, attempts: readonly ExamAttemptRow[], track: V3Track, level: V3Level, today: string) {
    const node = examNodeId(track, level);
    const mine = attempts.filter((a) => a.node_id === node).sort((x, y) => x.local_date.localeCompare(y.local_date));
    const last = mine[mine.length - 1] ?? null;
    const order = b.order(track, level);
    return {
      node_id: node,
      questions: V3_EXAM.questions,
      pass: V3_EXAM.pass,
      /** The lessons the exam asks for: 50, or 48 without Premium (the Lab is skipped). */
      required: order.length,
      open: b.levelOpen(track, level) && order.every((id) => b.done.has(v3NodeId(id))),
      /** Enough shipped questions for 10; false while a level's file is still a pilot. */
      ready: examPool(track, level).length >= V3_EXAM.questions,
      passed: mine.some((a) => a.passed),
      tried_today: mine.some((a) => a.local_date === today),
      last: last ? { local_date: last.local_date, correct: last.correct, total: last.total, passed: last.passed } : null,
    };
  }

  /** The track picker ("Keep cooking."). */
  async function tracks(userId: string, dateIn: unknown, lang: string, opts: V3Opts = {}) {
    const date = localDate(dateIn);
    const b = await base(userId, date, opts);
    return {
      days_completed: b.path.days_completed,
      today: await todayOf(userId, b, date),
      tracks: V3_TRACKS.map((track) => {
        const levels = V3_LEVELS.map((level, i) => ({
          level: i + 1,
          name: level,
          total: levelTotal(track, level),
          done: b.lessonsDone(track, level),
          shipped: v3Lessons(track, i + 1).length,
          open: b.levelOpen(track, level),
          certificate: b.certified(track, level),
        }));
        const current = levels.find((l) => l.open && !l.certificate) ?? levels[levels.length - 1];
        return {
          track,
          name: pick(V3_MAP.tracks[track].name, lang),
          teacher: teacherOf(track),
          total: trackTotal(track),
          done: levels.reduce((s, l) => s + l.done, 0),
          level: current.level,
          levels,
        };
      }),
    };
  }

  /** A level's unit map: the shipped lessons of each unit and the level exam. */
  async function level(userId: string, track: V3Track, level: V3Level, dateIn: unknown, lang: string, opts: V3Opts = {}) {
    const date = localDate(dateIn);
    const [b, attempts] = await Promise.all([base(userId, date, opts), store.examAttempts(userId)]);
    if (!b.levelOpen(track, level)) throw new AcademyError(403, 'LEVEL_LOCKED');
    const shipped = new Map(v3Lessons(track, levelNumber(level)).map((l) => [l.id, l]));
    return {
      track,
      name: pick(V3_MAP.tracks[track].name, lang),
      teacher: teacherOf(track),
      level: levelNumber(level),
      level_name: level,
      total: levelTotal(track, level),
      done: b.lessonsDone(track, level),
      today: await todayOf(userId, b, date),
      units: unitsOf(track, level).map((u) => {
        const ids = unitIds(track, level, u.unit, u.lessons);
        const labId = u.premiumLabLesson ? ids[V3_LAB_LESSON - 1] : null;
        return {
          unit: u.unit,
          units: unitsOf(track, level).length,
          title: pick(u.title, lang),
          total: u.lessons,
          done: ids.filter((id) => b.done.has(v3NodeId(id))).length,
          lessons: ids.flatMap((id) => {
            const l = shipped.get(id);
            if (!l) return [];
            const bridge = l.questions[V3_QUESTIONS - 1];
            return [{ id, n: l.n, title: pick(l.title, lang), cover: l.media.cover, film: Boolean(l.media.video), premium: l.premium || b.isLab(track, level, id), questions: l.questions.length, bridge_route: bridge.type === 'bridge' ? bridge.route : null, state: lessonState(b, track, level, id) }];
          }),
          /** The unit's Premium Lab lesson, shipped or not: "premium" without Premium. */
          lab: labId ? { id: labId, n: V3_LAB_LESSON, shipped: shipped.has(labId), state: lessonState(b, track, level, labId) } : null,
        };
      }),
      exam: examState(b, attempts, track, level, date),
      certificate: b.certified(track, level),
    };
  }

  /** One lesson: its questions with answers, the recall line, the next lesson. */
  async function lesson(userId: string, id: string, dateIn: unknown, lang: string, opts: V3Opts = {}) {
    const date = localDate(dateIn);
    const entry = content.entry(id);
    if (!entry) throw new AcademyError(404, 'LESSON_NOT_FOUND');
    const { lesson: l, sources } = entry;
    const lvl = levelName(l.level)!;
    const b = await base(userId, date, opts);
    const state = lessonState(b, l.track, lvl, id);
    if (!opts.peek) {
      if (state === 'premium') throw new AcademyError(403, 'PREMIUM_REQUIRED');
      if (state === 'locked') throw new AcademyError(403, 'LESSON_LOCKED');
      if (state === 'open') gateToday(await todayOf(userId, b, date));
    }
    const order = b.order(l.track, lvl);
    const before = order[order.indexOf(id) - 1];
    const prevBridge = before ? v3Lesson(before)?.questions[V3_QUESTIONS - 1] : undefined;
    const bridge = l.questions[V3_QUESTIONS - 1];
    const nextId = bridge.type === 'bridge' && bridge.nextLessonId ? (b.isLab(l.track, lvl, bridge.nextLessonId) && !b.premium ? order[order.indexOf(id) + 1] : bridge.nextLessonId) : null;
    const next = nextId ? v3Lesson(nextId) : null;
    return {
      lesson: {
        id,
        track: l.track,
        track_name: pick(V3_MAP.tracks[l.track].name, lang),
        teacher: teacherOf(l.track),
        level: l.level,
        level_name: lvl,
        unit: l.unit,
        n: l.n,
        premium: l.premium,
        title: pick(l.title, lang),
        media: l.media.video ? { ...l.media, poster: l.media.poster ?? v3Poster(l.media.video), ...(l.media.line ? { line: pick(l.media.line, lang) } : {}) } : { ...l.media },
        done: state === 'done',
        recall: prevBridge?.type === 'bridge' ? pick(prevBridge.recallNext, lang) : null,
        questions: l.questions.map((q, i) =>
          q.type === 'bridge'
            ? { type: 'bridge' as const, key: `${id}:${i}`, route: q.route, action: pick(q.action, lang), recall_next: pick(q.recallNext, lang), next_lesson_id: q.nextLessonId }
            : playQuestion(q, `${id}:${i}`, lang, sources, { answers: true, seed: `${userId}:${date}` }),
        ),
        next: next ? { id: next.id, title: pick(next.title, lang), cover: next.media.cover } : null,
        /** The last lesson of the level this user takes (the Lab skipped without Premium). */
        level_end: order[order.length - 1] === id,
        /** Teach cards, the teacher's reactions and halfway beat; null keeps the plain flow. */
        guide: content.guide?.(id, lang, sources) ?? null,
      },
    };
  }

  /** Done on the bridge: pays the lesson's XP once (no first-try bonus: the new types pay none). */
  async function complete(userId: string, body: { lesson_id: string; date: string }, idempotencyKey: string, opts: V3Opts = {}) {
    const date = localDate(body.date);
    const l = v3Lesson(body.lesson_id);
    if (!l) throw new AcademyError(404, 'LESSON_NOT_FOUND');
    const lvl = levelName(l.level)!;
    const b = await base(userId, date, opts);
    const node = v3NodeId(l.id);
    const existing = b.completions.find((c) => c.node_id === node);
    const bridge = l.questions[V3_QUESTIONS - 1];
    const next = bridge.type === 'bridge' ? bridge.nextLessonId : null;
    /** On the level's last lesson: whether the level exam can be taken now. */
    const end = async () => {
      const order = b.order(l.track, lvl);
      if (order[order.length - 1] !== l.id) return { level_end: false, exam_open: false };
      const s = examState({ ...b, done: new Set([...b.done, node]) }, await store.examAttempts(userId), l.track, lvl, date);
      return { level_end: true, exam_open: s.open && s.ready && !s.passed && !s.tried_today };
    };
    if (existing) return { lesson_id: l.id, xp: existing.xp, already: true, next_lesson_id: next, ...(await end()) };
    const state = lessonState(b, l.track, lvl, l.id);
    if (state === 'premium') throw new AcademyError(403, 'PREMIUM_REQUIRED');
    if (state === 'locked') throw new AcademyError(403, 'LESSON_LOCKED');
    gateToday(await todayOf(userId, b, date));
    const row = { user_id: userId, node_id: node, day: null, kind: 'lesson', xp: completionXp('lesson', {}), correct: null, total: null, rescued_count: 0, local_date: date, idempotency_key: idempotencyKey };
    const inserted = await store.insertCompletion(row);
    if (inserted === 'duplicate') {
      const stored = (await store.completions(userId)).find((c) => c.node_id === node);
      return { lesson_id: l.id, xp: stored?.xp ?? 0, already: true, next_lesson_id: next, ...(await end()) };
    }
    await store.event(userId, 'academy_node_completed', { node_id: node, kind: 'lesson', xp: row.xp, accuracy: null, rescued: 0 }).catch(() => undefined);
    return { lesson_id: l.id, xp: row.xp, already: false, next_lesson_id: next, ...(await end()) };
  }


  async function examGate(userId: string, track: V3Track, level: V3Level, date: string, opts: V3Opts) {
    const [b, attempts] = await Promise.all([base(userId, date, opts), store.examAttempts(userId)]);
    const s = examState(b, attempts, track, level, date);
    if (!s.open) throw new AcademyError(403, 'EXAM_LOCKED');
    if (!s.ready) throw new AcademyError(409, 'EXAM_NOT_READY');
    return { b, attempts, s };
  }

  /** The level exam: 10 questions without their answers. */
  async function exam(userId: string, track: V3Track, level: V3Level, dateIn: unknown, lang: string, opts: V3Opts = {}) {
    const date = localDate(dateIn);
    const { s } = await examGate(userId, track, level, date, opts);
    if (s.tried_today) throw new AcademyError(409, 'EXAM_TRIED_TODAY');
    const questions: PlayQuestion[] = examKeys(userId, track, level, date).map((key) => {
      const { q, sources } = examQuestion(key)!;
      return playQuestion(q, key, lang, sources, { answers: false, seed: `${userId}:${date}` });
    });
    return { node_id: s.node_id, track, level: levelNumber(level), level_name: level, name: pick(V3_MAP.tracks[track].name, lang), questions, pass: s.pass, total: questions.length };
  }

  /** One exam answer, graded here; the reply carries the answer, why and source. */
  async function examAnswer(userId: string, body: { track: V3Track; level: V3Level; date: string; question_key: string; choice: Choice; first_try: boolean }, idempotencyKey: string, lang: string, opts: V3Opts = {}) {
    const date = localDate(body.date);
    await examGate(userId, body.track, body.level, date, opts);
    if (!examKeys(userId, body.track, body.level, date).includes(body.question_key)) throw new AcademyError(404, 'QUESTION_NOT_FOUND');
    const { q, sources } = examQuestion(body.question_key)!;
    const correct = grade(q, body.choice);
    await store.insertAnswer({ user_id: userId, node_id: examNodeId(body.track, body.level), question_key: body.question_key, product_key: null, fact_key: null, correct, first_try: body.first_try, idempotency_key: idempotencyKey, local_date: date });
    return { correct, answer: answerOf(q, lang), why: pick(q.why, lang), source: sourceLine(sources[q.source]) ?? null };
  }

  /** The attempt: scored from today's first answers; 30 XP once; the first pass issues the certificate. */
  async function examComplete(userId: string, body: { track: V3Track; level: V3Level; date: string }, idempotencyKey: string, opts: V3Opts = {}) {
    const date = localDate(body.date);
    const { track, level } = body;
    const { b, attempts } = await examGate(userId, track, level, date, opts);
    const node = examNodeId(track, level);
    const subject = CERT_SUBJECT[track];
    const certLevel = CERT_LEVEL[level];
    const certificateOf = async () => (await store.certificates(userId)).find((c) => c.subject === subject && c.level === certLevel) ?? null;
    const result = async (attempt: ExamAttemptRow, xp: number, already: boolean, certificateNew = false) => ({
      node_id: node,
      xp,
      correct: attempt.correct,
      total: attempt.total,
      pass: V3_EXAM.pass,
      passed: attempt.passed,
      already,
      subject,
      level: certLevel,
      certificate: await certificateOf(),
      certificate_new: certificateNew,
    });

    const todays = attempts.find((a) => a.node_id === node && a.local_date === date);
    if (todays) return result(todays, 0, true);
    const keys = new Set(examKeys(userId, track, level, date));
    const first = new Map<string, AnswerRow>();
    for (const a of [...(await store.answersOn(userId, node, date))].sort((x, y) => String(x.answered_at ?? '').localeCompare(String(y.answered_at ?? '')))) {
      if (keys.has(a.question_key) && !first.has(a.question_key)) first.set(a.question_key, a);
    }
    if (first.size < keys.size) throw new AcademyError(409, 'EXAM_INCOMPLETE');
    const score = lessonScore([...first.values()])!;
    const attempt: ExamAttemptRow = { node_id: node, local_date: date, correct: score.correct, total: score.total, passed: score.correct >= V3_EXAM.pass };
    if ((await store.insertExamAttempt({ ...attempt, user_id: userId, idempotency_key: idempotencyKey })) === 'duplicate') {
      const stored = (await store.examAttempts(userId)).find((a) => a.node_id === node && a.local_date === date) ?? attempt;
      return result(stored, 0, true);
    }
    let xp = 0;
    if (!b.completions.some((c: CompletionRow) => c.node_id === node)) {
      const row = { user_id: userId, node_id: node, day: null, kind: 'test', xp: completionXp('test', {}), correct: score.correct, total: score.total, rescued_count: 0, local_date: date, idempotency_key: idempotencyKey };
      if ((await store.insertCompletion(row)) === 'ok') xp = row.xp;
    }
    let certificateNew = false;
    if (attempt.passed && !(await certificateOf())) {
      certificateNew = (await store.insertCertificate({ user_id: userId, subject, level: certLevel, score: score.correct })) === 'ok';
      if (certificateNew) logger.info({ subject, level: certLevel }, 'academy.v3_certificate_issued');
    }
    return result(attempt, xp, false, certificateNew);
  }

  /** A Standard user watched the film for lesson 2 or 3: a 0 XP "video" row, once per slot a day. */
  async function film(userId: string, body: { date: string; slot: number }, idempotencyKey: string, opts: V3Opts = {}) {
    const date = localDate(body.date);
    const b = await base(userId, date, opts);
    const node = filmNode(date, body.slot);
    if (b.done.has(node)) return { slot: body.slot, already: true, today: await todayOf(userId, b, date) };
    const today = await todayOf(userId, b, date);
    if (!today.film || today.film.slot !== body.slot) throw new AcademyError(409, 'FILM_NOT_NEEDED');
    const row = { user_id: userId, node_id: node, day: null, kind: 'video', xp: 0, correct: null, total: null, rescued_count: 0, local_date: date, idempotency_key: idempotencyKey };
    const inserted = await store.insertCompletion(row);
    const after = inserted === 'duplicate' ? await base(userId, date, opts) : { ...b, completions: [...b.completions, row as CompletionRow], done: new Set([...b.done, node]) };
    return { slot: body.slot, already: inserted === 'duplicate', today: await todayOf(userId, after, date) };
  }

  return { tracks, level, lesson, complete, film, exam, examAnswer, examComplete };
}


export type V3Service = ReturnType<typeof createV3Service>;
