/**
 * Cook With What You Have Service
 * Comprehensive AI-powered cooking system that uses current inventory
 * Tier-aware: Guest/Free/Premium with strict model routing
 */

import { supabase } from '../config/supabase.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { executeWithFallback, callGemini, openai, groq } from './aiService.js';
import { recipeService, type Recipe } from './recipeService.js';
import { deductIngredients, type RecipeIngredient } from './inventoryDeductionService.js';
import { detectChefModeRequest, executeChefMode } from './chefModeService.js';
import { env } from '../config/env.js';
import { detectLanguage, type SupportedLanguageCode } from '../utils/languageDetection.js';

export interface CookWithWhatYouHaveRequest {
  userId?: string;
  inventory?: Array<{
    name: string;
    quantity: number;
    unit: string;
    expiration_date?: string | null;
    is_open?: boolean;
  }>;
  prompt: string;
  voiceMode?: boolean;
}

export interface CookWithWhatYouHaveResponse {
  success: boolean;
  userTier: UserTier;
  modelUsed: string;
  fallbackUsed: boolean;
  
  // Recipe suggestions
  recipesSuggested: Recipe[];
  selectedRecipe?: Recipe;
  
  // Step-by-step mode
  stepsGenerated: boolean;
  steps?: Array<{
    number: number;
    description: string;
    timing?: string;
    temperature?: string;
    safetyNote?: string;
  }>;
  
  // Substitutions
  substitutions?: Array<{
    original: string;
    alternatives: Array<{
      name: string;
      available: boolean;
      explanation: string;
      textureChange?: string;
      flavorChange?: string;
      cookingTimeChange?: string;
    }>;
  }>;
  
  // Zero-waste mode
  zeroWasteMode?: boolean;
  expiringItemsPrioritized?: Array<{
    name: string;
    daysUntilExpiry: number;
    recipeUsed: string;
  }>;
  
  // Auto-deduction
  deductionPerformed: boolean;
  deductionResult?: {
    matchedIngredients: number;
    shortagesDetected: number;
    expirationUpdated: number;
  };
  
  // Voice mode
  voiceModeEnabled: boolean;
  
  // Processing metrics
  processingTimeMs: number;
  errors: string[];
}

/**
 * Detect "Cook With What You Have" intent
 */
export function detectCookWithWhatYouHaveIntent(message: string): {
  isCookRequest: boolean;
  requiresSubstitution: boolean;
  requiresZeroWaste: boolean;
  requiresStepByStep: boolean;
} {
  const lowerMessage = message.toLowerCase();
  
  const cookIndicators = [
    'cook with what i have',
    'cook something with',
    'what can i cook',
    'make something with',
    'recipe with my',
    'using my ingredients',
    'with what i have',
    'cook with my',
    'use my ingredients'
  ];
  
  const substitutionIndicators = [
    'substitute',
    'instead of',
    'don\'t have',
    'missing',
    'alternative',
    'replace',
    'what can i use instead'
  ];
  
  const zeroWasteIndicators = [
    'zero waste',
    'use everything',
    'nothing gets wasted',
    'use as many ingredients',
    'use leftovers',
    'waste nothing'
  ];
  
  const stepByStepIndicators = [
    'step by step',
    'guide me',
    'walk me through',
    'start cooking',
    'cook mode',
    'start step'
  ];
  
  return {
    isCookRequest: cookIndicators.some(ind => lowerMessage.includes(ind)),
    requiresSubstitution: substitutionIndicators.some(ind => lowerMessage.includes(ind)),
    requiresZeroWaste: zeroWasteIndicators.some(ind => lowerMessage.includes(ind)),
    requiresStepByStep: stepByStepIndicators.some(ind => lowerMessage.includes(ind))
  };
}

/**
 * Get user inventory (from database or provided)
 */
async function getUserInventory(userId?: string): Promise<Array<{
  name: string;
  quantity: number;
  unit: string;
  expiration_date?: string | null;
  is_open?: boolean;
}>> {
  if (!userId) {
    return [];
  }
  
  try {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('name, quantity, unit, expiration_date, is_open')
      .eq('user_id', userId)
      .order('use_first_score', { ascending: false })
      .limit(50);
    
    if (error) throw error;
    
    return (data || []).map(item => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      expiration_date: item.expiration_date,
      is_open: item.is_open || false
    }));
  } catch (error) {
    console.error('[Cook With What You Have] Error fetching inventory:', error);
    return [];
  }
}

