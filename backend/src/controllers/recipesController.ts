/**
 * Recipes Controller
 * Handles recipe generation and retrieval
 */

import { Response } from 'express';
import { createHash } from 'crypto';
import { recipeService, Recipe } from '../services/recipeService.js';
import { supabase } from '../config/supabase.js';
import { libraryDietFilter } from '../utils/dietFilter.js';
import { firstAllergenConflict, profileAllergens, recipeIngredientNames } from '../utils/allergenFilter.js';
import { logger } from '../utils/logger.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { manualSearchRecipes } from '../services/manualSearchService.js';
import { resolveLanguage } from './scanLang.js';
import { cacheGet, cacheSet } from '../services/cacheService.js';
import { isSupportedLanguage, SupportedLanguageCode, normalizeRecipeLanguageCode, translationLangMatches } from '../utils/languageDetection.js';
import { withOwnTokenAllowance } from '../utils/aiUsageContext.js';
import { isInLanguage } from '../utils/multilingualTestHelpers.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import {
  recipeTextBlob,
  recipeTextIsInLanguage,
  recipeTranslationFailed,
  type LocalizableRecipeText,
} from '../utils/recipeTextLanguage.js';
import {
  generateHoloRecipeImage,
  regenerateRecipeImage,
  getExistingRecipeImage,
  isHoloImageGenerationAvailable,
  getImageGenerationProviderInfo,
} from '../services/holoImageService.js';
import { recipeSuggestionsService } from '../services/recipeSuggestionsService.js';
// NOTE: AI translation removed for library recipes - only use pre-saved translations
// Custom recipe translation still uses AI (getOrGenerateTranslation with caching)
import { recipeLibraryService, libraryNutritionFields } from '../services/recipeLibraryService.js';
import { recipeTranslationService } from '../services/recipeTranslationService.js';
import { getPrimaryRecipeImage } from '../services/localRecipePhotosService.js';
import { calculateCostFromIngredients } from '../services/costCalculationService.js';
import { applyRecipePatch, type RecipeDiff } from '../services/recipePatchService.js';
import { enqueueImageJob } from '../jobs/imageProcessingJob.js';
import {
  getProductKey as getCatalogProductKey,
  translateProductName,
} from '../utils/productNameTranslation.js';

type CustomRecipeTranslation = {
  title?: string;
  description?: string | null;
  ingredients?: any[];
  steps?: any[];
  tags?: string[];
};

/**
 * Persist a custom-recipe translation onto the row's `translations` JSONB cache,
 * keyed by app language code (e.g. "ua"). Custom recipes can't reuse the shared
 * `recipe_translations` table because its foreign key targets the library
 * `recipes` table, so we cache the translation on the custom recipe row itself.
 */
async function persistCustomRecipeTranslation(
  recipeId: string,
  existingTranslations: Record<string, any> | null | undefined,
  langCode: string,
  translation: CustomRecipeTranslation,
): Promise<void> {
  try {
    const merged = {
      ...(existingTranslations || {}),
      [langCode]: {
        title: translation.title,
        description: translation.description ?? null,
        ingredients: translation.ingredients,
        steps: translation.steps,
        tags: translation.tags,
      },
    };
    const { error } = await supabase
      .from('user_custom_recipes')
      .update({ translations: merged })
      .eq('id', recipeId);
    if (error) {
      console.error(`[CUSTOM RECIPE] Failed to cache translation for ${recipeId}:`, error);
    }
  } catch (e) {
    console.error(`[CUSTOM RECIPE] Failed to cache translation for ${recipeId}:`, e);
  }
}

/** How many stored recipes one localize request may carry (a plan day, plus room). */
const MAX_LOCALIZE_RECIPES = 12;
const MAX_LOCALIZE_INGREDIENTS = 60;
const MAX_LOCALIZE_STEPS = 40;
/**
 * A stored recipe's text never changes, so its translation stays valid for as
 * long as we care to keep it. A week bounds the model calls for a family
 * cooking together to roughly one per recipe.
 */
const LOCALIZE_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Where a recipe's text in one language is kept, keyed by the text itself, so a
 * family reading the same plan shares one translation and an id that belongs to
 * no table is no different from any other.
 */
function localizeCacheKey(language: string, content: LocalizableRecipeText): string {
  const fingerprint = createHash('sha1')
    .update(
      JSON.stringify([
        content.title,
        content.description,
        content.ingredients.map((i) => i.name),
        content.steps.map((s) => s.description),
      ]),
    )
    .digest('hex');
  return `recipe-l10n:${language}:${fingerprint}`;
}

/**
 * A library recipe's stored text in `language`, or null when the text is not a
 * library recipe. Every library recipe is translated into every app language,
 * so it never needs the model, whichever language the plan stored it in — and
 * word-based detection reads some Danish, Finnish, Portuguese and Dutch
 * translations as another language. The title finds the row in any language;
 * the first step (or the description, when there are no steps) has to match
 * too, so a typed recipe that only shares a title still gets translated.
 */
async function storedLibraryText(content: LocalizableRecipeText, language: SupportedLanguageCode): Promise<LocalizableRecipeText | null> {
  if (!content.title) return null;
  const code = normalizeRecipeLanguageCode(language);
  const codes = code === 'uk' ? ['uk', 'ua'] : [code];
  const { data, error } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id, language_code, description, steps')
    .eq('title', content.title)
    .limit(20);
  if (error || !data) return null;
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const stepText = (step: any) => text(typeof step === 'string' ? step : step?.description);
  const firstStep = (steps: unknown) => stepText(Array.isArray(steps) ? steps[0] : undefined);
  const matches = data.filter((row: any) =>
    content.steps.length > 0
      ? firstStep(row.steps) === text(content.steps[0].description)
      : text(row.description) === text(content.description),
  );
  if (matches.some((row: any) => codes.includes(row.language_code))) return content;
  const recipeId = matches[0]?.recipe_id;
  if (!recipeId) return null;

  const { data: rows } = await supabase
    .from('recipes_core_translations')
    .select('title, description, ingredients, steps')
    .eq('recipe_id', recipeId)
    .in('language_code', codes)
    .limit(1);
  const row: any = rows?.[0];
  if (!text(row?.title)) return null;
  return mergeTranslatedText(content, {
    title: row.title,
    description: row.description,
    ingredients: (Array.isArray(row.ingredients) ? row.ingredients : []).map((i: any) => ({ name: typeof i === 'string' ? i : i?.name })),
    steps: (Array.isArray(row.steps) ? row.steps : []).map((s: any) => ({ description: stepText(s) })),
  });
}

function trimmedString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength).trim() : '';
}

/** Read a client-supplied recipe into the shape the translator takes, size-capped. */
function readLocalizableRecipe(raw: any): LocalizableRecipeText | null {
  const title = trimmedString(raw?.title, 300);
  const ingredients = (Array.isArray(raw?.ingredients) ? raw.ingredients : [])
    .slice(0, MAX_LOCALIZE_INGREDIENTS)
    .map((ing: any) => ({
      name: trimmedString(ing?.name, 200),
      quantity: Number(ing?.quantity) || 0,
      unit: trimmedString(ing?.unit, 32),
    }))
    .filter((ing: { name: string }) => ing.name.length > 0);
  const steps = (Array.isArray(raw?.steps) ? raw.steps : [])
    .slice(0, MAX_LOCALIZE_STEPS)
    .map((step: any, idx: number) => ({
      number: Number(step?.number) || idx + 1,
      description: trimmedString(step?.description, 1500),
    }))
    .filter((step: { description: string }) => step.description.length > 0);

  if (!title && ingredients.length === 0 && steps.length === 0) return null;
  return { title, description: trimmedString(raw?.description, 1000) || null, ingredients, steps };
}

/**
 * Put the model's words into the recipe the caller sent, and nothing else.
 *
 * Only the strings a reader reads are taken from the translation; quantities,
 * units and step numbers stay exactly as they were stored, because a translator
 * that rounds "1/2" or renumbers a step has changed the recipe rather than
 * translated it. A list that came back a different length is not trusted at all
 * — a dropped step is worse than an untranslated one.
 */
function mergeTranslatedText(
  original: LocalizableRecipeText,
  translated: Partial<Record<keyof LocalizableRecipeText, any>> | null,
): LocalizableRecipeText {
  const pick = (value: unknown, fallback: string): string => {
    const next = typeof value === 'string' ? value.trim() : '';
    return next || fallback;
  };

  const translatedIngredients = Array.isArray(translated?.ingredients) ? translated!.ingredients : null;
  const translatedSteps = Array.isArray(translated?.steps) ? translated!.steps : null;

  return {
    title: pick(translated?.title, original.title),
    description: original.description
      ? pick(translated?.description, original.description)
      : original.description,
    ingredients:
      translatedIngredients?.length === original.ingredients.length
        ? original.ingredients.map((ing, idx) => ({
            ...ing,
            name: pick(translatedIngredients[idx]?.name, ing.name),
          }))
        : original.ingredients,
    steps:
      translatedSteps?.length === original.steps.length
        ? original.steps.map((step, idx) => ({
            ...step,
            description: pick(
              translatedSteps[idx]?.description ?? translatedSteps[idx]?.text,
              step.description,
            ),
          }))
        : original.steps,
  };
}

/**
 * The batch weight is what puts a recipe's macros on a per-100 g footing. A
 * response that leaves it out does not degrade visibly — the card just quotes
 * calories per serving instead — so each hand-written response shape below
 * spreads this in rather than listing the five fields and eventually missing one.
 */
function nutritionBasisFields(row: any) {
  return {
    total_weight_g: row.total_weight_g ?? null,
    calories_per_100g: row.calories_per_100g ?? null,
    protein_per_100g: row.protein_per_100g ?? null,
    carbs_per_100g: row.carbs_per_100g ?? null,
    fats_per_100g: row.fats_per_100g ?? null,
  };
}

/**
 * Validate that a recipe has complete, real data (not placeholders)
 */
function validateRecipeCompleteness(recipe: Recipe): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  // Check for placeholder or generic titles
  if (!recipe.title || recipe.title === 'Generated Recipe' || recipe.title.length < 5) {
    issues.push('Recipe title is missing or generic');
  }

  // Check for placeholder descriptions
  if (!recipe.description || recipe.description === 'A delicious recipe generated just for you.' || recipe.description.length < 20) {
    issues.push('Recipe description is missing or generic');
  }

  // Check for realistic nutritional values
  if (!recipe.calories || recipe.calories < 50 || recipe.calories > 2000) {
    issues.push('Calories value is unrealistic or missing');
  }
  if (!recipe.protein || recipe.protein < 0 || recipe.protein > 100) {
    issues.push('Protein value is unrealistic or missing');
  }
  if (!recipe.carbs || recipe.carbs < 0 || recipe.carbs > 200) {
    issues.push('Carbs value is unrealistic or missing');
  }
  if (!recipe.fats || recipe.fats < 0 || recipe.fats > 100) {
    issues.push('Fats value is unrealistic or missing');
  }

  // Check for realistic cost
  if (!recipe.costPerServing || recipe.costPerServing < 0.5 || recipe.costPerServing > 50) {
    issues.push('Cost per serving is unrealistic or missing');
  }

  // Check for sufficient ingredients (at least 3)
  if (!recipe.ingredients || !Array.isArray(recipe.ingredients) || recipe.ingredients.length < 3) {
    issues.push('Recipe needs at least 3 ingredients');
  } else {
    // Check for placeholder ingredients
    const hasPlaceholder = recipe.ingredients.some(ing => 
      ing.name === 'Main ingredient' || 
      ing.name.toLowerCase().includes('ingredient') ||
      !ing.name || 
      ing.name.length < 2
    );
    if (hasPlaceholder) {
      issues.push('Recipe contains placeholder ingredients');
    }
  }

  // Check for sufficient steps (at least 3)
  if (!recipe.steps || !Array.isArray(recipe.steps) || recipe.steps.length < 3) {
    issues.push('Recipe needs at least 3 cooking steps');
  } else {
    // Check for placeholder steps
    const hasPlaceholder = recipe.steps.some(step => 
      step.description === 'Prepare all ingredients.' ||
      step.description === 'Follow cooking instructions.' ||
      step.description === 'Serve and enjoy!' ||
      !step.description ||
      step.description.length < 10
    );
    if (hasPlaceholder) {
      issues.push('Recipe contains placeholder steps');
    }
  }

  // Check for realistic times
  if (!recipe.prepTime || recipe.prepTime < 1 || recipe.prepTime > 180) {
    issues.push('Prep time is unrealistic or missing');
  }
  if (!recipe.cookTime || recipe.cookTime < 1 || recipe.cookTime > 480) {
    issues.push('Cook time is unrealistic or missing');
  }

  // Check for servings
  if (!recipe.servings || recipe.servings < 1 || recipe.servings > 20) {
    issues.push('Servings value is unrealistic or missing');
  }

  return {
    valid: issues.length === 0,
    issues
  };
}

/**
 * The allergies on a member's profile, or none when nobody is signed in.
 *
 * Read on the server for every path that hands back a recipe, and never taken
 * from the request: a client that forgets to send them, or is asked to search
 * without its filters, must not thereby get unsafe results.
 */
async function readProfileAllergens(userId: string | undefined): Promise<string[]> {
  if (!userId) return [];
  const { data } = await supabase
    .from('user_settings')
    .select('allergies')
    .eq('user_id', userId)
    .maybeSingle();
  return profileAllergens(data?.allergies);
}

/**
 * The diet and the allergies a member's recommendations must respect.
 *
 * Read together for the paths that need both, so one round trip serves both
 * questions. `diet` is already spelled the way recipes_core spells it.
 */
async function readProfileGuards(
  userId: string | undefined
): Promise<{ diet: string; allergens: string[] }> {
  if (!userId) return { diet: '', allergens: [] };
  const { data } = await supabase
    .from('user_settings')
    .select('diet_type, allergies')
    .eq('user_id', userId)
    .maybeSingle();
  return {
    diet: libraryDietFilter(data?.diet_type),
    allergens: profileAllergens(data?.allergies),
  };
}

