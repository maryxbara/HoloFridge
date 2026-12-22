/**
 * Holo Academy server logic behind /api/academy (spec 14, 25). Writes go
 * through the service role only: XP, rescues and gifts can't be forged.
 *
 * - Lessons are generated from product_facts, deterministic per user, node
 *   and local day; answers are checked by re-deriving the question.
 * - A completion pays XP once (unique user + node), read by the achievements
 *   engine as the `academy` source. A video pays its 5 only when watched to the
 *   end; one finished without watching can earn them once on a later replay.
 * - Cook missions count only rescues the client already wrote to
 *   rescue_outcomes (same idempotency keys), on that local day, as a rescue:
 *   like the Rescue mission, a product merely "used" pays no rescue XP.
 * - The gift is claimable once (user_id is the primary key).
 */
import { atlasKeys, chipOf, productView } from './atlas.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { matchCatalogName } from '../nutrition/catalog.js';
import { getOwnPlan, getUserPlan } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { AI_GIFTS, invalidateUserGift, PREMIUM_WEEK } from '../utils/featureGift.js';
import { logger } from '../utils/logger.js';
import { ACADEMY_GIFT_FEATURES, type AcademyCertLevel, type AcademyCertSubject, type AcademyGiftKey, type AcademyTrackedEvent } from './types.js';
import { ORDER_SETS, TASK_CONTENT, type PathNode } from './content/appContent.js';
import { buildFactIndex, factOf, generateLesson, isCorrect, questionFromKey, type Choice, type FactIndex, type Lesson, type Question } from './content/generate.js';
import { examFor, isPayingKey } from './content/tasks.js';

const TASK_EXAMS = TASK_CONTENT.exams;
import { commonKeys, l1, l2, L3_NUTRIENTS, type FactRow } from './content/rules.js';
import {
  addDays,
  basketDate,
  canComplete,
  canOpen,
  completionXp,
  dayState,
  lessonScore,
  nodeById,
  practiceNode,
  requiredNodes,
  updateAtlas,
  videoPaid,
  XP,
  LAST_DAY,
  type AnswerRow,
  type AtlasRow,
  type CompletionRow,
  type DayState,
} from './progress.js';

// ── store ───────────────────────────────────────────────────────────────────

export interface ProgressRow {
  user_id: string;
  days_completed: number;
  started_at?: string;
  finished_at: string | null;
  last_active_date: string | null;
}
export interface GiftRow {
  feature_key: AcademyGiftKey;
  granted_at: string;
  expires_at: string;
}
export interface RescueRow {
  idempotency_key: string;
  outcome: string;
  created_at: string;
  item_name_snapshot: string;
}
export type Inserted = 'ok' | 'duplicate';

/** One level-exam attempt per user, node and local day (academy_v2). */
export interface ExamAttemptRow {
  node_id: string;
  local_date: string;
  correct: number;
  total: number;
  passed: boolean;
}
export interface CertificateRow {
  subject: AcademyCertSubject;
  level: AcademyCertLevel;
  score: number;
  issued_at: string;
  /** HA-FR-F-000123, set by the database. */
  number: string;
}

export interface AcademyStore {
  facts(): Promise<FactRow[]>;
  fridgeCounts(): Promise<Map<string, number>>;
  names(): Promise<Map<string, Record<string, string>>>;
  inventory(userId: string): Promise<{ product_key: string | null; name: string; expiration_date: string | null }[]>;
  progress(userId: string): Promise<ProgressRow | null>;
  saveProgress(row: ProgressRow): Promise<void>;
  completions(userId: string): Promise<(CompletionRow & { idempotency_key?: string })[]>;
  insertCompletion(row: CompletionRow & { user_id: string; idempotency_key: string; correct: number | null; total: number | null; rescued_count: number }): Promise<Inserted>;
  answers(userId: string, nodeId: string): Promise<AnswerRow[]>;
  /** `local_date` is written only under academy_v2 (the column comes with its migration). */
  insertAnswer(row: { user_id: string; node_id: string; question_key: string; product_key: string | null; fact_key: string | null; correct: boolean; first_try: boolean; idempotency_key: string; local_date?: string }): Promise<Inserted>;
  /** The answers given on one local day (academy_v2 rows only). */
  answersOn(userId: string, nodeId: string, date: string): Promise<AnswerRow[]>;
  examAttempts(userId: string): Promise<ExamAttemptRow[]>;
  insertExamAttempt(row: ExamAttemptRow & { user_id: string; idempotency_key: string }): Promise<Inserted>;
  certificates(userId: string): Promise<CertificateRow[]>;
  /** The database sets `number` and `issued_at`; a second one for the same subject and level is a duplicate. */
  insertCertificate(row: { user_id: string; subject: AcademyCertSubject; level: AcademyCertLevel; score: number }): Promise<Inserted>;
  atlas(userId: string): Promise<AtlasRow[]>;
  saveAtlas(userId: string, row: AtlasRow): Promise<void>;
  gift(userId: string): Promise<GiftRow | null>;
  insertGift(row: GiftRow & { user_id: string }): Promise<Inserted>;
  rescues(userId: string, keys: string[]): Promise<RescueRow[]>;
  /** First Week's task for the node is already done on this account (spec 4.2, 25.2). */
  taskDone(userId: string, task: AutoTask): Promise<boolean>;
  /** Analytics row in user_events (spec 17); the readers outside the Academy skip academy_*. */
  event(userId: string, type: AcademyTrackedEvent, metadata: Record<string, unknown>): Promise<void>;
  hasEvent(userId: string, type: AcademyTrackedEvent): Promise<boolean>;
  /** Tester time travel: re-dates these completions of the user. */
  moveCompletions(userId: string, nodeIds: string[], toDate: string): Promise<void>;
  /** Sets a completion's XP from `from` to `to`; false when the row no longer holds `from`. */
  raiseCompletionXp(userId: string, nodeId: string, from: number, to: number): Promise<boolean>;
}