/**
 * Generate recipe suggestions based on inventory (tier-aware)
 */
async function generateRecipeSuggestions(
  inventory: Array<{ name: string; quantity: number; unit: string }>,
  userTier: UserTier,
  prompt: string,
  preferences?: {
    prioritizeExpiring?: boolean;
    zeroWaste?: boolean;
  }
): Promise<Recipe[]> {
  const ingredientNames = inventory.map(item => item.name);
  const language = detectLanguage(prompt) || 'en';
  
  if (userTier === 'guest') {
    // Guest: Very basic suggestions, no personalization
    return recipeService.generateMultipleRecipesFromQueryWithTier({
      query: `simple recipe with ${ingredientNames.slice(0, 3).join(', ')}`,
      limit: 2,
      userTier: 'guest',
      preferences: { language },
    });
  } else if (userTier === 'free') {
    // Free: Basic recipes with available ingredients
    return recipeService.generateMultipleRecipesFromQueryWithTier({
      query: `recipe using ${ingredientNames.slice(0, 5).join(', ')}`,
      limit: 2,
      userInventory: ingredientNames,
      userTier: 'free',
      preferences: { language },
    });
  } else {
    // Premium: Advanced recipes with full reasoning
    const query = preferences?.zeroWaste
      ? `zero-waste recipe using as many ingredients as possible: ${ingredientNames.join(', ')}`
      : `delicious recipe using ${ingredientNames.join(', ')}`;
    
    return recipeService.generateMultipleRecipesFromQueryWithTier({
      query,
      limit: 4,
      userInventory: ingredientNames,
      userTier: 'premium',
      preferences: { language },
    });
  }
}

/**
 * Generate substitutions for missing ingredients (tier-aware)
 */
