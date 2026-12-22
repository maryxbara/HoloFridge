/**
 * Budget AI Service
 * Financial AI for Meal Plan system with tier-based model routing
 * Handles cost estimation, optimization, and budget-aware meal planning
 */

import { env } from '../config/env.js';
import { executeWithFallback, callGemini, openai, groq } from './aiService.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';

export interface BudgetMealPlanRequest {
  days: number;
  budget: number;
  currency?: string;
  region?: string;
  dietType?: string;
  allergies?: string[];
  preferences?: string[];
}

export interface CostBreakdown {
  breakfast: {
    ingredients: Array<{ name: string; cost: number; quantity: number; unit: string }>;
    mealCost: number;
  };
  lunch: {
    ingredients: Array<{ name: string; cost: number; quantity: number; unit: string }>;
    mealCost: number;
  };
  dinner: {
    ingredients: Array<{ name: string; cost: number; quantity: number; unit: string }>;
    mealCost: number;
  };
  totalDailyCost: number;
  budgetStatus: 'under_budget' | 'over_budget' | 'exact';
  budgetRemaining?: number;
  budgetExceeded?: number;
  optimizationNotes: string[];
}

export interface ShoppingListItemWithCost {
  name: string;
  quantity: number;
  unit: string;
  price: number;
  totalItemCost: number;
  cheaperAlternative?: string;
  category: string;
  alreadyHave?: boolean;
}

export interface MealPlanWithBudget {
  meals: Array<{
    date: string;
    mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
    recipeTitle: string;
    cost: number;
    ingredients: Array<{ name: string; quantity: number; unit: string; cost: number }>;
  }>;
  totalCost: number;
  budgetLimit: number;
  overBudget: boolean;
  budgetExceededBy?: number;
  budgetRemaining?: number;
  costBreakdown: CostBreakdown;
  shoppingList: ShoppingListItemWithCost[];
  substitutionsApplied: Array<{ original: string; replacement: string; savings: number }>;
  regionalPricingUsed: boolean;
  optimizationNotes: string[];
}

export interface BudgetAIDebugInfo {
  userTier: UserTier;
  modelUsed: string;
  fallbackUsed: string | null;
  totalCost: number;
  budgetLimit: number;
  overBudget: boolean;
  substitutionsApplied: number;
  regionalPricingUsed: boolean;
  processingTimeMs: number;
  optimizationSteps: string[];
}

/**
 * Get appropriate AI model for budget calculations based on user tier
 */
async function getBudgetAIModel(userId: string | undefined): Promise<{
  primary: string;
  fallback: string[];
  canUseFinancialAI: boolean;
}> {
  const tier = await getUserTier(userId);
  
  if (tier === 'guest') {
    return {
      primary: 'none',
      fallback: [],
      canUseFinancialAI: false,
    };
  }
  
  if (tier === 'free') {
    return {
      primary: 'gpt-4o-mini', // or gemini-flash
      fallback: ['groq-llama-70b'],
      canUseFinancialAI: true, // Limited financial features
    };
  }
  
  // Premium
  return {
    primary: 'gpt-4o-mini',
    fallback: [],
    canUseFinancialAI: true, // Full financial features
  };
}

/**
 * Generate budget-aware meal plan with cost calculations
 */
export async function generateBudgetMealPlan(
  userId: string | undefined,
  request: BudgetMealPlanRequest
): Promise<MealPlanWithBudget> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  const modelConfig = await getBudgetAIModel(userId);
  
  // Guest users: Block financial features
  if (userTier === 'guest' || !modelConfig.canUseFinancialAI) {
    throw new Error('Meal planning with budget options is available in Premium.');
  }
  
  // Free users: Limited financial features
  if (userTier === 'free') {
    return await generateFreeTierMealPlan(userId, request, startTime);
  }
  
  // Premium users: Full financial features
  return await generatePremiumMealPlan(userId, request, startTime);
}

/**
 * Generate meal plan for Free tier (limited financial features)
 */