export const recipesController = {
  generateRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { ingredients, preferences } = req.body;
      // NO AI - use database recipes only (recipes are fully free)
      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      const allergens = await readProfileAllergens(req.user?.id);

      // Search for recipes matching the ingredients in the database
      const searchResult = await recipeLibraryService.searchByIngredients({
        ingredients: ingredients || [],
        language,
        limit: 1,
        tier: 'core',
        diet_type: preferences?.dietType,
        cuisine: preferences?.cuisine,
        allergens,
      });

      if (!searchResult.recipes || searchResult.recipes.length === 0) {
        const randomRecipe = await recipeLibraryService.getRandomRecipe(language, [], undefined, undefined, allergens);
        if (!randomRecipe) {
          return res.status(404).json({
            success: false,
            message: 'No recipes found in the database',
          });
        }
        
        const recipe = {
          id: randomRecipe.id,
          title: randomRecipe.title,
          description: randomRecipe.description || '',
          image_url: randomRecipe.image_url,
          prepTime: randomRecipe.prep_time_minutes || 0,
          cookTime: randomRecipe.cook_time_minutes || 0,
          servings: randomRecipe.servings || 4,
          calories: randomRecipe.calories ?? null,
          protein: randomRecipe.protein ?? null,
          carbs: randomRecipe.carbs ?? null,
          fats: randomRecipe.fats ?? null,
          ...nutritionBasisFields(randomRecipe),
          costPerServing: 0,
          ingredients: randomRecipe.ingredients || [],
          steps: randomRecipe.steps || [],
          tags: randomRecipe.tags || [],
          meal_type: randomRecipe.meal_type,
          diet_type: randomRecipe.diet_type,
          ai_provider: 'Library',
        };
        
        await req.recordUsage?.();
        return res.json({
          success: true,
          data: recipe,
        });
      }

      const r = searchResult.recipes[0];
      const recipe = {
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        ...nutritionBasisFields(r),
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        ai_provider: 'Library',
      };
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: recipe,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to find recipe',
      });
    }
  },

  getSuggestions: async (req: AuthRequest, res: Response) => {
    try {
      const { ingredients, limit = 5, preferences } = req.body;
      
      // Respect the explicit language sent by the client first (matches searchRecipes behavior).
      const explicitLang = preferences?.language || preferences?.lang || (req.query as any)?.lang;
      let language: SupportedLanguageCode;
      if (explicitLang && isSupportedLanguage(String(explicitLang))) {
        language = String(explicitLang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }

      // Use recipeLibraryService to get suggestions from database
      const suggestions = await recipeLibraryService.getSuggestions(
        ingredients || [],
        language,
        [], // No exclude IDs
        Math.min(limit, 10)
      );

      // Format recipes for frontend
      const recipes = suggestions.map(r => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        // Carried for the same reason as in getRandomSuggestions: without the
        // batch weight the card cannot quote per 100 g and silently reverts to
        // per serving.
        total_weight_g: r.total_weight_g ?? null,
        calories_per_100g: r.calories_per_100g ?? null,
        protein_per_100g: r.protein_per_100g ?? null,
        carbs_per_100g: r.carbs_per_100g ?? null,
        fats_per_100g: r.fats_per_100g ?? null,
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        ai_provider: 'Library', // Indicate this is from local DB, not AI
      }));

      res.json({
        success: true,
        data: recipes,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get suggestions',
      });
    }
  },

  /**
   * Manual search endpoint - fast, deterministic keyword search without AI
   * If no results found, generates AI recipes (like AI Suggestions)
   * GET /api/recipes/search?q={query}&lang={lang}&manual=true[&offset={n}]
   *
   * With `offset` the response is paged: data = { data, hasMore, nextOffset }.
   * Without it, data stays the plain array older clients read.
   */
  manualSearchRecipes: async (req: AuthRequest, res: Response) => {
    try {
      const { q } = req.query;
      const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
      const paged = req.query.offset !== undefined;
      const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

      if (!q || typeof q !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Search query is required',
        });
      }

      // NO AI - use database recipes only (recipes are fully free)
      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      const userId = req.user?.id;

      // Search recipe library first (recipes_core has proper images and times)
      try {
        const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine.trim() : '';
        const dish = typeof req.query.dish === 'string' ? req.query.dish.trim() : '';
        const searchResult = await recipeLibraryService.searchByTitle({
          query: q,
          language,
          limit,
          offset,
          tier: 'all',
          allergens: await readProfileAllergens(userId),
          cuisine_dish: cuisine && dish ? { cuisine, query: dish } : undefined,
        });

        if (searchResult.recipes.length > 0 || (paged && (searchResult.hasMore || offset > 0))) {
          const libraryRecipes = await Promise.all(searchResult.recipes.map(async (r: any) => {
            let costPerServing = 0;
            try {
              const ingredients = (r.ingredients || []).map((i: any) => ({
                name: String(i.name || ''),
                quantity: typeof i.quantity === 'number' ? i.quantity : parseFloat(String(i.quantity)) || 1,
                unit: String(i.unit || 'pcs'),
              }));
              const servings = r.servings || 4;
              const result = await calculateCostFromIngredients(ingredients, servings);
              costPerServing = result.costPerServing;
            } catch { /* fallback to 0 */ }

            const { total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g } = nutritionBasisFields(r);

            return {
              id: r.id,
              title: r.title,
              description: r.description || '',
              image_url: r.image_url,
              prepTime: r.prep_time_minutes || 0,
              cookTime: r.cook_time_minutes || 0,
              servings: r.servings || 4,
              calories: r.calories ?? null,
              protein: r.protein ?? null,
              carbs: r.carbs ?? null,
              fats: r.fats ?? null,
              costPerServing,
              cost_per_serving: costPerServing,
              total_weight_g,
              calories_per_100g,
              protein_per_100g,
              carbs_per_100g,
              fats_per_100g,
              ingredients: r.ingredients || [],
              steps: r.steps || [],
              tags: r.tags || [],
              meal_type: r.meal_type,
              diet_type: r.diet_type,
              cuisine: r.cuisine,
              quality_score: r.quality_score,
              ai_provider: 'Library',
            };
          }));

          res.set('Cache-Control', 'no-store');
          return res.json({
            success: true,
            data: paged
              ? { data: libraryRecipes, hasMore: searchResult.hasMore, nextOffset: offset + limit }
              : libraryRecipes,
            searchType: 'library',
          });
        }
      } catch (libraryError: any) {
        console.warn('[MANUAL SEARCH] Library search failed, falling back to recipes table:', libraryError.message);
        if (paged && offset > 0) {
          return res.status(500).json({ success: false, message: 'Failed to search recipes' });
        }
      }

      // Fall back to recipes table if library had no results
      const results = await manualSearchRecipes({
        query: q,
        lang: language,
        limit,
        userId,
      });

      res.set('Cache-Control', 'no-store');
      return res.json({
        success: true,
        data: paged ? { data: results, hasMore: false, nextOffset: null } : results,
        searchType: 'manual',
      });
    } catch (error: any) {
      console.error('[MANUAL SEARCH] Error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search recipes',
      });
    }
  },

  searchRecipes: async (req: AuthRequest, res: Response) => {
    // Check if manual search is requested
    const isManual = req.query.manual === 'true' || req.query.manual === '1';
    
    if (isManual) {
      // Delegate to manual search
      return recipesController.manualSearchRecipes(req, res);
    }
    
    // NO AI - use database recipes only (recipes are fully free)
    try {
      const { q } = req.query;
      const limit = parseInt(req.query.limit as string) || 20;

      if (!q || typeof q !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Search query is required',
        });
      }

      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      console.log(`[RECIPE SEARCH] Searching database for query: "${q}" (user: ${req.user?.id || 'guest'})`);
      
      try {
        // Search recipe library by title
        const searchResult = await recipeLibraryService.searchByTitle({
          query: q,
          language,
          limit: Math.min(limit, 20),
          tier: 'core',
          allergens: await readProfileAllergens(req.user?.id),
        });
        
        console.log(`[RECIPE SEARCH] Found ${searchResult.recipes.length} recipes in database`);

        // Format recipes for response with real cost and nutrition
        const data = await Promise.all(searchResult.recipes.map(async (r: any) => {
          // Calculate real cost from ingredients
          let costPerServing = 0;
          try {
            const ingredients = (r.ingredients || []).map((i: any) => ({
              name: String(i.name || ''),
              quantity: typeof i.quantity === 'number' ? i.quantity : parseFloat(String(i.quantity)) || 1,
              unit: String(i.unit || 'pcs'),
            }));
            const servings = r.servings || 4;
            const costResult = await calculateCostFromIngredients(ingredients, servings);
            costPerServing = costResult.costPerServing;
          } catch { /* fallback to 0 */ }

          const { total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g } = nutritionBasisFields(r);

          return {
            id: r.id,
            title: r.title,
            description: r.description || '',
            image_url: r.image_url,
            prep_time: r.prep_time_minutes || 0,
            cook_time: r.cook_time_minutes || 0,
            servings: r.servings || 4,
            calories: r.calories ?? null,
            protein: r.protein ?? null,
            carbs: r.carbs ?? null,
            fats: r.fats ?? null,
            costPerServing,
            cost_per_serving: costPerServing,
            total_weight_g,
            calories_per_100g,
            protein_per_100g,
            carbs_per_100g,
            fats_per_100g,
            ingredients: r.ingredients || [],
            steps: r.steps || [],
            tags: r.tags || [],
            meal_type: r.meal_type,
            diet_type: r.diet_type,
            cuisine: r.cuisine,
            quality_score: r.quality_score,
            ai_provider: 'Library',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
        }));
        
        // Ensure we have at least some recipes
        if (data.length === 0) {
          console.log(`[RECIPE SEARCH] No recipes found for query: "${q}"`);
        }

        // Return the database recipes
        console.log(`[RECIPE SEARCH] ✅ Returning ${data.length} recipe(s) from database for query "${q}"`);
        
        return res.json({
          success: true,
          data: data,
        });
      } catch (searchError: any) {
        console.error('[RECIPE SEARCH] Failed to search database:', searchError);
        
        return res.status(500).json({
          success: false,
          message: searchError.message || 'Failed to search recipes',
        });
      }
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search recipes',
      });
    }
  },

  getRecipes: async (req: AuthRequest, res: Response) => {
    try {
      const { limit = '50', offset = '0' } = req.query;
      const limitNum = Math.min(parseInt(String(limit)), 100);
      const offsetNum = parseInt(String(offset));

      // Source of truth: user_settings.language
      const resolved = await resolveLanguage(req);
      const lang = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      const effectiveLanguage = normalizeRecipeLanguageCode(lang);

      // Fetch from recipes_core with matched images (our 924+ recipe library)
      // CRITICAL FIX: Remove hardcoded English filter, fetch ALL translations and pick best one
      // Also fetch base recipe fields (title, description, etc.) for fallback
      const { data: coreRecipes, error: coreError } = await supabase
        .from('recipes_core')
        .select(`
          id,
          title,
          description,
          ingredients,
          steps,
          tags,
          cuisine,
          meal_type,
          diet_type,
          prep_time_minutes,
          cook_time_minutes,
          servings,
          nutrition_source,
          kcal_per_serving,
          protein_g_per_serving,
          carbs_g_per_serving,
          fat_g_per_serving,
          total_weight_g,
          image_url,
          quality_score,
          matched_image_id,
          recipes_core_translations (
            language_code,
            title,
            description,
            ingredients,
            steps,
            tags
          )
        `)
        .order('quality_score', { ascending: false })
        .range(offsetNum, offsetNum + limitNum - 1);

      // Fetch matched images separately for recipes that have them
      const recipeIds = (coreRecipes || [])
        .filter((r: any) => r.matched_image_id)
        .map((r: any) => r.matched_image_id);

      let matchedImagesMap: Record<string, any> = {};
      if (recipeIds.length > 0) {
        // Only use images with match_score >= 45 to filter out poor matches
        // This gives ~80% coverage while removing the worst mismatches
        const { data: matchedImages } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, url_thumb, author_name, source_url, license_type, attribution_required, match_score')
          .in('id', recipeIds)
          .gte('match_score', 45);

        if (matchedImages) {
          matchedImagesMap = matchedImages.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      if (coreError) {
        console.error('[RECIPES] Error fetching from recipes_core:', coreError);
        throw coreError;
      }

      // Helper to pick best translation: requested language → English (only if user selected English)
      const pickBestTranslation = (translations: any[], requestedLang: string, baseRecipe: any) => {
        // First try requested language (accept both uk and ua for Ukrainian)
        if (translations && Array.isArray(translations) && translations.length > 0) {
          let translation = translations.find((t: any) => translationLangMatches(t, requestedLang));
          if (translation?.title) {
            // CRITICAL FIX: Validate that translation content is actually in the target language
            // Some records have language_code='uk' but content is still in English
            const isActuallyTranslated = requestedLang === 'en' || isInLanguage(translation.title, requestedLang as SupportedLanguageCode);
            
            if (isActuallyTranslated) {
              return { translation, isTranslated: true, needsTranslation: false };
            } else {
              // Translation record exists but content is still in English - use it as fallback but mark for translation
              // This ensures recipes still show (in English) while they get translated
              // Use the English translation as fallback, but mark that it needs proper translation
              return {
                translation,
                isTranslated: false, // Not properly translated
                needsTranslation: requestedLang !== 'en', // Needs translation if not English
              };
            }
          }
          
          // Only fallback to English if user selected English
          if (requestedLang === 'en') {
            translation = translations.find((t: any) => t.language_code === 'en');
            if (translation?.title) {
              return { translation, isTranslated: true, needsTranslation: false };
            }
          }
        }
        
        // If user selected non-English and no translation exists, use base data but mark for translation
        if (baseRecipe && baseRecipe.title) {
          return {
            translation: {
              title: baseRecipe.title,
              description: baseRecipe.description || null,
              ingredients: baseRecipe.ingredients || [],
              steps: baseRecipe.steps || [],
              tags: baseRecipe.tags || [],
              language_code: 'en', // Base data is in English
            },
            isTranslated: false,
            needsTranslation: requestedLang !== 'en', // Must translate if not English
          };
        }
        
        return null;
      };

      // Transform recipes_core data to match frontend expected format
      const transformedRecipes = (coreRecipes || []).map((recipe: any) => {
        // Get best available translation (or base data for translation)
        const translations = recipe.recipes_core_translations || [];
        const result = pickBestTranslation(translations, effectiveLanguage, recipe);
        const translation = result?.translation;

        // Primary image: Recipes Photos → Matched (DB, score >= 45) → recipe.image_url (lux style)
        const matchedImage = recipe.matched_image_id
          ? matchedImagesMap[recipe.matched_image_id]
          : null;
        const primary = getPrimaryRecipeImage({
          recipeId: recipe.id,
          title: recipe.title || '',
          meal_type: recipe.meal_type,
          cuisine: recipe.cuisine,
          matchedImage: matchedImage || undefined,
          recipeImageUrl: recipe.image_url,
        });
        const imageUrl = primary.url;

        const ingredients = translation?.ingredients || recipe.ingredients || [];
        const ingForCost = Array.isArray(ingredients) ? ingredients.map((i: any) => ({
          name: String(i?.name ?? i ?? ''),
          quantity: typeof i?.quantity === 'number' ? i.quantity : parseFloat(String(i?.quantity)) || 1,
          unit: String(i?.unit || 'pcs'),
        })) : [];
        const steps = translation?.steps || recipe.steps || [];
        const stepCount = Array.isArray(steps) ? steps.length : 0;
        const servings = (recipe.servings && recipe.servings > 0) ? recipe.servings : 4;
        let prepTime = recipe.prep_time_minutes ?? 0;
        let cookTime = recipe.cook_time_minutes ?? 0;
        if (prepTime === 0 && cookTime === 0 && stepCount > 0) {
          prepTime = Math.min(60, Math.max(5, stepCount * 2));
          cookTime = Math.min(120, Math.max(10, stepCount * 4));
        }
        return {
          id: recipe.id,
          _needsOnDemandTranslation: !result?.isTranslated && effectiveLanguage !== 'en' && (translation?.title || recipe.title),
          title: translation?.title || 'Untitled Recipe',
          description: translation?.description || '',
          image_url: imageUrl,
          prep_time: prepTime,
          prepTime: prepTime,
          cook_time: cookTime,
          cookTime: cookTime,
          servings,
          ...libraryNutritionFields(recipe),
          total_weight_g: recipe.total_weight_g ?? null,
          _ingForCost: ingForCost,
          _servingsForCost: servings,
          cost_per_serving: 0,
          costPerServing: 0,
          ingredients: translation?.ingredients || [],
          steps: translation?.steps || [],
          tags: translation?.tags || [],
          meal_type: recipe.meal_type,
          diet_type: recipe.diet_type,
          cuisine: recipe.cuisine,
          quality_score: recipe.quality_score,
          ai_provider: 'Library',
          created_at: new Date().toISOString(),
        };
      });

      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database
      // If no translation exists, recipe shows in English (base language)
      transformedRecipes.forEach((r: any) => delete r._needsOnDemandTranslation);

      // Real price per serving
      await Promise.all(transformedRecipes.map(async (r: any) => {
        const ing = r._ingForCost;
        const servings = r._servingsForCost || 4;
        if (Array.isArray(ing) && ing.length > 0) {
          try {
            const { costPerServing } = await calculateCostFromIngredients(ing, servings);
            r.cost_per_serving = costPerServing;
            r.costPerServing = costPerServing;
          } catch (_) { /* keep 0 */ }
        }
        delete r._ingForCost;
        delete r._servingsForCost;
      }));

      // User recipes from the old recipes table are NOT included
      // because they don't have translations in all languages.
      // Only library recipes (recipes_core) with proper translations are returned
      // to ensure all recipes are displayed in the user's selected language.
      const userRecipes: any[] = [];

      // Only return library recipes (which are fully translated)
      const allRecipes = [...transformedRecipes];

      res.json({
        success: true,
        data: allRecipes,
        meta: {
          total: allRecipes.length,
          libraryCount: transformedRecipes.length,
          userCount: userRecipes.length,
        },
      });
    } catch (error: any) {
      console.error('[RECIPES] Failed to fetch recipes:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch recipes',
      });
    }
  },

  getRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;

      // This handler sits on `/:id`, the last route in the router, so it also
      // receives every unmatched path under /api/recipes — `/library` with no
      // sub-path being the one that shows up in production. `recipes.id` is a
      // uuid column, so handing such a path to Postgres raised 22P02 and the
      // catch below turned a wrong URL into a 500 (leaking the column type in
      // the message). A path that cannot name a recipe is a 404.
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found',
        });
      }

      const resolved = await resolveLanguage(req);
      const lang = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      const effectiveLanguage = normalizeRecipeLanguageCode(lang);

      let query = supabase
        .from('recipes')
        .select('*')
        .eq('id', id);
      
      if (req.user?.id) {
        query = query.or(`user_id.eq.${req.user.id},user_id.is.null`);
      }

      // `maybeSingle` rather than `single`: a well-formed id that matches no row
      // is an absent recipe, not a server fault, and `single` reported it as one.
      const { data, error } = await query.maybeSingle();

      if (error) throw error;

      if (!data) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found',
        });
      }

      if (effectiveLanguage !== 'en') {
        const { data: translation } = await supabase
          .from('recipes_core_translations')
          .select('title, description, ingredients, steps, tags')
          .eq('recipe_id', id)
          .eq('language_code', effectiveLanguage)
          .single();

        if (translation?.title) {
          data.title = translation.title;
          if (translation.description) data.description = translation.description;
          if (translation.ingredients?.length) data.ingredients = translation.ingredients;
          if (translation.steps?.length) data.steps = translation.steps;
          if (translation.tags?.length) data.tags = translation.tags;
        }
      }

      // The old recipes table holds model-written numbers; they are never served.
      res.json({
        success: true,
        data: {
          ...data,
          calories: null,
          protein: null,
          carbs: null,
          fats: null,
          calories_per_100g: null,
          protein_per_100g: null,
          carbs_per_100g: null,
          fats_per_100g: null,
        },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch recipe',
      });
    }
  },

  /**
   * Generate a recipe from a natural language query
   * NO AI - searches database for matching recipes (recipes are fully free)
   */
  generateRecipeFromQuery: async (req: AuthRequest, res: Response) => {
    try {
      const { query, preferences } = req.body;
      
      if (!query || typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Query is required and must be a non-empty string',
        });
      }

      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      const allergens = await readProfileAllergens(req.user?.id);

      // NO AI - search database for matching recipes
      const searchResult = await recipeLibraryService.searchByTitle({
        query: query.trim(),
        language,
        limit: 1,
        tier: 'core',
        diet_type: preferences?.dietType,
        cuisine: preferences?.cuisine,
        allergens,
      });

      if (!searchResult.recipes || searchResult.recipes.length === 0) {
        // Fallback to random recipe if no match found
        const randomRecipe = await recipeLibraryService.getRandomRecipe(language, [], undefined, undefined, allergens);
        if (!randomRecipe) {
          return res.status(404).json({
            success: false,
            message: 'No recipes found matching your query',
          });
        }
        
        const recipe = {
          id: randomRecipe.id,
          title: randomRecipe.title,
          description: randomRecipe.description || '',
          image_url: randomRecipe.image_url,
          prepTime: randomRecipe.prep_time_minutes || 0,
          cookTime: randomRecipe.cook_time_minutes || 0,
          servings: randomRecipe.servings || 4,
          calories: randomRecipe.calories ?? null,
          protein: randomRecipe.protein ?? null,
          carbs: randomRecipe.carbs ?? null,
          fats: randomRecipe.fats ?? null,
          ...nutritionBasisFields(randomRecipe),
          costPerServing: 0,
          ingredients: randomRecipe.ingredients || [],
          steps: randomRecipe.steps || [],
          tags: randomRecipe.tags || [],
          meal_type: randomRecipe.meal_type,
          diet_type: randomRecipe.diet_type,
          ai_provider: 'Library',
        };
        
        await req.recordUsage?.();
        return res.json({
          success: true,
          data: recipe,
        });
      }

      const r = searchResult.recipes[0];
      const recipe = {
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        ...nutritionBasisFields(r),
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        ai_provider: 'Library',
      };
      
      // Set cache headers for client-side caching (30 minutes)
      res.setHeader('Cache-Control', 'private, max-age=1800');
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: recipe,
      });
    } catch (error: any) {
      console.error('Generate recipe from query error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to generate recipe from query',
      });
    }
  },

  /**
   * Generate multiple recipes from a query with filters/preferences
   * Works like AI suggestions but uses a natural language query with filters
   */
  generateRecipesWithFilters: async (req: AuthRequest, res: Response) => {
    try {
      const { query, limit = 5, preferences } = req.body;
      
      if (!query || typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Query is required and must be a non-empty string',
        });
      }

      // Validate preferences/filters
      if (preferences) {
        if (preferences.time && (typeof preferences.time !== 'number' || preferences.time < 1 || preferences.time > 300)) {
          console.warn('[GENERATE WITH FILTERS] Invalid time, using default:', preferences.time);
          delete preferences.time;
        }
        if (preferences.servings && (typeof preferences.servings !== 'number' || preferences.servings < 1 || preferences.servings > 20)) {
          console.warn('[GENERATE WITH FILTERS] Invalid servings, using default:', preferences.servings);
          delete preferences.servings;
        }
        if (preferences.budget && !['low', 'medium', 'premium'].includes(preferences.budget)) {
          console.warn('[GENERATE WITH FILTERS] Invalid budget, using default:', preferences.budget);
          delete preferences.budget;
        }
        if (preferences.caloriesMin && (typeof preferences.caloriesMin !== 'number' || preferences.caloriesMin < 0)) {
          console.warn('[GENERATE WITH FILTERS] Invalid caloriesMin, using default:', preferences.caloriesMin);
          delete preferences.caloriesMin;
        }
        if (preferences.caloriesMax && (typeof preferences.caloriesMax !== 'number' || preferences.caloriesMax < 0)) {
          console.warn('[GENERATE WITH FILTERS] Invalid caloriesMax, using default:', preferences.caloriesMax);
          delete preferences.caloriesMax;
        }
        if (preferences.excludeIngredients && !Array.isArray(preferences.excludeIngredients)) {
          console.warn('[GENERATE WITH FILTERS] Invalid excludeIngredients, using default:', preferences.excludeIngredients);
          delete preferences.excludeIngredients;
        }
      }

      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = isSupportedLanguage(resolved) ? resolved : 'en';

      console.log('[GENERATE WITH FILTERS] Processing request:', { query: query.substring(0, 50), limit, preferences });

      // NO AI - use database recipes only (recipes are fully free)
      // Search recipes by title/query in the database
      const searchResult = await recipeLibraryService.searchByTitle({
        query: query.trim(),
        language: language as SupportedLanguageCode,
        limit: Math.min(limit, 20),
        tier: 'core',
        diet_type: preferences?.dietType,
        cuisine: preferences?.cuisine,
        exclude_ingredients: preferences?.excludeIngredients,
        allergens: await readProfileAllergens(req.user?.id),
      });

      // Format recipes for frontend
      const recipes = searchResult.recipes.map(r => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        ...nutritionBasisFields(r),
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        ai_provider: 'Library', // Indicate this is from local DB, not AI
      }));

      res.json({
        success: true,
        data: recipes,
      });
    } catch (error: any) {
      console.error('Generate recipes with filters error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to search recipes with filters',
      });
    }
  },

  /**
   * Generate custom recipe with advanced preferences
   * Supports all preference options: time, budget, meal type, diet, servings, include/exclude ingredients
   */
  generateCustomRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { query, preferences } = req.body;
      
      if (!query || typeof query !== 'string' || query.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Query is required and must be a non-empty string',
        });
      }

      // Validate preferences
      if (preferences) {
        if (preferences.time && (typeof preferences.time !== 'number' || preferences.time < 1 || preferences.time > 300)) {
          return res.status(400).json({
            success: false,
            message: 'Time must be a number between 1 and 300 minutes',
          });
        }
        if (preferences.servings && (typeof preferences.servings !== 'number' || preferences.servings < 1 || preferences.servings > 20)) {
          return res.status(400).json({
            success: false,
            message: 'Servings must be a number between 1 and 20',
          });
        }
        if (preferences.budget && !['low', 'medium', 'premium'].includes(preferences.budget)) {
          return res.status(400).json({
            success: false,
            message: 'Budget must be one of: low, medium, premium',
          });
        }
      }

      // NO AI - use database recipes only (recipes are fully free)
      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      const allergens = await readProfileAllergens(req.user?.id);

      // Search database for matching recipes
      const searchResult = await recipeLibraryService.searchByTitle({
        query: query.trim(),
        language,
        limit: 1,
        tier: 'core',
        diet_type: preferences?.dietType,
        cuisine: preferences?.cuisine,
        exclude_ingredients: preferences?.excludeIngredients,
        allergens,
      });

      if (!searchResult.recipes || searchResult.recipes.length === 0) {
        // Fallback to random recipe if no match found
        const randomRecipe = await recipeLibraryService.getRandomRecipe(language, [], undefined, undefined, allergens);
        // A recipe picked at random is still a recipe we recommended, so it
        // passes the same gate. Saying we found nothing is the correct answer
        // when the only thing to hand would be unsafe.
        const randomIsUnsafe =
          !!randomRecipe && !!firstAllergenConflict(recipeIngredientNames(randomRecipe), allergens);
        if (!randomRecipe || randomIsUnsafe) {
          return res.status(404).json({
            success: false,
            message: 'No recipes found matching your preferences',
          });
        }
        
        const recipe = {
          id: randomRecipe.id,
          title: randomRecipe.title,
          description: randomRecipe.description || '',
          image_url: randomRecipe.image_url,
          prepTime: randomRecipe.prep_time_minutes || 0,
          cookTime: randomRecipe.cook_time_minutes || 0,
          servings: randomRecipe.servings || 4,
          calories: randomRecipe.calories ?? null,
          protein: randomRecipe.protein ?? null,
          carbs: randomRecipe.carbs ?? null,
          fats: randomRecipe.fats ?? null,
          ...nutritionBasisFields(randomRecipe),
          costPerServing: 0,
          ingredients: randomRecipe.ingredients || [],
          steps: randomRecipe.steps || [],
          tags: randomRecipe.tags || [],
          meal_type: randomRecipe.meal_type,
          diet_type: randomRecipe.diet_type,
          ai_provider: 'Library',
        };
        
        await req.recordUsage?.();
        return res.json({
          success: true,
          data: recipe,
        });
      }

      const r = searchResult.recipes[0];
      const recipe = {
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        ...nutritionBasisFields(r),
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        ai_provider: 'Library',
      };
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: recipe,
      });
    } catch (error: any) {
      console.error('Custom recipe search error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to find custom recipe',
      });
    }
  },

  generateAnotherRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { recipeId } = req.body;
      
      if (!recipeId) {
        return res.status(400).json({
          success: false,
          message: 'Recipe ID is required',
        });
      }

      // NO AI - use database recipes only (recipes are fully free)
      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;

      // Get a random recipe from the database, excluding the current one
      const guards = await readProfileGuards(req.user?.id);
      const randomRecipe = await recipeLibraryService.getRandomRecipe(
        language,
        [recipeId],
        undefined,
        guards.diet || undefined,
        guards.allergens
      );
      
      if (!randomRecipe) {
        return res.status(404).json({
          success: false,
          message: 'No more recipes available',
        });
      }
      
      const recipe = {
        id: randomRecipe.id,
        title: randomRecipe.title,
        description: randomRecipe.description || '',
        image_url: randomRecipe.image_url,
        prepTime: randomRecipe.prep_time_minutes || 0,
        cookTime: randomRecipe.cook_time_minutes || 0,
        servings: randomRecipe.servings || 4,
        calories: randomRecipe.calories ?? null,
        protein: randomRecipe.protein ?? null,
        carbs: randomRecipe.carbs ?? null,
        fats: randomRecipe.fats ?? null,
        ...nutritionBasisFields(randomRecipe),
        costPerServing: 0,
        ingredients: randomRecipe.ingredients || [],
        steps: randomRecipe.steps || [],
        tags: randomRecipe.tags || [],
        meal_type: randomRecipe.meal_type,
        diet_type: randomRecipe.diet_type,
        ai_provider: 'Library',
      };
      
      res.json({
        success: true,
        data: recipe,
      });
    } catch (error: any) {
      console.error('Another recipe error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get another recipe',
      });
    }
  },

  /**
   * Fast "Another Recipe" - fetches a random recipe from the database
   * NO AI generation - simply returns another recipe from our recipe library
   * Excludes the current recipe to ensure user gets a different one
   */
  generateAnotherRecipeFast: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    console.log('[ANOTHER RECIPE] Fetching another recipe from database...');
    
    try {
      const { currentRecipeContext } = req.body;
      const currentRecipeId = currentRecipeContext?.id;

      // Source of truth: user_settings.language (same rule as scan). Default to English.
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      
      // Get a random recipe from the library, excluding the current one
      const excludeIds = currentRecipeId ? [currentRecipeId] : [];
      
      // Use recipeLibraryService to get a single random recipe.
      // The member's own diet outranks the browsed recipe's: the latter is a
      // "more like this" hint, and a hint must not talk us into recommending
      // something they told us they do not eat.
      const guards = await readProfileGuards(req.user?.id);
      const suggestions = await recipeLibraryService.getRandomRecipe(
        language,
        excludeIds,
        currentRecipeContext?.meal_type,
        guards.diet || currentRecipeContext?.diet_type,
        guards.allergens
      );
      
      if (!suggestions) {
        return res.status(404).json({
          success: false,
          message: 'No recipes found in the database',
        });
      }
      
      // Format recipe for response
      const recipe = {
        id: suggestions.id,
        title: suggestions.title,
        description: suggestions.description || '',
        image_url: suggestions.image_url,
        prepTime: suggestions.prep_time_minutes || 0,
        cookTime: suggestions.cook_time_minutes || 0,
        servings: suggestions.servings || 4,
        calories: suggestions.calories ?? null,
        protein: suggestions.protein ?? null,
        carbs: suggestions.carbs ?? null,
        fats: suggestions.fats ?? null,
        ...nutritionBasisFields(suggestions),
        costPerServing: 0,
        ingredients: suggestions.ingredients || [],
        steps: suggestions.steps || [],
        tags: suggestions.tags || [],
        meal_type: suggestions.meal_type,
        diet_type: suggestions.diet_type,
        ai_provider: 'Library', // Indicate this is from local DB, not AI
      };
      
      const duration = Date.now() - startTime;
      console.log(`[ANOTHER RECIPE] ✅ Fetched "${recipe.title}" in ${duration}ms`);
      
      res.json({
        success: true,
        data: recipe,
        meta: { generationTime: duration },
      });
    } catch (error: any) {
      const duration = Date.now() - startTime;
      console.error(`[ANOTHER RECIPE] Error after ${duration}ms:`, error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch recipe',
      });
    }
  },

  /**
   * Generate HOLO-style recipe image
   * POST /api/recipes/:id/image
   * 
   * Uses DALL-E 3 (OpenAI) for ultra-clean, premium, isolated food images
   * with transparent background (PNG format)
   */
  generateRecipeImage: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { variationId = 0 } = req.body;

      // `authMiddleware` is in front of this route, so this cannot happen — but
      // the job it enqueues spends real money on a worker, away from the request
      // and away from the plan gate, and a payload with nobody in it is billed to
      // nobody. Checked here rather than asserted, because the cost of being
      // wrong is an unattributable image and the cost of checking is a line.
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          message: 'Please sign in to generate a recipe image.',
        });
      }

      // Check if image generation is available
      if (!isHoloImageGenerationAvailable()) {
        return res.status(503).json({
          success: false,
          message: 'Image generation is not available. Configure OPENAI_API_KEY.',
          provider: getImageGenerationProviderInfo(),
        });
      }

      // Get recipe details
      const { data: recipe, error: fetchError } = await supabase
        .from('recipes')
        .select('id, title, description, ingredients, meal_type')
        .eq('id', id)
        .single();

      if (fetchError || !recipe) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found',
        });
      }

      const existingUrl = await getExistingRecipeImage(recipe.id, variationId);
      if (existingUrl) {
        return res.json({
          success: true,
          data: {
            recipeId: id,
            imageUrl: existingUrl,
            cached: true,
            variationId,
            generatedAt: new Date().toISOString(),
            provider: getImageGenerationProviderInfo(),
          },
        });
      }

      // Enqueue heavy image generation as a background job
      console.log(`[HOLO IMAGE API] Enqueuing image generation for recipe: ${recipe.title} (v${variationId})`);

      await enqueueImageJob({
        recipeId: recipe.id,
        recipeName: recipe.title,
        description: recipe.description || '',
        ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients.map((i: any) => typeof i === 'string' ? { name: i } : { name: i.name || '', quantity: i.quantity, unit: i.unit }) : [],
        mealType: recipe.meal_type,
        variationId,
        userId,
      });

      res.status(202).json({
        success: true,
        data: {
          recipeId: id,
          status: 'generating',
          variationId,
          provider: getImageGenerationProviderInfo(),
          message: 'Image generation started. Poll GET /api/recipes/:id/image for the result.',
        },
      });
    } catch (error: any) {
      console.error('[HOLO IMAGE API] Error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to generate recipe image',
      });
    }
  },

  /**
   * Regenerate recipe image with new variation
   * POST /api/recipes/:id/image/regenerate
   * 
   * Creates a new image variation for "Another photo" feature
   */
  regenerateRecipeImage: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { currentVariationId = 0 } = req.body;

      // Check if image generation is available
      if (!isHoloImageGenerationAvailable()) {
        return res.status(503).json({
          success: false,
          message: 'Image generation is not available. Configure OPENAI_API_KEY.',
          provider: getImageGenerationProviderInfo(),
        });
      }

      // Get recipe details
      const { data: recipe, error: fetchError } = await supabase
        .from('recipes')
        .select('id, title, description, ingredients, meal_type')
        .eq('id', id)
        .single();

      if (fetchError || !recipe) {
        return res.status(404).json({
          success: false,
          message: 'Recipe not found',
        });
      }

      // Regenerate with new variation
      console.log(`[HOLO IMAGE API] Regenerating image for recipe: ${recipe.title} (current v${currentVariationId})`);
      
      const imageResult = await regenerateRecipeImage({
        recipeId: recipe.id,
        recipeName: recipe.title,
        description: recipe.description || '',
        ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients : [],
        mealType: recipe.meal_type,
        variationId: currentVariationId,
      });

      res.json({
        success: true,
        data: {
          recipeId: id,
          imageUrl: imageResult.imageUrl,
          cached: imageResult.cached,
          variationId: imageResult.variationId,
          previousVariationId: currentVariationId,
          generatedAt: imageResult.generatedAt,
          provider: getImageGenerationProviderInfo(),
        },
      });
    } catch (error: any) {
      console.error('[HOLO IMAGE API] Regeneration error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to regenerate recipe image',
      });
    }
  },

  /**
   * Get cached recipe image
   * GET /api/recipes/:id/image
   * 
   * Returns cached image if available, or null
   */
  getRecipeImage: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const variationId = parseInt(req.query.variationId as string) || 0;

      const imageUrl = await getExistingRecipeImage(id, variationId);

      if (!imageUrl) {
        return res.status(404).json({
          success: false,
          message: 'No cached image found for this recipe',
          hint: 'Use POST /api/recipes/:id/image to generate an image',
        });
      }

      res.json({
        success: true,
        data: {
          recipeId: id,
          imageUrl,
          variationId,
          cached: true,
        },
      });
    } catch (error: any) {
      console.error('[HOLO IMAGE API] Get image error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get recipe image',
      });
    }
  },

  /**
   * Get image generation provider status
   * GET /api/recipes/image/status
   */
  getImageGenerationStatus: async (_req: AuthRequest, res: Response) => {
    try {
      const providerInfo = getImageGenerationProviderInfo();
      
      res.json({
        success: true,
        data: {
          available: providerInfo.available,
          primary: providerInfo.primary,
          fallback: providerInfo.fallback,
          features: {
            transparentPng: true,
            aspectRatio: '1:1',
            resolution: '1024x1024',
            style: 'HOLO FOOD LUX',
          },
        },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get image generation status',
      });
    }
  },

  /**
   * Create AI Suggestions session
   * POST /api/recipes/suggestions/session
   * Body: { lang, fromPantry?: boolean, tags?: string[] }
   * Returns: { sessionId }
   * 
   * NOTE: Session table may not exist - fallback to local session ID
   */
  createSuggestionSession: async (req: AuthRequest, res: Response) => {
    try {
      const { fromPantry, tags } = req.body;
      
      // Source of truth: user_settings.language
      const resolved = await resolveLanguage(req);
      const lang = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      
      try {
        const result = await recipeSuggestionsService.createSession({
          userId: req.user?.id,
          lang,
          fromPantry: fromPantry === true,
          tags: Array.isArray(tags) ? tags : [],
        });
        
        res.json({
          success: true,
          data: result,
        });
      } catch (dbError: any) {
        // If session table doesn't exist, return a local session ID
        // This allows the app to work without the session table
        console.warn('[SUGGESTIONS] Session table not available, using local session');
        const localSessionId = `local-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        res.json({
          success: true,
          data: { sessionId: localSessionId },
        });
      }
    } catch (error: any) {
      console.error('[SUGGESTIONS] Create session error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to create suggestion session',
      });
    }
  },

  /**
   * Get next batch of AI Suggestions (5 new recipes)
   * POST /api/recipes/suggestions/next
   * Body: { sessionId, count?: 5 }
   * Returns: { items: [5 recipe cards], sessionId, hasMore }
   * 
   * NOTE: If session table doesn't exist, falls back to random suggestions
   */
  getNextSuggestions: async (req: AuthRequest, res: Response) => {
    try {
      const { sessionId, count = 5, excludeIds = [] } = req.body;
      
      const explicitLang = (req.body as any)?.language || (req.body as any)?.lang || (req.body as any)?.preferences?.language || (req.query as any)?.lang;
      let lang: SupportedLanguageCode;
      if (explicitLang && isSupportedLanguage(String(explicitLang))) {
        lang = String(explicitLang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        lang = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }
      
      // If sessionId starts with 'local-', use the random suggestions endpoint instead
      // This handles the case when session table doesn't exist
      if (!sessionId || sessionId.startsWith('local-')) {
        console.log('[SUGGESTIONS] Using random suggestions (no session table)');
        
        // Get random suggestions from the library
        const suggestions = await recipeLibraryService.getSuggestions(
          [], // No pantry items
          lang,
          excludeIds,
          Math.min(count, 10)
        );
        
        // Format recipes for response
        const formattedRecipes = suggestions.map(r => ({
          id: r.id,
          title: r.title,
          description: r.description || '',
          image_url: r.image_url,
          prepTime: r.prep_time_minutes || 0,
          cookTime: r.cook_time_minutes || 0,
          servings: r.servings || 4,
          calories: r.calories ?? null,
          protein: r.protein ?? null,
          carbs: r.carbs ?? null,
          fats: r.fats ?? null,
          ...nutritionBasisFields(r),
          costPerServing: 0,
          ingredients: r.ingredients || [],
          steps: r.steps || [],
          tags: r.tags || [],
          meal_type: r.meal_type,
          diet_type: r.diet_type,
          ai_provider: 'Library',
        }));
        
        const totalCount = await recipeLibraryService.getRecipeCount();
        const hasMore = totalCount > (excludeIds.length + formattedRecipes.length);
        
        return res.json({
          success: true,
          data: {
            items: formattedRecipes,
            sessionId: sessionId || `local-${Date.now()}`,
            hasMore,
            totalExcluded: excludeIds.length,
          },
        });
      }
      
      // Get user's pantry items if authenticated
      let pantryItems: string[] = [];
      if (req.user?.id) {
        try {
          const { data: inventory } = await supabase
            .from('inventory_items')
            .select('name')
            .eq('user_id', req.user.id)
            .limit(50);
          
          if (inventory) {
            pantryItems = inventory.map(item => item.name);
          }
        } catch (invError) {
          console.warn('[SUGGESTIONS] Failed to fetch inventory:', invError);
        }
      }
      
      // NO AI - use database recipes only (recipes are fully free)
      try {
        const result = await recipeSuggestionsService.getNext({
          sessionId,
          count: Math.min(count, 5),
          pantryItems,
          lang,
        });
        
        res.json({
          success: true,
          data: result,
        });
      } catch (sessionError: any) {
        // If session lookup fails (table doesn't exist), fall back to random suggestions
        console.warn('[SUGGESTIONS] Session lookup failed, using random suggestions:', sessionError.message);
        
        const suggestions = await recipeLibraryService.getSuggestions(
          pantryItems,
          lang,
          [],
          Math.min(count, 10)
        );
        
        const formattedRecipes = suggestions.map(r => ({
          id: r.id,
          title: r.title,
          description: r.description || '',
          image_url: r.image_url,
          prepTime: r.prep_time_minutes || 0,
          cookTime: r.cook_time_minutes || 0,
          servings: r.servings || 4,
          calories: r.calories ?? null,
          protein: r.protein ?? null,
          carbs: r.carbs ?? null,
          fats: r.fats ?? null,
          ...nutritionBasisFields(r),
          costPerServing: 0,
          ingredients: r.ingredients || [],
          steps: r.steps || [],
          tags: r.tags || [],
          meal_type: r.meal_type,
          diet_type: r.diet_type,
          ai_provider: 'Library',
        }));
        
        const totalCount = await recipeLibraryService.getRecipeCount();
        
        res.json({
          success: true,
          data: {
            items: formattedRecipes,
            sessionId: `local-${Date.now()}`,
            hasMore: totalCount > formattedRecipes.length,
            totalExcluded: 0,
          },
        });
      }
    } catch (error: any) {
      console.error('[SUGGESTIONS] Get next error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get suggestions',
      });
    }
  },

  /**
   * Get random recipe suggestions from the END of the database
   * POST /api/recipes/suggestions/random
   * Body: { count?: 5, excludeIds?: string[] }
   * Returns: { items: [recipes], hasMore: boolean }
   * 
   * NO AI generation - just fetches random recipes from the database
   * Returns recipes from the "end" of the database (lower quality scores)
   * that users wouldn't normally see by scrolling
   */
  getRandomSuggestions: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    console.log('[RANDOM SUGGESTIONS] Fetching random recipes from database...');
    
    try {
      const { count = 5, excludeIds = [] } = req.body;
      
      const explicitLang = (req.body as any)?.language || (req.body as any)?.lang || (req.body as any)?.preferences?.language || (req.query as any)?.lang;
      let language: SupportedLanguageCode;
      if (explicitLang && isSupportedLanguage(String(explicitLang))) {
        language = String(explicitLang) as SupportedLanguageCode;
      } else {
        const resolved = await resolveLanguage(req);
        language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      }
      
      // Get random recipes from the library (from the end of the database)
      const suggestions = await recipeLibraryService.getSuggestions(
        [], // No pantry items - just get random recipes
        language,
        excludeIds,
        Math.min(count, 10) // Max 10 per request
      );
      
      // Format recipes for response
      const formattedRecipes = suggestions.map(r => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        // The batch weight is what puts the macros on a per-100 g footing; the
        // card quotes calories per serving without it, so a list mixing these
        // recipes with library ones showed two different bases side by side.
        total_weight_g: r.total_weight_g ?? null,
        calories_per_100g: r.calories_per_100g ?? null,
        protein_per_100g: r.protein_per_100g ?? null,
        carbs_per_100g: r.carbs_per_100g ?? null,
        fats_per_100g: r.fats_per_100g ?? null,
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        cuisine: r.cuisine,
        quality_score: r.quality_score,
        ai_provider: 'Library', // Indicate this is from local DB, not AI
        image_attribution: r.image_attribution,
      }));
      
      // Check if there are more recipes available
      const totalCount = await recipeLibraryService.getRecipeCount();
      const hasMore = totalCount > (excludeIds.length + formattedRecipes.length);
      
      const duration = Date.now() - startTime;
      console.log(`[RANDOM SUGGESTIONS] ✅ Fetched ${formattedRecipes.length} recipes in ${duration}ms`);
      
      res.json({
        success: true,
        data: {
          items: formattedRecipes,
          hasMore,
        },
      });
    } catch (error: any) {
      const duration = Date.now() - startTime;
      console.error(`[RANDOM SUGGESTIONS] Error after ${duration}ms:`, error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch suggestions',
      });
    }
  },

  /**
   * Find recipes from database matching selected ingredients and filters
   * POST /api/recipes/find-by-ingredients
   * Body: { ingredients: string[], filters?: { mealType, dietType, time, servings }, excludeIds?: string[], count?: 1 }
   * Returns: { items: [recipes], hasMore: boolean }
   * 
   * NO AI generation - searches the database for best matching recipes
   */
  findByIngredients: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    console.log('[FIND BY INGREDIENTS] Searching recipes by ingredients...');
    
    try {
      const {
        ingredients = [],
        requiredIngredients = [],
        filters = {},
        excludeIds = [],
        count = 1,
        // Set only by the member tapping "search without my diet" on the empty
        // state, so the one diet the base has no recipes for stops being a dead
        // end. Allergies are deliberately not overridable this way.
        ignoreProfileDiet = false,
      } = req.body;
      
      // Source of truth: user_settings.language
      const resolved = await resolveLanguage(req);
      const language = (isSupportedLanguage(resolved) ? resolved : 'en') as SupportedLanguageCode;
      
      // Get user's full inventory for prioritization (all locations: fridge, freezer, pantry, longTerm)
      let userInventory: string[] = [];
      let inventoryItems: Array<{ name: string; expiration_date: string | null; is_open: boolean }> = [];
      if (req.user?.id) {
        try {
          const { data: inventory } = await supabase
            .from('inventory_items')
            .select('name, expiration_date, is_open')
            .eq('user_id', req.user.id);
          
          if (inventory) {
            inventoryItems = inventory;
            userInventory = inventory.map(item => item.name.toLowerCase().trim());
            console.log(`[FIND BY INGREDIENTS] User has ${userInventory.length} inventory items`);
          }
        } catch (invError) {
          console.warn('[FIND BY INGREDIENTS] Failed to fetch inventory:', invError);
        }
      }
      
      // Combine selected ingredients with all user inventory for broader matching
      const allIngredients = [...new Set([...ingredients.map((i: string) => i.toLowerCase().trim()), ...userInventory])];
      
      // Extract all filter options
      const { mealType, dietType, time, servings, budgetLevel, excludeIngredients = [] } = filters;

      // The preferences set in the profile apply to every recipe we hand the
      // member, not only to the searches where they happened to re-pick them in
      // the filter panel. A vegetarian asking what to cook from their eggplant
      // was being offered chicken, because this path only ever read the panel.
      const { data: profileSettings } = req.user?.id
        ? await supabase
            .from('user_settings')
            .select('diet_type, allergies')
            .eq('user_id', req.user.id)
            .maybeSingle()
        : { data: null };

      // A diet is a preference: a filter sent with the request wins, so looking
      // a dish up for someone else stays possible.
      let effectiveDietType = libraryDietFilter(dietType);
      if (!effectiveDietType && !ignoreProfileDiet) {
        effectiveDietType = libraryDietFilter(profileSettings?.diet_type);
      }
      if (ignoreProfileDiet) effectiveDietType = '';

      // An allergy is not a preference. It is read from the profile only, it is
      // never taken from the request, and nothing in the request can switch it
      // off — including the diet override above.
      const allergens = profileAllergens(profileSettings?.allergies);
      
      console.log(`[FIND BY INGREDIENTS] All ingredients: ${ingredients.join(', ')}`);
      console.log(`[FIND BY INGREDIENTS] Required ingredients (user selected): ${requiredIngredients.join(', ')}`);
      console.log(`[FIND BY INGREDIENTS] Total ingredients (including inventory): ${allIngredients.length}`);
      console.log(`[FIND BY INGREDIENTS] Filters: mealType=${mealType}, dietType=${dietType}, time=${time}, servings=${servings}, budgetLevel=${budgetLevel}`);
      console.log(`[FIND BY INGREDIENTS] Excluded ingredients: ${excludeIngredients.join(', ')}`);
      console.log(`[FIND BY INGREDIENTS] Excluding ${excludeIds.length} recipes`);
      console.log(`[FIND BY INGREDIENTS] Language: ${language}`);
      
      // Common ingredient name mappings (bidirectional: multilingual <-> English)
      // This helps match ingredient names across languages
      // Includes both singular and plural forms
      const ingredientMappings: Record<string, string[]> = {
        // Ukrainian/Russian to English (singular and plural forms)
        'кабачок': ['zucchini', 'courgette', 'squash'],
        'кабачки': ['zucchini', 'courgette', 'squash'],
        'часник': ['garlic'],
        'цибуля': ['onion', 'onions'],
        'цибулі': ['onion', 'onions'],
        'морква': ['carrot', 'carrots'],
        'моркви': ['carrot', 'carrots'],
        'картопля': ['potato', 'potatoes'],
        'картоплі': ['potato', 'potatoes'],
        'помідор': ['tomato', 'tomatoes'],
        'помідори': ['tomato', 'tomatoes'],
        'огірок': ['cucumber', 'cucumbers'],
        'огірки': ['cucumber', 'cucumbers'],
        'перець': ['pepper', 'bell pepper', 'peppers'],
        'перці': ['pepper', 'bell pepper', 'peppers'],
        'капуста': ['cabbage'],
        'броколі': ['broccoli'],
        'баклажан': ['eggplant', 'aubergine'],
        'баклажани': ['eggplant', 'aubergine'],
        'гриби': ['mushroom', 'mushrooms'],
        'гриб': ['mushroom'],
        'шпинат': ['spinach'],
        'салат': ['lettuce', 'salad'],
        'кукурудза': ['corn'],
        'горох': ['pea', 'peas'],
        'квасоля': ['bean', 'beans'],
        'рис': ['rice'],
        'макарони': ['pasta', 'macaroni'],
        'хліб': ['bread'],
        'молоко': ['milk'],
        'сир': ['cheese'],
        'яйце': ['egg', 'eggs'],
        'яйця': ['egg', 'eggs'],
        'масло': ['butter', 'oil'],
        'курка': ['chicken'],
        'курятина': ['chicken'],
        'яловичина': ['beef'],
        'свинина': ['pork'],
        'риба': ['fish'],
        'лосось': ['salmon'],
        'креветки': ['shrimp', 'prawn', 'prawns'],
        'сіль': ['salt'],
        'цукор': ['sugar'],
        'борошно': ['flour'],
        'вершки': ['cream'],
        'сметана': ['sour cream'],
        'йогурт': ['yogurt'],
        'лимон': ['lemon', 'lemons'],
        'лимони': ['lemon', 'lemons'],
        'апельсин': ['orange', 'oranges'],
        'апельсини': ['orange', 'oranges'],
        'яблуко': ['apple', 'apples'],
        'яблука': ['apple', 'apples'],
        'банан': ['banana', 'bananas'],
        'банани': ['banana', 'bananas'],
        'мандарин': ['mandarin', 'tangerine', 'clementine', 'orange'],
        'мандарини': ['mandarin', 'tangerine', 'clementine', 'orange'],
        'полуниця': ['strawberry', 'strawberries'],
        'полуниці': ['strawberry', 'strawberries'],
        'ананас': ['pineapple'],
        'кокос': ['coconut'],
        'селера': ['celery'],
        'стручок': ['green bean', 'string bean'],
        'стручки': ['green bean', 'string bean', 'green beans'],
        // Russian forms (family members may store items in Russian)
        'бананы': ['banana', 'bananas'],
        'мандарины': ['mandarin', 'tangerine', 'clementine', 'orange'],
        'помидор': ['tomato', 'tomatoes'],
        'помидоры': ['tomato', 'tomatoes'],
        'яблоко': ['apple', 'apples'],
        'яблоки': ['apple', 'apples'],
        'апельсины': ['orange', 'oranges'],
        'морковь': ['carrot', 'carrots'],
        'картошка': ['potato', 'potatoes'],
        'картофель': ['potato', 'potatoes'],
        'лук': ['onion', 'onions'],
        'чеснок': ['garlic'],
        'огурец': ['cucumber', 'cucumbers'],
        'огурцы': ['cucumber', 'cucumbers'],
        'перец': ['pepper', 'bell pepper', 'peppers'],
        'грибы': ['mushroom', 'mushrooms'],
        'яйца': ['egg', 'eggs'],
        'яйцо': ['egg'],
        'сыр': ['cheese'],
        'курица': ['chicken'],
        'говядина': ['beef'],
        'рыба': ['fish'],
        'мука': ['flour'],
        'сахар': ['sugar'],
        'соль': ['salt'],
        'сливки': ['cream'],
        'хлеб': ['bread'],
        'макароны': ['pasta', 'macaroni'],
        'клубника': ['strawberry', 'strawberries'],
        // Fruits (Ukrainian + shared with Russian)
        'вишня': ['cherry', 'cherries'],
        'вишні': ['cherry', 'cherries'],
        'черешня': ['sweet cherry', 'cherry', 'cherries'],
        'груша': ['pear', 'pears'],
        'груші': ['pear', 'pears'],
        'слива': ['plum', 'plums'],
        'сливи': ['plum', 'plums'],
        'малина': ['raspberry', 'raspberries'],
        'чорниця': ['blueberry', 'blueberries'],
        'виноград': ['grape', 'grapes'],
        'персик': ['peach', 'peaches'],
        'персики': ['peach', 'peaches'],
        'абрикос': ['apricot', 'apricots'],
        'абрикоси': ['apricot', 'apricots'],
        'ківі': ['kiwi'],
        'диня': ['melon', 'cantaloupe'],
        'кавун': ['watermelon'],
        'манго': ['mango'],
        'гранат': ['pomegranate'],
        // Vegetables & other (Ukrainian + shared)
        'буряк': ['beet', 'beetroot', 'beets'],
        'гарбуз': ['pumpkin', 'squash'],
        'нут': ['chickpea', 'chickpeas'],
        'сочевиця': ['lentil', 'lentils'],
        'мед': ['honey'],
        'оцет': ['vinegar'],
        'імбир': ['ginger'],
        'авокадо': ['avocado'],
        'тофу': ['tofu'],
        // Russian-only forms (where different from Ukrainian)
        'черника': ['blueberry', 'blueberries'],
        'свёкла': ['beet', 'beetroot', 'beets'],
        'свекла': ['beet', 'beetroot', 'beets'],
        'тыква': ['pumpkin', 'squash'],
        // Lithuanian to English
        'jautiena': ['beef'],
        'jautienos': ['beef'],
        'vištiena': ['chicken'],
        'vištienos': ['chicken'],
        'kiauliena': ['pork'],
        'kiaulienos': ['pork'],
        'žuvis': ['fish'],
        'žuvies': ['fish'],
        'lašiša': ['salmon'],
        'lašišos': ['salmon'],
        'kumpis': ['ham'],
        'kumpio': ['ham'],
        'dešra': ['sausage'],
        'dešros': ['sausage'],
        'pienas': ['milk'],
        'pieno': ['milk'],
        'sūris': ['cheese'],
        'sūrio': ['cheese'],
        'sviestas': ['butter'],
        'sviesto': ['butter'],
        'kiaušiniai': ['egg', 'eggs'],
        'kiaušinių': ['egg', 'eggs'],
        'kiaušinis': ['egg'],
        'jogurtas': ['yogurt'],
        'jogurto': ['yogurt'],
        'grietinė': ['sour cream'],
        'grietinės': ['sour cream'],
        'grietinėlė': ['cream'],
        'grietinėlės': ['cream'],
        'varškė': ['cottage cheese'],
        'varškės': ['cottage cheese'],
        'druska': ['salt'],
        'druskos': ['salt'],
        'cukrus': ['sugar'],
        'cukraus': ['sugar'],
        'miltai': ['flour'],
        'miltų': ['flour'],
        'ryžiai': ['rice'],
        'ryžių': ['rice'],
        'makaronai': ['pasta'],
        'makaronų': ['pasta'],
        'duona': ['bread'],
        'duonos': ['bread'],
        'obuolys': ['apple', 'apples'],
        'obuolių': ['apple', 'apples'],
        'obuoliai': ['apple', 'apples'],
        'bananų': ['banana', 'bananas'],
        'bananai': ['banana', 'bananas'],
        'apelsinas': ['orange', 'oranges'],
        'apelsinų': ['orange', 'oranges'],
        'apelsinai': ['orange', 'oranges'],
        'citrina': ['lemon', 'lemons'],
        'citrinos': ['lemon', 'lemons'],
        'pomidoras': ['tomato', 'tomatoes'],
        'pomidorų': ['tomato', 'tomatoes'],
        'pomidorai': ['tomato', 'tomatoes'],
        'bulvė': ['potato', 'potatoes'],
        'bulvių': ['potato', 'potatoes'],
        'bulvės': ['potato', 'potatoes'],
        'svogūnas': ['onion', 'onions'],
        'svogūnų': ['onion', 'onions'],
        'svogūnai': ['onion', 'onions'],
        'česnakas': ['garlic'],
        'česnako': ['garlic'],
        'morka': ['carrot', 'carrots'],
        'morkų': ['carrot', 'carrots'],
        'morkos': ['carrot', 'carrots'],
        'agurkas': ['cucumber', 'cucumbers'],
        'agurkų': ['cucumber', 'cucumbers'],
        'agurkai': ['cucumber', 'cucumbers'],
        'kopūstas': ['cabbage'],
        'kopūsto': ['cabbage'],
        'brokoliai': ['broccoli'],
        'brokolių': ['broccoli'],
        'špinatai': ['spinach'],
        'špinatų': ['spinach'],
        'grybai': ['mushroom', 'mushrooms'],
        'grybų': ['mushroom', 'mushrooms'],
        'pupelės': ['bean', 'beans'],
        'pupelių': ['bean', 'beans'],
        'lęšiai': ['lentil', 'lentils'],
        'lęšių': ['lentil', 'lentils'],
        'avinžirniai': ['chickpea', 'chickpeas'],
        'avinžirnių': ['chickpea', 'chickpeas'],
        'žirniai': ['pea', 'peas'],
        'žirnių': ['pea', 'peas'],
        'braškė': ['strawberry', 'strawberries'],
        'braškių': ['strawberry', 'strawberries'],
        'braškės': ['strawberry', 'strawberries'],
        'vyšnia': ['cherry', 'cherries'],
        'vyšnių': ['cherry', 'cherries'],
        'vyšnios': ['cherry', 'cherries'],
        'vynuogė': ['grape', 'grapes'],
        'vynuogių': ['grape', 'grapes'],
        'medus': ['honey'],
        'medaus': ['honey'],
        'actas': ['vinegar'],
        'acto': ['vinegar'],
        'imbieras': ['ginger'],
        'imbiero': ['ginger'],
        'aliejus': ['oil'],
        'aliejaus': ['oil'],
        'avokadas': ['avocado'],
        'avokado': ['avocado'],
        'šokoladas': ['chocolate'],
        'šokolado': ['chocolate'],
        'arbata': ['tea'],
        'arbatos': ['tea'],
        'kava': ['coffee'],
        'kavos': ['coffee'],
        'sultys': ['juice'],
        'sulčių': ['juice'],
        'ledai': ['ice cream'],
        'ledų': ['ice cream'],
        // Polish to English
        'wołowina': ['beef'],
        'wołowiny': ['beef'],
        'kurczak': ['chicken'],
        'kurczaka': ['chicken'],
        'wieprzowina': ['pork'],
        'wieprzowiny': ['pork'],
        'ryba': ['fish'],
        'ryby': ['fish'],
        'łosoś': ['salmon'],
        'łososia': ['salmon'],
        'szynka': ['ham'],
        'szynki': ['ham'],
        'kiełbasa': ['sausage'],
        'kiełbasy': ['sausage'],
        'mleko': ['milk'],
        'mleka': ['milk'],
        'ser': ['cheese'],
        'sera': ['cheese'],
        'masło': ['butter'],
        'masła': ['butter'],
        'jajka': ['egg', 'eggs'],
        'jajek': ['egg', 'eggs'],
        'jajko': ['egg'],
        'jogurt': ['yogurt'],
        'jogurtu': ['yogurt'],
        'śmietana': ['sour cream'],
        'śmietany': ['sour cream'],
        'twaróg': ['cottage cheese'],
        'twarogu': ['cottage cheese'],
        'sól': ['salt'],
        'soli': ['salt'],
        'cukier': ['sugar'],
        'cukru': ['sugar'],
        'mąka': ['flour'],
        'mąki': ['flour'],
        'ryż': ['rice'],
        'ryżu': ['rice'],
        'makaron': ['pasta'],
        'makaronu': ['pasta'],
        'chleb': ['bread'],
        'chleba': ['bread'],
        'jabłko': ['apple', 'apples'],
        'jabłka': ['apple', 'apples'],
        'jabłek': ['apple', 'apples'],
        'pomidor': ['tomato', 'tomatoes'],
        'pomidory': ['tomato', 'tomatoes'],
        'pomidorów': ['tomato', 'tomatoes'],
        'ziemniak': ['potato', 'potatoes'],
        'ziemniaki': ['potato', 'potatoes'],
        'ziemniaków': ['potato', 'potatoes'],
        'cebula': ['onion', 'onions'],
        'cebuli': ['onion', 'onions'],
        'czosnek': ['garlic'],
        'czosnku': ['garlic'],
        'marchew': ['carrot', 'carrots'],
        'marchwi': ['carrot', 'carrots'],
        'ogórek': ['cucumber', 'cucumbers'],
        'ogórka': ['cucumber', 'cucumbers'],
        'kapusta': ['cabbage'],
        'kapusty': ['cabbage'],
        'brokuł': ['broccoli'],
        'brokułu': ['broccoli'],
        'szpinak': ['spinach'],
        'szpinaku': ['spinach'],
        'grzyby': ['mushroom', 'mushrooms'],
        'grzybów': ['mushroom', 'mushrooms'],
        'fasola': ['bean', 'beans'],
        'fasoli': ['bean', 'beans'],
        'soczewica': ['lentil', 'lentils'],
        'soczewicy': ['lentil', 'lentils'],
        'ciecierzyca': ['chickpea', 'chickpeas'],
        'ciecierzycy': ['chickpea', 'chickpeas'],
        'groch': ['pea', 'peas'],
        'grochu': ['pea', 'peas'],
        'truskawka': ['strawberry', 'strawberries'],
        'truskawki': ['strawberry', 'strawberries'],
        'truskawek': ['strawberry', 'strawberries'],
        'wiśnia': ['cherry', 'cherries'],
        'wiśni': ['cherry', 'cherries'],
        'winogrono': ['grape', 'grapes'],
        'winogron': ['grape', 'grapes'],
        'miód': ['honey'],
        'miodu': ['honey'],
        'ocet': ['vinegar'],
        'octu': ['vinegar'],
        'imbir': ['ginger'],
        'imbiru': ['ginger'],
        'olej': ['oil'],
        'oleju': ['oil'],
        'czekolada': ['chocolate'],
        'czekolady': ['chocolate'],
        'herbata': ['tea'],
        'herbaty': ['tea'],
        'kawa': ['coffee'],
        'kawy': ['coffee'],
        // Romanian to English
        'vită': ['beef'],
        'vițel': ['beef'],
        'pui': ['chicken'],
        'porc': ['pork'],
        'porcului': ['pork'],
        'pește': ['fish'],
        'peștelui': ['fish'],
        'somon': ['salmon'],
        'somonului': ['salmon'],
        'șuncă': ['ham'],
        'șuncii': ['ham'],
        'cârnați': ['sausage'],
        'cârnațior': ['sausage'],
        'lapte': ['milk'],
        'laptelui': ['milk'],
        'brânză': ['cheese'],
        'brânzei': ['cheese'],
        'unt': ['butter'],
        'untului': ['butter'],
        'ouă': ['egg', 'eggs'],
        'ouălor': ['egg', 'eggs'],
        'iaurt': ['yogurt'],
        'iaurtului': ['yogurt'],
        'smântână': ['sour cream'],
        'smântânii': ['sour cream'],
        'sare': ['salt'],
        'sării': ['salt'],
        'zahăr': ['sugar'],
        'zahărului': ['sugar'],
        'făină': ['flour'],
        'făinii': ['flour'],
        'orez': ['rice'],
        'orezului': ['rice'],
        'paste': ['pasta'],
        'pastelor': ['pasta'],
        'pâine': ['bread'],
        'pâinii': ['bread'],
        'roșie': ['tomato', 'tomatoes'],
        'roșii': ['tomato', 'tomatoes'],
        'cartof': ['potato', 'potatoes'],
        'cartofi': ['potato', 'potatoes'],
        'cartofilor': ['potato', 'potatoes'],
        'ceapă': ['onion', 'onions'],
        'cepei': ['onion', 'onions'],
        'usturoi': ['garlic'],
        'usturoiului': ['garlic'],
        'morcov': ['carrot', 'carrots'],
        'morcovi': ['carrot', 'carrots'],
        'morcovilor': ['carrot', 'carrots'],
        'castravete': ['cucumber', 'cucumbers'],
        'castraveți': ['cucumber', 'cucumbers'],
        'varză': ['cabbage'],
        'verzei': ['cabbage'],
        'ciuperci': ['mushroom', 'mushrooms'],
        'ciupercilor': ['mushroom', 'mushrooms'],
        'fasole': ['bean', 'beans'],
        'fasolei': ['bean', 'beans'],
        'linte': ['lentil', 'lentils'],
        'lintei': ['lentil', 'lentils'],
        'năut': ['chickpea', 'chickpeas'],
        'năutului': ['chickpea', 'chickpeas'],
        'mazăre': ['pea', 'peas'],
        'mazării': ['pea', 'peas'],
        'căpșună': ['strawberry', 'strawberries'],
        'căpșuni': ['strawberry', 'strawberries'],
        'cireașă': ['cherry', 'cherries'],
        'cireșe': ['cherry', 'cherries'],
        'strugure': ['grape', 'grapes'],
        'struguri': ['grape', 'grapes'],
        'miere': ['honey'],
        'mierii': ['honey'],
        'oțet': ['vinegar'],
        'oțetului': ['vinegar'],
        'ghimbir': ['ginger'],
        'ghimbirului': ['ginger'],
        'ulei': ['oil'],
        'uleiului': ['oil'],
        'ciocolată': ['chocolate'],
        'ciocolatei': ['chocolate'],
        'ceai': ['tea'],
        'ceaiului': ['tea'],
        'cafea': ['coffee'],
        'cafelei': ['coffee'],
        // German to English
        'rindfleisch': ['beef'],
        'hähnchen': ['chicken'],
        'hühnchen': ['chicken'],
        'schweinefleisch': ['pork'],
        'fisch': ['fish'],
        'lachs': ['salmon'],
        'schinken': ['ham'],
        'wurst': ['sausage'],
        'milch': ['milk'],
        'käse': ['cheese'],
        'eier': ['egg', 'eggs'],
        'ei': ['egg'],
        'joghurt': ['yogurt'],
        'sahne': ['cream'],
        'salz': ['salt'],
        'zucker': ['sugar'],
        'mehl': ['flour'],
        'reis': ['rice'],
        'nudeln': ['pasta', 'noodles'],
        'brot': ['bread'],
        'tomate': ['tomato', 'tomatoes'],
        'tomaten': ['tomato', 'tomatoes'],
        'kartoffel': ['potato', 'potatoes'],
        'kartoffeln': ['potato', 'potatoes'],
        'zwiebel': ['onion', 'onions'],
        'zwiebeln': ['onion', 'onions'],
        'knoblauch': ['garlic'],
        'karotte': ['carrot', 'carrots'],
        'karotten': ['carrot', 'carrots'],
        'möhre': ['carrot', 'carrots'],
        'möhren': ['carrot', 'carrots'],
        'gurke': ['cucumber', 'cucumbers'],
        'gurken': ['cucumber', 'cucumbers'],
        'kohl': ['cabbage'],
        'pilz': ['mushroom', 'mushrooms'],
        'pilze': ['mushroom', 'mushrooms'],
        'bohne': ['bean', 'beans'],
        'bohnen': ['bean', 'beans'],
        'linse': ['lentil', 'lentils'],
        'linsen': ['lentil', 'lentils'],
        'kichererbse': ['chickpea', 'chickpeas'],
        'kichererbsen': ['chickpea', 'chickpeas'],
        'erbse': ['pea', 'peas'],
        'erbsen': ['pea', 'peas'],
        'erdbeere': ['strawberry', 'strawberries'],
        'erdbeeren': ['strawberry', 'strawberries'],
        'kirsche': ['cherry', 'cherries'],
        'kirschen': ['cherry', 'cherries'],
        'traube': ['grape', 'grapes'],
        'trauben': ['grape', 'grapes'],
        'apfel': ['apple', 'apples'],
        'äpfel': ['apple', 'apples'],
        'honig': ['honey'],
        'essig': ['vinegar'],
        'ingwer': ['ginger'],
        'öl': ['oil'],
        // Spanish to English
        'ternera': ['beef'],
        'res': ['beef'],
        'carne de res': ['beef'],
        'pollo': ['chicken'],
        'cerdo': ['pork'],
        'pescado': ['fish'],
        'salmón': ['salmon'],
        'jamón': ['ham'],
        'leche': ['milk'],
        'queso': ['cheese'],
        'mantequilla': ['butter'],
        'huevo': ['egg', 'eggs'],
        'huevos': ['egg', 'eggs'],
        'yogur': ['yogurt'],
        'nata': ['cream'],
        'sal': ['salt'],
        'azúcar': ['sugar'],
        'harina': ['flour'],
        'arroz': ['rice'],
        'pan': ['bread'],
        'patata': ['potato', 'potatoes'],
        'patatas': ['potato', 'potatoes'],
        'cebolla': ['onion', 'onions'],
        'cebollas': ['onion', 'onions'],
        'ajo': ['garlic'],
        'zanahoria': ['carrot', 'carrots'],
        'zanahorias': ['carrot', 'carrots'],
        'pepino': ['cucumber', 'cucumbers'],
        'pepinos': ['cucumber', 'cucumbers'],
        'col': ['cabbage'],
        'champiñón': ['mushroom', 'mushrooms'],
        'champiñones': ['mushroom', 'mushrooms'],
        'judía': ['bean', 'beans'],
        'judías': ['bean', 'beans'],
        'frijol': ['bean', 'beans'],
        'frijoles': ['bean', 'beans'],
        'lenteja': ['lentil', 'lentils'],
        'lentejas': ['lentil', 'lentils'],
        'garbanzo': ['chickpea', 'chickpeas'],
        'garbanzos': ['chickpea', 'chickpeas'],
        'guisante': ['pea', 'peas'],
        'guisantes': ['pea', 'peas'],
        'fresa': ['strawberry', 'strawberries'],
        'fresas': ['strawberry', 'strawberries'],
        'cereza': ['cherry', 'cherries'],
        'cerezas': ['cherry', 'cherries'],
        'uva': ['grape', 'grapes'],
        'uvas': ['grape', 'grapes'],
        'manzana': ['apple', 'apples'],
        'manzanas': ['apple', 'apples'],
        'miel': ['honey'],
        'vinagre': ['vinegar'],
        'jengibre': ['ginger'],
        'aceite': ['oil'],
        // Italian to English
        'manzo': ['beef'],
        'maiale': ['pork'],
        'pesce': ['fish'],
        'salmone': ['salmon'],
        'prosciutto': ['ham'],
        'latte': ['milk'],
        'formaggio': ['cheese'],
        'burro': ['butter'],
        'uovo': ['egg', 'eggs'],
        'uova': ['egg', 'eggs'],
        'panna': ['cream'],
        'sale': ['salt'],
        'zucchero': ['sugar'],
        'farina': ['flour'],
        'riso': ['rice'],
        'pane': ['bread'],
        'pomodoro': ['tomato', 'tomatoes'],
        'pomodori': ['tomato', 'tomatoes'],
        'cipolla': ['onion', 'onions'],
        'cipolle': ['onion', 'onions'],
        'aglio': ['garlic'],
        'carota': ['carrot', 'carrots'],
        'carote': ['carrot', 'carrots'],
        'cetriolo': ['cucumber', 'cucumbers'],
        'cetrioli': ['cucumber', 'cucumbers'],
        'cavolo': ['cabbage'],
        'fungo': ['mushroom', 'mushrooms'],
        'funghi': ['mushroom', 'mushrooms'],
        'fagioli': ['bean', 'beans'],
        'lenticchie': ['lentil', 'lentils'],
        'ceci': ['chickpea', 'chickpeas'],
        'pisello': ['pea', 'peas'],
        'piselli': ['pea', 'peas'],
        'fragola': ['strawberry', 'strawberries'],
        'fragole': ['strawberry', 'strawberries'],
        'ciliegia': ['cherry', 'cherries'],
        'ciliegie': ['cherry', 'cherries'],
        'mela': ['apple', 'apples'],
        'mele': ['apple', 'apples'],
        'miele': ['honey'],
        'aceto': ['vinegar'],
        'zenzero': ['ginger'],
        'olio': ['oil'],
        // French to English
        'boeuf': ['beef'],
        'bœuf': ['beef'],
        'poulet': ['chicken'],
        'agneau': ['lamb'],
        'poisson': ['fish'],
        'saumon': ['salmon'],
        'thon': ['tuna'],
        'jambon': ['ham'],
        'lait': ['milk'],
        'fromage': ['cheese'],
        'beurre': ['butter'],
        'oeuf': ['egg', 'eggs'],
        'oeufs': ['egg', 'eggs'],
        'œuf': ['egg', 'eggs'],
        'œufs': ['egg', 'eggs'],
        'yaourt': ['yogurt'],
        'crème': ['cream'],
        'sel': ['salt'],
        'sucre': ['sugar'],
        'farine': ['flour'],
        'riz': ['rice'],
        'pâtes': ['pasta'],
        'pain': ['bread'],
        'pomme de terre': ['potato', 'potatoes'],
        'pommes de terre': ['potato', 'potatoes'],
        'oignon': ['onion', 'onions'],
        'oignons': ['onion', 'onions'],
        'ail': ['garlic'],
        'carotte': ['carrot', 'carrots'],
        'carottes': ['carrot', 'carrots'],
        'concombre': ['cucumber', 'cucumbers'],
        'concombres': ['cucumber', 'cucumbers'],
        'chou': ['cabbage'],
        'champignon': ['mushroom', 'mushrooms'],
        'champignons': ['mushroom', 'mushrooms'],
        'haricot': ['bean', 'beans'],
        'haricots': ['bean', 'beans'],
        'lentille': ['lentil', 'lentils'],
        'lentilles': ['lentil', 'lentils'],
        'pois chiche': ['chickpea', 'chickpeas'],
        'pois chiches': ['chickpea', 'chickpeas'],
        'petit pois': ['pea', 'peas'],
        'fraise': ['strawberry', 'strawberries'],
        'fraises': ['strawberry', 'strawberries'],
        'cerise': ['cherry', 'cherries'],
        'cerises': ['cherry', 'cherries'],
        'pomme': ['apple', 'apples'],
        'pommes': ['apple', 'apples'],
        'vinaigre': ['vinegar'],
        'gingembre': ['ginger'],
        'huile': ['oil'],
        // English to all languages (reverse mappings for bidirectional matching)
        'apple': ['яблуко', 'яблука', 'jabłko', 'jabłka', 'obuolys', 'obuoliai', 'măr', 'mere', 'apfel', 'äpfel', 'manzana', 'manzanas', 'mela', 'mele', 'pomme', 'pommes'],
        'apples': ['яблуко', 'яблука', 'jabłko', 'jabłka', 'obuolys', 'obuoliai', 'măr', 'mere', 'apfel', 'äpfel', 'manzana', 'manzanas', 'mela', 'mele', 'pomme', 'pommes'],
        'banana': ['банан', 'банани', 'bananas', 'bananai'],
        'bananas': ['банан', 'банани'],
        'orange': ['апельсин', 'апельсини', 'pomarańcza', 'apelsinas', 'apelsinai', 'portocală', 'naranja', 'arancia', 'orange'],
        'oranges': ['апельсин', 'апельсини', 'pomarańcza', 'apelsinas', 'apelsinai', 'portocală', 'naranja', 'arancia'],
        'lemon': ['лимон', 'лимони', 'cytryna', 'citrina', 'lămâie', 'limón', 'citron', 'zitrone', 'limone'],
        'lemons': ['лимон', 'лимони', 'cytryna', 'citrina', 'lămâie', 'limón', 'citron', 'zitrone', 'limone'],
        'tomato': ['помідор', 'помідори', 'pomidor', 'pomidory', 'pomidoras', 'pomidorai', 'roșie', 'roșii', 'tomate', 'tomaten', 'pomodoro', 'pomodori'],
        'tomatoes': ['помідор', 'помідори', 'pomidor', 'pomidory', 'pomidoras', 'pomidorai', 'roșie', 'roșii', 'tomate', 'tomaten', 'pomodoro', 'pomodori'],
        'potato': ['картопля', 'картоплі', 'ziemniak', 'ziemniaki', 'bulvė', 'bulvės', 'cartof', 'cartofi', 'kartoffel', 'kartoffeln', 'patata', 'patatas', 'pomme de terre'],
        'potatoes': ['картопля', 'картоплі', 'ziemniak', 'ziemniaki', 'bulvė', 'bulvės', 'cartof', 'cartofi', 'kartoffel', 'kartoffeln', 'patata', 'patatas', 'pommes de terre'],
        'onion': ['цибуля', 'цибулі', 'cebula', 'svogūnas', 'svogūnai', 'ceapă', 'zwiebel', 'zwiebeln', 'cebolla', 'cipolla', 'oignon'],
        'onions': ['цибуля', 'цибулі', 'cebula', 'svogūnas', 'svogūnai', 'ceapă', 'zwiebel', 'zwiebeln', 'cebolla', 'cipolle', 'oignons'],
        'garlic': ['часник', 'czosnek', 'česnakas', 'usturoi', 'knoblauch', 'ajo', 'aglio', 'ail'],
        'carrot': ['морква', 'моркви', 'marchew', 'morka', 'morkos', 'morcov', 'morcovi', 'karotte', 'möhre', 'zanahoria', 'carota', 'carotte'],
        'carrots': ['морква', 'моркви', 'marchew', 'morka', 'morkos', 'morcov', 'morcovi', 'karotten', 'möhren', 'zanahorias', 'carote', 'carottes'],
        'cucumber': ['огірок', 'огірки', 'ogórek', 'agurkas', 'agurkai', 'castravete', 'castraveți', 'gurke', 'pepino', 'cetriolo', 'concombre'],
        'cucumbers': ['огірок', 'огірки', 'ogórek', 'agurkas', 'agurkai', 'castravete', 'castraveți', 'gurken', 'pepinos', 'cetrioli', 'concombres'],
        'pepper': ['перець', 'перці', 'papryka', 'paprika'],
        'peppers': ['перець', 'перці', 'papryka', 'paprika'],
        'cabbage': ['капуста', 'kapusta', 'kopūstas', 'varză', 'kohl', 'col', 'cavolo', 'chou'],
        'broccoli': ['броколі', 'brokuł', 'brokoliai', 'broccoli'],
        'spinach': ['шпинат', 'szpinak', 'špinatai', 'spanac', 'spinat', 'espinaca', 'spinaci', 'épinard'],
        'lettuce': ['салат', 'sałata', 'salotos', 'salată', 'lattuga', 'laitue', 'lechuga'],
        'corn': ['кукурудза', 'kukurydza', 'kukurūzai', 'porumb', 'mais', 'maíz'],
        'mushroom': ['гриб', 'гриби', 'grzyby', 'grybai', 'ciuperci', 'pilz', 'champiñón', 'fungo', 'champignon'],
        'mushrooms': ['гриб', 'гриби', 'grzyby', 'grybai', 'ciuperci', 'pilze', 'champiñones', 'funghi', 'champignons'],
        'egg': ['яйце', 'яйця', 'jajko', 'jajka', 'kiaušinis', 'kiaušiniai', 'ouă', 'ei', 'huevo', 'uovo', 'oeuf'],
        'eggs': ['яйце', 'яйця', 'jajka', 'kiaušiniai', 'ouă', 'eier', 'huevos', 'uova', 'oeufs'],
        'milk': ['молоко', 'mleko', 'pienas', 'lapte', 'milch', 'leche', 'latte', 'lait'],
        'cheese': ['сир', 'ser', 'sūris', 'brânză', 'käse', 'queso', 'formaggio', 'fromage'],
        'butter': ['масло', 'masło', 'sviestas', 'unt', 'mantequilla', 'burro', 'beurre'],
        'chicken': ['курка', 'курятина', 'куряча грудка', 'куряче філе', 'kurczak', 'vištiena', 'pui', 'hähnchen', 'pollo', 'poulet'],
        'chicken breast': ['куряча грудка', 'куряче філе', 'vištienos krūtinėlė'],
        'chicken fillet': ['куряча грудка', 'куряче філе'],
        'chicken file': ['куряча грудка', 'куряче філе'],
        'куряча грудка': ['chicken breast', 'chicken fillet', 'chicken file'],
        'куряче філе': ['chicken breast', 'chicken fillet', 'chicken file'],
        'beef': ['яловичина', 'wołowina', 'jautiena', 'vită', 'rindfleisch', 'ternera', 'manzo', 'boeuf', 'bœuf'],
        'pork': ['свинина', 'wieprzowina', 'kiauliena', 'porc', 'schweinefleisch', 'cerdo', 'maiale'],
        'fish': ['риба', 'ryba', 'žuvis', 'pește', 'fisch', 'pescado', 'pesce', 'poisson'],
        'salmon': ['лосось', 'łosoś', 'lašiša', 'somon', 'lachs', 'salmón', 'salmone', 'saumon'],
        'rice': ['рис', 'ryż', 'ryžiai', 'orez', 'reis', 'arroz', 'riso', 'riz'],
        'pasta': ['макарони', 'makaron', 'makaronai', 'paste', 'nudeln', 'pâtes'],
        'bread': ['хліб', 'chleb', 'duona', 'pâine', 'brot', 'pan', 'pane', 'pain'],
        'flour': ['борошно', 'mąka', 'miltai', 'făină', 'mehl', 'harina', 'farina', 'farine'],
        'sugar': ['цукор', 'cukier', 'cukrus', 'zahăr', 'zucker', 'azúcar', 'zucchero', 'sucre'],
        'salt': ['сіль', 'sól', 'druska', 'sare', 'salz', 'sal', 'sale', 'sel'],
        'cream': ['вершки', 'grietinėlė', 'sahne', 'nata', 'panna', 'crème'],
        'yogurt': ['йогурт', 'jogurt', 'jogurtas', 'iaurt', 'joghurt', 'yogur', 'yaourt'],
        'pineapple': ['ананас', 'ananas'],
        'coconut': ['кокос', 'kokosas'],
        'celery': ['селера', 'seler', 'salierai', 'țelină', 'sellerie', 'apio', 'sedano', 'céleri'],
        'zucchini': ['кабачок', 'кабачки', 'cukinia', 'cukinija', 'dovlecel', 'calabacín', 'courgette'],
        'eggplant': ['баклажан', 'баклажани', 'bakłażan', 'baklažanas', 'vânătă', 'berenjena', 'melanzana', 'aubergine'],
        'strawberry': ['полуниця', 'полуниці', 'truskawka', 'truskawki', 'braškė', 'braškės', 'căpșună', 'erdbeere', 'fresa', 'fragola', 'fraise'],
        'strawberries': ['полуниця', 'полуниці', 'truskawka', 'truskawki', 'braškė', 'braškės', 'căpșuni', 'erdbeeren', 'fresas', 'fragole', 'fraises'],
        'cherry': ['вишня', 'вишні', 'черешня', 'wiśnia', 'vyšnia', 'cireașă', 'kirsche', 'cereza', 'ciliegia', 'cerise'],
        'cherries': ['вишня', 'вишні', 'черешня', 'wiśni', 'vyšnios', 'cireșe', 'kirschen', 'cerezas', 'ciliegie', 'cerises'],
        'pear': ['груша', 'груші', 'gruszka', 'kriaušė', 'pară', 'birne', 'pera', 'poire'],
        'pears': ['груша', 'груші', 'gruszki', 'kriaušės', 'pere', 'birnen', 'peras', 'poires'],
        'plum': ['слива', 'сливи', 'śliwka', 'slyva', 'prună', 'pflaume', 'ciruela', 'prugna', 'prune'],
        'plums': ['слива', 'сливи', 'śliwki', 'slyvos', 'prune', 'pflaumen', 'ciruelas', 'prugne', 'prunes'],
        'raspberry': ['малина', 'malina', 'avietė', 'zmeură', 'himbeere', 'frambuesa', 'lampone', 'framboise'],
        'raspberries': ['малина', 'maliny', 'avietės', 'zmeură', 'himbeeren', 'frambuesas', 'lamponi', 'framboises'],
        'blueberry': ['чорниця', 'черника', 'borówka', 'mėlynė', 'afină', 'heidelbeere', 'arándano', 'mirtillo', 'myrtille'],
        'blueberries': ['чорниця', 'черника', 'borówki', 'mėlynės', 'afine', 'heidelbeeren', 'arándanos', 'mirtilli', 'myrtilles'],
        'grape': ['виноград', 'winogrono', 'vynuogė', 'strugure', 'traube', 'uva', 'raisin'],
        'grapes': ['виноград', 'winogrona', 'vynuogės', 'struguri', 'trauben', 'uvas', 'raisins'],
        'peach': ['персик', 'персики', 'brzoskwinia', 'persikas', 'piersică', 'pfirsich', 'melocotón', 'pesca', 'pêche'],
        'peaches': ['персик', 'персики', 'brzoskwinie', 'persikai', 'piersici', 'pfirsiche', 'melocotones', 'pesche', 'pêches'],
        'apricot': ['абрикос', 'абрикоси', 'morela', 'abrikosas', 'caisă', 'aprikose', 'albaricoque', 'albicocca', 'abricot'],
        'apricots': ['абрикос', 'абрикоси', 'morele', 'abrikosai', 'caise', 'aprikosen', 'albaricoques', 'albicocche', 'abricots'],
        'kiwi': ['ківі', 'kiwi', 'kivis'],
        'melon': ['диня', 'melonas', 'pepene', 'melone', 'melón'],
        'watermelon': ['кавун', 'arbuz', 'arbūzas', 'pepene verde', 'wassermelone', 'sandía', 'anguria', 'pastèque'],
        'mango': ['манго'],
        'pomegranate': ['гранат', 'granat', 'granatas', 'rodie', 'granatapfel', 'granada', 'melagrana', 'grenade'],
        'beet': ['буряк', 'свёкла', 'свекла', 'burak', 'burokėlis', 'sfeclă', 'rübe', 'remolacha', 'barbabietola', 'betterave'],
        'beetroot': ['буряк', 'свёкла', 'свекла', 'burak', 'burokėlis', 'sfeclă', 'rübe', 'remolacha', 'barbabietola', 'betterave'],
        'pumpkin': ['гарбуз', 'тыква', 'dynia', 'moliūgas', 'dovleac', 'kürbis', 'calabaza', 'zucca', 'citrouille'],
        'chickpea': ['нут', 'ciecierzyca', 'avinžirniai', 'năut', 'kichererbse', 'garbanzo', 'ceci', 'pois chiche'],
        'chickpeas': ['нут', 'ciecierzyca', 'avinžirniai', 'năut', 'kichererbsen', 'garbanzos', 'ceci', 'pois chiches'],
        'lentil': ['сочевиця', 'soczewica', 'lęšiai', 'linte', 'linse', 'lenteja', 'lenticchie', 'lentille'],
        'lentils': ['сочевиця', 'soczewica', 'lęšiai', 'linte', 'linsen', 'lentejas', 'lenticchie', 'lentilles'],
        'honey': ['мед', 'miód', 'medus', 'miere', 'honig', 'miel', 'miele'],
        'vinegar': ['оцет', 'ocet', 'actas', 'oțet', 'essig', 'vinagre', 'aceto', 'vinaigre'],
        'ginger': ['імбир', 'imbir', 'imbieras', 'ghimbir', 'ingwer', 'jengibre', 'zenzero', 'gingembre'],
        'avocado': ['авокадо', 'avokadas'],
        'tofu': ['тофу'],
      };
      
      // Chicken breast/fillet/file equivalence (same product in different languages/terms)
      const chickenTerms = ['chicken', 'курка', 'курятина', 'куряча', 'куряче', 'грудка', 'філе', 'breast', 'fillet', 'file', 'vištiena', 'vištienos', 'krūtinėlė', 'kurczak', 'kurczaka', 'pierś', 'pui', 'piept', 'hähnchen', 'hühnchen', 'brust', 'pollo', 'pechuga', 'poulet', 'poitrine'];
      const hasChicken = (s: string) => chickenTerms.some(term => s.includes(term));
      
      /** A term plus its singular/plural counterpart: "cherry" → "cherries". */
      const withPluralForms = (term: string): string[] => {
        if (term.endsWith('y')) return [term, `${term.slice(0, -1)}ies`];
        if (term.endsWith('ies')) return [term, `${term.slice(0, -3)}y`];
        if (!term.endsWith('s')) return [term, `${term}s`];
        if (!term.endsWith('ss')) return [term, term.slice(0, -1)];
        return [term];
      };
      
      /**
       * The library indexes ingredients in English, while a picked product
       * carries whatever language the member stores in. `ingredientMappings`
       * above only holds the staples someone wrote out by hand, so ask the
       * product catalog the app already ships as well — it knows every product
       * in every supported language. Without it "Болгарські перці" is searched
       * for as Cyrillic text in an English ingredient list, matches nothing, and
       * the screen reports no recipes for a product the library has hundreds of.
       *
       * Empty when the name is not a known product (free text, a brand).
       */
      const catalogFormsCache = new Map<string, string[]>();
      const catalogEnglishForms = (name: string): string[] => {
        const cached = catalogFormsCache.get(name);
        if (cached) return cached;
        let forms: string[] = [];
        if (getCatalogProductKey(name)) {
          const english = translateProductName(name, 'en').toLowerCase().trim();
          if (english) forms = withPluralForms(english);
        }
        catalogFormsCache.set(name, forms);
        return forms;
      };
      
      // Helper function to check if user ingredient matches recipe ingredient
      const ingredientMatches = (userIng: string, recipeIng: string): boolean => {
        const userLower = userIng.toLowerCase().trim();
        const recipeLower = recipeIng.toLowerCase().trim();
        
        // Skip empty strings
        if (!userLower || !recipeLower) return false;
        
        // Exact match
        if (recipeLower === userLower) return true;
        
        // Word-boundary match: "cherry" must match "cherry (200g)" but NOT "cherry tomatoes"
        if (recipeLower.includes(userLower)) {
          const idx = recipeLower.indexOf(userLower);
          const beforeOk = idx === 0 || /[\s,;(]/.test(recipeLower[idx - 1]);
          if (beforeOk) {
            const rest = recipeLower.substring(idx + userLower.length);
            const afterClean = rest.replace(/^(ies|es|s)/, '');
            const trimmed = afterClean.trim();
            if (trimmed === '' || /^[,;(]/.test(trimmed) || /^\d/.test(trimmed)) {
              return true;
            }
            // Allow derivative/processing forms (paste, sauce, juice, etc.)
            if (/^(paste|sauce|juice|zest|powder|puree|purée|extract|oil|syrup|starch|flour|flakes|leaves|seeds?|паста|соус|сік|цедра|порошок|пюре|олія|масло)\b/i.test(trimmed)) {
              return true;
            }
          }
        }
        if (userLower.includes(recipeLower) && recipeLower.length > 3) {
          return true;
        }
        
        // Chicken breast / fillet / file equivalence
        if (hasChicken(userLower) && hasChicken(recipeLower)) return true;
        
        // Collect ALL known forms of the user ingredient across all languages
        // e.g. "вишня" → {"вишня", "cherry", "cherries", "вишні", "черешня"}
        const allUserForms = new Set<string>([userLower]);
        
        for (const form of catalogEnglishForms(userLower)) allUserForms.add(form);
        
        const mappedEnglish = ingredientMappings[userLower];
        if (mappedEnglish) {
          for (const eng of mappedEnglish) {
            allUserForms.add(eng);
            // Also add all non-English forms that share these English translations
            const reverseForms = ingredientMappings[eng];
            if (reverseForms) {
              for (const form of reverseForms) {
                allUserForms.add(form);
              }
            }
          }
        }
        
        // Also check: if userLower IS an English word, get its non-English forms
        const directReverse = ingredientMappings[userLower];
        if (directReverse) {
          for (const form of directReverse) {
            allUserForms.add(form);
          }
        }
        
        // Check if recipe ingredient contains ANY known form as the actual ingredient
        // (not just a modifier, e.g. "cherry" must match "cherries" but NOT "cherry tomatoes")
        for (const form of allUserForms) {
          if (form === userLower) continue;
          const idx = recipeLower.indexOf(form);
          if (idx !== -1) {
            const beforeOk = idx === 0 || recipeLower[idx - 1] === ' ' || recipeLower[idx - 1] === ',';
            if (beforeOk) {
              const afterPos = idx + form.length;
              const rest = recipeLower.substring(afterPos);
              // Allow plural suffixes then end/punctuation/amount
              const afterClean = rest.replace(/^(ies|es|s)/, '');
              const trimmed = afterClean.trim();
              if (trimmed === '' || /^[,(]/.test(trimmed) || /^\d/.test(trimmed)) {
                return true;
              }
              if (/^(paste|sauce|juice|zest|powder|puree|purée|extract|oil|syrup|starch|flour|flakes|leaves|seeds?|паста|соус|сік|цедра|порошок|пюре|олія|масло)\b/i.test(trimmed)) {
                return true;
              }
            }
          }
          if (form.length > 3 && form.includes(recipeLower)) {
            return true;
          }
        }
        
        // Morphological matching: handle inflected forms in languages like LT/PL/RO/DE
        // e.g. "jautiena" (nominative) should match "jautienos" (genitive) in recipe text
        const recipeWords = recipeLower.split(/[\s,;()\-]+/).filter(w => w.length >= 4);
        for (const form of allUserForms) {
          if (form.length < 4) continue;
          for (const rw of recipeWords) {
            const shorter = form.length <= rw.length ? form : rw;
            const longer = form.length <= rw.length ? rw : form;
            let cp = 0;
            const cpMax = Math.min(form.length, rw.length);
            while (cp < cpMax && form[cp] === rw[cp]) cp++;
            if (cp >= 5 && cp >= shorter.length * 0.7 && shorter.length / longer.length >= 0.65) {
              return true;
            }
          }
        }
        
        return false;
      };
      
      // Normalize required ingredients for matching. Deduplicated, because every
      // distinct entry has to be found in the recipe below and the same product
      // listed twice would make that impossible to satisfy.
      const normalizedRequired: string[] = [...new Set(
        requiredIngredients
          .map((i: string) => String(i ?? '').toLowerCase().trim())
          .filter((i: string) => i.length > 0)
      )] as string[];
      
      // Translate required ingredients to English for database search
      // Input can be English ("Orange") or non-English ("Вишня") depending on item source
      const isLatin = (s: string) => /^[a-z\s\-']+$/i.test(s);
      // A Set: the catalog and the hand-written mapping agree on the staples, and
      // repeating a term would only inflate the relevance count behind the search.
      const englishSearchTerms = new Set<string>();
      for (const ing of normalizedRequired) {
        // The catalog's English name for the product, when it knows it at all.
        // Added alongside the hand-written mapping rather than instead of it, so
        // a staple keeps every spelling that list has always searched for.
        for (const form of catalogEnglishForms(ing)) englishSearchTerms.add(form);
        
        if (isLatin(ing)) {
          // Add plural/singular forms so text search finds both
          // "cherry" won't find "cherries" via substring (they differ at pos 5)
          for (const form of withPluralForms(ing)) englishSearchTerms.add(form);
        } else {
          // Non-English - add ALL English forms from the mapping
          const mapped = ingredientMappings[ing];
          if (mapped && mapped.length > 0) {
            let addedAny = false;
            for (const m of mapped) {
              if (isLatin(m)) {
                englishSearchTerms.add(m);
                addedAny = true;
              }
            }
            if (!addedAny) englishSearchTerms.add(mapped[0]);
          } else if (catalogEnglishForms(ing).length === 0) {
            // Nothing knows this name: search for it as written, which at least
            // finds recipes translated into the member's own language.
            englishSearchTerms.add(ing);
          }
        }
      }
      
      console.log(`[FIND BY INGREDIENTS] Normalized required ingredients: ${normalizedRequired.join(', ')}`);
      console.log(`[FIND BY INGREDIENTS] English search terms: ${[...englishSearchTerms].join(', ')}`);
      
      // Search recipes WITH English ingredient terms
      const result = await recipeLibraryService.searchByIngredients({
        ingredients: [...englishSearchTerms],
        language,
        meal_type: mealType,
        diet_type: effectiveDietType || undefined,
        max_time: time,
        limit: 200,
        exclude_ids: excludeIds,
        allergens,
      });
      
      console.log(`[FIND BY INGREDIENTS] Searching through ${result.recipes.length} recipes from DB`);
      
      // Pre-filter recipes based on servings, budget, and excluded ingredients
      let filteredRecipes = result.recipes;
      
      // Filter by servings if specified
      if (servings) {
        filteredRecipes = filteredRecipes.filter(recipe => {
          const recipeServings = recipe.servings || 4;
          // Allow recipes within ±2 servings of requested
          return Math.abs(recipeServings - servings) <= 2;
        });
        console.log(`[FIND BY INGREDIENTS] After servings filter (${servings}): ${filteredRecipes.length} recipes`);
      }
      
      // Filter by budget level if specified
      if (budgetLevel) {
        filteredRecipes = filteredRecipes.filter(recipe => {
          const costPerServing = (recipe as any).cost_per_serving || 0;
          switch (budgetLevel) {
            case 'low':
              return costPerServing <= 3; // Under $3 per serving
            case 'medium':
              return costPerServing <= 8; // Under $8 per serving
            case 'premium':
              return true; // No limit for premium
            default:
              return true;
          }
        });
        console.log(`[FIND BY INGREDIENTS] After budget filter (${budgetLevel}): ${filteredRecipes.length} recipes`);
      }
      
      // Filter out recipes containing excluded ingredients
      if (excludeIngredients && excludeIngredients.length > 0) {
        const excludeLower = excludeIngredients.map((ing: string) => ing.toLowerCase().trim());
        filteredRecipes = filteredRecipes.filter(recipe => {
          const recipeIngNames = (recipe.ingredients || []).map((ing: any) => {
            if (typeof ing === 'string') return ing.toLowerCase().trim();
            return (ing.name || ing.ingredient || '').toLowerCase().trim();
          }).filter(Boolean);
          
          // Check if any excluded ingredient is in the recipe
          for (const excludeIng of excludeLower) {
            for (const recipeIng of recipeIngNames) {
              if (recipeIng.includes(excludeIng) || excludeIng.includes(recipeIng)) {
                return false; // Exclude this recipe
              }
            }
          }
          return true;
        });
        console.log(`[FIND BY INGREDIENTS] After exclude filter: ${filteredRecipes.length} recipes`);
      }
      
      // Calculate inventory match score for each recipe
      const recipesWithInventoryScore = filteredRecipes.map(recipe => {
        // Match on the base English names, not the translated ones shown on the
        // card. The products arrive here in English (the search terms above are
        // built in English for the same reason), so comparing them against a
        // recipe translated into the member's language found nothing and every
        // selection came back as "no recipes with these ingredients".
        // Handle both object and string ingredient formats
        const recipeIngNames: string[] = ((recipe as any).base_ingredients || recipe.ingredients || []).map((ing: any) => {
          if (typeof ing === 'string') return ing.toLowerCase().trim();
          return (ing.name || ing.ingredient || '').toLowerCase().trim();
        }).filter(Boolean);
        
        // Count how many REQUIRED ingredients are in this recipe
        let requiredMatchCount = 0;
        for (const reqIng of normalizedRequired) {
          const matchesRecipe = recipeIngNames.some(recipeIng => 
            ingredientMatches(reqIng, recipeIng)
          );
          if (matchesRecipe) {
            requiredMatchCount++;
          }
        }
        
        // Count how many recipe ingredients user has (from all available)
        let availableCount = 0;
        let expiringCount = 0; // Items expiring soon (0-3 days)
        
        for (const recipeIng of recipeIngNames) {
          // Check against user's provided ingredients (allIngredients)
          const matchesUserIngredient = allIngredients.some(userIng => 
            ingredientMatches(userIng, recipeIng)
          );
          
          if (matchesUserIngredient) {
            availableCount++;
            
            // Check if any matching inventory item is expiring soon
            const inventoryItem = inventoryItems.find(item => 
              ingredientMatches(item.name, recipeIng)
            );
            
            if (inventoryItem?.expiration_date) {
              const expDate = new Date(inventoryItem.expiration_date);
              const today = new Date();
              const daysUntilExpiry = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
              if (daysUntilExpiry >= 0 && daysUntilExpiry <= 3) {
                expiringCount++;
              }
            }
          }
        }
        
        const matchPercentage = recipeIngNames.length > 0 
          ? Math.round((availableCount / recipeIngNames.length) * 100)
          : 0;
        
        // Calculate required match percentage (how many of user's selected ingredients are used)
        const requiredMatchPercentage = normalizedRequired.length > 0
          ? Math.round((requiredMatchCount / normalizedRequired.length) * 100)
          : 100; // If no required ingredients, all recipes match
        
        // Calculate priority score: 
        // - Required ingredients match is most important (x1000)
        // - Then overall match percentage (x10)
        // - Then expiring bonus
        const priorityScore = (requiredMatchCount * 1000) + (matchPercentage * 10) + (expiringCount * 5);
        
        return {
          ...recipe,
          required_match_count: requiredMatchCount,
          required_match_percentage: requiredMatchPercentage,
          inventory_match_count: availableCount,
          inventory_match_percentage: matchPercentage,
          expiring_items_used: expiringCount,
          priority_score: priorityScore,
        };
      });
      
      // Filter out excluded recipes and rank by required ingredient match first.
      // The products the user hand-picked are a hard requirement: a recipe that
      // uses only some of them is not what was asked for, so it is dropped rather
      // than ranked lower. Returning nothing is the correct answer here — the
      // client surfaces its "no recipes for these ingredients" state.
      let matchedRecipes = recipesWithInventoryScore
        .filter(r => !excludeIds.includes(r.id)) // Exclude already shown recipes
        .filter(r => {
          // If the user selected products, the recipe must contain ALL of them
          if (normalizedRequired.length > 0) {
            return r.required_match_count === normalizedRequired.length;
          }
          // Otherwise, just need at least 1 matching ingredient from inventory
          return r.inventory_match_count && r.inventory_match_count > 0;
        })
        .sort((a, b) => {
          // Primary: required ingredients match count (user's selected ingredients)
          if (b.required_match_count !== a.required_match_count) {
            return b.required_match_count - a.required_match_count;
          }
          // Secondary: priority score (overall match + expiring bonus)
          if (b.priority_score !== a.priority_score) {
            return b.priority_score - a.priority_score;
          }
          // Tertiary: match count
          if (b.match_count !== a.match_count) {
            return (b.match_count || 0) - (a.match_count || 0);
          }
          // Tertiary: quality score
          return b.quality_score - a.quality_score;
        });
      
      // Log top matches for debugging
      const topMatches = recipesWithInventoryScore
        .filter(r => r.required_match_count > 0)
        .sort((a, b) => b.required_match_count - a.required_match_count)
        .slice(0, 5);
      console.log(`[FIND BY INGREDIENTS] Top ${topMatches.length} recipes with required ingredients:`);
      topMatches.forEach((r, i) => {
        console.log(`  ${i + 1}. "${r.title}" - ${r.required_match_count}/${normalizedRequired.length} required, ${r.inventory_match_count} total`);
      });
      
      // If no matches found, fall back to best quality recipes.
      // IMPORTANT: only do this when the user did NOT select specific products.
      // When the user picks products (requiredIngredients), the returned recipe
      // MUST actually use them — never an unrelated "top quality" recipe.
      if (matchedRecipes.length === 0 && normalizedRequired.length === 0) {
        console.log('[FIND BY INGREDIENTS] ⚠️ No ingredient matches found, returning top quality recipes');
        matchedRecipes = recipesWithInventoryScore
          .filter(r => !excludeIds.includes(r.id))
          .sort((a, b) => b.quality_score - a.quality_score)
          .slice(0, 10);
      }
      
      // An empty result has two very different causes, and the member deserves
      // to be told which. "Nothing matching your products" is normal. "The base
      // has no recipes for your diet at all" is not, and dropping the diet
      // filter to hide that would be worse than saying so: a filter that
      // silently stops applying cannot be trusted again.
      let dietUnavailable = false;
      if (matchedRecipes.length === 0 && effectiveDietType) {
        const dietCoverage = await recipeLibraryService.countByDiet(effectiveDietType);
        dietUnavailable = dietCoverage === 0;
        if (dietUnavailable) {
          // Recorded under a stable event name so the diets worth writing
          // recipes for can be counted rather than guessed at. Structured
          // rather than a message string, because "which diets, how often" is a
          // question asked of the logs later, not read off one line now.
          logger.warn(
            {
              event: 'diet_without_coverage',
              diet: effectiveDietType,
              profileDiet: profileSettings?.diet_type ?? null,
              language,
              requiredIngredientCount: normalizedRequired.length,
            },
            'A member has a diet the recipe base has no recipes for'
          );
        }
      }

      // Take the requested count
      const selectedRecipes = matchedRecipes.slice(0, count);
      
      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database
      // If no translation exists, recipe shows in English (base language)
      const translatedRecipes = selectedRecipes.map(r => ({
        ...r,
        is_translated: false, // Using base data, no AI translation
      }));
      
      // Format recipes for response
      const formattedRecipes = translatedRecipes.map(r => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        image_url: r.image_url,
        prepTime: r.prep_time_minutes || 0,
        cookTime: r.cook_time_minutes || 0,
        servings: r.servings || 4,
        calories: r.calories ?? null,
        protein: r.protein ?? null,
        carbs: r.carbs ?? null,
        fats: r.fats ?? null,
        ...nutritionBasisFields(r),
        costPerServing: 0,
        ingredients: r.ingredients || [],
        steps: r.steps || [],
        tags: r.tags || [],
        meal_type: r.meal_type,
        diet_type: r.diet_type,
        match_count: r.match_count,
        match_percentage: r.match_percentage,
        required_match_count: r.required_match_count,
        required_match_percentage: r.required_match_percentage,
        inventory_match_count: r.inventory_match_count,
        inventory_match_percentage: r.inventory_match_percentage,
        expiring_items_used: r.expiring_items_used,
        priority_score: r.priority_score,
        ai_provider: 'Library',
        is_translated: r.is_translated || false,
      }));
      
      const duration = Date.now() - startTime;
      console.log(`[FIND BY INGREDIENTS] ✅ Found ${formattedRecipes.length} recipes in ${duration}ms`);
      if (formattedRecipes.length > 0) {
        const best = formattedRecipes[0];
        console.log(`[FIND BY INGREDIENTS] Best match: "${best.title}" - uses ${best.required_match_count}/${normalizedRequired.length} required ingredients, ${best.inventory_match_count}/${best.ingredients.length} total available (${best.inventory_match_percentage}% match)`);
      }
      
      res.json({
        success: true,
        data: {
          items: formattedRecipes,
          hasMore: matchedRecipes.length > count,
          // Present only when the diet itself is the reason there is nothing,
          // so the client can offer to search without it instead of implying
          // the products were the problem.
          ...(dietUnavailable ? { dietUnavailable: effectiveDietType } : {}),
        },
      });
    } catch (error: any) {
      const duration = Date.now() - startTime;
      console.error(`[FIND BY INGREDIENTS] Error after ${duration}ms:`, error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to find recipes',
      });
    }
  },

  // ─── Recipe Patching (deterministic, no AI) ──────────────────────────────

  patchRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const { originalRecipe, diff, language } = req.body;

      if (!originalRecipe || !diff) {
        return res.status(400).json({
          success: false,
          message: 'originalRecipe and diff are required',
        });
      }

      // Validate diff structure
      const safeDiff: RecipeDiff = {
        replaced: Array.isArray(diff.replaced) ? diff.replaced : [],
        added: Array.isArray(diff.added) ? diff.added : [],
        removed: Array.isArray(diff.removed) ? diff.removed : [],
        step_insertions: Array.isArray(diff.step_insertions) ? diff.step_insertions : [],
      };

      const result = applyRecipePatch(originalRecipe, safeDiff);

      res.json({
        success: true,
        data: {
          patchedRecipe: result.recipe,
          warnings: result.warnings,
        },
      });
    } catch (error: any) {
      console.error('[PATCH RECIPE] Error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to patch recipe',
      });
    }
  },

  // ─── Custom Recipes CRUD ─────────────────────────────────────────────────

  saveCustomRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const {
        original_recipe_id,
        title,
        description,
        image_url,
        language_code,
        ingredients,
        steps,
        diff,
        original_recipe_snapshot,
        servings,
        calories,
        protein,
        carbs,
        fats,
        cost_per_serving,
        prep_time,
        cook_time,
        meal_type,
        diet_type,
        cuisine,
        tags,
      } = req.body;

      if (!title || !ingredients) {
        return res.status(400).json({ success: false, message: 'title and ingredients are required' });
      }

      const { data, error } = await supabase
        .from('user_custom_recipes')
        .insert({
          user_id: userId,
          original_recipe_id: original_recipe_id || null,
          title,
          description: description || null,
          image_url: image_url || null,
          language_code: language_code || 'en',
          ingredients,
          steps: steps || [],
          diff: diff || {},
          original_recipe_snapshot: original_recipe_snapshot || null,
          servings: servings || null,
          calories: calories || null,
          protein: protein || null,
          carbs: carbs || null,
          fats: fats || null,
          cost_per_serving: cost_per_serving || null,
          prep_time: prep_time || null,
          cook_time: cook_time || null,
          meal_type: meal_type || null,
          diet_type: diet_type || null,
          cuisine: cuisine || null,
          tags: tags || null,
        })
        .select()
        .single();

      if (error) {
        console.error('[CUSTOM RECIPE] Save error:', error);
        return res.status(500).json({ success: false, message: 'Failed to save custom recipe' });
      }

      console.log(`[CUSTOM RECIPE] Saved "${title}" for user ${userId}`);
      res.json({ success: true, data });
    } catch (error: any) {
      console.error('[CUSTOM RECIPE] Error saving:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to save custom recipe' });
    }
  },

  getCustomRecipes: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const lang = (req.query.lang as string) || '';

      const limit = Math.min(Number(req.query.limit) || 50, 200);
      const offset = Number(req.query.offset) || 0;

      const { data, error, count } = await supabase
        .from('user_custom_recipes')
        .select('*', { count: 'exact' })
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        console.error('[CUSTOM RECIPE] List error:', error);
        return res.status(500).json({ success: false, message: 'Failed to fetch custom recipes' });
      }

      let recipes = data || [];

      if (lang && isSupportedLanguage(lang) && recipes.length > 0) {
        const targetLang = lang as SupportedLanguageCode;

        // The recipe's base content is already in the target language.
        // Detect by actual content, not by stored language_code: the saved
        // language_code reflects the user's app language when saving, but the
        // recipe title/content may still be in another language (e.g. English).
        const baseAlreadyInLang = (r: any): boolean =>
          translationLangMatches(r, targetLang) && isInLanguage(r.title || '', targetLang);

        // A persisted translation cached on the row is only usable if its title
        // is actually in the target language (failed AI runs are never cached).
        const getValidCached = (r: any): any => {
          const cached = r?.translations?.[targetLang];
          return cached?.title && isInLanguage(cached.title, targetLang) ? cached : null;
        };

        const needsTranslation = recipes.filter(r => !baseAlreadyInLang(r) && !getValidCached(r));
        const freshMap = new Map<string, any>();

        // Only generating a translation reaches a model, so only that needs the
        // user's permission. A translation already cached on the row is served
        // either way: it is a column read, and refusing it would hide work the
        // user has already consented to at the time it was done.
        //
        // Without consent the untranslated recipe is returned. This route is
        // "my saved recipes", so refusing it outright would take the screen
        // away over a translation the user never asked for by name.
        if (needsTranslation.length > 0 && (await hasAiConsent(userId))) {
          const results = await Promise.allSettled(
            needsTranslation.map(async (recipe) => {
              const translation = await recipeTranslationService.generateTranslation(recipe as any, targetLang);
              // Only persist successful translations to avoid caching English fallbacks.
              if (translation?.title && isInLanguage(translation.title, targetLang)) {
                await persistCustomRecipeTranslation(recipe.id, recipe.translations, targetLang, translation);
                return { id: recipe.id, translation };
              }
              return { id: recipe.id, translation: null };
            })
          );
          for (const r of results) {
            if (r.status === 'fulfilled' && r.value.translation) freshMap.set(r.value.id, r.value.translation);
          }
        }

        recipes = recipes.map(recipe => {
          if (baseAlreadyInLang(recipe)) return recipe;
          const translation = getValidCached(recipe) || freshMap.get(recipe.id);
          if (!translation) return recipe;
          return {
            ...recipe,
            title: translation.title || recipe.title,
            description: translation.description ?? recipe.description,
            ingredients: translation.ingredients || recipe.ingredients,
            steps: translation.steps || recipe.steps,
            tags: translation.tags || recipe.tags,
          };
        });
      }

      // Don't leak the internal translation cache to clients.
      const responseRecipes = recipes.map(({ translations, ...rest }: any) => rest);
      res.json({ success: true, data: responseRecipes });
    } catch (error: any) {
      console.error('[CUSTOM RECIPE] Error listing:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to fetch custom recipes' });
    }
  },

  getCustomRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const { id } = req.params;
      const lang = (req.query.lang as string) || '';

      const { data, error } = await supabase
        .from('user_custom_recipes')
        .select('*')
        .eq('id', id)
        .eq('user_id', userId)
        .single();

      if (error || !data) {
        return res.status(404).json({ success: false, message: 'Custom recipe not found' });
      }

      let recipe = data;

      if (lang && isSupportedLanguage(lang)) {
        const targetLang = lang as SupportedLanguageCode;
        // Detect by actual content, not by stored language_code: the saved
        // language_code reflects the user's app language when saving, but the
        // recipe title/content may still be in another language.
        const alreadyTranslated =
          translationLangMatches(recipe, targetLang) && isInLanguage(recipe.title || '', targetLang);

        if (!alreadyTranslated) {
          // Prefer a translation already cached on the row, falling back to AI.
          const cached = recipe?.translations?.[targetLang];
          let translation =
            cached?.title && isInLanguage(cached.title, targetLang) ? cached : null;

          // Same rule as the list route above: the cached translation is a
          // column read and is always served, generating a new one is a model
          // call and needs consent. Without it the recipe comes back
          // untranslated rather than not at all.
          if (!translation && (await hasAiConsent(userId))) {
            try {
              const generated = await recipeTranslationService.generateTranslation(recipe as any, targetLang);
              // Only apply/persist if the AI actually produced target-language content.
              if (generated?.title && isInLanguage(generated.title, targetLang)) {
                await persistCustomRecipeTranslation(recipe.id, recipe.translations, targetLang, generated);
                translation = generated;
              }
            } catch {
              // Return untranslated recipe on failure
            }
          }

          if (translation) {
            recipe = {
              ...recipe,
              title: translation.title,
              description: translation.description ?? recipe.description,
              ingredients: translation.ingredients || recipe.ingredients,
              steps: translation.steps || recipe.steps,
              tags: translation.tags || recipe.tags,
            };
          }
        }
      }

      // Don't leak the internal translation cache to clients.
      const { translations: _omitTranslations, ...recipeResponse } = recipe as any;
      res.json({ success: true, data: recipeResponse });
    } catch (error: any) {
      console.error('[CUSTOM RECIPE] Error fetching:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to fetch custom recipe' });
    }
  },

  updateCustomRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const { id } = req.params;
      const updates = req.body;

      // Remove fields that shouldn't be updated directly
      delete updates.id;
      delete updates.user_id;
      delete updates.created_at;
      updates.updated_at = new Date().toISOString();

      const { data, error } = await supabase
        .from('user_custom_recipes')
        .update(updates)
        .eq('id', id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error || !data) {
        return res.status(404).json({ success: false, message: 'Custom recipe not found or update failed' });
      }

      res.json({ success: true, data });
    } catch (error: any) {
      console.error('[CUSTOM RECIPE] Error updating:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to update custom recipe' });
    }
  },

  deleteCustomRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const { id } = req.params;

      const { error } = await supabase
        .from('user_custom_recipes')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      if (error) {
        console.error('[CUSTOM RECIPE] Delete error:', error);
        return res.status(500).json({ success: false, message: 'Failed to delete custom recipe' });
      }

      res.json({ success: true, message: 'Custom recipe deleted' });
    } catch (error: any) {
      console.error('[CUSTOM RECIPE] Error deleting:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to delete custom recipe' });
    }
  },

  /**
   * Put stored recipes into the language of whoever is reading them.
   *
   * A cooking-plan entry keeps the whole recipe as it was written, and nothing
   * afterwards moves it: a plan a family member added in Ukrainian is still
   * Ukrainian text when somebody reading the app in English opens it. That
   * reader then gets a recipe in two languages at once, because the ingredient
   * names resolve through the product catalog into English while the title and
   * the steps — which have no catalog — stay as they were stored. This is where
   * a stored recipe becomes one language again.
   *
   * The source language is whatever the text turns out to be, and the target is
   * whatever the reader chose, English included. That last part is why the
   * existing translation paths cannot serve this: they treat English as the
   * language a recipe is already in and return it untouched, which is true of
   * the library and false of a recipe somebody else typed.
   *
   * No plan gate. A Standard member can be in a family group, so refusing them
   * would leave exactly the mixed-language plan this exists to fix; the AI cost
   * cap is the ceiling instead. Caching is by content and language rather than
   * by recipe id, so the whole group shares one model call per recipe — and ids
   * like `holo_…` that belong to no table cache the same as any other.
   */
  localizeRecipes: async (req: AuthRequest, res: Response) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      const { targetLanguage, recipes } = (req.body ?? {}) as {
        targetLanguage?: string;
        recipes?: Array<{ id?: string }>;
      };

      if (!targetLanguage || !isSupportedLanguage(targetLanguage)) {
        return res.status(400).json({ success: false, message: 'Unsupported targetLanguage' });
      }
      if (!Array.isArray(recipes) || recipes.length === 0) {
        return res.status(400).json({ success: false, message: 'recipes[] required' });
      }
      if (recipes.length > MAX_LOCALIZE_RECIPES) {
        return res
          .status(400)
          .json({ success: false, message: `Too many recipes (max ${MAX_LOCALIZE_RECIPES})` });
      }

      const language = targetLanguage as SupportedLanguageCode;

      const localizeOne = async (raw: any) => {
        const id = trimmedString(raw?.id, 200);
        const content = readLocalizableRecipe(raw);
        if (!id || !content) return null;

        const cacheKey = localizeCacheKey(language, content);

        const hit = await cacheGet<LocalizableRecipeText>(cacheKey);
        if (hit) return { id, localized: true, ...hit };

        // A recipe already written in the reader's language is as finished as a
        // translated one, so it is reported the same way: `localized` says the
        // text that comes back is in the requested language, which is the only
        // thing the caller can act on. It is not a claim that a model was asked.
        if (recipeTextIsInLanguage(recipeTextBlob(content), language)) {
          await cacheSet(cacheKey, content, LOCALIZE_CACHE_TTL_SECONDS);
          return { id, localized: true, ...content };
        }

        const stored = await storedLibraryText(content, language);
        if (stored) {
          await cacheSet(cacheKey, stored, LOCALIZE_CACHE_TTL_SECONDS);
          if (stored !== content) await cacheSet(localizeCacheKey(language, stored), stored, LOCALIZE_CACHE_TTL_SECONDS);
          return { id, localized: true, ...stored };
        }

        const translation = await recipeTranslationService.translateRecipeWords(content, language);
        const merged = mergeTranslatedText(content, translation);

        // A failure is returned untranslated and not cached, so the next reader
        // tries again rather than inheriting it for a week.
        if (recipeTranslationFailed(content, merged, language)) {
          console.warn(`[RECIPE L10N] No translation for ${id} into ${language}`);
          return { id, localized: false, ...content };
        }

        await cacheSet(cacheKey, merged, LOCALIZE_CACHE_TTL_SECONDS);
        // Filed under the translation's own text as well. A screen re-reads the
        // recipe it has just been given, and this is what answers that second
        // question — a translation asked for in its own language is itself —
        // instead of sending the finished text to the model again.
        await cacheSet(localizeCacheKey(language, merged), merged, LOCALIZE_CACHE_TTL_SECONDS);
        return { id, localized: true, ...merged };
      };

      // Each recipe is its own action against the token limits; a long one is
      // two (`translateRecipeWords`).
      const settled = await Promise.allSettled(recipes.map((raw) => withOwnTokenAllowance(() => localizeOne(raw))));
      const localized = settled
        .map((r) => (r.status === 'fulfilled' ? r.value : null))
        .filter((r): r is NonNullable<typeof r> => r !== null);

      res.json({ success: true, data: { language, recipes: localized } });
    } catch (error: any) {
      console.error('[RECIPE L10N] Error localizing recipes:', error);
      res.status(500).json({ success: false, message: error.message || 'Failed to localize recipes' });
    }
  },
};

