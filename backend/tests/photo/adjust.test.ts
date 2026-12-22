/**
 * Changes to a meal already on a card ("half of each", "without avocado",
 * "70 % of the salad", "no yolks"): applied to the card's own rows with no
 * model and no lookup, shares always of the whole dish, a removed part left
 * to the caller's lookup, and the message sent with a photo read for one
 * whole-meal share in every app language.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

import { applyMealAdjustments, dishPortionFromText, estimateFromRows, mealAdjustOps, targetsFor, wholeDishOps, wholeMealShare } from '../../src/photo/adjust';
import { mealTotal } from '../../src/nutrition/math';
import type { PreviewItem } from '../../src/photo/previewStore';

const row = (over: Partial<PreviewItem>): PreviewItem => ({
  idx: 0,
  name: 'x',
  name_en: 'x',
  grams: 100,
  confidence: 'med',
  db_source: 'fatsecret',
  db_ref: 'fs-x',
  food_name: 'X',
  inventory_item_id: null,
  kcal: 100,
  protein_g: 1,
  carbs_g: 1,
  fat_g: 1,
  presets: [75, 100, 125],
  ...over,
});

// Avocado 160 kcal/100 g, poached egg 143, a salad Holo counted from its own per-100 g, an unmatched sauce.
const meal: PreviewItem[] = [
  row({ idx: 0, name: 'авокадо', name_en: 'avocado', food_name: 'Avocado', grams: 70, kcal: 112, protein_g: 1.4, carbs_g: 6, fat_g: 10.3, grams_min: 50, grams_max: 95, grams_recommended: 72 }),
  row({ idx: 1, name: 'яйце пашот', name_en: 'poached egg', food_name: 'Egg, poached', grams: 100, kcal: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5 }),
  row({ idx: 2, name: 'салат', name_en: 'georgian salad', food_name: null, db_source: 'ai', db_ref: null, grams: 240, kcal: 144, protein_g: 2.4, carbs_g: 9.6, fat_g: 10.8, per_100g: { kcal_100g: 60, protein_100g: 1, carbs_100g: 4, fat_100g: 4.5 } }),
  row({ idx: 3, name: 'соус', name_en: 'sauce', food_name: null, db_source: 'unmatched', db_ref: null, grams: 20, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }),
];

describe('applyMealAdjustments', () => {
  it('"half of each" halves every row from its own numbers and remembers the whole dish', () => {
    const out = applyMealAdjustments(meal, [{ name: '*', share: 0.5 }]);
    expect(out.changed).toBe(4);
    expect(out.items.map((i) => i.grams)).toEqual([35, 50, 120, 10]);
    expect(out.items.map((i) => i.grams_full)).toEqual([70, 100, 240, 20]);
    expect(out.items[0]).toMatchObject({ kcal: 56, protein_g: 0.7, carbs_g: 3, grams_min: 25, grams_max: 48, grams_recommended: 36, presets: [26, 35, 44] });
    expect(out.items[1]).toMatchObject({ kcal: 72, protein_g: 6.3 });
    expect(out.items[2]).toMatchObject({ kcal: 72, protein_g: 1.2, carbs_g: 4.8, fat_g: 5.4 });
    expect(out.items[3]).toMatchObject({ kcal: 0, db_source: 'unmatched' });
  });

  it('takes a later share of the whole dish, not of what the last change left', () => {
    const half = applyMealAdjustments(meal, [{ name: '*', share: 0.5 }]).items;
    const out = applyMealAdjustments(half, [{ name: 'салат', share: 0.7 }]);
    expect(out.changed).toBe(1);
    expect(out.items[2]).toMatchObject({ grams: 168, grams_full: 240, kcal: 101 });
    expect(out.items[0].grams).toBe(35);
  });

  it('applies "*" first, so a named row overrides it in the same message', () => {
    const out = applyMealAdjustments(meal, [{ name: 'salad', share: 1 }, { name: '*', share: 0.5 }]);
    expect(out.items.map((i) => i.grams)).toEqual([35, 50, 240, 10]);
  });

  it('leaves a row out at share 0 and re-indexes the rest', () => {
    const out = applyMealAdjustments(meal, [{ name: 'avocado', share: 0 }]);
    expect(out.removed).toEqual(['авокадо']);
    expect(out.changed).toBe(1);
    expect(out.items.map((i) => [i.idx, i.name_en])).toEqual([[0, 'poached egg'], [1, 'georgian salad'], [2, 'sauce']]);
    expect(mealTotal(out.items).kcal).toBe(287);
  });

  it('uses stated grams as the eaten amount', () => {
    const out = applyMealAdjustments(meal, [{ name: 'georgian salad', grams: 63 }]);
    expect(out.items[2]).toMatchObject({ grams: 63, kcal: 38, grams_full: 240 });
  });

  it('keeps a row whose part was removed until the caller has looked up what is left', () => {
    const out = applyMealAdjustments(meal, [{ name: 'poached eggs', replace_en: 'egg white', replace_name: 'білок' }]);
    expect(out.replacements).toEqual([{ at: 1, name: 'білок', name_en: 'egg white', grams: 66 }]);
    expect(out.items[1]).toMatchObject({ grams: 100, kcal: 143 });
    expect(out.changed).toBe(1);
  });

  it('reports a name that matches nothing, or two rows only partly, instead of guessing', () => {
    const salads = [row({ idx: 0, name: 'green salad', name_en: 'green salad' }), row({ idx: 1, name: 'fruit salad', name_en: 'fruit salad' })];
    expect(applyMealAdjustments(salads, [{ name: 'salad', share: 0.5 }])).toMatchObject({ changed: 0, unresolved: ['salad'] });
    expect(applyMealAdjustments(meal, [{ name: 'bread', share: 0.5 }])).toMatchObject({ changed: 0, unresolved: ['bread'] });
  });

  it('does not take a share of a typed row nobody could weigh', () => {
    const unweighed = [row({ name: 'soup', name_en: 'soup', db_source: 'unmatched', grams: 0, kcal: 0 })];
    expect(applyMealAdjustments(unweighed, [{ name: 'soup', share: 0.5 }])).toMatchObject({ changed: 0, unresolved: ['soup'] });
  });
});

describe('targetsFor', () => {
  it('matches the card name, its English name or the database name, and a single partial', () => {
    expect(targetsFor('*', meal)).toEqual([0, 1, 2, 3]);
    expect(targetsFor('Авокадо', meal)).toEqual([0]);
    expect(targetsFor('egg, poached', meal)).toEqual([1]);
    expect(targetsFor('eggs', meal)).toEqual([1]);
    expect(targetsFor('яйця', meal)).toEqual([1]);
    expect(targetsFor('салату', meal)).toEqual([2]);
    expect(targetsFor('salmon', [row({ name: 'salad', name_en: 'salad' })])).toEqual([]);
    expect(targetsFor('egg yolks', meal)).toEqual([]);
    expect(targetsFor('eg', meal)).toEqual([]);
  });
});

describe('mealAdjustOps', () => {
  it('keeps valid changes and drops ones that change nothing or are out of range', () => {
    expect(
      mealAdjustOps({
        items: [
          { name: 'avocado', share: 0, grams: null, replace_en: null, replace_name: null },
          { name: 'salad', share: 7 },
          { name: '', share: 0.5 },
          { name: 'egg', replace_en: ' egg white ' },
        ],
      })
    ).toEqual([
      { name: 'avocado', share: 0, grams: null, replace_en: null, replace_name: null },
      { name: 'egg', share: null, grams: null, replace_en: 'egg white', replace_name: null },
    ]);
  });

  it('returns null for nothing to apply', () => {
    expect(mealAdjustOps(null)).toBeNull();
    expect(mealAdjustOps({ items: [] })).toBeNull();
    expect(mealAdjustOps({ items: [{ name: 'salad', share: -1 }] })).toBeNull();
    expect(mealAdjustOps({ items: Array.from({ length: 13 }, () => ({ name: 'x', share: 0.5 })) })).toBeNull();
  });
});

describe('estimateFromRows', () => {
  it('gives the changed meal a range and a recommended figure around its own total', () => {
    const half = applyMealAdjustments(meal, [{ name: '*', share: 0.5 }]).items;
    const estimate = estimateFromRows(half)!;
    expect(estimate.estimate.kcal).toBe(mealTotal(half.filter((i) => i.db_source !== 'unmatched')).kcal);
    expect(estimate.kcal_min).toBeLessThan(estimate.estimate.kcal);
    expect(estimate.kcal_max).toBeGreaterThan(estimate.estimate.kcal);
    expect(estimate.recommended.kcal).toBeGreaterThanOrEqual(estimate.kcal_min);
    expect(estimate.recommended.kcal).toBeLessThanOrEqual(estimate.kcal_max);
  });

  it('is null when nothing on the card is counted', () => {
    expect(estimateFromRows([meal[3]])).toBeNull();
  });
});

describe('wholeMealShare', () => {
  it.each([
    ['50% каждого блюда. Кбжу', { share: 0.5, everything: true, byWord: false }],
    ['I ate half of each', { share: 0.5, everything: true, byWord: true }],
    ['з’їла 30 % кожної страви', { share: 0.3, everything: true, byWord: false }],
    ['Ich habe die Hälfte von allem gegessen', { share: 0.5, everything: true, byWord: true }],
    ['Zjadłam połowę wszystkiego', { share: 0.5, everything: true, byWord: true }],
    ['Suvalgiau pusę kiekvieno', { share: 0.5, everything: true, byWord: true }],
    ['j’ai mangé la moitié', { share: 0.5, everything: false, byWord: true }],
    ['Is it 30% fat?', { share: 0.3, everything: false, byWord: false }],
    ['ate 75,5 % of all', { share: 0.755, everything: true, byWord: false }],
  ])('%s', (message, expected) => {
    expect(wholeMealShare(message)).toEqual(expected);
  });

  it('is null without a share, for all of it, and for different shares per dish', () => {
    expect(wholeMealShare('What is on this plate?')).toBeNull();
    expect(wholeMealShare('I ate 100% of it')).toBeNull();
    expect(wholeMealShare('50% of the salad and 70% of the soup')).toBeNull();
  });
});

describe('an amount of the whole dish', () => {
  it('turns grams of the dish into one share of every row, keeping the smallest rows', () => {
    // 430 g in all; 3 spoons = 60 g, so every row keeps 60/430 of itself.
    const out = applyMealAdjustments(meal, [{ name: '*', grams: 60 }]);
    expect(out.removed).toEqual([]);
    expect(out.items.map((i) => i.grams)).toEqual([9.8, 14, 33, 2.8]);
    expect(out.items.map((i) => i.grams_full)).toEqual([70, 100, 240, 20]);
  });

  it('takes "half" after "3 spoons" as half of the full dish', () => {
    const spoons = applyMealAdjustments(meal, [{ name: '*', grams: 60 }]).items;
    const half = applyMealAdjustments(spoons, [{ name: '*', share: 0.5 }]);
    expect(half.items.map((i) => i.grams)).toEqual([35, 50, 120, 10]);
  });

  it.each([
    ['How much kcal if ate 3 spoons of this dish', { share: null, grams: 60 }],
    ['If 3 spoons only I ate', { share: null, grams: 60 }],
    ['Якщо я з’їла три ложки цієї страви', { share: null, grams: 60 }],
    ['а если две чайные ложки', { share: null, grams: 12 }],
    ['2 tbsp', { share: null, grams: 40 }],
    ['If half of dish', { share: 0.5, grams: null }],
    ['Half of full dish', { share: 0.5, grams: null }],
    ['Половина всієї страви', { share: 0.5, grams: null }],
    ['a quarter of it', { share: 0.25, grams: null }],
    ['I had a third', { share: 1 / 3, grams: null }],
    ['200 g of this dish', { share: null, grams: 200 }],
    ['I ate 40% of it', { share: 0.4, grams: null }],
  ])('%s', (message, expected) => {
    expect(dishPortionFromText(message)).toMatchObject(expected);
  });

  it('says how spoons were counted', () => {
    expect(dishPortionFromText('3 spoons')?.said).toBe('3 spoons ≈ 60 g (a spoonful of a cooked dish counted as 20 g)');
  });

  it('reads no amount from a question about the food', () => {
    expect(dishPortionFromText('Is this dish 30% fat?')).toBeNull();
    expect(dishPortionFromText('What is on this plate?')).toBeNull();
  });

  it('reads no amount of this dish when the amount is of another food', () => {
    expect(dishPortionFromText('I also ate 2 spoons of honey')).toBeNull();
    expect(dishPortionFromText('а ще з’їла дві ложки меду')).toBeNull();
    expect(dishPortionFromText('I ate 200 g of chicken')).toBeNull();
    expect(dishPortionFromText('and I had half an avocado')).toBeNull();
  });

  it('reads no amount of this dish when the amount is of another food', () => {
    expect(dishPortionFromText('I also ate 2 spoons of honey')).toBeNull();
    expect(dishPortionFromText('а ще з’їла дві ложки меду')).toBeNull();
    expect(dishPortionFromText('I ate 200 g of chicken')).toBeNull();
    expect(dishPortionFromText('and I had half an avocado')).toBeNull();
  });

  it('gives one op for every row, or leaves an amount of one named food to the router', () => {
    expect(wholeDishOps('If half of dish', meal)).toEqual({ ops: [{ name: '*', share: 0.5, grams: null }], said: null });
    expect(wholeDishOps('half of the salad', meal)).toBeNull();
    expect(wholeDishOps('половина салату', meal)).toBeNull();
    expect(wholeDishOps('Show me recipes that use two spoons of honey tomorrow', meal)).toBeNull();
  });
});
