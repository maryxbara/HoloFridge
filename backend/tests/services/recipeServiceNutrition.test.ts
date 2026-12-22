/**
 * A recipe the generator writes carries the database's numbers for its
 * ingredients_en, or none; the calories it writes itself are never read, and
 * no default or random figure fills the gap.
 */

jest.mock('../../src/services/aiService', () => ({
  callGemini: jest.fn(),
  executeWithFallback: jest.fn(),
  openai: {},
  groq: null,
}));

jest.mock('../../src/services/holoRecipeCardNutrition', () => ({
  ...jest.requireActual('../../src/services/holoRecipeCardNutrition'),
  modelCardNutrition: jest.fn(),
}));

import { recipeService } from '../../src/services/recipeService';
import { callGemini, executeWithFallback } from '../../src/services/aiService';
import { modelCardNutrition } from '../../src/services/holoRecipeCardNutrition';

const callModel = callGemini as jest.MockedFunction<any>;
const fallback = executeWithFallback as jest.MockedFunction<any>;
const cardNutrition = modelCardNutrition as jest.MockedFunction<any>;

function written(extra: Record<string, unknown>) {
  return JSON.stringify({
    title: 'Spinach omelette',
    description: 'A quick omelette with wilted spinach.',
    servings: 2,
    calories: 999,
    protein: 99,
    carbs: 99,
    fats: 99,
    ingredients: [
      { name: 'Eggs', quantity: 3, unit: 'pcs', available: true },
      { name: 'Spinach', quantity: 200, unit: 'g', available: false },
    ],
    steps: [{ number: 1, description: 'Whisk the eggs.' }],
    ...extra,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('recipeService nutrition', () => {
  it('serves the numbers computed from ingredients_en, never the model\'s', async () => {
    callModel.mockResolvedValue(written({
      ingredients_en: [{ name_en: 'egg', grams: 150 }, { name_en: 'spinach', grams: 200 }],
    }));
    cardNutrition.mockResolvedValue({ kcal: 140, protein_g: 11.2, carbs_g: 3.6, fat_g: 7.9 });

    const recipe = await recipeService.generateRecipeFromQueryFast('omelette');

    expect(recipe).toMatchObject({ calories: 140, protein: 11.2, carbs: 3.6, fats: 7.9 });
    expect(cardNutrition).toHaveBeenCalledWith(
      {
        servings: 2,
        ingredients_have: ['Eggs (3 pcs)', 'Spinach (200 g)'],
        ingredients_en: [{ name_en: 'egg', grams: 150 }, { name_en: 'spinach', grams: 200 }],
      },
      'recipe-generator'
    );
  });

  it('serves no numbers when the recipe has no ingredients_en', async () => {
    callModel.mockResolvedValue(written({}));

    const recipe = await recipeService.generateRecipeFromQueryFast('omelette');

    expect(recipe).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
    expect(cardNutrition).not.toHaveBeenCalled();
  });

  it('serves no numbers when the database cannot compute them', async () => {
    callModel.mockResolvedValue(written({ ingredients_en: [{ name_en: 'egg', grams: 150 }] }));
    cardNutrition.mockResolvedValue(null);

    const recipe = await recipeService.generateRecipeFromQueryFast('omelette');

    expect(recipe).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
  });

  it('gives the fallback recipe no numbers when generation fails', async () => {
    fallback.mockRejectedValue(new Error('no provider'));

    const recipe = await recipeService.generateRecipe(['eggs', 'spinach']);

    expect(recipe).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
  });
});
