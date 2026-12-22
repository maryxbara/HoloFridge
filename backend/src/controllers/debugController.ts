/**
 * Debug Controller
 * Provides debugging endpoints for system diagnostics
 */

import { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { runFullLoopAudit, FullLoopAuditResult } from '../services/holoLoopAuditService.js';
import { getUserTier } from '../utils/userTier.js';
import { supabase } from '../config/supabase.js';
import { runRecipeSearchAudit } from '../services/recipeSearchAuditService.js';
import { runSearchEngineAudit } from '../services/searchEngineAuditService.js';
import { recipeService, RecipePreferences } from '../services/recipeService.js';
import { budgetAIService, type BudgetRecipeRequest, type BudgetMealPlanRequest } from '../services/budgetAIService.js';
import { detectBudgetRequest } from '../services/budgetDetectionService.js';
import { detectLanguage, SupportedLanguageCode, SUPPORTED_LANGUAGES } from '../utils/languageDetection.js';
import { getUnitLocalizationProfile } from '../utils/unitLocalization.js';
import { mealPlanService } from '../services/mealPlanService.js';
import { realtimeVoiceService } from '../services/realtimeVoiceService.js';
import { cookModeService } from '../services/cookModeService.js';
import { runFullJourneyAudit } from '../services/fullJourneyAuditService.js';
import { getManualSearchStats } from '../services/manualSearchService.js';

export const debugController = {
  /**
   * GET /debug/full-loop
   * Run comprehensive end-to-end audit of the HOLO system loop
   */
  fullLoopAudit: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      // Run full loop audit
      const auditResult = await runFullLoopAudit(userId);

      // Format response
      const response = {
        success: auditResult.errors.length === 0,
        userTier: auditResult.userTier,
        modelUsed: auditResult.modelUsed,
        fallbackUsed: auditResult.fallbackUsed,
        
        // Inventory states
        initialInventory: auditResult.initialInventory,
        inventoryAfterSetup: auditResult.inventoryAfterSetup,
        inventoryAfterCooking: auditResult.inventoryAfterCooking,
        
        // Shopping list
        shoppingListItems: auditResult.shoppingListItems,
        
        // Recipes
        recipesGenerated: auditResult.recipesGenerated.map(r => ({
          id: r.id,
          title: r.title,
          ingredientsCount: r.ingredients.length,
          stepsCount: r.steps.length,
          aiProvider: r.ai_provider,
        })),
        
        // Meal plan
        mealPlanDays: auditResult.mealPlanDays,
        mealPlan: auditResult.mealPlan ? {
          id: auditResult.mealPlan.id,
          planType: auditResult.mealPlan.planType,
          mealsCount: auditResult.mealPlan.meals.length,
          totalBudget: auditResult.mealPlan.totalBudget,
        } : null,
        
        // Deduction events
        deductionEvents: auditResult.deductionEvents.map(e => ({
          success: e.success,
          matchedIngredients: e.matchedIngredients.length,
          shortagesDetected: e.shortagesDetected.length,
          leftoversCreated: e.leftoversCreated.length,
          expirationUpdated: e.expirationUpdated.length,
          modelUsed: e.modelUsed,
          fallbackUsed: e.fallbackUsed,
          errors: e.errors,
        })),
        
        // Expiration updates
        expirationUpdates: auditResult.expirationUpdates,
        
        // Step-by-step results
        steps: auditResult.steps,
        
        // Errors and warnings
        errors: auditResult.errors,
        warnings: auditResult.warnings,
        
        // Tier-specific checks
        tierChecks: auditResult.tierChecks,
        
        // Performance
        processingTimeMs: auditResult.processingTimeMs,
      };

      res.json(response);
    } catch (error: any) {
      console.error('Full loop audit error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to run full loop audit',
        error: error.stack,
      });
    }
  },

  /**
   * GET /debug/system-status
   * Get overall system status and health
   */
  systemStatus: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      // Check database connectivity
      let dbStatus = 'unknown';
      try {
        const { error } = await supabase.from('inventory_items').select('id').limit(1);
        dbStatus = error ? 'error' : 'connected';
      } catch (error) {
        dbStatus = 'error';
      }

      // Check AI service availability (basic check)
      const aiServices = {
        openai: !!process.env.OPENAI_API_KEY,
      };

      res.json({
        success: true,
        userTier,
        database: {
          status: dbStatus,
        },
        aiServices,
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get system status',
      });
    }
  },

  /**
   * GET /debug/search-ai
   * Debug endpoint for recipe search AI system
   * Returns comprehensive diagnostic information about ingredient → recipe search
   */
  searchAI: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { q } = req.query; // Optional query parameter for specific test
      
      // Run comprehensive audit
      const auditResult = await runRecipeSearchAudit(userId);
      
      // If specific query provided, also test it
      let queryTest: any = null;
      if (q && typeof q === 'string') {
        try {
          const userTier = await getUserTier(userId);
          const startTime = Date.now();
          
          // Get inventory if available
          let userInventory: string[] = [];
          if (userId) {
            const { data: inventory } = await supabase
              .from('inventory_items')
              .select('name')
              .eq('user_id', userId)
              .limit(50);
            if (inventory) {
              userInventory = inventory.map(item => item.name);
            }
          }
          
          const recipe = await recipeService.generateRecipeFromQueryWithTier(
            q,
            userInventory,
            userTier
          );
          
          const processingTime = Date.now() - startTime;
          
          queryTest = {
            query: q,
            recipe: {
              id: recipe.id,
              title: recipe.title,
              ingredientsCount: recipe.ingredients.length,
              stepsCount: recipe.steps.length,
              calories: recipe.calories,
              costPerServing: recipe.costPerServing,
              aiProvider: recipe.ai_provider,
            },
            processingTimeMs: processingTime,
            matchedInventoryItems: userInventory.filter(ing => 
              recipe.ingredients.some(rIng => 
                rIng.name.toLowerCase().includes(ing.toLowerCase()) ||
                ing.toLowerCase().includes(rIng.name.toLowerCase())
              )
            ),
          };
        } catch (error: any) {
          queryTest = {
            query: q,
            error: error.message,
          };
        }
      }
      
      res.json({
        success: auditResult.status !== 'fail',
        userTier: auditResult.userTier,
        modelUsed: auditResult.modelRouting.primaryModel,
        fallbackUsed: auditResult.modelRouting.fallbackModels,
        queryIngredients: q ? extractIngredientsFromQuery(q as string) : null,
        matchedInventoryItems: queryTest?.matchedInventoryItems || null,
        recipeCount: queryTest ? 1 : null,
        appliedFilters: null, // Would need to extract from query
        rankingEnabled: auditResult.userTier === 'premium',
        processingTimeMs: queryTest?.processingTimeMs || null,
        
        // Full audit results
        audit: {
          score: auditResult.score,
          status: auditResult.status,
          modelRouting: auditResult.modelRouting,
          tests: auditResult.tests,
          performance: auditResult.performance,
          issues: auditResult.issues,
          warnings: auditResult.warnings,
        },
        
        // Query-specific test (if provided)
        queryTest,
      });
    } catch (error: any) {
      console.error('Search AI debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get search AI debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/search-engine
   * Comprehensive search engine audit endpoint
   * Returns detailed diagnostic information about all search & discovery features
   */
  searchEngine: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { q, language } = req.query;
      
      // Run comprehensive search engine audit
      const auditResult = await runSearchEngineAudit(userId);
      
      // If specific query provided, also test it
      let queryTest: any = null;
      if (q && typeof q === 'string') {
        try {
          const userTier = await getUserTier(userId);
          const startTime = Date.now();
          
          // Get inventory if available
          let userInventory: string[] = [];
          if (userId) {
            const { data: inventory } = await supabase
              .from('inventory_items')
              .select('name')
              .eq('user_id', userId)
              .limit(50);
            if (inventory) {
              userInventory = inventory.map(item => item.name);
            }
          }
          
          // Detect language if provided
          const detectedLanguage = language 
            ? (language as SupportedLanguageCode)
            : detectLanguage(q) || 'en';
          
          const preferences: RecipePreferences = {
            language: detectedLanguage,
          };
          
          const recipe = await recipeService.generateRecipeFromQueryWithTier(
            q,
            userInventory,
            userTier,
            preferences
          );
          
          const processingTime = Date.now() - startTime;
          
          // Extract matched ingredients
          const matchedIngredients = userInventory.filter(ing =>
            recipe.ingredients.some(rIng =>
              rIng.name.toLowerCase().includes(ing.toLowerCase()) ||
              ing.toLowerCase().includes(rIng.name.toLowerCase())
            )
          );
          
          // Extract ranking factors
          const rankingFactors = {
            ingredientMatch: matchedIngredients.length / Math.max(userInventory.length, 1),
            nutritionFit: {
              calories: recipe.calories,
              protein: recipe.protein,
              carbs: recipe.carbs,
              fats: recipe.fats,
            },
            cookingTime: (recipe.prepTime || 0) + (recipe.cookTime || 0),
            cost: recipe.costPerServing,
          };
          
          queryTest = {
            query: q,
            language: detectedLanguage,
            matchedIngredients,
            recipesFound: 1,
            rankingFactors,
            nutritionFilterApplied: {
              calories: recipe.calories,
              protein: recipe.protein,
              carbs: recipe.carbs,
              fats: recipe.fats,
            },
            budgetFilterApplied: recipe.costPerServing <= 5 ? 'low' : recipe.costPerServing <= 10 ? 'medium' : 'premium',
            scanSourceUsed: null,
            processingTimeMs: processingTime,
            recipe: {
              id: recipe.id,
              title: recipe.title,
              ingredientsCount: recipe.ingredients.length,
              stepsCount: recipe.steps.length,
              calories: recipe.calories,
              costPerServing: recipe.costPerServing,
              aiProvider: recipe.ai_provider,
            },
          };
        } catch (error: any) {
          queryTest = {
            query: q,
            error: error.message,
          };
        }
      }
      
      res.json({
        query: q || null,
        language: queryTest?.language || null,
        matchedIngredients: queryTest?.matchedIngredients || null,
        recipesFound: queryTest?.recipesFound || null,
        rankingFactors: queryTest?.rankingFactors || null,
        nutritionFilterApplied: queryTest?.nutritionFilterApplied || null,
        budgetFilterApplied: queryTest?.budgetFilterApplied || null,
        scanSourceUsed: queryTest?.scanSourceUsed || null,
        processingTimeMs: queryTest?.processingTimeMs || null,
        
        // Full audit results
        audit: auditResult,
        
        // Query-specific test (if provided)
        queryTest,
      });
    } catch (error: any) {
      console.error('Search engine debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get search engine debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/allergy-ai
   * Debug endpoint for Advanced Allergies & Dietary Safety AI system
   * Returns comprehensive diagnostic information about allergen detection
   */
  allergyAI: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { ingredients } = req.query;
      
      // Parse ingredients from query or use test ingredients
      let testIngredients: string[] = [];
      if (ingredients && typeof ingredients === 'string') {
        testIngredients = ingredients.split(',').map(i => i.trim());
      } else {
        // Default test ingredients
        testIngredients = ['pasta', 'butter', 'garlic', 'parmesan'];
      }
      
      const { getAllergyAIDebugInfo } = await import('../services/allergyDetectionService.js');
      const debugInfo = await getAllergyAIDebugInfo(userId, testIngredients);
      
      // Also test with different scenarios
      const testScenarios = [
        {
          name: 'Basic Dairy Detection',
          ingredients: ['pasta', 'butter', 'garlic', 'parmesan'],
          expectedAllergens: ['dairy', 'milk'],
        },
        {
          name: 'Multi-Allergen Test',
          ingredients: ['flour', 'almond milk', 'soy sauce', 'eggs', 'butter'],
          expectedAllergens: ['gluten', 'nuts', 'soy', 'eggs', 'dairy'],
        },
        {
          name: 'Hidden Allergen Test',
          ingredients: ['chicken', 'worcestershire sauce', 'mayonnaise', 'breadcrumbs'],
          expectedAllergens: ['fish', 'eggs', 'gluten'],
        },
      ];
      
      const scenarioResults = await Promise.all(
        testScenarios.map(async (scenario) => {
          try {
            const result = await getAllergyAIDebugInfo(userId, scenario.ingredients);
            return {
              scenario: scenario.name,
              ingredients: scenario.ingredients,
              expectedAllergens: scenario.expectedAllergens,
              detectedAllergens: result.allergensDetected,
              hiddenAllergens: result.hiddenAllergens,
              crossReactivityDetected: result.crossReactivityDetected,
              safeAlternatives: result.safeAlternatives,
              processingTimeMs: result.processingTimeMs,
              match: scenario.expectedAllergens.every(exp => 
                result.allergensDetected.some(det => 
                  det.toLowerCase().includes(exp.toLowerCase()) || 
                  exp.toLowerCase().includes(det.toLowerCase())
                )
              ),
            };
          } catch (error: any) {
            return {
              scenario: scenario.name,
              error: error.message,
            };
          }
        })
      );
      
      res.json({
        success: true,
        ...debugInfo,
        testIngredients,
        scenarioResults,
        tierCapabilities: {
          guest: {
            allergenDetection: 'basic text guidance only',
            hiddenAllergenDetection: false,
            crossReactivityDetection: false,
            recipeRewriting: false,
            advancedSafetyValidation: false,
            model: 'Groq Llama 3.1',
          },
          free: {
            allergenDetection: 'explicit allergens only',
            hiddenAllergenDetection: 'partial',
            crossReactivityDetection: false,
            recipeRewriting: 'simple substitutes only',
            advancedSafetyValidation: false,
            model: 'GPT-4o-mini or Gemini Flash',
            fallback: 'Groq 70B',
          },
          premium: {
            allergenDetection: 'advanced with hidden sources',
            hiddenAllergenDetection: true,
            crossReactivityDetection: true,
            recipeRewriting: true,
            advancedSafetyValidation: true,
            model: 'GPT-4o',
            fallback: 'GPT-4o-mini',
          },
        },
      });
    } catch (error: any) {
      console.error('Allergy AI debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get allergy AI debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/allergy-budget-mealplan
   * Comprehensive audit of allergy safety + budget + meal plan combined logic
   * Ensures HOLO never suggests unsafe recipes
   */
  allergyBudgetMealPlan: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      
      const { runAllergyBudgetMealPlanAudit } = await import('../services/allergyBudgetMealPlanAuditService.js');
      
      const auditResult = await runAllergyBudgetMealPlanAudit(userId);
      
      res.json({
        success: auditResult.success,
        userTier: auditResult.userTier,
        timestamp: auditResult.timestamp,
        
        // User allergy profile
        userAllergyProfile: auditResult.userAllergyProfile,
        
        // Scan → Allergen Detection → Recipe Safety
        scanToRecipeSafety: auditResult.scanToRecipeSafety,
        
        // Multi-language Allergy Safety
        multilingualSafety: auditResult.multilingualSafety,
        
        // Combined Allergy + Budget + Meal Plan
        combinedLogic: auditResult.combinedLogic,
        
        // Safety-First Override
        safetyFirstOverride: auditResult.safetyFirstOverride,
        
        // Full Loop Test
        fullLoop: auditResult.fullLoop,
        
        // Summary
        summary: auditResult.summary,
        
        // Processing info
        processingTimeMs: auditResult.processingTimeMs,
        errors: auditResult.errors,
        warnings: auditResult.warnings,
      });
    } catch (error: any) {
      console.error('Allergy budget meal plan audit error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to run allergy budget meal plan audit',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/budget-cooking
   * Debug endpoint for Budget Cooking AI system
   * Returns comprehensive diagnostic information about budget cooking features
   */
  budgetCooking: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { query, budget, days, people } = req.query;
      
      // Test budget detection
      const testQueries = [
        'Give me a very cheap dinner under €2',
        'I have potatoes, rice, eggs, and cabbage. Make the cheapest possible meals',
        'Feed 2 people for €5 today',
        'How much does each ingredient cost in this low-budget pasta?',
        'Give me cheaper alternatives for salmon poke bowl',
        'Create a 3-day low-budget meal plan for €12 total',
      ];
      
      const detectionTests = testQueries.map(q => ({
        query: q,
        detection: detectBudgetRequest(q),
      }));
      
      // Test actual budget recipe generation if query provided
      let recipeTest: any = null;
      let mealPlanTest: any = null;
      let costBreakdownTest: any = null;
      let substitutionTest: any = null;
      
      const startTime = Date.now();
      let modelUsed = 'none';
      let fallbackUsed: string | null = null;
      let totalCost = 0;
      let substitutionsApplied = 0;
      let inventoryUsed: string[] = [];
      let savingsAmount = 0;
      
      // Get inventory if available
      if (userId) {
        const { data: inventory } = await supabase
          .from('inventory_items')
          .select('name')
          .eq('user_id', userId)
          .limit(20);
        if (inventory) {
          inventoryUsed = inventory.map(item => item.name);
        }
      }
      
      // Test recipe generation
      if (query && typeof query === 'string') {
        try {
          const budgetDetection = detectBudgetRequest(query);
          const budgetRequest: BudgetRecipeRequest = {
            query,
            budget: budget ? parseFloat(budget as string) : budgetDetection.budgetAmount,
            currency: budgetDetection.currency,
            people: people ? parseInt(people as string, 10) : budgetDetection.people,
            mealType: budgetDetection.mealType,
            ingredients: inventoryUsed.length > 0 ? inventoryUsed : undefined,
            requiresCostBreakdown: budgetDetection.requiresCostBreakdown,
            requiresSubstitutions: budgetDetection.requiresSubstitutions,
            requiresInventoryOptimization: budgetDetection.requiresInventoryOptimization,
          };
          
          const recipeResult = await budgetAIService.generateBudgetRecipe(userId, budgetRequest);
          totalCost = recipeResult.recipe.totalCost;
          substitutionsApplied = recipeResult.substitutionsApplied?.length || 0;
          
          if (recipeResult.costBreakdown) {
            savingsAmount = recipeResult.costBreakdown.optimizations.length;
          }
          
          recipeTest = {
            query,
            detection: budgetDetection,
            recipe: {
              title: recipeResult.recipe.title,
              costPerServing: recipeResult.recipe.costPerServing,
              totalCost: recipeResult.recipe.totalCost,
              ingredientsCount: recipeResult.recipe.ingredients.length,
              stepsCount: recipeResult.recipe.steps.length,
              hasCostBreakdown: !!recipeResult.costBreakdown,
              substitutionsCount: substitutionsApplied,
              budgetStatus: recipeResult.budgetStatus,
              budgetRemaining: recipeResult.budgetRemaining,
              budgetExceeded: recipeResult.budgetExceeded,
            },
            optimizationNotes: recipeResult.optimizationNotes,
          };
        } catch (error: any) {
          recipeTest = {
            query,
            error: error.message,
            requiresPremium: error.message?.includes('Premium') || error.message?.includes('premium'),
          };
        }
      }
      
      // Test meal plan generation
      if (days && typeof days === 'string') {
        try {
          const mealPlanRequest: BudgetMealPlanRequest = {
            days: parseInt(days, 10),
            budget: budget ? parseFloat(budget as string) : 12,
            currency: 'EUR',
          };
          
          const mealPlanResult = await budgetAIService.generateBudgetMealPlan(userId, mealPlanRequest);
          totalCost = mealPlanResult.totalCost;
          substitutionsApplied = mealPlanResult.substitutionsApplied.length;
          
          mealPlanTest = {
            days: mealPlanRequest.days,
            budget: mealPlanRequest.budget,
            totalCost: mealPlanResult.totalCost,
            overBudget: mealPlanResult.overBudget,
            mealsCount: mealPlanResult.meals.length,
            shoppingListItems: mealPlanResult.shoppingList.length,
            substitutionsCount: substitutionsApplied,
            optimizationNotes: mealPlanResult.optimizationNotes,
          };
        } catch (error: any) {
          mealPlanTest = {
            days,
            budget,
            error: error.message,
            requiresPremium: error.message?.includes('Premium') || error.message?.includes('premium'),
          };
        }
      }
      
      // Test cost breakdown
      if (query && typeof query === 'string' && userTier === 'premium') {
        try {
          const ingredients = [
            { name: 'pasta', quantity: 120, unit: 'g' },
            { name: 'garlic', quantity: 1, unit: 'clove' },
            { name: 'oil', quantity: 10, unit: 'ml' },
          ];
          
          const breakdown = await budgetAIService.generateCostBreakdown(userId, 'Low-budget pasta', ingredients);
          costBreakdownTest = {
            recipe: 'Low-budget pasta',
            ingredients: breakdown.ingredients,
            totalCost: breakdown.totalCost,
            optimizations: breakdown.optimizations,
          };
        } catch (error: any) {
          costBreakdownTest = {
            error: error.message,
          };
        }
      }
      
      // Test substitutions
      if (query && typeof query === 'string') {
        try {
          const substitutions = await budgetAIService.generateSubstitutions(userId, 'salmon', 'poke bowl');
          substitutionTest = {
            original: 'salmon',
            context: 'poke bowl',
            substitutions: substitutions.map(sub => ({
              replacement: sub.replacement,
              savings: sub.savings,
              reason: sub.reason,
            })),
          };
        } catch (error: any) {
          substitutionTest = {
            error: error.message,
          };
        }
      }
      
      const processingTimeMs = Date.now() - startTime;
      
      res.json({
        success: true,
        userTier,
        modelUsed,
        fallbackUsed,
        totalCost,
        costBreakdown: costBreakdownTest,
        substitutionsApplied,
        inventoryUsed,
        savingsAmount,
        processingTimeMs,
        
        // Detection tests
        detectionTests,
        
        // Actual tests
        recipeTest,
        mealPlanTest,
        substitutionTest,
        
        // Tier capabilities
        tierCapabilities: {
          guest: {
            budgetFeatures: false,
            costBreakdown: false,
            substitutions: 'basic text only',
            mealPlans: false,
          },
          free: {
            budgetFeatures: true,
            costBreakdown: false,
            substitutions: 'basic with approximate savings',
            mealPlans: '1-day max with rough estimates',
          },
          premium: {
            budgetFeatures: true,
            costBreakdown: true,
            substitutions: 'detailed with exact savings',
            mealPlans: 'multi-day with exact costs',
          },
        },
        
        // Model routing
        modelRouting: {
          guest: {
            primary: 'none',
            fallback: [],
            note: 'No budget AI features',
          },
          free: {
            primary: 'gpt-4o-mini',
            fallback: ['gemini-flash', 'groq-llama-70b'],
            note: 'Limited financial features',
          },
          premium: {
            primary: 'gpt-4o-mini',
            fallback: [],
            note: 'Full financial features',
          },
        },
      });
    } catch (error: any) {
      console.error('Budget cooking debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get budget cooking debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/multilingual-content
   * Debug endpoint for multilingual content generation (recipes, shopping lists, meal plans)
   * Returns comprehensive diagnostic information about language handling
   */
  multilingualContent: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { 
        language, 
        contentType, 
        query 
      } = req.query;
      
      const requestedLanguage = (language as SupportedLanguageCode) || 'en';
      const contentTypeParam = (contentType as 'recipe' | 'shopping_list' | 'meal_plan') || 'recipe';
      const testQuery = (query as string) || (contentTypeParam === 'recipe' 
        ? 'Create a simple chicken and rice recipe with vegetables'
        : contentTypeParam === 'shopping_list'
        ? 'Generate a shopping list for this recipe'
        : 'Create a 3-day meal plan with breakfast, lunch, and dinner, around 1800 kcal per day');
      
      const startTime = Date.now();
      let effectiveLanguageUsed: SupportedLanguageCode = requestedLanguage;
      let modelUsed = 'unknown';
      let fallbackUsed: string | null = null;
      let processingTimeMs = 0;
      
      // Detect language from query if not explicitly provided
      if (!language) {
        effectiveLanguageUsed = detectLanguage(testQuery) || 'en';
      }
      
      const unitProfile = getUnitLocalizationProfile(effectiveLanguageUsed);
      
      // Test content generation based on type
      let generatedContent: any = null;
      let contentError: string | null = null;
      
      try {
        if (contentTypeParam === 'recipe') {
          // Test recipe generation
          const recipe = await recipeService.generateRecipeFromQueryWithTier(
            testQuery,
            [],
            userTier,
            { language: effectiveLanguageUsed }
          );
          
          generatedContent = {
            title: recipe.title,
            description: recipe.description,
            ingredients: recipe.ingredients.map(ing => ({
              name: ing.name,
              quantity: ing.quantity,
              unit: ing.unit,
            })),
            steps: recipe.steps.map(step => step.description),
            languageDetected: detectLanguage(recipe.title + ' ' + recipe.description),
          };
          
          modelUsed = recipe.ai_provider || 'unknown';
        } else if (contentTypeParam === 'shopping_list') {
          // Test shopping list generation (would need to be implemented)
          // For now, return mock data
          generatedContent = {
            items: [
              { name: 'Chicken', quantity: 500, unit: 'g', category: 'Meat' },
              { name: 'Rice', quantity: 200, unit: 'g', category: 'Grains' },
            ],
            note: 'Shopping list generation from recipe needs implementation',
          };
        } else if (contentTypeParam === 'meal_plan') {
          // Test meal plan generation
          if (!userId) {
            throw new Error('User ID required for meal plan generation');
          }
          
          const mealPlan = await mealPlanService.generateMealPlan(userId, {
            planType: 'weekly',
            startDate: new Date().toISOString().split('T')[0],
            servings: 2,
          });
          
          generatedContent = {
            planType: mealPlan.planType,
            meals: mealPlan.meals.map(meal => ({
              date: meal.date,
              mealType: meal.mealType,
              recipeTitle: meal.recipeTitle,
            })),
            totalBudget: mealPlan.totalBudget,
          };
        }
        
        processingTimeMs = Date.now() - startTime;
      } catch (error: any) {
        contentError = error.message;
        processingTimeMs = Date.now() - startTime;
      }
      
      // Check for language consistency
      let languageConsistency: any = {
        requested: requestedLanguage,
        effective: effectiveLanguageUsed,
        matches: requestedLanguage === effectiveLanguageUsed,
      };
      
      if (generatedContent) {
        // Detect language in generated content
        const contentText = JSON.stringify(generatedContent);
        const detectedInContent = detectLanguage(contentText);
        languageConsistency.detectedInContent = detectedInContent;
        languageConsistency.contentMatches = detectedInContent === effectiveLanguageUsed;
      }
      
      res.json({
        success: !contentError,
        requestedLanguage,
        effectiveLanguageUsed,
        contentType: contentTypeParam,
        modelUsed,
        fallbackUsed,
        unitLocalizationProfile: {
          decimalSeparator: unitProfile.decimalSeparator,
          thousandsSeparator: unitProfile.thousandsSeparator,
          sampleFormat: unitProfile.formatNumber(1.5, 1),
          sampleTime: unitProfile.formatTime(75),
          sampleTemperature: unitProfile.formatTemperature(180),
        },
        formattingProfile: {
          numberExample: unitProfile.formatNumber(1234.56, 2),
          timeExample: unitProfile.formatTime(90),
          temperatureExample: unitProfile.formatTemperature(200),
        },
        languageConsistency,
        generatedContent,
        error: contentError,
        processingTimeMs,
        testQuery,
        supportedLanguages: Object.keys(SUPPORTED_LANGUAGES),
      });
    } catch (error: any) {
      console.error('Multilingual content debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get multilingual content debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/budget-mealplan-loop
   * Comprehensive audit of budget + meal plan + inventory interactions
   * Returns full diagnostic information about the budget-aware meal planning system
   */
  budgetMealPlanLoop: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { 
        weeklyBudget, 
        currency, 
        householdSize,
        testExtremeBudgets,
        testBatchDeduction 
      } = req.query;
      
      const { runBudgetMealPlanInventoryAudit } = await import('../services/budgetMealPlanInventoryAuditService.js');
      
      const auditResult = await runBudgetMealPlanInventoryAudit(userId, {
        weeklyBudget: weeklyBudget ? parseFloat(weeklyBudget as string) : undefined,
        currency: (currency as string) || undefined,
        householdSize: householdSize ? parseInt(householdSize as string, 10) : undefined,
        testExtremeBudgets: testExtremeBudgets !== 'false',
        testBatchDeduction: testBatchDeduction !== 'false',
      });
      
      res.json({
        success: auditResult.success,
        userTier: auditResult.userTier,
        timestamp: auditResult.timestamp,
        
        // Budget settings
        weeklyBudget: auditResult.weeklyBudget,
        currency: auditResult.currency,
        householdSize: auditResult.householdSize,
        
        // Meal plan generation
        mealPlanGenerated: auditResult.mealPlanGenerated,
        mealPlanId: auditResult.mealPlanId,
        plannedCost: auditResult.plannedCost,
        budgetLimit: auditResult.budgetLimit,
        overBudget: auditResult.overBudget,
        budgetExceededBy: auditResult.budgetExceededBy,
        budgetRemaining: auditResult.budgetRemaining,
        mealsCount: auditResult.mealsCount,
        
        // Shopping list
        shoppingListGenerated: auditResult.shoppingListGenerated,
        shoppingListItems: auditResult.shoppingListItems,
        shoppingListTotalCost: auditResult.shoppingListTotalCost,
        
        // Inventory usage
        inventoryUsed: auditResult.inventoryUsed,
        inventorySavings: auditResult.inventorySavings,
        
        // Dynamic budget adjustments
        budgetAdjustments: auditResult.budgetAdjustments,
        
        // Batch auto-deduction
        batchDeductions: auditResult.batchDeductions.map(bd => ({
          recipesCooked: bd.recipesCooked,
          totalIngredientsDeducted: bd.totalIngredientsDeducted,
          leftoversCreated: bd.leftoversCreated,
          shortagesDetected: bd.shortagesDetected,
          deductionSuccess: bd.deductionResult.success,
          matchedIngredients: bd.deductionResult.matchedIngredients.length,
        })),
        
        // Extreme budget scenarios
        extremeBudgetTests: auditResult.extremeBudgetTests,
        
        // Use-what-you-have optimization
        useWhatYouHaveTests: auditResult.useWhatYouHaveTests,
        
        // Synergy evaluation
        synergyEvaluation: auditResult.synergyEvaluation,
        
        // Performance
        processingTimeMs: auditResult.processingTimeMs,
        errors: auditResult.errors,
        warnings: auditResult.warnings,
      });
    } catch (error: any) {
      console.error('Budget meal plan loop audit error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to run budget meal plan loop audit',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/realtime-voice-cook
   * Debug endpoint for realtime voice + cook mode system
   */
  realtimeVoiceCook: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { sessionId } = req.query;

      // Get session status if sessionId provided
      let sessionStatus = null;
      let cookModeStatus = null;

      if (sessionId && typeof sessionId === 'string') {
        sessionStatus = realtimeVoiceService.getSessionStatus(sessionId);
        const cookMode = cookModeService.getCookMode(sessionId);
        if (cookMode) {
          cookModeStatus = {
            sessionId: cookMode.sessionId,
            recipeTitle: cookMode.recipe.title,
            currentStepIndex: cookMode.currentStepIndex,
            totalSteps: cookMode.recipe.steps.length,
            isActive: cookMode.isActive,
            voiceEnabled: cookMode.voiceEnabled,
            handsFreeMode: cookMode.handsFreeMode,
            startedAt: cookMode.startedAt.toISOString(),
            pausedAt: cookMode.pausedAt?.toISOString(),
            completedSteps: cookMode.completedSteps,
          };
        }
      }

      const response = {
        success: true,
        data: {
          voiceEngine: realtimeVoiceService.isRealtimeAvailable() ? 'openai_realtime' : 'none',
          realtimeEnabled: realtimeVoiceService.isRealtimeAvailable(),
          openaiConfigured: !!process.env.OPENAI_API_KEY,
          userTier,
          userId: userId || 'guest',
          sessionStatus,
          cookModeStatus,
          activeTimers: sessionStatus?.activeTimers || [],
          currentStep: sessionStatus?.currentStep || cookModeStatus?.currentStepIndex || null,
          isSpeaking: sessionStatus?.isSpeaking || false,
          isListening: sessionStatus?.isListening || false,
          avatarState: sessionStatus?.avatarState || 'idle',
          latencyMs: sessionStatus?.latencyMs || 0,
          errors: sessionStatus?.errors || [],
          timestamp: new Date().toISOString(),
        },
      };

      res.json(response);
    } catch (error: any) {
      console.error('Realtime voice cook debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get realtime voice cook debug info',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/full-journey
   * Comprehensive end-to-end audit of the complete HOLO user journey
   * Tests: onboarding → scan → meal plan → shopping → cooking → auto-deduction → voice → premium
   */
  fullJourney: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);

      // Run full journey audit
      const auditResult = await runFullJourneyAudit(userId);

      // Format response
      const response = {
        success: auditResult.success,
        userTier: auditResult.userTier,
        
        // Onboarding
        onboardingCompleted: auditResult.onboardingCompleted,
        language: auditResult.language,
        dietProfile: auditResult.dietProfile,
        
        // Inventory
        inventoryItems: auditResult.inventoryItems,
        inventoryItemsByLocation: auditResult.inventoryItemsByLocation,
        inventoryItemsByCategory: auditResult.inventoryItemsByCategory,
        
        // Meal Planning
        mealPlanDays: auditResult.mealPlanDays,
        mealPlanGenerated: auditResult.mealPlanGenerated,
        mealPlanId: auditResult.mealPlanId,
        mealPlanTotalBudget: auditResult.mealPlanTotalBudget,
        mealPlanMealsCount: auditResult.mealPlanMealsCount,
        
        // Shopping
        shoppingListItems: auditResult.shoppingListItems,
        shoppingListGenerated: auditResult.shoppingListGenerated,
        
        // Cooking & Auto-Deduction
        recipesCooked: auditResult.recipesCooked,
        deductionsPerformed: auditResult.deductionsPerformed,
        deductionResults: auditResult.deductionResults,
        
        // Voice Mode
        voiceModeUsed: auditResult.voiceModeUsed,
        voiceModeAvailable: auditResult.voiceModeAvailable,
        
        // Premium Features
        premiumFeaturesUsed: auditResult.premiumFeaturesUsed,
        
        // Data Consistency
        dataConsistencyChecks: auditResult.dataConsistencyChecks,
        
        // Safety
        safetyWarnings: auditResult.safetyWarnings,
        safetyChecks: auditResult.safetyChecks,
        
        // Performance
        processingTimeMs: auditResult.processingTimeMs,
        
        // Errors & Warnings
        errors: auditResult.errors,
        warnings: auditResult.warnings,
        
        // Step-by-step results
        steps: auditResult.steps,
      };

      res.json(response);
    } catch (error: any) {
      console.error('Full journey audit error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to run full journey audit',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },

  /**
   * GET /debug/manual-search?q={query}&lang={lang}
   * Debug endpoint for manual recipe search
   * Returns search statistics and performance metrics
   */
  manualSearch: async (req: AuthRequest, res: Response) => {
    try {
      const { q, lang } = req.query;

      if (!q || typeof q !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Query parameter "q" is required',
        });
      }

      const stats = await getManualSearchStats(q, lang as string | undefined);

      res.json({
        success: true,
        ...stats,
      });
    } catch (error: any) {
      console.error('Manual search debug error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to run manual search debug',
        error: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
    }
  },
};

// Helper function to extract ingredients from query
function extractIngredientsFromQuery(query: string): string[] {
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
  
  if (query.includes(',')) {
    const parts = query.split(',').map(p => p.trim());
    found.push(...parts.filter(p => p.length > 2 && p.length < 30));
  }
  
  return [...new Set(found)];
}
