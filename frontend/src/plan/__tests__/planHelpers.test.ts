/**
 * Meal plan v2 helpers (S21): slot status by hour, "—" for ungrounded dishes,
 * what a dish still needs, the week grid grouping.
 */

import { addDays, currentSlot, dayKcal, groundedCount, groupByDate, kcalLabel, missingIngredients, slotStatus, snacksOn, weekDates, weekKcalAverages } from '../helpers';
import type { PlanMeal } from '../types';

const meal = (over: Partial<PlanMeal> = {}): PlanMeal => ({
  version: 2,
  date: '2026-10-07',
  mealType: 'lunch',
  recipeKey: 'plan-soup',
  recipeTitle: 'Soup',
  ingredients: [
    { name: 'Carrot', name_en: 'carrot', grams: 100, inventory_item_id: 'inv-1', db_source: 'fatsecret', db_ref: 'c' },
    { name: 'Lentils', name_en: 'lentils', grams: 80, inventory_item_id: null, db_source: 'fatsecret', db_ref: 'l' },
  ],
  prepTime: 25,
  nutrition: { kcal: 312, protein_g: 14, carbs_g: 50, fat_g: 4 },
  nutrition_source: 'db',
  logged_meal_id: null,
  ...over,
});

describe('slot status by hour', () => {
  it('breakfast before 11, lunch before 16, dinner after', () => {
    expect(currentSlot(8)).toBe('breakfast');
    expect(currentSlot(13)).toBe('lunch');
    expect(currentSlot(19)).toBe('dinner');
  });

  it('due only for the active slot, logged once tapped, empty without a dish', () => {
    expect(slotStatus(meal(), 'lunch', 'lunch')).toBe('due');
    expect(slotStatus(meal(), 'lunch', 'dinner')).toBe('planned');
    expect(slotStatus(meal({ logged_meal_id: 'm1' }), 'lunch', 'lunch')).toBe('logged');
    expect(slotStatus(null, 'lunch', 'lunch')).toBe('empty');
  });
});

describe('numbers', () => {
  const fmt = (k: number) => `${k} kcal`;
  it('shows the database kcal and "—" when the server could not ground the dish', () => {
    expect(kcalLabel(meal(), fmt)).toBe('312 kcal');
    expect(kcalLabel(meal({ nutrition: null, nutrition_source: 'unavailable' }), fmt)).toBe('—');
    expect(kcalLabel(meal({ nutrition_source: 'unavailable' }), fmt)).toBe('—');
    expect(kcalLabel(null, fmt)).toBe('—');
  });

  it('counts grounded slots', () => {
    expect(groundedCount([meal(), meal({ nutrition: null, nutrition_source: 'unavailable' })])).toEqual({ grounded: 1, total: 2 });
  });
});

describe('shopping and grid', () => {
  it('missing ingredients are the ones not drawn from the fridge', () => {
    expect(missingIngredients(meal()).map((i) => i.name)).toEqual(['Lentils']);
  });

  it('groups by date over seven columns and keeps the first dish per slot', () => {
    const dates = weekDates('2026-10-05');
    expect(dates).toHaveLength(7);
    expect(dates[6]).toBe('2026-10-11');
    const grid = groupByDate([meal(), meal({ recipeTitle: 'Second' }), meal({ date: '2026-10-09', mealType: 'dinner' })], dates);
    expect(grid['2026-10-07'].lunch?.recipeTitle).toBe('Soup');
    expect(grid['2026-10-07'].breakfast).toBeNull();
    expect(grid['2026-10-09'].dinner?.recipeTitle).toBe('Soup');
    expect(Object.keys(grid)).toHaveLength(7);
  });

  it('adds days across a month end', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
  });
});

describe('kcal summaries (10 Oct)', () => {
  it('sums a day from its database-grounded dishes and says how many counted', () => {
    const day = dayKcal([meal({ mealType: 'breakfast', nutrition: { kcal: 300, protein_g: 1, carbs_g: 1, fat_g: 1 } }), meal(), null]);
    expect(day).toEqual({ kcal: 612, counted: 2, total: 2 });
    const partial = dayKcal([meal(), meal({ mealType: 'dinner', nutrition: null, nutrition_source: 'unavailable' })]);
    expect(partial).toEqual({ kcal: 312, counted: 1, total: 2 });
    expect(dayKcal([null, null, null])).toEqual({ kcal: 0, counted: 0, total: 0 });
  });

  it('averages each meal over the week and adds the averages into a day; a model dish never counts', () => {
    const meals = [
      meal({ date: '2026-10-05', mealType: 'breakfast', nutrition: { kcal: 300, protein_g: 1, carbs_g: 1, fat_g: 1 } }),
      meal({ date: '2026-10-06', mealType: 'breakfast', nutrition: { kcal: 400, protein_g: 1, carbs_g: 1, fat_g: 1 } }),
      meal({ date: '2026-10-05', mealType: 'lunch', nutrition: { kcal: 500, protein_g: 1, carbs_g: 1, fat_g: 1 } }),
      meal({ date: '2026-10-05', mealType: 'dinner', nutrition: { kcal: 999, protein_g: 1, carbs_g: 1, fat_g: 1 }, nutrition_source: 'model' as any }),
    ];
    expect(weekKcalAverages(meals)).toEqual({ bySlot: { breakfast: 350, lunch: 500, dinner: null, snack: null }, day: 850 });
    expect(weekKcalAverages([])).toEqual({ bySlot: { breakfast: null, lunch: null, dinner: null, snack: null }, day: null });
  });

  it('spreads a top-up snack over the planned days and groups it under its own slot', () => {
    const kcal = (k: number) => ({ kcal: k, protein_g: 1, carbs_g: 1, fat_g: 1 });
    const meals = [
      meal({ date: '2026-10-05', mealType: 'breakfast', nutrition: kcal(400) }),
      meal({ date: '2026-10-06', mealType: 'breakfast', nutrition: kcal(400) }),
      meal({ date: '2026-10-06', mealType: 'snack', nutrition: kcal(300) }),
    ];
    expect(weekKcalAverages(meals)).toEqual({ bySlot: { breakfast: 400, lunch: null, dinner: null, snack: 300 }, day: 550 });
    expect(groupByDate(meals, ['2026-10-06'])['2026-10-06']).toEqual({ breakfast: meals[1], lunch: null, dinner: null });
    expect(snacksOn(meals, '2026-10-06')).toEqual([meals[2]]);
    expect(snacksOn(meals, '2026-10-05')).toEqual([]);
  });
});
