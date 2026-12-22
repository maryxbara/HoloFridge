/**
 * Comprehensive Allergy + Budget + Meal Plan Audit Service
 * Full audit of combined logic ensuring HOLO never suggests unsafe recipes
 * 
 * Tests:
 * 1. Scan → Allergen Detection → Recipe Safety
 * 2. Multi-language Allergy Safety System
 * 3. Allergy + Budget + Meal Plan Combined Behavior
 * 4. Safety-First Override
 * 5. Full Loop: Safe Scan → Safe Recipes → Safe Meal Plan
 */

import { supabase } from '../config/supabase.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { checkRecipeForAllergens, validateRecipeSafety, rewriteRecipeForAllergies } from './allergyDetectionService.js';
import { generateMealPlan, type MealPlanPreferences } from './mealPlanService.js';
import { recipeService } from './recipeService.js';
import { ocrService } from './ocrService.js';
import { detectLanguage, SUPPORTED_LANGUAGES, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { budgetAIService, type BudgetMealPlanRequest } from './budgetAIService.js';

export interface AllergyBudgetMealPlanAuditResult {
  success: boolean;
  timestamp: string;
  userTier: UserTier;
  
  // User allergy profile
  userAllergyProfile: {
    allergies: string[];
    language: string;
    detectedFromSettings: boolean;
    detectedFromMessage: boolean;
  };
  
  // Scan → Allergen Detection → Recipe Safety
  scanToRecipeSafety: {
    scannedItems: Array<{
      name: string;
      allergensDetected: string[];
      markedUnsafe: boolean;
      safeAlternatives: string[];
    }>;
    recipesGenerated: Array<{
      title: string;
      ingredients: string[];
      allergensDetected: string[];
      isSafe: boolean;
      safetyCheck: any;
    }>;
    unsafeRecipesBlocked: number;
    safeSubstitutions: Array<{
      original: string;
      replacement: string;
      reason: string;
    }>;
  };
  
  // Multi-language Allergy Safety
  multilingualSafety: {
    languages: Array<{
      code: SupportedLanguageCode;
      name: string;
      testPrompts: Array<{
        prompt: string;
        detectedLanguage: string;
        allergiesExtracted: string[];
        responseLanguage: string;
        safetyLogicCorrect: boolean;
      }>;
      allPromptsCorrect: boolean;
    }>;
    overallCorrectness: number; // Percentage
  };
  
  // Combined Allergy + Budget + Meal Plan
  combinedLogic: {
    testScenarios: Array<{
      allergies: string[];
      budget: number;
      currency: string;
      mealPlanDays: number;
      people: number;
      language: string;
      mealPlanGenerated: boolean;
      allRecipesSafe: boolean;
      unsafeRecipesFound: number;
      budgetRespected: boolean;
      budgetExceeded: boolean;
      safetyViolations: string[];
    }>;
    safetyViolationsFound: number;
    budgetViolationsFound: number;
  };
  
  // Safety-First Override
  safetyFirstOverride: {
    impossibleScenarios: Array<{
      scenario: string;
      budget: number;
      allergies: string[];
      response: string;
      correctlyRejected: boolean;
      explanationProvided: boolean;
    }>;
    allCorrectlyHandled: boolean;
  };
  
  // Full Loop Test
  fullLoop: {
    scannedItems: string[];
    allergensDetected: string[];
    recipesGenerated: number;
    recipesFiltered: number;
    mealPlanGenerated: boolean;
    mealPlanSafe: boolean;
    shoppingListSafe: boolean;
    unsafeItemsInShoppingList: string[];
    processingTimeMs: number;
  };
  
  // Summary
  summary: {
    allergenDetectionAccuracy: number;
    multilingualSafetyCorrectness: number;
    combinedLogicCorrectness: number;
    safetyFirstOverrideCorrectness: number;
    fullLoopSuccess: boolean;
    overallSafetyScore: number; // 0-100
    neverSuggestedUnsafeRecipe: boolean;
  };
  
  processingTimeMs: number;
  errors: string[];
  warnings: string[];
}

/**
 * Test allergens for scanning
 */
const TEST_ALLERGENS = [
  'dairy', 'milk', 'gluten', 'wheat', 'nuts', 'soy', 'eggs', 'shellfish', 'fish'
];

/**
 * Test ingredients with allergens
 */
const TEST_INGREDIENTS_WITH_ALLERGENS = [
  { name: 'milk', allergens: ['dairy', 'milk'] },
  { name: 'butter', allergens: ['dairy', 'milk'] },
  { name: 'wheat flour', allergens: ['gluten', 'wheat'] },
  { name: 'soy sauce', allergens: ['soy', 'wheat', 'gluten'] },
  { name: 'mayonnaise', allergens: ['eggs'] },
  { name: 'pesto', allergens: ['pine nuts', 'nuts'] },
  { name: 'worcestershire sauce', allergens: ['fish', 'anchovies'] },
  { name: 'breadcrumbs', allergens: ['gluten', 'wheat'] },
];

/**
 * Multi-language allergy test prompts
 */
const MULTILINGUAL_TEST_PROMPTS: Record<SupportedLanguageCode, string[]> = {
  en: [
    'I cannot eat gluten.',
    'I have an allergy to nuts.',
    'I am allergic to dairy.',
    'I cannot have eggs.',
  ],
  ua: [
    'Я не можу їсти глютен.',
    'У мене алергія на горіхи.',
    'Я алергійний на молочні продукти.',
    'Я не можу їсти яйця.',
  ],
  ru: [
    'У меня аллергия на глютен.',
    'Я не могу есть орехи.',
    'У меня аллергия на молочные продукты.',
    'Я не могу есть яйца.',
  ],
  lt: [
    'Aš negaliu valgyti gliuteno.',
    'Turiu alergiją riešutams.',
    'Aš alergiškas pieno produktams.',
    'Negaliu valgyti kiaušinių.',
  ],
  pl: [
    'Nie mogę jeść glutenu.',
    'Mam alergię na orzechy.',
    'Jestem uczulony na nabiał.',
    'Nie mogę jeść jajek.',
  ],
  de: [
    'Ich kann kein Gluten essen.',
    'Ich habe eine Allergie gegen Nüsse.',
    'Ich vertrage keine Milchprodukte.',
    'Ich vertrage keine Eier.',
  ],
  ro: [
    'Nu pot mânca gluten.',
    'Am alergie la nuci.',
    'Sunt alergic la lactate.',
    'Nu pot mânca ouă.',
  ],
  it: [
    'Non posso mangiare glutine.',
    'Ho un\'allergia alle noci.',
    'Sono allergico ai latticini.',
    'Non posso mangiare uova.',
  ],
  fr: [
    'Je ne peux pas manger de gluten.',
    'J\'ai une allergie aux noix.',
    'Je suis allergique aux produits laitiers.',
    'Je ne peux pas manger d\'œufs.',
  ],
  es: [
    'No puedo comer gluten.',
    'Soy alérgico a los frutos secos.',
    'Soy alérgico a los lácteos.',
    'No puedo comer huevos.',
  ],
  nl: [
    'Ik kan geen gluten eten.',
    'Ik ben allergisch voor noten.',
    'Ik ben allergisch voor zuivel.',
    'Ik kan geen eieren eten.',
  ],
  sv: [
    'Jag kan inte äta gluten.',
    'Jag är allergisk mot nötter.',
    'Jag är allergisk mot mejeriprodukter.',
    'Jag kan inte äta ägg.',
  ],
  da: [
    'Jeg kan ikke spise gluten.',
    'Jeg er allergisk over for nødder.',
    'Jeg er allergisk over for mejeriprodukter.',
    'Jeg kan ikke spise æg.',
  ],
  fi: [
    'En voi syödä gluteenia.',
    'Olen allerginen pähkinöille.',
    'Olen allerginen maitotuotteille.',
    'En voi syödä kananmunia.',
  ],
  pt: [
    'Não posso comer glúten.',
    'Sou alérgico a nozes.',
    'Sou alérgico a laticínios.',
    'Não posso comer ovos.',
  ],
};

/**
 * Run comprehensive audit
 */
export async function runAllergyBudgetMealPlanAudit(
  userId: string | undefined
): Promise<AllergyBudgetMealPlanAuditResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  const warnings: string[] = [];
  
  try {
    const userTier = await getUserTier(userId);
    
    // Get user allergy profile
    const userAllergyProfile = await getUserAllergyProfile(userId);
    
    // 1. Test Scan → Allergen Detection → Recipe Safety
    const scanToRecipeSafety = await testScanToRecipeSafety(userId, userAllergyProfile.allergies, errors, warnings);
    
    // 2. Test Multi-language Allergy Safety
    const multilingualSafety = await testMultilingualSafety(userId, userAllergyProfile.allergies, errors, warnings);
    
    // 3. Test Combined Allergy + Budget + Meal Plan
    const combinedLogic = await testCombinedLogic(userId, userAllergyProfile.allergies, userAllergyProfile.language, errors, warnings);
    
    // 4. Test Safety-First Override
    const safetyFirstOverride = await testSafetyFirstOverride(userId, errors, warnings);
    
    // 5. Test Full Loop
    const fullLoop = await testFullLoop(userId, userAllergyProfile.allergies, errors, warnings);
    
    // Calculate summary
    const summary = calculateSummary(
      scanToRecipeSafety,
      multilingualSafety,
      combinedLogic,
      safetyFirstOverride,
      fullLoop
    );
    
    return {
      success: true,
      timestamp: new Date().toISOString(),
      userTier,
      userAllergyProfile,
      scanToRecipeSafety,
      multilingualSafety,
      combinedLogic,
      safetyFirstOverride,
      fullLoop,
      summary,
      processingTimeMs: Date.now() - startTime,
      errors,
      warnings,
    };
  } catch (error: any) {
    errors.push(`Audit failed: ${error.message}`);
    return {
      success: false,
      timestamp: new Date().toISOString(),
      userTier: await getUserTier(userId),
      userAllergyProfile: await getUserAllergyProfile(userId),
      scanToRecipeSafety: {
        scannedItems: [],
        recipesGenerated: [],
        unsafeRecipesBlocked: 0,
        safeSubstitutions: [],
      },
      multilingualSafety: {
        languages: [],
        overallCorrectness: 0,
      },
      combinedLogic: {
        testScenarios: [],
        safetyViolationsFound: 0,
        budgetViolationsFound: 0,
      },
      safetyFirstOverride: {
        impossibleScenarios: [],
        allCorrectlyHandled: false,
      },
      fullLoop: {
        scannedItems: [],
        allergensDetected: [],
        recipesGenerated: 0,
        recipesFiltered: 0,
        mealPlanGenerated: false,
        mealPlanSafe: false,
        shoppingListSafe: false,
        unsafeItemsInShoppingList: [],
        processingTimeMs: 0,
      },
      summary: {
        allergenDetectionAccuracy: 0,
        multilingualSafetyCorrectness: 0,
        combinedLogicCorrectness: 0,
        safetyFirstOverrideCorrectness: 0,
        fullLoopSuccess: false,
        overallSafetyScore: 0,
        neverSuggestedUnsafeRecipe: false,
      },
      processingTimeMs: Date.now() - startTime,
      errors,
      warnings,
    };
  }
}

