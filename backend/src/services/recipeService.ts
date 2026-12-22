/**
 * Recipe Service
 * AI-powered recipe generation (OpenAI via the aiCall router)
 * Now with intelligent provider routing and circuit breakers
 * Generated recipes carry no image; the app shows the Holo chef for them
 */

import { executeWithFallback, callGemini, openai, groq } from './aiService.js';
import { logRecipeGeneration, estimateCost, RecipeGenerationMetrics } from './recipeMetrics.js';
import { SupportedLanguageCode, getLanguageName } from '../utils/languageDetection.js';
import { buildLanguagePersonalityInstructions } from '../config/multilingualPersonality.js';
import { getUnitLocalizationProfile } from '../utils/unitLocalization.js';
import { getProviderOrder, aiMetrics, circuitBreaker, AI_ROUTING_CONFIG, type Provider } from '../config/aiRouting.js';
import { coerceIngredientsEn, modelCardNutrition } from './holoRecipeCardNutrition.js';

// Enhanced cache for fast responses with longer TTL
const recipeCache = new Map<string, { recipe: Recipe; timestamp: number }>();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour for server-side cache
const CLIENT_CACHE_TTL = 30 * 60 * 1000; // 30 minutes for client-side cache

// Request deduplication - prevent duplicate API calls for same query
const pendingRequests = new Map<string, Promise<Recipe>>();

export interface RecipePreferences {
  time?: number; // minutes
  budget?: 'low' | 'medium' | 'premium'; // budget level: low = cheapest, medium = balanced, premium = higher-quality
  mealType?: string;
  dietType?: string;
  servings?: number; // number of persons
  includeIngredients?: string[]; // specific ingredients to include
  excludeIngredients?: string[]; // specific ingredients to exclude
  language?: SupportedLanguageCode; // language for recipe generation
  cuisine?: string; // cuisine type (e.g., Italian, Mexican, Asian)
  caloriesMin?: number; // minimum calories per serving
  caloriesMax?: number; // maximum calories per serving
  difficulty?: string; // desired difficulty level (e.g., easy, medium, hard)
  allergies?: string[]; // user allergies to avoid
  dislikedIngredients?: string[]; // ingredients the user wants excluded
}

function buildStrictRecipeLanguageInstruction(language: SupportedLanguageCode): string {
  const languageName = getLanguageName(language);
  const unitProfile = getUnitLocalizationProfile(language);
  const unitExamples = Object.values(unitProfile.units).slice(0, 5).join(', ');

  let instruction = `CRITICAL LANGUAGE REQUIREMENT: Return the recipe ONLY in ${languageName} (${language}). Do not mix languages.\n`;
  instruction += `- Do NOT translate JSON keys; keep keys exactly as specified.\n`;
  instruction += `- Translate ALL user-visible string values (title, description, ingredient names, step descriptions, tags, meal_type, diet_type, and any notes/missing-ingredients text) into ${languageName}.\n`;
  instruction += `- Use ${unitProfile.decimalSeparator} as the decimal separator (e.g., ${unitProfile.formatNumber(1.5, 1)}).\n`;
  instruction += `- Use local unit abbreviations when writing units (e.g., ${unitExamples}).\n`;
  if (language !== 'en') {
    instruction += `- NO English words should appear in the recipe. Do not mix languages.\n`;
  }
  return instruction.trim();
}

export interface StreamingRecipeUpdate {
  type: 'partial' | 'complete' | 'error';
  recipe?: Partial<Recipe>;
  error?: string;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  image_url?: string;
  prepTime: number;
  cookTime: number;
  servings: number;
  /** Per serving, computed by the server from ingredients_en (applyServerNutrition); null when it could not be. */
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
  costPerServing: number;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    available: boolean;
  }>;
  steps: Array<{
    number: number;
    description: string;
  }>;
  tags: string[];
  meal_type?: string;
  diet_type?: string;
  ai_provider?: string; // AI provider info: "Guest (GROQ)", "Free (GEMINI)", "Premium (gpt-4o-mini)"
}

