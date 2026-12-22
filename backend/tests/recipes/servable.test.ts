/**
 * recipes/servable.ts — the detail page refuses filler, not short or no-cook
 * recipes the cards already show.
 */

import { checkServable, isServable, type ServableRecipe } from '../../src/recipes/servable.js';

const base: ServableRecipe = {
  title: 'Chocolate Protein Chia Pudding',
  ingredients: [{ name: 'Chia seeds' }, { name: 'Coconut drink' }, { name: 'Berries' }],
  steps: [{ number: 1, description: 'Mix everything and chill overnight.' }],
  calories: 270,
  protein: 23,
  carbs: 22,
  fats: 11,
  prep_time_minutes: 10,
  cook_time_minutes: 0,
};

describe('checkServable', () => {
  it('serves a no-cook recipe', () => {
    expect(isServable(checkServable(base))).toBe(true);
  });

  it('serves a heavy festive roast by its per-100 g figures', () => {
    // Roast goose: 8 servings, 5.8 kg — 2158 kcal and 190 g fat a serving, 297 kcal and 26 g fat per 100 g.
    const goose = { ...base, calories: 2158, protein: 92, carbs: 15, fats: 190, servings: 8, total_weight_g: 5803 };
    expect(isServable(checkServable(goose))).toBe(true);
  });

  it('still refuses impossible per-100 g figures', () => {
    expect(checkServable({ ...base, calories: 2000, fats: 250, servings: 1, total_weight_g: 100 }).hasValidNutrition).toBe(false);
  });

  it('serves a short real step', () => {
    expect(isServable(checkServable({ ...base, steps: [{ number: 1, description: 'Top feta.' }] }))).toBe(true);
  });

  it.each([
    ['filler step', { steps: [{ description: 'Serve and enjoy!' }] }, 'hasValidSteps'],
    ['placeholder step', { steps: ['Placeholder step text'] }, 'hasValidSteps'],
    ['empty step', { steps: [{ description: '  ' }] }, 'hasValidSteps'],
    ['no steps', { steps: [] }, 'hasValidSteps'],
    ['one ingredient', { ingredients: [{ name: 'Chia' }] }, 'hasValidIngredients'],
    ['placeholder ingredient', { ingredients: [{ name: 'Placeholder oats' }, { name: 'Milk' }, { name: 'Oats' }] }, 'hasValidIngredients'],
    ['untitled', { title: 'Untitled Recipe' }, 'hasValidTitle'],
    ['short title', { title: 'Tea' }, 'hasValidTitle'],
    ['kcal under 50', { calories: 20 }, 'hasValidNutrition'],
    ['kcal over 2000', { calories: 2400 }, 'hasValidNutrition'],
    ['no prep time', { prep_time_minutes: 0 }, 'hasValidTimes'],
    ['negative cook time', { cook_time_minutes: -1 }, 'hasValidTimes'],
  ] as const)('refuses %s', (_label, patch, field) => {
    const check = checkServable({ ...base, ...(patch as Partial<ServableRecipe>) });
    expect(check[field]).toBe(false);
    expect(isServable(check)).toBe(false);
  });

  it('treats a missing cook time as no cooking', () => {
    expect(isServable(checkServable({ ...base, cook_time_minutes: null }))).toBe(true);
  });
});

describe('isOpenable (3 Dec 2026: recipes always open)', () => {
  it('opens a real recipe whose figures are missing', () => {
    const { isOpenable: open, checkServable: check } = jest.requireActual('../../src/recipes/servable');
    const c = check({ title: 'Fish stew', ingredients: [{ name: 'Cod' }, { name: 'Tomato' }], steps: [{ description: 'Simmer the fish.' }], calories: null, prep_time_minutes: 10 });
    expect(c.hasValidNutrition).toBe(false);
    expect(open(c)).toBe(true);
  });
});