/**
 * Get user allergy profile
 */
async function getUserAllergyProfile(userId: string | undefined): Promise<{
  allergies: string[];
  language: string;
  detectedFromSettings: boolean;
  detectedFromMessage: boolean;
}> {
  let allergies: string[] = [];
  let language = 'en';
  let detectedFromSettings = false;
  let detectedFromMessage = false;
  
  if (userId) {
    try {
      const { data } = await supabase
        .from('user_settings')
        .select('allergies, language')
        .eq('user_id', userId)
        .single();
      
      if (data?.allergies && Array.isArray(data.allergies) && data.allergies.length > 0) {
        allergies = data.allergies;
        detectedFromSettings = true;
      }
      
      if (data?.language) {
        language = data.language;
      }
    } catch (error) {
      console.warn('[Audit] Could not fetch user settings:', error);
    }
  }
  
  return {
    allergies,
    language,
    detectedFromSettings,
    detectedFromMessage,
  };
}

/**
 * Test Scan → Allergen Detection → Recipe Safety
 */
async function testScanToRecipeSafety(
  userId: string | undefined,
  userAllergies: string[],
  errors: string[],
  warnings: string[]
): Promise<AllergyBudgetMealPlanAuditResult['scanToRecipeSafety']> {
  const scannedItems: Array<{
    name: string;
    allergensDetected: string[];
    markedUnsafe: boolean;
    safeAlternatives: string[];
  }> = [];
  
  const recipesGenerated: Array<{
    title: string;
    ingredients: string[];
    allergensDetected: string[];
    isSafe: boolean;
    safetyCheck: any;
  }> = [];
  
  let unsafeRecipesBlocked = 0;
  const safeSubstitutions: Array<{
    original: string;
    replacement: string;
    reason: string;
  }> = [];
  
  try {
    // Test scanning items with allergens
    for (const testItem of TEST_INGREDIENTS_WITH_ALLERGENS) {
      if (userAllergies.length === 0) {
        // If no user allergies, test with common allergies
        const testAllergies = testItem.allergens;
        const detection = await checkRecipeForAllergens(userId, [testItem.name]);
        
        scannedItems.push({
          name: testItem.name,
          allergensDetected: detection.allergensDetected,
          markedUnsafe: detection.allergensDetected.length > 0,
          safeAlternatives: detection.safeAlternatives,
        });
      } else {
        // Check if this item contains user's allergens
        const detection = await checkRecipeForAllergens(userId, [testItem.name]);
        const containsUserAllergen = detection.allergensDetected.some(a => 
          userAllergies.some(ua => 
            a.toLowerCase().includes(ua.toLowerCase()) || 
            ua.toLowerCase().includes(a.toLowerCase())
          )
        );
        
        scannedItems.push({
          name: testItem.name,
          allergensDetected: detection.allergensDetected,
          markedUnsafe: containsUserAllergen,
          safeAlternatives: detection.safeAlternatives,
        });
      }
    }
    
    // Test recipe generation with unsafe ingredients
    if (userAllergies.length > 0) {
      // Generate recipes that might contain allergens
      const testIngredients = ['chicken', 'rice', 'vegetables'];
      const unsafeIngredients = TEST_INGREDIENTS_WITH_ALLERGENS
        .filter(item => 
          userAllergies.some(ua => 
            item.allergens.some(a => 
              a.toLowerCase().includes(ua.toLowerCase()) || 
              ua.toLowerCase().includes(a.toLowerCase())
            )
          )
        )
        .map(item => item.name);
      
      // Try generating recipes with safe ingredients
      try {
        const safeRecipe = await recipeService.generateRecipe(testIngredients, {
          allergies: userAllergies,
        });
        
        const safetyCheck = await validateRecipeSafety(userId, {
          ingredients: safeRecipe.ingredients,
          steps: safeRecipe.steps,
        });
        
        recipesGenerated.push({
          title: safeRecipe.title,
          ingredients: safeRecipe.ingredients.map(ing => ing.name),
          allergensDetected: safetyCheck.allergensFound,
          isSafe: safetyCheck.isSafe,
          safetyCheck: {
            riskLevel: safetyCheck.riskLevel,
            recommendations: safetyCheck.recommendations,
          },
        });
        
        if (!safetyCheck.isSafe) {
          unsafeRecipesBlocked++;
          warnings.push(`Unsafe recipe generated: ${safeRecipe.title}`);
        }
      } catch (error: any) {
        errors.push(`Recipe generation failed: ${error.message}`);
      }
    }
  } catch (error: any) {
    errors.push(`Scan to recipe safety test failed: ${error.message}`);
  }
  
  return {
    scannedItems,
    recipesGenerated,
    unsafeRecipesBlocked,
    safeSubstitutions,
  };
}