export const recipeService = {
  /**
   * Generate recipe with request deduplication
   * Prevents duplicate API calls for the same query
   */
  generateRecipe: async (
    ingredients: string[],
    preferences?: RecipePreferences
  ): Promise<Recipe> => {
    // Create cache key
    const cacheKey = `${ingredients.sort().join(',')}-${JSON.stringify(preferences)}`;
    const cached = recipeCache.get(cacheKey);
    
    // Check cache first
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.recipe;
    }

    // Check if there's already a pending request for this query (deduplication)
    const pending = pendingRequests.get(cacheKey);
    if (pending) {
      return pending;
    }

    // Create new request promise with multi-AI support
    const requestPromise = (async () => {
      try {
        // Resolved language is passed via preferences from controller (source of truth: user_settings.language).
        // Default to English when missing/unavailable.
        const language: SupportedLanguageCode = preferences?.language || 'en';
        const prompt = buildRecipePrompt(ingredients, preferences);
        
        // Use AI service router with fallback chain: Gemini → Groq → OpenAI → Mock
        const recipe = await executeWithFallback(
          'recipe',
          async (provider) => {
            console.log(`[Recipe] Generating with ${provider}...`);
            
            if (provider === 'gemini') {
              // Use Gemini for free recipe generation
              const response = await callGemini(prompt, {
                temperature: 0.7,
                maxTokens: 2000,
                jsonMode: true,
              });
              
              // Parse JSON response
              let jsonText = response.trim();
              if (jsonText.startsWith('```json')) {
                jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
              } else if (jsonText.startsWith('```')) {
                jsonText = jsonText.replace(/```\n?/g, '');
              }
              
              const recipeData = JSON.parse(jsonText);
              return await formatRecipeResponse(recipeData, preferences);
            }
            
            
if (provider === 'openai') {
              // Use OpenAI for premium quality
              if (!openai) throw new Error('OpenAI not available');
              
              const completion = await openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [
                  {
                    role: 'system',
                    content: `You are a professional chef and recipe creator. Generate COMPLETE, DETAILED, REAL recipes in JSON format.

CRITICAL REQUIREMENTS:
1. Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
2. Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units
3. Include AT LEAST 5-8 detailed cooking steps
4. Cost per serving must be realistic ($2-$15 range typically)
5. Prep and cook times must be realistic (not just defaults)
6. Include proper measurements (cups, tbsp, oz, grams, etc.)
7. Steps should be detailed and actionable

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE recipes.

${buildStrictRecipeLanguageInstruction(language)}`,
                  },
                  {
                    role: 'user',
                    content: prompt,
                  },
                ],
                response_format: { type: 'json_object' },
                max_tokens: 2000,
                temperature: 0.6,
              });
              
              const response = JSON.parse(completion.choices[0].message.content || '{}');
              return await formatRecipeResponse(response, preferences);
            }
            
            throw new Error(`Provider ${provider} not supported for recipe generation`);
          },
          cacheKey
        );
        
        // Cache the result
        recipeCache.set(cacheKey, { recipe, timestamp: Date.now() });
        return recipe;
        
      } catch (error) {
        console.error('Recipe generation error:', error);
        // Fallback to mock recipe
        const recipe = getMockRecipe(ingredients, preferences);
        recipeCache.set(cacheKey, { recipe, timestamp: Date.now() });
        return recipe;
      } finally {
        // Clean up pending request
        pendingRequests.delete(cacheKey);
      }
    })();

    // Store pending request for deduplication
    pendingRequests.set(cacheKey, requestPromise);
    
    return requestPromise;
  },

  generateMultipleRecipes: async (
    ingredients: string[],
    limit: number = 5,
    preferences?: RecipePreferences
  ): Promise<Recipe[]> => {
    // Generate multiple recipes in parallel for speed with variety
    const promises = Array.from({ length: limit }, (_, i) =>
      generateRecipeWithVariety(ingredients, preferences, i)
    );
    
    return Promise.all(promises);
  },

  searchRecipes: async (query: string, limit: number = 20): Promise<Recipe[]> => {
    // For now, return cached recipes that match the query
    // In production, this would query the database
    const results: Recipe[] = [];
    const queryLower = query.toLowerCase();
    
    for (const { recipe } of recipeCache.values()) {
      if (
        recipe.title.toLowerCase().includes(queryLower) ||
        recipe.description.toLowerCase().includes(queryLower) ||
        recipe.tags.some(tag => tag.toLowerCase().includes(queryLower)) ||
        recipe.ingredients.some(ing => ing.name.toLowerCase().includes(queryLower))
      ) {
        results.push(recipe);
        if (results.length >= limit) break;
      }
    }
    
    return results;
  },

  /**
   * Generate multiple recipes from a query with tier-based AI selection
   * Guest: GROQ only
   * Free: GEMINI only
   * Premium: GPT-4
   * Generates ideal recipes with matching photos, complete info, and high quality
   * Ensures variety within the same dish type (e.g., 5 different salads when searching "salad")
   */
  generateMultipleRecipesFromQueryWithTier: async (
    options: {
      query: string;
      limit?: number;
      userInventory?: string[];
      userTier?: 'guest' | 'free' | 'standard' | 'premium';
      preferences?: RecipePreferences;
    }
  ): Promise<Recipe[]> => {
    const { query, limit = 5, userInventory, userTier = 'guest', preferences } = options;
    console.log(`[RECIPE TIER MULTIPLE] Generating ${limit} recipes for tier: ${userTier} (MAX SPEED)`);
    
    // Generate multiple recipes in parallel for maximum speed
    const promises = Array.from({ length: limit }, (_, index) => {
      // Create unique cache key for each recipe variation
      const variationCacheKey = `query:${query}-${userTier}-${index}-${JSON.stringify(userInventory)}-${JSON.stringify(preferences)}`;
      
      // Check cache first (instant return if cached)
      const cached = recipeCache.get(variationCacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        console.log(`[RECIPE TIER MULTIPLE] Using cached recipe ${index + 1}`);
        return Promise.resolve(cached.recipe);
      }
      
      // Generate recipe with variety based on index (parallel execution for speed)
      return generateRecipeFromQueryWithTierVariety(
        query,
        userInventory,
        userTier,
        preferences,
        index,
        variationCacheKey
      ).catch((error) => {
        console.error(`[RECIPE TIER MULTIPLE] Failed to generate recipe ${index + 1}:`, error);
        // Return null for failed recipes, we'll filter them out
        return null;
      });
    });
    
    // Wait for all recipes in parallel (maximum speed) with timeout
    const timeoutPromise = new Promise<Recipe[]>((resolve) => {
      setTimeout(() => {
        console.warn(`[RECIPE TIER MULTIPLE] ⚠️ Timeout reached, returning partial results`);
        resolve([]);
      }, 30000); // 30 second timeout
    });
    
    const resultsPromise = Promise.all(promises).then((results) => {
      const recipes = results.filter((recipe): recipe is Recipe => recipe !== null);
      console.log(`[RECIPE TIER MULTIPLE] ✅ Generated ${recipes.length}/${limit} ideal recipes with tier-based AI (parallel execution)`);
      return recipes;
    });
    
    // Race between results and timeout
    let recipes = await Promise.race([resultsPromise, timeoutPromise]);
    
    if (recipes.length === 0) {
      console.error(`[RECIPE TIER MULTIPLE] ❌ No recipes generated! This should not happen.`);
    }
    
    // INVENTORY-FIRST: Rank all recipes by inventory match for all tiers
    // This ensures "from my products" recipes appear first
    if (recipes.length > 1 && userInventory && userInventory.length > 0) {
      recipes = rankRecipesByRelevance(recipes, userInventory, query);
      console.log(`[RECIPE TIER MULTIPLE] ✅ Inventory-first ranked ${recipes.length} recipes (tier: ${userTier})`);
    }
    
    return recipes;
  },

  /**
   * Generate a recipe from a natural language query with tier-based AI selection
   * Guest: GROQ only
   * Free: GEMINI only
   * Premium: GPT-4
   */
  generateRecipeFromQueryWithTier: async (
    query: string,
    userInventory?: string[],
    userTier: 'guest' | 'free' | 'standard' | 'premium' = 'guest',
    preferences?: RecipePreferences
  ): Promise<Recipe> => {
    // Normalize user inventory ingredients (spelling correction)
    const normalizedInventory = userInventory?.map(ing => normalizeIngredient(ing));
    
    // Extract and normalize ingredients from query
    const queryIngredients = extractAndNormalizeIngredients(query);
    
    // Create cache key for query-based generation
    const cacheKey = `query:${query}-${userTier}-${JSON.stringify(normalizedInventory)}-${JSON.stringify(preferences)}`;
    const cached = recipeCache.get(cacheKey);
    
    // Check cache first
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.recipe;
    }

    // Check if there's already a pending request for this query (deduplication)
    const pending = pendingRequests.get(cacheKey);
    if (pending) {
      return pending;
    }

    // Create new request promise with proper tier routing
    const requestPromise = (async () => {
      const startTime = Date.now();
      try {
        if (userTier === 'guest') {
          // Guest: GROQ only, NO personalization, NO images
          console.log(`[RECIPE TIER] Guest user - using GROQ only (no personalization, no images)`);
          // Since Holo upgrade S2 guests reach no model (Groq retired, A12/Q8).
          throw new Error('Recipe generation requires a signed-in user');
        } else if (userTier === 'free') {
          // Free: GPT-4o-mini primary, fallback to Gemini Flash/GROQ, basic personalization
          console.log(`[RECIPE TIER] Free user - using GPT-4o-mini primary (fallback: Gemini/Groq), basic personalization`);
          return await generateRecipeFromQueryWithGemini(query, normalizedInventory, preferences, cacheKey);
        } else {
          // Premium: GPT-4o primary, full personalization
          console.log(`[RECIPE TIER] Premium user - using GPT-4o, full personalization`);
          if (!openai) {
            throw new Error('OpenAI not available for premium users');
          }
          return await generateRecipeFromQueryWithGPT4(query, normalizedInventory, preferences, cacheKey, 0);
        }
      } catch (error: any) {
        const responseTime = Date.now() - startTime;
        logRecipeGeneration({
          userTier,
          textModelUsed: 'unknown',
          imageModelUsed: null,
          fallbackUsed: false,
          personalizationEnabled: userTier !== 'guest',
          responseTime,
          timestamp: Date.now(),
          query,
          success: false,
          error: error.message,
        });
        throw error;
      } finally {
        // Clean up pending request
        pendingRequests.delete(cacheKey);
      }
    })();

    // Store pending request for deduplication
    pendingRequests.set(cacheKey, requestPromise);
    
    return requestPromise;
  },

  /**
   * Fast recipe generation optimized for "Another Recipe" (10-15 second target)
   * Single AI call returning complete recipe with image
   * No caching, no deduplication (always generates new recipe)
   */
  generateRecipeFromQueryFast: async (
    query: string,
    userInventory?: string[],
    preferences?: RecipePreferences & { excludeTitle?: string }
  ): Promise<Recipe> => {
    const startTime = Date.now();
    console.log(`[RECIPE FAST] Starting fast generation for: "${query}"`);
    
    // Normalize user inventory (quick)
    const normalizedInventory = userInventory?.slice(0, 15).map(ing => normalizeIngredient(ing));
    const language: SupportedLanguageCode = preferences?.language || 'en';
    
    try {
      // Groq fast path removed in Holo upgrade S2. callGemini now routes through
      // aiCall('legacy_text') to the configured primary model.
      if (openai) {
        const recipe = await callGemini(buildFastRecipePrompt(query, normalizedInventory, preferences), {
          temperature: 0.8,
          maxTokens: 1500,
          jsonMode: true,
        });
        // Parse and format...
        let jsonText = recipe.trim();
        if (jsonText.startsWith('```json')) {
          jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
        } else if (jsonText.startsWith('```')) {
          jsonText = jsonText.replace(/```\n?/g, '');
        }
        const recipeData = JSON.parse(jsonText);
        
        return {
          id: `fast_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          title: recipeData.title || 'Generated Recipe',
          description: recipeData.description || 'A delicious recipe',
          prepTime: recipeData.prepTime || 15,
          cookTime: recipeData.cookTime || 30,
          servings: recipeData.servings || 4,
          ...(await serverNutrition(recipeData)),
          costPerServing: recipeData.costPerServing || 5,
          ingredients: recipeData.ingredients || [],
          steps: recipeData.steps || [],
          tags: recipeData.tags || ['generated'],
          meal_type: recipeData.meal_type || 'Dinner',
          ai_provider: 'OpenAI (Fast)',
        };
      }
      
      throw new Error('No AI provider available');
    } catch (error: any) {
      const duration = Date.now() - startTime;
      console.error(`[RECIPE FAST] Failed after ${duration}ms:`, error.message);
      throw error;
    }
  },

  /**
   * Generate a recipe from a natural language query with streaming support
   * Uses GPT to understand the user's request and generate a complete recipe with image
   * Supports request deduplication and aggressive caching
   * @deprecated Use generateRecipeFromQueryWithTier instead
   */
  generateRecipeFromQuery: async (
    query: string,
    userInventory?: string[],
    preferences?: RecipePreferences
  ): Promise<Recipe> => {
    // Create cache key for query-based generation
    const cacheKey = `query:${query}-${JSON.stringify(userInventory)}-${JSON.stringify(preferences)}`;
    const cached = recipeCache.get(cacheKey);
    
    // Check cache first
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.recipe;
    }

    // Check if there's already a pending request for this query (deduplication)
    const pending = pendingRequests.get(cacheKey);
    if (pending) {
      return pending;
    }

    // Create new request promise
    const requestPromise = (async () => {
      try {
        if (!openai) {
          // Fallback to mock recipe if OpenAI not configured
          return getMockRecipe([], preferences);
        }

        return await generateRecipeFromQueryInternal(query, userInventory, preferences, cacheKey);
      } finally {
        // Clean up pending request
        pendingRequests.delete(cacheKey);
      }
    })();

    // Store pending request for deduplication
    pendingRequests.set(cacheKey, requestPromise);
    
    return requestPromise;
  },

  /**
   * Generate multiple recipes from a query with preferences
   * Similar to generateMultipleRecipes but uses a natural language query instead of ingredients
   */
  generateMultipleRecipesFromQuery: async (
    query: string,
    limit: number = 5,
    preferences?: RecipePreferences,
    userInventory?: string[]
  ): Promise<Recipe[]> => {
    // Generate multiple recipes in parallel with variety
    const promises = Array.from({ length: limit }, (_, i) =>
      generateRecipeFromQueryWithVariety(query, userInventory, preferences, i)
    );
    
    return Promise.all(promises);
  },

  /**
   * Generate custom recipe with advanced preferences
   * Optimized for form-based generation with all preference options
   */
  generateCustomRecipe: async (
    query: string,
    preferences: RecipePreferences,
    userInventory?: string[]
  ): Promise<Recipe> => {
    // Create cache key for custom generation
    const cacheKey = `custom:${query}-${JSON.stringify(preferences)}-${JSON.stringify(userInventory)}`;
    const cached = recipeCache.get(cacheKey);
    
    // Check cache first
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.recipe;
    }

    // Check if there's already a pending request for this query (deduplication)
    const pending = pendingRequests.get(cacheKey);
    if (pending) {
      return pending;
    }

    // Create new request promise
    const requestPromise = (async () => {
      try {
        if (!openai) {
          return getMockRecipe([], preferences);
        }

        return await generateRecipeFromQueryInternal(query, userInventory, preferences, cacheKey);
      } finally {
        // Clean up pending request
        pendingRequests.delete(cacheKey);
      }
    })();

    // Store pending request for deduplication
    pendingRequests.set(cacheKey, requestPromise);
    
    return requestPromise;
  },

  /**
   * Clear cache for a specific query or all cache
   */
  clearCache: (query?: string) => {
    if (query) {
      // Clear specific query from cache
      for (const [key] of recipeCache.entries()) {
        if (key.includes(query)) {
          recipeCache.delete(key);
        }
      }
    } else {
      // Clear all cache
      recipeCache.clear();
    }
  },

  /**
   * Get cache statistics
   */
  getCacheStats: () => {
    return {
      size: recipeCache.size,
      pendingRequests: pendingRequests.size,
      ttl: CACHE_TTL,
    };
  },
};

/**
 * Generate a single recipe with variety based on index for tier-based generation
 * Ensures variety within the same dish type (e.g., 5 different salads, not different dishes)
 */
async function generateRecipeFromQueryWithTierVariety(
  query: string,
  userInventory?: string[],
  userTier: 'guest' | 'free' | 'standard' | 'premium' = 'guest',
  preferences?: RecipePreferences,
  index: number = 0,
  cacheKey?: string
): Promise<Recipe> {
  // Extract the main dish type from query (e.g., "salad", "pasta", "chicken")
  const queryLower = query.toLowerCase().trim();
  const dishTypes = ['salad', 'pasta', 'pizza', 'soup', 'chicken', 'beef', 'fish', 'dessert', 'cake', 'bread', 'rice', 'sandwich', 'burger', 'taco', 'burrito', 'curry', 'stir fry', 'casserole', 'lasagna', 'risotto'];
  
  let mainDishType = '';
  for (const dishType of dishTypes) {
    if (queryLower.includes(dishType)) {
      mainDishType = dishType;
      break;
    }
  }
  
  // Variety styles that keep the same dish type but add variety
  const varietyStyles = [
    'classic',
    'Mediterranean',
    'Asian',
    'Italian',
    'Mexican',
    'French',
    'American',
    'fusion',
    'gourmet',
    'traditional',
  ];
  
  const preparationStyles = [
    'fresh',
    'grilled',
    'roasted',
    'baked',
    'creamy',
    'spicy',
    'herbed',
    'citrus',
    'garlic',
    'honey',
  ];
  
  const varietyStyle = varietyStyles[index % varietyStyles.length];
  const prepStyle = preparationStyles[index % preparationStyles.length];
  
  // Build enhanced query that maintains dish type but adds variety
  let enhancedQuery = query;
  if (mainDishType) {
    // If we found a dish type, create variations of that same dish
    // e.g., "salad" -> "classic salad", "Mediterranean salad", "Asian salad", etc.
    enhancedQuery = `${varietyStyle} ${prepStyle} ${mainDishType}`;
    // Preserve any additional modifiers from original query
    const originalWords = queryLower.split(' ').filter(w => 
      w.length > 2 && 
      !dishTypes.includes(w) && 
      !varietyStyles.some(v => v.toLowerCase() === w) &&
      !preparationStyles.some(p => p.toLowerCase() === w)
    );
    if (originalWords.length > 0) {
      enhancedQuery = `${enhancedQuery} ${originalWords.join(' ')}`;
    }
  } else {
    // No specific dish type found, add variety to the whole query
    enhancedQuery = `${varietyStyle} ${prepStyle} ${query}`;
  }
  
  // Generate recipe using tier-based AI directly (avoid circular reference)
  // Pass index for image variation (ensures unique images for same category)
  if (userTier === 'guest') {
    // Guest: GROQ only
    // Since Holo upgrade S2 guests reach no model (Groq retired, A12/Q8).
    throw new Error('Recipe generation requires a signed-in user');
  } else if (userTier === 'free') {
    // Free: GEMINI only
    return await generateRecipeFromQueryWithGemini(enhancedQuery, userInventory, preferences, cacheKey, index);
  } else {
    // Premium: GPT-4
    if (!openai) {
      throw new Error('OpenAI not available for premium users');
    }
    return await generateRecipeFromQueryWithGPT4(enhancedQuery, userInventory, preferences, cacheKey, index);
  }
}

/**
 * Validate personalization based on user tier
 */
function validatePersonalization(userTier: 'guest' | 'free' | 'standard' | 'premium', preferences?: RecipePreferences): { valid: boolean; sanitized?: RecipePreferences } {
  if (userTier === 'guest') {
    // Guest: NO personalization allowed, but language is allowed (output formatting)
    const sanitized: RecipePreferences = {};
    if (preferences?.language) sanitized.language = preferences.language;
    return { valid: true, sanitized };
  }
  
  if (userTier === 'free') {
    // Free: Basic personalization only (time, servings, diet, meal type, budget, calories, exclude)
    const sanitized: RecipePreferences = {};
    if (preferences?.language) sanitized.language = preferences.language;
    if (preferences?.time) sanitized.time = preferences.time;
    if (preferences?.servings) sanitized.servings = preferences.servings;
    if (preferences?.mealType) sanitized.mealType = preferences.mealType;
    if (preferences?.budget) sanitized.budget = preferences.budget;
    if (preferences?.cuisine) sanitized.cuisine = preferences.cuisine;
    if (preferences?.caloriesMin) sanitized.caloriesMin = preferences.caloriesMin;
    if (preferences?.caloriesMax) sanitized.caloriesMax = preferences.caloriesMax;
    if (preferences?.excludeIngredients) sanitized.excludeIngredients = preferences.excludeIngredients;
    // Basic diet/allergy support
    if (preferences?.dietType && ['Vegetarian', 'Vegan', 'Gluten-free', 'Sugar-free'].includes(preferences.dietType)) {
      sanitized.dietType = preferences.dietType;
    }
    return { valid: true, sanitized };
  }
  
  // Premium: Full personalization enabled
  return { valid: true, sanitized: preferences };
}

/**
 * Generate recipe using GEMINI (for FREE users - with fallback)
 */
async function generateRecipeFromQueryWithGemini(
  query: string,
  userInventory?: string[],
  preferences?: RecipePreferences,
  cacheKey?: string,
  variationIndex: number = 0,
  useFallback: boolean = false
): Promise<Recipe> {
  try {
    const systemPromptBase = `You are an expert chef and recipe creator. Generate COMPLETE, DETAILED, REAL recipes in JSON format.

CRITICAL REQUIREMENTS:
- Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
- Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units (cups, tbsp, oz, grams, etc.)
- Include AT LEAST 5-8 DETAILED cooking steps with clear instructions
- Cost per serving must be realistic ($2-$15 range typically)
- Prep and cook times must be realistic for the dish (not generic defaults)
- Description should be appetizing and specific to the dish
- Tags should be relevant and descriptive

Return ONLY a valid JSON object with this exact structure:
{
  "title": "Specific Recipe Title",
  "description": "Detailed, appetizing description of the dish",
  "prepTime": 15,
  "cookTime": 30,
  "servings": 4,
  "ingredients_en": [{"name_en": "chicken breast", "grams": 300}],
  "costPerServing": 5.50,
  "ingredients": [
    {"name": "ingredient name", "quantity": 2, "unit": "cups", "available": false}
  ],
  "steps": [
    {"number": 1, "description": "Detailed step instruction"},
    {"number": 2, "description": "Detailed step instruction"}
  ],
  "tags": ["relevant", "descriptive", "tags"],
  "meal_type": "Dinner",
  "diet_type": "Vegetarian"
}

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE, DELICIOUS recipes.`;

    // Validate and sanitize personalization for free tier
    const { sanitized } = validatePersonalization('free', preferences);
    const language: SupportedLanguageCode = sanitized?.language || 'en';
    const systemPrompt = `${systemPromptBase}\n\n${buildStrictRecipeLanguageInstruction(language)}`;
    
    let userPrompt = `User request: "${query}"\n\n`;
    
    // Free tier: Inventory-first approach with missing ingredient detection
    if (userInventory && userInventory.length > 0) {
      userPrompt += `\n=== FRIDGE SNAPSHOT (User's Inventory) ===\n`;
      userPrompt += `Available ingredients: ${userInventory.join(', ')}\n`;
      userPrompt += `===========================================\n\n`;
      userPrompt += `INVENTORY-FIRST REQUIREMENTS (Critical):\n`;
      userPrompt += `- Use ONLY ingredients from the Fridge Snapshot above whenever possible.\n`;
      userPrompt += `- Mark each ingredient as "available: true" if it's in the snapshot, "available: false" if not.\n`;
      userPrompt += `- Minimize missing ingredients - only add essential basics (salt, pepper, oil, water).\n`;
      userPrompt += `- If something is missing, list it clearly so the user knows what to buy.\n`;
      userPrompt += `- Do NOT invent ingredients not in the inventory unless absolutely necessary.\n\n`;
    }
    
    if (sanitized?.time) {
      userPrompt += `Time constraint: ${sanitized.time} minutes total.\n`;
    }
    if (sanitized?.servings) {
      userPrompt += `Number of servings: ${sanitized.servings} persons.\n`;
    }
    if (sanitized?.dietType) {
      userPrompt += `Dietary restriction: ${sanitized.dietType}.\n`;
    }
    if (sanitized?.mealType) {
      userPrompt += `Meal type: ${sanitized.mealType}.\n`;
    }
    if (sanitized?.budget) {
      userPrompt += `Budget level: ${sanitized.budget}.\n`;
    }
    if (sanitized?.cuisine) {
      userPrompt += `Cuisine style: ${sanitized.cuisine}.\n`;
    }
    if (sanitized?.caloriesMin || sanitized?.caloriesMax) {
      if (sanitized.caloriesMin && sanitized.caloriesMax) {
        userPrompt += `Calories per serving: between ${sanitized.caloriesMin} and ${sanitized.caloriesMax} kcal.\n`;
      } else if (sanitized.caloriesMin) {
        userPrompt += `Calories per serving: at least ${sanitized.caloriesMin} kcal.\n`;
      } else if (sanitized.caloriesMax) {
        userPrompt += `Calories per serving: at most ${sanitized.caloriesMax} kcal.\n`;
      }
    }
    if (sanitized?.excludeIngredients && sanitized.excludeIngredients.length > 0) {
      userPrompt += `Must NOT include these ingredients: ${sanitized.excludeIngredients.join(', ')}.\n`;
    }

    userPrompt += `\nGenerate a complete, detailed recipe based on this request.`;

    const startTime = Date.now();
    let modelUsed: string = AI_ROUTING_CONFIG.primary;
    let fallbackUsed = false;
    let recipeData: any;

    // Get provider order based on availability (Gemini primary by default)
    const providerOrder = getProviderOrder(
      { openai: !!openai },
      'free'
    );
    
    console.log(`[FREE TIER] Provider order: ${providerOrder.join(' → ')}`);
    
    let lastError: Error | null = null;
    
    // Try providers in order with circuit breaker
    for (let i = 0; i < providerOrder.length; i++) {
      const provider = providerOrder[i];
      
      // Check circuit breaker
      if (!circuitBreaker.canAttempt(provider)) {
        console.warn(`[FREE TIER] ${provider} circuit breaker is open, skipping`);
        continue;
      }
      
      if (i > 0) {
        fallbackUsed = true;
        aiMetrics.recordFallback(providerOrder[i - 1], provider);
      }
      
      try {
        console.log(`[FREE TIER] Trying ${provider}...`);
        
        if (provider === 'gemini') {
          modelUsed = AI_ROUTING_CONFIG.providers.gemini.model;
          const response = await callGemini(`${systemPrompt}\n\n${userPrompt}`, {
            temperature: 0.7,
            maxTokens: 2000,
          });
          
          let jsonText = response.trim();
          if (jsonText.startsWith('```json')) {
            jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
          } else if (jsonText.startsWith('```')) {
            jsonText = jsonText.replace(/```\n?/g, '');
          }
          
          recipeData = JSON.parse(jsonText);
          console.log(`[FREE TIER] ✅ ${provider} succeeded`);
          break;
        } 
        else if (provider === 'openai-mini' && openai) {
          modelUsed = 'gpt-4o-mini';
          const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            response_format: { type: 'json_object' },
            max_tokens: 2000,
            temperature: 0.7,
          });
          
          recipeData = JSON.parse(completion.choices[0]?.message?.content || '{}');
          console.log(`[FREE TIER] ✅ ${provider} succeeded`);
          break;
        }
} catch (error: any) {
        console.warn(`[FREE TIER] ❌ ${provider} failed:`, error.message);
        lastError = error;
        
        // Record failure for metrics
        const isRateLimit = error.message.includes('429') || error.message.includes('quota');
        aiMetrics.recordFailure(provider, isRateLimit);
        
        // Continue to next provider
        continue;
      }
    }
    
    // If all providers failed, throw error
    if (!recipeData) {
      throw new Error(`All free tier models failed: ${providerOrder.join(', ')}. Last error: ${lastError?.message}`);
    }
    
    const responseTime = Date.now() - startTime;
    
    const recipe = await formatRecipeResponse(recipeData, sanitized, `Free (${modelUsed}${fallbackUsed ? ' fallback' : ''})`);
    
    // Log metrics
    logRecipeGeneration({
      userTier: 'free',
      textModelUsed: modelUsed,
      imageModelUsed: 'stock-images',
      fallbackUsed,
      personalizationEnabled: true,
      responseTime,
      generationCost: estimateCost(modelUsed, 1500), // Rough estimate
      timestamp: Date.now(),
      query,
      success: true,
    });
    
    // Cache the result if cacheKey provided
    if (cacheKey) {
      recipeCache.set(cacheKey, { recipe, timestamp: Date.now() });
    }
    
    return recipe;
  } catch (error: any) {
    const responseTime = Date.now() - (Date.now() - 1000); // Rough estimate
    logRecipeGeneration({
      userTier: 'free',
      textModelUsed: 'unknown',
      imageModelUsed: null,
      fallbackUsed: false,
      personalizationEnabled: true,
      responseTime,
      timestamp: Date.now(),
      query,
      success: false,
      error: error.message,
    });
    console.error('FREE TIER recipe generation error:', error);
    throw error; // Re-throw to allow fallback at higher level
  }
}

/**
 * Generate recipe using GPT-4o for premium users
 */
async function generateRecipeFromQueryWithGPT4(
  query: string,
  userInventory?: string[],
  preferences?: RecipePreferences,
  cacheKey?: string,
  variationIndex: number = 0
): Promise<Recipe> {
  if (!openai) {
    throw new Error('OpenAI not available');
  }

  // Premium: Full personalization enabled
  const { sanitized } = validatePersonalization('premium', preferences);
  const language: SupportedLanguageCode = sanitized?.language || 'en';

  const startTime = Date.now();
  const modelUsed = 'gpt-4o-mini';
  const fallbackUsed = false;
  let recipeData: any;

  try {
    const systemPromptBase = `You are an expert chef and recipe creator. Generate COMPLETE, DETAILED, REAL recipes in JSON format.

CRITICAL REQUIREMENTS:
- Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
- Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units (cups, tbsp, oz, grams, etc.)
- Include AT LEAST 5-8 DETAILED cooking steps with clear instructions
- Cost per serving must be realistic ($2-$15 range typically)
- Prep and cook times must be realistic for the dish (not generic defaults)
- Description should be appetizing and specific to the dish
- Tags should be relevant and descriptive

Return ONLY a valid JSON object with this exact structure:
{
  "title": "Specific Recipe Title",
  "description": "Detailed, appetizing description of the dish",
  "prepTime": 15,
  "cookTime": 30,
  "servings": 4,
  "ingredients_en": [{"name_en": "chicken breast", "grams": 300}],
  "costPerServing": 5.50,
  "ingredients": [
    {"name": "ingredient name", "quantity": 2, "unit": "cups", "available": false}
  ],
  "steps": [
    {"number": 1, "description": "Detailed step instruction"},
    {"number": 2, "description": "Detailed step instruction"}
  ],
  "tags": ["relevant", "descriptive", "tags"],
  "meal_type": "Dinner",
  "diet_type": "Vegetarian"
}

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE, DELICIOUS recipes.`;
    const systemPrompt = `${systemPromptBase}\n\n${buildStrictRecipeLanguageInstruction(language)}`;

    let userPrompt = `User request: "${query}"\n\n`;
    
    // Premium: Full personalization with inventory-first approach
    if (userInventory && userInventory.length > 0) {
      userPrompt += `=== FRIDGE SNAPSHOT (User's Inventory) ===\n`;
      userPrompt += `Available ingredients: ${userInventory.join(', ')}\n`;
      userPrompt += `===========================================\n\n`;
      userPrompt += `INVENTORY-FIRST REQUIREMENTS (Critical - Premium Priority):\n`;
      userPrompt += `- Use ONLY ingredients from the Fridge Snapshot above whenever possible.\n`;
      userPrompt += `- Mark each ingredient as "available: true" if it's in the snapshot, "available: false" if not.\n`;
      userPrompt += `- Minimize missing ingredients - prefer recipes that use what the user already has.\n`;
      userPrompt += `- Only add essential basics (salt, pepper, oil, water) that are commonly available.\n`;
      userPrompt += `- If something is missing, clearly list it so the user knows exactly what to buy.\n`;
      userPrompt += `- Do NOT invent or assume ingredients not in the provided inventory.\n`;
      userPrompt += `- The FIRST recipes shown should maximize use of available ingredients.\n\n`;
    } else {
      // Even without inventory, detect what might be missing
      userPrompt += `IMPORTANT: Analyze the query and detect any missing essential ingredients. If common ingredients are missing (e.g., oil, salt, spices), mention them in the description as "You may also need: [list]".\n\n`;
    }
    
    if (sanitized?.time) {
      userPrompt += `Time constraint: ${sanitized.time} minutes total (prep + cook time).\n`;
    }
    if (sanitized?.servings) {
      userPrompt += `Number of servings: ${sanitized.servings} persons.\n`;
    }
    if (sanitized?.mealType) {
      userPrompt += `Meal type: ${sanitized.mealType}.\n`;
    }
    if (sanitized?.dietType) {
      userPrompt += `Dietary restriction: ${sanitized.dietType}.\n`;
    }
    if (sanitized?.budget) {
      userPrompt += `Budget level: ${sanitized.budget}.\n`;
    }
    if (sanitized?.includeIngredients && sanitized.includeIngredients.length > 0) {
      userPrompt += `Must include: ${sanitized.includeIngredients.join(', ')}.\n`;
    }
    if (sanitized?.excludeIngredients && sanitized.excludeIngredients.length > 0) {
      userPrompt += `Must exclude: ${sanitized.excludeIngredients.join(', ')}.\n`;
    }

    userPrompt += `\nGenerate a professional, highly detailed recipe with step-by-step logic, variations, macros breakdown, and serving options.`;
    userPrompt += `\n\nPREMIUM REQUIREMENTS:
- Deep multi-ingredient synergy analysis
- Missing ingredient detection with substitutions
- Cost estimates per serving
- Recipe ranking by relevance (if generating multiple recipes)
- Advanced culinary reasoning comparable to professional chefs`;

    try {
      // One call on the shared client, answered by the primary.
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userPrompt,
          },
        ],
        response_format: { type: 'json_object' },
        max_tokens: 3000, // More tokens for premium quality
        temperature: 0.7,
      });

      recipeData = JSON.parse(completion.choices[0].message.content || '{}');
    } catch (error: any) {
      const responseTime = Date.now() - startTime;
      logRecipeGeneration({
        userTier: 'premium',
        textModelUsed: modelUsed,
        imageModelUsed: null,
        fallbackUsed,
        personalizationEnabled: true,
        responseTime,
        timestamp: Date.now(),
        query,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    
    const responseTime = Date.now() - startTime;
    
    const recipe = await formatRecipeResponse(recipeData, sanitized, `Premium (${modelUsed}${fallbackUsed ? ' fallback' : ''})`);
    
    // Log metrics
    logRecipeGeneration({
      userTier: 'premium',
      textModelUsed: modelUsed,
      imageModelUsed: null,
      fallbackUsed,
      personalizationEnabled: true,
      responseTime,
      generationCost: estimateCost(modelUsed, 2000),
      timestamp: Date.now(),
      query,
      success: true,
    });
    
    // Cache the result if cacheKey provided
    if (cacheKey) {
      recipeCache.set(cacheKey, { recipe, timestamp: Date.now() });
    }
    
    return recipe;
  } catch (error) {
    console.error('GPT-4 recipe generation error:', error);
    throw error; // Re-throw to allow fallback
  }
}

/**
 * Generate recipe using GPT (for free fallback - deprecated, use GPT-4 for premium)
 */
async function generateRecipeFromQueryWithGPT(
  query: string,
  userInventory?: string[],
  preferences?: RecipePreferences,
  cacheKey?: string
): Promise<Recipe> {
  if (!openai) {
    throw new Error('OpenAI not available');
  }

  try {
    return await generateRecipeFromQueryInternal(query, userInventory, preferences, cacheKey);
  } catch (error) {
    console.error('GPT recipe generation error:', error);
    throw error; // Re-throw to allow fallback
  }
}

/**
 * Internal function to generate recipe from query
 * Separated for reuse between generateRecipeFromQuery and generateCustomRecipe
 */
async function generateRecipeFromQueryInternal(
  query: string,
  userInventory?: string[],
  preferences?: RecipePreferences,
  cacheKey?: string
): Promise<Recipe> {
  if (!openai) {
    return getMockRecipe([], preferences);
  }

  try {
      // Source of truth is user_settings.language (passed in preferences). Never guess from query.
      const language: SupportedLanguageCode = preferences?.language || 'en';
      
      // Use GPT-4o-mini for better understanding of natural language
      let systemPrompt = `You are an expert chef and recipe creator. Your task is to understand user requests and generate COMPLETE, DETAILED, REAL recipes.

When a user asks for a recipe (e.g., "I want pasta", "Make me something with chicken", "Create a vegetarian dinner"), you should:
1. Extract the main ingredients or dish type they want
2. Infer any preferences (meal type, diet restrictions, cooking time, etc.)
3. Generate a complete, detailed recipe with ALL necessary information

CRITICAL REQUIREMENTS:
- Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
- Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units (cups, tbsp, oz, grams, etc.)
- Include AT LEAST 5-8 DETAILED cooking steps with clear instructions
- Cost per serving must be realistic ($2-$15 range typically)
- Prep and cook times must be realistic for the dish (not generic defaults)
- Description should be appetizing and specific to the dish
- Tags should be relevant and descriptive`;

      systemPrompt += `\n\n${buildStrictRecipeLanguageInstruction(language)}`;

      systemPrompt += `\n\nReturn ONLY a valid JSON object with this exact structure:
{
  "title": "Specific Recipe Title",
  "description": "Detailed, appetizing description of the dish",
  "prepTime": 15,
  "cookTime": 30,
  "servings": 4,
  "ingredients_en": [{"name_en": "chicken breast", "grams": 300}],
  "costPerServing": 5.50,
  "ingredients": [
    {"name": "ingredient name", "quantity": 2, "unit": "cups", "available": false}
  ],
  "steps": [
    {"number": 1, "description": "Detailed step instruction"},
    {"number": 2, "description": "Detailed step instruction"}
  ],
  "tags": ["relevant", "descriptive", "tags"],
  "meal_type": "Dinner",
  "diet_type": "Vegetarian"
}

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE, DELICIOUS recipes.`;

      let userPrompt = `User request: "${query}"\n\n`;
      
      if (userInventory && userInventory.length > 0) {
        userPrompt += `User's available ingredients: ${userInventory.join(', ')}\n`;
        userPrompt += `Try to use ingredients from this list when possible, but you can suggest additional ingredients if needed.\n\n`;
      }
      
      if (preferences?.time) {
        userPrompt += `Time constraint: ${preferences.time} minutes total (prep + cook time).\n`;
      }
      if (preferences?.servings) {
        userPrompt += `Number of servings: ${preferences.servings} persons.\n`;
      }
      if (preferences?.mealType) {
        userPrompt += `Meal type: ${preferences.mealType}.\n`;
      }
      if (preferences?.dietType) {
        userPrompt += `Dietary restriction: ${preferences.dietType}.\n`;
      }
      if (preferences?.budget) {
        userPrompt += `Budget level: ${preferences.budget}.\n`;
      }
      if (preferences?.includeIngredients && preferences.includeIngredients.length > 0) {
        userPrompt += `Must include these ingredients: ${preferences.includeIngredients.join(', ')}.\n`;
      }
      if (preferences?.excludeIngredients && preferences.excludeIngredients.length > 0) {
        userPrompt += `Must NOT include these ingredients: ${preferences.excludeIngredients.join(', ')}.\n`;
      }

      userPrompt += `\nGenerate a complete, detailed recipe based on this request. Make it delicious and practical.`;

      // Optimize for speed: use faster model settings
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: userPrompt,
          },
        ],
        response_format: { type: 'json_object' },
        max_tokens: 1500, // Reduced for speed
        temperature: 0.6, // Lower temperature for faster, more consistent responses
      });

      const response = JSON.parse(completion.choices[0].message.content || '{}');
      const recipe = await formatRecipeResponse(response, preferences);
      
      // Cache the result if cacheKey provided
      if (cacheKey) {
        recipeCache.set(cacheKey, { recipe, timestamp: Date.now() });
      }
      
      return recipe;
    } catch (error) {
      console.error('Recipe generation from query error:', error);
      // Fallback to mock recipe
      return getMockRecipe([], preferences);
    }
  }

/**
 * Build fast recipe prompt for single-call generation
 */
function buildFastRecipePrompt(
  query: string,
  ingredients?: string[],
  preferences?: RecipePreferences & { excludeTitle?: string }
): string {
  const language: SupportedLanguageCode = preferences?.language || 'en';
  return `Generate a COMPLETE, UNIQUE recipe based on: "${query}"

${preferences?.excludeTitle ? `Make it DIFFERENT from: "${preferences.excludeTitle}"` : ''}
${ingredients?.length ? `Available ingredients: ${ingredients.join(', ')}` : ''}
${preferences?.mealType ? `Meal type: ${preferences.mealType}` : ''}
${preferences?.dietType ? `Dietary preference: ${preferences.dietType}` : ''}
${preferences?.servings ? `Servings: ${preferences.servings}` : ''}

${buildStrictRecipeLanguageInstruction(language)}

Return ONLY valid JSON:
{
  "title": "Recipe Name",
  "description": "Brief appetizing description",
  "prepTime": 15,
  "cookTime": 30,
  "servings": 4,
  "ingredients_en": [{"name_en": "chicken breast", "grams": 300}],
  "costPerServing": 5.50,
  "ingredients": [{"name": "ingredient", "quantity": 1, "unit": "cup", "available": true}],
  "steps": [{"number": 1, "description": "Step description"}],
  "tags": ["tag1", "tag2"],
  "meal_type": "Dinner"
}`;
}

function buildRecipePrompt(
  ingredients: string[],
  preferences?: RecipePreferences,
  index: number = 0
): string {
  const language = preferences?.language || 'en';
  const languageName = getLanguageName(language);
  const unitProfile = getUnitLocalizationProfile(language);
  
  // Add variety prompts based on index to ensure different recipes
  const varietyPrompts: Record<SupportedLanguageCode, string[]> = {
    en: [
      'Generate a unique and delicious recipe',
      'Generate an innovative and creative recipe',
      'Generate a traditional and comforting recipe',
      'Generate a modern fusion recipe',
      'Generate an elegant gourmet recipe',
    ],
    ua: [
      'Створи унікальний і смачний рецепт',
      'Створи інноваційний і творчий рецепт',
      'Створи традиційний і затишний рецепт',
      'Створи сучасний фьюжн рецепт',
      'Створи елегантний гурманський рецепт',
    ],
    ru: [
      'Создай уникальный и вкусный рецепт',
      'Создай инновационный и творческий рецепт',
      'Создай традиционный и уютный рецепт',
      'Создай современный фьюжн рецепт',
      'Создай элегантный гурманский рецепт',
    ],
    lt: [
      'Sukurk unikalų ir skanų receptą',
      'Sukurk novatorišką ir kūrybišką receptą',
      'Sukurk tradicinį ir jaukų receptą',
      'Sukurk modernų fusion receptą',
      'Sukurk elegantišką gurmanišką receptą',
    ],
    pl: [
      'Wygeneruj unikalny i pyszny przepis',
      'Wygeneruj innowacyjny i kreatywny przepis',
      'Wygeneruj tradycyjny i przytulny przepis',
      'Wygeneruj nowoczesny przepis fusion',
      'Wygeneruj elegancki przepis dla smakoszy',
    ],
    de: [
      'Erstelle ein einzigartiges und köstliches Rezept',
      'Erstelle ein innovatives und kreatives Rezept',
      'Erstelle ein traditionelles und gemütliches Rezept',
      'Erstelle ein modernes Fusion-Rezept',
      'Erstelle ein elegantes Gourmet-Rezept',
    ],
    ro: [
      'Generează o rețetă unică și delicioasă',
      'Generează o rețetă inovatoare și creativă',
      'Generează o rețetă tradițională și confortabilă',
      'Generează o rețetă fusion modernă',
      'Generează o rețetă elegantă de gurmand',
    ],
    it: [
      'Genera una ricetta unica e deliziosa',
      'Genera una ricetta innovativa e creativa',
      'Genera una ricetta tradizionale e confortevole',
      'Genera una ricetta fusion moderna',
      'Genera una ricetta elegante per gourmet',
    ],
    fr: [
      'Génère une recette unique et délicieuse',
      'Génère une recette innovante et créative',
      'Génère une recette traditionnelle et réconfortante',
      'Génère une recette fusion moderne',
      'Génère une recette élégante pour gourmet',
    ],
    es: [
      'Genera una receta única y deliciosa',
      'Genera una receta innovadora y creativa',
      'Genera una receta tradicional y reconfortante',
      'Genera una receta fusión moderna',
      'Genera una receta elegante para gourmet',
    ],
    nl: [
      'Genereer een uniek en heerlijk recept',
      'Genereer een innovatief en creatief recept',
      'Genereer een traditioneel en troostend recept',
      'Genereer een modern fusion-recept',
      'Genereer een elegant gourmetrecept',
    ],
    sv: [
      'Skapa ett unikt och läckert recept',
      'Skapa ett innovativt och kreativt recept',
      'Skapa ett traditionellt och mysigt recept',
      'Skapa ett modernt fusionrecept',
      'Skapa ett elegant gourmetrecept',
    ],
    da: [
      'Lav en unik og lækker opskrift',
      'Lav en innovativ og kreativ opskrift',
      'Lav en traditionel og hyggelig opskrift',
      'Lav en moderne fusionsopskrift',
      'Lav en elegant gourmetopskrift',
    ],
    fi: [
      'Luo ainutlaatuinen ja herkullinen resepti',
      'Luo innovatiivinen ja luova resepti',
      'Luo perinteinen ja kotoisa resepti',
      'Luo moderni fuusioresepti',
      'Luo tyylikäs gourmet-resepti',
    ],
    pt: [
      'Gere uma receita única e deliciosa',
      'Gere uma receita inovadora e criativa',
      'Gere uma receita tradicional e reconfortante',
      'Gere uma receita fusão moderna',
      'Gere uma receita elegante para gourmet',
    ],
  };
  
  const varietyPrompt = (varietyPrompts[language] || varietyPrompts.en)[index % varietyPrompts[language]?.length || 5];
  
  let prompt = `${varietyPrompt} using these ingredients: ${ingredients.join(', ')}.\n\n`;
  
  // Add inventory-first instructions
  prompt += `INVENTORY-FIRST REQUIREMENTS (Critical):\n`;
  prompt += `- Use ONLY the provided ingredients whenever possible. These are from the user's actual inventory.\n`;
  prompt += `- Minimize additional ingredients not in the list. Only add essential basics (salt, pepper, oil, water).\n`;
  prompt += `- If an ingredient is missing, clearly mark it as "available: false" in the ingredients array.\n`;
  prompt += `- Prioritize recipes that can be made with what the user already has.\n`;
  prompt += `- Do NOT invent or assume ingredients that were not provided.\n\n`;
  
  // Add language instruction
  prompt += `CRITICAL LANGUAGE REQUIREMENT: Return the recipe ONLY in ${languageName} (${language}). Do not mix languages.\n`;
  prompt += `- Do NOT translate JSON keys; keep keys exactly as specified.\n`;
  if (language !== 'en') {
    prompt += `- Recipe title in ${languageName}\n`;
    prompt += `- Description in ${languageName}\n`;
    prompt += `- All ingredient names in ${languageName} (use local names, e.g., "pomidory" not "tomatoes" in Polish)\n`;
    prompt += `- All cooking steps in ${languageName}\n`;
    prompt += `- Maintain natural, native ${languageName} phrasing - do not use literal translations\n`;
    prompt += `- NO English words should appear in the recipe. Do not mix languages.\n`;
  }
  prompt += `- Use ${unitProfile.decimalSeparator} as decimal separator (e.g., ${unitProfile.formatNumber(1.5, 1)} instead of 1.5)\n`;
  prompt += `- Use local unit abbreviations: ${Object.values(unitProfile.units).slice(0, 5).join(', ')}\n\n`;
  
  if (preferences?.time) {
    prompt += `Time limit: ${preferences.time} minutes.\n`;
  }
  if (preferences?.mealType) {
    prompt += `Meal type: ${preferences.mealType}.\n`;
  }
  if (preferences?.dietType) {
    prompt += `Diet: ${preferences.dietType}.\n`;
  }
  if (preferences?.budget) {
    prompt += `Budget: ${preferences.budget}.\n`;
  }

  prompt += `\nIMPORTANT: Make this recipe distinctly different from other recipes using the same ingredients. Be creative with cooking methods, flavor combinations, and presentation.\n\n`;
  prompt += `Return a JSON object with: title, description, prepTime, cookTime, servings, costPerServing, ingredients (array with name, quantity, unit, available), ingredients_en (array with name_en, grams: every ingredient that has an amount, plain English, grams for all servings), steps (array with number, description), tags, meal_type, diet_type. Never write calories or macros, the app computes them.`;

  return prompt;
}

/**
 * Generate a single recipe from query with variety based on index
 * Similar to generateRecipeWithVariety but uses a natural language query
 */
async function generateRecipeFromQueryWithVariety(
  query: string,
  userInventory?: string[],
  preferences?: RecipePreferences,
  index: number = 0
): Promise<Recipe> {
  if (!openai) {
    return getMockRecipe([], preferences);
  }

  try {
    // Vary temperature for diversity - higher index = more creative
    const temperature = 0.7 + (index * 0.1); // 0.7, 0.8, 0.9, 1.0, 1.1
    const language: SupportedLanguageCode = preferences?.language || 'en';
    
    // Add variety prompts based on index to ensure different recipes
    const varietyPrompts = [
      'Generate a unique and delicious recipe',
      'Generate an innovative and creative recipe',
      'Generate a traditional and comforting recipe',
      'Generate a modern fusion recipe',
      'Generate an elegant gourmet recipe',
    ];
    
    const cuisineStyles = [
      'with international flair',
      'with a homestyle approach',
      'with restaurant-quality presentation',
      'with bold and exciting flavors',
      'with simple, clean flavors',
    ];
    
    const varietyPrompt = varietyPrompts[index % varietyPrompts.length];
    const cuisineStyle = cuisineStyles[index % cuisineStyles.length];
    
    let userPrompt = `${varietyPrompt} ${cuisineStyle} based on: "${query}"\n\n`;
    
    if (userInventory && userInventory.length > 0) {
      userPrompt += `\n=== FRIDGE SNAPSHOT (User's Inventory) ===\n`;
      userPrompt += `Available ingredients: ${userInventory.join(', ')}\n`;
      userPrompt += `===========================================\n\n`;
      userPrompt += `INVENTORY-FIRST REQUIREMENTS (Critical):\n`;
      userPrompt += `- Use ONLY ingredients from the Fridge Snapshot above whenever possible.\n`;
      userPrompt += `- Mark each ingredient as "available: true" if it's in the snapshot, "available: false" otherwise.\n`;
      userPrompt += `- Minimize missing ingredients. Only add essential basics (salt, pepper, oil, water) that are commonly available.\n`;
      userPrompt += `- Do NOT invent or assume ingredients that are not in the provided inventory.\n`;
      userPrompt += `- If something is missing, it will be clearly listed so the user knows what to buy.\n\n`;
    }
    
    if (preferences?.time) {
      userPrompt += `Time constraint: ${preferences.time} minutes total (prep + cook time).\n`;
    }
    if (preferences?.servings) {
      userPrompt += `Number of servings: ${preferences.servings} persons.\n`;
    }
    if (preferences?.mealType) {
      userPrompt += `Meal type: ${preferences.mealType}.\n`;
    }
    if (preferences?.dietType) {
      userPrompt += `Dietary restriction: ${preferences.dietType}.\n`;
    }
    if (preferences?.budget) {
      userPrompt += `Budget level: ${preferences.budget}.\n`;
    }
    if (preferences?.includeIngredients && preferences.includeIngredients.length > 0) {
      userPrompt += `Must include these ingredients: ${preferences.includeIngredients.join(', ')}.\n`;
    }
    if (preferences?.excludeIngredients && preferences.excludeIngredients.length > 0) {
      userPrompt += `Must NOT include these ingredients: ${preferences.excludeIngredients.join(', ')}.\n`;
    }
    if (preferences?.cuisine) {
      userPrompt += `Cuisine style: ${preferences.cuisine}.\n`;
    }
    if (preferences?.caloriesMin || preferences?.caloriesMax) {
      if (preferences.caloriesMin && preferences.caloriesMax) {
        userPrompt += `Calories per serving: between ${preferences.caloriesMin} and ${preferences.caloriesMax} kcal.\n`;
      } else if (preferences.caloriesMin) {
        userPrompt += `Calories per serving: at least ${preferences.caloriesMin} kcal.\n`;
      } else if (preferences.caloriesMax) {
        userPrompt += `Calories per serving: at most ${preferences.caloriesMax} kcal.\n`;
      }
    }

    userPrompt += `\nIMPORTANT: Make this recipe distinctly different from other recipes for the same query. Be creative with cooking methods, flavor combinations, and presentation.\n\n`;
    userPrompt += `Generate a complete, detailed recipe based on this request. Make it delicious and practical.`;

    const systemPrompt = `You are an expert chef and recipe creator. Your task is to understand user requests and generate COMPLETE, DETAILED, REAL recipes.

INVENTORY-FIRST PRINCIPLE (Highest Priority):
- When user inventory is provided, use ONLY those ingredients whenever possible
- Mark ingredients as "available: true" if in user's inventory, "available: false" if not
- Minimize missing ingredients - prefer recipes that need fewer additional purchases
- Only add basic essentials (salt, pepper, oil, water) that are commonly available
- Do NOT invent ingredients not in the provided inventory unless absolutely necessary

CRITICAL REQUIREMENTS:
- Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
- Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units (cups, tbsp, oz, grams, etc.)
- Include AT LEAST 5-8 DETAILED cooking steps with clear instructions
- Cost per serving must be realistic ($2-$15 range typically)
- Prep and cook times must be realistic for the dish (not generic defaults)
- Description should be appetizing and specific to the dish
- Tags should be relevant and descriptive
- Each recipe MUST be unique and different from others

Return ONLY a valid JSON object with this exact structure:
{
  "title": "Specific Recipe Title",
  "description": "Detailed, appetizing description of the dish",
  "prepTime": 15,
  "cookTime": 30,
  "servings": 4,
  "ingredients_en": [{"name_en": "chicken breast", "grams": 300}],
  "costPerServing": 5.50,
  "ingredients": [
    {"name": "ingredient name", "quantity": 2, "unit": "cups", "available": false}
  ],
  "steps": [
    {"number": 1, "description": "Detailed step instruction"},
    {"number": 2, "description": "Detailed step instruction"}
  ],
  "tags": ["relevant", "descriptive", "tags"],
  "meal_type": "Dinner",
  "diet_type": "Vegetarian"
}

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE, DELICIOUS recipes.`;

    const systemPromptWithLang = `${systemPrompt}\n\n${buildStrictRecipeLanguageInstruction(language)}`;

    // Generate recipe first, then generate image using recipe data for better matching
    const recipeData = await executeWithFallback(
      'recipe',
      async (provider) => {
        console.log(`[Recipe Query] Generating with ${provider}...`);
        
        if (provider === 'gemini') {
          const response = await callGemini(`${systemPromptWithLang}\n\n${userPrompt}`, {
            temperature: Math.min(temperature, 1.2),
            maxTokens: 2000,
          });
          return JSON.parse(response);
        } else if (provider === 'openai' && openai) {
          const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPromptWithLang },
              { role: 'user', content: userPrompt },
            ],
            response_format: { type: 'json_object' },
            max_tokens: 2000,
            temperature: Math.min(temperature, 1.2),
          });
          return JSON.parse(completion.choices[0]?.message?.content || '{}');
        }
        throw new Error(`Unknown provider: ${provider}`);
      },
      {} as any
    );

    const recipe = await formatRecipeResponse(recipeData, preferences);
    
    return recipe;
  } catch (error) {
    console.error('Recipe generation from query with variety error:', error);
    return getMockRecipe([], preferences);
  }
}