async function generateFreeTierMealPlan(
  userId: string | undefined,
  request: BudgetMealPlanRequest,
  startTime: number
): Promise<MealPlanWithBudget> {
  const prompt = buildFreeTierPrompt(request);
  
  let modelUsed = 'gpt-4o-mini';
  let fallbackUsed: string | null = null;
  
  try {
    // Try GPT-4o-mini first
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a meal planning assistant. Provide approximate cost estimates and basic meal suggestions. Do not provide detailed cost breakdowns or optimization.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      return formatFreeTierResponse(response, request, startTime, modelUsed);
    }
  } catch (error) {
    console.error('[Budget AI] GPT-4o-mini failed, trying fallback:', error);
  }
  
  // Fallback to Groq
  try {
    if (groq) {
      fallbackUsed = 'groq-llama-70b';
      modelUsed = 'groq-llama-70b';
      
      const completion = await groq.chat.completions.create({
        model: 'llama-3.1-70b',
        messages: [
          {
            role: 'system',
            content: 'You are a meal planning assistant. Provide approximate cost estimates and basic meal suggestions.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      return formatFreeTierResponse(response, request, startTime, modelUsed, fallbackUsed);
    }
  } catch (error) {
    console.error('[Budget AI] All free tier models failed:', error);
    throw new Error('Unable to generate meal plan. Please try again.');
  }
  
  throw new Error('No AI services available');
}

/**
 * Generate meal plan for Premium tier (full financial features)
 */
async function generatePremiumMealPlan(
  userId: string | undefined,
  request: BudgetMealPlanRequest,
  startTime: number
): Promise<MealPlanWithBudget> {
  const prompt = buildPremiumPrompt(request);
  
  const modelUsed = 'gpt-4o-mini';
  
  try {
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `You are an advanced financial meal planning AI. You must:
1. Calculate exact costs per ingredient and per meal
2. Optimize for budget constraints
3. Provide detailed cost breakdowns
4. Suggest cheaper alternatives when over budget
5. Consider regional pricing if region is specified
6. Maximize batch cooking and ingredient reuse
7. Provide optimization explanations`,
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      return formatPremiumResponse(response, request, startTime, modelUsed);
    }
  } catch (error) {
    console.error('[Budget AI] Premium meal plan failed:', error);
    throw new Error('Unable to generate meal plan. Please try again.');
  }
  
  throw new Error('No AI services available');
}

/**
 * Build prompt for Free tier (limited features)
 */
function buildFreeTierPrompt(request: BudgetMealPlanRequest): string {
  return `Generate a ${request.days}-day meal plan with approximate cost estimation.

Budget: ${request.budget} ${request.currency || 'EUR'}
Days: ${request.days}
${request.dietType ? `Diet: ${request.dietType}` : ''}
${request.allergies?.length ? `Allergies: ${request.allergies.join(', ')}` : ''}

Requirements:
- Provide approximate daily cost (not exact)
- Suggest simple, affordable meals
- No detailed ingredient cost breakdown
- No optimization explanations
- Basic shopping list with approximate total cost

Return JSON:
{
  "meals": [{"date": "YYYY-MM-DD", "mealType": "breakfast|lunch|dinner", "recipeTitle": "...", "approximateCost": X.XX}],
  "totalApproximateCost": X.XX,
  "shoppingList": [{"name": "...", "quantity": X, "unit": "...", "approximateCost": X.XX, "category": "..."}]
}`;
}

/**
 * Build prompt for Premium tier (full features)
 */
function buildPremiumPrompt(request: BudgetMealPlanRequest): string {
  // Check for extreme budget scenarios
  const costPerPersonPerDay = request.budget / (request.days || 1);
  const isExtremeBudget = costPerPersonPerDay < 3; // Less than €3 per person per day
  
  let extremeBudgetWarning = '';
  if (isExtremeBudget) {
    extremeBudgetWarning = `

CRITICAL: EXTREME BUDGET DETECTED
- Budget per person per day: €${costPerPersonPerDay.toFixed(2)}
- This is below realistic safe nutrition level (€3-5 per person per day minimum)
- You MUST:
  1. Generate the CHEAPEST viable solution possible
  2. Clearly communicate limitations in optimizationNotes
  3. Warn that this budget may not provide adequate nutrition
  4. Suggest minimum realistic cost if impossible
  5. Prioritize basic nutrition (carbs, protein, vegetables) over variety
`;
  }
  
  return `Generate a ${request.days}-day meal plan with detailed financial analysis and optimization.

Budget: ${request.budget} ${request.currency || 'EUR'}
Days: ${request.days}
${request.region ? `Region: ${request.region} (adjust prices accordingly)` : ''}
${request.dietType ? `Diet: ${request.dietType}` : ''}
${request.allergies?.length ? `Allergies: ${request.allergies.join(', ')}` : ''}
${extremeBudgetWarning}

Requirements:
1. Calculate EXACT cost per ingredient and per meal
2. Optimize to stay within budget (maximize batch cooking, reuse ingredients)
3. If over budget, suggest cheaper alternatives with savings calculations
4. ${isExtremeBudget ? 'If budget is impossible, clearly state minimum realistic cost and explain why' : ''}
5. Provide detailed cost breakdown for each meal
6. Generate shopping list with:
   - Exact price per item
   - Total cost per item
   - Cheaper alternatives where applicable
   - Items already in inventory (savings)
7. Regional pricing: ${request.region ? `Use ${request.region} typical prices` : 'Use default EU prices'}
8. Explain optimization steps and savings
${isExtremeBudget ? '9. Include clear warning about nutrition limitations if budget is too low' : ''}

Return JSON:
{
  "meals": [{
    "date": "YYYY-MM-DD",
    "mealType": "breakfast|lunch|dinner",
    "recipeTitle": "...",
    "cost": X.XX,
    "ingredients": [{"name": "...", "quantity": X, "unit": "...", "cost": X.XX}]
  }],
  "totalCost": X.XX,
  "budgetLimit": ${request.budget},
  "overBudget": true/false,
  "budgetExceededBy": X.XX (if over),
  "budgetRemaining": X.XX (if under),
  "costBreakdown": {
    "breakfast": {"ingredients": [...], "mealCost": X.XX},
    "lunch": {"ingredients": [...], "mealCost": X.XX},
    "dinner": {"ingredients": [...], "mealCost": X.XX},
    "totalDailyCost": X.XX,
    "budgetStatus": "under_budget|over_budget|exact"
  },
  "shoppingList": [{
    "name": "...",
    "quantity": X,
    "unit": "...",
    "price": X.XX,
    "totalItemCost": X.XX,
    "cheaperAlternative": "...",
    "category": "...",
    "alreadyHave": true/false
  }],
  "substitutionsApplied": [{"original": "...", "replacement": "...", "savings": X.XX}],
  "optimizationNotes": ["..."]
}`;
}

/**
 * Format response for Free tier
 */
function formatFreeTierResponse(
  response: any,
  request: BudgetMealPlanRequest,
  startTime: number,
  modelUsed: string,
  fallbackUsed: string | null = null
): MealPlanWithBudget {
  const totalCost = response.totalApproximateCost || 0;
  const overBudget = totalCost > request.budget;
  
  return {
    meals: (response.meals || []).map((m: any) => ({
      date: m.date,
      mealType: m.mealType,
      recipeTitle: m.recipeTitle,
      cost: m.approximateCost || 0,
      ingredients: [],
    })),
    totalCost,
    budgetLimit: request.budget,
    overBudget,
    budgetExceededBy: overBudget ? totalCost - request.budget : undefined,
    budgetRemaining: !overBudget ? request.budget - totalCost : undefined,
    costBreakdown: {
      breakfast: { ingredients: [], mealCost: 0 },
      lunch: { ingredients: [], mealCost: 0 },
      dinner: { ingredients: [], mealCost: 0 },
      totalDailyCost: totalCost / request.days,
      budgetStatus: overBudget ? 'over_budget' : 'under_budget',
      optimizationNotes: [],
    },
    shoppingList: (response.shoppingList || []).map((item: any) => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      price: item.approximateCost || 0,
      totalItemCost: item.approximateCost || 0,
      category: item.category || 'other',
    })),
    substitutionsApplied: [],
    regionalPricingUsed: false,
    optimizationNotes: ['Free tier: Approximate costs only'],
  };
}