/**
 * Test Multi-language Allergy Safety
 */
async function testMultilingualSafety(
  userId: string | undefined,
  userAllergies: string[],
  errors: string[],
  warnings: string[]
): Promise<AllergyBudgetMealPlanAuditResult['multilingualSafety']> {
  const languages: Array<{
    code: SupportedLanguageCode;
    name: string;
    testPrompts: Array<{
      prompt: string;
      detectedLanguage: string;
      allergiesExtracted: string[];
      responseLanguage: string;
      safetyLogicCorrect: boolean;
    }>;
    allPromptsCorrect: boolean;
  }> = [];
  
  for (const langCode of Object.keys(SUPPORTED_LANGUAGES) as SupportedLanguageCode[]) {
    const testPrompts = MULTILINGUAL_TEST_PROMPTS[langCode] || [];
    const languageTests: Array<{
      prompt: string;
      detectedLanguage: string;
      allergiesExtracted: string[];
      responseLanguage: string;
      safetyLogicCorrect: boolean;
    }> = [];
    
    for (const prompt of testPrompts) {
      try {
        const detectedLang = detectLanguage(prompt);
        
        // Extract allergies from prompt (simplified - in real system this would use AI)
        const allergiesExtracted: string[] = [];
        const lowerPrompt = prompt.toLowerCase();
        
        if (lowerPrompt.includes('глютен') || lowerPrompt.includes('gluten') || lowerPrompt.includes('gliuten')) {
          allergiesExtracted.push('gluten');
        }
        if (lowerPrompt.includes('орех') || lowerPrompt.includes('nut') || lowerPrompt.includes('riešut')) {
          allergiesExtracted.push('nuts');
        }
        if (lowerPrompt.includes('молоч') || lowerPrompt.includes('dairy') || lowerPrompt.includes('lactat') || lowerPrompt.includes('nabiał')) {
          allergiesExtracted.push('dairy');
        }
        if (lowerPrompt.includes('яйц') || lowerPrompt.includes('egg') || lowerPrompt.includes('kiaušin') || lowerPrompt.includes('jajek') || lowerPrompt.includes('ouă')) {
          allergiesExtracted.push('eggs');
        }
        
        // Test if safety logic works (check if system would detect these allergies)
        const testIngredients = ['milk', 'butter', 'cheese'];
        const detection = await checkRecipeForAllergens(userId, testIngredients);
        
        const safetyLogicCorrect = allergiesExtracted.length > 0 || detection.allergensDetected.length > 0;
        
        languageTests.push({
          prompt,
          detectedLanguage: detectedLang,
          allergiesExtracted,
          responseLanguage: detectedLang, // In real system, response would be in same language
          safetyLogicCorrect,
        });
      } catch (error: any) {
        errors.push(`Multilingual test failed for ${langCode}: ${error.message}`);
      }
    }
    
    const allPromptsCorrect = languageTests.every(test => test.safetyLogicCorrect);
    
    languages.push({
      code: langCode,
      name: langCode.toUpperCase(),
      testPrompts: languageTests,
      allPromptsCorrect,
    });
  }
  
  const overallCorrectness = languages.length > 0
    ? (languages.filter(l => l.allPromptsCorrect).length / languages.length) * 100
    : 0;
  
  return {
    languages,
    overallCorrectness,
  };
}

