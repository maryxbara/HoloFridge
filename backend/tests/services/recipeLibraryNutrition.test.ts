/**
 * The library serves database nutrition or none; the legacy model columns are
 * never read.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

import { libraryNutritionFields } from '../../src/services/recipeLibraryService';

const legacy = {
  calories: 420,
  protein: 30,
  carbs: 50,
  fats: 12,
  calories_per_100g: 88,
  protein_per_100g: 6.3,
  carbs_per_100g: 10.5,
  fats_per_100g: 2.5,
};

describe('libraryNutritionFields', () => {
  it('serves the database per-serving values over the model columns', () => {
    const fields = libraryNutritionFields({
      ...legacy,
      servings: 4,
      total_weight_g: 1600,
      nutrition_source: 'db_computed',
      kcal_per_serving: 512.4,
      protein_g_per_serving: 31.26,
      carbs_g_per_serving: 40,
      fat_g_per_serving: 18.04,
    });
    expect(fields).toEqual({
      calories: 512,
      protein: 31.3,
      carbs: 40,
      fats: 18,
      // 4 servings of 400 g: per 100 g is a quarter of one serving.
      calories_per_100g: 128,
      protein_per_100g: 7.8,
      carbs_per_100g: 10,
      fats_per_100g: 4.5,
    });
  });

  it('leaves per 100 g empty when the batch weight is unknown', () => {
    const fields = libraryNutritionFields({
      ...legacy,
      servings: 2,
      total_weight_g: null,
      nutrition_source: 'editorial',
      kcal_per_serving: 300,
      protein_g_per_serving: 20,
      carbs_g_per_serving: 30,
      fat_g_per_serving: 10,
    });
    expect(fields.calories).toBe(300);
    expect(fields.calories_per_100g).toBeNull();
    expect(fields.protein_per_100g).toBeNull();
  });

  it('serves no numbers on a row the backfill has not computed, never the model columns', () => {
    const fields = libraryNutritionFields({
      ...legacy,
      servings: 4,
      total_weight_g: 1600,
      nutrition_source: 'model',
      kcal_per_serving: null,
    });
    expect(Object.values(fields).every((v) => v === null)).toBe(true);
  });
});