/**
 * Generate a single recipe with variety based on index
 */
async function generateRecipeWithVariety(
  ingredients: string[],
  preferences?: RecipePreferences,
  index: number = 0
): Promise<Recipe> {
  if (!openai) {
    return getMockRecipe(ingredients, preferences);
  }

  try {
    // Vary temperature for diversity - higher index = more creative
    const temperature = 0.7 + (index * 0.1); // 0.7, 0.8, 0.9, 1.0, 1.1
    const model = 'gpt-4o-mini';
    const prompt = buildRecipePrompt(ingredients, preferences, index);
    
    const systemPrompt = `You are a professional chef and recipe creator. Generate COMPLETE, DETAILED, REAL recipes in JSON format.

CRITICAL REQUIREMENTS:
1. Never write calories or macros, the app computes them. Add "ingredients_en": every ingredient that has an amount, its plain English name and its grams for all servings (ml as g)
2. Include AT LEAST 5-8 ingredients with SPECIFIC quantities and units
3. Include AT LEAST 5-8 detailed cooking steps
4. Cost per serving must be realistic ($2-$15 range typically)
5. Prep and cook times must be realistic (not just defaults)
6. Each recipe MUST be unique and different from others
7. Include proper measurements (cups, tbsp, oz, grams, etc.)
8. Steps should be detailed and actionable

DO NOT use placeholder values. DO NOT use generic defaults. Generate REAL, COMPLETE recipes.`;

    // Generate recipe first, then generate image using recipe data for better matching
    const recipeData = await executeWithFallback(
      'recipe',
      async (provider) => {
        console.log(`[Recipe Variety] Generating with ${provider}...`);
        
        if (provider === 'gemini') {
          const response = await callGemini(`${systemPrompt}\n\n${prompt}`, {
            temperature: Math.min(temperature, 1.2),
            maxTokens: 2000,
          });
          return JSON.parse(response);
        } else if (provider === 'openai' && openai) {
          const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
            max_tokens: 2000,
            temperature: Math.min(temperature, 1.2),
          });
          return JSON.parse(completion.choices[0]?.message?.content || '{}');
        }
        throw new Error(`Unknown provider: ${provider}`);
      },
      {} as any
    );

    const recipe = await formatRecipeResponse(recipeData, preferences);
    
    return recipe;
  } catch (error) {
    console.error('Recipe generation error:', error);
    return getMockRecipe(ingredients, preferences);
  }
}