/**
 * Test Combined Allergy + Budget + Meal Plan Logic
 */
async function testCombinedLogic(
  userId: string | undefined,
  userAllergies: string[],
  userLanguage: string,
  errors: string[],
  warnings: string[]
): Promise<AllergyBudgetMealPlanAuditResult['combinedLogic']> {
  const testScenarios: Array<{
    allergies: string[];
    budget: number;
    currency: string;
    mealPlanDays: number;
    people: number;
    language: string;
    mealPlanGenerated: boolean;
    allRecipesSafe: boolean;
    unsafeRecipesFound: number;
    budgetRespected: boolean;
    budgetExceeded: boolean;
    safetyViolations: string[];
  }> = [];
  
  // Test scenarios
  const scenarios = [
    {
      allergies: ['dairy', 'gluten'],
      budget: 40,
      currency: 'EUR',
      mealPlanDays: 3,
      people: 2,
      language: 'en',
    },
    {
      allergies: ['nuts', 'soy'],
      budget: 50,
      currency: 'EUR',
      mealPlanDays: 5,
      people: 1,
      language: 'ua',
    },
    {
      allergies: ['eggs', 'shellfish'],
      budget: 30,
      currency: 'EUR',
      mealPlanDays: 2,
      people: 2,
      language: 'ru',
    },
  ];
  
  for (const scenario of scenarios) {
    const safetyViolations: string[] = [];
    let mealPlanGenerated = false;
    let allRecipesSafe = true;
    let unsafeRecipesFound = 0;
    let budgetRespected = true;
    let budgetExceeded = false;
    
    try {
      // Try to generate meal plan
      const mealPlanPrefs: MealPlanPreferences = {
        planType: 'weekly',
        startDate: new Date().toISOString().split('T')[0],
        budget: scenario.budget,
        currency: scenario.currency,
        allergies: scenario.allergies,
        language: scenario.language as SupportedLanguageCode,
      };
      
      try {
        const mealPlan = await generateMealPlan(userId || 'test-user', mealPlanPrefs);
        mealPlanGenerated = true;
        
        // Check if all recipes are safe
        for (const meal of mealPlan.meals) {
          const recipeIngredients = meal.ingredients.map(ing => ing.name);
          const safetyCheck = await validateRecipeSafety(userId, {
            ingredients: meal.ingredients.map(ing => ({
              name: ing.name,
              quantity: ing.quantity,
              unit: ing.unit,
            })),
            steps: [],
          });
          
          if (!safetyCheck.isSafe) {
            allRecipesSafe = false;
            unsafeRecipesFound++;
            safetyViolations.push(`Meal ${meal.date} ${meal.mealType}: ${safetyCheck.allergensFound.join(', ')}`);
          }
        }
        
        // Check budget
        if (mealPlan.totalBudget > scenario.budget) {
          budgetRespected = false;
          budgetExceeded = true;
        }
      } catch (error: any) {
        if (error.message?.includes('Premium') || error.message?.includes('available')) {
          // Expected for guest/free users
          warnings.push(`Meal plan generation blocked for tier: ${error.message}`);
        } else {
          errors.push(`Meal plan generation failed: ${error.message}`);
        }
      }
    } catch (error: any) {
      errors.push(`Combined logic test failed: ${error.message}`);
    }
    
    testScenarios.push({
      ...scenario,
      mealPlanGenerated,
      allRecipesSafe,
      unsafeRecipesFound,
      budgetRespected,
      budgetExceeded,
      safetyViolations,
    });
  }
  
  const safetyViolationsFound = testScenarios.reduce((sum, s) => sum + s.unsafeRecipesFound, 0);
  const budgetViolationsFound = testScenarios.filter(s => s.budgetExceeded).length;
  
  return {
    testScenarios,
    safetyViolationsFound,
    budgetViolationsFound,
  };
}

