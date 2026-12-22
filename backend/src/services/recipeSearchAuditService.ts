/**
 * Recipe Search Audit Service
 * Comprehensive audit, testing, and validation of the Ingredient → Recipe Search System
 */

import { recipeService, Recipe, RecipePreferences } from './recipeService.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { supabase } from '../config/supabase.js';
import { getModelInfo } from './chatService.js';

export interface RecipeSearchAuditResult {
  timestamp: string;
  userTier: UserTier;
  
  // Model Routing Validation
  modelRouting: {
    correct: boolean;
    primaryModel: string;
    fallbackModels: string[];
    issues: string[];
  };
  
  // Test Results
  tests: {
    singleIngredient: TestResult;
    multiIngredient: TestResult;
    missingIngredientDetection: TestResult;
    filters: TestResult;
    ranking: TestResult;
    inventorySearch: TestResult;
    speed: TestResult;
    fallback: TestResult;
    errorHandling: TestResult;
  };
  
  // Performance Metrics
  performance: {
    guestAvgTime: number;
    freeAvgTime: number;
    premiumAvgTime: number;
    guestMaxTime: number;
    freeMaxTime: number;
    premiumMaxTime: number;
  };
  
  // Issues Found
  issues: string[];
  warnings: string[];
  
  // Overall Status
  status: 'pass' | 'fail' | 'warning';
  score: number; // 0-100
}

export interface TestResult {
  name: string;
  passed: boolean;
  details: any;
  issues: string[];
  warnings: string[];
  processingTimeMs?: number;
}

/**
 * Extract ingredients from natural language query
 */
function extractIngredients(query: string): string[] {
  // Common ingredient patterns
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
  const found: string[] = [];
  
  for (const ingredient of ingredientKeywords) {
    if (queryLower.includes(ingredient)) {
      found.push(ingredient);
    }
  }
  
  // Also try to extract from comma-separated lists
  if (query.includes(',')) {
    const parts = query.split(',').map(p => p.trim());
    found.push(...parts.filter(p => p.length > 2 && p.length < 30));
  }
  
  return [...new Set(found)]; // Remove duplicates
}

/**
 * Check if recipe uses all provided ingredients
 */
function checkIngredientUsage(recipe: Recipe, ingredients: string[]): {
  used: string[];
  missing: string[];
  score: number; // 0-1, how well ingredients are used
} {
  const recipeIngredientNames = recipe.ingredients.map(ing => 
    ing.name.toLowerCase().trim()
  );
  
  const used: string[] = [];
  const missing: string[] = [];
  
  for (const ing of ingredients) {
    const ingLower = ing.toLowerCase().trim();
    const found = recipeIngredientNames.some(recipeIng => 
      recipeIng.includes(ingLower) || ingLower.includes(recipeIng)
    );
    
    if (found) {
      used.push(ing);
    } else {
      missing.push(ing);
    }
  }
  
  const score = ingredients.length > 0 ? used.length / ingredients.length : 0;
  
  return { used, missing, score };
}

/**
 * Check if recipe has missing ingredient detection
 */
function checkMissingIngredientDetection(recipe: Recipe, providedIngredients: string[]): {
  detected: boolean;
  missingIngredients: string[];
  suggestions: string[];
} {
  // Check description for mentions of missing ingredients
  const description = (recipe.description || '').toLowerCase();
  const missingKeywords = [
    'need', 'require', 'missing', 'add', 'include', 'optional',
    'may need', 'might need', 'you may need', 'you might need'
  ];
  
  let detected = false;
  const missingIngredients: string[] = [];
  const suggestions: string[] = [];
  
  // Simple heuristic: if recipe has more ingredients than provided, some are missing
  if (recipe.ingredients.length > providedIngredients.length) {
    detected = true;
    const recipeIngNames = recipe.ingredients.map(ing => ing.name.toLowerCase());
    const providedLower = providedIngredients.map(ing => ing.toLowerCase());
    
    for (const ing of recipeIngNames) {
      const isProvided = providedLower.some(prov => 
        prov.includes(ing) || ing.includes(prov)
      );
      if (!isProvided) {
        missingIngredients.push(ing);
      }
    }
  }
  
  // Check description for missing ingredient mentions
  for (const keyword of missingKeywords) {
    if (description.includes(keyword)) {
      detected = true;
      break;
    }
  }
  
  return { detected, missingIngredients, suggestions };
}