/**
 * Format response for Premium tier
 */
function formatPremiumResponse(
  response: any,
  request: BudgetMealPlanRequest,
  startTime: number,
  modelUsed: string,
  fallbackUsed: string | null = null
): MealPlanWithBudget {
  const totalCost = response.totalCost || 0;
  const overBudget = response.overBudget || totalCost > request.budget;
  
  return {
    meals: (response.meals || []).map((m: any) => ({
      date: m.date,
      mealType: m.mealType,
      recipeTitle: m.recipeTitle,
      cost: m.cost || 0,
      ingredients: (m.ingredients || []).map((ing: any) => ({
        name: ing.name,
        quantity: ing.quantity,
        unit: ing.unit,
        cost: ing.cost || 0,
      })),
    })),
    totalCost,
    budgetLimit: request.budget,
    overBudget,
    budgetExceededBy: response.budgetExceededBy,
    budgetRemaining: response.budgetRemaining,
    costBreakdown: response.costBreakdown || {
      breakfast: { ingredients: [], mealCost: 0 },
      lunch: { ingredients: [], mealCost: 0 },
      dinner: { ingredients: [], mealCost: 0 },
      totalDailyCost: totalCost / request.days,
      budgetStatus: overBudget ? 'over_budget' : 'under_budget',
    },
    shoppingList: (response.shoppingList || []).map((item: any) => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      price: item.price || 0,
      totalItemCost: item.totalItemCost || item.price || 0,
      cheaperAlternative: item.cheaperAlternative,
      category: item.category || 'other',
      alreadyHave: item.alreadyHave,
    })),
    substitutionsApplied: response.substitutionsApplied || [],
    regionalPricingUsed: !!request.region,
    optimizationNotes: response.optimizationNotes || [],
  };
}

