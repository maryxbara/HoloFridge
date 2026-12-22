/**
 * Lesson generators for L1, L2, L3 and L7 (spec 7, decisions 1 and 10).
 * Deterministic: the seed is user_id + node_id + local date, so a reopen on the
 * same day shows the same lesson, and the server can re-derive a question to
 * check an answer. Every question carries its source line. A product without
 * a valid fact gives no question; a lesson may come out shorter than asked.
 */
import { photoKey } from './productPhotos.js';
import { createHash } from 'node:crypto';
import { ORDER_SETS, type OrderSet, type PathNode } from './appContent.js';
import { examFor, examTasks, interleave, isTaskCorrect, lessonTasks, taskForKey, taskQuestion, type TaskQuestion } from './tasks.js';
import {
  groupFacts,
  l1,
  l2,
  l3Pair,
  l3Product,
  L3_NUTRIENTS,
  type FactRow,
  type Facts,
  type L1Answer,
  type L2Bucket,
  type L3Product,
  type L3Wording,
  type Level,
  type Nutrient,
} from './rules.js';

export interface SourceLine {
  /** i18n key of the line under the feedback. */
  key: 'academy.source.fsis' | 'academy.source.usda_fdc' | 'academy.source.technique';
  ref: string;
}

/** 'own': from the user's fridge. 'common': a common product (spec 4.5); the app says so on own-product days. */
export type From = 'own' | 'common';

export type Question =
  | { template: 'L1'; key: string; product_key: string; photo_key?: string; options: L1Answer[]; answer: L1Answer; note_key: string | null; from: From; source: SourceLine }
  | { template: 'L2'; key: string; product_key: string; photo_key?: string; options: L2Bucket[]; answer: L2Bucket; note_key: string | null; from: From; source: SourceLine }
  | {
      template: 'L3';
      key: string;
      nutrient: Nutrient;
      products: [{ product_key: string; value: number }, { product_key: string; value: number }];
      answer: string;
      wording: L3Wording;
      from: From;
      source: SourceLine;
    }
  | { template: 'L7'; key: string; set_id: string; dish_key: string; steps: string[]; answer: string[]; why_key: string; source: SourceLine }
  | TaskQuestion;

export type { TaskQuestion };

export interface Lesson {
  node_id: string;
  date: string;
  questions: Question[];
}

/** product_facts grouped once and reused for every lesson. */
export interface FactIndex {
  facts: Map<string, Facts>;
  l3: L3Product[];
}

export function buildFactIndex(rows: readonly FactRow[], common: ReadonlySet<string>): FactIndex {
  const facts = groupFacts(rows);
  const l3: L3Product[] = [];
  for (const [key, f] of [...facts].sort(([a], [b]) => a.localeCompare(b))) {
    const r = l3Product(key, f, common);
    if (r.ok) l3.push(r.product);
  }
  return { facts, l3 };
}

// ── seeded randomness ───────────────────────────────────────────────────────

export function seedFor(userId: string, nodeId: string, date: string): number {
  return createHash('sha256').update(`${userId}:${nodeId}:${date}`).digest().readUInt32BE(0);
}

/** mulberry32: small, fast and identical on every server. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ── per template ────────────────────────────────────────────────────────────

const FSIS = 'academy.source.fsis' as const;
const fkId = (ref: string) => Number(/:(\d+)$/.exec(ref)?.[1]);
export const tip = (f: Facts, place: 'pantry' | 'fridge' | 'freezer', ref: string): string | null =>
  typeof f.storage_note?.value_json[place] === 'string' ? `academy.note.fk_${fkId(ref)}_${place}` : null;

function l1Question(productKey: string, f: Facts, level: Level, from: From): Question | null {
  const r = l1(f, level);
  if (!r.ok) return null;
  const place = r.answer === 'counter' ? 'pantry' : r.answer;
  return {
    template: 'L1',
    key: `L1:${productKey}`,
    product_key: productKey,
    ...(photoKey(productKey) ? { photo_key: photoKey(productKey)! } : {}),
    options: level === 'easy' ? ['fridge', 'counter'] : ['fridge', 'counter', 'freezer'],
    answer: r.answer,
    note_key: tip(f, place, r.source_ref),
    from,
    source: { key: FSIS, ref: r.source_ref },
  };
}

function l2Question(productKey: string, f: Facts, from: From, rand: () => number): Question | null {
  const r = l2(f);
  if (!r.ok) return null;
  return {
    template: 'L2',
    key: `L2:${productKey}`,
    product_key: productKey,
    ...(photoKey(productKey) ? { photo_key: photoKey(productKey)! } : {}),
    options: shuffle([r.bucket, ...r.distractors], rand),
    answer: r.bucket,
    note_key: tip(f, 'fridge', r.source_ref),
    from,
    source: { key: FSIS, ref: r.source_ref },
  };
}

function l7Question(set: OrderSet, rand: () => number): Question {
  let steps = shuffle(set.steps, rand);
  if (steps.every((s, i) => s === set.steps[i])) steps = [...steps.slice(1), steps[0]];
  return {
    template: 'L7',
    key: `L7:${set.id}`,
    set_id: set.id,
    dish_key: set.dishKey,
    steps,
    answer: [...set.steps],
    why_key: set.whyKey,
    source: { key: 'academy.source.technique', ref: 'kitchen_technique' },
  };
}

// ── lesson ──────────────────────────────────────────────────────────────────

export interface LessonInput {
  node: PathNode;
  userId: string;
  /** The user's local calendar day, YYYY-MM-DD. */
  date: string;
  index: FactIndex;
  /** Product keys in the user's fridge, soonest end date first. */
  inventory: readonly string[];
  orderSets?: readonly OrderSet[];
  /** academy_v2: lessons add their tasks, and a unit test with an exam config becomes the level exam. */
  v2?: boolean;
}

