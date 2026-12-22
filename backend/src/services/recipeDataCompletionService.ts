/**
 * Recipe Data Completion Service
 * Completes missing recipe data: quantities, nutrition, costs, portions
 * Ensures all recipes have complete, realistic, and consistent data
 */

import { supabase } from '../config/supabase.js';
import { calculateNutritionFromIngredients } from './nutritionCalculationService.js';
import { calculateCostFromIngredients } from './costCalculationService.js';
import { inferPortionsFromRecipe } from './portionInferenceService.js';
import { generateMissingQuantities } from './quantityGenerationService.js';

export interface RecipeDataCompletionResult {
  recipeId: string;
  completed: {
    quantities?: boolean;
    nutrition?: boolean;
    cost?: boolean;
    portions?: boolean;
  };
  issues: string[];
}

/**
 * Complete missing data for a single recipe
 */
export async function completeRecipeData(
  recipeId: string,
  options: {
    forceRecalculate?: boolean; // Force recalculation even if data exists
    preserveExisting?: boolean; // Prefer existing data over generated
  } = {}
): Promise<RecipeDataCompletionResult> {
  const result: RecipeDataCompletionResult = {
    recipeId,
    completed: {},
    issues: [],
  };

  try {
    // Fetch recipe from recipes_core
    const { data: recipe, error: fetchError } = await supabase
      .from('recipes_core')
      .select('*')
      .eq('id', recipeId)
      .single();

    if (fetchError || !recipe) {
      result.issues.push(`Recipe not found: ${recipeId}`);
      return result;
    }

    const updates: any = {};
    const preserveExisting = options.preserveExisting !== false;

    // 1. Complete ingredient quantities
    if (!options.forceRecalculate && preserveExisting) {
      // Check if all ingredients have quantities
      const ingredients = recipe.ingredients || [];
      const missingQuantities = ingredients.some(
        (ing: any) => !ing.quantity || ing.quantity === 0 || !ing.unit
      );

      if (missingQuantities) {
        try {
          const completedIngredients = await generateMissingQuantities(
            ingredients,
            recipe.servings || 4,
            recipe.meal_type
          );
          updates.ingredients = completedIngredients;
          result.completed.quantities = true;
        } catch (error: any) {
          result.issues.push(`Failed to complete quantities: ${error.message}`);
        }
      }
    } else if (options.forceRecalculate) {
      try {
        const completedIngredients = await generateMissingQuantities(
          recipe.ingredients || [],
          recipe.servings || 4,
          recipe.meal_type
        );
        updates.ingredients = completedIngredients;
        result.completed.quantities = true;
      } catch (error: any) {
        result.issues.push(`Failed to regenerate quantities: ${error.message}`);
      }
    }

    // 2. Complete portions
    if (!recipe.servings || recipe.servings < 1 || recipe.servings > 20) {
      try {
        const inferredPortions = await inferPortionsFromRecipe(
          recipe.ingredients || [],
          recipe.meal_type
        );
        updates.servings = inferredPortions;
        result.completed.portions = true;
      } catch (error: any) {
        result.issues.push(`Failed to infer portions: ${error.message}`);
      }
    }

    const finalServings = updates.servings || recipe.servings || 4;

    // 3. Complete nutrition data
    const needsNutrition =
      !recipe.calories ||
      !recipe.protein ||
      !recipe.carbs ||
      !recipe.fats ||
      options.forceRecalculate;

    if (needsNutrition) {
      try {
        const nutrition = await calculateNutritionFromIngredients(
          updates.ingredients || recipe.ingredients || [],
          finalServings
        );

        // Only update if missing or force recalculate
        if (!recipe.calories || options.forceRecalculate) {
          updates.calories = nutrition.calories;
        }
        if (!recipe.protein || options.forceRecalculate) {
          updates.protein = nutrition.protein;
        }
        if (!recipe.carbs || options.forceRecalculate) {
          updates.carbs = nutrition.carbs;
        }
        if (!recipe.fats || options.forceRecalculate) {
          updates.fats = nutrition.fats;
        }

        result.completed.nutrition = true;
      } catch (error: any) {
        result.issues.push(`Failed to calculate nutrition: ${error.message}`);
      }
    }

    // 4. Complete cost data (skip for recipes_core as it doesn't have cost_per_serving column)
    // Cost is calculated on-demand in the frontend or stored in recipes table
    // Skip cost completion for recipes_core

    // Apply updates if any
    if (Object.keys(updates).length > 0) {
      updates.updated_at = new Date().toISOString();

      const { error: updateError } = await supabase
        .from('recipes_core')
        .update(updates)
        .eq('id', recipeId);

      if (updateError) {
        result.issues.push(`Failed to update recipe: ${updateError.message}`);
      }
    }

    return result;
  } catch (error: any) {
    result.issues.push(`Unexpected error: ${error.message}`);
    return result;
  }
}

