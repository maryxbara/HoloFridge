/**
 * plan/library.ts (10 Oct): the week is picked from library rows — one dish
 * per slot of its own meal type, never twice, allergens and dislikes never,
 * seen rows last, database nutrition preferred and the only numbers shown,
 * at most two dishes of one cuisine per day, ingredients scaled to one serving
 * and matched to the fridge.
 */

import { displayIngredientName, hasDbNutrition, libraryIngredients, pickLibraryWeek, slotForMealType, type LibraryRecipe } from '../../src/plan/library';

const NOW = new Date('2026-10-07T12:00:00Z');

function row(i: number, meal_type: string, extra: Partial<LibraryRecipe> = {}): LibraryRecipe {
  return {
    id: `${meal_type}-${i}`,
    recipe_key: `lib-${meal_type}-${i}`,
    title: `${meal_type} ${i}`,
    cuisine: 'italian',
    meal_type,
    diet_type: 'vegetarian',
    tags: [],
    ingredients: [{ name: 'Eggs', quantity: 2, unit: 'pcs' }, { name: 'Spinach - 200 g', quantity: null, unit: 'g' }],
    image_url: `https://img/${meal_type}-${i}.jpg`,
    prep_time_minutes: 5,
    cook_time_minutes: 10,
    servings: 2,
    kcal_per_serving: 300,
    protein_g_per_serving: 12,
    carbs_g_per_serving: 30,
    fat_g_per_serving: 9,
    nutrition_source: 'db_computed',
    created_at: '2026-09-01T00:00:00Z',
    ...extra,
  };
}

function library(n = 8): LibraryRecipe[] {
  return ['breakfast', 'lunch', 'dinner'].flatMap((t) => Array.from({ length: n }, (_, i) => row(i, t)));
}

const base = { inventory: [{ id: 'inv-eggs', name: 'Eggs' }], goals: [] as const, seen: [] as const, startDate: '2026-10-07', now: NOW };

describe('slotForMealType / hasDbNutrition / displayIngredientName', () => {
  it('maps library meal types to plan slots and leaves desserts out', () => {
    expect(slotForMealType('Breakfast')).toBe('breakfast');
    expect(slotForMealType('dinner')).toBe('dinner');
    expect(slotForMealType('snack')).toBe('snack');
    expect(slotForMealType('dessert')).toBeNull();
    expect(slotForMealType(null)).toBeNull();
  });

  it('only db_computed / editorial rows with a kcal figure count as database nutrition', () => {
    expect(hasDbNutrition({ nutrition_source: 'db_computed', kcal_per_serving: 300 })).toBe(true);
    expect(hasDbNutrition({ nutrition_source: 'editorial', kcal_per_serving: '250' as unknown as number })).toBe(true);
    expect(hasDbNutrition({ nutrition_source: 'model', kcal_per_serving: 300 })).toBe(false);
    expect(hasDbNutrition({ nutrition_source: 'db_computed', kcal_per_serving: null })).toBe(false);
  });

  it('shortens a library ingredient line to its name', () => {
    expect(displayIngredientName('Eggs, hard-boiled - 4 large, 200 g (7.05 oz)')).toBe('Eggs, hard-boiled');
    expect(displayIngredientName('Buckwheat flour')).toBe('Buckwheat flour');
  });
});

describe('libraryIngredients', () => {
  it('scales the recipe amounts to one serving, keeps the recipe unit, and references the fridge item that covers a line', () => {
    const out = libraryIngredients(row(0, 'lunch'), base.inventory);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ name: 'Eggs', quantity: 1, unit: 'pcs', inventory_item_id: 'inv-eggs', db_source: null, db_ref: null });
    expect(out[0].grams).toBeGreaterThan(0);
    expect(out[1]).toMatchObject({ name: 'Spinach', grams: 100, quantity: 100, unit: 'g', inventory_item_id: null });
  });
});

