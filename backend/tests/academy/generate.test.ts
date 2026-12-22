/**
 * Lesson generators (spec 7, 20): deterministic per user, node and day, a
 * source line on every question, no question without data, and the template
 * rules on real facts (pinned FoodKeeper file + FDC snapshot).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ORDER_SETS, PATH, type PathNode } from '../../src/academy/content/appContent';
import { buildFactIndex, factOf, generateLesson, isCorrect, seedFor, type Question } from '../../src/academy/content/generate';
import { localSources } from '../../src/academy/content/localFacts';
import { L2_BUCKETS } from '../../src/academy/content/rules';

const root = path.join(__dirname, '../../..');
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const { rows, common } = localSources(
  path.join(root, 'backend/src/data/foodkeeper-v128.json'),
  path.join(root, 'backend/src/data/academy-fdc-snapshot.json'),
);
const index = buildFactIndex(rows, common);
const nodes = PATH.units.flatMap((u) => u.nodes);
const node = (id: string) => nodes.find((n) => n.id === id)!;
const USER = '00000000-0000-4000-8000-000000000001';
const lesson = (id: string, extra: Partial<Parameters<typeof generateLesson>[0]> = {}) =>
  generateLesson({ node: node(id), userId: USER, date: '2026-11-10', index, inventory: [], ...extra });
const of = <T extends Question['template']>(qs: Question[], t: T) => qs.filter((q): q is Extract<Question, { template: T }> => q.template === t);

describe('academy content copy', () => {
  it('matches the app path and L7 sets', () => {
    const app = readJson('frontend/src/academy/content/path.json');
    expect(PATH).toEqual({ version: app.version, days: app.days, first_week: app.first_week, units: app.units.map((u: { id: string; days: number[]; nodes: PathNode[] }) => ({ id: u.id, days: u.days, nodes: u.nodes })) });
    expect(ORDER_SETS).toEqual(readJson('frontend/src/academy/content/orderSets.json'));
  });
});

describe('generateLesson', () => {
  const generated = nodes.filter((n) => (n.templates ?? []).some((t) => ['L1', 'L2', 'L3', 'L7'].includes(t)));

  it.each(generated.map((n) => n.id))('%s gets every question it asks for, each with a source line', (id) => {
    const qs = lesson(id).questions;
    expect(qs).toHaveLength(node(id).questions!);
    for (const q of qs) {
      expect(q.source!.key).toMatch(/^academy\.source\./);
      expect(q.source!.ref.length).toBeGreaterThan(0);
    }
    expect(new Set(qs.map((q) => q.key)).size).toBe(qs.length);
  });

  it('is the same lesson on a reopen and a new one the next day or for another user', () => {
    expect(lesson('u1.test')).toEqual(lesson('u1.test'));
    expect(lesson('u1.test').questions).not.toEqual(lesson('u1.test', { date: '2026-11-11' }).questions);
    expect(lesson('u1.test').questions).not.toEqual(lesson('u1.test', { userId: 'other' }).questions);
    expect(seedFor(USER, 'u1.test', '2026-11-10')).toBe(seedFor(USER, 'u1.test', '2026-11-10'));
  });

  it('asks Freezer only from Medium', () => {
    for (const q of of(lesson('u1.d2.sort').questions, 'L1')) expect(q.options).toEqual(['fridge', 'counter']);
    for (const q of of(lesson('u2.d11.waste').questions, 'L1')) expect(q.options).toEqual(['fridge', 'counter', 'freezer']);
  });

  it('gives L2 four different buckets, none overlapping the answer', () => {
    for (const q of of(lesson('u1.d6.shelf').questions, 'L2')) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.answer);
      const truth = L2_BUCKETS.find((b) => b.id === q.answer)!;
      for (const o of q.options.filter((o) => o !== q.answer)) {
        const b = L2_BUCKETS.find((x) => x.id === o)!;
        expect(b.max < truth.min || b.min > truth.max).toBe(true);
      }
    }
  });

  it('words L3 from the two values and keeps day 10 on protein', () => {
    const qs = of(lesson('u2.d10.protein').questions, 'L3');
    expect(qs.every((q) => q.nutrient === 'protein')).toBe(true);
    for (const q of qs) {
      const [a, b] = q.products;
      expect(q.answer).toBe(a.value >= b.value ? a.product_key : b.product_key);
      const ratio = Math.max(a.value, b.value) / Math.min(a.value, b.value);
      expect(ratio).toBeGreaterThanOrEqual(1.3);
      if (q.wording.key === 'academy.compare.pct') expect(q.wording.n).toBe(Math.floor((ratio - 1) * 100 + 1e-9));
    }
    expect(of(lesson('u3.d17.plate').questions, 'L3').every((q) => ['kcal', 'protein', 'fat', 'fibre'].includes(q.nutrient))).toBe(true);
  });

  it('never uses a product twice in one lesson', () => {
    for (const id of ['u1.test', 'u2.test', 'u3.test']) {
      const keys = lesson(id).questions.flatMap((q) => (q.template === 'L3' ? q.products.map((p) => p.product_key) : 'product_key' in q ? [q.product_key] : []));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('puts one shuffled L7 card in a mixed lesson, and only L7 on an L7 day', () => {
    const mixed = lesson('u2.d8.oil').questions;
    expect(of(mixed, 'L7')).toHaveLength(1);
    const q = of(mixed, 'L7')[0];
    expect([...q.steps].sort()).toEqual([...q.answer].sort());
    expect(q.steps).not.toEqual(q.answer);
    expect(of(lesson('u2.d13.plan').questions, 'L7')).toHaveLength(4);
  });

  it("uses the user's own products first on own-product days, then common ones", () => {
    const own = ['chickenbreast', 'yogurt', 'carrots'];
    const qs = lesson('u3.d15.audit', { inventory: own }).questions as Extract<Question, { template: 'L2' }>[];
    const mine = qs.filter((q) => q.from === 'own').map((q) => q.product_key);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((k) => own.includes(k))).toBe(true);
    expect(qs.slice(0, mine.length).every((q) => q.from === 'own')).toBe(true);
    expect(lesson('u3.d15.audit').questions.every((q) => 'from' in q && q.from === 'common')).toBe(true);
  });

  it('asks nothing without data', () => {
    const empty = buildFactIndex([], new Set());
    expect(generateLesson({ node: node('u1.d2.sort'), userId: USER, date: '2026-11-10', index: empty, inventory: [] }).questions).toEqual([]);
    const l7 = generateLesson({ node: node('u2.d8.oil'), userId: USER, date: '2026-11-10', index: empty, inventory: [] }).questions;
    expect(l7.map((q) => q.template)).toEqual(['L7']);
  });
});

describe('answers', () => {
  const qs = lesson('u1.test').questions;

  it('checks a choice against the re-derived question', () => {
    for (const q of qs) {
      expect(isCorrect(q, q.answer)).toBe(true);
      if (q.template !== 'L7') expect(isCorrect(q, 'nope')).toBe(false);
    }
  });

  it('names the fact each answer teaches', () => {
    for (const q of qs) {
      const f = factOf(q);
      if (q.template === 'L7') expect(f).toBeNull();
      else expect(f?.product_key).toBeTruthy();
    }
  });
});
