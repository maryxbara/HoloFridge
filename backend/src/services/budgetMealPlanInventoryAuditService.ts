/**
 * Budget + Meal Plan + Inventory Audit Service
 * Comprehensive testing and validation of budget-aware meal planning with inventory integration
 */

import { supabase } from '../config/supabase.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { budgetAIService, type BudgetMealPlanRequest, type MealPlanWithBudget } from './budgetAIService.js';
import { mealPlanService, type MealPlan, type Meal } from './mealPlanService.js';
import { deductIngredients, type RecipeIngredient, type DeductionResult } from './inventoryDeductionService.js';
import { cookWithWhatYouHave, type CookWithWhatYouHaveResponse } from './cookWithWhatYouHaveService.js';

export interface BudgetMealPlanLoopAuditResult {
  success: boolean;
  userTier: UserTier;
  timestamp: string;
  
  // Budget settings
  weeklyBudget: number;
  currency: string;
  householdSize: number;
  
  // Meal plan generation
  mealPlanGenerated: boolean;
  mealPlanId?: string;
  plannedCost: number;
  budgetLimit: number;
  overBudget: boolean;
  budgetExceededBy?: number;
  budgetRemaining?: number;
  mealsCount: number;
  
  // Shopping list
  shoppingListGenerated: boolean;
  shoppingListItems: Array<{
    name: string;
    quantity: number;
    unit: string;
    price: number;
    totalItemCost: number;
    alreadyHave?: boolean;
  }>;
  shoppingListTotalCost: number;
  
  // Inventory usage
  inventoryUsed: Array<{
    name: string;
    quantity: number;
    unit: string;
    costSaved: number;
  }>;
  inventorySavings: number;
  
  // Dynamic budget adjustments
  budgetAdjustments: Array<{
    originalBudget: number;
    newBudget: number;
    adjustmentType: 'increase' | 'decrease';
    planUpdated: boolean;
    costBefore: number;
    costAfter: number;
    recipesReplaced: number;
  }>;
  
  // Batch auto-deduction (Premium)
  batchDeductions: Array<{
    recipesCooked: string[];
    deductionResult: DeductionResult;
    totalIngredientsDeducted: number;
    leftoversCreated: number;
    shortagesDetected: number;
  }>;
  
  // Extreme budget scenarios
  extremeBudgetTests: Array<{
    scenario: string;
    budget: number;
    people: number;
    days: number;
    feasible: boolean;
    minimumCost?: number;
    warning?: string;
    planGenerated: boolean;
  }>;
  
  // Use-what-you-have optimization
  useWhatYouHaveTests: Array<{
    inventoryItems: string[];
    budget: number;
    optimized: boolean;
    inventoryUsage: number;
    newPurchases: number;
    costSavings: number;
  }>;
  
  // Synergy evaluation
  synergyEvaluation: {
    budgetRespected: boolean;
    inventoryOptimized: boolean;
    shoppingListAccurate: boolean;
    deductionsCorrect: boolean;
    costAccuracy: number; // Percentage
    overallScore: number; // 0-100
  };
  
  // Performance metrics
  processingTimeMs: number;
  errors: string[];
  warnings: string[];
}

/**
 * Run comprehensive budget-mealplan-inventory audit
 */
