/**
 * Meal Plan Service
 * AI-powered meal planning with shopping list generation
 * Premium feature
 */

import { supabase } from '../config/supabase.js';
import { recipeService, Recipe, RecipePreferences } from './recipeService.js';
import { budgetAIService, type BudgetMealPlanRequest, type MealPlanWithBudget } from './budgetAIService.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { checkRecipeForAllergens, validateRecipeSafety } from './allergyDetectionService.js';
import { SupportedLanguageCode, detectLanguage, getLanguageName } from '../utils/languageDetection.js';
import { getUnitLocalizationProfile } from '../utils/unitLocalization.js';
import { isMicroUseProduct } from '../utils/microUseProducts.js';

export interface MealPlanPreferences {
  planType: 'weekly' | 'monthly';
  startDate: string; // YYYY-MM-DD
  budget?: number;
  currency?: string;
  region?: string;
  dietType?: string;
  allergies?: string[];
  dislikedIngredients?: string[];
  favoriteFoods?: string[];
  servings?: number;
  language?: SupportedLanguageCode; // Language for meal plan generation
}

export interface Meal {
  date: string; // YYYY-MM-DD
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  recipeId?: string;
  recipeTitle: string;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    category: string;
  }>;
  cost: number;
  prepTime: number;
  /** From the recipe's computed nutrition; null when it has none. */
  calories: number | null;
}

export interface MealPlan {
  id: string;
  userId: string;
  planType: 'weekly' | 'monthly';
  startDate: string;
  endDate: string;
  meals: Meal[];
  totalBudget: number;
  createdAt: string;
  updatedAt: string;
}

export interface ShoppingListItem {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  estimatedCost?: number;
  price?: number;
  totalItemCost?: number;
  cheaperAlternative?: string;
  alreadyHave?: boolean;
}

/**
 * Calculate end date based on plan type
 */
function calculateEndDate(startDate: string, planType: 'weekly' | 'monthly'): string {
  const start = new Date(startDate);
  const end = new Date(start);
  
  if (planType === 'weekly') {
    end.setDate(start.getDate() + 6); // 7 days total
  } else {
    end.setMonth(start.getMonth() + 1);
    end.setDate(end.getDate() - 1); // Last day of the month
  }
  
  return end.toISOString().split('T')[0];
}

/**
 * Generate dates for meal plan
 */
function generateDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const current = new Date(startDate);
  const end = new Date(endDate);
  
  while (current <= end) {
    dates.push(current.toISOString().split('T')[0]);
    current.setDate(current.getDate() + 1);
  }
  
  return dates;
}

/**
 * Get user's inventory items to avoid duplicates
 */
async function getUserInventory(userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('name')
      .eq('user_id', userId);
    
    if (error) throw error;
    return data?.map(item => item.name.toLowerCase()) || [];
  } catch (error) {
    console.error('Error fetching user inventory:', error);
    return [];
  }
}

/**
 * Generate AI-powered meal plan with budget AI integration
 */