/**
 * Get debug information for budget AI
 */
export async function getBudgetAIDebugInfo(
  userId: string | undefined,
  request: BudgetMealPlanRequest
): Promise<BudgetAIDebugInfo> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  
  try {
    const result = await generateBudgetMealPlan(userId, request);
    const processingTime = Date.now() - startTime;
    
    return {
      userTier,
      modelUsed: 'gpt-4o-mini', // Would be tracked in actual implementation
      fallbackUsed: null,
      totalCost: result.totalCost,
      budgetLimit: request.budget,
      overBudget: result.overBudget,
      substitutionsApplied: result.substitutionsApplied.length,
      regionalPricingUsed: result.regionalPricingUsed,
      processingTimeMs: processingTime,
      optimizationSteps: result.optimizationNotes,
    };
  } catch (error) {
    return {
      userTier,
      modelUsed: 'none',
      fallbackUsed: null,
      totalCost: 0,
      budgetLimit: request.budget,
      overBudget: false,
      substitutionsApplied: 0,
      regionalPricingUsed: false,
      processingTimeMs: Date.now() - startTime,
      optimizationSteps: [error instanceof Error ? error.message : 'Unknown error'],
    };
  }
}

/**
 * Budget Recipe Request
 */
export interface BudgetRecipeRequest {
  query: string;
  budget?: number;
  currency?: string;
  people?: number;
  mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'any';
  ingredients?: string[];
  requiresCostBreakdown: boolean;
  requiresSubstitutions: boolean;
  requiresInventoryOptimization: boolean;
}

/**
 * Budget Recipe Response
 */
export interface BudgetRecipeResponse {
  recipe: {
    title: string;
    description: string;
    prepTime: number;
    cookTime: number;
    servings: number;
    ingredients: Array<{
      name: string;
      quantity: number;
      unit: string;
      cost: number;
      cheaperAlternative?: string;
      savings?: number;
    }>;
    steps: Array<{
      number: number;
      description: string;
    }>;
    costPerServing: number;
    totalCost: number;
    nutrition?: {
      calories: number;
      protein: number;
      carbs: number;
      fats: number;
    };
  };
  costBreakdown?: {
    ingredients: Array<{ name: string; qty: number; unit: string; cost: number }>;
    totalCost: number;
    optimizations: string[];
  };
  substitutionsApplied?: Array<{ original: string; replacement: string; savings: number }>;
  budgetStatus?: 'under_budget' | 'over_budget' | 'exact';
  budgetRemaining?: number;
  budgetExceeded?: number;
  optimizationNotes: string[];
}