/** Unit 1 nodes that First Week already covers: fill → day 1, list → day 4, rescue → day 5. */
export const AUTO_TASKS = ['fill', 'list', 'rescue'] as const;

const RESCUE_OUTCOMES: ReadonlySet<string> = new Set(['rescued_cooked', 'rescued_frozen']);
export type AutoTask = (typeof AUTO_TASKS)[number];
export const FILL_TARGET = 5;
const isAutoTask = (task: string | undefined): task is AutoTask => (AUTO_TASKS as readonly string[]).includes(task ?? '');

const PAGE = 1000;
const isDuplicate = (error: { code?: string } | null) => error?.code === '23505';

export function supabaseStore(db: any = defaultSupabase): AcademyStore {
  const all = async <T>(table: string, columns: string, order: string, filter?: (q: any) => any): Promise<T[]> => {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = db.from(table).select(columns);
      if (filter) q = filter(q);
      const { data, error } = await q.order(order).range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < PAGE) return out;
    }
  };
  const one = async <T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> => {
    const { data, error } = await q;
    if (error) throw error;
    return data ?? null;
  };
  const insert = async (table: string, row: object): Promise<Inserted> => {
    const { error } = await db.from(table).insert(row);
    if (isDuplicate(error)) return 'duplicate';
    if (error) throw error;
    return 'ok';
  };
  return {
    facts: () => all<FactRow>('product_facts', 'product_key, fact_key, value_json, source, source_ref', 'product_key'),
    async fridgeCounts() {
      const rows = await all<{ id: string; nutrition_ref: string; user_id: string }>('inventory_items', 'id, nutrition_ref, user_id', 'id', (q) => q.like('nutrition_ref', 'catalog:%'));
      const users = new Map<string, Set<string>>();
      for (const r of rows) {
        const key = r.nutrition_ref.slice('catalog:'.length);
        (users.get(key) ?? users.set(key, new Set()).get(key)!).add(r.user_id);
      }
      return new Map([...users].map(([k, u]) => [k, u.size]));
    },
    async names() {
      const rows = await all<{ canonical_key: string; name_en: string; name_i18n: Record<string, string> | null }>('ingredient_catalog', 'canonical_key, name_en, name_i18n', 'canonical_key');
      return new Map(rows.map((r) => [r.canonical_key, { en: r.name_en, ...(r.name_i18n ?? {}) }]));
    },
    async inventory(userId) {
      const { data, error } = await db.from('inventory_items').select('name, nutrition_ref, expiration_date').eq('user_id', userId).limit(300);
      if (error) throw error;
      return ((data ?? []) as { name: string; nutrition_ref: string | null; expiration_date: string | null }[]).map((r) => ({
        name: r.name,
        product_key: r.nutrition_ref?.startsWith('catalog:') ? r.nutrition_ref.slice('catalog:'.length) : null,
        expiration_date: r.expiration_date,
      }));
    },
    progress: (userId) => one(db.from('academy_progress').select('user_id, days_completed, started_at, finished_at, last_active_date').eq('user_id', userId).maybeSingle()),
    async saveProgress(row) {
      const { error } = await db.from('academy_progress').upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
    },
    async completions(userId) {
      const { data, error } = await db
        .from('academy_node_completions')
        .select('node_id, day, kind, xp, local_date, correct, total, rescued_count, idempotency_key')
        .eq('user_id', userId)
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    insertCompletion: (row) => insert('academy_node_completions', row),
    async answers(userId, nodeId) {
      const { data, error } = await db.from('academy_answers').select('question_key, correct, first_try, answered_at').eq('user_id', userId).eq('node_id', nodeId).limit(500);
      if (error) throw error;
      return data ?? [];
    },
    insertAnswer: (row) => insert('academy_answers', row),
    async answersOn(userId, nodeId, date) {
      const { data, error } = await db
        .from('academy_answers')
        .select('question_key, correct, first_try, answered_at')
        .eq('user_id', userId)
        .eq('node_id', nodeId)
        .eq('local_date', date)
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    async examAttempts(userId) {
      const { data, error } = await db.from('academy_exam_attempts').select('node_id, local_date, correct, total, passed').eq('user_id', userId).limit(1000);
      if (error) throw error;
      return data ?? [];
    },
    insertExamAttempt: (row) => insert('academy_exam_attempts', row),
    async certificates(userId) {
      const { data, error } = await db.from('academy_certificates').select('subject, level, score, issued_at, number').eq('user_id', userId).limit(50);
      if (error) throw error;
      return data ?? [];
    },
    insertCertificate: (row) => insert('academy_certificates', row),
    async atlas(userId) {
      const { data, error } = await db.from('academy_atlas').select('product_key, facts_correct, cooked, mastered_at').eq('user_id', userId).limit(2000);
      if (error) throw error;
      return data ?? [];
    },
    async saveAtlas(userId, row) {
      const { error } = await db.from('academy_atlas').upsert({ user_id: userId, ...row }, { onConflict: 'user_id,product_key' });
      if (error) throw error;
    },
    gift: (userId) => one(db.from('academy_gifts').select('feature_key, granted_at, expires_at').eq('user_id', userId).maybeSingle()),
    insertGift: (row) => insert('academy_gifts', row),
    async rescues(userId, keys) {
      if (!keys.length) return [];
      const { data, error } = await db.from('rescue_outcomes').select('idempotency_key, outcome, created_at, item_name_snapshot').eq('user_id', userId).in('idempotency_key', keys);
      if (error) throw error;
      return data ?? [];
    },
    async taskDone(userId, task) {
      const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
        const { count: n, error } = await q;
        if (error) throw error;
        return n ?? 0;
      };
      const head = { count: 'exact', head: true } as const;
      if (task === 'fill') {
        if ((await count(db.from('user_events').select('*', head).eq('user_id', userId).eq('event_type', 'inventory_added'))) >= FILL_TARGET) return true;
        return (await count(db.from('inventory_items').select('id', head).eq('user_id', userId))) >= FILL_TARGET;
      }
      if (task === 'list') {
        const { data: lists, error } = await db.from('shopping_lists').select('id').eq('user_id', userId).limit(200);
        if (error) throw error;
        const ids = ((lists ?? []) as { id: string }[]).map((l) => l.id);
        return ids.length > 0 && (await count(db.from('shopping_list_items').select('*', head).in('shopping_list_id', ids))) >= 1;
      }
      return (await count(db.from('rescue_outcomes').select('id', head).eq('user_id', userId).in('outcome', ['rescued_cooked', 'rescued_frozen', 'used']))) >= 1;
    },
    async event(userId, type, metadata) {
      const { error } = await db.from('user_events').insert({ user_id: userId, event_type: type, occurred_at: new Date().toISOString(), metadata });
      if (error) throw error;
    },
    async hasEvent(userId, type) {
      const { count, error } = await db.from('user_events').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('event_type', type);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    async moveCompletions(userId, nodeIds, toDate) {
      if (!nodeIds.length) return;
      const { error } = await db.from('academy_node_completions').update({ local_date: toDate }).eq('user_id', userId).in('node_id', nodeIds);
      if (error) throw error;
    },
    async raiseCompletionXp(userId, nodeId, from, to) {
      const { data, error } = await db.from('academy_node_completions').update({ xp: to }).eq('user_id', userId).eq('node_id', nodeId).eq('xp', from).select('node_id');
      if (error) throw error;
      return (data ?? []).length > 0;
    },
  };
}

// ── service ─────────────────────────────────────────────────────────────────

export class AcademyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export interface AcademyDeps {
  store?: AcademyStore;
  now?: () => Date;
  plan?: (userId: string) => Promise<'free' | 'standard' | 'premium'>;
  /** The plan the user holds, never a gift: the gift's offer, claim and conversion read it. Defaults to `plan` when only that is given. */
  ownPlan?: (userId: string) => Promise<'free' | 'standard' | 'premium'>;
  /** Catalog key for a fridge item or rescue named only by text. */
  keyForName?: (name: string) => Promise<string | null>;
  aiConsent?: (userId: string) => Promise<boolean>;
}

const FACTS_TTL_MS = 60 * 60 * 1000;
// 17 Nov 2026 (Mariia): the Day 21 gift is three days of Premium, not a week.
const GIFT_DAYS = 3;
/** academy_gift_converted: Premium bought within this many days of claiming the gift. */
const CONVERT_DAYS = 14;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function createAcademyService(deps: AcademyDeps = {}) {
  const store = deps.store ?? supabaseStore();
  const now = deps.now ?? (() => new Date());
  const plan = deps.plan ?? getUserPlan;
  const ownPlan = deps.ownPlan ?? deps.plan ?? getOwnPlan;
  const aiConsent = deps.aiConsent ?? hasAiConsent;
  const keyForName = deps.keyForName ?? (async (name: string) => (await matchCatalogName(name))?.db_ref ?? null);

  /** Analytics never fail a request. */
  async function emit(userId: string, type: AcademyTrackedEvent, metadata: Record<string, unknown> = {}) {
    await store.event(userId, type, metadata).catch((err: unknown) => logger.warn({ type, err: err instanceof Error ? err.message : String(err) }, 'academy.event_failed'));
  }
  const converted = new Set<string>();
  async function noteConversion(userId: string, gift: GiftRow | null, userPlan: string) {
    if (!gift || userPlan !== 'premium' || converted.has(userId)) return;
    if (now().getTime() - Date.parse(gift.granted_at) > CONVERT_DAYS * 86_400_000) return;
    converted.add(userId);
    if (await store.hasEvent(userId, 'academy_gift_converted').catch(() => true)) return;
    await emit(userId, 'academy_gift_converted', { feature: gift.feature_key });
  }

  let cache: { at: number; index: FactIndex; names: Map<string, Record<string, string>>; atlasTotal: number; keys: string[] } | null = null;
  async function content() {
    if (cache && now().getTime() - cache.at < FACTS_TTL_MS) return cache;
    const [rows, fridges, names] = await Promise.all([store.facts(), store.fridgeCounts().catch(() => new Map<string, number>()), store.names().catch(() => new Map())]);
    const index = buildFactIndex(rows, commonKeys(fridges));
    const keys = atlasKeys(index);
    cache = { at: now().getTime(), index, names, atlasTotal: keys.length, keys };
    return cache;
  }

  /** The client's local day, within a day of the server clock (every time zone fits). */
  function localDate(date: unknown): string {
    if (typeof date !== 'string' || !DATE_RE.test(date)) throw new AcademyError(400, 'INVALID_DATE');
    const utc = now().toISOString().slice(0, 10);
    if (date < addDays(utc, -1) || date > addDays(utc, 1)) throw new AcademyError(400, 'INVALID_DATE');
    return date;
  }

  async function userInventory(userId: string): Promise<string[]> {
    const items = await store.inventory(userId).catch(() => []);
    const sorted = [...items].sort((a, b) => String(a.expiration_date ?? '9999').localeCompare(String(b.expiration_date ?? '9999')));
    const keys: string[] = [];
    for (const i of sorted) {
      const key = i.product_key ?? (await keyForName(i.name).catch(() => null));
      if (key && !keys.includes(key)) keys.push(key);
    }
    return keys;
  }

  function resolveNode(nodeId: string, date: string): PathNode {
    const path = nodeById(nodeId);
    if (path) return path;
    const practice = practiceNode(nodeId);
    if (practice) {
      if (practice.date !== date) throw new AcademyError(400, 'NODE_DATE_MISMATCH');
      return practice;
    }
    if (basketDate(nodeId)) throw new AcademyError(403, 'FEATURE_DISABLED');
    throw new AcademyError(404, 'NODE_NOT_FOUND');
  }

  async function requirePremiumFor(node: PathNode, userId: string) {
    if (node.kind === 'practice') {
      if ((await plan(userId)) !== 'premium') throw new AcademyError(403, 'PREMIUM_REQUIRED');
    }
  }

  async function states(userId: string, today: string) {
    const completions = await store.completions(userId);
    return { completions, state: dayState(completions, today) };
  }

  /** academy_v2: certificates and, per level exam, its last attempt and whether today's try is used. */
  async function v2State(userId: string, today: string) {
    const [certificates, attempts] = await Promise.all([store.certificates(userId), store.examAttempts(userId)]);
    const exams = TASK_EXAMS.map((e) => {
      const mine = attempts.filter((a) => a.node_id === e.node).sort((a, b) => a.local_date.localeCompare(b.local_date));
      const last = mine[mine.length - 1] ?? null;
      return {
        node_id: e.node,
        subject: e.subject,
        level: e.level,
        questions: e.questions,
        pass: e.pass,
        passed: mine.some((a) => a.passed),
        tried_today: mine.some((a) => a.local_date === today),
        last: last ? { local_date: last.local_date, correct: last.correct, total: last.total, passed: last.passed } : null,
      };
    });
    return { certificates, exams };
  }

  async function state(userId: string, dateIn: unknown, opts: { v2?: boolean } = {}) {
    const today = localDate(dateIn);
    const [{ completions, state }, progress, atlas, gift, userPlan, c] = await Promise.all([
      states(userId, today),
      store.progress(userId),
      store.atlas(userId),
      store.gift(userId),
      plan(userId),
      content(),
    ]);
    const heldPlan = userPlan === 'premium' && gift ? await ownPlan(userId) : userPlan;
    await noteConversion(userId, gift, heldPlan);
    return {
      progress: {
        days_completed: state.days_completed,
        started_at: progress?.started_at ?? null,
        finished_at: progress?.finished_at ?? null,
      },
      today: state,
      completions: completions.map(({ idempotency_key: _k, ...c }) => c),
      xp: completions.reduce((s, r) => s + (r.xp ?? 0), 0),
      atlas: { learned: atlas.filter((a) => a.mastered_at).length, total: c.atlasTotal, cards: atlas },
      gift: gift ? { ...gift, active: new Date(gift.expires_at) > now() } : null,
      gift_available: state.finished && !gift && heldPlan !== 'premium',
      plan: userPlan,
      ...(opts.v2 ? { v2: await v2State(userId, today) } : {}),
    };
  }

  async function lesson(userId: string, nodeId: string, dateIn: unknown, lang: string, opts: { v2?: boolean } = {}): Promise<{ lesson: Lesson; names: Record<string, string> }> {
    const date = localDate(dateIn);
    const node = resolveNode(nodeId, date);
    await requirePremiumFor(node, userId);
    if (node.kind !== 'practice') {
      const { state } = await states(userId, date);
      if (!canOpen(node, state)) throw new AcademyError(403, 'NODE_LOCKED');
    }
    const [c, inventory] = await Promise.all([content(), userInventory(userId)]);
    const result = generateLesson({ node, userId, date, index: c.index, inventory, v2: opts.v2 });
    return { lesson: result, names: namesFor(result.questions, c.names, lang) };
  }

  async function answer(userId: string, body: { node_id: string; date: string; question_key: string; choice: Choice; first_try: boolean }, idempotencyKey: string, opts: { v2?: boolean } = {}) {
    const date = localDate(body.date);
    const node = resolveNode(body.node_id, date);
    await requirePremiumFor(node, userId);
    const c = await content();
    const q = questionFromKey(body.question_key, node, c.index, ORDER_SETS, { v2: opts.v2 });
    if (!q) throw new AcademyError(404, 'QUESTION_NOT_FOUND');
    const correct = isCorrect(q, body.choice);
    const fact = factOf(q);
    const inserted = await store.insertAnswer({
      user_id: userId,
      node_id: node.id,
      question_key: q.key,
      product_key: fact?.product_key ?? null,
      fact_key: fact?.fact_key ?? null,
      correct,
      first_try: body.first_try,
      idempotency_key: idempotencyKey,
      ...(opts.v2 ? { local_date: date } : {}),
    });
    let newCard: string | null = null;
    if (inserted === 'ok' && correct && fact) {
      const rows = await store.atlas(userId);
      const { row, newCard: made } = updateAtlas(rows.find((r) => r.product_key === fact.product_key) ?? null, fact.product_key, { fact: fact.fact_key }, now().toISOString());
      await store.saveAtlas(userId, row);
      if (made) newCard = fact.product_key;
    }
    if (newCard) await emit(userId, 'academy_atlas_card_earned', { product_id: newCard });
    return { correct, answer: q.answer, new_card: newCard };
  }

  async function complete(userId: string, body: { node_id: string; date: string; rescue_keys?: string[]; auto?: true; watched?: true }, idempotencyKey: string, opts: { v2?: boolean } = {}) {
    const date = localDate(body.date);
    const node = resolveNode(body.node_id, date);
    await requirePremiumFor(node, userId);
    if (opts.v2 && node.kind === 'test' && examFor(node.id)) return completeExam(userId, node, date, idempotencyKey);
    const { completions, state } = await states(userId, date);
    const existing = completions.find((c) => c.node_id === node.id);
    if (existing) {
      if (node.kind === 'video' && body.watched && !videoPaid(existing.xp)) {
        const xp = existing.xp + XP.video;
        // The compare-and-set on the old XP pays it once, however many replays race.
        if (await store.raiseCompletionXp(userId, node.id, existing.xp, xp)) {
          const row = { ...existing, xp };
          return { ...completionResult(row, completions.map((c) => (c.node_id === node.id ? row : c)), date), already: true };
        }
      }
      return { ...completionResult(existing, completions, date), already: true };
    }
    if (node.kind !== 'practice' && !canComplete(node, state)) throw new AcademyError(403, 'NODE_LOCKED');
    // "Already done" (spec 4.2): a First Week task counts only once the server sees it; Fill has no other way to finish.
    if (body.auto && !isAutoTask(node.task)) throw new AcademyError(400, 'INVALID_AUTO');
    if ((body.auto || node.task === 'fill') && isAutoTask(node.task) && !(await store.taskDone(userId, node.task).catch(() => false))) {
      throw new AcademyError(409, 'TASK_NOT_DONE');
    }
    if (node.kind === 'practice' && completions.filter((c) => c.kind === 'practice' && c.local_date === date).length >= XP.practicePerDay) {
      throw new AcademyError(429, 'PRACTICE_LIMIT');
    }

    // v2 tasks never count: the score, and so the XP, are what the L1–L7 answers alone give.
    const score = node.kind === 'lesson' || node.kind === 'test' || node.kind === 'practice' ? lessonScore((await store.answers(userId, node.id)).filter((a) => isPayingKey(a.question_key))) : null;

    let rescued: RescueRow[] = [];
    if (node.kind === 'cook' && body.rescue_keys?.length) {
      const keys = [...new Set(body.rescue_keys)].slice(0, 20);
      rescued = (await store.rescues(userId, keys)).filter((r) => RESCUE_OUTCOMES.has(r.outcome) && sameLocalDay(r.created_at, date));
    }

    const done = new Set([...completions.map((c) => c.node_id), node.id]);
    const finishesPath = node.day === LAST_DAY && !state.finished && requiredNodes(LAST_DAY).every((n) => done.has(n.id)) && state.days_completed === LAST_DAY - 1;
    const xp = completionXp(node.kind, { firstTryCorrect: score?.correct, rescued: rescued.length, finishesPath, watched: body.watched });
    const row = {
      user_id: userId,
      node_id: node.id,
      day: node.day >= 1 ? node.day : null,
      kind: node.kind,
      xp,
      correct: score?.correct ?? null,
      total: score?.total ?? null,
      rescued_count: rescued.length,
      local_date: date,
      idempotency_key: idempotencyKey,
    };
    const inserted = await store.insertCompletion(row);
    const all = inserted === 'ok' ? [...completions, row] : await store.completions(userId);
    if (inserted === 'duplicate') {
      const stored = all.find((c) => c.node_id === node.id);
      return { ...completionResult(stored ?? row, all, date), already: true };
    }

    const after = dayState(all, date);
    await store.saveProgress({
      user_id: userId,
      days_completed: after.days_completed,
      finished_at: after.finished ? now().toISOString() : null,
      last_active_date: date,
    });

    const newCards: string[] = [];
    if (rescued.length) {
      const rows = await store.atlas(userId);
      for (const r of rescued) {
        const key = await keyForName(r.item_name_snapshot).catch(() => null);
        if (!key) continue;
        const { row: a, newCard } = updateAtlas(rows.find((x) => x.product_key === key) ?? null, key, { cooked: true }, now().toISOString());
        await store.saveAtlas(userId, a);
        if (newCard) newCards.push(key);
      }
    }
    await emit(userId, 'academy_node_completed', {
      node_id: node.id,
      kind: node.kind,
      xp,
      accuracy: score && score.total ? Math.round((score.correct / score.total) * 100) / 100 : null,
      rescued: rescued.length,
      ...(body.auto ? { auto: true } : {}),
    });
    for (const key of newCards) await emit(userId, 'academy_atlas_card_earned', { product_id: key });
    if (finishesPath) await emit(userId, 'academy_day21_finished', {});
    return { ...completionResult(row, all, date), already: false, new_cards: newCards };
  }

  function completionResult(row: CompletionRow, all: readonly CompletionRow[], date: string) {
    const s: DayState = dayState(all, date);
    return { node_id: row.node_id, xp: row.xp, correct: row.correct ?? null, total: row.total ?? null, rescued_count: row.rescued_count ?? 0, today: s };
  }

  /**
   * The level exam (academy_v2): one attempt per local day, scored from that
   * day's first answers to its first `questions` questions. The first attempt,
   * passed or not, pays the unit test's 30 XP once, as before; the first pass
   * issues the certificate once.
   */
  async function completeExam(userId: string, node: PathNode, date: string, idempotencyKey: string) {
    const exam = examFor(node.id)!;
    const { completions, state } = await states(userId, date);
    const existing = completions.find((c) => c.node_id === node.id) ?? null;
    if (!existing && !canComplete(node, state)) throw new AcademyError(403, 'NODE_LOCKED');
    const subject = exam.subject as AcademyCertSubject;
    const level = exam.level as AcademyCertLevel;
    const certificateOf = async () => (await store.certificates(userId)).find((c) => c.subject === subject && c.level === level) ?? null;
    const result = async (attempt: ExamAttemptRow, xp: number, all: readonly CompletionRow[], already: boolean, certificateNew = false) => ({
      node_id: node.id,
      xp,
      correct: attempt.correct,
      total: attempt.total,
      rescued_count: 0,
      today: dayState(all, date),
      already,
      new_cards: [] as string[],
      exam: { local_date: attempt.local_date, correct: attempt.correct, total: attempt.total, pass: exam.pass, passed: attempt.passed },
      certificate: await certificateOf(),
      certificate_new: certificateNew,
    });

    const todays = (await store.examAttempts(userId)).find((a) => a.node_id === node.id && a.local_date === date);
    if (todays) return result(todays, 0, completions, true);

    const first = new Map<string, AnswerRow>();
    for (const a of [...(await store.answersOn(userId, node.id, date))].sort((x, y) => String(x.answered_at ?? '').localeCompare(String(y.answered_at ?? '')))) {
      if (!first.has(a.question_key) && first.size < exam.questions) first.set(a.question_key, a);
    }
    if (first.size < exam.questions) throw new AcademyError(409, 'EXAM_INCOMPLETE');
    const correct = [...first.values()].filter((a) => a.first_try && a.correct).length;
    const attempt: ExamAttemptRow = { node_id: node.id, local_date: date, correct, total: first.size, passed: correct >= exam.pass };
    if ((await store.insertExamAttempt({ ...attempt, user_id: userId, idempotency_key: idempotencyKey })) === 'duplicate') {
      const stored = (await store.examAttempts(userId)).find((a) => a.node_id === node.id && a.local_date === date) ?? attempt;
      return result(stored, 0, completions, true);
    }

    let xp = 0;
    let all: readonly CompletionRow[] = completions;
    if (!existing) {
      const row = { user_id: userId, node_id: node.id, day: node.day >= 1 ? node.day : null, kind: node.kind, xp: completionXp('test', {}), correct, total: first.size, rescued_count: 0, local_date: date, idempotency_key: idempotencyKey };
      if ((await store.insertCompletion(row)) === 'ok') {
        xp = row.xp;
        all = [...completions, row];
        const after = dayState(all, date);
        await store.saveProgress({ user_id: userId, days_completed: after.days_completed, finished_at: after.finished ? now().toISOString() : null, last_active_date: date });
        await emit(userId, 'academy_node_completed', { node_id: node.id, kind: node.kind, xp, accuracy: Math.round((correct / first.size) * 100) / 100, rescued: 0 });
      } else {
        all = await store.completions(userId);
      }
    }

    let certificateNew = false;
    if (attempt.passed && !(await certificateOf())) {
      certificateNew = (await store.insertCertificate({ user_id: userId, subject, level, score: correct })) === 'ok';
      if (certificateNew) logger.info({ subject, level }, 'academy.certificate_issued');
    }
    return result(attempt, xp, all, false, certificateNew);
  }

  async function certificates(userId: string) {
    return { certificates: await store.certificates(userId) };
  }

  async function claimGift(userId: string, featureKey: string) {
    // The Premium week is the gift offered now; a single feature stays claimable for an older app.
    if (featureKey !== PREMIUM_WEEK && !(ACADEMY_GIFT_FEATURES as readonly string[]).includes(featureKey)) throw new AcademyError(400, 'INVALID_FEATURE');
    const userPlan = await ownPlan(userId);
    if (userPlan === 'premium') throw new AcademyError(409, 'ALREADY_PREMIUM');
    const today = now().toISOString().slice(0, 10);
    const { state } = await states(userId, today);
    if (!state.finished) throw new AcademyError(403, 'PATH_NOT_FINISHED');
    const existing = await store.gift(userId);
    if (existing) throw new AcademyError(409, 'GIFT_ALREADY_CLAIMED');
    if (AI_GIFTS.includes(featureKey) && !(await aiConsent(userId))) throw new AcademyError(403, 'AI_CONSENT_REQUIRED');
    const granted = now();
    const row = { user_id: userId, feature_key: featureKey as AcademyGiftKey, granted_at: granted.toISOString(), expires_at: new Date(granted.getTime() + GIFT_DAYS * 86_400_000).toISOString() };
    if ((await store.insertGift(row)) === 'duplicate') throw new AcademyError(409, 'GIFT_ALREADY_CLAIMED');
    invalidateUserGift(userId);
    logger.info({ feature: featureKey }, 'academy.gift_claimed');
    await emit(userId, 'academy_gift_claimed', { feature: featureKey });
    return { feature_key: row.feature_key, granted_at: row.granted_at, expires_at: row.expires_at };
  }

  /**
   * Tester time travel (the route checks ACADEMY_TESTER_IDS): what was done
   * today counts as done yesterday, so the next day opens now. A repeat finds
   * nothing dated today and changes nothing, so one tap never skips two days.
   */
  async function testerNextDay(userId: string, dateIn: unknown) {
    const date = localDate(dateIn);
    const today = (await store.completions(userId)).filter((c) => c.local_date >= date).map((c) => c.node_id);
    await store.moveCompletions(userId, today, addDays(date, -1));
    const { state: s } = await states(userId, date);
    logger.info({ moved: today.length }, 'academy.tester_next_day');
    return { moved: today.length, today: s };
  }

  const nameIn = (names: Map<string, Record<string, string>>, key: string, lang: string) => names.get(key)?.[lang] || names.get(key)?.en || key;

  /** Screen 03: every Atlas product with its chip; names only for learned cards, the rest stay "?". */
  async function atlasList(userId: string, lang: string) {
    const c = await content();
    const mine = new Map((await store.atlas(userId)).map((a) => [a.product_key, a]));
    const products = c.keys.map((key, i) => {
      const learned = Boolean(mine.get(key)?.mastered_at);
      return { product_key: key, number: i + 1, chip: chipOf(c.index.facts.get(key)), learned, name: learned ? nameIn(c.names, key, lang) : null };
    });
    return { total: products.length, learned: products.filter((p) => p.learned).length, products };
  }

  /** Screen 04: a learned card with its sourced sections. */
  async function product(userId: string, productKey: string, lang: string) {
    const c = await content();
    const view = productView(c.index, c.keys, productKey);
    if (!view) throw new AcademyError(404, 'PRODUCT_NOT_FOUND');
    const row = (await store.atlas(userId)).find((a) => a.product_key === productKey);
    if (!row?.mastered_at) throw new AcademyError(403, 'CARD_LOCKED');
    return { ...view, name: nameIn(c.names, productKey, lang), learned: true, mastered_at: row.mastered_at, facts_correct: row.facts_correct, cooked: row.cooked };
  }

  /** Catalog keys for fridge items and recipe ingredients, so a mission lists what is at home. */
  async function match(names: readonly string[]): Promise<(string | null)[]> {
    return Promise.all(names.map((n) => keyForName(n).catch(() => null)));
  }

  return { state, lesson, answer, complete, certificates, claimGift, match, atlas: atlasList, product, testerNextDay, resetCache: () => (cache = null) };
}

export type AcademyService = ReturnType<typeof createAcademyService>;

/** A product counts towards the Atlas size when it has data for at least 3 facts (spec 9.5). */
export function atlasTotal(index: FactIndex): number {
  return atlasKeys(index).length;
}

function namesFor(questions: readonly Question[], names: Map<string, Record<string, string>>, lang: string): Record<string, string> {
  const keys = new Set<string>();
  for (const q of questions) {
    if (q.template === 'L1' || q.template === 'L2') keys.add(q.product_key);
    if (q.template === 'L3') q.products.forEach((p) => keys.add(p.product_key));
  }
  const out: Record<string, string> = {};
  for (const k of keys) {
    const n = names.get(k);
    out[k] = n?.[lang] || n?.en || k;
  }
  return out;
}

/** A rescue counts for a mission on the mission's local day, give or take the time zone. */
function sameLocalDay(createdAt: string, date: string): boolean {
  const day = createdAt.slice(0, 10);
  return day >= addDays(date, -1) && day <= addDays(date, 1);
}