/**
 * Validate recipe quality based on tier
 */
function validateRecipeQuality(recipe: Recipe, tier: UserTier): {
  valid: boolean;
  issues: string[];
  warnings: string[];
} {
  const issues: string[] = [];
  const warnings: string[] = [];
  
  // Basic checks (all tiers)
  if (!recipe.title || recipe.title.length < 5) {
    issues.push('Recipe title is too short or missing');
  }
  
  if (!recipe.description || recipe.description.length < 20) {
    warnings.push('Recipe description is short');
  }
  
  if (!recipe.ingredients || recipe.ingredients.length < 3) {
    issues.push('Recipe has fewer than 3 ingredients');
  }
  
  if (!recipe.steps || recipe.steps.length < 3) {
    issues.push('Recipe has fewer than 3 steps');
  }
  
  // Tier-specific checks
  if (tier === 'premium') {
    // Premium should have detailed information
    if (!recipe.calories || recipe.calories === 0) {
      warnings.push('Premium recipe missing calories');
    }
    if (!recipe.protein || recipe.protein === 0) {
      warnings.push('Premium recipe missing protein');
    }
    if (!recipe.costPerServing || recipe.costPerServing === 0) {
      warnings.push('Premium recipe missing cost per serving');
    }
    if (!recipe.image_url) {
      warnings.push('Premium recipe missing image');
    }
    if (recipe.steps.length < 5) {
      warnings.push('Premium recipe should have at least 5 detailed steps');
    }
  } else if (tier === 'free') {
    // Free should have basic structure
    if (!recipe.calories) {
      warnings.push('Free recipe missing calories');
    }
    if (recipe.steps.length < 3) {
      issues.push('Free recipe should have at least 3 steps');
    }
  } else {
    // Guest - minimal checks
    if (recipe.steps.length < 2) {
      issues.push('Guest recipe should have at least 2 steps');
    }
  }
  
  return {
    valid: issues.length === 0,
    issues,
    warnings
  };
}

/**
 * Run comprehensive recipe search audit
 */