/**
 * Complete data for multiple recipes (batch processing)
 */
export async function completeRecipesDataBatch(
  recipeIds: string[],
  options: {
    forceRecalculate?: boolean;
    preserveExisting?: boolean;
    batchSize?: number;
    onProgress?: (completed: number, total: number) => void;
  } = {}
): Promise<RecipeDataCompletionResult[]> {
  const batchSize = options.batchSize || 10;
  const results: RecipeDataCompletionResult[] = [];

  for (let i = 0; i < recipeIds.length; i += batchSize) {
    const batch = recipeIds.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map((id) => completeRecipeData(id, options))
    );
    results.push(...batchResults);

    if (options.onProgress) {
      options.onProgress(results.length, recipeIds.length);
    }
  }

  return results;
}

/**
 * Audit all recipes and identify missing data
 */
export async function auditRecipesData(): Promise<{
  total: number;
  missingQuantities: number;
  missingNutrition: number;
  missingCost: number;
  missingPortions: number;
  incomplete: string[];
}> {
  // Supabase has a default limit of 1000 rows, so we need to paginate
  const pageSize = 1000;
  let offset = 0;
  let allRecipes: any[] = [];
  let hasMore = true;

  console.log('📋 Fetching all recipes (paginated)...');

  while (hasMore) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, ingredients, calories, protein, carbs, fats, servings')
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(`Failed to fetch recipes: ${error.message}`);
    }

    if (!recipes || recipes.length === 0) {
      hasMore = false;
    } else {
      allRecipes = allRecipes.concat(recipes);
      offset += pageSize;
      hasMore = recipes.length === pageSize;
      process.stdout.write(`\r  Fetched ${allRecipes.length} recipes...`);
    }
  }

  console.log(`\n✅ Total recipes fetched: ${allRecipes.length}`);

  const audit = {
    total: allRecipes.length,
    missingQuantities: 0,
    missingNutrition: 0,
    missingCost: 0,
    missingPortions: 0,
    incomplete: [] as string[],
  };

  for (const recipe of allRecipes) {
    let isIncomplete = false;

    // Check quantities
    const ingredients = recipe.ingredients || [];
    const hasMissingQuantities = ingredients.some(
      (ing: any) => !ing.quantity || ing.quantity === 0 || !ing.unit
    );
    if (hasMissingQuantities) {
      audit.missingQuantities++;
      isIncomplete = true;
    }

    // Check nutrition
    if (!recipe.calories || !recipe.protein || !recipe.carbs || !recipe.fats) {
      audit.missingNutrition++;
      isIncomplete = true;
    }

    // Check cost (skip for recipes_core - cost is calculated on-demand)
    // Cost is not stored in recipes_core table

    // Check portions
    if (!recipe.servings || recipe.servings < 1 || recipe.servings > 20) {
      audit.missingPortions++;
      isIncomplete = true;
    }

    if (isIncomplete) {
      audit.incomplete.push(recipe.id);
    }
  }

  return audit;
}