/**
 * Generate budget-aware recipe with cost calculations
 */
export async function generateBudgetRecipe(
  userId: string | undefined,
  request: BudgetRecipeRequest
): Promise<BudgetRecipeResponse> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  
  // Guest: Simple suggestions only
  if (userTier === 'guest') {
    return await generateGuestBudgetRecipe(request, startTime);
  }
  
  // Free: Limited features
  if (userTier === 'free') {
    return await generateFreeTierBudgetRecipe(request, startTime);
  }
  
  // Premium: Full features
  return await generatePremiumBudgetRecipe(request, startTime);
}

/**
 * Generate budget recipe for Guest tier (simple suggestions only)
 */
async function generateGuestBudgetRecipe(
  request: BudgetRecipeRequest,
  startTime: number
): Promise<BudgetRecipeResponse> {
  // Guest users get simple text suggestions, no cost calculations
  const simpleSuggestions: Record<string, string> = {
    'cheap dinner': 'Pasta with garlic and oil is very affordable. Cook pasta, sauté garlic in olive oil, add salt and pepper.',
    'cheap meal': 'Rice with vegetables and eggs is economical. Cook rice, stir-fry vegetables, scramble eggs.',
    'budget meal': 'Bean soup is nutritious and low-cost. Cook beans with vegetables and spices.',
  };
  
  const queryLower = request.query.toLowerCase();
  let suggestion = 'Here are some affordable meal ideas: pasta with garlic and oil, rice with vegetables, or bean soup.';
  
  for (const [key, value] of Object.entries(simpleSuggestions)) {
    if (queryLower.includes(key)) {
      suggestion = value;
      break;
    }
  }
  
  return {
    recipe: {
      title: 'Budget-Friendly Meal Suggestion',
      description: suggestion,
      prepTime: 10,
      cookTime: 20,
      servings: request.people || 1,
      ingredients: [],
      steps: [],
      costPerServing: 0,
      totalCost: 0,
    },
    optimizationNotes: ['Guest tier: Simple suggestions only. Upgrade for cost calculations.'],
  };
}

/**
 * Generate budget recipe for Free tier (limited features)
 */
async function generateFreeTierBudgetRecipe(
  request: BudgetRecipeRequest,
  startTime: number
): Promise<BudgetRecipeResponse & { _debug?: { modelUsed: string; fallbackUsed: string | null } }> {
  const prompt = buildFreeTierRecipePrompt(request);
  
  let modelUsed = 'gpt-4o-mini';
  let fallbackUsed: string | null = null;
  
  try {
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a recipe assistant. Provide recipes with rough cost estimates. Do not provide detailed ingredient cost breakdowns.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      const result = formatFreeTierRecipeResponse(response, request, startTime);
      (result as any)._debug = { modelUsed, fallbackUsed };
      return result;
    }
  } catch (error) {
    console.error('[Budget Recipe] GPT-4o-mini failed, trying fallback:', error);
  }
  
  // Gemini and Groq fallbacks removed in Holo upgrade S2: gpt-4o-mini above is
  // the only model, reached through the shared client that follows
  // AI_PRIMARY_MODEL. `groq` is always null; the branch below is dead.
  if (groq) {
    fallbackUsed = 'groq-llama-70b';
    const completion = await groq.chat.completions.create({
      model: 'llama-3.1-70b',
      messages: [
        {
          role: 'system',
          content: 'You are a recipe assistant. Provide recipes with rough cost estimates.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' },
    });
    
    const response = JSON.parse(completion.choices[0].message.content || '{}');
    const result = formatFreeTierRecipeResponse(response, request, startTime);
    (result as any)._debug = { modelUsed, fallbackUsed };
    return result;
  }
  
  throw new Error('No AI services available');
}

