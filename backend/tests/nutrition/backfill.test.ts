/**
 * nutrition/backfill.ts: name cleaning, weight confidence, and the decision
 * gates that keep a recipe at nutrition_source='model' unless the database
 * values cover it.
 */

import {
  cleanIngredientName,
  collectIngredientKeys,
  cookedKey,
  decideRecipe,
  quotaPlan,
  trustOutcome,
  weighIngredient,
  type RecipeRow,
} from '../../src/nutrition/backfill';
import { COOKED_REFS, RECIPE_INGREDIENT_REFS, plainProductMatch } from '../../src/nutrition/recipeRefs';
import type { GroundOutcome, GroundedFood } from '../../src/nutrition/types';

const food = (name: string, kcal: number, p: number, c: number, f: number): GroundedFood => ({
  db_source: 'fatsecret',
  db_ref: name,
  name,
  brand: null,
  kcal_100g: kcal,
  protein_100g: p,
  carbs_100g: c,
  fat_100g: f,
  serving_g: null,
  serving_label: null,
  barcode: null,
});
const matched = (f: GroundedFood): GroundOutcome => ({ status: 'matched', food: f, via: 'cache' });

const outcomes = new Map<string, GroundOutcome>([
  ['chicken breast', matched(food('chicken breast', 165, 31, 0, 3.6))],
  ['rice', matched(food('rice', 130, 2.7, 28, 0.3))],
  ['olive oil', matched(food('olive oil', 884, 0, 0, 100))],
  ['salt', { status: 'unmatched', reason: 'no_match' }],
]);

describe('cleanIngredientName', () => {
  it.each([
    ['Cooked potatoes, cubes - 1200 g (42.33 oz)', 'potatoes'],
    ['2 large eggs', 'eggs'],
    ['Olive oil (extra virgin)', 'olive oil'],
    ['Salt, to taste', 'salt'],
    ['Chicken breast, boneless skinless, diced', 'chicken breast'],
    ['Йогурт натуральний 2,5%', 'йогурт натуральний'],
    [null, ''],
  ])('%p → %p', (input, expected) => {
    expect(cleanIngredientName(input)).toBe(expected);
  });
});

describe('weighIngredient', () => {
  it('weights are exact for gram units and amounts in the name', () => {
    expect(weighIngredient({ name: 'rice', quantity: 200, unit: 'g' })).toMatchObject({ grams: 200, confidence: 'exact' });
    expect(weighIngredient({ name: 'Cooked potatoes - 1200 g (42.33 oz)', quantity: null, unit: '' })).toMatchObject({ grams: 1200, confidence: 'exact' });
    expect(weighIngredient({ name: 'beef', quantity: 1, unit: 'lb' })).toMatchObject({ grams: 453.6, confidence: 'exact' });
  });
  it('volumes and known pieces come from the table', () => {
    expect(weighIngredient({ name: 'olive oil', quantity: 2, unit: 'tbsp' })).toMatchObject({ grams: 30, confidence: 'table' });
    expect(weighIngredient({ name: 'eggs', quantity: 2, unit: 'pcs' })).toMatchObject({ grams: 100, confidence: 'table' });
  });
  it('blind 50 g per piece is a guess; nothing weighable is none', () => {
    expect(weighIngredient({ name: 'mystery item', quantity: 3, unit: '' })).toMatchObject({ grams: 150, confidence: 'guess' });
    expect(weighIngredient({ name: 'salt to taste', quantity: null, unit: '' })).toMatchObject({ grams: 0, confidence: 'none' });
  });
});

