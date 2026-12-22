/**
 * Meal Plan Controller
 * Handles meal plan generation and shopping list creation
 * Premium feature
 */

import { Response } from 'express';
import { mealPlanService, MealPlanPreferences } from '../services/mealPlanService.js';
import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserTier, getUserPlan, type UserTier } from '../utils/userTier.js';
import { giftedPlan } from '../utils/featureGift.js';
import { budgetAIService, type BudgetMealPlanRequest } from '../services/budgetAIService.js';
import { deductIngredients, type RecipeIngredient } from '../services/inventoryDeductionService.js';

/**
 * Check if user is premium.
 *
 * Delegates to getUserPlan rather than reading `is_premium` directly. That
 * column is the pre-tier flag: it is not what a purchase writes any more, so
 * reading it here refused premium features to users who had paid for them,
 * and it knows nothing of the retired tiers that normalizePlanId maps or the
 * comp'd accounts. One definition of "is this user premium", used everywhere.
 */
async function checkPremiumStatus(userId: string): Promise<boolean> {
  return (await giftedPlan(userId, await getUserPlan(userId), 'mealplan.legacy')) === 'premium';
}

/** getUserTier, with the meal plan gift counted as Premium. */
async function mealPlanTier(userId: string | undefined): Promise<UserTier> {
  const tier = await getUserTier(userId);
  return userId && tier !== 'guest' ? giftedPlan(userId, tier, 'mealplan.legacy') : tier;
}

/**
 * Check user tier and enforce restrictions
 */
async function enforceTierRestrictions(
  userId: string | undefined,
  requiresBudget: boolean
): Promise<{ allowed: boolean; tier: 'guest' | 'free' | 'premium'; message?: string }> {
  const tier = await mealPlanTier(userId);
  
  // Guest users: Budget features blocked
  if (tier === 'guest' && requiresBudget) {
    return {
      allowed: false,
      tier: 'guest',
      message: 'Meal planning with budget options is available in Premium.',
    };
  }
  
  // Free users: Limited budget features allowed
  if (tier === 'free' && requiresBudget) {
    return {
      allowed: true,
      tier: 'free',
    };
  }
  
  // Premium users: Full access
  if (tier === 'premium') {
    return {
      allowed: true,
      tier: 'premium',
    };
  }
  
  // Free users without budget: Allowed
  return {
    allowed: true,
    tier: 'free',
  };
}

/**
 * Generate meal plan
 * POST /api/meal-plans/generate
 */