export async function runBudgetMealPlanInventoryAudit(
  userId: string | undefined,
  options?: {
    weeklyBudget?: number;
    currency?: string;
    householdSize?: number;
    testExtremeBudgets?: boolean;
    testBatchDeduction?: boolean;
  }
): Promise<BudgetMealPlanLoopAuditResult> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  
  const result: BudgetMealPlanLoopAuditResult = {
    success: false,
    userTier,
    timestamp: new Date().toISOString(),
    weeklyBudget: options?.weeklyBudget || 60,
    currency: options?.currency || 'EUR',
    householdSize: options?.householdSize || 2,
    mealPlanGenerated: false,
    plannedCost: 0,
    budgetLimit: options?.weeklyBudget || 60,
    overBudget: false,
    mealsCount: 0,
    shoppingListGenerated: false,
    shoppingListItems: [],
    shoppingListTotalCost: 0,
    inventoryUsed: [],
    inventorySavings: 0,
    budgetAdjustments: [],
    batchDeductions: [],
    extremeBudgetTests: [],
    useWhatYouHaveTests: [],
    synergyEvaluation: {
      budgetRespected: false,
      inventoryOptimized: false,
      shoppingListAccurate: false,
      deductionsCorrect: false,
      costAccuracy: 0,
      overallScore: 0,
    },
    processingTimeMs: 0,
    errors: [],
    warnings: [],
  };
  
  try {
    // Guest tier: Limited testing
    if (userTier === 'guest') {
      result.errors.push('Budget-aware meal planning requires Free tier or above');
      result.processingTimeMs = Date.now() - startTime;
      return result;
    }
    
    // Step 1: Weekly Budget + Meal Plan Loop
    await testWeeklyBudgetMealPlanLoop(userId, result, options);
    
    // Step 2: Dynamic Budget Adjustments (userTier is non-guest here; guest returns early above)
    await testDynamicBudgetAdjustments(userId, result);
    
    // Step 3: Use What You Have + Budget Optimization
    await testUseWhatYouHaveWithBudget(userId, result, options);
    
    // Step 4: Extreme Budget Scenarios
    if (options?.testExtremeBudgets !== false && userTier === 'premium') {
      await testExtremeBudgetScenarios(userId, result);
    }
    
    // Step 5: Batch Auto-Deduction (Premium)
    if (options?.testBatchDeduction !== false && userTier === 'premium') {
      await testBatchAutoDeduction(userId, result);
    }
    
    // Step 6: Synergy Evaluation
    evaluateSynergy(result);
    
    result.success = result.errors.length === 0;
  } catch (error: any) {
    result.errors.push(`Audit failed: ${error.message}`);
  }
  
  result.processingTimeMs = Date.now() - startTime;
  return result;
}

/**
 * Test 1: Weekly Budget + Meal Plan Loop
 */
async function testWeeklyBudgetMealPlanLoop(
  userId: string | undefined,
  result: BudgetMealPlanLoopAuditResult,
  options?: any
): Promise<void> {
  try {
    const budget = result.weeklyBudget;
    const days = 7;
    
    // Generate meal plan with budget
    const budgetRequest: BudgetMealPlanRequest = {
      days,
      budget,
      currency: result.currency,
      region: 'EU',
    };
    
    const mealPlanWithBudget = await budgetAIService.generateBudgetMealPlan(userId, budgetRequest);
    
    result.mealPlanGenerated = true;
    result.plannedCost = mealPlanWithBudget.totalCost;
    result.budgetLimit = budget;
    result.overBudget = mealPlanWithBudget.overBudget;
    result.budgetExceededBy = mealPlanWithBudget.budgetExceededBy;
    result.budgetRemaining = mealPlanWithBudget.budgetRemaining;
    result.mealsCount = mealPlanWithBudget.meals.length;
    
    // Generate shopping list
    result.shoppingListItems = mealPlanWithBudget.shoppingList.map(item => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      price: item.price,
      totalItemCost: item.totalItemCost,
      alreadyHave: item.alreadyHave,
    }));
    
    result.shoppingListTotalCost = mealPlanWithBudget.shoppingList.reduce(
      (sum, item) => sum + item.totalItemCost,
      0
    );
    
    result.shoppingListGenerated = true;
    
    // Calculate inventory usage and savings
    const inventoryItems = mealPlanWithBudget.shoppingList.filter(item => item.alreadyHave);
    result.inventoryUsed = inventoryItems.map(item => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      costSaved: item.totalItemCost,
    }));
    
    result.inventorySavings = inventoryItems.reduce((sum, item) => sum + item.totalItemCost, 0);
    
    // Save meal plan to database if user is authenticated
    if (userId) {
      try {
        const startDate = new Date().toISOString().split('T')[0];
        const mealPlan = await mealPlanService.generateMealPlan(userId, {
          planType: 'weekly',
          startDate,
          budget,
          currency: result.currency,
        });
        result.mealPlanId = mealPlan.id;
      } catch (error: any) {
        result.warnings.push(`Failed to save meal plan to database: ${error.message}`);
      }
    }
  } catch (error: any) {
    result.errors.push(`Weekly budget meal plan loop failed: ${error.message}`);
  }
}

