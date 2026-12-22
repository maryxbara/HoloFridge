/**
 * Holo Chat Recipe Engine
 * 
 * DB-only recipe search and ranking for chat suggestions.
 * No AI generation - only searches existing recipes in the database.
 * 
 * Features:
 * - Search by ingredients (prioritizes expiring items)
 * - Filter by allergies and diet type
 * - Rank by inventory match and missing ingredients
 * - Returns recipe cards with "Add missing to shopping list" action
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { firstAllergenConflict, profileAllergens, recipeIngredientNames } from '../utils/allergenFilter.js';
import { dietFit, goalFromDietType } from '../recipes/diets.js';
import type { HoloChatContext } from './holoChatContextService.js';
import type { Slots } from './holoChatIntentRouter.js';

/**
 * Recipe card for chat response
 */
export interface RecipeCard {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  prepTime?: number;
  cookTime?: number;
  totalTime?: number;
  servings?: number;
  calories?: number;
  ingredients: Array<{
    name: string;
    quantity?: number;
    unit?: string;
  }>;
  matchedIngredients: string[];
  missingIngredients: string[];
  usesExpiringItems: string[];
  matchScore: number;
  dietType?: string;
  tags?: string[];
}

/**
 * Recipe search options
 */
interface RecipeSearchOptions {
  context: HoloChatContext;
  slots: Slots;
  locale: string;
  limit?: number;
}

/**
 * Normalize ingredient name for matching
 */
