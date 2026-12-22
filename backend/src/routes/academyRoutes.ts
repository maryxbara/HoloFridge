/**
 * Holo Academy (spec 14, 25):
 *
 *   GET  /api/academy/access                         → { academy, gift, v2, preview? }  (never 503; the app gates on it)
 *   GET  /api/academy/state?date=YYYY-MM-DD          → progress, today, completions, Atlas, gift
 *   GET  /api/academy/lesson/:nodeId?date=&lang=     → { lesson, names }      same lesson all day
 *   POST /api/academy/answer    { node_id, date, question_key, choice, first_try }   Idempotency-Key
 *   POST /api/academy/complete  { node_id, date, rescue_keys?, auto? }                Idempotency-Key
 *   POST /api/academy/gift      { feature_key }                                       Idempotency-Key
 *   POST /api/academy/tester/next-day  { date }      testers only                    Idempotency-Key
 *   GET  /api/academy/certificates                   → { certificates }       academy_v2 only
 *   GET  /api/academy/streak                         → { days }               academy_v2 only (active free action streak, read only)
 *
 * V3, the game after day 21 (src/academy/v3.ts), academy_v2 only:
 *
 *   GET  /api/academy/v3/tracks?date=&lang=                 → the track picker
 *   GET  /api/academy/v3/level/:track/:level?date=&lang=    → a level's unit map and its exam
 *   GET  /api/academy/v3/lesson/:id?date=&lang=             → one lesson, answers included
 *   POST /api/academy/v3/complete      { lesson_id, date }                                       Idempotency-Key
 *   POST /api/academy/v3/film          { date, slot }   the film before a lesson (Free: each; Standard: 4–6)  Idempotency-Key
 *   GET  /api/academy/v3/exam/:track/:level?date=&lang=     → today's 10 questions, no answers
 *   POST /api/academy/v3/exam/answer   { track, level, date, question_key, choice, first_try }  Idempotency-Key
 *   POST /api/academy/v3/exam/complete { track, level, date }                                   Idempotency-Key
 *
 * Everything but /access is behind `academy_v1` (the gift also behind
 * `academy_gift_v1`). User ids in ACADEMY_TESTER_IDS pass both gates while the
 * flags stay off, so the Academy can be tried on one account.
 *
 * `academy_v2` (new task types, the level exam, certificates, V3) is read per
 * request and counts as on only when its row says so; ACADEMY_TESTER_IDS pass
 * it while the row is off.
 * Local runs only: ACADEMY_V2_FORCE=1 turns it on without touching the row,
 * and is ignored whenever NODE_ENV is production. It also adds `preview: true`
 * to /access, which shows the app's seeded v2 preview list.
 */
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { commitIdempotent, idempotent, type IdempotencyDeps, type IdempotentRequest } from '../actions/idempotency.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { AcademyError, createAcademyService, supabaseStore, type AcademyService } from '../academy/service.js';
import { ACADEMY_V2_FLAG } from '../academy/types.js';
import { createV3Service, filmsInStorage, type V3Service } from '../academy/v3.js';
import { V3_LEVELS, V3_TRACKS } from '../academy/content/v3/schema.js';
import { createKnowledgeService, KnowledgeError, supabaseKnowledgeStore } from '../academy/knowledge.js';
import { createCollectionCookService, CollectionCookError, supabaseCollectionCookStore } from '../academy/collectionCook.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const nodeId = z.string().min(3).max(64);
const answerSchema = z.object({
  node_id: nodeId,
  date,
  question_key: z.string().min(3).max(160),
  choice: z.union([z.string().max(80), z.array(z.string().max(80)).max(8)]),
  first_try: z.boolean(),
});
const completeSchema = z.object({ node_id: nodeId, date, rescue_keys: z.array(z.string().min(8).max(128)).max(20).optional(), auto: z.literal(true).optional(), watched: z.literal(true).optional() });
const giftSchema = z.object({ feature_key: z.string().min(3).max(64) });
const testerDaySchema = z.object({ date });
const matchSchema = z.object({ names: z.array(z.string().min(1).max(120)).min(1).max(40) });
const v3Track = z.enum(V3_TRACKS);
const v3Level = z.enum(V3_LEVELS);
const v3CompleteSchema = z.object({ lesson_id: z.string().regex(/^[a-z]{2}\d-\d{1,2}-\d$/), date });
const v3PlanQuery = z.enum(['free', 'standard', 'premium']);
const v3FilmSchema = z.object({ date, slot: z.number().int().min(0).max(5) }); // 2 Dec 2026: Free slot 0, Standard slots 3–5
const v3ExamSchema = z.object({ track: v3Track, level: v3Level, date });
const collectionCookedSchema = z.object({ recipeId: z.string().uuid(), date });
const knowledgeFinalSchema = z.object({ section: z.string().regex(/^[a-z_]{3,40}$/), correct: z.number().int().min(0).max(10), total: z.number().int().min(1).max(10), date });
const knowledgeCompleteSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,80}$/), correct: z.number().int().min(0).max(20), date });
const v3AnswerSchema = v3ExamSchema.extend({ question_key: z.string().min(3).max(64), choice: answerSchema.shape.choice, first_try: z.boolean() });