export async function generateMealPlan(
  userId: string,
  preferences: MealPlanPreferences
): Promise<MealPlan> {
  try {
    const { planType, startDate, budget, currency, region, dietType, allergies, dislikedIngredients, favoriteFoods, language } = preferences;
    const userTier = await getUserTier(userId);
    const effectiveLanguage = language || 'en';
    const languageName = getLanguageName(effectiveLanguage);
    const unitProfile = getUnitLocalizationProfile(effectiveLanguage);
    
    // Calculate end date
    const endDate = calculateEndDate(startDate, planType);
    const dates = generateDates(startDate, endDate);
    const days = dates.length;
    
    // If budget is provided, use Budget AI service
    if (budget) {
      try {
        const budgetRequest: BudgetMealPlanRequest = {
          days,
          budget,
          currency: currency || 'EUR',
          region,
          dietType,
          allergies,
          preferences: favoriteFoods,
        };
        
        const budgetPlan = await budgetAIService.generateBudgetMealPlan(userId, budgetRequest);
        
        // Convert budget plan to meal plan format
        const meals: Meal[] = budgetPlan.meals.map(m => ({
          date: m.date,
          mealType: m.mealType,
          recipeTitle: m.recipeTitle,
          ingredients: m.ingredients.map(ing => ({
            name: ing.name,
            quantity: ing.quantity,
            unit: ing.unit,
            category: 'other', // Will be improved
          })),
          cost: m.cost,
          prepTime: 30, // Default, should be from recipe
          calories: null,
        }));
        
        // Save to database
        const { data, error } = await supabase
          .from('meal_plans')
          .insert({
            user_id: userId,
            plan_type: planType,
            start_date: startDate,
            end_date: endDate,
            meals: meals,
            total_budget: budgetPlan.totalCost,
          })
          .select()
          .single();
        
        if (error) throw error;
        
        return {
          id: data.id,
          userId: data.user_id,
          planType: data.plan_type,
          startDate: data.start_date,
          endDate: data.end_date,
          meals: data.meals,
          totalBudget: data.total_budget,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        };
      } catch (budgetError: any) {
        // If budget AI fails or is blocked, fall back to regular generation
        if (budgetError.message?.includes('Premium') || budgetError.message?.includes('available')) {
          throw budgetError; // Re-throw tier restriction errors
        }
        console.warn('[Meal Plan] Budget AI failed, falling back to regular generation:', budgetError);
        // Continue to regular generation below
      }
    }
    
    // Regular meal plan generation (no budget AI)
    // Get user's current inventory
    const inventoryItems = await getUserInventory(userId);
    
    // Calculate budget per meal
    const totalMeals = dates.length * 3; // 3 meals per day (breakfast, lunch, dinner)
    const budgetPerMeal = budget ? budget / totalMeals : 5; // Default $5 per meal
    
    // Generate meals for each day
    const meals: Meal[] = [];
    const mealTypes: Array<'breakfast' | 'lunch' | 'dinner'> = ['breakfast', 'lunch', 'dinner'];
    
    for (const date of dates) {
      for (const mealType of mealTypes) {
        try {
          // Build recipe preferences with language support
          const recipePrefs: RecipePreferences = {
            time: mealType === 'breakfast' ? 15 : mealType === 'lunch' ? 30 : 45,
            difficulty: 'easy',
            cuisine: undefined,
            dietType: dietType,
            allergies: allergies,
            dislikedIngredients: dislikedIngredients,
            budget: budgetPerMeal < 4 ? 'low' : budgetPerMeal <= 10 ? 'medium' : 'premium',
            language: effectiveLanguage, // Pass language to recipe generation
          };
          
          // Generate ingredients list based on meal type and preferences
          const ingredients: string[] = [];
          
          // Add favorite foods occasionally
          if (favoriteFoods && favoriteFoods.length > 0 && Math.random() > 0.5) {
            const randomFavorite = favoriteFoods[Math.floor(Math.random() * favoriteFoods.length)];
            ingredients.push(randomFavorite);
          }
          
          // Add meal-type specific ingredients
          if (mealType === 'breakfast') {
            ingredients.push('eggs', 'bread', 'milk');
          } else if (mealType === 'lunch') {
            ingredients.push('chicken', 'vegetables', 'rice');
          } else {
            ingredients.push('pasta', 'tomatoes', 'cheese');
          }
          
          // Filter out items user already has
          const neededIngredients = ingredients.filter(
            ing => !inventoryItems.includes(ing.toLowerCase())
          );
          
          // Generate recipe
          const recipe = await recipeService.generateRecipe(
            neededIngredients.length > 0 ? neededIngredients : ingredients,
            recipePrefs
          );
          
          // Validate recipe safety against allergies (if allergies specified)
          if (allergies && allergies.length > 0 && userId) {
            const recipeIngredients = recipe.ingredients.map(ing => ing.name);
            const safetyCheck = await validateRecipeSafety(userId, {
              ingredients: recipe.ingredients.map(ing => ({
                name: ing.name,
                quantity: ing.quantity,
                unit: ing.unit,
              })),
              steps: recipe.steps,
            });
            
            // If recipe is unsafe, skip it and try again (up to 3 attempts)
            if (!safetyCheck.isSafe && safetyCheck.riskLevel !== 'low') {
              console.warn(`[Meal Plan] Unsafe recipe detected for ${date} ${mealType}: ${safetyCheck.allergensFound.join(', ')}`);
              // Try generating alternative recipe (skip for now, will be handled by retry logic)
              // For now, we'll skip unsafe recipes
              continue;
            }
          }
          
          // Convert recipe to meal format
          const meal: Meal = {
            date,
            mealType,
            recipeTitle: recipe.title,
            ingredients: recipe.ingredients.map(ing => ({
              name: ing.name,
              quantity: ing.quantity,
              unit: ing.unit,
              category: 'vegetables_fruits', // Default category, should be improved
            })),
            cost: recipe.costPerServing,
            prepTime: recipe.prepTime,
            calories: recipe.calories,
          };
          
          meals.push(meal);
        } catch (error) {
          console.error(`Error generating meal for ${date} ${mealType}:`, error);
          // Add placeholder meal
          meals.push({
            date,
            mealType,
            recipeTitle: `${mealType.charAt(0).toUpperCase() + mealType.slice(1)} Meal`,
            ingredients: [],
            cost: budgetPerMeal,
            prepTime: 30,
            calories: null,
          });
        }
      }
    }
    
    // Calculate total budget
    const totalBudget = meals.reduce((sum, meal) => sum + meal.cost, 0);
    
    // Save to database
    const { data, error } = await supabase
      .from('meal_plans')
      .insert({
        user_id: userId,
        plan_type: planType,
        start_date: startDate,
        end_date: endDate,
        meals: meals,
        total_budget: totalBudget,
      })
      .select()
      .single();
    
    if (error) throw error;
    
    return {
      id: data.id,
      userId: data.user_id,
      planType: data.plan_type,
      startDate: data.start_date,
      endDate: data.end_date,
      meals: data.meals,
      totalBudget: data.total_budget,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch (error) {
    console.error('Error generating meal plan:', error);
    throw new Error('Failed to generate meal plan');
  }
}

/**
 * Get meal plan by ID
 */
export async function getMealPlan(userId: string, planId: string): Promise<MealPlan | null> {
  try {
    const { data, error } = await supabase
      .from('meal_plans')
      .select('*')
      .eq('id', planId)
      .eq('user_id', userId)
      .single();
    
    if (error) throw error;
    if (!data) return null;
    
    return {
      id: data.id,
      userId: data.user_id,
      planType: data.plan_type,
      startDate: data.start_date,
      endDate: data.end_date,
      meals: data.meals,
      totalBudget: data.total_budget,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch (error) {
    console.error('Error fetching meal plan:', error);
    return null;
  }
}

/**
 * Get all meal plans for user
 */
export async function getUserMealPlans(userId: string): Promise<MealPlan[]> {
  try {
    const { data, error } = await supabase
      .from('meal_plans')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false });
    
    if (error) throw error;
    
    return data?.map(plan => ({
      id: plan.id,
      userId: plan.user_id,
      planType: plan.plan_type,
      startDate: plan.start_date,
      endDate: plan.end_date,
      meals: plan.meals,
      totalBudget: plan.total_budget,
      createdAt: plan.created_at,
      updatedAt: plan.updated_at,
    })) || [];
  } catch (error) {
    console.error('Error fetching meal plans:', error);
    return [];
  }
}

/**
 * Update meal plan
 */
export async function updateMealPlan(
  planId: string,
  userId: string,
  updates: Partial<Pick<MealPlan, 'meals' | 'totalBudget'>>
): Promise<MealPlan | null> {
  try {
    const { data, error } = await supabase
      .from('meal_plans')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', planId)
      .eq('user_id', userId)
      .select()
      .single();
    
    if (error) throw error;
    
    return {
      id: data.id,
      userId: data.user_id,
      planType: data.plan_type,
      startDate: data.start_date,
      endDate: data.end_date,
      meals: data.meals,
      totalBudget: data.total_budget,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch (error) {
    console.error('Error updating meal plan:', error);
    return null;
  }
}

/**
 * Generate shopping list from meal plan
 * Aggregates all ingredients, deduplicates, and calculates quantities
 * Includes cost information if available from budget AI
 */
export async function generateShoppingListFromMealPlan(
  planId: string,
  userId: string
): Promise<ShoppingListItem[]> {
  try {
    // Get meal plan
    const mealPlan = await getMealPlan(userId, planId);
    if (!mealPlan) throw new Error('Meal plan not found');
    
    // Get user's current inventory to avoid duplicates
    const inventoryItems = await getUserInventory(userId);
    
    // Check if meal plan has budget data (from budget AI)
    const hasBudgetData = mealPlan.meals.some(m => (m as any).ingredients?.some((ing: any) => ing.cost !== undefined));
    
    // Aggregate ingredients
    const ingredientMap = new Map<string, ShoppingListItem>();
    
    for (const meal of mealPlan.meals) {
      for (const ingredient of meal.ingredients) {
        const key = ingredient.name.toLowerCase();
        
        // Skip if user already has this ingredient
        if (inventoryItems.includes(key)) {
          // Still add to map but mark as alreadyHave
          if (!ingredientMap.has(key)) {
            ingredientMap.set(key, {
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
              category: ingredient.category,
              alreadyHave: true,
            });
          }
          continue;
        }
        
        if (ingredientMap.has(key)) {
          // Add to existing quantity
          const existing = ingredientMap.get(key)!;
          if (existing.unit === ingredient.unit) {
            existing.quantity += ingredient.quantity;
            // Update cost if available
            if ((ingredient as any).cost !== undefined) {
              existing.price = (existing.price || 0) + (ingredient as any).cost;
              existing.totalItemCost = existing.price;
            }
          } else {
            // Different units - create separate entry
            const newKey = `${key}_${ingredient.unit}`;
            ingredientMap.set(newKey, {
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
              category: ingredient.category,
              price: (ingredient as any).cost,
              totalItemCost: (ingredient as any).cost,
            });
          }
        } else {
          // New ingredient
          ingredientMap.set(key, {
            name: ingredient.name,
            quantity: ingredient.quantity,
            unit: ingredient.unit,
            category: ingredient.category,
            price: (ingredient as any).cost,
            totalItemCost: (ingredient as any).cost,
            estimatedCost: (ingredient as any).cost,
          });
        }
      }
    }
    
    // Micro-use products that the user already has → remove from the shopping list
    // (they are typically always in stock and only need repurchase when low)
    for (const [key, item] of ingredientMap) {
      if (isMicroUseProduct(item.name) && item.alreadyHave) {
        ingredientMap.delete(key);
      }
    }

    // Normalize micro-use products to simple purchase units (1 bottle/pack)
    for (const [, item] of ingredientMap) {
      if (isMicroUseProduct(item.name)) {
        item.quantity = 1;
        item.unit = 'pieces';
      }
    }

    // Convert to array and sort by category
    const shoppingList = Array.from(ingredientMap.values()).sort((a, b) => 
      a.category.localeCompare(b.category)
    );
    
    return shoppingList;
  } catch (error) {
    console.error('Error generating shopping list from meal plan:', error);
    throw new Error('Failed to generate shopping list');
  }
}

/**
 * Delete meal plan
 */
export async function deleteMealPlan(planId: string, userId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('meal_plans')
      .delete()
      .eq('id', planId)
      .eq('user_id', userId);
    
    if (error) throw error;
    return true;
  } catch (error) {
    console.error('Error deleting meal plan:', error);
    return false;
  }
}

export const mealPlanService = {
  generateMealPlan,
  getMealPlan,
  getUserMealPlans,
  updateMealPlan,
  generateShoppingListFromMealPlan,
  deleteMealPlan,
};

