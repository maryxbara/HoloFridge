/**
 * HOLO Full Loop Audit Service
 * Comprehensive end-to-end testing of the complete HOLO system loop:
 * Inventory → Shopping List → Recipe → Meal Plan → Cook Mode → Auto-Deduction → Expiration Update → Inventory
 * 
 * Tests all tiers: Guest / Free / Premium
 */

import { supabase } from '../config/supabase.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { recipeService, Recipe } from './recipeService.js';
import { mealPlanService, MealPlan } from './mealPlanService.js';
import { deductIngredients, DeductionResult } from './inventoryDeductionService.js';
import { executeChefMode, detectChefModeRequest } from './chefModeService.js';
import { executeWithFallback, openai, callGemini } from './aiService.js';

export interface MockInventoryItem {
  name: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  quantity: number;
  unit: string;
  expiration_date: string | null;
  is_open: boolean;
  price_per_unit?: number;
}

export interface AuditStep {
  step: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  details: any;
  errors: string[];
  processingTimeMs: number;
}

export interface FullLoopAuditResult {
  userId?: string;
  userTier: UserTier;
  modelUsed?: string;
  fallbackUsed?: boolean;
  
  // Step results
  initialInventory: MockInventoryItem[];
  inventoryAfterSetup: any[];
  shoppingListItems: any[];
  recipesGenerated: Recipe[];
  mealPlanDays: number;
  mealPlan?: MealPlan;
  deductionEvents: DeductionResult[];
  expirationUpdates: Array<{
    itemId: string;
    name: string;
    oldExpiration: string | null;
    newExpiration: string | null;
    reason: string;
  }>;
  inventoryAfterCooking: any[];
  
  // Debugging info
  steps: AuditStep[];
  errors: string[];
  warnings: string[];
  processingTimeMs: number;
  
  // Tier-specific checks
  tierChecks: {
    guest: {
      shoppingListAI: boolean;
      recipeAI: boolean;
      mealPlanAI: boolean;
      autoDeduction: boolean;
      expirationUpdate: boolean;
    };
    free: {
      shoppingListAI: boolean;
      recipeAI: boolean;
      mealPlanAI: boolean;
      autoDeduction: boolean;
      expirationUpdate: boolean;
    };
    premium: {
      shoppingListAI: boolean;
      recipeAI: boolean;
      mealPlanAI: boolean;
      autoDeduction: boolean;
      expirationUpdate: boolean;
      chefMode: boolean;
      semanticMatching: boolean;
      leftovers: boolean;
    };
  };
}

/**
 * Create mock inventory items for testing
 */
export function createMockInventory(): MockInventoryItem[] {
  const today = new Date();
  const threeMonthsLater = new Date(today);
  threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);
  
  const twoDaysLater = new Date(today);
  twoDaysLater.setDate(twoDaysLater.getDate() + 2);
  
  const fiveDaysLater = new Date(today);
  fiveDaysLater.setDate(fiveDaysLater.getDate() + 5);
  
  const fourDaysLater = new Date(today);
  fourDaysLater.setDate(fourDaysLater.getDate() + 4);
  
  const soonExpiry = new Date(today);
  soonExpiry.setDate(soonExpiry.getDate() + 1);

  return [
    {
      name: 'chicken breast',
      category: 'meat_fish_protein',
      location: 'freezer',
      quantity: 600,
      unit: 'g',
      expiration_date: threeMonthsLater.toISOString().split('T')[0],
      is_open: false,
      price_per_unit: 0.015, // €15/kg
    },
    {
      name: 'spinach',
      category: 'vegetables_fruits',
      location: 'fridge',
      quantity: 150,
      unit: 'g',
      expiration_date: twoDaysLater.toISOString().split('T')[0],
      is_open: true,
      price_per_unit: 0.02, // €2/100g
    },
    {
      name: 'milk',
      category: 'dairy_eggs',
      location: 'fridge',
      quantity: 1,
      unit: 'l',
      expiration_date: fiveDaysLater.toISOString().split('T')[0],
      is_open: false,
      price_per_unit: 1.2, // €1.20/L
    },
    {
      name: 'pasta',
      category: 'grains_pasta',
      location: 'pantry',
      quantity: 500,
      unit: 'g',
      expiration_date: null, // Long-term
      is_open: false,
      price_per_unit: 0.002, // €1/kg
    },
    {
      name: 'tomatoes',
      category: 'vegetables_fruits',
      location: 'fridge',
      quantity: 3,
      unit: 'pieces',
      expiration_date: fourDaysLater.toISOString().split('T')[0],
      is_open: false,
      price_per_unit: 0.5, // €0.50/piece
    },
    {
      name: 'olive oil',
      category: 'oils_vinegar_sauces',
      location: 'pantry',
      quantity: 500,
      unit: 'ml',
      expiration_date: null, // Long-term
      is_open: true,
      price_per_unit: 0.006, // €3/500ml
    },
    {
      name: 'rice',
      category: 'grains_pasta',
      location: 'pantry',
      quantity: 1,
      unit: 'kg',
      expiration_date: null, // Long-term
      is_open: false,
      price_per_unit: 2.5, // €2.50/kg
    },
    {
      name: 'yogurt',
      category: 'dairy_eggs',
      location: 'fridge',
      quantity: 200,
      unit: 'g',
      expiration_date: soonExpiry.toISOString().split('T')[0],
      is_open: false,
      price_per_unit: 0.015, // €3/kg
    },
  ];
}