export function testerIds(): string[] {
  return (process.env.ACADEMY_TESTER_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function academyV2Forced(): boolean {
  return process.env.ACADEMY_V2_FORCE === '1' && process.env.NODE_ENV !== 'production';
}

export interface AcademyRouteDeps extends IdempotencyDeps {
  service?: AcademyService;
  v3?: V3Service;
  /** Flag reader; defaults to feature_flags (a missing row counts as on, as everywhere). */
  flag?: (key: string) => Promise<boolean>;
  /** The active free action streak in days; defaults to the achievements metric. */
  streak?: (userId: string) => Promise<number>;
}

export function createAcademyRoutes(deps: AcademyRouteDeps = {}) {
  const router = Router();
  const service = deps.service ?? createAcademyService();
  const v3 = deps.v3 ?? createV3Service({ store: supabaseStore(), films: filmsInStorage(defaultSupabase) });
  const flag =
    deps.flag ??
    (async (key: string) => {
      const { data } = await (deps.supabase ?? defaultSupabase).from('feature_flags').select('enabled').eq('key', key).maybeSingle();
      return data?.enabled !== false;
    });
  const isTester = (req: AuthRequest) => Boolean(req.user?.id && testerIds().includes(req.user.id));
  const strictFlag =
    deps.flag ??
    (async (key: string) => {
      const { data } = await (deps.supabase ?? defaultSupabase).from('feature_flags').select('enabled').eq('key', key).maybeSingle();
      return data?.enabled === true;
    });
  const v2 = async (req: AuthRequest) => academyV2Forced() || isTester(req) || strictFlag(ACADEMY_V2_FLAG).catch(() => false);
  if (academyV2Forced()) logger.warn('academy_v2 forced on by ACADEMY_V2_FORCE (local only)');

  const gate = (key: string) => {
    const viaFlag = deps.flag
      ? async (_req: AuthRequest, res: Response, next: NextFunction) =>
          (await flag(key)) ? next() : res.status(503).json({ success: false, code: 'FEATURE_DISABLED', message: 'This feature is temporarily unavailable. Please try again later.' })
      : requireFeatureFlag(key);
    return (req: AuthRequest, res: Response, next: NextFunction) => (isTester(req) ? next() : viaFlag(req, res, next));
  };

  const fail = (res: Response, err: unknown) => {
    if (err instanceof AcademyError) return res.status(err.status).json({ success: false, code: err.code });
    logger.error({ err: (err as Error)?.name, code: (err as { code?: string })?.code }, 'academy request failed');
    return res.status(500).json({ success: false, code: 'ACADEMY_FAILED' });
  };

  router.get('/access', async (req: AuthRequest, res: Response) => {
    const tester = isTester(req);
    const [academy, gift, isV2] = await Promise.all([flag('academy_v1').catch(() => false), flag('academy_gift_v1').catch(() => false), v2(req)]);
    res.setHeader('Cache-Control', 'no-store');
    const open = tester || academy;
    return res.json({ success: true, data: { academy: open, gift: tester || (academy && gift), v2: open && isV2, ...(open && academyV2Forced() ? { preview: true } : {}) } });
  });

  router.use(gate('academy_v1'));

  router.get('/state', async (req: AuthRequest, res: Response) => {
    try {
      return res.json({ success: true, data: await service.state(req.user!.id, req.query.date, { v2: await v2(req) }) });
    } catch (err) {
      return fail(res, err);
    }
  });

  router.get('/lesson/:nodeId', async (req: AuthRequest, res: Response) => {
    const raw = typeof req.query.lang === 'string' && /^[a-z]{2}$/.test(req.query.lang) ? req.query.lang : 'en';
    // The catalog keeps Ukrainian under the app code 'ua'.
    const lang = raw === 'uk' ? 'ua' : raw;
    try {
      return res.json({ success: true, data: await service.lesson(req.user!.id, String(req.params.nodeId), req.query.date, lang, { v2: await v2(req) }) });
    } catch (err) {
      return fail(res, err);
    }
  });

  const langOf = (req: AuthRequest) => {
    const raw = typeof req.query.lang === 'string' && /^[a-z]{2}$/.test(req.query.lang) ? req.query.lang : 'en';
    return raw === 'uk' ? 'ua' : raw;
  };

  router.get('/atlas', async (req: AuthRequest, res: Response) => {
    try {
      return res.json({ success: true, data: await service.atlas(req.user!.id, langOf(req)) });
    } catch (err) {
      return fail(res, err);
    }
  });

  router.get('/product/:key', async (req: AuthRequest, res: Response) => {
    const key = String(req.params.key);
    if (!/^[a-z0-9_]{2,64}$/.test(key)) return res.status(400).json({ success: false, code: 'INVALID_PRODUCT' });
    try {
      return res.json({ success: true, data: await service.product(req.user!.id, key, langOf(req)) });
    } catch (err) {
      return fail(res, err);
    }
  });

  /** Read-only, so no Idempotency-Key: names in, catalog keys (or null) out, in the same order. */
  router.post('/match', async (req: AuthRequest, res: Response) => {
    const parsed = matchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      return res.json({ success: true, data: { keys: await service.match(parsed.data.names) } });
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/answer', idempotent('academy_answer', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = answerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await service.answer(req.user!.id, parsed.data, req.idempotency!.key, { v2: await v2(req) });
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/complete', idempotent('academy_complete', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = completeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await service.complete(req.user!.id, parsed.data, req.idempotency!.key, { v2: await v2(req) });
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  router.get('/certificates', async (req: AuthRequest, res: Response) => {
    if (!(await v2(req))) return res.status(503).json({ success: false, code: 'FEATURE_DISABLED' });
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: await service.certificates(req.user!.id) });
    } catch (err) {
      return fail(res, err);
    }
  });

  router.get('/streak', async (req: AuthRequest, res: Response) => {
    if (!(await v2(req))) return res.status(503).json({ success: false, code: 'FEATURE_DISABLED' });
    try {
      const read = deps.streak ?? (async (id: string) => (await import('../services/achievementService.js')).activeFreeActionStreak(id));
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: { days: await read(req.user!.id) } });
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/gift', gate('academy_gift_v1'), idempotent('academy_gift', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = giftSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await service.claimGift(req.user!.id, parsed.data.feature_key);
      return commitIdempotent(req, res, 201, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  // ── V3 ────────────────────────────────────────────────────────────────────
  const v3Only = async (req: AuthRequest, res: Response, next: NextFunction) => ((await v2(req)) ? next() : res.status(503).json({ success: false, code: 'FEATURE_DISABLED' }));
  /**
   * `open`: V3 runs alongside the 21 days from day 1 (16 Nov, Mariia: one glass switch, Challenge and Academy),
   * so everyone with academy_v2 has it; `levels`: testers open every shipped level.
   */
  const v3Opts = (req: AuthRequest) => ({ open: true, levels: isTester(req) });
  /** Reads only: ACADEMY_V2_FORCE lets the local Preview ask as another plan (?as=free|standard|premium) and open any lesson (?peek=1). */
  const v3ReadOpts = (req: AuthRequest) => {
    const as = v3PlanQuery.safeParse(req.query.as);
    if (!academyV2Forced()) return v3Opts(req);
    return { ...v3Opts(req), ...(as.success ? { plan: as.data } : {}), ...(req.query.peek === '1' ? { peek: true } : {}) };
  };
  const read = (run: (req: AuthRequest) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: await run(req) });
    } catch (err) {
      return fail(res, err);
    }
  };
  const pair = (req: AuthRequest) => {
    const track = v3Track.safeParse(req.params.track);
    const level = v3Level.safeParse(req.params.level);
    if (!track.success || !level.success) throw new AcademyError(404, 'LEVEL_NOT_FOUND');
    return { track: track.data, level: level.data };
  };

  router.get('/v3/tracks', v3Only, read((req) => v3.tracks(req.user!.id, req.query.date, langOf(req), v3ReadOpts(req))));
  router.get('/v3/level/:track/:level', v3Only, read((req) => { const p = pair(req); return v3.level(req.user!.id, p.track, p.level, req.query.date, langOf(req), v3ReadOpts(req)); }));
  router.get('/v3/lesson/:id', v3Only, read((req) => v3.lesson(req.user!.id, String(req.params.id), req.query.date, langOf(req), v3ReadOpts(req))));
  router.get('/v3/exam/:track/:level', v3Only, read((req) => { const p = pair(req); return v3.exam(req.user!.id, p.track, p.level, req.query.date, langOf(req), v3Opts(req)); }));

  router.post('/v3/complete', v3Only, idempotent('academy_v3_complete', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = v3CompleteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await v3.complete(req.user!.id, parsed.data, req.idempotency!.key, v3Opts(req));
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/v3/film', v3Only, idempotent('academy_v3_film', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = v3FilmSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await v3.film(req.user!.id, parsed.data, req.idempotency!.key, v3Opts(req));
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/v3/exam/answer', v3Only, idempotent('academy_v3_answer', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = v3AnswerSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await v3.examAnswer(req.user!.id, parsed.data, req.idempotency!.key, langOf(req), v3Opts(req));
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  router.post('/v3/exam/complete', v3Only, idempotent('academy_v3_exam', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = v3ExamSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await v3.examComplete(req.user!.id, parsed.data, req.idempotency!.key, v3Opts(req));
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  /** Knowledge games (24 Nov 2026): a card's game pays XP once; the list of finished cards. */
  const knowledge = createKnowledgeService(supabaseKnowledgeStore(deps.supabase ?? defaultSupabase));
  router.get('/knowledge/done', async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: await knowledge.done(req.user!.id) });
    } catch (err) {
      return fail(res, err);
    }
  });
  router.post('/knowledge/complete', idempotent('academy_knowledge_complete', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = knowledgeCompleteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await knowledge.complete(req.user!.id, parsed.data, req.idempotency!.key);
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      if (err instanceof KnowledgeError) return res.status(err.status).json({ success: false, code: err.code });
      return fail(res, err);
    }
  });

  /** A course's final test (25 Nov 2026): eight of ten right pays FINAL.xp once. */
  router.post('/knowledge/final', idempotent('academy_knowledge_final', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = knowledgeFinalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await knowledge.final(req.user!.id, parsed.data, req.idempotency!.key);
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      if (err instanceof KnowledgeError) return res.status(err.status).json({ success: false, code: err.code });
      return fail(res, err);
    }
  });

  /** Collections (24 Nov 2026): cooking a collection recipe to the end pays XP once, by its level. */
  const collectionCook = createCollectionCookService(supabaseCollectionCookStore(deps.supabase ?? defaultSupabase));
  router.get('/collection/cooked', async (req: AuthRequest, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, data: await collectionCook.done(req.user!.id) });
    } catch (err) {
      return fail(res, err);
    }
  });
  router.post('/collection/cooked', idempotent('academy_collection_cooked', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = collectionCookedSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await collectionCook.cooked(req.user!.id, parsed.data, req.idempotency!.key);
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      if (err instanceof CollectionCookError) return res.status(err.status).json({ success: false, code: err.code });
      return fail(res, err);
    }
  });

  /** Testers only (ACADEMY_TESTER_IDS): open the next path day now, to walk all 21 in one session. */
  const testerOnly = (req: AuthRequest, res: Response, next: NextFunction) => (isTester(req) ? next() : res.status(403).json({ success: false, code: 'NOT_TESTER' }));
  router.post('/tester/next-day', testerOnly, idempotent('academy_tester_day', deps), async (req: IdempotentRequest, res: Response) => {
    const parsed = testerDaySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    try {
      const data = await service.testerNextDay(req.user!.id, parsed.data.date);
      return commitIdempotent(req, res, 200, { success: true, data }, deps);
    } catch (err) {
      return fail(res, err);
    }
  });

  return router;
}

export const academyRoutes = createAcademyRoutes();
