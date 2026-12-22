import { describe, it, expect } from '@jest/globals';
import { buildMealWeek, matchMealTemplate, matchTraining, MEAL_TEMPLATES, TRAINING, type LibraryRecipe } from '../../src/plans/planLibrary.js';

describe('training plans', () => {
  it('holds 100 plans, every item a Legram exercise', () => {
    expect(TRAINING.plans).toHaveLength(100);
    expect(TRAINING.source).toEqual({ title: 'Legram exercise library', count: 318 });
    for (const p of TRAINING.plans) {
      expect(p.days).toHaveLength(p.days_per_week);
      for (const d of p.days) for (const it of d.items) expect(it.ref).toMatch(/^ex_\d{3}$/);
    }
  });
  it('matches goal, place, days, never harder than asked', () => {
    const p = matchTraining({ goal: 'strength', level: 'beginner', days: 3, place: 'dumbbells' })!;
    expect(p).toMatchObject({ goal: 'strength', level: 'beginner', place: 'dumbbells', days_per_week: 3 });
    const q = matchTraining({ goal: 'muscle', level: 'intermediate', days: 6, place: 'gym' })!;
    expect(q).toMatchObject({ goal: 'muscle', place: 'gym', days_per_week: 5, level: 'intermediate' });
  });
});

describe('meal plans', () => {
  it('holds 100 templates and picks the nearest', () => {
    expect(MEAL_TEMPLATES).toHaveLength(100);
    expect(matchMealTemplate({ kcal: 1750, diet: 'vegetarian', meals: 4 })).toMatchObject({ kcal: 1800, diet: 'vegetarian', meals: 4 });
  });
  it('fills a week from the library, nearest calories, no repeats, honest totals', () => {
    const rows: LibraryRecipe[] = [];
    for (let i = 0; i < 30; i++) {
      rows.push({ id: `b${i}`, title: `B${i}`, meal_type: 'Breakfast', calories: 300 + i * 10, protein: 20 });
      rows.push({ id: `l${i}`, title: `L${i}`, meal_type: 'Lunch', calories: 500 + i * 10, protein: 30 });
      rows.push({ id: `d${i}`, title: `D${i}`, meal_type: 'Dinner', calories: 600 + i * 10, protein: 35 });
    }
    const week = buildMealWeek(matchMealTemplate({ kcal: 1800, diet: 'balanced', meals: 3 }), rows);
    expect(week.days).toHaveLength(7);
    const ids = week.days.flatMap((d) => d.meals.map((m) => m.recipe!.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(week.days[0].kcal).toBe(week.days[0].meals.reduce((s, m) => s + m.recipe!.kcal, 0));
    expect(week.pool).toEqual({ breakfast: 30, lunch: 30, dinner: 30 });
  });
  it('leaves a meal empty rather than invent one', () => {
    const week = buildMealWeek(matchMealTemplate({ kcal: 1400, diet: 'balanced', meals: 4 }), [{ id: 'x', title: 'X', meal_type: 'Lunch', calories: 400, protein: 10 }]);
    expect(week.days[0].meals.find((m) => m.slot === 'snack')!.recipe).toBeNull();
  });
});