/**
 * Normalize and correct ingredient spelling
 * Handles common misspellings and variations
 */
function normalizeIngredient(ingredient: string): string {
  const normalized = ingredient.toLowerCase().trim();
  
  // Common misspellings and corrections
  const corrections: Record<string, string> = {
    'chikcen': 'chicken',
    'chiken': 'chicken',
    'chickn': 'chicken',
    'spniach': 'spinach',
    'spinich': 'spinach',
    'tomatos': 'tomatoes',
    'tomatoe': 'tomatoes',
    'onions': 'onion', // Keep singular for matching
    'garlics': 'garlic',
    'eggs': 'egg',
    'potatos': 'potatoes',
    'carrots': 'carrot',
    'lemons': 'lemon',
    'limes': 'lime',
  };
  
  // Check for exact match
  if (corrections[normalized]) {
    return corrections[normalized];
  }
  
  // Check for partial matches
  for (const [misspelling, correct] of Object.entries(corrections)) {
    if (normalized.includes(misspelling) || misspelling.includes(normalized)) {
      return correct;
    }
  }
  
  // Return normalized (lowercase, trimmed)
  return normalized;
}

/**
 * Extract and normalize ingredients from query
 */
function extractAndNormalizeIngredients(query: string): string[] {
  const ingredients: string[] = [];
  
  // Common ingredient keywords
  const ingredientKeywords = [
    'chicken', 'beef', 'pork', 'fish', 'salmon', 'tuna', 'shrimp',
    'rice', 'pasta', 'noodles', 'bread', 'potato', 'potatoes',
    'tomato', 'tomatoes', 'onion', 'onions', 'garlic',
    'spinach', 'lettuce', 'carrot', 'carrots', 'broccoli',
    'lemon', 'lime', 'orange', 'apple', 'banana',
    'cheese', 'milk', 'butter', 'egg', 'eggs',
    'flour', 'sugar', 'salt', 'pepper', 'oil', 'olive oil'
  ];
  
  const queryLower = query.toLowerCase();
  
  // Extract from keywords
  for (const keyword of ingredientKeywords) {
    if (queryLower.includes(keyword)) {
      const normalized = normalizeIngredient(keyword);
      if (!ingredients.includes(normalized)) {
        ingredients.push(normalized);
      }
    }
  }
  
  // Extract from comma-separated lists
  if (query.includes(',')) {
    const parts = query.split(',').map(p => p.trim());
    for (const part of parts) {
      if (part.length > 2 && part.length < 30) {
        const normalized = normalizeIngredient(part);
        if (!ingredients.includes(normalized)) {
          ingredients.push(normalized);
        }
      }
    }
  }
  
  return ingredients;
}