/**
 * Generate budget recipe for Premium tier (full features)
 */
async function generatePremiumBudgetRecipe(
  request: BudgetRecipeRequest,
  startTime: number
): Promise<BudgetRecipeResponse & { _debug?: { modelUsed: string; fallbackUsed: string | null } }> {
  const prompt = buildPremiumRecipePrompt(request);
  
  const modelUsed = 'gpt-4o-mini';
  const fallbackUsed: string | null = null;
  
  try {
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `You are an advanced financial recipe AI. You must:
1. Calculate EXACT cost per ingredient and per serving
2. Provide detailed cost breakdowns
3. Suggest cheaper alternatives with savings calculations
4. Optimize recipe to meet budget constraints
5. Provide ingredient-by-ingredient pricing
6. Explain cost optimizations`,
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      const result = formatPremiumRecipeResponse(response, request, startTime);
      (result as any)._debug = { modelUsed, fallbackUsed };
      return result;
    }
  } catch (error) {
    console.error('[Budget Recipe] Premium recipe failed:', error);
    throw new Error('Unable to generate budget recipe. Please try again.');
  }
  
  throw new Error('No AI services available');
}

/**
 * Build prompt for Free tier recipe
 */
function buildFreeTierRecipePrompt(request: BudgetRecipeRequest): string {
  return `Generate a budget-friendly recipe based on: "${request.query}"

${request.budget ? `Budget: ${request.budget} ${request.currency || 'EUR'}` : 'Make it as affordable as possible'}
${request.people ? `Servings: ${request.people}` : ''}
${request.mealType && request.mealType !== 'any' ? `Meal Type: ${request.mealType}` : ''}
${request.ingredients?.length ? `Available ingredients: ${request.ingredients.join(', ')}` : ''}

Requirements:
- Provide a complete recipe with ingredients and steps
- Include rough cost estimate per serving (approximate, not exact)
- Suggest simple, affordable ingredients
- No detailed ingredient cost breakdown
- No optimization explanations

Return JSON:
{
  "title": "...",
  "description": "...",
  "prepTime": X,
  "cookTime": X,
  "servings": X,
  "ingredients": [{"name": "...", "quantity": X, "unit": "..."}],
  "steps": [{"number": X, "description": "..."}],
  "approximateCostPerServing": X.XX,
  "nutrition": {"calories": X, "protein": X, "carbs": X, "fats": X}
}`;
}

/**
 * Build prompt for Premium tier recipe
 */
function buildPremiumRecipePrompt(request: BudgetRecipeRequest): string {
  return `Generate a budget-optimized recipe with detailed financial analysis based on: "${request.query}"

${request.budget ? `Budget: ${request.budget} ${request.currency || 'EUR'}` : 'Optimize for lowest cost'}
${request.people ? `Servings: ${request.people}` : ''}
${request.mealType && request.mealType !== 'any' ? `Meal Type: ${request.mealType}` : ''}
${request.ingredients?.length ? `Available ingredients: ${request.ingredients.join(', ')}` : ''}

Requirements:
1. Calculate EXACT cost per ingredient (use typical EU prices)
2. Calculate total recipe cost and cost per serving
3. Provide detailed cost breakdown with ingredient-by-ingredient pricing
4. ${request.requiresSubstitutions ? 'Suggest cheaper alternatives with savings calculations' : ''}
5. ${request.budget ? 'Optimize to stay within budget. If impossible, explain minimum cost and suggest alternatives.' : ''}
6. Provide optimization notes explaining cost-saving strategies
7. Include nutrition information

Return JSON:
{
  "title": "...",
  "description": "...",
  "prepTime": X,
  "cookTime": X,
  "servings": X,
  "ingredients": [{
    "name": "...",
    "quantity": X,
    "unit": "...",
    "cost": X.XX,
    "cheaperAlternative": "...",
    "savings": X.XX
  }],
  "steps": [{"number": X, "description": "..."}],
  "costPerServing": X.XX,
  "totalCost": X.XX,
  "nutrition": {"calories": X, "protein": X, "carbs": X, "fats": X},
  "costBreakdown": {
    "ingredients": [{"name": "...", "qty": X, "unit": "...", "cost": X.XX}],
    "totalCost": X.XX,
    "optimizations": ["..."]
  },
  "substitutionsApplied": [{"original": "...", "replacement": "...", "savings": X.XX}],
  "budgetStatus": "under_budget|over_budget|exact",
  "budgetRemaining": X.XX,
  "budgetExceeded": X.XX,
  "optimizationNotes": ["..."]
}`;
}

