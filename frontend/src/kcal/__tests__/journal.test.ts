/**
 * S16 journal helpers: week start / stats / bars, slot grouping with
 * subtotals, "today after this", pin placement, live macros and the saved
 * meal template. Every number is a sum or a ratio of server values.
 */

import { barShare, editedMealBody, editedMealKcal, editedMealMacros, groupBySlot, isSelectableDay, macroShare, mealLabel, mealQuantity, placePins, previewMacros, previewTitle, templateFromPreview, todayAfter, weekStart, weekStats } from '../journal';
import type { Meal, WeekDay } from '../types';

const meal = (slot: Meal['slot'], kcal: number, over: Partial<Meal> = {}): Meal => ({
  id: `${slot}-${kcal}`,
  slot,
  eaten_at: '2026-10-06T10:00:00.000Z',
  kcal,
  protein_g: 0,
  carbs_g: 0,
  fat_g: 0,
  kcal_low: null,
  kcal_high: null,
  source: 'product',
  recipe_key: null,
  inventory_updated: false,
  items: [],
  ...over,
});

describe('week', () => {
  it('weekStart is the Monday of the week (Sunday belongs to the week before)', () => {
    expect(weekStart('2026-10-06')).toBe('2026-10-05'); // Tuesday
    expect(weekStart('2026-10-05')).toBe('2026-10-05'); // Monday
    expect(weekStart('2026-10-11')).toBe('2026-10-05'); // Sunday
    expect(weekStart('2026-10-12')).toBe('2026-10-12');
  });

  it('weekStats averages logged days only, counts days in target and scales to max(target, bars)', () => {
    const days: WeekDay[] = [
      { date: '2026-10-05', kcal: 1800, protein_g: 0, carbs_g: 0, fat_g: 0, meals: 3 },
      { date: '2026-10-06', kcal: 2400, protein_g: 0, carbs_g: 0, fat_g: 0, meals: 2 },
      { date: '2026-10-07', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: 0 },
    ];
    expect(weekStats(days, 2100)).toEqual({ average: 2100, inTarget: 1, logged: 2, max: 2400 });
    expect(weekStats(days, null)).toEqual({ average: 2100, inTarget: null, logged: 2, max: 2400 });
    expect(weekStats([], 2100)).toEqual({ average: null, inTarget: 0, logged: 0, max: 2100 });
    expect(barShare(1200, 2400)).toBe(0.5);
    expect(barShare(5000, 2400)).toBe(1);
    expect(barShare(100, 0)).toBe(0);
    expect(isSelectableDay('2026-10-06', '2026-10-06')).toBe(true);
    expect(isSelectableDay('2026-10-07', '2026-10-06')).toBe(false);
  });
});

describe('day', () => {
  it('groups every journal slot in order with the server kcal summed, empty slots kept', () => {
    const groups = groupBySlot([meal('lunch', 385), meal('breakfast', 410), meal('lunch', 80), meal('snack', 95.4)]);
    expect(groups.map((g) => g.slot)).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
    expect(groups.map((g) => g.kcal)).toEqual([410, 465, 95, 0]);
    expect(groups[3].meals).toEqual([]);
  });

  it('labels a row by its items and shows the quantity only when it is unambiguous', () => {
    const items = (names: string[], grams = 100) => names.map((name, i) => ({ id: `i${i}`, meal_id: 'm', name, grams, input_amount: null, input_unit: 'g', confidence: 'high' as const, db_source: 'fatsecret' as const, db_ref: '1', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }));
    expect(mealLabel(meal('lunch', 1, { items: items(['Lentil soup']) }), 'Product')).toBe('Lentil soup');
    expect(mealLabel(meal('lunch', 1, { items: items(['A', 'B', 'C', 'D']) }), 'Product')).toBe('A, B +2');
    expect(mealLabel(meal('lunch', 1), 'Photo')).toBe('Photo');
    expect(mealQuantity(meal('lunch', 1, { items: items(['Soup'], 350) }), 'portion')).toBe('350 g');
    expect(mealQuantity(meal('lunch', 1, { items: items(['A', 'B']) }), 'portion')).toBeNull();
    expect(mealQuantity(meal('lunch', 1, { source: 'recipe', items: [{ ...items(['Borscht'])[0], input_amount: 1.5 }] }), 'portion')).toBe('1½ portion');
    expect(macroShare(62, 110)).toBeCloseTo(0.5636, 3);
    expect(macroShare(62, null)).toBeNull();
    expect(macroShare(200, 110)).toBe(1);
  });
});