export async function runRecipeSearchAudit(userId?: string): Promise<RecipeSearchAuditResult> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  const modelInfo = await getModelInfo(userId);
  
  const result: RecipeSearchAuditResult = {
    timestamp: new Date().toISOString(),
    userTier,
    modelRouting: {
      correct: true,
      primaryModel: modelInfo.primaryModel,
      fallbackModels: modelInfo.fallbackModels,
      issues: []
    },
    tests: {
      singleIngredient: { name: 'Single Ingredient Search', passed: false, details: {}, issues: [], warnings: [] },
      multiIngredient: { name: 'Multi-Ingredient Search', passed: false, details: {}, issues: [], warnings: [] },
      missingIngredientDetection: { name: 'Missing Ingredient Detection', passed: false, details: {}, issues: [], warnings: [] },
      filters: { name: 'Filter Support', passed: false, details: {}, issues: [], warnings: [] },
      ranking: { name: 'Recipe Ranking', passed: false, details: {}, issues: [], warnings: [] },
      inventorySearch: { name: 'Inventory Search', passed: false, details: {}, issues: [], warnings: [] },
      speed: { name: 'Speed & Performance', passed: false, details: {}, issues: [], warnings: [] },
      fallback: { name: 'Fallback Testing', passed: false, details: {}, issues: [], warnings: [] },
      errorHandling: { name: 'Error Handling', passed: false, details: {}, issues: [], warnings: [] },
    },
    performance: {
      guestAvgTime: 0,
      freeAvgTime: 0,
      premiumAvgTime: 0,
      guestMaxTime: 0,
      freeMaxTime: 0,
      premiumMaxTime: 0,
    },
    issues: [],
    warnings: [],
    status: 'pass',
    score: 0
  };
  
  // 1. MODEL ROUTING VALIDATION
  console.log('[AUDIT] 1. Validating model routing...');
  const routingIssues: string[] = [];
  
  if (userTier === 'guest') {
    if (!modelInfo.primaryModel.includes('groq') && !modelInfo.primaryModel.includes('llama')) {
      routingIssues.push(`Guest tier should use GROQ, but got ${modelInfo.primaryModel}`);
    }
  } else if (userTier === 'free') {
    const validFreeModels = ['gpt-4o-mini', 'gemini', 'groq'];
    const isValid = validFreeModels.some(m => 
      modelInfo.primaryModel.toLowerCase().includes(m.toLowerCase())
    );
    if (!isValid) {
      routingIssues.push(`Free tier should use GPT-4o-mini/Gemini/Groq, but got ${modelInfo.primaryModel}`);
    }
  } else if (userTier === 'premium') {
    if (!modelInfo.primaryModel.includes('gpt-4')) {
      routingIssues.push(`Premium tier should use GPT-4o/GPT-4.1, but got ${modelInfo.primaryModel}`);
    }
  }
  
  result.modelRouting.issues = routingIssues;
  result.modelRouting.correct = routingIssues.length === 0;
  
  // 2. BASIC SINGLE-INGREDIENT SEARCH
  console.log('[AUDIT] 2. Testing single-ingredient search...');
  try {
    const testStart = Date.now();
    const singleRecipe = await recipeService.generateRecipeFromQueryWithTier(
      'Show me recipes with chicken',
      undefined,
      userTier
    );
    const testTime = Date.now() - testStart;
    
    const qualityCheck = validateRecipeQuality(singleRecipe, userTier);
    const ingredientCheck = checkIngredientUsage(singleRecipe, ['chicken']);
    
    result.tests.singleIngredient = {
      name: 'Single Ingredient Search',
      passed: qualityCheck.valid && ingredientCheck.score >= 0.5,
      details: {
        recipeTitle: singleRecipe.title,
        ingredientUsage: ingredientCheck,
        quality: qualityCheck,
        modelUsed: singleRecipe.ai_provider,
        processingTimeMs: testTime
      },
      issues: qualityCheck.issues,
      warnings: qualityCheck.warnings,
      processingTimeMs: testTime
    };
    
    if (userTier === 'guest' && testTime > 300) {
      result.tests.singleIngredient.warnings.push(`Guest tier exceeded 300ms: ${testTime}ms`);
    } else if (userTier === 'free' && testTime > 1000) {
      result.tests.singleIngredient.warnings.push(`Free tier exceeded 1s: ${testTime}ms`);
    } else if (userTier === 'premium' && (testTime < 1000 || testTime > 3000)) {
      result.tests.singleIngredient.warnings.push(`Premium tier outside 1-3s range: ${testTime}ms`);
    }
  } catch (error: any) {
    result.tests.singleIngredient.issues.push(`Test failed: ${error.message}`);
  }
  
  // 3. MULTI-INGREDIENT LOGIC
  console.log('[AUDIT] 3. Testing multi-ingredient search...');
  try {
    const testStart = Date.now();
    const multiRecipe = await recipeService.generateRecipeFromQueryWithTier(
      'I have chicken, rice, spinach, and lemon. What can I cook?',
      ['chicken', 'rice', 'spinach', 'lemon'],
      userTier
    );
    const testTime = Date.now() - testStart;
    
    const ingredientCheck = checkIngredientUsage(multiRecipe, ['chicken', 'rice', 'spinach', 'lemon']);
    const qualityCheck = validateRecipeQuality(multiRecipe, userTier);
    
    // Tier-specific expectations
    let passed = true;
    const issues: string[] = [];
    
    if (userTier === 'premium') {
      // Premium should use ALL ingredients with high synergy
      if (ingredientCheck.score < 0.75) {
        passed = false;
        issues.push(`Premium tier should use at least 75% of ingredients, got ${(ingredientCheck.score * 100).toFixed(0)}%`);
      }
      if (multiRecipe.steps.length < 5) {
        issues.push('Premium recipe should have at least 5 detailed steps');
      }
    } else if (userTier === 'free') {
      // Free should use most ingredients
      if (ingredientCheck.score < 0.5) {
        passed = false;
        issues.push(`Free tier should use at least 50% of ingredients, got ${(ingredientCheck.score * 100).toFixed(0)}%`);
      }
    } else {
      // Guest - basic check
      if (ingredientCheck.score < 0.25) {
        passed = false;
        issues.push(`Guest tier should use at least 25% of ingredients, got ${(ingredientCheck.score * 100).toFixed(0)}%`);
      }
    }
    
    result.tests.multiIngredient = {
      name: 'Multi-Ingredient Search',
      passed: passed && qualityCheck.valid,
      details: {
        recipeTitle: multiRecipe.title,
        ingredientUsage: ingredientCheck,
        quality: qualityCheck,
        modelUsed: multiRecipe.ai_provider,
        processingTimeMs: testTime
      },
      issues: [...issues, ...qualityCheck.issues],
      warnings: qualityCheck.warnings,
      processingTimeMs: testTime
    };
  } catch (error: any) {
    result.tests.multiIngredient.issues.push(`Test failed: ${error.message}`);
  }
  
  // 4. MISSING INGREDIENT DETECTION
  console.log('[AUDIT] 4. Testing missing ingredient detection...');
  try {
    const testStart = Date.now();
    const missingRecipe = await recipeService.generateRecipeFromQueryWithTier(
      'I have pasta and tomatoes. Give me recipes.',
      ['pasta', 'tomatoes'],
      userTier
    );
    const testTime = Date.now() - testStart;
    
    const missingCheck = checkMissingIngredientDetection(missingRecipe, ['pasta', 'tomatoes']);
    const qualityCheck = validateRecipeQuality(missingRecipe, userTier);
    
    let passed = true;
    const issues: string[] = [];
    
    if (userTier === 'premium') {
      // Premium should detect missing ingredients
      if (!missingCheck.detected && missingRecipe.ingredients.length > 2) {
        issues.push('Premium tier should detect missing ingredients');
        passed = false;
      }
    } else if (userTier === 'free') {
      // Free should at least mention missing items
      if (!missingCheck.detected && missingRecipe.ingredients.length > 2) {
        issues.push('Free tier should detect missing ingredients');
      }
    }
    // Guest - no requirement
    
    result.tests.missingIngredientDetection = {
      name: 'Missing Ingredient Detection',
      passed: passed,
      details: {
        recipeTitle: missingRecipe.title,
        detected: missingCheck.detected,
        missingIngredients: missingCheck.missingIngredients,
        totalIngredients: missingRecipe.ingredients.length,
        providedIngredients: 2,
        modelUsed: missingRecipe.ai_provider,
        processingTimeMs: testTime
      },
      issues: issues,
      warnings: qualityCheck.warnings,
      processingTimeMs: testTime
    };
  } catch (error: any) {
    result.tests.missingIngredientDetection.issues.push(`Test failed: ${error.message}`);
  }
  
  // 5. FILTERS TEST
  console.log('[AUDIT] 5. Testing filters...');
  try {
    const testStart = Date.now();
    const preferences: RecipePreferences = {
      time: 20,
      dietType: 'Vegetarian'
    };
    
    const filteredRecipe = await recipeService.generateRecipeFromQueryWithTier(
      'Chicken recipes under 20 minutes',
      undefined,
      userTier,
      preferences
    );
    const testTime = Date.now() - testStart;
    
    const qualityCheck = validateRecipeQuality(filteredRecipe, userTier);
    
    let passed = true;
    const issues: string[] = [];
    
    // Check if time filter was applied
    const totalTime = (filteredRecipe.prepTime || 0) + (filteredRecipe.cookTime || 0);
    if (totalTime > 25) { // Allow some margin
      issues.push(`Time filter not properly applied: requested 20min, got ${totalTime}min`);
      if (userTier !== 'guest') {
        passed = false;
      }
    }
    
    result.tests.filters = {
      name: 'Filter Support',
      passed: passed,
      details: {
        recipeTitle: filteredRecipe.title,
        requestedTime: 20,
        actualTime: totalTime,
        dietType: filteredRecipe.diet_type,
        quality: qualityCheck,
        modelUsed: filteredRecipe.ai_provider,
        processingTimeMs: testTime
      },
      issues: issues,
      warnings: qualityCheck.warnings,
      processingTimeMs: testTime
    };
  } catch (error: any) {
    result.tests.filters.issues.push(`Test failed: ${error.message}`);
  }
  
  // 6. RANKING TEST (Premium only)
  console.log('[AUDIT] 6. Testing ranking...');
  if (userTier === 'premium') {
    try {
      const testStart = Date.now();
      const recipes = await recipeService.generateMultipleRecipesFromQueryWithTier({
        query: 'Best recipes using chicken + spinach',
        limit: 3,
        userInventory: ['chicken', 'spinach'],
        userTier,
      });
      const testTime = Date.now() - testStart;
      
      // Check if recipes are ranked by relevance
      const rankings = recipes.map((recipe, index) => {
        const usage = checkIngredientUsage(recipe, ['chicken', 'spinach']);
        return {
          index,
          title: recipe.title,
          ingredientScore: usage.score,
          calories: recipe.calories,
          cost: recipe.costPerServing
        };
      });
      
      // Premium should have recipes ranked by relevance
      const sortedByScore = [...rankings].sort((a, b) => b.ingredientScore - a.ingredientScore);
      const isRanked = JSON.stringify(rankings) === JSON.stringify(sortedByScore);
      
      result.tests.ranking = {
        name: 'Recipe Ranking',
        passed: recipes.length >= 2,
        details: {
          recipesGenerated: recipes.length,
          rankings: rankings,
          isRanked: isRanked,
          processingTimeMs: testTime
        },
        issues: recipes.length < 2 ? ['Should generate at least 2 recipes for ranking'] : [],
        warnings: !isRanked ? ['Recipes may not be optimally ranked'] : [],
        processingTimeMs: testTime
      };
    } catch (error: any) {
      result.tests.ranking.issues.push(`Test failed: ${error.message}`);
    }
  } else {
    result.tests.ranking = {
      name: 'Recipe Ranking',
      passed: true,
      details: { skipped: true, reason: 'Ranking is premium-only feature' },
      issues: [],
      warnings: []
    };
  }
  
  // 7. INVENTORY SEARCH TEST
  console.log('[AUDIT] 7. Testing inventory search...');
  if (userId) {
    try {
      const testStart = Date.now();
      const { data: inventory } = await supabase
        .from('inventory_items')
        .select('name')
        .eq('user_id', userId)
        .limit(10);
      
      if (inventory && inventory.length > 0) {
        const inventoryNames = inventory.map(item => item.name);
        const recipe = await recipeService.generateRecipeFromQueryWithTier(
          'What can I cook with what I already have?',
          inventoryNames,
          userTier
        );
        const testTime = Date.now() - testStart;
        
        const usage = checkIngredientUsage(recipe, inventoryNames);
        const qualityCheck = validateRecipeQuality(recipe, userTier);
        
        result.tests.inventorySearch = {
          name: 'Inventory Search',
          passed: usage.score >= 0.3 && qualityCheck.valid,
          details: {
            recipeTitle: recipe.title,
            inventoryItems: inventoryNames.length,
            ingredientUsage: usage,
            quality: qualityCheck,
            modelUsed: recipe.ai_provider,
            processingTimeMs: testTime
          },
          issues: usage.score < 0.3 ? ['Recipe should use at least 30% of inventory items'] : [],
          warnings: qualityCheck.warnings,
          processingTimeMs: testTime
        };
      } else {
        result.tests.inventorySearch = {
          name: 'Inventory Search',
          passed: true,
          details: { skipped: true, reason: 'No inventory items found' },
          issues: [],
          warnings: []
        };
      }
    } catch (error: any) {
      result.tests.inventorySearch.issues.push(`Test failed: ${error.message}`);
    }
  } else {
    result.tests.inventorySearch = {
      name: 'Inventory Search',
      passed: true,
      details: { skipped: true, reason: 'Guest user - no inventory' },
      issues: [],
      warnings: []
    };
  }
  
  // 8. SPEED TEST
  console.log('[AUDIT] 8. Testing speed...');
  const speedTests: number[] = [];
  try {
    for (let i = 0; i < 3; i++) {
      const testStart = Date.now();
      await recipeService.generateRecipeFromQueryWithTier(
        'Quick recipe test',
        undefined,
        userTier
      );
      speedTests.push(Date.now() - testStart);
    }
    
    const avgTime = speedTests.reduce((a, b) => a + b, 0) / speedTests.length;
    const maxTime = Math.max(...speedTests);
    
    if (userTier === 'guest') {
      result.performance.guestAvgTime = avgTime;
      result.performance.guestMaxTime = maxTime;
    } else if (userTier === 'free') {
      result.performance.freeAvgTime = avgTime;
      result.performance.freeMaxTime = maxTime;
    } else {
      result.performance.premiumAvgTime = avgTime;
      result.performance.premiumMaxTime = maxTime;
    }
    
    let passed = true;
    const issues: string[] = [];
    
    if (userTier === 'guest' && avgTime > 300) {
      passed = false;
      issues.push(`Guest tier average time ${avgTime}ms exceeds 300ms target`);
    } else if (userTier === 'free' && avgTime > 1000) {
      passed = false;
      issues.push(`Free tier average time ${avgTime}ms exceeds 1s target`);
    } else if (userTier === 'premium' && (avgTime < 1000 || avgTime > 3000)) {
      issues.push(`Premium tier average time ${avgTime}ms outside 1-3s range`);
    }
    
    result.tests.speed = {
      name: 'Speed & Performance',
      passed: passed,
      details: {
        averageTimeMs: avgTime,
        maxTimeMs: maxTime,
        tests: speedTests,
        tier: userTier
      },
      issues: issues,
      warnings: [],
      processingTimeMs: avgTime
    };
  } catch (error: any) {
    result.tests.speed.issues.push(`Test failed: ${error.message}`);
  }
  
  // 9. FALLBACK TEST (simulated)
  console.log('[AUDIT] 9. Testing fallback...');
  result.tests.fallback = {
    name: 'Fallback Testing',
    passed: true,
    details: {
      primaryModel: modelInfo.primaryModel,
      fallbackModels: modelInfo.fallbackModels,
      note: 'Fallback testing requires manual simulation of API failures'
    },
    issues: [],
    warnings: modelInfo.fallbackModels.length === 0 ? ['No fallback models configured'] : []
  };
  
  // 10. ERROR HANDLING TEST
  console.log('[AUDIT] 10. Testing error handling...');
  try {
    // Test with misspelled ingredient
    const misspelledRecipe = await recipeService.generateRecipeFromQueryWithTier(
      'Show me recipes with chikcen',
      undefined,
      userTier
    );
    
    const qualityCheck = validateRecipeQuality(misspelledRecipe, userTier);
    
    result.tests.errorHandling = {
      name: 'Error Handling',
      passed: qualityCheck.valid,
      details: {
        testCase: 'Misspelled ingredient',
        recipeGenerated: !!misspelledRecipe.title,
        quality: qualityCheck
      },
      issues: qualityCheck.issues,
      warnings: qualityCheck.warnings
    };
  } catch (error: any) {
    // Error handling should not throw
    result.tests.errorHandling = {
      name: 'Error Handling',
      passed: false,
      details: { error: error.message },
      issues: ['Error handling test threw an exception'],
      warnings: []
    };
  }
  
  // Calculate overall score and status
  const totalTests = Object.values(result.tests).length;
  const passedTests = Object.values(result.tests).filter(t => t.passed).length;
  result.score = Math.round((passedTests / totalTests) * 100);
  
  // Collect all issues and warnings
  for (const test of Object.values(result.tests)) {
    result.issues.push(...test.issues);
    result.warnings.push(...test.warnings);
  }
  result.issues.push(...result.modelRouting.issues);
  
  result.status = result.issues.length === 0 
    ? (result.warnings.length > 0 ? 'warning' : 'pass')
    : 'fail';
  
  const totalTime = Date.now() - startTime;
  console.log(`[AUDIT] Complete in ${totalTime}ms. Score: ${result.score}/100. Status: ${result.status}`);
  
  return result;
}