describe('pickLibraryWeek', () => {
  it('fills seven days × three slots, each from its own meal type, no dish twice, with photo and recipe id', () => {
    const meals = pickLibraryWeek({ ...base, candidates: library() });
    expect(meals).toHaveLength(21);
    expect(new Set(meals.map((m) => m.recipeKey)).size).toBe(21);
    expect(meals.every((m) => m.source === 'library' && m.image_url && m.recipe_id && m.recipeTitle.startsWith(m.mealType))).toBe(true);
    expect(meals.map((m) => m.date).filter((d, i, a) => a.indexOf(d) === i)).toHaveLength(7);
    expect(meals[0]).toMatchObject({ date: '2026-10-07', mealType: 'breakfast', nutrition_source: 'db', nutrition: { kcal: 300, protein_g: 12, carbs_g: 30, fat_g: 9 }, calories: 0, prepTime: 15 });
  });

  it('leaves a slot empty rather than filling it with another meal type', () => {
    const meals = pickLibraryWeek({ ...base, candidates: library().filter((r) => r.meal_type !== 'breakfast') });
    expect(meals).toHaveLength(14);
    expect(meals.some((m) => m.mealType === 'breakfast')).toBe(false);
  });

  it('never plans an allergen or a disliked ingredient', () => {
    const candidates = [...library(), row(99, 'dinner', { ingredients: [{ name: 'Peanut sauce', quantity: 50, unit: 'g' }], nutrition_source: 'db_computed' })];
    const meals = pickLibraryWeek({ ...base, candidates, allergens: ['egg'] });
    expect(meals).toHaveLength(1);
    expect(meals[0].recipeKey).toBe('lib-dinner-99');
    expect(pickLibraryWeek({ ...base, candidates, allergens: ['egg'], dislikes: ['peanut'] })).toHaveLength(0);
  });

  it("a row without database nutrition ships with nutrition null and never the library's model figure", () => {
    const candidates = library(3).map((r) => ({ ...r, nutrition_source: 'model', kcal_per_serving: 777 }));
    const meals = pickLibraryWeek({ ...base, candidates });
    expect(meals).toHaveLength(9);
    expect(meals.every((m) => m.nutrition === null && m.nutrition_source === 'unavailable')).toBe(true);
  });

  it('prefers rows with database nutrition over a slightly closer fridge match', () => {
    const inventory = ['Eggs', 'Rice', 'Spinach', 'Milk'].map((name) => ({ id: `inv-${name}`, name }));
    const line = (name: string) => ({ name, quantity: 100, unit: 'g' });
    const candidates = [
      row(0, 'dinner', { nutrition_source: 'model', ingredients: ['Eggs', 'Rice', 'Spinach', 'Milk'].map(line) }), // 4 of 4 at home, no numbers
      row(1, 'dinner', { ingredients: ['Eggs', 'Rice', 'Spinach', 'Tofu'].map(line) }), // 3 of 4 at home, numbers
    ];
    const meals = pickLibraryWeek({ ...base, inventory, candidates });
    expect(meals[0].recipeKey).toBe('lib-dinner-1');
    expect(meals[1].recipeKey).toBe('lib-dinner-0');
  });

  it('uses rows inside the seen windows only after every unseen row of that slot', () => {
    const seen = [
      { recipe_key: 'lib-breakfast-0', shown_at: '2026-10-05T12:00:00.000Z', cooked: false },
      { recipe_key: 'lib-breakfast-1', shown_at: '2026-09-01T12:00:00.000Z', cooked: false }, // outside the window
    ];
    const meals = pickLibraryWeek({ ...base, seen, candidates: library(8) });
    const breakfasts = meals.filter((m) => m.mealType === 'breakfast').map((m) => m.recipeKey);
    expect(breakfasts).toHaveLength(7);
    expect(breakfasts).not.toContain('lib-breakfast-0');
    expect(breakfasts).toContain('lib-breakfast-1');
    const few = pickLibraryWeek({ ...base, seen, candidates: library(7) });
    expect(few.filter((m) => m.mealType === 'breakfast').map((m) => m.recipeKey)).toContain('lib-breakfast-0');
  });

  it('holds a day to two dishes of one cuisine when another cuisine is available, and relaxes only when it is not', () => {
    const thai = (n: number) => ['breakfast', 'lunch', 'dinner'].flatMap((t) => Array.from({ length: n }, (_, i) => row(20 + i, t, { cuisine: 'thai' })));
    const meals = pickLibraryWeek({ ...base, candidates: [...library(8), ...thai(7)] });
    expect(meals).toHaveLength(21);
    for (const date of new Set(meals.map((m) => m.date))) {
      const cuisines = meals.filter((m) => m.date === date).map((m) => m.cuisine);
      expect(cuisines.filter((c) => c === 'italian').length).toBeLessThanOrEqual(2);
      expect(cuisines.filter((c) => c === 'thai').length).toBeLessThanOrEqual(2);
    }
    // Only one Thai dish per type: most days have no choice, and a full day beats an empty slot.
    const scarce = pickLibraryWeek({ ...base, candidates: [...library(8), ...thai(1)] });
    expect(scarce).toHaveLength(21);
  });

  it('a 1400 kcal goal picks a day near 1400, a 2500 goal picks a heavier day', () => {
    const light = (t: string, i: number) => row(i, t, { kcal_per_serving: 200, cuisine: 'italian' });
    const mid = (t: string, i: number) => row(i, t, { kcal_per_serving: 450, cuisine: 'thai' });
    const heavy = (t: string, i: number) => row(i, t, { kcal_per_serving: 800, cuisine: t === 'breakfast' ? 'mexican' : t === 'lunch' ? 'greek' : 'indian' });
    const candidates = ['breakfast', 'lunch', 'dinner'].flatMap((t) => [light(t, 0), mid(t, 1), heavy(t, 2)]);
    const dayOf = (target: number) => {
      const meals = pickLibraryWeek({ ...base, candidates, kcalTarget: target, dates: ['2026-10-07'] });
      return meals.reduce((n, m) => n + (m.nutrition?.kcal ?? 0), 0);
    };
    expect(dayOf(1400)).toBeGreaterThanOrEqual(1200);
    expect(dayOf(1400)).toBeLessThanOrEqual(1600);
    expect(dayOf(2500)).toBeGreaterThanOrEqual(2200);
    expect(dayOf(2500)).toBeGreaterThan(dayOf(1400));
  });

  it('adds the snack that closes the gap when three dishes fall short of the goal', () => {
    const mains = ['breakfast', 'lunch', 'dinner'].map((t, i) => row(0, t, { kcal_per_serving: 350, cuisine: ['greek', 'thai', 'indian'][i] }));
    const snacks = [row(0, 'snack', { kcal_per_serving: 120 }), row(1, 'snack', { kcal_per_serving: 340 }), row(2, 'snack', { kcal_per_serving: 600 })];
    const meals = pickLibraryWeek({ ...base, candidates: [...mains, ...snacks], kcalTarget: 1400, dates: ['2026-10-07'] });
    expect(meals.map((m) => m.mealType)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
    expect(meals[3].recipe_id).toBe('snack-1');
    expect(meals.reduce((n, m) => n + (m.nutrition?.kcal ?? 0), 0)).toBe(1390);
  });

  it('adds a second snack when one is not enough, and repeats a snack at most three times a week', () => {
    const mains = ['breakfast', 'lunch', 'dinner'].flatMap((t, i) => Array.from({ length: 7 }, (_, j) => row(j, t, { kcal_per_serving: 300, cuisine: `${['greek', 'thai', 'indian'][i]}-${j}` })));
    const snacks = [row(0, 'snack', { kcal_per_serving: 250, cuisine: 's0' }), row(1, 'snack', { kcal_per_serving: 240, cuisine: 's1' })];
    const meals = pickLibraryWeek({ ...base, candidates: [...mains, ...snacks], kcalTarget: 1400 });
    const monday = meals.filter((m) => m.date === '2026-10-07');
    expect(monday.filter((m) => m.mealType === 'snack').map((m) => m.recipe_id)).toEqual(['snack-0', 'snack-1']);
    expect(monday.reduce((n, m) => n + (m.nutrition?.kcal ?? 0), 0)).toBe(1390);
    const uses = (id: string) => meals.filter((m) => m.recipe_id === id).length;
    expect(uses('snack-0')).toBe(3);
    expect(uses('snack-1')).toBe(3);
  });

  it('averages the week to the goal: a short day is made up on the days after it', () => {
    const kcals = [180, 260, 330, 410, 470, 520, 590, 640, 300, 380];
    const candidates = ['breakfast', 'lunch', 'dinner'].flatMap((t, i) => kcals.map((k, j) => row(j, t, { kcal_per_serving: k, cuisine: `c${i}-${j}` })));
    for (const goal of [1400, 1100]) {
      const meals = pickLibraryWeek({ ...base, candidates, kcalTarget: goal });
      const average = meals.reduce((n, m) => n + (m.nutrition?.kcal ?? 0), 0) / 7;
      expect(Math.abs(average - goal)).toBeLessThanOrEqual(goal * 0.03);
    }
  });

  it('adds no snack when the day already meets the goal or there is no goal', () => {
    const mains = ['breakfast', 'lunch', 'dinner'].map((t, i) => row(0, t, { kcal_per_serving: 450, cuisine: ['greek', 'thai', 'indian'][i] }));
    const candidates = [...mains, row(0, 'snack', { kcal_per_serving: 200 })];
    expect(pickLibraryWeek({ ...base, candidates, kcalTarget: 1400, dates: ['2026-10-07'] }).some((m) => m.mealType === 'snack')).toBe(false);
    expect(pickLibraryWeek({ ...base, candidates, dates: ['2026-10-07'] }).some((m) => m.mealType === 'snack')).toBe(false);
  });

  it('uses the localized title when one is given', () => {
    const meals = pickLibraryWeek({ ...base, candidates: library(1), titles: new Map([['lunch-0', 'Обід 0']]) });
    expect(meals.find((m) => m.mealType === 'lunch')?.recipeTitle).toBe('Обід 0');
  });
});