describe('edit meal', () => {
  const item = (id: string, grams: number, kcal: number) => ({ id, meal_id: 'm', name: id, grams, input_amount: null, input_unit: 'g', confidence: 'high' as const, db_source: 'fatsecret' as const, db_ref: '1', kcal, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const product = meal('breakfast', 300, { items: [item('a', 100, 200), item('b', 50, 100)] });
  const recipe = meal('dinner', 160, { source: 'recipe', recipe_key: 'borscht', items: [{ ...item('r', 1, 160), input_amount: 0.5, input_unit: 'serving' }] });
  const none = { grams: {}, removed: {} };

  it('builds a PATCH body only from what changed; items list every kept row', () => {
    expect(editedMealBody(product, { slot: 'breakfast', portion: 1, ...none })).toBeNull();
    expect(editedMealBody(product, { slot: 'lunch', portion: 1, ...none })).toEqual({ slot: 'lunch' });
    expect(editedMealBody(product, { slot: 'breakfast', portion: 1, grams: { a: 150 }, removed: {} })).toEqual({ items: [{ id: 'a', grams: 150 }, { id: 'b', grams: 50 }] });
    expect(editedMealBody(product, { slot: 'breakfast', portion: 1, grams: {}, removed: { b: true } })).toEqual({ items: [{ id: 'a', grams: 100 }] });
    // the same grams typed again is not a change; a recipe meal sends a portion, never items
    expect(editedMealBody(product, { slot: 'breakfast', portion: 1, grams: { a: 100 }, removed: {} })).toBeNull();
    expect(editedMealBody(recipe, { slot: 'dinner', portion: 0.5, ...none })).toBeNull();
    expect(editedMealBody(recipe, { slot: 'dinner', portion: 1.5, grams: { r: 5 }, removed: {} })).toEqual({ portion: 1.5 });
  });

  it('previews kcal by scaling the stored figures; the server has the last word', () => {
    expect(editedMealKcal(product, { portion: 1, ...none })).toBe(300);
    expect(editedMealKcal(product, { portion: 1, grams: { a: 150 }, removed: {} })).toBe(400);
    expect(editedMealKcal(product, { portion: 1, grams: {}, removed: { a: true } })).toBe(100);
    expect(editedMealKcal(recipe, { portion: 1.5, ...none })).toBe(480);
  });

  it('previews macros the same way, and recipe meals have no plate grams', () => {
    const rich = meal('lunch', 300, {
      protein_g: 20,
      carbs_g: 30,
      fat_g: 10,
      items: [
        { ...item('a', 100, 200), protein_g: 14, carbs_g: 20, fat_g: 6 },
        { ...item('b', 50, 100), protein_g: 6, carbs_g: 10, fat_g: 4 },
      ],
    });
    expect(editedMealMacros(rich, { portion: 1, ...none })).toEqual({ protein_g: 20, carbs_g: 30, fat_g: 10, grams: 150 });
    expect(editedMealMacros(rich, { portion: 1, grams: { a: 50 }, removed: {} })).toEqual({ protein_g: 13, carbs_g: 20, fat_g: 7, grams: 100 });
    expect(editedMealMacros(rich, { portion: 1, grams: {}, removed: { b: true } })).toEqual({ protein_g: 14, carbs_g: 20, fat_g: 6, grams: 100 });
    const recipeMeal = meal('dinner', 160, { source: 'recipe', protein_g: 12, carbs_g: 20, fat_g: 4, items: [{ ...item('r', 1, 160), input_amount: 0.5, input_unit: 'serving' }] });
    expect(editedMealMacros(recipeMeal, { portion: 1.5, ...none })).toEqual({ protein_g: 36, carbs_g: 60, fat_g: 12, grams: 0 });
  });
});

describe('photo result', () => {
  const items = [
    { idx: 0, name: 'Chicken', grams: 150, protein_g: 46, carbs_g: 0, fat_g: 5, db_source: 'fatsecret' as const, db_ref: '1' },
    { idx: 1, name: 'Quinoa', grams: 100, protein_g: 4, carbs_g: 21, fat_g: 2, db_source: 'off' as const, db_ref: '2' },
    { idx: 2, name: 'Mystery', grams: 50, protein_g: 9, carbs_g: 9, fat_g: 9, db_source: 'unmatched' as const, db_ref: null },
  ];

  it('today after this is the sum of two server totals', () => {
    expect(todayAfter(1240, 520)).toBe(1760);
    expect(todayAfter(-5, 520)).toBe(520);
  });

  it('places pins from a bbox centre when given, else evenly along the frame without overlap', () => {
    const even = placePins([{ idx: 0 }, { idx: 1 }, { idx: 2 }, { idx: 3 }]);
    expect(even.map((p) => p.y)).toEqual([0.2, 0.4, 0.6, 0.8]);
    expect(even.map((p) => p.x)).toEqual([0.3, 0.62, 0.3, 0.62]);
    expect(placePins([{ idx: 7 }])).toEqual([{ idx: 7, x: 0.5, y: 0.5 }]);
    const fromBox = placePins([{ idx: 1, bbox: { x: 0.1, y: 0.2, w: 0.4, h: 0.2 } }])[0];
    expect(fromBox.x).toBeCloseTo(0.3, 6);
    expect(fromBox.y).toBeCloseTo(0.3, 6);
    expect(placePins([{ idx: 1, bbox: { x: 0.9, y: 0.9, w: 0.2, h: 0.2 } }])[0]).toEqual({ idx: 1, x: 0.92, y: 0.92 });
  });

  it('live macros scale each server item by its grams ratio and the serving, skipping unmatched and removed rows', () => {
    expect(previewMacros(items, {})).toEqual({ protein_g: 50, carbs_g: 21, fat_g: 7 });
    expect(previewMacros(items, { 0: 75 })).toEqual({ protein_g: 27, carbs_g: 21, fat_g: 5 });
    expect(previewMacros(items, {}, { 1: true })).toEqual({ protein_g: 46, carbs_g: 0, fat_g: 5 });
    expect(previewMacros(items, {}, {}, 0.5)).toEqual({ protein_g: 25, carbs_g: 11, fat_g: 4 });
    expect(previewTitle(items)).toBe('Chicken · Quinoa');
  });

  it('a saved template keeps only matched rows and the picked grams, never nutrition', () => {
    const tpl = templateFromPreview(items, { 0: 200 }, (i) => items[i].idx);
    expect(tpl).toEqual([
      { name: 'Chicken', grams: 200, db_source: 'fatsecret', db_ref: '1' },
      { name: 'Quinoa', grams: 100, db_source: 'off', db_ref: '2' },
    ]);
    expect(JSON.stringify(tpl)).not.toMatch(/protein|kcal/);
  });
});