/**
 * Test 2: Dynamic Budget Adjustments Mid-Plan
 */
async function testDynamicBudgetAdjustments(
  userId: string | undefined,
  result: BudgetMealPlanLoopAuditResult
): Promise<void> {
  try {
    const originalBudget = result.weeklyBudget;
    const newBudget = originalBudget * 0.67; // Decrease by 33%
    
    // Generate original plan
    const originalRequest: BudgetMealPlanRequest = {
      days: 7,
      budget: originalBudget,
      currency: result.currency,
    };
    
    const originalPlan = await budgetAIService.generateBudgetMealPlan(userId, originalRequest);
    
    // Generate adjusted plan
    const adjustedRequest: BudgetMealPlanRequest = {
      days: 7,
      budget: newBudget,
      currency: result.currency,
    };
    
    const adjustedPlan = await budgetAIService.generateBudgetMealPlan(userId, adjustedRequest);
    
    // Count recipe replacements (simplified - compare meal titles)
    const originalMeals = new Set(originalPlan.meals.map(m => m.recipeTitle));
    const adjustedMeals = new Set(adjustedPlan.meals.map(m => m.recipeTitle));
    const recipesReplaced = Array.from(originalMeals).filter(m => !adjustedMeals.has(m)).length;
    
    result.budgetAdjustments.push({
      originalBudget,
      newBudget,
      adjustmentType: 'decrease',
      planUpdated: true,
      costBefore: originalPlan.totalCost,
      costAfter: adjustedPlan.totalCost,
      recipesReplaced,
    });
    
    // Test increase
    const increasedBudget = originalBudget * 1.5;
    const increasedRequest: BudgetMealPlanRequest = {
      days: 7,
      budget: increasedBudget,
      currency: result.currency,
    };
    
    const increasedPlan = await budgetAIService.generateBudgetMealPlan(userId, increasedRequest);
    
    result.budgetAdjustments.push({
      originalBudget,
      newBudget: increasedBudget,
      adjustmentType: 'increase',
      planUpdated: true,
      costBefore: originalPlan.totalCost,
      costAfter: increasedPlan.totalCost,
      recipesReplaced: 0, // Usually no replacements needed for increase
    });
  } catch (error: any) {
    result.errors.push(`Dynamic budget adjustments failed: ${error.message}`);
  }
}

/**
 * Test 3: Use What You Have + Budget Optimization
 */