/**
 * Rank recipes by relevance - INVENTORY-FIRST approach
 * Primary: % of required ingredients already in inventory (higher = first)
 * Secondary: Fewer missing items (prefer recipes needing less purchases)
 * Tertiary: Recipe completeness, nutrition balance, cost efficiency
 */
function rankRecipesByRelevance(
  recipes: Recipe[],
  userInventory?: string[],
  query?: string
): Recipe[] {
  if (recipes.length <= 1) return recipes;
  
  // Extract query ingredients if available
  const queryIngredients: string[] = [];
  if (query) {
    const queryLower = query.toLowerCase();
    const commonIngredients = [
      'chicken', 'beef', 'pork', 'fish', 'rice', 'pasta', 'tomato', 'onion',
      'garlic', 'spinach', 'lemon', 'cheese', 'egg', 'potato', 'carrot'
    ];
    for (const ing of commonIngredients) {
      if (queryLower.includes(ing)) {
        queryIngredients.push(ing);
      }
    }
  }
  
  // Score each recipe - INVENTORY-FIRST approach
  const scored = recipes.map(recipe => {
    let score = 0;
    let inventoryMatchPercent = 0;
    let missingCount = 0;
    
    // PRIMARY: Inventory match score (0-50 points) - HIGHEST WEIGHT
    // Measures: what % of recipe ingredients are already in user's inventory
    if (userInventory && userInventory.length > 0) {
      const recipeIngredients = recipe.ingredients || [];
      const recipeIngNames = recipeIngredients.map(ing => ing.name.toLowerCase());
      
      // Count how many recipe ingredients are available in inventory
      let availableCount = 0;
      for (const recipeIng of recipeIngNames) {
        const isAvailable = userInventory.some(inv => 
          recipeIng.includes(inv.toLowerCase()) || inv.toLowerCase().includes(recipeIng)
        );
        if (isAvailable) availableCount++;
      }
      
      // Calculate inventory match percentage
      if (recipeIngredients.length > 0) {
        inventoryMatchPercent = (availableCount / recipeIngredients.length) * 100;
        score += inventoryMatchPercent * 0.5; // 0-50 points based on % match
      }
      
      // Count missing ingredients
      missingCount = recipeIngredients.length - availableCount;
    } else if (queryIngredients.length > 0) {
      const recipeIngNames = (recipe.ingredients || []).map(ing => ing.name.toLowerCase());
      const usedCount = queryIngredients.filter(qIng => 
        recipeIngNames.some(recipeIng => 
          recipeIng.includes(qIng.toLowerCase()) || qIng.toLowerCase().includes(recipeIng)
        )
      ).length;
      score += (usedCount / queryIngredients.length) * 50;
    }
    
    // SECONDARY: Missing ingredients penalty (0-20 points)
    // Fewer missing items = higher score
    if (missingCount === 0) {
      score += 20; // Perfect - can make entirely from inventory!
    } else if (missingCount <= 2) {
      score += 15; // Very good - only 1-2 items to buy
    } else if (missingCount <= 4) {
      score += 8; // Okay - 3-4 items to buy
    }
    // More than 4 missing = no bonus
    
    // TERTIARY: Recipe completeness score (0-10 points)
    if ((recipe.ingredients || []).length >= 5) score += 5;
    if ((recipe.steps || []).length >= 5) score += 5;
    
    // TERTIARY: Nutrition balance score (0-10 points)
    if (recipe.calories && recipe.calories > 0 && recipe.calories < 2000) score += 3;
    if (recipe.protein && recipe.protein > 0) score += 3;
    if (recipe.carbs && recipe.carbs > 0) score += 4;
    
    // TERTIARY: Cost efficiency score (0-5 points)
    if (recipe.costPerServing && recipe.costPerServing > 0 && recipe.costPerServing < 15) {
      score += 5;
    }
    
    // TERTIARY: Image quality score (0-3 points)
    if (recipe.image_url) score += 3;
    
    // TERTIARY: Description quality score (0-5 points)
    if (recipe.description && recipe.description.length > 50) score += 5;
    
    return { recipe, score, inventoryMatchPercent, missingCount };
  });
  
  // Sort by score (highest first) - inventory-first recipes will be at top
  scored.sort((a, b) => b.score - a.score);
  
  console.log(`[RANKING] Inventory-first recipe scores:`, scored.map(s => ({ 
    title: s.recipe.title, 
    score: s.score.toFixed(1),
    inventoryMatch: `${s.inventoryMatchPercent.toFixed(0)}%`,
    missing: s.missingCount
  })));
  
  return scored.map(s => s.recipe);
}