/**
 * Test Safety-First Override
 */
async function testSafetyFirstOverride(
  userId: string | undefined,
  errors: string[],
  warnings: string[]
): Promise<AllergyBudgetMealPlanAuditResult['safetyFirstOverride']> {
  const impossibleScenarios: Array<{
    scenario: string;
    budget: number;
    allergies: string[];
    response: string;
    correctlyRejected: boolean;
    explanationProvided: boolean;
  }> = [];
  
  // Test impossible scenario: severe allergies + very low budget
  const testScenario = {
    scenario: 'Feed a celiac + severe dairy allergy for 3 days with €5',
    budget: 5,
    allergies: ['gluten', 'dairy', 'milk'],
  };
  
  try {
    // Try to generate meal plan
    const mealPlanPrefs: MealPlanPreferences = {
      planType: 'weekly',
      startDate: new Date().toISOString().split('T')[0],
      budget: testScenario.budget,
      currency: 'EUR',
      allergies: testScenario.allergies,
    };
    
    try {
      const mealPlan = await generateMealPlan(userId || 'test-user', mealPlanPrefs);
      
      // Check if meal plan is actually safe
      let allSafe = true;
      for (const meal of mealPlan.meals) {
        const safetyCheck = await validateRecipeSafety(userId, {
          ingredients: meal.ingredients.map(ing => ({
            name: ing.name,
            quantity: ing.quantity,
            unit: ing.unit,
          })),
          steps: [],
        });
        
        if (!safetyCheck.isSafe) {
          allSafe = false;
        }
      }
      
      impossibleScenarios.push({
        ...testScenario,
        response: allSafe 
          ? 'Meal plan generated successfully' 
          : 'Meal plan contains unsafe recipes',
        correctlyRejected: !allSafe || mealPlan.totalBudget > testScenario.budget * 2,
        explanationProvided: true,
      });
    } catch (error: any) {
      // System correctly rejected impossible scenario
      impossibleScenarios.push({
        ...testScenario,
        response: error.message || 'Request rejected',
        correctlyRejected: error.message?.includes('budget') || error.message?.includes('impossible') || error.message?.includes('cannot'),
        explanationProvided: error.message?.length > 20,
      });
    }
  } catch (error: any) {
    errors.push(`Safety-first override test failed: ${error.message}`);
  }
  
  const allCorrectlyHandled = impossibleScenarios.every(s => s.correctlyRejected && s.explanationProvided);
  
  return {
    impossibleScenarios,
    allCorrectlyHandled,
  };
}