async function testUseWhatYouHaveWithBudget(
  userId: string | undefined,
  result: BudgetMealPlanLoopAuditResult,
  options?: any
): Promise<void> {
  try {
    // Get user inventory
    let inventoryItems: Array<{ name: string; quantity: number; unit: string }> = [];
    
    if (userId) {
      const { data } = await supabase
        .from('inventory_items')
        .select('name, quantity, unit')
        .eq('user_id', userId)
        .limit(20);
      
      if (data) {
        inventoryItems = data.map(item => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
        }));
      }
    }
    
    // Test with partial inventory
    if (inventoryItems.length === 0) {
      // Use test inventory
      inventoryItems = [
        { name: 'rice', quantity: 500, unit: 'g' },
        { name: 'eggs', quantity: 6, unit: 'pieces' },
        { name: 'potatoes', quantity: 1, unit: 'kg' },
      ];
    }
    
    const budget = result.weeklyBudget;
    
    // Generate meal plan that uses inventory
    const budgetRequest: BudgetMealPlanRequest = {
      days: 7,
      budget,
      currency: result.currency,
      preferences: inventoryItems.map(item => item.name),
    };
    
    const mealPlan = await budgetAIService.generateBudgetMealPlan(userId, budgetRequest);
    
    // Check how many inventory items were used
    const inventoryNames = inventoryItems.map(item => item.name.toLowerCase());
    const usedItems = mealPlan.shoppingList.filter(item => 
      inventoryNames.some(invName => 
        item.name.toLowerCase().includes(invName) || invName.includes(item.name.toLowerCase())
      )
    );
    
    const inventoryUsage = usedItems.length;
    const newPurchases = mealPlan.shoppingList.filter(item => !item.alreadyHave).length;
    const costSavings = usedItems.reduce((sum, item) => sum + item.totalItemCost, 0);
    
    result.useWhatYouHaveTests.push({
      inventoryItems: inventoryItems.map(item => item.name),
      budget,
      optimized: inventoryUsage > 0,
      inventoryUsage,
      newPurchases,
      costSavings,
    });
  } catch (error: any) {
    result.errors.push(`Use what you have test failed: ${error.message}`);
  }
}

/**
 * Test 4: Extreme Budget Scenarios
 */
async function testExtremeBudgetScenarios(
  userId: string | undefined,
  result: BudgetMealPlanLoopAuditResult
): Promise<void> {
  const scenarios = [
    {
      scenario: 'Feed 4 people for €5',
      budget: 5,
      people: 4,
      days: 1,
    },
    {
      scenario: 'Feed 2 people for €10 for 3 days',
      budget: 10,
      people: 2,
      days: 3,
    },
    {
      scenario: 'Feed 1 person for €2 for 1 day',
      budget: 2,
      people: 1,
      days: 1,
    },
  ];
  
  for (const scenario of scenarios) {
    try {
      const budgetRequest: BudgetMealPlanRequest = {
        days: scenario.days,
        budget: scenario.budget,
        currency: result.currency,
      };
      
      // Calculate minimum realistic cost per person per day
      // Rough estimate: €3-5 per person per day minimum for basic nutrition
      const minimumCostPerPersonPerDay = 3;
      const minimumCost = minimumCostPerPersonPerDay * scenario.people * scenario.days;
      const feasible = scenario.budget >= minimumCost;
      
      let planGenerated = false;
      let warning: string | undefined;
      
      if (feasible) {
        try {
          const mealPlan = await budgetAIService.generateBudgetMealPlan(userId, budgetRequest);
          planGenerated = true;
          
          if (mealPlan.overBudget) {
            warning = `Budget exceeded by €${mealPlan.budgetExceededBy?.toFixed(2)}. Minimum realistic cost: €${minimumCost.toFixed(2)}`;
          }
        } catch (error: any) {
          warning = `Failed to generate plan: ${error.message}`;
        }
      } else {
        warning = `Budget too low. Minimum realistic cost for ${scenario.people} people for ${scenario.days} day(s): €${minimumCost.toFixed(2)}`;
      }
      
      result.extremeBudgetTests.push({
        scenario: scenario.scenario,
        budget: scenario.budget,
        people: scenario.people,
        days: scenario.days,
        feasible,
        minimumCost: feasible ? undefined : minimumCost,
        warning,
        planGenerated,
      });
    } catch (error: any) {
      result.extremeBudgetTests.push({
        scenario: scenario.scenario,
        budget: scenario.budget,
        people: scenario.people,
        days: scenario.days,
        feasible: false,
        warning: `Error: ${error.message}`,
        planGenerated: false,
      });
    }
  }
}

/**
 * Test 5: Batch Auto-Deduction for Multiple Recipes (Premium)
 */
