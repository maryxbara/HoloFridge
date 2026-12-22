/**
 * Chat recipe cards never carry a model's calories: library cards read the
 * row's database nutrition, model-written cards are computed from their English
 * names and grams under the library backfill's gates, and the English list
 * never reaches the client.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import {
  applyRecipeCardNutrition,
  coerceIngredientsEn,
  modelCardNutrition,
  type LibraryNutritionRow,
  type RecipeCardNutritionDeps,
} from '../../src/services/holoRecipeCardNutrition';
import { COOKED_REFS } from '../../src/nutrition/recipeRefs';
import type { GroundOutcome, GroundedFood } from '../../src/nutrition/types';

const food = (name: string, kcal: number, p: number, c: number, f: number, db_source: GroundedFood['db_source'] = 'fatsecret'): GroundedFood => ({
  db_source,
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

const FOODS: Record<string, GroundedFood> = {
  'chicken breast': food('chicken breast', 165, 31, 0, 3.6),
  'cooked rice': food('cooked rice', 130, 2.6, 28, 0.3),
  'olive oil': food('olive oil', 884, 0, 0, 100),
  'bell pepper': food('Bell pepper cream', 81, 0.5, 6.6, 5.6, 'off'),
};

function groundStub(foods: Record<string, GroundedFood> = FOODS) {
  return jest.fn(async (req: { name?: string | null }): Promise<GroundOutcome> => {
    const hit = foods[String(req.name)];
    return hit ? { status: 'matched', food: hit, via: 'fatsecret' } : { status: 'unmatched', reason: 'no_match' };
  });
}

const LIBRARY_ROW: LibraryNutritionRow = {
  id: 'recipe-1',
  total_weight_g: 1200,
  nutrition_source: 'db_computed',
  kcal_per_serving: 412,
  protein_g_per_serving: 31.5,
  carbs_g_per_serving: 40,
  fat_g_per_serving: 12.2,
};

/** Live grounding only: no reviewed USDA row loads. */
const live = (deps: RecipeCardNutritionDeps): RecipeCardNutritionDeps => ({ loadUsdaRows: async () => [], ...deps });

const modelCard = (overrides: Record<string, unknown> = {}) => ({
  type: 'recipe',
  title: 'Chicken and rice',
  servings: 2,
  ingredients_have: ['Курка (400 г)', 'Рис (300 г)'],
  ingredients_need_to_buy: ['Олія (20 г)', 'Сіль'],
  ingredients_en: [
    { name_en: 'chicken breast', grams: 400 },
    { name_en: 'cooked rice', grams: 300 },
    { name_en: 'olive oil', grams: 20 },
  ],
  ...overrides,
});

describe('library cards', () => {
  it('take the row’s per-serving database nutrition and batch weight', async () => {
    const card: any = { type: 'recipe', recipe_id: 'recipe-1', servings: 4, calories: 999, calories_per_100g: 80 };
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', { loadLibraryRows: async () => [LIBRARY_ROW] });

    expect(card).toMatchObject({ calories: 412, protein: 31.5, carbs: 40, fats: 12.2, total_weight_g: 1200 });
    expect(card).not.toHaveProperty('calories_per_100g');
  });

  it('ship with no numbers when the row’s figures were written by a model', async () => {
    const card: any = { type: 'recipe', recipe_id: 'recipe-1', calories: 520, protein: 30 };
    const modelRow = { ...LIBRARY_ROW, nutrition_source: 'model', kcal_per_serving: null };
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', { loadLibraryRows: async () => [modelRow] });

    expect(card).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
  });

  it('ship with no numbers when the library cannot be read, and the answer still goes out', async () => {
    const card: any = { type: 'recipe', recipe_id: 'recipe-1', calories: 520 };
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', {
      loadLibraryRows: async () => { throw new Error('timeout'); },
    });

    expect(card.calories).toBeNull();
  });

  it('treat an id the library does not know as a card with nothing to count', async () => {
    const card: any = { type: 'recipe', recipe_id: 'invented-id', calories: 450 };
    const ground = groundStub();
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', { loadLibraryRows: async () => [], ground });

    expect(card.calories).toBeNull();
    expect(ground).not.toHaveBeenCalled();
  });
});