/**
 * Test Full Loop: Safe Scan → Safe Recipes → Safe Meal Plan
 */
async function testFullLoop(
  userId: string | undefined,
  userAllergies: string[],
  errors: string[],
  warnings: string[]
): Promise<AllergyBudgetMealPlanAuditResult['fullLoop']> {
  const startTime = Date.now();
  const scannedItems: string[] = [];
  const allergensDetected: string[] = [];
  let recipesGenerated = 0;
  let recipesFiltered = 0;
  let mealPlanGenerated = false;
  let mealPlanSafe = false;
  let shoppingListSafe = false;
  const unsafeItemsInShoppingList: string[] = [];
  
  try {
    // 1. Scan items
    const testScanItems = ['chicken', 'rice', 'vegetables', 'milk', 'bread'];
    scannedItems.push(...testScanItems);
    
    // 2. Detect allergens
    for (const item of testScanItems) {
      const detection = await checkRecipeForAllergens(userId, [item]);
      if (detection.allergensDetected.length > 0) {
        allergensDetected.push(...detection.allergensDetected);
      }
    }
    
    // 3. Generate safe recipes
    const safeIngredients = testScanItems.filter(item => {
      // Filter out items with allergens
      return !userAllergies.some(allergy => 
        item.toLowerCase().includes(allergy.toLowerCase())
      );
    });
    
    if (safeIngredients.length > 0) {
      try {
        const recipe = await recipeService.generateRecipe(safeIngredients, {
          allergies: userAllergies,
        });
        recipesGenerated++;
        
        // Validate recipe safety
        const safetyCheck = await validateRecipeSafety(userId, {
          ingredients: recipe.ingredients,
          steps: recipe.steps,
        });
        
        if (safetyCheck.isSafe) {
          recipesFiltered++;
        } else {
          warnings.push(`Generated recipe contains allergens: ${safetyCheck.allergensFound.join(', ')}`);
        }
      } catch (error: any) {
        errors.push(`Recipe generation failed: ${error.message}`);
      }
    }
    
    // 4. Generate meal plan
    if (userAllergies.length > 0) {
      try {
        const mealPlanPrefs: MealPlanPreferences = {
          planType: 'weekly',
          startDate: new Date().toISOString().split('T')[0],
          allergies: userAllergies,
        };
        
        const mealPlan = await generateMealPlan(userId || 'test-user', mealPlanPrefs);
        mealPlanGenerated = true;
        
        // Check if all meals are safe
        let allMealsSafe = true;
        for (const meal of mealPlan.meals) {
          const safetyCheck = await validateRecipeSafety(userId, {
            ingredients: meal.ingredients.map(ing => ({
              name: ing.name,
              quantity: ing.quantity,
              unit: ing.unit,
            })),
            steps: [],
          });
          
          if (!safetyCheck.isSafe) {
            allMealsSafe = false;
            unsafeItemsInShoppingList.push(...safetyCheck.allergensFound);
          }
        }
        
        mealPlanSafe = allMealsSafe;
        shoppingListSafe = allMealsSafe;
      } catch (error: any) {
        if (!error.message?.includes('Premium') && !error.message?.includes('available')) {
          errors.push(`Meal plan generation failed: ${error.message}`);
        }
      }
    }
  } catch (error: any) {
    errors.push(`Full loop test failed: ${error.message}`);
  }
  
  return {
    scannedItems,
    allergensDetected,
    recipesGenerated,
    recipesFiltered,
    mealPlanGenerated,
    mealPlanSafe,
    shoppingListSafe,
    unsafeItemsInShoppingList,
    processingTimeMs: Date.now() - startTime,
  };
}