function normalizeIngredient(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-zA-Zа-яА-ЯіІїЇєЄ0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

function normalizeChickenTerm(s: string): string {
  const n = normalizeIngredient(s);
  if (!n.includes('chicken') && !n.includes('кур') && !n.includes('куряч') && !n.includes('kurczak')) return n;
  return 'chicken';
}

/**
 * Check if ingredient matches (fuzzy)
 */
function ingredientMatches(recipeIngredient: string, inventoryItem: string): boolean {
  const normalizedRecipe = normalizeIngredient(recipeIngredient);
  const normalizedInventory = normalizeIngredient(inventoryItem);
  
  // Exact match
  if (normalizedRecipe === normalizedInventory) return true;
  
  // Contains match (e.g., "chicken breast" contains "chicken")
  if (normalizedRecipe.includes(normalizedInventory)) return true;
  if (normalizedInventory.includes(normalizedRecipe)) return true;
  
  // Chicken breast / fillet / file equivalence
  const recipeChicken = normalizeChickenTerm(recipeIngredient);
  const invChicken = normalizeChickenTerm(inventoryItem);
  if (recipeChicken === 'chicken' && invChicken === 'chicken') return true;
  
  // Word-level match (any word matches)
  const recipeWords = normalizedRecipe.split(' ');
  const inventoryWords = normalizedInventory.split(' ');
  
  for (const rw of recipeWords) {
    if (rw.length < 3) continue;
    for (const iw of inventoryWords) {
      if (iw.length < 3) continue;
      if (rw === iw || rw.startsWith(iw) || iw.startsWith(rw)) {
        return true;
      }
    }
  }
  
  return false;
}

/**
 * Check if recipe conflicts with allergies
 *
 * Defers to the shared gate rather than keeping a second keyword map: this one
 * had no entry for a cheese named only as "Mozzarella" or "Skyr", and read
 * "coconut milk" and "almond flour" as dairy and gluten. Two lists that answer
 * the same safety question drift, and only one of them gets fixed.
 */
function hasAllergyConflict(
  recipeIngredients: Array<{ name: string }>,
  allergies: string[]
): boolean {
  const allergens = profileAllergens(allergies);
  if (allergens.length === 0) return false;
  return firstAllergenConflict(recipeIngredientNames({ ingredients: recipeIngredients }), allergens) !== null;
}

/**
 * Whether the recipe is allowed under the member's diet.
 *
 * Shared with the library (recipes/diets.ts): the five labelled diets go by
 * label, every other diet — keto, GAPS, low-FODMAP, halal, … — by the
 * ingredient list. A diet nobody recognises filters nothing. Soft goals only
 * re-rank, which `dietFitScore` feeds into the ordering below.
 */
function matchesDietType(recipe: any, dietType?: string): boolean {
  const goal = goalFromDietType(dietType);
  if (!goal) return true;
  return dietFit(recipe, [goal]) !== null;
}

/** 0..1 share of the member's soft diet goal the recipe meets; 1 without a diet. */
function dietFitScore(recipe: any, dietType?: string): number {
  const goal = goalFromDietType(dietType);
  if (!goal) return 1;
  return dietFit(recipe, [goal]) ?? 0;
}

/**
 * Calculate recipe match score
 */
function calculateMatchScore(
  recipe: any,
  inventoryItems: string[],
  expiringItems: string[]
): {
  score: number;
  matchedIngredients: string[];
  missingIngredients: string[];
  usesExpiringItems: string[];
} {
  const recipeIngredients: Array<{ name: string }> = recipe.ingredients || [];
  const matchedIngredients: string[] = [];
  const missingIngredients: string[] = [];
  const usesExpiringItems: string[] = [];
  
  for (const ingredient of recipeIngredients) {
    const ingredientName = ingredient.name;
    let matched = false;
    
    // Check against inventory
    for (const invItem of inventoryItems) {
      if (ingredientMatches(ingredientName, invItem)) {
        matchedIngredients.push(ingredientName);
        matched = true;
        
        // Check if it's an expiring item
        for (const expItem of expiringItems) {
          if (ingredientMatches(ingredientName, expItem)) {
            usesExpiringItems.push(ingredientName);
            break;
          }
        }
        break;
      }
    }
    
    if (!matched) {
      missingIngredients.push(ingredientName);
    }
  }
  
  // Calculate score
  // Base: matched ingredients count
  let score = matchedIngredients.length * 10;
  
  // Bonus: uses expiring items (high priority)
  score += usesExpiringItems.length * 25;
  
  // Penalty: missing ingredients
  score -= missingIngredients.length * 5;
  
  // Bonus: high match percentage
  const matchPercentage = recipeIngredients.length > 0
    ? matchedIngredients.length / recipeIngredients.length
    : 0;
  score += matchPercentage * 20;
  
  // Bonus: recipe quality score if available
  if (recipe.quality_score) {
    score += recipe.quality_score * 0.1;
  }
  
  return {
    score: Math.max(0, score),
    matchedIngredients,
    missingIngredients,
    usesExpiringItems,
  };
}

/**
 * Search recipes based on user context and slots
 */
export async function searchRecipes(options: RecipeSearchOptions): Promise<RecipeCard[]> {
  const { context, slots, locale, limit = 5 } = options;
  
  try {
    // Build search ingredients from context
    const inventoryItems = Object.values(context.inventory.itemsIndex).map(item => item.name);
    const expiringItems = context.inventory.expiringSoon.map(item => item.name);
    
    // Prioritize expiring items for search
    const searchIngredients = expiringItems.length > 0
      ? expiringItems.slice(0, 5)
      : inventoryItems.slice(0, 10);
    
    // If user specified ingredients in slots, use those
    const userIngredients = slots.items || (slots.itemName ? [slots.itemName] : []);
    const finalSearchIngredients = userIngredients.length > 0
      ? userIngredients
      : searchIngredients;
    
    logger.info({
      searchIngredients: finalSearchIngredients,
      expiringCount: expiringItems.length,
      inventoryCount: inventoryItems.length,
      locale,
    }, 'Searching recipes');
    
    if (finalSearchIngredients.length === 0) {
      logger.info('No ingredients to search with, returning empty');
      return [];
    }
    
    // Build search query
    // Search in both recipes and recipe_translations tables
    let recipes: any[] = [];
    
    // Try to get translated recipes first
    const { data: translatedRecipes, error: translatedError } = await supabase
      .from('recipe_translations')
      .select(`
        recipe_id,
        title,
        description,
        ingredients,
        steps,
        recipes!inner (
          id,
          image_url,
          prep_time,
          cook_time,
          servings,
          calories,
          protein,
          carbs,
          fats,
          tags,
          meal_type,
          diet_type
        )
      `)
      .eq('lang_code', locale)
      .limit(100);
    
    if (translatedError) {
      logger.warn({ error: translatedError.message }, 'Error fetching translated recipes, falling back to main table');
    }
    
    if (translatedRecipes && translatedRecipes.length > 0) {
      // Merge translated data with recipe data
      recipes = translatedRecipes.map((tr: any) => ({
        id: tr.recipe_id,
        title: tr.title,
        description: tr.description,
        ingredients: tr.ingredients,
        steps: tr.steps,
        image_url: tr.recipes?.image_url,
        prep_time: tr.recipes?.prep_time,
        cook_time: tr.recipes?.cook_time,
        servings: tr.recipes?.servings,
        calories: tr.recipes?.calories,
        protein: tr.recipes?.protein,
        carbs: tr.recipes?.carbs,
        fats: tr.recipes?.fats,
        tags: tr.recipes?.tags,
        meal_type: tr.recipes?.meal_type,
        diet_type: tr.recipes?.diet_type,
      }));
    } else {
      // Fallback to main recipes table
      const { data: mainRecipes, error: mainError } = await supabase
        .from('recipes')
        .select('*')
        .limit(100);
      
      if (mainError) {
        logger.error({ error: mainError.message }, 'Error fetching recipes');
        return [];
      }
      
      recipes = mainRecipes || [];
    }
    
    logger.info({ totalRecipes: recipes.length }, 'Fetched recipes from database');
    
    // Filter and score recipes
    const scoredRecipes: Array<RecipeCard & { rawScore: number }> = [];
    
    for (const recipe of recipes) {
      // Skip if no ingredients
      if (!recipe.ingredients || !Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
        continue;
      }
      
      // Check allergy conflicts
      if (hasAllergyConflict(recipe.ingredients, context.user.allergies || [])) {
        continue;
      }
      
      // Check diet type match
      if (!matchesDietType(recipe, context.user.dietType)) {
        continue;
      }
      
      // Calculate match score
      const { score, matchedIngredients, missingIngredients, usesExpiringItems } = calculateMatchScore(
        recipe,
        inventoryItems,
        expiringItems
      );
      
      // Only include recipes with some match
      if (score <= 0 && matchedIngredients.length === 0) {
        continue;
      }
      
      // Apply time constraint if specified
      if (slots.recipeConstraints?.timeLimit) {
        const totalTime = (recipe.prep_time || 0) + (recipe.cook_time || 0);
        if (totalTime > slots.recipeConstraints.timeLimit) {
          continue;
        }
      }
      
      scoredRecipes.push({
        id: recipe.id,
        title: recipe.title,
        description: recipe.description,
        imageUrl: recipe.image_url,
        prepTime: recipe.prep_time,
        cookTime: recipe.cook_time,
        totalTime: (recipe.prep_time || 0) + (recipe.cook_time || 0),
        servings: recipe.servings,
        // No calories: this table's figures were written by a model and none
        // of its rows has database nutrition in recipes_core.
        ingredients: recipe.ingredients,
        matchedIngredients,
        missingIngredients,
        usesExpiringItems,
        matchScore: score,
        dietType: recipe.diet_type,
        tags: recipe.tags,
        rawScore: score,
      });
    }
    
    // Sort by score (highest first); a recipe that fits the member's soft
    // diet goal outranks one that only matches the fridge as well.
    const fitOf = new Map(scoredRecipes.map((r) => [r.id, dietFitScore({ ...r, diet_type: r.dietType }, context.user.dietType)]));
    scoredRecipes.sort((a, b) => (fitOf.get(b.id)! - fitOf.get(a.id)!) || b.rawScore - a.rawScore);
    
    // Return top results
    const results = scoredRecipes.slice(0, limit).map(({ rawScore, ...card }) => card);

    logger.info({
      resultsCount: results.length,
      topScore: results[0]?.matchScore,
    }, 'Recipe search completed');
    
    return results;
  } catch (error: any) {
    logger.error({ error: error?.message, stack: error?.stack }, 'Error searching recipes');
    return [];
  }
}

/**
 * Get missing ingredients for a recipe
 */
export async function getRecipeMissingIngredients(
  recipeId: string,
  context: HoloChatContext,
  locale: string
): Promise<Array<{ name: string; quantity?: number; unit?: string }>> {
  try {
    // Get recipe
    const { data: recipe, error } = await supabase
      .from('recipes')
      .select('ingredients')
      .eq('id', recipeId)
      .single();
    
    if (error || !recipe) {
      logger.error({ recipeId, error: error?.message }, 'Error fetching recipe for missing ingredients');
      return [];
    }
    
    const recipeIngredients: Array<{ name: string; quantity?: number; unit?: string }> = recipe.ingredients || [];
    const inventoryItems = Object.values(context.inventory.itemsIndex).map(item => item.name);
    
    // Find missing ingredients
    const missing: Array<{ name: string; quantity?: number; unit?: string }> = [];
    
    for (const ingredient of recipeIngredients) {
      let found = false;
      for (const invItem of inventoryItems) {
        if (ingredientMatches(ingredient.name, invItem)) {
          found = true;
          break;
        }
      }
      if (!found) {
        missing.push({
          name: ingredient.name,
          quantity: ingredient.quantity,
          unit: ingredient.unit,
        });
      }
    }
    
    return missing;
  } catch (error: any) {
    logger.error({ recipeId, error: error?.message }, 'Error getting missing ingredients');
    return [];
  }
}

/**
 * Add missing ingredients from a recipe to shopping list
 */
export async function addMissingIngredientsToShoppingList(
  recipeId: string,
  context: HoloChatContext,
  locale: string
): Promise<{ success: boolean; addedCount: number; error?: string }> {
  try {
    const missing = await getRecipeMissingIngredients(recipeId, context, locale);
    
    if (missing.length === 0) {
      return { success: true, addedCount: 0 };
    }
    
    // Get or create shopping list for user
    let shoppingListId = context.shoppingList.listId;
    
    if (!shoppingListId) {
      // Create new shopping list
      const { data: newList, error: createError } = await supabase
        .from('shopping_lists')
        .insert({
          user_id: context.user.id,
          name: 'Shopping List',
        })
        .select('id')
        .single();
      
      if (createError || !newList) {
        logger.error({ error: createError?.message }, 'Error creating shopping list');
        return { success: false, addedCount: 0, error: 'Failed to create shopping list' };
      }
      
      shoppingListId = newList.id;
    }
    
    // Add missing ingredients to shopping list
    const itemsToAdd = missing.map(ingredient => ({
      shopping_list_id: shoppingListId,
      name: ingredient.name,
      quantity: ingredient.quantity || 1,
      unit: ingredient.unit,
      checked: false,
    }));
    
    const { error: insertError } = await supabase
      .from('shopping_list_items')
      .insert(itemsToAdd);
    
    if (insertError) {
      logger.error({ error: insertError.message }, 'Error adding items to shopping list');
      return { success: false, addedCount: 0, error: 'Failed to add items' };
    }
    
    logger.info({ recipeId, addedCount: missing.length }, 'Added missing ingredients to shopping list');
    
    return { success: true, addedCount: missing.length };
  } catch (error: any) {
    logger.error({ recipeId, error: error?.message }, 'Error adding missing ingredients');
    return { success: false, addedCount: 0, error: error?.message };
  }
}