describe('decideRecipe', () => {
  const base: RecipeRow = {
    id: 'r1',
    servings: 2,
    ingredients: [
      { name: 'Chicken breast', quantity: 300, unit: 'g' },
      { name: 'Rice', quantity: 200, unit: 'g' },
      { name: 'Olive oil', quantity: 1, unit: 'tbsp' },
      { name: 'Salt, to taste', quantity: null, unit: '' },
    ],
    nutrition_source: 'model',
  };

  it('computes per serving from database values with math.ts', () => {
    const d = decideRecipe(base, outcomes);
    // 300 g chicken = 495 kcal / 93 P / 10.8 F, 200 g rice = 260 kcal / 5.4 P / 56 C / 0.6 F,
    // 15 g oil = 132.6 kcal / 15 F → totals 887.6 / 98.4 / 56 / 26.4, halved for 2 servings.
    expect(d).toMatchObject({ status: 'computed', perServing: { kcal: 444, protein_g: 49.2, carbs_g: 28, fat_g: 13.2 }, groundedShare: 1, guessedShare: 0, batchGrams: 515 });
    expect(d.unmatched).toEqual([]);
  });

  it('never touches editorial rows', () => {
    expect(decideRecipe({ ...base, nutrition_source: 'editorial' }, outcomes)).toMatchObject({ status: 'skipped', reason: 'editorial' });
  });

  it('needs integer servings and ingredients', () => {
    expect(decideRecipe({ ...base, servings: 0 }, outcomes)).toMatchObject({ reason: 'no_servings' });
    expect(decideRecipe({ ...base, servings: 2.5 }, outcomes)).toMatchObject({ reason: 'no_servings' });
    expect(decideRecipe({ ...base, ingredients: [] }, outcomes)).toMatchObject({ reason: 'no_ingredients' });
    expect(decideRecipe({ ...base, ingredients: [{ name: 'salt', quantity: null, unit: '' }] }, outcomes)).toMatchObject({ reason: 'no_weight' });
  });

  it('an ungrounded ingredient that carries weight lowers coverage below 90 % → skipped, reported', () => {
    const row: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Dragon fruit', quantity: 200, unit: 'g' }] };
    const d = decideRecipe(row, outcomes);
    expect(d).toMatchObject({ status: 'skipped', reason: 'coverage_low' });
    expect(d.unmatched).toEqual(['dragon fruit']);
  });

  it('a small ungrounded garnish is tolerated', () => {
    const row: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Parsley', quantity: 10, unit: 'g' }] };
    expect(decideRecipe(row, outcomes)).toMatchObject({ status: 'computed', unmatched: ['parsley'] });
  });

  it('too much guessed weight → weights_guessed', () => {
    const row: RecipeRow = {
      ...base,
      ingredients: [{ name: 'Chicken breast', quantity: 100, unit: 'g' }, { name: 'Rice', quantity: 4, unit: 'pcs' }],
    };
    expect(decideRecipe(row, outcomes)).toMatchObject({ status: 'skipped', reason: 'weights_guessed' });
  });

  it('a cooked or canned line never takes a dry catalog reference; a plain line does', () => {
    const lentils = { ...food('lentils', 352, 24.6, 63.4, 1.06), db_source: 'catalog' as const };
    const withLentils = new Map(outcomes).set('lentils', matched(lentils));
    const cooked: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Lentils, cooked - 300 g', quantity: null, unit: '' }] };
    expect(decideRecipe(cooked, withLentils)).toMatchObject({ status: 'skipped', reason: 'coverage_low', unmatched: ['lentils'] });
    const dry: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Lentils', quantity: 80, unit: 'g' }] };
    expect(decideRecipe(dry, withLentils)).toMatchObject({ status: 'computed', unmatched: [] });
    const fatsecretCooked = new Map(outcomes).set('lentils', matched(food('lentils', 116, 9, 20, 0.4)));
    expect(decideRecipe(cooked, fatsecretCooked)).toMatchObject({ status: 'computed' });
  });

  it('a cooked line uses the cooked reference when the outcomes carry one', () => {
    const lentils = { ...food('lentils', 352, 24.6, 63.4, 1.06), db_source: 'catalog' as const };
    const cookedLentils = { ...food('Lentils, cooked', 116, 9.02, 20.1, 0.38), db_source: 'catalog' as const };
    const withBoth = new Map(outcomes).set('lentils', matched(lentils)).set(cookedKey('lentils'), matched(cookedLentils));
    const row: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Lentils, cooked - 300 g', quantity: null, unit: '' }] };
    // 887.6 + 300 g × 116 = 348 → 1235.6 kcal for 2 servings.
    expect(decideRecipe(row, withBoth)).toMatchObject({ status: 'computed', perServing: { kcal: 618 }, unmatched: [] });
    const dry: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Lentils', quantity: 80, unit: 'g' }] };
    // 80 g × 352 = 281.6 → 1169.2 / 2.
    expect(decideRecipe(dry, withBoth)).toMatchObject({ status: 'computed', perServing: { kcal: 585 } });
  });

  it('a cooked line never takes a dry product-base pack either', () => {
    const polenta = { ...food('Polenta', 352, 8, 75, 1.5), db_source: 'off' as const };
    const row: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Cooked polenta', quantity: 900, unit: 'g' }] };
    expect(decideRecipe(row, new Map(outcomes).set('polenta', matched(polenta)))).toMatchObject({ status: 'skipped', reason: 'coverage_low', unmatched: ['polenta'] });
  });

  it('an ingredient reviewed as having no trusted source blocks the recipe even when light', () => {
    const row: RecipeRow = { ...base, ingredients: [...base.ingredients!, { name: 'Light coconut milk', quantity: 40, unit: 'g' }] };
    expect(decideRecipe(row, outcomes)).toMatchObject({ status: 'skipped', reason: 'coverage_low', detail: 'light coconut milk has no trusted source' });
  });

  it('implausible density is refused', () => {
    const dense = new Map(outcomes).set('ghee', matched(food('ghee', 920, 0, 0, 100)));
    const row: RecipeRow = { ...base, servings: 1, ingredients: [{ name: 'Ghee', quantity: 10, unit: 'g' }] };
    // 92 kcal per serving but 920 kcal / 100 g → above the band the client believes.
    expect(decideRecipe(row, dense)).toMatchObject({ status: 'skipped', reason: 'implausible' });
    const tiny: RecipeRow = { ...base, servings: 100 };
    expect(decideRecipe(tiny, outcomes)).toMatchObject({ status: 'skipped', reason: 'implausible' });
  });
});