const GENERATED = ['L1', 'L2', 'L3', 'L7'] as const;
type Generated = (typeof GENERATED)[number];

/** L7 is a long card: a mixed lesson gets one, an L7-only lesson gets all L7. */
function plan(templates: Generated[], total: number): Generated[] {
  if (templates.length === 1) return Array(total).fill(templates[0]);
  const rest = templates.filter((t) => t !== 'L7');
  const slots: Generated[] = templates.includes('L7') ? ['L7'] : [];
  for (let i = 0; slots.length < total; i += 1) slots.push(rest[i % rest.length]);
  return slots;
}

export function generateLesson(input: LessonInput): Lesson {
  if (!input.v2) return generated(input);
  const taskRand = rng(seedFor(input.userId, `${input.node.id}:tasks`, input.date));
  const exam = examFor(input.node.id);
  if (exam) {
    const tasks = examTasks(exam);
    const templates = exam.templates.filter((t) => (GENERATED as readonly string[]).includes(t));
    const base = generated({ ...input, node: { ...input.node, templates, questions: exam.questions - tasks.length } });
    return { ...base, questions: interleave(base.questions, tasks.map((t) => taskQuestion(t, taskRand))) };
  }
  const base = generated(input);
  return { ...base, questions: interleave(base.questions, lessonTasks(input.node.id).map((t) => taskQuestion(t, taskRand))) };
}

function generated(input: LessonInput): Lesson {
  const { node, index } = input;
  const rand = rng(seedFor(input.userId, node.id, input.date));
  const templates = (node.templates ?? []).filter((t): t is Generated => (GENERATED as readonly string[]).includes(t));
  const total = node.questions ?? 0;
  if (!templates.length || total <= 0) return { node_id: node.id, date: input.date, questions: [] };

  const own = new Set(input.inventory);
  // Products with a photo come first (3 Dec 2026), so a lesson looks the same card after card.
  const photoFirst = (keys: string[]) => [...keys.filter((k) => photoKey(k)), ...keys.filter((k) => !photoKey(k))];
  const ownFirst = (keys: readonly string[]) =>
    node.products === 'own'
      ? photoFirst([...shuffle(keys.filter((k) => own.has(k)), rand), ...shuffle(keys.filter((k) => !own.has(k)), rand)])
      : photoFirst(shuffle(keys, rand));
  const allKeys = [...index.facts.keys()].sort();
  const queues = {
    L1: ownFirst(allKeys.filter((k) => l1(index.facts.get(k)!, node.level).ok)),
    L2: ownFirst(allKeys.filter((k) => l2(index.facts.get(k)!).ok)),
  };
  const usedFoods = new Set<string>();
  const usedProducts = new Set<string>();
  const sets = shuffle(input.orderSets ?? ORDER_SETS, rand);
  const pairs = l3Pairs(input, rand);

  const questions: Question[] = [];
  for (const slot of plan(templates, total)) {
    let q: Question | null = null;
    if (slot === 'L7') {
      const set = sets.shift();
      if (set) q = l7Question(set, rand);
    } else if (slot === 'L3') {
      while (!q && pairs.length) {
        const p = pairs.shift()!;
        if (usedProducts.has(p.products[0].product_key) || usedProducts.has(p.products[1].product_key)) continue;
        q = p;
      }
    } else {
      const queue = queues[slot];
      while (!q && queue.length) {
        const key = queue.shift()!;
        const f = index.facts.get(key)!;
        const food = (slot === 'L1' ? f.storage_place : f.shelf_fridge)?.source_ref ?? key;
        if (usedFoods.has(`${slot}:${food}`) || usedProducts.has(key)) continue;
        const from: From = own.has(key) ? 'own' : 'common';
        q = slot === 'L1' ? l1Question(key, f, node.level, from) : l2Question(key, f, from, rand);
        if (q) usedFoods.add(`${slot}:${food}`);
      }
    }
    if (!q) continue;
    if (q.template === 'L1' || q.template === 'L2') usedProducts.add(q.product_key);
    if (q.template === 'L3') q.products.forEach((p) => usedProducts.add(p.product_key));
    questions.push(q);
  }
  return { node_id: node.id, date: input.date, questions };
}