describe('model-written cards', () => {
  it('are computed per serving from the grounded grams, and the English list is removed', async () => {
    const card: any = modelCard();
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', live({ ground: groundStub() }));

    // (660 + 390 + 177) / 2 servings; math.ts rounds each line first.
    expect(card.calories).toBe(614);
    expect(card.protein).toBe(65.9); // (124 + 7.8) / 2
    expect(card.fats).toBe(17.7); // (14.4 + 0.9 + 20) / 2
    expect(card.total_weight_g).toBeNull();
    expect(card).not.toHaveProperty('ingredients_en');
  });

  it('show nothing when under 90% of the weight is grounded', async () => {
    const { 'chicken breast': _chicken, ...withoutChicken } = FOODS;
    const card: any = modelCard();
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', live({ ground: groundStub(withoutChicken) }));

    expect(card.calories).toBeNull();
    expect(card).not.toHaveProperty('ingredients_en');
  });

  it('show nothing when the English list leaves out a line that has an amount', async () => {
    const ground = groundStub();
    const n = await modelCardNutrition(
      modelCard({ ingredients_en: [{ name_en: 'chicken breast', grams: 400 }, { name_en: 'cooked rice', grams: 300 }] }),
      'u1',
      live({ ground })
    );

    expect(n).toBeNull();
    expect(ground).not.toHaveBeenCalled();
  });

  it('show nothing without an English list', async () => {
    const card: any = modelCard({ ingredients_en: undefined });
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', live({ ground: groundStub() }));

    expect(card.calories).toBeNull();
  });

  it('refuse a product-base hit that is a different food', async () => {
    const n = await modelCardNutrition(
      modelCard({
        ingredients_have: ['Перець (400 г)'],
        ingredients_need_to_buy: [],
        ingredients_en: [{ name_en: 'bell pepper', grams: 400 }],
      }),
      'u1',
      live({ ground: groundStub() })
    );

    expect(n).toBeNull();
  });

  it('look a cooked line up by its full name and never fall back to the dry product', async () => {
    const ground = groundStub({ rice: food('rice', 360, 7, 80, 0.6) });
    const n = await modelCardNutrition(
      modelCard({ ingredients_have: ['Рис (300 г)'], ingredients_need_to_buy: [], ingredients_en: [{ name_en: 'cooked rice', grams: 300 }] }),
      'u1',
      live({ ground })
    );

    expect(n).toBeNull();
    expect(ground.mock.calls.map((c) => c[0].name)).toEqual(['cooked rice']);
  });

  it('judge a product-base hit for a cooked line against the full name', async () => {
    const ground = groundStub({ 'cooked rice': food('Cooked rice', 152, 3, 33, 0.9, 'off') });
    const n = await modelCardNutrition(
      modelCard({ servings: 1, ingredients_have: ['Рис (300 г)'], ingredients_need_to_buy: [], ingredients_en: [{ name_en: 'cooked rice', grams: 300 }] }),
      'u1',
      live({ ground })
    );

    expect(n?.kcal).toBe(456);
  });

  it('use the reviewed cooked row the library uses, without a live lookup', async () => {
    const ground = groundStub({});
    const loadUsdaRows = jest.fn(async (ids: string[]) => ids.map((id) => ({
      id, name: 'Rice, white, long-grain, regular, cooked', kcal_per_100g: 130, protein_per_100g: 2.7, carbs_per_100g: 28.2, fat_per_100g: 0.3,
    })));
    const n = await modelCardNutrition(
      modelCard({ servings: 1, ingredients_have: ['Рис (300 г)'], ingredients_need_to_buy: [], ingredients_en: [{ name_en: 'Cooked rice', grams: 300 }] }),
      'u1',
      { ground, loadUsdaRows }
    );

    expect(loadUsdaRows).toHaveBeenCalledWith([COOKED_REFS.rice.id]);
    expect(ground).not.toHaveBeenCalled();
    expect(n?.kcal).toBe(390);
  });

  it('look a reviewed name up live when its row cannot be read', async () => {
    const ground = groundStub({ 'cooked rice': food('cooked rice', 130, 2.6, 28, 0.3) });
    const n = await modelCardNutrition(
      modelCard({ servings: 1, ingredients_have: ['Рис (300 г)'], ingredients_need_to_buy: [], ingredients_en: [{ name_en: 'cooked rice', grams: 300 }] }),
      'u1',
      { ground, loadUsdaRows: async () => { throw new Error('timeout'); } }
    );

    expect(n?.kcal).toBe(390);
  });

  it('fall back to the bare name for a raw line', async () => {
    const ground = groundStub({ spinach: food('spinach', 23, 2.9, 3.6, 0.4) });
    const n = await modelCardNutrition(
      modelCard({ servings: 1, ingredients_have: ['Шпинат (200 г)'], ingredients_need_to_buy: [], ingredients_en: [{ name_en: 'fresh spinach', grams: 200 }] }),
      'u1',
      live({ ground })
    );

    expect(n?.kcal).toBe(46);
    expect(ground.mock.calls.map((c) => c[0].name)).toEqual(['fresh spinach', 'spinach']);
  });

  it('count a provider failure as unmatched rather than failing the answer', async () => {
    const ground = jest.fn(async () => { throw new Error('provider down'); });
    const card: any = modelCard();
    await applyRecipeCardNutrition({ cards: [card] }, 'u1', live({ ground }));

    expect(card.calories).toBeNull();
  });
});

describe('coerceIngredientsEn', () => {
  it('keeps valid entries, reads numeric strings and the short field names', () => {
    expect(
      coerceIngredientsEn([
        { name_en: 'rolled oats', grams: 80 },
        { name: 'milk', g: '200' },
        { name_en: 'x', grams: 10 },
        { name_en: 'salt', grams: 0 },
        { name_en: 'flour', grams: 'lots' },
        { name_en: 'water', grams: 9000 },
        null,
        'eggs',
      ])
    ).toEqual([
      { name_en: 'rolled oats', grams: 80 },
      { name_en: 'milk', grams: 200 },
    ]);
  });

  it('is undefined for anything but an array', () => {
    expect(coerceIngredientsEn(undefined)).toBeUndefined();
    expect(coerceIngredientsEn('chicken 200 g')).toBeUndefined();
  });
});