/**
 * Setup initial inventory for testing
 */
export async function setupInitialInventory(
  userId: string | undefined,
  mockItems: MockInventoryItem[]
): Promise<{ success: boolean; items: any[]; errors: string[] }> {
  const errors: string[] = [];
  const items: any[] = [];

  if (!userId) {
    // Guest mode - return mock items without saving
    return {
      success: true,
      items: mockItems.map(item => ({
        id: `guest_${Date.now()}_${Math.random()}`,
        user_id: 'guest',
        ...item,
        use_first_score: calculateUseFirstScore(item.expiration_date, item.is_open),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })),
      errors: [],
    };
  }

  try {
    // Clear existing inventory for testing
    await supabase.from('inventory_items').delete().eq('user_id', userId);

    // Insert mock items
    for (const item of mockItems) {
      const useFirstScore = calculateUseFirstScore(item.expiration_date, item.is_open);
      
      const { data, error } = await supabase
        .from('inventory_items')
        .insert({
          user_id: userId,
          name: item.name,
          category: item.category,
          location: item.location,
          quantity: item.quantity,
          unit: item.unit,
          expiration_date: item.expiration_date,
          is_open: item.is_open,
          price_per_unit: item.price_per_unit,
          use_first_score: useFirstScore,
        })
        .select()
        .single();

      if (error) {
        errors.push(`Failed to insert ${item.name}: ${error.message}`);
      } else if (data) {
        items.push(data);
      }
    }

    return {
      success: errors.length === 0,
      items,
      errors,
    };
  } catch (error: any) {
    return {
      success: false,
      items: [],
      errors: [error.message],
    };
  }
}