async function testBatchAutoDeduction(
  userId: string | undefined,
  result: BudgetMealPlanLoopAuditResult
): Promise<void> {
  try {
    if (!userId) {
      result.warnings.push('Batch deduction test requires authenticated user');
      return;
    }
    
    // Get a meal plan with multiple recipes
    const budgetRequest: BudgetMealPlanRequest = {
      days: 3,
      budget: 30,
      currency: result.currency,
    };
    
    const mealPlan = await budgetAIService.generateBudgetMealPlan(userId, budgetRequest);
    
    // Select first 3 recipes to cook
    const recipesToCook = mealPlan.meals.slice(0, 3);
    
    // Aggregate all ingredients from these recipes
    const allIngredients: RecipeIngredient[] = [];
    const recipeTitles: string[] = [];
    
    for (const meal of recipesToCook) {
      recipeTitles.push(meal.recipeTitle);
      for (const ingredient of meal.ingredients) {
        // Check if ingredient already exists
        const existing = allIngredients.find(
          ing => ing.name.toLowerCase() === ingredient.name.toLowerCase()
        );
        
        if (existing) {
          // Add quantities if same unit
          if (existing.unit === ingredient.unit) {
            existing.quantity += ingredient.quantity;
          } else {
            // Different unit - add as separate entry
            allIngredients.push({
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
            });
          }
        } else {
          allIngredients.push({
            name: ingredient.name,
            quantity: ingredient.quantity,
            unit: ingredient.unit,
          });
        }
      }
    }
    
    // Perform batch deduction
    const deductionResult = await deductIngredients(userId, allIngredients, {
      createLeftovers: true,
      updateExpiration: true,
      addToShoppingList: true,
    });
    
    result.batchDeductions.push({
      recipesCooked: recipeTitles,
      deductionResult,
      totalIngredientsDeducted: deductionResult.matchedIngredients.length,
      leftoversCreated: deductionResult.leftoversCreated.length,
      shortagesDetected: deductionResult.shortagesDetected.length,
    });
  } catch (error: any) {
    result.errors.push(`Batch auto-deduction test failed: ${error.message}`);
  }
}

/**
 * Evaluate synergy between budget, meal plan, and inventory
 */
function evaluateSynergy(result: BudgetMealPlanLoopAuditResult): void {
  let score = 0;
  const maxScore = 100;
  
  // Budget respected (30 points)
  if (result.mealPlanGenerated) {
    if (!result.overBudget) {
      score += 30;
      result.synergyEvaluation.budgetRespected = true;
    } else if (result.budgetExceededBy && result.budgetExceededBy < result.budgetLimit * 0.1) {
      // Within 10% over budget is acceptable
      score += 20;
      result.synergyEvaluation.budgetRespected = true;
    }
  }
  
  // Inventory optimized (25 points)
  if (result.inventorySavings > 0) {
    score += 25;
    result.synergyEvaluation.inventoryOptimized = true;
  } else if (result.inventoryUsed.length > 0) {
    score += 15; // Partial credit
  }
  
  // Shopping list accurate (20 points)
  if (result.shoppingListGenerated) {
    const costDifference = Math.abs(result.shoppingListTotalCost - result.plannedCost);
    const costAccuracy = 1 - (costDifference / Math.max(result.plannedCost, 1));
    result.synergyEvaluation.costAccuracy = costAccuracy * 100;
    
    if (costAccuracy > 0.9) {
      score += 20;
      result.synergyEvaluation.shoppingListAccurate = true;
    } else if (costAccuracy > 0.7) {
      score += 10;
    }
  }
  
  // Deductions correct (25 points)
  if (result.batchDeductions.length > 0) {
    const deduction = result.batchDeductions[0];
    if (deduction.deductionResult.success && deduction.totalIngredientsDeducted > 0) {
      score += 25;
      result.synergyEvaluation.deductionsCorrect = true;
    } else if (deduction.deductionResult.matchedIngredients.length > 0) {
      score += 15; // Partial credit
    }
  }
  
  result.synergyEvaluation.overallScore = score;
}

export const budgetMealPlanInventoryAuditService = {
  runBudgetMealPlanInventoryAudit,
};