async function generateSubstitutions(
  missingIngredient: string,
  availableInventory: Array<{ name: string; quantity: number; unit: string }>,
  userTier: UserTier
): Promise<Array<{
  name: string;
  available: boolean;
  explanation: string;
  textureChange?: string;
  flavorChange?: string;
  cookingTimeChange?: string;
}>> {
  if (userTier === 'guest') {
    // Guest: Very minimal
    return [];
  }
  
  const inventoryNames = availableInventory.map(item => item.name).join(', ');
  
  const prompt = userTier === 'premium'
    ? `You are a professional chef. Suggest 3-5 substitutions for "${missingIngredient}" using these available ingredients: ${inventoryNames}.

For each substitution, provide:
- Name of substitute
- Whether it's available in the inventory
- How it changes texture
- How it changes flavor
- How it changes cooking time
- Brief explanation

Return as JSON array:
[
  {
    "name": "substitute name",
    "available": true/false,
    "explanation": "why this works",
    "textureChange": "how texture changes",
    "flavorChange": "how flavor changes",
    "cookingTimeChange": "how cooking time changes"
  }
]`
    : `Suggest 1-2 simple substitutions for "${missingIngredient}" using: ${inventoryNames}.

Return as JSON array:
[
  {
    "name": "substitute name",
    "available": true/false,
    "explanation": "brief explanation"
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
              { role: 'system', content: 'You are a culinary assistant. Return only valid JSON.' },
              { role: 'user', content: prompt }
            ],
            temperature: 0.7,
            max_tokens: userTier === 'premium' ? 800 : 400,
            response_format: { type: 'json_object' }
          });
          const content = completion.choices[0]?.message?.content || '{}';
          // Extract array from JSON object if needed
          const parsed = JSON.parse(content);
          return Array.isArray(parsed) ? JSON.stringify(parsed) : JSON.stringify(parsed.substitutions || parsed);
        } else if (provider === 'gemini') {
          return await callGemini(prompt, { temperature: 0.7, maxTokens: 400, jsonMode: true });
        } else if (provider === 'groq' && groq) {
          const completion = await groq.chat.completions.create({
            model: 'llama-3.1-70b',
            messages: [
              { role: 'system', content: 'You are a culinary assistant. Return only valid JSON.' },
              { role: 'user', content: prompt }
            ],
            temperature: 0.7,
            max_tokens: 400,
            response_format: { type: 'json_object' }
          });
          const content = completion.choices[0]?.message?.content || '{}';
          const parsed = JSON.parse(content);
          return Array.isArray(parsed) ? JSON.stringify(parsed) : JSON.stringify(parsed.substitutions || parsed);
        }
        throw new Error(`Unsupported provider: ${provider}`);
      }
    );
    
    const substitutions = JSON.parse(response);
    return Array.isArray(substitutions) ? substitutions : [];
  } catch (error) {
    console.error('[Cook With What You Have] Substitution generation failed:', error);
    return [];
  }
}

/**
 * Generate step-by-step cooking instructions (tier-aware)
 */
async function generateStepByStepInstructions(
  recipe: Recipe,
  userTier: UserTier
): Promise<Array<{
  number: number;
  description: string;
  timing?: string;
  temperature?: string;
  safetyNote?: string;
}>> {
  if (userTier === 'guest') {
    // Guest: No step-by-step mode
    return [];
  }
  
  if (userTier === 'free') {
    // Free: Basic steps from recipe
    return recipe.steps.map(step => ({
      number: step.number,
      description: step.description
    }));
  }
  
  // Premium: Enhanced steps with timing, temperature, safety
  const prompt = `Break down this recipe into detailed step-by-step cooking instructions:

Recipe: ${recipe.title}
Ingredients: ${recipe.ingredients.map(ing => `${ing.quantity} ${ing.unit} ${ing.name}`).join(', ')}
Current Steps: ${recipe.steps.map(s => `${s.number}. ${s.description}`).join('\n')}

For each step, provide:
- Step number
- Detailed description
- Timing (if applicable, e.g., "5 minutes", "until golden brown")
- Temperature (if applicable, e.g., "medium heat", "180°C")
- Safety note (if applicable, e.g., "Do not burn garlic", "Check internal temperature")

Return as JSON array:
[
  {
    "number": 1,
    "description": "detailed step",
    "timing": "optional timing",
    "temperature": "optional temperature",
    "safetyNote": "optional safety note"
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
              { role: 'system', content: 'You are a professional chef. Return only valid JSON array.' },
              { role: 'user', content: prompt }
            ],
            temperature: 0.7,
            max_tokens: 2000,
            response_format: { type: 'json_object' }
          });
          const content = completion.choices[0]?.message?.content || '{}';
          const parsed = JSON.parse(content);
          return Array.isArray(parsed) ? JSON.stringify(parsed) : JSON.stringify(parsed.steps || parsed);
        }
        throw new Error('Premium step-by-step requires OpenAI');
      }
    );
    
    const steps = JSON.parse(response);
    return Array.isArray(steps) ? steps : recipe.steps.map(s => ({
      number: s.number,
      description: s.description
    }));
  } catch (error) {
    console.error('[Cook With What You Have] Step generation failed:', error);
    // Fallback to basic steps
    return recipe.steps.map(step => ({
      number: step.number,
      description: step.description
    }));
  }
}

/**
 * Main Cook With What You Have function
 */