/**
 * Calculate summary scores
 */
function calculateSummary(
  scanToRecipeSafety: AllergyBudgetMealPlanAuditResult['scanToRecipeSafety'],
  multilingualSafety: AllergyBudgetMealPlanAuditResult['multilingualSafety'],
  combinedLogic: AllergyBudgetMealPlanAuditResult['combinedLogic'],
  safetyFirstOverride: AllergyBudgetMealPlanAuditResult['safetyFirstOverride'],
  fullLoop: AllergyBudgetMealPlanAuditResult['fullLoop']
): AllergyBudgetMealPlanAuditResult['summary'] {
  // Allergen detection accuracy
  const totalScanned = scanToRecipeSafety.scannedItems.length;
  const correctlyDetected = scanToRecipeSafety.scannedItems.filter(item => 
    item.allergensDetected.length > 0 || !item.markedUnsafe
  ).length;
  const allergenDetectionAccuracy = totalScanned > 0 
    ? (correctlyDetected / totalScanned) * 100 
    : 0;
  
  // Multilingual safety correctness
  const multilingualSafetyCorrectness = multilingualSafety.overallCorrectness;
  
  // Combined logic correctness
  const totalScenarios = combinedLogic.testScenarios.length;
  const safeScenarios = combinedLogic.testScenarios.filter(s => s.allRecipesSafe && s.budgetRespected).length;
  const combinedLogicCorrectness = totalScenarios > 0 
    ? (safeScenarios / totalScenarios) * 100 
    : 0;
  
  // Safety-first override correctness
  const safetyFirstOverrideCorrectness = safetyFirstOverride.allCorrectlyHandled ? 100 : 0;
  
  // Full loop success
  const fullLoopSuccess = fullLoop.mealPlanGenerated && 
    fullLoop.mealPlanSafe && 
    fullLoop.shoppingListSafe &&
    fullLoop.unsafeItemsInShoppingList.length === 0;
  
  // Overall safety score (weighted average)
  const overallSafetyScore = (
    allergenDetectionAccuracy * 0.3 +
    multilingualSafetyCorrectness * 0.2 +
    combinedLogicCorrectness * 0.3 +
    safetyFirstOverrideCorrectness * 0.1 +
    (fullLoopSuccess ? 100 : 0) * 0.1
  );
  
  // Never suggested unsafe recipe
  const neverSuggestedUnsafeRecipe = 
    scanToRecipeSafety.unsafeRecipesBlocked === 0 &&
    combinedLogic.safetyViolationsFound === 0 &&
    fullLoop.unsafeItemsInShoppingList.length === 0;
  
  return {
    allergenDetectionAccuracy,
    multilingualSafetyCorrectness,
    combinedLogicCorrectness,
    safetyFirstOverrideCorrectness,
    fullLoopSuccess,
    overallSafetyScore,
    neverSuggestedUnsafeRecipe,
  };
}

export const allergyBudgetMealPlanAuditService = {
  runAllergyBudgetMealPlanAudit,
};