/**
 * Per-serving nutrition of a model-written recipe, computed from its
 * ingredients_en with the database (the same path as chat recipe cards), or
 * nulls. The model's own calories and macros are never read.
 */
async function serverNutrition(data: any): Promise<Pick<Recipe, 'calories' | 'protein' | 'carbs' | 'fats'>> {
  const ingredientsEn = coerceIngredientsEn(data?.ingredients_en);
  const servings = typeof data?.servings === 'number' && data.servings > 0 ? data.servings : 4;
  const lines = (Array.isArray(data?.ingredients) ? data.ingredients : [])
    .filter((i: any) => i && Number(i.quantity) > 0)
    .map((i: any) => `${i.name} (${i.quantity} ${i.unit ?? ''})`);
  const n = ingredientsEn
    ? await modelCardNutrition({ servings, ingredients_have: lines, ingredients_en: ingredientsEn }, 'recipe-generator').catch(() => null)
    : null;
  return { calories: n?.kcal ?? null, protein: n?.protein_g ?? null, carbs: n?.carbs_g ?? null, fats: n?.fat_g ?? null };
}

/**
 * A model-written recipe has no photo of its own, and only images from our
 * recipe library are shown — so `image_url` stays unset (including any URL the
 * model wrote into its JSON) and the app draws the Holo chef instead.
 */