/** Valid L3 pairs for this node, shuffled, pairs with one of the user's products first (spec 7, L3). */
function l3Pairs(input: LessonInput, rand: () => number): Extract<Question, { template: 'L3' }>[] {
  const { node, index } = input;
  if (!(node.templates ?? []).includes('L3')) return [];
  const nutrients: readonly Nutrient[] = node.nutrients ?? L3_NUTRIENTS;
  const own = new Set(input.inventory);
  const byGroup = new Map<string, L3Product[]>();
  for (const p of index.l3) {
    const k = `${p.group}|${p.use}`;
    byGroup.set(k, [...(byGroup.get(k) ?? []), p]);
  }
  const mine: Extract<Question, { template: 'L3' }>[] = [];
  const rest: Extract<Question, { template: 'L3' }>[] = [];
  for (const list of byGroup.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        for (const nutrient of nutrients) {
          const r = l3Pair(list[i], list[j], nutrient);
          if (!r.ok) continue;
          const [a, b] = rand() < 0.5 ? [list[i], list[j]] : [list[j], list[i]];
          const q: Extract<Question, { template: 'L3' }> = {
            template: 'L3',
            key: `L3:${nutrient}:${a.product_key}:${b.product_key}`,
            nutrient,
            products: [
              { product_key: a.product_key, value: a.values[nutrient]! },
              { product_key: b.product_key, value: b.values[nutrient]! },
            ],
            answer: r.more,
            wording: r.wording,
            from: own.has(a.product_key) || own.has(b.product_key) ? 'own' : 'common',
            source: { key: 'academy.source.usda_fdc', ref: `fdc:${a.fdc_id}/${b.fdc_id}` },
          };
          (q.from === 'own' ? mine : rest).push(q);
        }
      }
    }
  }
  return [...shuffle(mine, rand), ...shuffle(rest, rand)];
}

/**
 * Rebuilds one question from its key, for checking an answer. It does not
 * depend on the fridge, which may have changed since the lesson was shown;
 * the key must name a template the node uses. Under academy_v2 a task key
 * must name one of the node's own tasks, and the level exam uses its own
 * template list; with v2 off no task key is accepted.
 */
export function questionFromKey(key: string, node: PathNode, index: FactIndex, orderSets: readonly OrderSet[] = ORDER_SETS, opts: { v2?: boolean } = {}): Question | null {
  const [template, ...parts] = key.split(':');
  const exam = opts.v2 ? examFor(node.id) : null;
  if (opts.v2) {
    const task = taskForKey(key, node.id);
    if (task) return taskQuestion(task, rng(0));
  }
  if (!(exam?.templates ?? node.templates ?? []).includes(template) || !(GENERATED as readonly string[]).includes(template)) return null;
  const rand = rng(0);
  if (template === 'L1' || template === 'L2') {
    const f = index.facts.get(parts[0]);
    if (!f || parts.length !== 1) return null;
    return template === 'L1' ? l1Question(parts[0], f, node.level, 'common') : l2Question(parts[0], f, 'common', rand);
  }
  if (template === 'L3') {
    const [nutrient, a, b] = parts as [Nutrient, string, string];
    if (!(node.nutrients ?? L3_NUTRIENTS).includes(nutrient)) return null;
    const pa = index.l3.find((p) => p.product_key === a);
    const pb = index.l3.find((p) => p.product_key === b);
    if (!pa || !pb || pa.group !== pb.group) return null;
    const r = l3Pair(pa, pb, nutrient);
    if (!r.ok) return null;
    return {
      template: 'L3',
      key,
      nutrient,
      products: [
        { product_key: a, value: pa.values[nutrient]! },
        { product_key: b, value: pb.values[nutrient]! },
      ],
      answer: r.more,
      wording: r.wording,
      from: 'common',
      source: { key: 'academy.source.usda_fdc', ref: `fdc:${pa.fdc_id}/${pb.fdc_id}` },
    };
  }
  if (template === 'L7') {
    const set = orderSets.find((s) => s.id === parts[0]);
    return set ? l7Question(set, rand) : null;
  }
  return null;
}

// ── answers ─────────────────────────────────────────────────────────────────

export type Choice = string | string[];

/** The server re-derives the question and checks the choice; the client never says what is correct. */
export function isCorrect(q: Question, choice: Choice): boolean {
  if (!(GENERATED as readonly string[]).includes(q.template)) return isTaskCorrect(q as TaskQuestion, choice);
  if (q.template === 'L7') return Array.isArray(choice) && choice.length === q.answer.length && choice.every((s, i) => s === q.answer[i]);
  return typeof choice === 'string' && choice === q.answer;
}

/** The fact an answer teaches, for Atlas mastery (spec 9.5). */
export function factOf(q: Question): { product_key: string; fact_key: string } | null {
  if (q.template === 'L1') return { product_key: q.product_key, fact_key: 'storage' };
  if (q.template === 'L2') return { product_key: q.product_key, fact_key: 'shelf_fridge' };
  if (q.template === 'L3') return { product_key: q.answer, fact_key: q.nutrient };
  return null;
}
