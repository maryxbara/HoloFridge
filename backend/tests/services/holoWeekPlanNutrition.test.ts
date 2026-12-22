/**
 * A meal the model writes for a plan carries the database's numbers for its
 * ingredients_en, or none; the calories it writes itself are never read.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

jest.mock('../../src/services/holoPremiumRecipeMatcher', () => ({
  matchRecipesFromDB: jest.fn().mockResolvedValue([]),
  getFallbackRecipesFromDB: jest.fn().mockResolvedValue([]),
}));

jest.mock('../../src/services/holoRecipeCardNutrition', () => ({
  ...jest.requireActual('../../src/services/holoRecipeCardNutrition'),
  modelCardNutrition: jest.fn(),
}));

import { buildWeekPlanResponse } from '../../src/services/holoWeekPlanService';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { modelCardNutrition } from '../../src/services/holoRecipeCardNutrition';

const callModel = callResponsesAPI as jest.MockedFunction<any>;
const cardNutrition = modelCardNutrition as jest.MockedFunction<any>;

function written(slot: string, title: string, extra: Record<string, unknown>) {
  return {
    slot,
    title,
    time_min: 20,
    difficulty: 'beginner',
    servings: 2,
    ingredients_have: ['Eggs (3)'],
    ingredients_need_to_buy: ['Spinach (200 g)'],
    steps_short: ['Whisk the eggs.', 'Wilt the spinach.', 'Cook together.'],
    ...extra,
  };
}

function params() {
  return {
    userId: 'user-1',
    language: 'en',
    languageName: 'English',
    slots: ['breakfast', 'lunch'],
    days: ['mon'],
    kcalPerDay: null,
    fridgeSnapshot: { items: [], expiring: [], counts: {} },
    userProfile: { diet: '', allergies: [], servings_default: 2, dislikes: [], likes: [], language: 'en' },
    requestId: 'req-1',
    allowGeneration: true,
  } as any;
}

beforeEach(() => {
  jest.clearAllMocks();
  callModel.mockResolvedValue(
    JSON.stringify({
      recipes: [
        written('breakfast', 'Spinach omelette', {
          calories: 999, protein: 99, carbs: 99, fats: 99,
          ingredients_en: [{ name_en: 'eggs', grams: 150 }, { name_en: 'spinach', grams: 200 }],
        }),
        written('lunch', 'Egg and spinach bowl', { calories: 888, protein: 88, carbs: 88, fats: 88 }),
      ],
    })
  );
  cardNutrition.mockImplementation(async (card: any) =>
    card.ingredients_en ? { kcal: 131, protein_g: 11.3, carbs_g: 3.6, fat_g: 7.9 } : null
  );
});

describe('nutrition of a model-written plan meal', () => {
  it('asks for ingredients_en and never for calories', async () => {
    await buildWeekPlanResponse(params());

    const prompt: string = callModel.mock.calls[0][0].systemPrompt;
    expect(prompt).toContain('"ingredients_en"');
    expect(prompt).not.toMatch(/"calories"\s*:/);
  });

  it('carries the computed numbers, or none, and never the model\'s', async () => {
    const response = await buildWeekPlanResponse(params());

    const meals = (response!.cards[0] as any).meals.filter((meal: any) => meal.source === 'generated');
    const bySlot = Object.fromEntries(meals.map((meal: any) => [meal.slot, meal]));
    expect(bySlot.breakfast).toMatchObject({ calories: 131, protein: 11.3, carbs: 3.6, fats: 7.9 });
    expect(bySlot.lunch).toMatchObject({ calories: null, protein: null, carbs: null, fats: null });
    expect(cardNutrition).toHaveBeenCalledWith(
      expect.objectContaining({
        servings: 2,
        ingredients_en: [{ name_en: 'eggs', grams: 150 }, { name_en: 'spinach', grams: 200 }],
      }),
      'user-1'
    );
  });
});