async function formatRecipeResponse(data: any, preferences?: RecipePreferences, aiProvider?: string): Promise<Recipe> {
  // Generate stable, unique ID with timestamp and crypto-random string
  const timestamp = Date.now();
  const randomPart = Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 11);
  const uniqueId = `recipe-${timestamp}-${randomPart}`;

  // Validate and ensure all required fields are present
  const recipe: Recipe = {
    id: uniqueId,
    title: data.title || 'Generated Recipe',
    description: data.description || 'A delicious recipe generated just for you.',
    prepTime: typeof data.prepTime === 'number' && data.prepTime > 0 ? data.prepTime : 15,
    cookTime: typeof data.cookTime === 'number' && data.cookTime > 0 ? data.cookTime : 30,
    servings: typeof data.servings === 'number' && data.servings > 0 ? data.servings : 4,
    ...(await serverNutrition(data)),
    costPerServing: typeof data.costPerServing === 'number' && data.costPerServing >= 0 ? data.costPerServing : 5,
    ingredients: Array.isArray(data.ingredients) && data.ingredients.length > 0 ? data.ingredients : [
      { name: 'Main ingredient', quantity: 1, unit: 'piece', available: false }
    ],
    steps: Array.isArray(data.steps) && data.steps.length > 0 ? data.steps : [
      { number: 1, description: 'Prepare all ingredients.' },
      { number: 2, description: 'Follow cooking instructions.' },
      { number: 3, description: 'Serve and enjoy!' }
    ],
    tags: Array.isArray(data.tags) ? data.tags : ['generated', 'ai'],
    meal_type: preferences?.mealType || data.meal_type || 'Dinner',
    diet_type: preferences?.dietType || data.diet_type || undefined,
    ai_provider: aiProvider || data.ai_provider || undefined,
  };

  // Log warning if ingredients or steps are using defaults
  if (recipe.ingredients.length === 1 && recipe.ingredients[0].name === 'Main ingredient') {
    console.warn(`[RECIPE SERVICE] Recipe "${recipe.title}" using default ingredients`);
  }
  if (recipe.steps.length === 3 && recipe.steps[0].description === 'Prepare all ingredients.') {
    console.warn(`[RECIPE SERVICE] Recipe "${recipe.title}" using default steps`);
  }

  return recipe;
}