export const generateMealPlan = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const isGuest = !userId;
    
    // Enforce tier restrictions for budget features
    const preferences: MealPlanPreferences = req.body;
    const requiresBudget = !!preferences.budget;
    
    const tierCheck = await enforceTierRestrictions(userId, requiresBudget);
    
    if (!tierCheck.allowed) {
      return res.status(403).json({
        success: false,
        message: tierCheck.message || 'Feature not available for your tier',
        code: 'TIER_RESTRICTION',
        tier: tierCheck.tier,
      });
    }
    
    // Guest users: Block meal planning entirely
    if (isGuest) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required for meal planning',
        code: 'UNAUTHORIZED',
      });
    }
    
    // Validate preferences
    if (!preferences.planType || !preferences.startDate) {
      return res.status(400).json({
        success: false,
        message: 'Plan type and start date are required',
        code: 'INVALID_REQUEST',
      });
    }
    
    if (!['weekly', 'monthly'].includes(preferences.planType)) {
      return res.status(400).json({
        success: false,
        message: 'Plan type must be weekly or monthly',
        code: 'INVALID_REQUEST',
      });
    }
    
    // Validate budget if provided
    if (preferences.budget !== undefined) {
      if (preferences.budget < 0) {
        return res.status(400).json({
          success: false,
          message: 'Budget must be a positive number',
          code: 'INVALID_REQUEST',
        });
      }
    }
    
    // Get user settings for preferences
    const { data: settings } = await supabase
      .from('user_settings')
      .select('diet_type, allergies, disliked_ingredients, weekly_budget, favorite_foods')
      .eq('user_id', userId)
      .single();
    
    // Merge user settings with request preferences
    const fullPreferences: MealPlanPreferences = {
      ...preferences,
      dietType: preferences.dietType || settings?.diet_type,
      allergies: preferences.allergies || settings?.allergies || [],
      dislikedIngredients: preferences.dislikedIngredients || settings?.disliked_ingredients || [],
      favoriteFoods: preferences.favoriteFoods || settings?.favorite_foods || [],
      budget: preferences.budget || settings?.weekly_budget,
    };
    
    // Generate meal plan
    const mealPlan = await mealPlanService.generateMealPlan(userId, fullPreferences);
    
    return res.status(201).json({
      success: true,
      data: mealPlan,
    });
  } catch (error) {
    console.error('Error generating meal plan:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to generate meal plan',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Get meal plan by ID
 * GET /api/meal-plans/:id
 */
export const getMealPlan = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    
    const { id } = req.params;
    const mealPlan = await mealPlanService.getMealPlan(userId, id);
    
    if (!mealPlan) {
      return res.status(404).json({
        success: false,
        message: 'Meal plan not found',
        code: 'NOT_FOUND',
      });
    }
    
    return res.status(200).json({
      success: true,
      data: mealPlan,
    });
  } catch (error) {
    console.error('Error fetching meal plan:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch meal plan',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Get all user meal plans
 * GET /api/meal-plans
 */
export const getUserMealPlans = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    
    const mealPlans = await mealPlanService.getUserMealPlans(userId);
    
    return res.status(200).json({
      success: true,
      data: mealPlans,
    });
  } catch (error) {
    console.error('Error fetching meal plans:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch meal plans',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Update meal plan
 * PUT /api/meal-plans/:id
 */
export const updateMealPlan = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    
    const { id } = req.params;
    const updates = req.body;
    
    const mealPlan = await mealPlanService.updateMealPlan(id, userId, updates);
    
    if (!mealPlan) {
      return res.status(404).json({
        success: false,
        message: 'Meal plan not found',
        code: 'NOT_FOUND',
      });
    }
    
    return res.status(200).json({
      success: true,
      data: mealPlan,
    });
  } catch (error) {
    console.error('Error updating meal plan:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update meal plan',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Generate shopping list from meal plan
 * POST /api/meal-plans/:id/shopping-list
 */
export const generateShoppingList = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    
    // Check premium status
    const isPremium = await checkPremiumStatus(userId);
    if (!isPremium) {
      return res.status(403).json({
        success: false,
        message: 'Premium subscription required for shopping list generation',
        code: 'PREMIUM_REQUIRED',
      });
    }
    
    const { id } = req.params;
    const shoppingList = await mealPlanService.generateShoppingListFromMealPlan(id, userId);
    
    return res.status(200).json({
      success: true,
      data: shoppingList,
    });
  } catch (error) {
    console.error('Error generating shopping list:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to generate shopping list',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Delete meal plan
 * DELETE /api/meal-plans/:id
 */
export const deleteMealPlan = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }
    
    const { id } = req.params;
    const success = await mealPlanService.deleteMealPlan(id, userId);
    
    if (!success) {
      return res.status(404).json({
        success: false,
        message: 'Meal plan not found',
        code: 'NOT_FOUND',
      });
    }
    
    return res.status(200).json({
      success: true,
      message: 'Meal plan deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting meal plan:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete meal plan',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Complete a meal from meal plan (triggers auto-deduction)
 * POST /api/meal-plans/:planId/meals/:mealId/complete
 */
export const completeMeal = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }

    const { planId, mealId } = req.params;

    // Get meal plan
    const mealPlan = await mealPlanService.getMealPlan(userId, planId);
    if (!mealPlan) {
      return res.status(404).json({
        success: false,
        message: 'Meal plan not found',
        code: 'NOT_FOUND',
      });
    }

    // Find the meal
    const meal = mealPlan.meals.find(m => m.date === mealId || m.recipeTitle === mealId);
    if (!meal) {
      return res.status(404).json({
        success: false,
        message: 'Meal not found in plan',
        code: 'NOT_FOUND',
      });
    }

    // Convert meal ingredients to deduction format
    const ingredients: RecipeIngredient[] = meal.ingredients.map(ing => ({
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit,
    }));

    // Deduct ingredients (tier-aware)
    const userTier = await mealPlanTier(userId);
    const deductionResult = await deductIngredients(userId, ingredients, {
      createLeftovers: userTier === 'premium',
      updateExpiration: userTier === 'premium',
      addToShoppingList: userTier === 'premium',
    });

    return res.status(200).json({
      success: deductionResult.success,
      data: {
        meal,
        deduction: deductionResult,
      },
    });
  } catch (error) {
    console.error('Error completing meal:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to complete meal',
      code: 'INTERNAL_ERROR',
    });
  }
};

/**
 * Debug endpoint for Budget AI
 * GET /api/meal-plans/debug/budget-ai
 */
export const debugBudgetAI = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const { days, budget, currency, region } = req.query;
    
    if (!days || !budget) {
      return res.status(400).json({
        success: false,
        message: 'days and budget query parameters are required',
        code: 'INVALID_REQUEST',
      });
    }
    
    const budgetRequest: BudgetMealPlanRequest = {
      days: parseInt(days as string, 10),
      budget: parseFloat(budget as string),
      currency: (currency as string) || 'EUR',
      region: region as string,
    };
    
    const debugInfo = await budgetAIService.getBudgetAIDebugInfo(userId, budgetRequest);
    
    return res.status(200).json({
      success: true,
      data: debugInfo,
    });
  } catch (error) {
    console.error('Error getting budget AI debug info:', error);
    return res.status(500).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to get debug info',
      code: 'INTERNAL_ERROR',
    });
  }
};