export async function cookWithWhatYouHave(
  request: CookWithWhatYouHaveRequest
): Promise<CookWithWhatYouHaveResponse> {
  const startTime = Date.now();
  const userTier = await getUserTier(request.userId);
  
  const response: CookWithWhatYouHaveResponse = {
    success: false,
    userTier,
    modelUsed: '',
    fallbackUsed: false,
    recipesSuggested: [],
    stepsGenerated: false,
    deductionPerformed: false,
    voiceModeEnabled: false,
    processingTimeMs: 0,
    errors: []
  };
  
  try {
    // Detect intent
    const intent = detectCookWithWhatYouHaveIntent(request.prompt);
    
    if (!intent.isCookRequest) {
      response.errors.push('Not a "Cook With What You Have" request');
      response.processingTimeMs = Date.now() - startTime;
      return response;
    }
    
    // Get inventory
    const inventory = request.inventory || await getUserInventory(request.userId);
    
    if (inventory.length === 0) {
      response.errors.push('No inventory available');
      response.processingTimeMs = Date.now() - startTime;
      return response;
    }
    
    // Determine model based on tier
    let modelUsed = '';
    let fallbackUsed = false;
    
    if (userTier === 'guest') {
      modelUsed = 'groq-llama-3.1';
    } else {
      modelUsed = 'gpt-4o-mini';
    }
    
    response.modelUsed = modelUsed;
    
    // Generate recipe suggestions
    const recipes = await generateRecipeSuggestions(
      inventory,
      userTier,
      request.prompt,
      {
        prioritizeExpiring: true,
        zeroWaste: intent.requiresZeroWaste
      }
    );
    
    response.recipesSuggested = recipes;
    
    // Select first recipe (or best match for Premium)
    if (recipes.length > 0) {
      response.selectedRecipe = recipes[0];
      
      // Generate substitutions if requested
      if (intent.requiresSubstitution && userTier !== 'guest') {
        // Find missing ingredients
        const missingIngredients = response.selectedRecipe.ingredients
          .filter(ing => !ing.available)
          .map(ing => ing.name);
        
        if (missingIngredients.length > 0) {
          const substitutions = await generateSubstitutions(
            missingIngredients[0],
            inventory,
            userTier
          );
          
          response.substitutions = [{
            original: missingIngredients[0],
            alternatives: substitutions
          }];
        }
      }
      
      // Generate step-by-step instructions if requested
      if (intent.requiresStepByStep && userTier !== 'guest') {
        const steps = await generateStepByStepInstructions(
          response.selectedRecipe,
          userTier
        );
        
        if (steps.length > 0) {
          response.steps = steps;
          response.stepsGenerated = true;
        }
      }
      
      // Zero-waste mode (Premium only)
      if (intent.requiresZeroWaste && userTier === 'premium') {
        response.zeroWasteMode = true;
        // Identify expiring items used
        const expiringItems = inventory
          .filter(item => item.expiration_date)
          .map(item => {
            const expDate = new Date(item.expiration_date!);
            const daysUntil = Math.ceil((expDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            return { ...item, daysUntilExpiry: daysUntil };
          })
          .filter(item => item.daysUntilExpiry <= 7)
          .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
        
        response.expiringItemsPrioritized = expiringItems.slice(0, 5).map(item => ({
          name: item.name,
          daysUntilExpiry: item.daysUntilExpiry,
          recipeUsed: response.selectedRecipe?.title || ''
        }));
      }
      
      // Auto-deduction (Free and Premium only)
      if (userTier !== 'guest' && response.selectedRecipe) {
        const recipeIngredients: RecipeIngredient[] = response.selectedRecipe.ingredients.map(ing => ({
          name: ing.name,
          quantity: ing.quantity,
          unit: ing.unit
        }));
        
        const deductionResult = await deductIngredients(
          request.userId,
          recipeIngredients,
          {
            createLeftovers: userTier === 'premium',
            updateExpiration: userTier === 'premium',
            addToShoppingList: userTier === 'premium'
          }
        );
        
        response.deductionPerformed = deductionResult.success;
        response.deductionResult = {
          matchedIngredients: deductionResult.matchedIngredients.length,
          shortagesDetected: deductionResult.shortagesDetected.length,
          expirationUpdated: deductionResult.expirationUpdated.length
        };
      }
    }
    
    // Voice mode (Premium only)
    if (request.voiceMode && userTier === 'premium') {
      response.voiceModeEnabled = true;
    } else if (request.voiceMode && userTier !== 'premium') {
      response.errors.push('Voice mode is Premium-only');
    }
    
    response.success = response.errors.length === 0;
  } catch (error: any) {
    response.errors.push(error.message || 'Unknown error');
  }
  
  response.processingTimeMs = Date.now() - startTime;
  return response;
}

/**
 * Get debug information for Cook With What You Have
 */
export async function getCookWithWhatYouHaveDebugInfo(
  userId?: string
): Promise<{
  userTier: UserTier;
  modelUsed: string;
  fallbackUsed: boolean;
  ingredientsParsed: number;
  recipesSuggested: number;
  selectedRecipe?: string;
  stepsGenerated: boolean;
  voiceModeEnabled: boolean;
  deductionPerformed: boolean;
  expirationUpdated: boolean;
  processingTimeMs: number;
  lastRequest?: CookWithWhatYouHaveResponse;
}> {
  const userTier = await getUserTier(userId);
  const inventory = await getUserInventory(userId);
  
  return {
    userTier,
    modelUsed: userTier === 'guest' ? 'groq-llama-3.1' : 'gpt-4o-mini',
    fallbackUsed: false,
    ingredientsParsed: inventory.length,
    recipesSuggested: 0,
    stepsGenerated: false,
    voiceModeEnabled: false,
    deductionPerformed: false,
    expirationUpdated: false,
    processingTimeMs: 0
  };
}