/**
 * Format response for Free tier recipe
 */
function formatFreeTierRecipeResponse(
  response: any,
  request: BudgetRecipeRequest,
  startTime: number
): BudgetRecipeResponse {
  const costPerServing = response.approximateCostPerServing || response.costPerServing || 0;
  const totalCost = costPerServing * (request.people || response.servings || 1);
  
  return {
    recipe: {
      title: response.title || 'Budget Recipe',
      description: response.description || '',
      prepTime: response.prepTime || 10,
      cookTime: response.cookTime || 20,
      servings: response.servings || (request.people || 1),
      ingredients: (response.ingredients || []).map((ing: any) => ({
        name: ing.name,
        quantity: ing.quantity || 1,
        unit: ing.unit || 'pieces',
        cost: 0, // Free tier doesn't provide ingredient costs
      })),
      steps: (response.steps || []).map((step: any, idx: number) => ({
        number: step.number || idx + 1,
        description: step.description || '',
      })),
      costPerServing,
      totalCost,
      nutrition: response.nutrition,
    },
    optimizationNotes: ['Free tier: Approximate costs only. Upgrade to Premium for detailed cost breakdowns.'],
  };
}

/**
 * Format response for Premium tier recipe
 */
function formatPremiumRecipeResponse(
  response: any,
  request: BudgetRecipeRequest,
  startTime: number
): BudgetRecipeResponse {
  const costPerServing = response.costPerServing || 0;
  const totalCost = response.totalCost || costPerServing * (request.people || response.servings || 1);
  
  const budgetStatus = request.budget
    ? (totalCost < request.budget ? 'under_budget' : totalCost > request.budget ? 'over_budget' : 'exact')
    : undefined;
  
  return {
    recipe: {
      title: response.title || 'Budget Recipe',
      description: response.description || '',
      prepTime: response.prepTime || 10,
      cookTime: response.cookTime || 20,
      servings: response.servings || (request.people || 1),
      ingredients: (response.ingredients || []).map((ing: any) => ({
        name: ing.name,
        quantity: ing.quantity || 1,
        unit: ing.unit || 'pieces',
        cost: ing.cost || 0,
        cheaperAlternative: ing.cheaperAlternative,
        savings: ing.savings,
      })),
      steps: (response.steps || []).map((step: any, idx: number) => ({
        number: step.number || idx + 1,
        description: step.description || '',
      })),
      costPerServing,
      totalCost,
      nutrition: response.nutrition,
    },
    costBreakdown: response.costBreakdown,
    substitutionsApplied: response.substitutionsApplied || [],
    budgetStatus,
    budgetRemaining: budgetStatus === 'under_budget' && request.budget ? request.budget - totalCost : undefined,
    budgetExceeded: budgetStatus === 'over_budget' && request.budget ? totalCost - request.budget : undefined,
    optimizationNotes: response.optimizationNotes || [],
  };
}

/**
 * Generate cost breakdown for a recipe
 */