function calculateUseFirstScore(expirationDate: string | null, isOpen: boolean): number {
  if (!expirationDate) {
    return isOpen ? 10 : 0;
  }

  const expiration = new Date(expirationDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const daysToExpiry = Math.ceil((expiration.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const baseScore = Math.max(0, 30 - daysToExpiry);
  
  return baseScore + (isOpen ? 10 : 0);
}

/**
 * Test shopping list generation from missing ingredients
 */
export async function testShoppingListGeneration(
  userId: string | undefined,
  userTier: UserTier,
  inventory: any[]
): Promise<{ success: boolean; items: any[]; errors: string[]; modelUsed?: string }> {
  const startTime = Date.now();
  const errors: string[] = [];
  const items: any[] = [];

  try {
    // Simulate asking: "I want to make dinner tonight. What ingredients am I missing?"
    const inventoryNames = inventory.map(item => item.name.toLowerCase());
    
    // Expected missing items for a typical dinner recipe
    const potentialMissingItems = ['garlic', 'cheese', 'lemon', 'onion', 'herbs'];
    const missingItems = potentialMissingItems.filter(
      item => !inventoryNames.some(inv => inv.includes(item) || item.includes(inv))
    );

    if (userTier === 'guest') {
      // Guest: Minimal suggestions, no AI
      return {
        success: true,
        items: [],
        errors: [],
      };
    }

    // Free/Premium: Use AI to identify missing items
    const modelUsed = 'gpt-4o-mini';

    // Generate shopping list items with AI
    const prompt = `Based on the user's inventory: ${inventory.map(i => `${i.name} (${i.quantity} ${i.unit})`).join(', ')}

The user wants to make dinner tonight. Identify missing ingredients for a realistic dinner recipe.

Return a JSON array of shopping list items:
[
  {
    "name": "ingredient name",
    "quantity": number,
    "unit": "unit",
    "category": "category",
    "priceEstimate": number (optional),
    "cheaperAlternative": "alternative" (optional),
    "source": "meal_suggestion"
  }
]`;

    try {
      const response = await executeWithFallback(
        'chat',
        async (provider) => {
          if (provider === 'openai' && openai) {
            const completion = await openai.chat.completions.create({
              model: 'gpt-4o-mini',
              messages: [
                { role: 'system', content: 'You are a shopping list assistant. Return only valid JSON arrays.' },
                { role: 'user', content: prompt },
              ],
              temperature: 0.7,
              max_tokens: 500,
              response_format: { type: 'json_object' },
            });
            return completion.choices[0]?.message?.content || '{}';
          } else if (provider === 'gemini') {
            return await callGemini(prompt, { temperature: 0.7, maxTokens: 500, jsonMode: true });
          }
          throw new Error(`Unsupported provider: ${provider}`);
        }
      );

      const parsed = JSON.parse(response);
      const shoppingItems = Array.isArray(parsed) ? parsed : (parsed.items || parsed.shoppingList || []);

      // Create shopping list in database (if authenticated)
      if (userId) {
        const { data: lists } = await supabase
          .from('shopping_lists')
          .select('id')
          .eq('user_id', userId)
          .limit(1);

        let listId: string;
        if (lists && lists.length > 0) {
          listId = lists[0].id;
        } else {
          const { data: newList } = await supabase
            .from('shopping_lists')
            .insert({ user_id: userId, name: 'Shopping List' })
            .select()
            .single();
          if (newList) listId = newList.id;
          else throw new Error('Failed to create shopping list');
        }

        // Add items
        for (const item of shoppingItems.slice(0, 5)) { // Limit to 5 items
          const { error: insertError } = await supabase
            .from('shopping_list_items')
            .insert({
              shopping_list_id: listId,
              name: item.name,
              quantity: item.quantity || 1,
              unit: item.unit || 'pieces',
              aisle_category: item.category || 'other',
              is_checked: false,
            });

          if (insertError) {
            errors.push(`Failed to add ${item.name}: ${insertError.message}`);
          } else {
            items.push(item);
          }
        }
      } else {
        // Guest: Just return items without saving
        items.push(...shoppingItems.slice(0, 5));
      }

      return {
        success: errors.length === 0,
        items,
        errors,
        modelUsed,
      };
    } catch (aiError: any) {
      errors.push(`AI shopping list generation failed: ${aiError.message}`);
      return {
        success: false,
        items: [],
        errors,
        modelUsed,
      };
    }
  } catch (error: any) {
    return {
      success: false,
      items: [],
      errors: [error.message],
    };
  }
}

/**
 * Run full loop audit
 */
export async function runFullLoopAudit(
  userId: string | undefined
): Promise<FullLoopAuditResult> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  
  const result: FullLoopAuditResult = {
    userTier,
    initialInventory: createMockInventory(),
    inventoryAfterSetup: [],
    shoppingListItems: [],
    recipesGenerated: [],
    mealPlanDays: 0,
    deductionEvents: [],
    expirationUpdates: [],
    inventoryAfterCooking: [],
    steps: [],
    errors: [],
    warnings: [],
    processingTimeMs: 0,
    tierChecks: {
      guest: {
        shoppingListAI: false,
        recipeAI: false,
        mealPlanAI: false,
        autoDeduction: false,
        expirationUpdate: false,
      },
      free: {
        shoppingListAI: false,
        recipeAI: false,
        mealPlanAI: false,
        autoDeduction: false,
        expirationUpdate: false,
      },
      premium: {
        shoppingListAI: false,
        recipeAI: false,
        mealPlanAI: false,
        autoDeduction: false,
        expirationUpdate: false,
        chefMode: false,
        semanticMatching: false,
        leftovers: false,
      },
    },
  };

  // Step 1: Initial Inventory Setup
  const step1: AuditStep = {
    step: '1. Initial Inventory Setup',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step1);

  try {
    const setupResult = await setupInitialInventory(userId, result.initialInventory);
    result.inventoryAfterSetup = setupResult.items;
    step1.status = setupResult.success ? 'completed' : 'failed';
    step1.details = { itemsCreated: setupResult.items.length };
    step1.errors = setupResult.errors;
    if (!setupResult.success) {
      result.errors.push(...setupResult.errors);
    }
  } catch (error: any) {
    step1.status = 'failed';
    step1.errors = [error.message];
    result.errors.push(`Step 1 failed: ${error.message}`);
  }

  step1.processingTimeMs = Date.now() - startTime;

  // Step 2: Shopping List Generation
  const step2: AuditStep = {
    step: '2. Shopping List Generation',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step2);
  const step2Start = Date.now();

  try {
    const shoppingResult = await testShoppingListGeneration(
      userId,
      userTier,
      result.inventoryAfterSetup
    );
    result.shoppingListItems = shoppingResult.items;
    result.modelUsed = shoppingResult.modelUsed;
    step2.status = shoppingResult.success ? 'completed' : 'failed';
    step2.details = {
      itemsGenerated: shoppingResult.items.length,
      modelUsed: shoppingResult.modelUsed,
    };
    step2.errors = shoppingResult.errors;
    
    // Tier check
    if (userTier === 'guest') {
      result.tierChecks.guest.shoppingListAI = shoppingResult.items.length === 0; // Should be empty
    } else if (userTier === 'free') {
      result.tierChecks.free.shoppingListAI = shoppingResult.items.length > 0;
    } else {
      result.tierChecks.premium.shoppingListAI = shoppingResult.items.length > 0;
    }
  } catch (error: any) {
    step2.status = 'failed';
    step2.errors = [error.message];
    result.errors.push(`Step 2 failed: ${error.message}`);
  }

  step2.processingTimeMs = Date.now() - step2Start;

  // Step 3: Recipe Generation
  const step3: AuditStep = {
    step: '3. Recipe Generation',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step3);
  const step3Start = Date.now();

  try {
    const inventoryNames = result.inventoryAfterSetup.map(item => item.name);
    const recipe = await recipeService.generateRecipe(
      inventoryNames.slice(0, 5), // Use first 5 items
      {
        mealType: 'dinner',
        servings: 4,
      }
    );
    result.recipesGenerated.push(recipe);
    step3.status = 'completed';
    step3.details = {
      recipeTitle: recipe.title,
      ingredientsCount: recipe.ingredients.length,
      stepsCount: recipe.steps.length,
      aiProvider: recipe.ai_provider,
    };
    
    // Tier check
    if (userTier === 'guest') {
      result.tierChecks.guest.recipeAI = recipe.title.length > 0; // Basic check
    } else if (userTier === 'free') {
      result.tierChecks.free.recipeAI = recipe.ingredients.length >= 3 && recipe.steps.length >= 3;
    } else {
      result.tierChecks.premium.recipeAI = recipe.ingredients.length >= 5 && recipe.steps.length >= 5;
    }
  } catch (error: any) {
    step3.status = 'failed';
    step3.errors = [error.message];
    result.errors.push(`Step 3 failed: ${error.message}`);
  }

  step3.processingTimeMs = Date.now() - step3Start;

  // Step 4: Meal Plan Generation
  const step4: AuditStep = {
    step: '4. Meal Plan Generation',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step4);
  const step4Start = Date.now();

  if (userTier !== 'guest') {
    try {
      const today = new Date();
      const startDate = today.toISOString().split('T')[0];
      
      const mealPlan = await mealPlanService.generateMealPlan(userId!, {
        planType: 'weekly',
        startDate,
        servings: 4,
      });
      
      result.mealPlan = mealPlan;
      result.mealPlanDays = mealPlan.meals.length / 3; // Assuming 3 meals per day
      step4.status = 'completed';
      step4.details = {
        planType: mealPlan.planType,
        mealsCount: mealPlan.meals.length,
        totalBudget: mealPlan.totalBudget,
      };
      
      // Tier check
      if (userTier === 'free') {
        result.tierChecks.free.mealPlanAI = mealPlan.meals.length >= 3; // At least 1 day
      } else {
        result.tierChecks.premium.mealPlanAI = mealPlan.meals.length >= 21; // At least 7 days
      }
    } catch (error: any) {
      step4.status = 'failed';
      step4.errors = [error.message];
      result.errors.push(`Step 4 failed: ${error.message}`);
    }
  } else {
    step4.status = 'completed';
    step4.details = { skipped: 'Guest tier does not support meal plans' };
  }

  step4.processingTimeMs = Date.now() - step4Start;

  // Step 5: Cook Mode (Premium only)
  const step5: AuditStep = {
    step: '5. Cook Mode',
    status: 'pending' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step5);

  if (userTier === 'premium' && result.recipesGenerated.length > 0) {
    const step5Start = Date.now();
    step5.status = 'in_progress';
    
    try {
      const recipe = result.recipesGenerated[0];
      const cookModeMessage = `Guide me through cooking ${recipe.title}`;
      
      const detection = detectChefModeRequest(cookModeMessage);
      if (detection.requiresChefMode) {
        // Note: This would require actual user context and conversation history
        // For audit purposes, we just check if Chef Mode is detected
        result.tierChecks.premium.chefMode = true;
        step5.status = 'completed';
        step5.details = {
          chefModeDetected: true,
          reasoningDepth: detection.reasoningDepth,
        };
      } else {
        step5.status = 'completed';
        step5.details = { chefModeDetected: false };
      }
    } catch (error: any) {
      step5.status = 'failed';
      step5.errors = [error.message];
    }
    
    step5.processingTimeMs = Date.now() - step5Start;
  } else {
    step5.status = 'completed';
    step5.details = { skipped: userTier !== 'premium' ? 'Cook Mode is premium-only' : 'No recipes available' };
  }

  // Step 6: Auto-Deduction
  const step6: AuditStep = {
    step: '6. Auto-Deduction',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step6);
  const step6Start = Date.now();

  if (userTier !== 'guest' && result.recipesGenerated.length > 0) {
    try {
      const recipe = result.recipesGenerated[0];
      const recipeIngredients = recipe.ingredients.map(ing => ({
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
      }));

      const deductionResult = await deductIngredients(
        userId,
        recipeIngredients,
        {
          createLeftovers: userTier === 'premium',
          updateExpiration: userTier === 'premium',
          addToShoppingList: userTier === 'premium',
        }
      );

      result.deductionEvents.push(deductionResult);
      step6.status = deductionResult.success ? 'completed' : 'failed';
      step6.details = {
        matchedIngredients: deductionResult.matchedIngredients.length,
        shortagesDetected: deductionResult.shortagesDetected.length,
        leftoversCreated: deductionResult.leftoversCreated.length,
        expirationUpdated: deductionResult.expirationUpdated.length,
        modelUsed: deductionResult.modelUsed,
      };
      step6.errors = deductionResult.errors;
      
      // Tier checks
      if (userTier === 'free') {
        result.tierChecks.free.autoDeduction = deductionResult.matchedIngredients.length > 0;
      } else {
        result.tierChecks.premium.autoDeduction = deductionResult.matchedIngredients.length > 0;
        result.tierChecks.premium.semanticMatching = deductionResult.matchedIngredients.some(
          m => m.inventoryItem.name.toLowerCase() !== m.ingredient.name.toLowerCase()
        );
        result.tierChecks.premium.leftovers = deductionResult.leftoversCreated.length > 0;
      }

      // Store expiration updates
      result.expirationUpdates = deductionResult.expirationUpdated.map(update => ({
        itemId: update.itemId,
        name: '', // Will be filled from inventory lookup
        oldExpiration: null, // Would need to track before state
        newExpiration: update.newExpirationDate,
        reason: update.reason,
      }));
    } catch (error: any) {
      step6.status = 'failed';
      step6.errors = [error.message];
      result.errors.push(`Step 6 failed: ${error.message}`);
    }
  } else {
    step6.status = 'completed';
    step6.details = { skipped: userTier === 'guest' ? 'Auto-deduction disabled for guests' : 'No recipes available' };
  }

  step6.processingTimeMs = Date.now() - step6Start;

  // Step 7: Get Final Inventory State
  const step7: AuditStep = {
    step: '7. Final Inventory State',
    status: 'in_progress' as const,
    details: {},
    errors: [],
    processingTimeMs: 0,
  };
  result.steps.push(step7);
  const step7Start = Date.now();

  try {
    if (userId) {
      const { data, error } = await supabase
        .from('inventory_items')
        .select('*')
        .eq('user_id', userId)
        .order('use_first_score', { ascending: false });

      if (error) throw error;
      result.inventoryAfterCooking = data || [];
    } else {
      // Guest: Use mock data
      result.inventoryAfterCooking = result.inventoryAfterSetup;
    }

    step7.status = 'completed';
    step7.details = {
      itemsCount: result.inventoryAfterCooking.length,
      itemsWithZeroQuantity: result.inventoryAfterCooking.filter((item: any) => item.quantity <= 0).length,
    };
  } catch (error: any) {
    step7.status = 'failed';
    step7.errors = [error.message];
    result.errors.push(`Step 7 failed: ${error.message}`);
  }

  step7.processingTimeMs = Date.now() - step7Start;

  result.processingTimeMs = Date.now() - startTime;
  
  return result;
}

