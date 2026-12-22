/**
 * meal_plan_week schema (S21): seven days × three slots, grams only. A model
 * output that carries any nutrition key is refused by the strict zod schema,
 * and the JSON schema itself names no kcal / macro property.
 */

import { FORBIDDEN_NUTRITION_KEYS } from '../../src/ai/schemas/index';
import { MEAL_PLAN_WEEK_JSON_SCHEMA, MealPlanWeekOutput, PLAN_SLOTS } from '../../src/ai/schemas/mealPlanWeek';

import { validWeek } from '../plan/fixtures';

describe('meal_plan_week schema', () => {
  it('accepts a full week', () => {
    expect(MealPlanWeekOutput.safeParse(validWeek()).success).toBe(true);
  });

  it('requires exactly seven days and all three slots', () => {
    const six = validWeek();
    six.days.pop();
    expect(MealPlanWeekOutput.safeParse(six).success).toBe(false);
    const missing: any = validWeek();
    delete missing.days[2].lunch;
    expect(MealPlanWeekOutput.safeParse(missing).success).toBe(false);
  });

  it('names no nutrition key anywhere in the JSON schema', () => {
    const text = JSON.stringify(MEAL_PLAN_WEEK_JSON_SCHEMA).toLowerCase();
    for (const key of FORBIDDEN_NUTRITION_KEYS) expect(text).not.toContain(`"${key.toLowerCase()}"`);
    expect(text).not.toContain('kcal');
    expect(text).not.toContain('calor');
    expect(text).not.toContain('protein');
  });

  it('refuses a slot or ingredient that carries kcal or macros', () => {
    for (const key of ['kcal', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'nutrition']) {
      const withSlotKey: any = validWeek();
      withSlotKey.days[0].dinner[key] = 420;
      expect(MealPlanWeekOutput.safeParse(withSlotKey).success).toBe(false);
      const withIngKey: any = validWeek();
      withIngKey.days[3].lunch.ingredients[0][key] = 99;
      expect(MealPlanWeekOutput.safeParse(withIngKey).success).toBe(false);
    }
  });

  it('bounds grams and minutes', () => {
    const big: any = validWeek();
    big.days[0].breakfast.ingredients[0].grams = 5000;
    expect(MealPlanWeekOutput.safeParse(big).success).toBe(false);
    const slow: any = validWeek();
    slow.days[0].breakfast.minutes = 400;
    expect(MealPlanWeekOutput.safeParse(slow).success).toBe(false);
  });

  it('exports the three slots in day order', () => {
    expect([...PLAN_SLOTS]).toEqual(['breakfast', 'lunch', 'dinner']);
  });
});