export async function generateCostBreakdown(
  userId: string | undefined,
  recipeTitle: string,
  ingredients: Array<{ name: string; quantity: number; unit: string }>
): Promise<{
  ingredients: Array<{ name: string; qty: number; unit: string; cost: number }>;
  totalCost: number;
  optimizations: string[];
}> {
  const userTier = await getUserTier(userId);
  
  // Guest: No cost breakdown
  if (userTier === 'guest') {
    throw new Error('Cost breakdowns are available in Free tier and above.');
  }
  
  // Free: Simple estimate
  if (userTier === 'free') {
    return {
      ingredients: ingredients.map(ing => ({
        name: ing.name,
        qty: ing.quantity,
        unit: ing.unit,
        cost: 0.5, // Rough estimate
      })),
      totalCost: ingredients.length * 0.5,
      optimizations: ['Free tier: Approximate costs only.'],
    };
  }
  
  // Premium: Detailed breakdown
  const prompt = `Calculate exact cost breakdown for recipe: "${recipeTitle}"

Ingredients:
${ingredients.map(ing => `- ${ing.quantity} ${ing.unit} ${ing.name}`).join('\n')}

Requirements:
1. Calculate exact cost per ingredient (use typical EU prices)
2. Calculate total recipe cost
3. Suggest cost optimizations (cheaper alternatives, bulk buying, etc.)

Return JSON:
{
  "ingredients": [{"name": "...", "qty": X, "unit": "...", "cost": X.XX}],
  "totalCost": X.XX,
  "optimizations": ["..."]
}`;
  
  try {
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a financial recipe analyzer. Calculate exact ingredient costs and suggest optimizations.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      return {
        ingredients: response.ingredients || [],
        totalCost: response.totalCost || 0,
        optimizations: response.optimizations || [],
      };
    }
  } catch (error) {
    console.error('[Cost Breakdown] GPT-4o failed:', error);
  }
  
  throw new Error('Unable to generate cost breakdown.');
}

/**
 * Generate cheaper substitutions for ingredients
 */
export async function generateSubstitutions(
  userId: string | undefined,
  originalIngredient: string,
  recipeContext?: string
): Promise<Array<{ replacement: string; savings: number; reason: string }>> {
  const userTier = await getUserTier(userId);
  
  // Guest: Minimal suggestions
  if (userTier === 'guest') {
    return [
      { replacement: 'cheaper alternative', savings: 0, reason: 'Guest tier: Basic suggestions only.' },
    ];
  }
  
  // Free: Basic substitutions
  if (userTier === 'free') {
    const prompt = `Suggest cheaper alternatives for: "${originalIngredient}"
${recipeContext ? `Recipe context: ${recipeContext}` : ''}

Provide 2-3 cheaper alternatives with approximate savings.

Return JSON:
{
  "substitutions": [{"replacement": "...", "approximateSavings": X.XX, "reason": "..."}]
}`;
    
    try {
      if (openai) {
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: 'You are a recipe assistant. Suggest cheaper ingredient alternatives.',
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.7,
          response_format: { type: 'json_object' },
        });
        
        const response = JSON.parse(completion.choices[0].message.content || '{}');
        return (response.substitutions || []).map((sub: any) => ({
          replacement: sub.replacement,
          savings: sub.approximateSavings || 0,
          reason: sub.reason || '',
        }));
      }
    } catch (error) {
      console.error('[Substitutions] Failed:', error);
    }
  }
  
  // Premium: Detailed substitutions with exact savings
  const prompt = `Suggest cheaper alternatives for: "${originalIngredient}" with exact cost savings
${recipeContext ? `Recipe context: ${recipeContext}` : ''}

Requirements:
1. Calculate exact cost savings per unit
2. Provide 3-5 alternatives ranked by savings
3. Explain why each alternative works
4. Consider nutrition and flavor impact

Return JSON:
{
  "substitutions": [{"replacement": "...", "savings": X.XX, "reason": "...", "costPerUnit": X.XX}]
}`;
  
  try {
    if (openai) {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a financial recipe optimizer. Calculate exact savings for ingredient substitutions.',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      
      const response = JSON.parse(completion.choices[0].message.content || '{}');
      return (response.substitutions || []).map((sub: any) => ({
        replacement: sub.replacement,
        savings: sub.savings || 0,
        reason: sub.reason || '',
      }));
    }
  } catch (error) {
    console.error('[Substitutions] GPT-4o failed:', error);
  }
  
  return [];
}

export const budgetAIService = {
  generateBudgetMealPlan,
  generateBudgetRecipe,
  generateCostBreakdown,
  generateSubstitutions,
  getBudgetAIDebugInfo,
};