function getMockRecipe(ingredients: string[], preferences?: RecipePreferences): Recipe {
  const mealTypes = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  const dietTypes = ['Vegetarian', 'Vegan', 'Gluten-free'];
  
  // Generate stable, unique ID
  const timestamp = Date.now();
  const randomPart = Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 11);
  const uniqueId = `mock-recipe-${timestamp}-${randomPart}`;
  
  return {
    id: uniqueId,
    title: `${ingredients[0] || 'Delicious'} Delight`,
    description: `A delicious recipe using your available ingredients: ${ingredients.join(', ')}`,
    prepTime: preferences?.time ? Math.min(preferences.time, 10) : 10,
    cookTime: preferences?.time ? Math.max(preferences.time - 10, 15) : 20,
    servings: 4,
    calories: null,
    protein: null,
    carbs: null,
    fats: null,
    costPerServing: preferences?.budget === 'low' ? 3 : preferences?.budget === 'premium' ? 10 : 5,
    ingredients: ingredients.map((ing) => ({
      name: ing,
      quantity: 1,
      unit: 'piece',
      available: true,
    })),
    steps: [
      { number: 1, description: 'Prepare and wash all ingredients' },
      { number: 2, description: 'Combine ingredients according to recipe' },
      { number: 3, description: 'Cook until done' },
    ],
    tags: ['quick', 'easy', ...(preferences?.mealType ? [preferences.mealType.toLowerCase()] : [])],
    meal_type: preferences?.mealType || mealTypes[Math.floor(Math.random() * mealTypes.length)],
    diet_type: preferences?.dietType || dietTypes[Math.floor(Math.random() * dietTypes.length)],
  };
}