describe('trustOutcome', () => {
  const off = (name: string, kcal: number, p: number, c: number, f: number): GroundOutcome =>
    ({ status: 'matched', food: { ...food(name, kcal, p, c, f), db_source: 'off' }, via: 'holo_db' } as GroundOutcome);

  it('keeps a product-base hit whose name is the key', () => {
    expect(trustOutcome('cherry tomatoes', off('Cherry tomatoes', 26, 1.6, 4.9, 0))).toMatchObject({ status: 'matched' });
  });

  it.each([
    ['water broth', 'Coconut water', 19, 0, 4.6, 0],
    ['bell pepper', 'Bell pepper cream', 81, 0.5, 6.6, 5.6],
    ['green onion', 'Green onion chips', 518, 7.1, 54.1, 30.6],
  ])('refuses %p → %p (a different food)', (key, name, kcal, p, c, f) => {
    expect(trustOutcome(key, off(name, kcal, p, c, f))).toEqual({ status: 'unmatched', reason: 'no_match' });
  });

  it('refuses values that do not add up and keys reviewed as untrusted', () => {
    expect(trustOutcome('kefir', off('Kefir', 400, 3, 4, 1))).toMatchObject({ status: 'unmatched' });
    expect(trustOutcome('light coconut milk', off('Light coconut milk', 172, 2, 3, 17))).toMatchObject({ status: 'unmatched' });
  });

  it('leaves catalog and FatSecret outcomes alone', () => {
    const fs = matched(food('Coconut water', 19, 0, 4.6, 0));
    expect(trustOutcome('water broth', fs)).toBe(fs);
  });
});

describe('recipeRefs', () => {
  it('plainProductMatch allows plurals and a subset of the key words', () => {
    expect(plainProductMatch('egg whites', 'Egg white')).toBe(true);
    expect(plainProductMatch('tuna in water', 'Tuna')).toBe(true);
    expect(plainProductMatch('napa cabbage', 'Napa Cabbage Kimchi')).toBe(false);
    expect(plainProductMatch('salt', '')).toBe(false);
  });

  it('every reference is a USDA row id and cooked references only cover cooked-able staples', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    for (const ref of [...Object.values(RECIPE_INGREDIENT_REFS), ...Object.values(COOKED_REFS)]) {
      expect(ref.id).toMatch(uuid);
      expect(ref.row.length).toBeGreaterThan(3);
    }
    for (const ref of Object.values(COOKED_REFS)) expect(ref.row).toMatch(/cooked|boiled/i);
    for (const key of [...Object.keys(RECIPE_INGREDIENT_REFS), ...Object.keys(COOKED_REFS)]) expect(cleanIngredientName(key)).toBe(key);
  });
});

describe('plan helpers', () => {
  it('collects distinct cleaned keys with counts', () => {
    const keys = collectIngredientKeys([
      { id: 'a', servings: 1, ingredients: [{ name: '2 large eggs' }, { name: 'Salt, to taste' }] },
      { id: 'b', servings: 1, ingredients: [{ name: 'Eggs' }, { name: 'x' }] },
    ]);
    expect([...keys.entries()]).toEqual([
      ['eggs', 2],
      ['salt', 1],
    ]);
  });

  it('quota plan sizes the run in days', () => {
    expect(quotaPlan(10606, 3000, 500, 4500)).toEqual({
      recipes: 10606,
      distinctIngredients: 3000,
      alreadyCached: 500,
      toLookUp: 2500,
      estimatedCalls: 3000,
      dailyBudget: 4500,
      daysNeeded: 1,
    });
    expect(quotaPlan(1, 10, 20, 100).toLookUp).toBe(0);
    expect(quotaPlan(1, 10, 0, 0).daysNeeded).toBe(Infinity);
  });
});
