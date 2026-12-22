/**
 * Spec 15.1 in CI: the content check on the pinned FoodKeeper file and the FDC
 * snapshot of production must give each template its 1.3 minimum, and the
 * L1, L2 and L3 rules must hold on hand-made facts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { contentCheck, MINIMUM, type PathNode } from '../../src/academy/content/check';
import { localSources } from '../../src/academy/content/localFacts';
import { LINK_IS_OTHER_FOOD } from '../../src/academy/content/everyday';
import { commonKeys, l1, l2, L2_BUCKETS, l3Pair, l3Product, l3Wording, type Facts, type FactRow, type L3Product } from '../../src/academy/content/rules';

const root = path.join(__dirname, '../../..');
const { rows, common } = localSources(
  path.join(root, 'backend/src/data/foodkeeper-v128.json'),
  path.join(root, 'backend/src/data/academy-fdc-snapshot.json'),
);
const nodes = (JSON.parse(fs.readFileSync(path.join(root, 'frontend/src/academy/content/path.json'), 'utf8')).units as { nodes: PathNode[] }[]).flatMap(
  (u) => u.nodes,
);
const report = contentCheck(rows, nodes, common);

const fact = (fact_key: FactRow['fact_key'], value_json: Record<string, unknown>, source_ref = 'foodkeeper:v128:9'): FactRow => ({
  product_key: 'p',
  fact_key,
  value_json,
  source: 'usda_fsis_foodkeeper',
  source_ref,
});
const product = (product_key: string, fdc_id: number, values: Partial<L3Product['values']>): L3Product => ({
  product_key,
  fdc_id,
  group: 'g',
  use: 'fruit',
  values: { kcal: null, protein: null, fat: null, carbs: null, fibre: null, sugars: null, ...values },
});

describe('academy content check', () => {
  it.each(Object.entries(MINIMUM))('%s has at least %i valid questions at every level', (template, minimum) => {
    for (const count of Object.values(report.pool[template as keyof typeof MINIMUM])) expect(count).toBeGreaterThanOrEqual(minimum);
  });

  it('lists every path node that draws a generated template', () => {
    expect(report.nodes.map((n) => `${n.id}:${n.template}`)).toEqual(
      nodes.flatMap((n) => (n.templates ?? []).filter((t) => t in MINIMUM).map((t) => `${n.id}:${t}`)),
    );
  });

  it('never asks fridge-or-counter about eggs, butter or "either" products', () => {
    expect(report.excluded.L1.ambiguous).toEqual(expect.arrayContaining(['butter', 'egg', 'eggs']));
    expect(report.excluded.L1.either).toEqual(expect.arrayContaining(['apple', 'banana', 'avocado']));
  });
});

describe('L1 rules', () => {
  const at = (place: string, ref?: string): Facts => ({ storage_place: fact('storage_place', { place }, ref) });

  it('counts pantry as Counter and keeps Freezer for Medium and above', () => {
    expect(l1(at('pantry'), 'easy')).toMatchObject({ ok: true, answer: 'counter' });
    expect(l1(at('fridge'), 'easy')).toMatchObject({ ok: true, answer: 'fridge' });
    expect(l1(at('freezer'), 'easy')).toEqual({ ok: false, reason: 'freezer_below_medium' });
    expect(l1(at('freezer'), 'medium')).toMatchObject({ ok: true, answer: 'freezer' });
  });

  it('leaves out "either", ambiguous and unsourced products', () => {
    expect(l1(at('either'), 'easy')).toEqual({ ok: false, reason: 'either' });
    expect(l1(at('fridge', 'foodkeeper:v128:21'), 'easy')).toEqual({ ok: false, reason: 'ambiguous' });
    expect(l1({}, 'easy')).toEqual({ ok: false, reason: 'no_storage_place' });
  });
});

describe('L2 rules', () => {
  const window = (v: Record<string, unknown>): Facts => ({ shelf_fridge: fact('shelf_fridge', { status: 'range', qualified: false, ...v }) });

  it('asks only a range that is exactly one bucket, with the 3 nearest buckets that overlap neither it nor each other', () => {
    expect(l2(window({ min_days: 3, max_days: 4 }))).toMatchObject({ ok: true, bucket: 'd3_4', distractors: ['d1_2', 'd7', 'w2'] });
    expect(l2(window({ min_days: 3, max_days: 5 }))).toMatchObject({ ok: true, bucket: 'd3_5', distractors: ['d7', 'd1_2', 'w2'] });
    expect(l2(window({ min_days: 1, max_days: 1 }))).toMatchObject({ ok: true, bucket: 'd1', distractors: ['d2_3', 'd7', 'w2'] });
    expect(l2(window({ min_days: 90, max_days: 90 }))).toMatchObject({ ok: true, bucket: 'm3', distractors: ['m1', 'm6', 'w2_3'] });
    expect(l2(window({ min_days: 3, max_days: 6 }))).toEqual({ ok: false, reason: 'no_bucket' });
  });

  it('has an EN and UA label for every bucket', () => {
    for (const l of ['en', 'ua']) {
      const shelf = JSON.parse(fs.readFileSync(path.join(root, `frontend/src/i18n/locales/${l}.json`), 'utf8')).academy.shelf;
      for (const b of L2_BUCKETS) expect(shelf[`bucket_${b.id}`]).toEqual(expect.any(String));
    }
  });

  it('leaves out windows that are not a plain range', () => {
    expect(l2(window({ min_days: 3, max_days: 4, qualified: true }))).toEqual({ ok: false, reason: 'tip_changes_meaning' });
    expect(l2(window({ status: 'package_date' }))).toEqual({ ok: false, reason: 'not_a_range' });
    expect(l2({})).toEqual({ ok: false, reason: 'no_fridge_window' });
  });
});

describe('L3 rules', () => {
  const linked = (group: string): Facts => ({
    fdc_ref: { ...fact('fdc_ref', { fdc_id: 1, plain: true, per_100g: { kcal: 50 } }, 'fdc:1'), source: 'usda_fdc' },
    compare_group: { ...fact('compare_group', { fdc_id: 1, group }, 'fdc:1'), source: 'usda_fdc' },
  });

  it('compares only common home-kitchen products outside the excluded FDC categories', () => {
    const common = new Set(['apple']);
    expect(l3Product('apple', linked('fruits_and_fruit_juices'), common)).toMatchObject({ ok: true });
    for (const g of ['american_indian_alaska_native_foods', 'baby_foods', 'fast_foods', 'restaurant_foods', 'meals_entrees_and_side_dishes', 'snacks']) {
      expect(l3Product('apple', linked(g), common)).toEqual({ ok: false, reason: 'excluded_group' });
    }
    expect(l3Product('apple', linked('fruits_and_fruit_juices'), new Set())).toEqual({ ok: false, reason: 'not_common' });
  });

  it('counts the everyday allowlist and products in at least 3 fridges as common', () => {
    const common = commonKeys(new Map([['seen', 3], ['rare', 2]]));
    expect(common.has('seen')).toBe(true);
    expect(common.has('rare')).toBe(false);
    expect(common.has('chickpeas')).toBe(true);
  });

  it('leaves out common products whose FDC link is another food, and treats blueberries as fruit', () => {
    const all = new Set(['broccoli', 'blueberries', 'p']);
    expect(l3Product('broccoli', linked('vegetables_and_vegetable_products'), all)).toEqual({ ok: false, reason: 'link_is_other_food' });
    expect(l3Product('blueberries', linked('american_indian_alaska_native_foods'), all)).toMatchObject({
      ok: true,
      product: { group: 'fruits_and_fruit_juices', use: 'fruit' },
    });
    expect(l3Product('p', linked('vegetables_and_vegetable_products'), all)).toEqual({ ok: false, reason: 'no_use' });
  });

  it('keeps every listed FDC mislink, plus hazelnuts and plums, out of L3 whatever their group', () => {
    const keys = Object.keys(LINK_IS_OTHER_FOOD);
    expect(keys).toEqual(expect.arrayContaining(['beef', 'bread', 'broccoli', 'cabbage', 'cauliflower', 'cheese', 'chicken', 'tomato', 'yogurt', 'hazelnuts', 'plums']));
    const all = new Set(keys);
    for (const k of keys) expect([k, l3Product(k, linked('fruits_and_fruit_juices'), all)]).toEqual([k, { ok: false, reason: 'link_is_other_food' }]);
  });

  it('never compares across uses, or a part of a food with another food', () => {
    const sugar = { ...product('sugar', 1, { kcal: 387 }), use: 'sweetener' as const };
    const choc = { ...product('milkchocolate', 2, { kcal: 535 }), use: 'meat' as const };
    expect(l3Pair(sugar, choc, 'kcal')).toEqual({ ok: false, reason: 'different_use' });
    const yolk = { ...product('eggyolk', 3, { fat: 27 }), use: 'egg' as const };
    expect(l3Pair(yolk, { ...product('eggs', 4, { fat: 9 }), use: 'egg' }, 'fat')).toMatchObject({ ok: true, more: 'eggyolk' });
    expect(l3Pair(yolk, { ...product('quaileggs', 5, { fat: 11 }), use: 'egg' }, 'fat')).toEqual({ ok: false, reason: 'part_of_other_food' });
  });

  it('words the ratio as decision 10 says', () => {
    expect(l3Wording(1.3)).toEqual({ key: 'academy.compare.pct', n: 30 });
    expect(l3Wording(1.999)).toEqual({ key: 'academy.compare.times', n: 2 });
    expect(l3Wording(1.94)).toEqual({ key: 'academy.compare.pct', n: 94 });
    expect(l3Wording(2.04)).toEqual({ key: 'academy.compare.times', n: 2 });
    expect(l3Wording(2.86)).toEqual({ key: 'academy.compare.almost', n: 3 });
    expect(l3Wording(2.5)).toBeNull();
  });

  it('needs 30 % and 1 g (20 kcal) of difference, two different foods and no zero', () => {
    const a = product('a', 1, { protein: 10, kcal: 60, fat: 0 });
    expect(l3Pair(a, product('b', 2, { protein: 13 }), 'protein')).toMatchObject({ ok: true, more: 'b', wording: { key: 'academy.compare.pct', n: 30 } });
    expect(l3Pair(a, product('b', 2, { protein: 12.9 }), 'protein')).toEqual({ ok: false, reason: 'difference_too_small' });
    expect(l3Pair(a, product('b', 2, { kcal: 79 }), 'kcal')).toEqual({ ok: false, reason: 'difference_too_small' });
    expect(l3Pair(a, product('b', 2, { fat: 5 }), 'fat')).toEqual({ ok: false, reason: 'zero_value' });
    expect(l3Pair(a, product('b', 1, { protein: 30 }), 'protein')).toEqual({ ok: false, reason: 'same_food' });
    expect(l3Pair(a, product('b', 2, {}), 'protein')).toEqual({ ok: false, reason: 'missing_value' });
  });
});
