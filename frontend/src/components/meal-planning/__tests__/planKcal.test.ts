/**
 * Recipes page plan nutrition (10 Oct): one dish is one serving, from the
 * library's database-computed row when there is one and the recipe's own
 * per-serving fields otherwise; meals and the day are sums of servings; the
 * card badge is kcal per 100 g; the day is read against the kcal goal.
 */

jest.mock('@/services/supabase', () => ({ supabase: { from: jest.fn() } }));

import { cardKcalPer100g, dishNutrition, kcalToGoal, sumNutrition, toLibraryNutrition } from '../planKcal';

// Legacy per-serving fields 420 kcal; the library computed 226 for the same dish.
const scramble = { id: 'a1b2c3d4-0000-4000-8000-000000000001', calories: 420, protein: 26, carbs: 22, fats: 28, servings: 3, total_weight_g: 1324 };
const generated = { id: 'gen_1', calories: 300, protein: 10, carbs: 10, fats: 10, servings: 2, total_weight_g: null };
const library = toLibraryNutrition(
  [
    { id: scramble.id, kcal_per_serving: 226, protein_g_per_serving: '15.1', carbs_g_per_serving: '10.7', fat_g_per_serving: '14.3', nutrition_source: 'db_computed' },
    { id: 'model-row', kcal_per_serving: 999, protein_g_per_serving: '1', carbs_g_per_serving: '1', fat_g_per_serving: '1', nutrition_source: 'model' },
  ],
  [scramble.id, 'model-row', 'absent'],
);

it('maps library rows: a computed row keeps its numbers, a model row and an absent id are known to have none', () => {
  expect(library[scramble.id]).toEqual({ kcal: 226, protein: 15.1, carbs: 10.7, fat: 14.3 });
  expect(library['model-row']).toBeNull();
  expect(library.absent).toBeNull();
});

it('a dish is one serving from the library row first, the recipe’s own fields otherwise', () => {
  expect(dishNutrition(scramble, library)).toEqual({ kcal: 226, protein: 15.1, carbs: 10.7, fat: 14.3, source: 'db' });
  expect(dishNutrition(generated, library)).toEqual({ kcal: 300, protein: 10, carbs: 10, fat: 10, source: 'stored' });
  expect(dishNutrition({ id: 'x', calories: 0 }, library)).toBeNull();
  // A library snapshot stores the batch on `calories` (5 × 196 = 980).
  expect(dishNutrition({ id: 'batch', calories: 980, protein: 34, carbs: 154, fats: 22, servings: 5 }, library)).toEqual({
    kcal: 196,
    protein: 7,
    carbs: 31,
    fat: 4,
    source: 'stored',
  });
});

it('a meal or a day adds servings and counts the dishes without a number', () => {
  expect(sumNutrition([scramble, generated], library)).toEqual({ kcal: 526, protein: 25, carbs: 21, fat: 24, counted: 2, total: 2 });
  expect(sumNutrition([scramble, { id: 'x', calories: null }], library)).toMatchObject({ kcal: 226, counted: 1, total: 2 });
  expect(sumNutrition([], library)).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, counted: 0, total: 0 });
});

it('the card badge is kcal per 100 g, absent without a batch weight; the day reads against the goal', () => {
  expect(cardKcalPer100g(scramble)).toBe(95);
  expect(cardKcalPer100g(generated)).toBeNull();
  expect(kcalToGoal(970, 2000)).toBe(1030);
  expect(kcalToGoal(2300, 2000)).toBe(-300);
  expect(kcalToGoal(970, null)).toBeNull();
});
