/**
 * Recipe Library Service
 * Handles all operations for the local recipe database
 * Replaces AI recipe generation with database search and ranking
 * 
 * Uses recipes_core and recipes_core_translations tables
 * 
 * NOTE: This service uses ONLY pre-saved translations from the database.
 * No AI translation is used - recipes are fully free.
 * If a translation doesn't exist, the recipe shows in English (base language).
 */

import { supabase } from '../config/supabase.js';
import { cached } from './cacheService.js';
import { normalizeRecipeLanguageCode, SupportedLanguageCode, translationLangMatches } from '../utils/languageDetection.js';
import { getPrimaryRecipeImage, hasPhotos } from './localRecipePhotosService.js';
import { isInLanguage } from '../utils/multilingualTestHelpers.js';
import { firstAllergenConflict, profileAllergens, recipeIngredientNames } from '../utils/allergenFilter.js';
import { applyDietToRecipes, dietFit, goalFromDietType, libraryDietLabel } from '../recipes/diets.js';
import { roundKcal, roundMacro } from '../nutrition/math.js';
import { libraryNutrition } from '../plan/library.js';

type LibraryNutritionFields = Pick<
  RecipeLibraryItem,
  'calories' | 'protein' | 'carbs' | 'fats' | 'calories_per_100g' | 'protein_per_100g' | 'carbs_per_100g' | 'fats_per_100g'
>;

/**
 * A row's nutrition as served: the per-serving database values (nutrition_source
 * db_computed / editorial), with per 100 g from the batch weight, or null. The
 * legacy calories/protein/carbs/fats and *_per_100g columns were written by a
 * model and are never read.
 */
export function libraryNutritionFields(recipe: any): LibraryNutritionFields {
  const n = libraryNutrition(recipe ?? {});
  if (!n) {
    return {
      calories: null,
      protein: null,
      carbs: null,
      fats: null,
      calories_per_100g: null,
      protein_per_100g: null,
      carbs_per_100g: null,
      fats_per_100g: null,
    };
  }
  const servings = Number(recipe.servings);
  const batch = Number(recipe.total_weight_g);
  const per100 = servings > 0 && batch > 0 ? (servings / batch) * 100 : null;
  return {
    calories: n.kcal,
    protein: n.protein_g,
    carbs: n.carbs_g,
    fats: n.fat_g,
    calories_per_100g: per100 ? roundKcal(Number(recipe.kcal_per_serving) * per100) : null,
    protein_per_100g: per100 ? roundMacro((Number(recipe.protein_g_per_serving) || 0) * per100) : null,
    carbs_per_100g: per100 ? roundMacro((Number(recipe.carbs_g_per_serving) || 0) * per100) : null,
    fats_per_100g: per100 ? roundMacro((Number(recipe.fat_g_per_serving) || 0) * per100) : null,
  };
}

/**
 * Narrow a query to a diet.
 *
 * A vegan recipe satisfies a vegetarian: the stricter diet is a subset of the
 * looser one, and each recipe carries only its strictest label. Matching the
 * word alone hid 944 of the base's 2116 meatless recipes from every vegetarian,
 * which left them with the meat-eating remainder to cook from.
 *
 * The base labels five diets. For every other diet (keto, GAPS, low-FODMAP,
 * halal, …) the query is left open and `applyDietToRecipes` decides from the
 * ingredient list once the rows are in hand.
 */
const applyDietFilter = <T extends { ilike: Function; or: Function }>(query: T, diet_type: string): T => {
  const goal = goalFromDietType(diet_type);
  const label = goal ? libraryDietLabel(goal) : diet_type.trim().toLowerCase();
  if (!label) return query;
  if (label === 'vegetarian') {
    return query.or('diet_type.ilike.%vegetarian%,diet_type.ilike.%vegan%');
  }
  return query.ilike('diet_type', `%${label}%`);
};

// Helper: only show description if it's actually translated (or user is English)
const getTranslatedDescription = (desc: string | null | undefined, lang: string): string => {
  if (!desc) return '';
  if (lang === 'en') return desc;
  return isInLanguage(desc, lang as SupportedLanguageCode) ? desc : '';
};

export interface RecipeLibraryItem {
  /** Kitchen tools (recipes_core.equipment); undefined when the query did not read it. */
  equipment?: string[];
  id: string;
  title: string;
  description: string;
  image_url: string;
  cuisine: string;
  meal_type: string;
  diet_type: string | null;
  /** recipes_core.allergens, when the row has a reviewed list. */
  allergens?: string[];
  prep_time_minutes: number;
  cook_time_minutes: number;
  servings: number;
  /** Per serving, from the database only (libraryNutritionFields); null when the library has not computed it. */
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
  total_weight_g?: number | null;
  calories_per_100g?: number | null;
  protein_per_100g?: number | null;
  carbs_per_100g?: number | null;
  fats_per_100g?: number | null;
  ingredients: Array<{ name: string; quantity: number; unit: string }>;
  /**
   * The same ingredients under their base English names, for matching against.
   *
   * `ingredients` is translated for display, so matching a picked product
   * against it only works for English members: an English "bell peppers" was
   * looked for in "болгарський перець" and the product came back missing from a
   * recipe that uses it. The library indexes in English, the callers search in
   * English, so the comparison belongs on English text.
   */
  base_ingredients?: Array<{ name: string; quantity: number; unit: string }>;
  steps: Array<{ number: number; description: string }>;
  tags: string[];
  license_type: string;
  attribution_text: string | null;
  source_url: string | null;
  match_count?: number;
  match_percentage?: number;
  quality_score: number;
  is_translated?: boolean;
  // Image attribution (from matched stock images)
  image_attribution?: {
    author_name: string | null;
    source_url: string | null;
    license_type: string | null;
    attribution_required: boolean;
  } | null;
}

export interface RecipeSearchParams {
  ingredients?: string[];
  language?: SupportedLanguageCode;
  cuisine?: string;
  meal_type?: string;
  diet_type?: string;
  max_time?: number;
  limit?: number;
  offset?: number;
  tier?: 'core' | 'extended' | 'all'; // Filter by tier (default: core)
  onePerCluster?: boolean; // Show only representative per cluster (default: true)
  includeExtended?: boolean; // Include extended tier after core (for "Show more")
  exclude_ingredients?: string[]; // Ingredients to exclude (disliked, and anything the caller names)
  exclude_ids?: string[]; // Recipe IDs to exclude (already shown)
  /**
   * The member's allergies, as stored in their profile.
   *
   * Separate from `exclude_ingredients` because the two are different
   * questions. A dislike is a name to avoid, so comparing it to ingredient
   * names is right. An allergy is a class of food: no recipe has an ingredient
   * called "dairy", so passing one through `exclude_ingredients` excluded
   * nothing at all and every recipe came back looking safe.
   */
  allergens?: string[];
}

export interface CursorSearchParams {
  ingredients?: string[];
  language?: SupportedLanguageCode;
  cuisine?: string;
  meal_type?: string;
  diet_type?: string;
  max_time?: number;
  servings_min?: number;
  servings_max?: number;
  /** Kitchen tool the recipe needs: oven, blender, air_fryer… (25 Nov 2026). */
  equipment?: string;
  limit?: number;
  /** Browse pages by (score, id); ingredient searches page by position in their ranking. */
  cursor?: { score: number; id: string } | { offset: number };
  tier?: 'core' | 'extended' | 'all';
  includeExtended?: boolean;
}

export interface RecipeSearchResult {
  recipes: RecipeLibraryItem[];
  total: number;
  hasMore: boolean;
  hasExtended?: boolean; // True if there are more recipes in extended tier
  extendedCount?: number; // Count of recipes in extended tier
  /** How many candidates were withheld for the member's allergies. */
  droppedForAllergens?: number;
}

export interface CursorSearchResult {
  recipes: RecipeLibraryItem[];
  totalCount: number;
  hasMore: boolean;
  hasExtended?: boolean;
  extendedCount?: number;
  /**
   * Last row of the database page in database order, before diet and
   * ingredient post-processing. The next cursor must come from here: the
   * returned list may be reordered or shorter (even empty) after the member's
   * diet is applied, and a cursor taken from it would skip or stall.
   */
  pageEnd?: { quality_score: number; id: string } | null;
  /** Ingredient search only: where the next page starts in the ranking of every match. */
  nextOffset?: number | null;
}

export interface FilterOptions {
  cuisines: Array<{ value: string; label: string; count: number }>;
  mealTypes: Array<{ value: string; label: string; count: number }>;
  dietTypes: Array<{ value: string; label: string; count: number }>;
  totalRecipes: number;
}

/**
 * Normalize ingredient name for matching
 */
function normalizeIngredient(ingredient: string): string {
  return ingredient
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ');
}

/**
 * Sanitize ingredient quantities to filter out unrealistic values
 * This fixes database errors where quantities are incorrectly stored (e.g., 3544g, 1134g)
 * Limits are generous enough to cover legitimate large-batch recipes (e.g., 1kg potatoes, 1L broth)
 */
function sanitizeIngredientQuantity(ingredient: { name: string; quantity: number; unit: string }): { name: string; quantity: number; unit: string } {
  const qty = ingredient.quantity;
  const unit = (ingredient.unit || '').toLowerCase().trim();
  
  // If no quantity or invalid, return as-is
  if (qty === undefined || qty === null || isNaN(qty) || qty <= 0) {
    return ingredient;
  }
  
  // Max realistic quantities per unit type — generous limits for real recipes
  const maxQuantities: Record<string, number> = {
    'g': 2000, 'gram': 2000, 'grams': 2000, 'г': 2000, 'грам': 2000, 'грамів': 2000,
    'kg': 3, 'кг': 3,
    'ml': 2000, 'мл': 2000,
    'l': 3, 'л': 3, 'liter': 3, 'liters': 3, 'litres': 3,
    'cup': 10, 'cups': 10, 'чашка': 10, 'чашок': 10,
    'tbsp': 15, 'tablespoon': 15, 'tablespoons': 15, 'ст.л.': 15, 'ст. л.': 15,
    'tsp': 20, 'teaspoon': 20, 'teaspoons': 20, 'ч.л.': 20, 'ч. л.': 20,
    'oz': 48, 'ounce': 48, 'ounces': 48,
    'lb': 5, 'pound': 5, 'pounds': 5,
    'pcs': 30, 'pc': 30, 'piece': 30, 'pieces': 30, 'шт': 30, 'шт.': 30, 'штук': 30,
    'clove': 15, 'cloves': 15,
    'slice': 20, 'slices': 20,
    'pinch': 5, 'bunch': 5, 'can': 6, 'cans': 6,
    'fillet': 8, 'fillets': 8,
    'stalk': 10, 'stalks': 10,
    'sprig': 10, 'sprigs': 10,
    'head': 3, 'heads': 3,
    'stick': 4, 'sticks': 4,
  };
  
  // Find max for this unit
  let maxQty = 100; // Default max for unknown units
  for (const [key, max] of Object.entries(maxQuantities)) {
    if (unit === key || unit.includes(key)) {
      maxQty = max;
      break;
    }
  }
  
  // If quantity exceeds max, set to undefined (will show without quantity)
  if (qty > maxQty) {
    return { ...ingredient, quantity: 0 }; // 0 will be filtered out in frontend
  }
  
  // Round to 2 decimal places
  return { ...ingredient, quantity: Math.round(qty * 100) / 100 };
}

/**
 * Sanitize all ingredients in a recipe
 */
function sanitizeRecipeIngredients(ingredients: Array<{ name: string; quantity: number; unit: string }>): Array<{ name: string; quantity: number; unit: string }> {
  if (!Array.isArray(ingredients)) return [];
  return ingredients.map(sanitizeIngredientQuantity);
}

/**
 * Word-level ingredient match.
 * Avoids false positives like "apple" matching "pineapple" or "corn" matching
 * "cornstarch" by comparing individual words and limiting startsWith to
 * singular/plural differences only (max 3 extra chars).
 */
function wordsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const aWords = a.split(/\s+/).filter(w => w.length >= 3);
  const bWords = b.split(/\s+/).filter(w => w.length >= 3);
  return bWords.some(bw =>
    aWords.some(aw => {
      if (aw === bw) return true;
      const diff = Math.abs(aw.length - bw.length);
      if (diff > 3) return false;
      return aw.startsWith(bw) || bw.startsWith(aw);
    })
  );
}

/**
 * Calculate ingredient match score.
 * Handles both string ingredients ("banana") and object ingredients ({name: "banana"}).
 */
function calculateMatchScore(
  recipeIngredients: any[],
  userIngredients: string[]
): { matchCount: number; matchPercentage: number } {
  if (!recipeIngredients || recipeIngredients.length === 0 || !userIngredients || userIngredients.length === 0) {
    return { matchCount: 0, matchPercentage: 0 };
  }

  const normalizedUserIngredients = userIngredients.map(normalizeIngredient);
  let matchCount = 0;

  for (const recipeIng of recipeIngredients) {
    const raw = typeof recipeIng === 'string'
      ? recipeIng
      : (recipeIng.name || recipeIng.item || recipeIng.ingredient || '');
    const normalizedRecipeIng = normalizeIngredient(raw);
    if (!normalizedRecipeIng) continue;

    const hasMatch = normalizedUserIngredients.some(userIng =>
      wordsMatch(normalizedRecipeIng, userIng)
    );

    if (hasMatch) {
      matchCount++;
    }
  }

  const matchPercentage = recipeIngredients.length > 0
    ? (matchCount / recipeIngredients.length) * 100
    : 0;

  return { matchCount, matchPercentage };
}

// Cache for filter options (refreshed every 5 minutes)
let filterOptionsCache: { data: FilterOptions; timestamp: number } | null = null;
const FILTER_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Recipe Library Service
 */
export const recipeLibraryService = {
  /**
   * Get all available filter options from the database
   * Cached for performance
   */
  getFilterOptions: async (): Promise<FilterOptions> => {
    // Check cache
    if (filterOptionsCache && Date.now() - filterOptionsCache.timestamp < FILTER_CACHE_TTL) {
      return filterOptionsCache.data;
    }

    console.log('[RECIPE LIBRARY] Fetching filter options from database');

    // Fetch all recipes to aggregate filter options
    const cuisineCounts: Record<string, number> = {};
    const mealTypeCounts: Record<string, number> = {};
    const dietTypeCounts: Record<string, number> = {};
    let totalRecipes = 0;

    // Paginate through all recipes
    let offset = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await supabase
        .from('recipes_core')
        .select('cuisine, meal_type, diet_type')
        .range(offset, offset + pageSize - 1);

      if (error) {
        console.error('[RECIPE LIBRARY] Error fetching filter options:', error);
        throw error;
      }

      if (!data || data.length === 0) break;

      for (const recipe of data) {
        totalRecipes++;

        // Normalize and count cuisines
        if (recipe.cuisine) {
          const normalized = recipe.cuisine.toLowerCase().trim().replace(/\s+/g, ' ');
          cuisineCounts[normalized] = (cuisineCounts[normalized] || 0) + 1;
        }

        // Normalize and count meal types
        if (recipe.meal_type) {
          const normalized = recipe.meal_type.toLowerCase().trim().replace(/\s+/g, ' ');
          mealTypeCounts[normalized] = (mealTypeCounts[normalized] || 0) + 1;
        }

        // Normalize and count diet types
        if (recipe.diet_type) {
          const normalized = recipe.diet_type.toLowerCase().trim().replace(/\s+/g, ' ');
          dietTypeCounts[normalized] = (dietTypeCounts[normalized] || 0) + 1;
        }
      }

      if (data.length < pageSize) break;
      offset += pageSize;
    }

    // Convert to arrays and sort by count
    const formatOptions = (counts: Record<string, number>) => {
      return Object.entries(counts)
        .map(([value, count]) => ({
          value,
          label: value.charAt(0).toUpperCase() + value.slice(1),
          count,
        }))
        .sort((a, b) => b.count - a.count);
    };

    const filterOptions: FilterOptions = {
      cuisines: formatOptions(cuisineCounts),
      mealTypes: formatOptions(mealTypeCounts),
      dietTypes: formatOptions(dietTypeCounts),
      totalRecipes,
    };

    // Update cache
    filterOptionsCache = {
      data: filterOptions,
      timestamp: Date.now(),
    };

    console.log(`[RECIPE LIBRARY] Filter options: ${filterOptions.cuisines.length} cuisines, ${filterOptions.mealTypes.length} meal types, ${filterOptions.dietTypes.length} diet types`);

    return filterOptions;
  },

  /**
   * Search recipes with cursor-based pagination
   * Stable ordering: quality_score DESC, id ASC
   * Joins with translations table to return content in requested language
   */
  searchWithCursor: async (params: CursorSearchParams): Promise<CursorSearchResult> => {
    const {
      ingredients = [],
      language = 'en',
      cuisine,
      meal_type,
      diet_type,
      max_time,
      servings_min,
      servings_max,
      equipment,
      limit = 50,
      cursor,
      tier = 'core',
      includeExtended = false,
    } = params;

    console.log(`[RECIPE LIBRARY] Cursor search: cuisine=${cuisine}, meal_type=${meal_type}, tier=${tier}, lang=${language}, cursor=${cursor ? 'yes' : 'no'}`);

    // Normalize `ua` -> `uk` for DB translations, and fall back to English if unknown.
    const effectiveLanguage = normalizeRecipeLanguageCode(language);
    try {
      // Build base query - fetch recipes without translations first for speed
      // Translations will be fetched separately only for the requested language
      let query = supabase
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
          license_id,
          attribution_text,
          source_url,
          quality_score,
          matched_image_id,
          tier,
          cluster_id,
          variant_rank,
          equipment
        `)
        .order('quality_score', { ascending: false })
        .order('id', { ascending: true });

      // Apply tier filter
      if (tier !== 'all') {
        if (includeExtended && tier === 'core') {
          // Include both core and extended
          query = query.in('tier', ['core', 'extended']);
        } else {
          query = query.eq('tier', tier);
        }
      }

      // Exclude bad quality recipes - use neq instead of or to avoid conflicts with cursor pagination
      query = query.neq('core_exclude', true);

      // Apply cuisine filter (case-insensitive with wildcard for partial match)
      if (cuisine) {
        query = query.ilike('cuisine', `%${cuisine}%`);
      }

      // Apply meal type filter (case-insensitive)
      if (meal_type) {
        query = query.ilike('meal_type', `%${meal_type}%`);
      }

      // Apply diet type filter (case-insensitive)
      if (diet_type) {
        query = applyDietFilter(query, diet_type);
      }

      // NOTE: max_time filter is applied client-side after fetching recipes
      // This is more reliable than complex SQL OR conditions
      // The filter is applied in the transformedRecipes processing below
      if (servings_min != null) {
        query = query.gte('servings', servings_min);
      }
      if (servings_max != null) {
        query = query.lte('servings', servings_max);
      }
      if (equipment) {
        query = query.contains('equipment', [equipment]);
      }

      const qualityCursor = cursor && 'score' in cursor ? cursor : undefined;
      const ingredientOffset = cursor && 'offset' in cursor ? Math.max(0, Math.floor(Number(cursor.offset) || 0)) : 0;

      // Apply cursor for pagination
      if (qualityCursor) {
        // Get recipes after the cursor position
        // Using compound cursor: (score, id)
        query = query.or(
          `quality_score.lt.${qualityCursor.score},and(quality_score.eq.${qualityCursor.score},id.gt.${qualityCursor.id})`
        );
      }

      const isIngredientSearch = ingredients.length > 0 && !qualityCursor;
      
      // Phase 1: When ingredients are provided, find matching recipe IDs first
      // using a lightweight query across ALL recipes (no translations, no images),
      // ranked best match first so every match can be paged through.
      let ingredientMatchedIds: string[] | null = null;
      
      if (isIngredientSearch) {
        const buildLightQuery = (from: number, to: number) => {
          let q = supabase
            .from('recipes_core')
            .select('id, ingredients, quality_score')
            .neq('core_exclude', true)
            .order('quality_score', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to);
          
          if (tier !== 'all') {
            if (includeExtended && tier === 'core') {
              q = q.in('tier', ['core', 'extended']);
            } else {
              q = q.eq('tier', tier);
            }
          }
          if (cuisine) q = q.ilike('cuisine', `%${cuisine}%`);
          if (meal_type) q = q.ilike('meal_type', `%${meal_type}%`);
          if (diet_type) q = applyDietFilter(q, diet_type);
          if (servings_min != null) q = q.gte('servings', servings_min);
          if (servings_max != null) q = q.lte('servings', servings_max);
          if (equipment) q = q.contains('equipment', [equipment]);
          return q;
        };
        
        // The light id+ingredients list depends only on the filter set (not on the
        // user's ingredient query or language — matching happens in-memory below),
        // and recipe data is effectively static. Cache it so the full-table scan
        // runs at most once per filter-combo per TTL instead of on every search.
        // The common case (tier='all', no filters) means every ingredient search
        // across all users shares a single cached list.
        const lightCacheKey = `recipes:light2:${JSON.stringify({
          tier,
          ext: includeExtended,
          c: cuisine || '',
          m: meal_type || '',
          d: diet_type || '',
          smin: servings_min ?? null,
          smax: servings_max ?? null,
          eq: equipment || '',
        })}`;

        // Paginate to get ALL recipes (Supabase API limits to 1000 per request)
        let allRecipes: any[] = [];
        try {
          allRecipes = await cached(lightCacheKey, 1800, async () => {
            const acc: any[] = [];
            const PAGE_SIZE = 1000;
            for (let offset = 0; ; offset += PAGE_SIZE) {
              const { data: batch, error: batchErr } = await buildLightQuery(offset, offset + PAGE_SIZE - 1);
              if (batchErr) throw new Error(batchErr.message || 'light query failed');
              if (!batch || batch.length === 0) break;
              acc.push(...batch);
              if (batch.length < PAGE_SIZE) break;
            }
            return acc;
          });
        } catch (lightErr) {
          console.error('[RECIPE LIBRARY] Phase 1 light fetch failed:', lightErr);
          allRecipes = [];
        }

        // Also fetch translated ingredients for the user's language so we can match
        // Ukrainian/etc. ingredient names against translated recipe data. Keyed by
        // language only (static), so it's fetched once per language per TTL.
        let translatedIngredientsMap: Record<string, string> = {};
        if (effectiveLanguage !== 'en') {
          try {
            translatedIngredientsMap = await cached(
              `recipes:transing:${effectiveLanguage}`,
              1800,
              async () => {
                const map: Record<string, string> = {};
                const { data: transIngredients } = await supabase
                  .from('recipes_core_translations')
                  .select('recipe_id, ingredients')
                  .eq('language_code', effectiveLanguage);
                if (transIngredients) {
                  transIngredients.forEach((t: any) => {
                    map[t.recipe_id] = JSON.stringify(t.ingredients).toLowerCase();
                  });
                }
                return map;
              },
            );
          } catch (transErr) {
            console.warn('[RECIPE LIBRARY] Translated ingredients fetch failed:', transErr);
            translatedIngredientsMap = {};
          }
        }
        
        if (allRecipes.length > 0) {
          const lowerIngredients = ingredients.map(i => i.toLowerCase().trim()).filter(i => i.length >= 2);
          
          ingredientMatchedIds = allRecipes
            .filter((r: any) => {
              const baseIngText = JSON.stringify(r.ingredients).toLowerCase();
              const transIngText = translatedIngredientsMap[r.id] || '';
              const combinedText = baseIngText + ' ' + transIngText;

              // Extract individual ingredient names for bidirectional matching
              let recipeIngNames: string[] = [];
              if (Array.isArray(r.ingredients)) {
                recipeIngNames = r.ingredients.map((ing: any) => {
                  if (typeof ing === 'string') return ing.toLowerCase();
                  return ((ing.name || ing.item || ing.ingredient || '') as string).toLowerCase();
                }).filter((n: string) => n.length >= 2);
              }

              return lowerIngredients.some(ing => {
                // Word-level match against individual ingredient names
                // (avoids "apple" matching "pineapple")
                if (recipeIngNames.some(rn => rn.length >= 3 && wordsMatch(rn, ing))) return true;
                // Fallback: check combined text (English + translated) for multi-word or
                // transliterated terms that might not appear as standalone ingredient names.
                // Use word-boundary regex to avoid substring false positives.
                const escaped = ing.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const re = new RegExp(`(?:^|[\\s,;:"'\\[{])${escaped}(?:[\\s,;:"'\\]}]|$)`, 'i');
                if (re.test(combinedText)) return true;
                return false;
              });
            })
            // Ranked by the same score the page is sorted by below. Recipes it
            // scores 0 are dropped there anyway, so they never take a page slot.
            .map((r: any) => ({
              id: String(r.id),
              matchCount: calculateMatchScore(r.ingredients || [], ingredients).matchCount,
              quality: Number(r.quality_score ?? 0),
            }))
            .filter((r) => r.matchCount > 0)
            .sort((a, b) => (b.matchCount - a.matchCount) || (b.quality - a.quality) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .map((r) => r.id);
          
          console.log(`[RECIPE LIBRARY] Phase 1: scanned ${allRecipes.length} recipes, found ${ingredientMatchedIds.length} matching ingredients (lang=${effectiveLanguage}, offset=${ingredientOffset})`);
        }
      }

      const ingredientPageIds = isIngredientSearch && ingredientMatchedIds
        ? ingredientMatchedIds.slice(ingredientOffset, ingredientOffset + limit)
        : [];
      if (isIngredientSearch && ingredientMatchedIds && ingredientPageIds.length === 0) {
        return { recipes: [], totalCount: ingredientMatchedIds.length, hasMore: false, pageEnd: null, nextOffset: null };
      }
      
      // Phase 2: Fetch full recipe data
      // For ingredient search: only this page of the ranking; for regular: use normal limit
      const fetchLimit = ingredientPageIds.length > 0 ? ingredientPageIds.length : limit + 1;
      
      if (ingredientPageIds.length > 0) {
        query = query.in('id', ingredientPageIds);
      }
      
      query = query.limit(fetchLimit);

      const { data: recipes, error } = await query;

      if (error) {
        console.error('[RECIPE LIBRARY] Cursor search error:', error);
        throw new Error(`Recipe search failed: ${error.message}`);
      }

      const recipesToProcess = recipes || [];
      
      let hasMore = !isIngredientSearch && recipesToProcess.length > limit;
      const finalRecipes = isIngredientSearch 
        ? recipesToProcess
        : recipesToProcess.slice(0, limit);
      const pageEndRow = finalRecipes.length > 0 ? finalRecipes[finalRecipes.length - 1] : null;
      const pageEnd = pageEndRow
        ? { quality_score: Number(pageEndRow.quality_score ?? 0), id: String(pageEndRow.id) }
        : null;

      // Fetch translations for the requested language only (optimized - no join)
      const recipeIds = finalRecipes.map((r: any) => r.id);
      let translationsMap: Record<string, any> = {};
      
      if (recipeIds.length > 0 && effectiveLanguage !== 'en') {
        // Batch fetch translations in chunks of 200 to avoid query limits
        for (let i = 0; i < recipeIds.length; i += 200) {
          const chunk = recipeIds.slice(i, i + 200);
          const { data: translations } = await supabase
            .from('recipes_core_translations')
            .select('recipe_id, language_code, title, description, ingredients, steps, tags')
            .in('recipe_id', chunk)
            .eq('language_code', effectiveLanguage);
          
          if (translations) {
            translations.forEach((t: any) => {
              translationsMap[t.recipe_id] = t;
            });
          }
        }
      }
      
      // Attach translations to recipes
      const recipesWithTranslations = finalRecipes.map((r: any) => ({
        ...r,
        recipes_core_translations: translationsMap[r.id] ? [translationsMap[r.id]] : [],
      }));

      // Fetch matched images for recipes that have them (only images with match_score >= 45)
      const recipeIdsWithImages = recipesWithTranslations
        .filter((r: any) => r.matched_image_id)
        .map((r: any) => r.matched_image_id);
      
      let matchedImagesMap: Record<string, any> = {};
      if (recipeIdsWithImages.length > 0) {
        const { data: matchedImages } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, url_thumb, author_name, source_url, license_type, attribution_required, match_score')
          .in('id', recipeIdsWithImages)
          .gte('match_score', 45);

        if (matchedImages) {
          matchedImagesMap = matchedImages.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      // Get accurate count of good recipes (excluding bad ones)
      const { count: totalCount } = await supabase
        .from('recipes_core')
        .select('*', { count: 'exact', head: true })
        .neq('core_exclude', true);
      const extendedCount = 0; // Skip extended count query

      // Helper to pick best translation: requested language → English (only if user selected English)
      const pickBestTranslation = (translations: any[], requestedLang: string, baseRecipe: any) => {
        // First try requested language (accept both uk and ua for Ukrainian)
        if (translations && Array.isArray(translations) && translations.length > 0) {
          let translation = translations.find((t: any) => translationLangMatches(t, requestedLang));
          if (translation?.title) {
            // CRITICAL FIX: Validate that translation content is actually in the target language
            // Some records have language_code='uk' but content is still in English
            const isActuallyTranslated = requestedLang === 'en' || isInLanguage(translation.title, requestedLang as SupportedLanguageCode);
            
            if (isActuallyTranslated) {              return { translation, isTranslated: true, needsTranslation: false };
            } else {
              // Translation record exists but content is still in English - use it as fallback but mark for translation
              // This ensures recipes still show (in English) while they get translated              // Use the English translation as fallback, but mark that it needs proper translation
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
            if (translation?.title) {              return { translation, isTranslated: true, needsTranslation: false };
            }
          }
        }
        
        // If user selected non-English and no translation exists, use base data but mark for translation
        // This ensures we have data to translate from
        if (baseRecipe && baseRecipe.title) {          return {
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

      // Transform recipes - extract translation data
      let transformedRecipes: RecipeLibraryItem[] = recipesWithTranslations
        .filter((recipe: any) => {
          // Ensure recipe has basic data
          if (!recipe.id) {            return false;
          }
          
          // Apply max_time filter here (more reliable than SQL OR conditions)
          if (max_time) {
            const prepTime = recipe.prep_time_minutes || 0;
            const cookTime = recipe.cook_time_minutes || 0;
            const totalTime = prepTime + cookTime;
            // Only filter if we have valid time data (both > 0)
            if (totalTime > 0 && totalTime > max_time) {
              return false;
            }
          }
          
          // Get best available translation (or base data for translation)
          const translations = recipe.recipes_core_translations || [];
          const result = pickBestTranslation(translations, effectiveLanguage, recipe);
          if (!result?.translation?.title) {            return false;
          }
          
          // Ensure recipe has valid ingredients and steps
          // Check both translation and base recipe (fallback to base if translation is missing)
          const translationIngredients = result.translation.ingredients || [];
          const baseIngredients = recipe.ingredients || [];
          const hasIngredients = (Array.isArray(translationIngredients) && translationIngredients.length > 0) ||
                                 (Array.isArray(baseIngredients) && baseIngredients.length > 0);
          
          const translationSteps = result.translation.steps || [];
          const baseSteps = recipe.steps || [];
          const hasSteps = (Array.isArray(translationSteps) && translationSteps.length > 0) ||
                          (Array.isArray(baseSteps) && baseSteps.length > 0);
          
          if (!hasIngredients || !hasSteps) {            return false;
          }
          
          return true;
        })
        .map((recipe: any) => {
          // Get best available translation (or base data for translation)
          const translations = recipe.recipes_core_translations || [];
          const result = pickBestTranslation(translations, effectiveLanguage, recipe);
          const translation = result?.translation;
          const isTranslated = result?.isTranslated ?? false;          
          // Use BASE (English) ingredients for match scoring.
          // Frontend enriches ingredient names with English equivalents via enrichForRecipeSearch()
          // so "Яблука" → sends both "Яблука" and "apples"/"Apples", ensuring English match here.
          // Using translated ingredients would fail because e.g. Ukrainian singular/plural forms
          // ("яблуко"/"яблука") don't substring-match, giving correct recipes a score of 0.
          const baseIngredients = recipe.ingredients || [];
          const { matchCount, matchPercentage } = calculateMatchScore(baseIngredients, ingredients);

          // Use translation ingredients for DISPLAY only
          const recipeIngredients = translation?.ingredients && translation.ingredients.length > 0
            ? translation.ingredients
            : baseIngredients;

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

          return {
            id: recipe.id,
            title: translation?.title || (recipe as any).title || '',
            description: getTranslatedDescription(translation?.description, effectiveLanguage),
            image_url: primary.url,
            image_attribution: primary.attribution ? {
              author_name: primary.attribution.author_name ?? null,
              source_url: primary.attribution.source_url ?? null,
              license_type: primary.attribution.license_type ?? null,
              attribution_required: primary.attribution.attribution_required ?? false,
            } : undefined,
            cuisine: recipe.cuisine,
            meal_type: recipe.meal_type,
            diet_type: recipe.diet_type,
            prep_time_minutes: recipe.prep_time_minutes,
            cook_time_minutes: recipe.cook_time_minutes,
            servings: recipe.servings,
            total_weight_g: recipe.total_weight_g,
            ...libraryNutritionFields(recipe),
            ingredients: sanitizeRecipeIngredients(recipeIngredients),
            base_ingredients: sanitizeRecipeIngredients(baseIngredients),
            steps: (translation?.steps && translation.steps.length > 0) ? translation.steps : (recipe.steps || []),
            tags: translation?.tags || [],
            license_type: recipe.license_id,
            attribution_text: recipe.attribution_text,
            source_url: recipe.source_url,
            match_count: matchCount,
            match_percentage: matchPercentage,
            quality_score: recipe.quality_score,
            equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
            is_translated: isTranslated,
          };
        });
      // Sort by match count if ingredients provided
      if (ingredients.length > 0) {
        // Only keep recipes that match at least one user ingredient
        const beforeFilter = transformedRecipes.length;
        transformedRecipes = transformedRecipes.filter(r => (r.match_count || 0) > 0);

        transformedRecipes.sort((a, b) => {
          if (b.match_count !== a.match_count) {
            return (b.match_count || 0) - (a.match_count || 0);
          }
          return b.quality_score - a.quality_score;
        });

        if (isIngredientSearch) {
          console.log(`[RECIPE LIBRARY] Ingredient filter: ${beforeFilter} → ${transformedRecipes.length} recipes with match_count > 0`);
        }
        
        // For ingredient search, more pages remain while the ranking has more
        // ids (the page itself may come back shorter after filtering).
        if (isIngredientSearch) {
          hasMore = ingredientMatchedIds
            ? ingredientOffset + limit < ingredientMatchedIds.length
            : transformedRecipes.length > limit;
          console.log(`[RECIPE LIBRARY] Ingredient search: sorted ${transformedRecipes.length} recipes by match count, returning top ${limit}`);
        }
      }
      
      // The member's diet: recipes it rejects go, the rest keep their order
      // with the fitting ones first (see recipes/diets.ts).
      if (diet_type) {
        const beforeDiet = transformedRecipes.length;
        transformedRecipes = applyDietToRecipes(transformedRecipes, diet_type);
        if (transformedRecipes.length < beforeDiet) {
          console.log(`[RECIPE LIBRARY] Withheld ${beforeDiet - transformedRecipes.length} recipes for diet: ${diet_type}`);
        }
        if (isIngredientSearch && !ingredientMatchedIds) hasMore = transformedRecipes.length > limit;
      }

      // Slice to limit after sorting (for ingredient search)
      const finalTransformedRecipes = isIngredientSearch 
        ? transformedRecipes.slice(0, limit)
        : transformedRecipes;

      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database
      // If translation doesn't exist, recipe shows in English (base language)
      const translatedCount = finalTransformedRecipes.filter(r => r.is_translated).length;
      const fallbackCount = finalTransformedRecipes.filter(r => !r.is_translated && r.title).length;
      
      if (effectiveLanguage !== 'en' && fallbackCount > 0) {
        console.log(`[RECIPE LIBRARY] Using pre-saved translations: ${translatedCount}/${finalTransformedRecipes.length} in ${effectiveLanguage}, ${fallbackCount} showing in English (no AI translation)`);
      }

      return {
        recipes: finalTransformedRecipes,
        totalCount: totalCount || 0,
        hasMore,
        hasExtended: tier === 'core' && (extendedCount || 0) > 0,
        extendedCount: extendedCount || 0,
        pageEnd,
        nextOffset: isIngredientSearch && ingredientMatchedIds && hasMore ? ingredientOffset + limit : null,
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Cursor search error:', error);
      throw error;
    }
  },

  /**
   * Search recipes by ingredients with ranking
   * Uses recipes_core and recipes_core_translations tables
   * Always uses English translations (most complete) for searching
   * First tries with filters, then falls back to no filters if no results
   */
  searchByIngredients: async (params: RecipeSearchParams): Promise<RecipeSearchResult> => {
    const {
      ingredients = [],
      language = 'en',
      cuisine,
      meal_type,
      diet_type,
      max_time,
      limit = 20,
      offset = 0,
      tier = 'core', // Default to core tier
      onePerCluster = true, // Default to one per cluster
      includeExtended = false, // Don't include extended by default
      exclude_ingredients = [], // Ingredients to exclude (disliked)
      exclude_ids = [], // Recipe IDs to exclude (already shown)
      allergens = [], // The member's allergies — never optional, never overridable
    } = params;

    const allergenList = profileAllergens(allergens);

    console.log(`[RECIPE LIBRARY] Searching with ${ingredients.length} ingredients, lang=${language}, tier=${tier}`);
    console.log(`[RECIPE LIBRARY] Filters: meal_type=${meal_type}, diet_type=${diet_type}, max_time=${max_time}, exclude=${exclude_ingredients.length} ingredients, allergens=${allergenList.join('/') || 'none'}`);

    try {
      // Normalize language code
      const effectiveLanguage = normalizeRecipeLanguageCode(language);
      
      // Phase 1: When ingredients are provided, first find matching recipe IDs
      // using a lightweight query (no translations join) across ALL recipes
      let matchingRecipeIds: string[] | null = null;
      
      if (ingredients.length > 0) {
        const buildLightQuery2 = (from: number, to: number) => {
          let q = supabase
            .from('recipes_core')
            .select('id, ingredients')
            .order('quality_score', { ascending: false })
            .range(from, to);
          
          if (tier !== 'all') {
            q = q.eq('tier', tier);
          }
          if (cuisine) {
            q = q.ilike('cuisine', `%${cuisine}%`);
          }
          if (meal_type) {
            q = q.ilike('meal_type', `%${meal_type}%`);
          }
          if (diet_type) {
            q = applyDietFilter(q, diet_type);
          }
          return q;
        };
        
        let allRecipes: any[] = [];
        let lightError: any = null;
        const PAGE_SIZE2 = 1000;
        for (let offset = 0; ; offset += PAGE_SIZE2) {
          const { data: batch, error: batchErr } = await buildLightQuery2(offset, offset + PAGE_SIZE2 - 1);
          if (batchErr) { lightError = batchErr; break; }
          if (!batch || batch.length === 0) break;
          allRecipes.push(...batch);
          if (batch.length < PAGE_SIZE2) break;
        }
        
        // Also fetch translated ingredients for matching
        let transIngMap: Record<string, string> = {};
        const searchLang = normalizeRecipeLanguageCode(language);
        if (searchLang !== 'en') {
          const { data: transIng } = await supabase
            .from('recipes_core_translations')
            .select('recipe_id, ingredients')
            .eq('language_code', searchLang);
          if (transIng) {
            transIng.forEach((t: any) => {
              transIngMap[t.recipe_id] = JSON.stringify(t.ingredients).toLowerCase();
            });
          }
        }
        
        if (!lightError && allRecipes) {
          const lowerIngredients = ingredients.map(i => i.toLowerCase());
          
          matchingRecipeIds = allRecipes
            .filter((r: any) => {
              const baseText = JSON.stringify(r.ingredients).toLowerCase();
              const transText = transIngMap[r.id] || '';
              const combinedText = baseText + ' ' + transText;
              return lowerIngredients.some(ing => combinedText.includes(ing));
            })
            .map((r: any) => r.id);
          
          // Filter out already-shown recipe IDs so they don't take up fetch slots
          if (exclude_ids.length > 0) {
            const excludeSet = new Set(exclude_ids);
            matchingRecipeIds = matchingRecipeIds.filter(id => !excludeSet.has(id));
          }
          
          console.log(`[RECIPE LIBRARY] Phase 1: scanned ${allRecipes.length} recipes, found ${matchingRecipeIds.length} matching ingredient text${exclude_ids.length > 0 ? ` (excluded ${exclude_ids.length} already shown)` : ''}`);
        }
      }
      
      // Phase 2: Fetch full recipe data with translations
      // If we have matching IDs from phase 1, fetch only those; otherwise use quality-based limit
      const selectFields = `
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
        `;

      let finalRecipes: any[] = [];

      if (matchingRecipeIds !== null && matchingRecipeIds.length > 0) {
        // Batch IDs in chunks of 150 to avoid URL length limits
        const BATCH_SIZE = 150;
        const idsToFetch = matchingRecipeIds.slice(0, 300);
        const batches: string[][] = [];
        for (let i = 0; i < idsToFetch.length; i += BATCH_SIZE) {
          batches.push(idsToFetch.slice(i, i + BATCH_SIZE));
        }

        const batchResults = await Promise.all(batches.map(async (batchIds) => {
          let q = supabase
            .from('recipes_core')
            .select(selectFields)
            .in('id', batchIds)
            .order('quality_score', { ascending: false });

          if (tier !== 'all') q = q.eq('tier', tier);
          if (cuisine) q = q.ilike('cuisine', `%${cuisine}%`);
          if (meal_type) q = q.ilike('meal_type', `%${meal_type}%`);
          if (diet_type) q = applyDietFilter(q, diet_type);

          const { data, error: batchError } = await q;
          if (batchError) {
            console.error('[RECIPE LIBRARY] Batch search error:', batchError);
            throw new Error(`Recipe search failed: ${batchError.message}`);
          }
          return data || [];
        }));

        finalRecipes = batchResults.flat();
        finalRecipes.sort((a: any, b: any) => (b.quality_score || 0) - (a.quality_score || 0));
      } else if (matchingRecipeIds !== null && matchingRecipeIds.length === 0) {
        console.log('[RECIPE LIBRARY] No recipes match the provided ingredients');
      } else {
        let query = supabase
          .from('recipes_core')
          .select(selectFields)
          .order('quality_score', { ascending: false })
          .limit(limit);

        if (tier !== 'all') query = query.eq('tier', tier);
        if (cuisine) query = query.ilike('cuisine', `%${cuisine}%`);
        if (meal_type) query = query.ilike('meal_type', `%${meal_type}%`);
        if (diet_type) query = applyDietFilter(query, diet_type);

        const { data, error } = await query;
        if (error) {
          console.error('[RECIPE LIBRARY] Search error:', error);
          throw new Error(`Recipe search failed: ${error.message}`);
        }
        finalRecipes = data || [];
      }

      console.log(`[RECIPE LIBRARY] Found ${finalRecipes.length} recipes from DB`);

      // Fetch matched images for primary image resolution (Recipes Photos → Matched → DB)
      const matchedIds = finalRecipes.filter((r: any) => r.matched_image_id).map((r: any) => r.matched_image_id);
      let searchByIngMatchedMap: Record<string, any> = {};
      if (matchedIds.length > 0) {
        const { data: matchedImages } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, url_thumb, author_name, source_url, license_type, attribution_required, match_score')
          .in('id', matchedIds)
          .gte('match_score', 45);
        if (matchedImages) {
          searchByIngMatchedMap = matchedImages.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      // CRITICAL: Filter out recipes containing excluded ingredients (disliked)
      // Normalize excluded ingredients for comparison
      const normalizedExclude = exclude_ingredients.map(normalizeIngredient);

      // Counted so an empty result can be explained. A silent allergen filter
      // is indistinguishable from an empty base, which is how the absence of
      // this filter went unnoticed for so long.
      let droppedForAllergens = 0;

      // Helper to pick best translation: requested language → base data
      const pickTranslation = (translations: any[], requestedLang: string, baseRecipe: any) => {
        if (translations && Array.isArray(translations) && translations.length > 0) {
          // Try requested language (accept both uk and ua for Ukrainian)
          const translation = translations.find((t: any) => translationLangMatches(t, requestedLang));
          if (translation?.title) {
            // Validate that translation content is actually in the target language
            const isActuallyTranslated = requestedLang === 'en' || isInLanguage(translation.title, requestedLang as SupportedLanguageCode);
            if (isActuallyTranslated) {
              return { translation, isTranslated: true };
            }
          }
        }
        // Fallback to base recipe data
        return {
          translation: {
            title: baseRecipe.title,
            description: baseRecipe.description || null,
            ingredients: baseRecipe.ingredients || [],
            steps: baseRecipe.steps || [],
            tags: baseRecipe.tags || [],
          },
          isTranslated: false,
        };
      };

      // Transform and rank recipes - use translations when available
      const transformedRecipes: RecipeLibraryItem[] = finalRecipes
        .filter((recipe: any) => {
          if (!recipe.id || !recipe.title) return false;

          // Apply max_time filter
          if (max_time) {
            const prepTime = recipe.prep_time_minutes || 0;
            const cookTime = recipe.cook_time_minutes || 0;
            const totalTime = prepTime + cookTime;
            if (totalTime > 0 && totalTime > max_time) return false;
          }
          
          // Filter out recipes containing excluded ingredients
          if (normalizedExclude.length > 0) {
            const recipeIngredients = recipe.ingredients || [];
            const hasExcluded = recipeIngredients.some((ing: { name: string }) => {
              const normalizedIng = normalizeIngredient(ing.name);
              return normalizedExclude.some(excluded => 
                normalizedIng.includes(excluded) || 
                excluded.includes(normalizedIng) ||
                normalizedIng.split(' ').some(word => 
                  word.length > 2 && excluded.includes(word)
                ) ||
                excluded.split(' ').some(word => 
                  word.length > 2 && normalizedIng.includes(word)
                )
              );
            });
            if (hasExcluded) return false;
          }

          // Allergies, tested against the base English names on the row (the
          // side that says "Mozzarella") rather than the display names.
          if (allergenList.length > 0) {
            const conflict = firstAllergenConflict(recipeIngredientNames(recipe), allergenList);
            if (conflict) {
              droppedForAllergens++;
              return false;
            }
          }

          return true;
        })
        .map((recipe: any) => {
          // Get translation for the requested language
          const translations = recipe.recipes_core_translations || [];
          const { translation, isTranslated } = pickTranslation(translations, effectiveLanguage, recipe);
          
          // Use base (English) ingredients for match scoring.
          // Frontend enriches ingredient names with English equivalents via enrichIngredientNames()
          // so "Яблука" → sends both "Яблука" and "Apples"/"apples", ensuring English match here.
          const baseIngredients = recipe.ingredients || [];
          const { matchCount, matchPercentage } = calculateMatchScore(baseIngredients, ingredients);
          
          // Use translated ingredients for DISPLAY only
          const displayIngredients = (translation?.ingredients && translation.ingredients.length > 0)
            ? translation.ingredients
            : baseIngredients;

          const matchedImg = recipe.matched_image_id ? searchByIngMatchedMap[recipe.matched_image_id] : null;
          const primary = getPrimaryRecipeImage({
            recipeId: recipe.id,
            title: recipe.title || '',
            meal_type: recipe.meal_type,
            cuisine: recipe.cuisine,
            matchedImage: matchedImg || undefined,
            recipeImageUrl: recipe.image_url,
          });

          return {
            id: recipe.id,
            title: translation?.title || recipe.title || '',
            description: getTranslatedDescription(translation?.description || recipe.description, effectiveLanguage),
            image_url: primary.url,
            image_attribution: primary.attribution ? {
              author_name: primary.attribution.author_name ?? null,
              source_url: primary.attribution.source_url ?? null,
              license_type: primary.attribution.license_type ?? null,
              attribution_required: primary.attribution.attribution_required ?? false,
            } : undefined,
            cuisine: recipe.cuisine,
            meal_type: recipe.meal_type,
            diet_type: recipe.diet_type,
            prep_time_minutes: recipe.prep_time_minutes,
            cook_time_minutes: recipe.cook_time_minutes,
            servings: recipe.servings,
            total_weight_g: recipe.total_weight_g,
            ...libraryNutritionFields(recipe),
            ingredients: sanitizeRecipeIngredients(displayIngredients),
            base_ingredients: sanitizeRecipeIngredients(baseIngredients),
            steps: (translation?.steps && translation.steps.length > 0) ? translation.steps : (recipe.steps || []),
            tags: translation?.tags || recipe.tags || [],
            license_type: '', // Not fetched for speed
            attribution_text: null,
            source_url: null,
            match_count: matchCount,
            match_percentage: matchPercentage,
            quality_score: recipe.quality_score,
            equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
            is_translated: isTranslated,
          };
        });
      
      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database

      // Filter and sort by match count (if ingredients provided)
      if (ingredients.length > 0) {
        // CRITICAL: Only keep recipes that match at least one user ingredient
        const matchingRecipes = transformedRecipes.filter(r => (r.match_count || 0) > 0);
        
        // Sort by match count (highest first), then quality score
        matchingRecipes.sort((a, b) => {
          if (b.match_count !== a.match_count) {
            return (b.match_count || 0) - (a.match_count || 0);
          }
          return b.quality_score - a.quality_score;
        });
        
        // Replace transformedRecipes with filtered and sorted results
        transformedRecipes.length = 0;
        transformedRecipes.push(...matchingRecipes);
      }

      // Get total count for current tier
      let countQuery = supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true });
      
      if (tier !== 'all') {
        countQuery = countQuery.eq('tier', tier);
      }
      if (onePerCluster) {
        countQuery = countQuery.or('cluster_id.is.null,variant_rank.eq.1');
      }
      
      const { count: totalCount } = await countQuery;

      // Get extended tier count for "Show more" indicator
      const { count: extendedCount } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('tier', 'extended');

      console.log(`[RECIPE LIBRARY] Found ${transformedRecipes.length} recipes (tier=${tier})`);
      if (droppedForAllergens > 0) {
        console.log(`[RECIPE LIBRARY] Withheld ${droppedForAllergens} recipes for allergens: ${allergenList.join(', ')}`);
      }

      // The member's diet: recipes it rejects go, the rest keep their order
      // with the fitting ones first (see recipes/diets.ts).
      const dietRanked = diet_type ? applyDietToRecipes(transformedRecipes, diet_type) : transformedRecipes;
      if (dietRanked.length < transformedRecipes.length) {
        console.log(`[RECIPE LIBRARY] Withheld ${transformedRecipes.length - dietRanked.length} recipes for diet: ${diet_type}`);
      }

      // Limit to requested amount
      const limitedRecipes = dietRanked.slice(0, limit);

      return {
        recipes: limitedRecipes,
        total: totalCount || limitedRecipes.length,
        hasMore: offset + limitedRecipes.length < (totalCount || 0),
        hasExtended: tier === 'core' && (extendedCount || 0) > 0,
        extendedCount: extendedCount || 0,
        droppedForAllergens,
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Search error:', error);
      throw error;
    }
  },

  /**
   * How many recipes the base has for a diet at all, ingredients aside.
   *
   * Asked only when a diet-filtered search came back empty, to tell the two
   * reasons apart: nothing matching these products, or nothing for this diet
   * ever. Paleo and keto are both offered by the profile picker and have zero
   * recipes, so the second case is real and needs saying out loud instead of
   * being dressed up as the first.
   */
  countByDiet: async (diet_type: string): Promise<number> => {
    const filter = diet_type.trim();
    if (!filter) return 0;
    let query = supabase.from('recipes_core').select('*', { count: 'exact', head: true });
    query = applyDietFilter(query as any, filter) as any;
    const { count } = await query;
    return count || 0;
  },

  /**
   * Search recipes by title/name
   * Uses ilike for partial matching on recipe titles
   */
  searchByTitle: async (params: {
    query: string;
    language?: SupportedLanguageCode;
    limit?: number;
    /** Position in the matching list to start the page at. */
    offset?: number;
    tier?: 'core' | 'extended' | 'all';
    diet_type?: string;
    cuisine?: string;
    /** Also match this cuisine (partial) with `query` in the title, after the full-query matches. */
    cuisine_dish?: { cuisine: string; query: string };
    exclude_ingredients?: string[];
    allergens?: string[];
  }): Promise<RecipeSearchResult> => {
    const {
      query,
      language = 'en',
      limit = 10,
      offset = 0,
      tier = 'core',
      diet_type,
      cuisine,
      cuisine_dish,
      exclude_ingredients = [],
      allergens = [],
    } = params;

    const allergenList = profileAllergens(allergens);

    console.log(`[RECIPE LIBRARY] Searching by title: "${query}", lang=${language}, tier=${tier}`);

    try {
      // Normalize language
      const effectiveLanguage = normalizeRecipeLanguageCode(language);
      
      const recipeSelectFields = `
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
          license_id,
          attribution_text,
          source_url,
          quality_score,
          matched_image_id,
          tier,
          recipes_core_translations (
            language_code,
            title,
            description,
            ingredients,
            steps,
            tags
          )
        `;
      
      // Ids are collected first (cheap) and full rows fetched only for the
      // requested page, so a search can page through every match. PostgREST
      // answers at most 1000 rows per request, so ids are read in pages.
      const ID_PAGE = 1000;
      const IN_CHUNK = 200;
      const pageStart = Math.max(0, Math.floor(offset));
      const need = pageStart + limit + 1;

      const applyRowFilters = (q: any, cuisineLike?: string) => {
        // Browse excludes core_exclude rows; searching every tier must too.
        q = tier !== 'all' ? q.eq('tier', tier) : q.neq('core_exclude', true);
        if (diet_type) q = applyDietFilter(q, diet_type);
        if (cuisine) q = q.eq('cuisine', cuisine);
        if (cuisineLike) q = q.ilike('cuisine', `%${cuisineLike}%`);
        return q;
      };

      const readPages = async (build: (from: number, to: number) => any, upTo: number): Promise<any[]> => {
        const rows: any[] = [];
        for (let from = 0; rows.length < upTo; from += ID_PAGE) {
          const { data, error } = await build(from, from + ID_PAGE - 1);
          if (error) throw new Error(`Recipe title search failed: ${error.message}`);
          if (!data || data.length === 0) break;
          rows.push(...data);
          if (data.length < ID_PAGE) break;
        }
        return rows;
      };

      const hasNonLatinChars = /[^\u0000-\u007F]/.test(query); // Cyrillic, accented chars etc.
      const searchTranslations = effectiveLanguage !== 'en' || hasNonLatinChars;
      let englishCount = 0;
      let translatedCount = 0;

      // Recipes whose title contains `titleQuery`, within the filters: English
      // base titles best quality first, plus translated titles in the member's
      // language. Translated matches first for non-Latin queries.
      const titleMatchIds = async (titleQuery: string, cuisineLike?: string): Promise<string[]> => {
        // Quality order is stable, so reading only as far as this page needs is safe.
        const englishRows = await readPages((from, to) => applyRowFilters(
          supabase
            .from('recipes_core')
            .select('id')
            .ilike('title', `%${titleQuery}%`)
            .order('quality_score', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
          cuisineLike,
        ), need);
        const english = englishRows.map((r: any) => String(r.id));
        englishCount += english.length;

        let translated: string[] = [];
        if (searchTranslations) {
          try {
            // Every translated match: they are re-ordered by quality below, and
            // only the full set gives the same order on every page.
            const transRows = await readPages((from, to) => supabase
              .from('recipes_core_translations')
              .select('recipe_id')
              .eq('language_code', effectiveLanguage)
              .ilike('title', `%${titleQuery}%`)
              .order('recipe_id', { ascending: true })
              .range(from, to), Number.POSITIVE_INFINITY);
            const candidates = [...new Set(transRows.map((t: any) => String(t.recipe_id)))];

            // Keep the ones passing the same filters, best quality first
            const ranked: { id: string; quality_score: number }[] = [];
            for (let i = 0; i < candidates.length; i += IN_CHUNK) {
              const { data: rows } = await applyRowFilters(
                supabase
                  .from('recipes_core')
                  .select('id, quality_score')
                  .in('id', candidates.slice(i, i + IN_CHUNK)),
                cuisineLike,
              );
              for (const r of rows || []) ranked.push({ id: String(r.id), quality_score: Number(r.quality_score ?? 0) });
            }
            ranked.sort((a, b) => (b.quality_score - a.quality_score) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
            translated = ranked.map(r => r.id);
            translatedCount += translated.length;
          } catch (transSearchErr: any) {
            console.warn('[RECIPE LIBRARY] Translation title search failed:', transSearchErr.message);
          }
        }

        return hasNonLatinChars ? [...translated, ...english] : [...english, ...translated];
      };

      const primaryIds = await titleMatchIds(query);
      // "lithuanian soup": the whole query in the title first, then that
      // cuisine's recipes with the rest of the query in the title.
      const cuisineDishIds = cuisine_dish && primaryIds.length < need
        ? await titleMatchIds(cuisine_dish.query, cuisine_dish.cuisine)
        : [];

      const mergedIds = [...new Set([...primaryIds, ...cuisineDishIds])];
      const hasMore = mergedIds.length > pageStart + limit;
      const pageIds = mergedIds.slice(pageStart, pageStart + limit);

      let uniqueRecipes: any[] = [];
      if (pageIds.length > 0) {
        const { data: pageRows, error: pageError } = await supabase
          .from('recipes_core')
          .select(recipeSelectFields)
          .in('id', pageIds);
        if (pageError) {
          console.error('[RECIPE LIBRARY] Title search page fetch error:', pageError);
          throw new Error(`Recipe title search failed: ${pageError.message}`);
        }
        const rowsById = new Map((pageRows || []).map((r: any) => [String(r.id), r]));
        uniqueRecipes = pageIds.map(id => rowsById.get(id)).filter(Boolean);
      }

      console.log(`[RECIPE LIBRARY] Found ${uniqueRecipes.length} recipes by title (${englishCount} English + ${translatedCount} translated, offset=${pageStart}, hasMore=${hasMore})`);

      // CRITICAL: Filter out recipes containing excluded ingredients (disliked)
      // Normalize excluded ingredients for comparison
      const normalizedExclude = exclude_ingredients.map(normalizeIngredient);
      let droppedForAllergens = 0;
      const dietGoal = diet_type ? goalFromDietType(diet_type) : null;

      // Helper to pick best translation
      const pickBestTranslation = (translations: any[], requestedLang: string, baseRecipe: any) => {
        if (translations && Array.isArray(translations) && translations.length > 0) {
          let translation = translations.find((t: any) => translationLangMatches(t, requestedLang));
          if (translation?.title) return { translation, isTranslated: true, needsTranslation: false };
          
          if (requestedLang === 'en') {
            translation = translations.find((t: any) => t.language_code === 'en');
            if (translation?.title) return { translation, isTranslated: true, needsTranslation: false };
          }
        }
        
        if (baseRecipe && baseRecipe.title) {
          return {
            translation: {
              title: baseRecipe.title,
              description: baseRecipe.description || null,
              ingredients: baseRecipe.ingredients || [],
              steps: baseRecipe.steps || [],
              tags: baseRecipe.tags || [],
              language_code: 'en',
            },
            isTranslated: false,
            needsTranslation: requestedLang !== 'en',
          };
        }
        
        return null;
      };

      // Fetch matched images for recipes that have them (only images with match_score >= 45)
      const matchedImageIds = (uniqueRecipes || [])
        .filter((r: any) => r.matched_image_id)
        .map((r: any) => r.matched_image_id);

      let matchedImagesMap: Record<string, any> = {};
      if (matchedImageIds.length > 0) {
        const { data: matchedImages } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, url_thumb, author_name, source_url, license_type, attribution_required, match_score')
          .in('id', matchedImageIds)
          .gte('match_score', 45);

        if (matchedImages) {
          matchedImagesMap = matchedImages.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      // Transform recipes and filter by excluded ingredients
      let transformedRecipes: RecipeLibraryItem[] = (uniqueRecipes || [])
        .filter((recipe: any) => {
          if (!recipe.id) return false;
          
          // Get translation
          const translations = recipe.recipes_core_translations || [];
          const result = pickBestTranslation(translations, effectiveLanguage, recipe);
          if (!result?.translation?.title) return false;
          
          // Filter out recipes containing excluded ingredients
          if (normalizedExclude.length > 0) {
            const recipeIngredients = result.translation.ingredients || recipe.ingredients || [];
            const hasExcluded = recipeIngredients.some((ing: { name: string }) => {
              const normalizedIng = normalizeIngredient(ing.name);
              return normalizedExclude.some(excluded => 
                normalizedIng.includes(excluded) || 
                excluded.includes(normalizedIng) ||
                normalizedIng.split(' ').some(word => 
                  word.length > 2 && excluded.includes(word)
                ) ||
                excluded.split(' ').some(word => 
                  word.length > 2 && normalizedIng.includes(word)
                )
              );
            });
            if (hasExcluded) return false;
          }

          // Allergies, tested against the row's base English names.
          if (allergenList.length > 0) {
            const conflict = firstAllergenConflict(recipeIngredientNames(recipe), allergenList);
            if (conflict) {
              droppedForAllergens++;
              return false;
            }
          }
          // The member's diet, decided from the same English names.
          if (dietGoal && dietFit(recipe, [dietGoal]) === null) return false;
          return true;
        })
        .map((recipe: any) => {
          const translations = recipe.recipes_core_translations || [];
          const result = pickBestTranslation(translations, effectiveLanguage, recipe);
          const translation = result?.translation;
          const isTranslated = result?.isTranslated ?? false;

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

          const normalizedSteps = translation?.steps || recipe.steps || [];
          const stepCount = Array.isArray(normalizedSteps) ? normalizedSteps.length : 0;
          let prepTime = recipe.prep_time_minutes || 0;
          let cookTime = recipe.cook_time_minutes || 0;
          if (prepTime === 0 && cookTime === 0 && stepCount > 0) {
            prepTime = Math.min(60, Math.max(5, stepCount * 2));
            cookTime = Math.min(120, Math.max(10, stepCount * 4));
          }
          
          return {
            id: recipe.id,
            title: translation?.title || recipe.title || 'Untitled Recipe',
            description: getTranslatedDescription(translation?.description || recipe.description, effectiveLanguage),
            image_url: primary.url,
            cuisine: recipe.cuisine || '',
            meal_type: recipe.meal_type || '',
            diet_type: recipe.diet_type || null,
            prep_time_minutes: prepTime,
            cook_time_minutes: cookTime,
            servings: recipe.servings || 4,
            ...libraryNutritionFields(recipe),
            ingredients: sanitizeRecipeIngredients(translation?.ingredients || recipe.ingredients || []),
            steps: normalizedSteps,
            tags: translation?.tags || recipe.tags || [],
            license_type: 'unknown',
            attribution_text: recipe.attribution_text || null,
            source_url: recipe.source_url || null,
            quality_score: recipe.quality_score || 0,
            equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
            match_percentage: 100, // Title match is considered 100%
            is_translated: isTranslated,
          };
        });
      
      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database

      return {
        recipes: transformedRecipes,
        total: transformedRecipes.length,
        hasMore,
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Title search error:', error);
      throw error;
    }
  },

  /**
   * Get a single recipe by ID with translation
   * Uses recipes_core and recipes_core_translations tables
   */
  getRecipeById: async (
    recipeId: string,
    language: SupportedLanguageCode = 'en'
  ): Promise<RecipeLibraryItem | null> => {
    console.log(`[RECIPE LIBRARY] Getting recipe ${recipeId} in ${language}`);

    try {
      const effectiveLanguage = normalizeRecipeLanguageCode(language);
      // Only the requested language and the English fallback are read below;
      // embedding all fifteen sent every language's ingredients and steps.
      const translationLanguages = [...new Set(effectiveLanguage === 'uk' ? ['uk', 'ua', 'en'] : [effectiveLanguage, 'en'])];

      // First try to get with requested language
      let { data: recipe, error } = await supabase
        .from('recipes_core')
        .select(`
          id,
          cuisine,
          meal_type,
          diet_type,
          allergens,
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
          license_id,
          attribution_text,
          source_url,
          quality_score,
          matched_image_id,
          equipment,
          recipes_core_translations (
            language_code,
            title,
            description,
            ingredients,
            steps,
            tags
          ),
          recipe_images_matched!recipes_core_matched_image_id_fkey (
            url_full,
            url_thumb,
            author_name,
            source_url,
            license_type,
            attribution_required
          )
        `)
        .eq('id', recipeId)
        .in('recipes_core_translations.language_code', translationLanguages)
        .single();

      if (error || !recipe) {
        console.error('[RECIPE LIBRARY] Recipe not found:', error);
        return null;
      }

      // Find translation in requested language or fallback to English
      const translations = recipe.recipes_core_translations || [];
      let translation = translations.find((t: any) => translationLangMatches(t, effectiveLanguage));
      let isTranslated = false;
      let needsOnDemandTranslation = false;

      // Validate that translation content is actually in the target language
      if (translation?.title) {
        const isActuallyTranslated = effectiveLanguage === 'en' || isInLanguage(translation.title, effectiveLanguage);
        if (!isActuallyTranslated) {
          // Title may look English but ingredients could still be translated
          // Keep translated ingredients/steps if available, use base title as fallback
          const { data: coreRecipe } = await supabase
            .from('recipes_core')
            .select('title, description, ingredients, steps, tags')
            .eq('id', recipeId)
            .single();
          
          if (coreRecipe) {
            const translatedIngredients = translation.ingredients && translation.ingredients.length > 0
              ? translation.ingredients
              : coreRecipe.ingredients || [];
            const translatedSteps = translation.steps && translation.steps.length > 0
              ? translation.steps
              : coreRecipe.steps || [];
            translation = {
              title: coreRecipe.title || 'Untitled Recipe',
              description: translation.description || coreRecipe.description || '',
              ingredients: translatedIngredients,
              steps: translatedSteps,
              tags: translation.tags || coreRecipe.tags || [],
              language_code: translation.language_code,
            };
          }
          isTranslated = false;
        } else {
          isTranslated = true;
        }
      }

      if (!translation) {
        // Only fallback to English if user selected English
        if (effectiveLanguage === 'en') {
          translation = translations.find((t: any) => t.language_code === 'en');
          isTranslated = !!translation;
        } else {
          // For non-English, we need to translate - use base recipe data
          const { data: coreRecipe } = await supabase
            .from('recipes_core')
            .select('title, description, ingredients, steps, tags')
            .eq('id', recipeId)
            .single();
          
          if (coreRecipe) {
            translation = {
              title: coreRecipe.title || 'Untitled Recipe',
              description: coreRecipe.description || '',
              ingredients: coreRecipe.ingredients || [],
              steps: coreRecipe.steps || [],
              tags: coreRecipe.tags || [],
              language_code: 'en',
            };
            isTranslated = false;
            needsOnDemandTranslation = true;
          }
        }
      }

      if (!translation) {
        console.error('[RECIPE LIBRARY] No translation found for recipe:', recipeId);
        // Try to get recipe data directly from recipes_core (fallback for recipes without translations)
        const { data: coreRecipe } = await supabase
          .from('recipes_core')
          .select('title, description, ingredients, steps, tags')
          .eq('id', recipeId)
          .single();
        
        if (coreRecipe) {
          // Use core recipe data as fallback (English base)
          translation = {
            title: coreRecipe.title || 'Untitled Recipe',
            description: coreRecipe.description || '',
            ingredients: coreRecipe.ingredients || [],
            steps: coreRecipe.steps || [],
            tags: coreRecipe.tags || [],
            language_code: 'en',
          };
          isTranslated = false;
          // NO AI TRANSLATION - recipes are fully free
          // If no translation exists, show in English
          console.log(`[RECIPE LIBRARY] No translation found for recipe ${recipeId} in ${effectiveLanguage}, showing in English (no AI translation)`);
        } else {
          return null;
        }
      }

      // On-demand translation (detail view only): if the user's language has no
      // valid stored translation, translate this single recipe via AI and cache it
      // into recipes_core_translations so it — and the recipe list, which reads the
      // same table — shows in the user's language from now on. This is lazy and
      // cached (at most one AI call per recipe per language, ever) and fully guarded:
      // any failure falls back to the English base text.
      if (effectiveLanguage !== 'en' && translation && !isTranslated) {
        try {
          const { recipeTranslationService } = await import('./recipeTranslationService.js');
          const generated = await recipeTranslationService.generateTranslation(
            {
              id: recipeId,
              title: translation.title,
              description: translation.description,
              ingredients: translation.ingredients,
              steps: translation.steps,
              tags: translation.tags,
              meal_type: recipe.meal_type,
              diet_type: recipe.diet_type,
            } as any,
            language,
          );

          if (generated?.title && isInLanguage(generated.title, language)) {
            translation = {
              title: generated.title,
              description: generated.description ?? translation.description,
              ingredients: generated.ingredients ?? translation.ingredients,
              steps: generated.steps ?? translation.steps,
              tags: generated.tags ?? translation.tags,
              language_code: effectiveLanguage,
            };
            isTranslated = true;

            // Persist to the shared translations table (best-effort, non-blocking).
            supabase
              .from('recipes_core_translations')
              .upsert(
                {
                  recipe_id: recipeId,
                  language_code: effectiveLanguage,
                  title: translation.title,
                  description: translation.description,
                  ingredients: translation.ingredients,
                  steps: translation.steps,
                  tags: translation.tags,
                },
                { onConflict: 'recipe_id,language_code' },
              )
              .then(() => {}, () => {});
          }
        } catch {
          // Keep English fallback on any translation failure.
        }
      }

      const matchedImage = Array.isArray(recipe.recipe_images_matched)
        ? recipe.recipe_images_matched.find((img: any) => img.url_full && (img.match_score || 0) >= 45)
        : recipe.recipe_images_matched;
      const baseRecipe = recipe as { id?: string; title?: string; meal_type?: string; cuisine?: string; image_url?: string };
      const primary = getPrimaryRecipeImage({
        recipeId: baseRecipe.id,
        title: baseRecipe.title || '',
        meal_type: baseRecipe.meal_type,
        cuisine: baseRecipe.cuisine,
        matchedImage: matchedImage || undefined,
        recipeImageUrl: baseRecipe.image_url,
      });
      const imageAttribution = primary.attribution ? {
        author_name: primary.attribution.author_name ?? null,
        source_url: primary.attribution.source_url ?? null,
        license_type: primary.attribution.license_type ?? null,
        attribution_required: primary.attribution.attribution_required ?? false,
      } : null;

      return {
        id: recipe.id,
        title: translation.title,
        description: getTranslatedDescription(translation.description, effectiveLanguage),
        image_url: primary.url,
        cuisine: recipe.cuisine,
        meal_type: recipe.meal_type,
        diet_type: recipe.diet_type,
        allergens: Array.isArray(recipe.allergens) ? recipe.allergens : undefined,
        prep_time_minutes: recipe.prep_time_minutes,
        cook_time_minutes: recipe.cook_time_minutes,
        servings: recipe.servings,
        total_weight_g: recipe.total_weight_g,
        ...libraryNutritionFields(recipe),
        ingredients: translation.ingredients || [],
        steps: translation.steps || [],
        tags: translation.tags || [],
        license_type: recipe.license_id,
        attribution_text: recipe.attribution_text,
        source_url: recipe.source_url,
        quality_score: recipe.quality_score,
        equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
        is_translated: isTranslated,
        image_attribution: imageAttribution,
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Get recipe error:', error);
      return null;
    }
  },

  /**
   * Best-effort, capped background backfill of missing translations for a set of
   * recipes. Used by the list/search endpoint (fire-and-forget) so the recipe list
   * progressively appears in the user's language without blocking the response.
   * Skips recipes that already have a valid translation and caps the number of AI
   * calls per invocation to bound cost. All failures are swallowed.
   */
  backfillTranslations: async (
    recipeIds: string[],
    language: SupportedLanguageCode,
    cap: number = 6,
  ): Promise<void> => {
    try {
      const effectiveLanguage = normalizeRecipeLanguageCode(language);
      if (effectiveLanguage === 'en' || !recipeIds || recipeIds.length === 0) return;

      const uniqueIds = [...new Set(recipeIds.filter(Boolean))];

      // Skip recipes that already have a valid translation in this language.
      const { data: existing } = await supabase
        .from('recipes_core_translations')
        .select('recipe_id, title')
        .in('recipe_id', uniqueIds)
        .eq('language_code', effectiveLanguage);

      const alreadyValid = new Set<string>();
      for (const row of existing || []) {
        if (row.title && isInLanguage(row.title, language)) alreadyValid.add(row.recipe_id);
      }

      const todo = uniqueIds.filter(id => !alreadyValid.has(id)).slice(0, Math.max(0, cap));
      if (todo.length === 0) return;

      // Fetch base (English) data for the recipes to translate.
      const { data: baseRecipes } = await supabase
        .from('recipes_core')
        .select('id, title, description, ingredients, steps, tags, meal_type, diet_type')
        .in('id', todo);
      if (!baseRecipes || baseRecipes.length === 0) return;

      const { recipeTranslationService } = await import('./recipeTranslationService.js');

      // Translate sequentially to keep provider load and cost bounded.
      for (const base of baseRecipes) {
        try {
          const generated = await recipeTranslationService.generateTranslation(base as any, language);
          if (generated?.title && isInLanguage(generated.title, language)) {
            await supabase
              .from('recipes_core_translations')
              .upsert(
                {
                  recipe_id: base.id,
                  language_code: effectiveLanguage,
                  title: generated.title,
                  description: generated.description ?? base.description,
                  ingredients: generated.ingredients ?? base.ingredients,
                  steps: generated.steps ?? base.steps,
                  tags: generated.tags ?? base.tags,
                },
                { onConflict: 'recipe_id,language_code' },
              );
          }
        } catch {
          // Skip this recipe on failure; continue with the rest.
        }
      }
    } catch {
      // Best-effort only — never affect the request that triggered it.
    }
  },

  /**
   * Get recipe suggestions based on pantry items
   * Used for home page and AI suggestions
   * Data is directly in recipes_core table
   * 
   * AI Suggestions feature: Returns recipes from the END of the database
   * (recipes that users don't see quickly by scrolling) to provide variety
   */
  getSuggestions: async (
    pantryItems: string[],
    language: SupportedLanguageCode = 'en',
    excludeIds: string[] = [],
    limit: number = 5
  ): Promise<RecipeLibraryItem[]> => {
    console.log(`[RECIPE LIBRARY] Getting suggestions for ${pantryItems.length} pantry items (randomized)`);

    try {
      // OPTIMIZED: Two-step approach to avoid slow queries
      // Step 1: Get random recipe IDs from top 500 recipes (fast, no joins)
      const maxRecipesToConsider = 500;
      const maxOffset = Math.max(0, maxRecipesToConsider - limit * 4);
      const randomOffset = Math.floor(Math.random() * maxOffset);
      
      // Normalize language code
      const effectiveLanguage = normalizeRecipeLanguageCode(language);
      
      // Step 1: Get just the IDs first (fast query, no joins)
      const { data: recipeIds, error: idsError } = await supabase
        .from('recipes_core')
        .select('id')
        .not('title', 'is', null)
        .order('quality_score', { ascending: false })
        .range(randomOffset, randomOffset + limit * 4 - 1);
      
      if (idsError || !recipeIds || recipeIds.length === 0) {
        console.error('[RECIPE LIBRARY] Failed to get recipe IDs:', idsError);
        return [];
      }
      
      const ids = recipeIds.map(r => r.id);
      
      // Step 2: Get full recipe data with translations for the selected IDs
      let query = supabase
        .from('recipes_core')
        .select(`
          id,
          title,
          description,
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
          license_id,
          attribution_text,
          source_url,
          quality_score,
          matched_image_id,
          ingredients,
          steps,
          tags,
          recipes_core_translations (
            language_code,
            title,
            description,
            ingredients,
            steps,
            tags
          )
        `)
        .in('id', ids);

      // Exclude already seen recipes
      if (excludeIds.length > 0) {
        query = query.not('id', 'in', `(${excludeIds.join(',')})`);
      }

      const { data: recipes, error } = await query;

      if (error) {
        console.error('[RECIPE LIBRARY] Suggestions error:', error);
        throw error;
      }

      // Fetch matched images for recipes that have them (same logic as main recipe endpoint)
      const matchedImageIds = (recipes || [])
        .filter((r: any) => r.matched_image_id)
        .map((r: any) => r.matched_image_id);

      let matchedImagesMap: Record<string, any> = {};
      if (matchedImageIds.length > 0) {
        // Only use images with match_score >= 45 to filter out poor matches
        const { data: matchedImages } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, url_thumb, author_name, source_url, license_type, attribution_required, match_score')
          .in('id', matchedImageIds)
          .gte('match_score', 45);

        if (matchedImages) {
          matchedImagesMap = matchedImages.reduce((acc: any, img: any) => {
            acc[img.id] = img;
            return acc;
          }, {});
        }
      }

      // Helper to pick best translation: requested language → English (only if user selected English)
      const pickTranslation = (recipe: any, requestedLang: string) => {
        const translations = recipe.recipes_core_translations || [];
        if (Array.isArray(translations) && translations.length > 0) {
          // First try requested language (accept both uk and ua for Ukrainian)
          let trans = translations.find((t: any) => translationLangMatches(t, requestedLang));
          if (trans?.title) return { ...trans, isTranslated: true };
          
          // Only fallback to English if user selected English
          if (requestedLang === 'en') {
            trans = translations.find((t: any) => t.language_code === 'en');
            if (trans?.title) return { ...trans, isTranslated: true };
          }
        }
        // Use base data but mark for translation (if not English)
        return {
          title: recipe.title,
          description: recipe.description,
          ingredients: recipe.ingredients,
          steps: recipe.steps,
          tags: recipe.tags,
          isTranslated: false,
        };
      };

      // Transform and rank by pantry match - use translations when available
      let rankedRecipes: RecipeLibraryItem[] = (recipes || [])
        .filter((recipe: any) => recipe.title) // Only include recipes with titles
        .map((recipe: any) => {
          const trans = pickTranslation(recipe, effectiveLanguage);
          const recipeIngredients = trans.ingredients || recipe.ingredients || [];
          const { matchCount, matchPercentage } = calculateMatchScore(recipeIngredients, pantryItems);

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

          return {
            id: recipe.id,
            title: trans.title || recipe.title,
            description: getTranslatedDescription(trans.description || recipe.description, effectiveLanguage),
            image_url: primary.url,
            cuisine: recipe.cuisine,
            meal_type: recipe.meal_type,
            diet_type: recipe.diet_type,
            prep_time_minutes: recipe.prep_time_minutes,
            cook_time_minutes: recipe.cook_time_minutes,
            servings: recipe.servings,
            total_weight_g: recipe.total_weight_g,
            ...libraryNutritionFields(recipe),
            ingredients: sanitizeRecipeIngredients(recipeIngredients),
            steps: trans.steps || recipe.steps || [],
            tags: trans.tags || recipe.tags || [],
            license_type: recipe.license_id,
            attribution_text: recipe.attribution_text,
            source_url: recipe.source_url,
            match_count: matchCount,
            match_percentage: matchPercentage,
            quality_score: recipe.quality_score,
            equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
            is_translated: trans.isTranslated,
            image_attribution: primary.attribution ? {
              author_name: primary.attribution.author_name ?? null,
              source_url: primary.attribution.source_url ?? null,
              license_type: primary.attribution.license_type ?? null,
              attribution_required: primary.attribution.attribution_required ?? false,
            } : null,
          };
        });

      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database

      // For AI Suggestions: Don't re-sort by quality_score (keep the "end of database" order)
      // Only sort by match count if pantry items are provided
      if (pantryItems.length > 0) {
        rankedRecipes.sort((a, b) => {
          // Sort by match count only (higher matches first)
          return (b.match_count || 0) - (a.match_count || 0);
        });
      }
      // If no pantry items, keep the original order (ascending quality_score = end of database)

      // For non-English users, prefer recipes that actually have a translation so
      // "check more recipes" doesn't surface English recipes while translated ones
      // are still available. Untranslated recipes are only used to fill the limit.
      if (effectiveLanguage !== 'en') {
        rankedRecipes = [
          ...rankedRecipes.filter(r => r.is_translated),
          ...rankedRecipes.filter(r => !r.is_translated),
        ];
      }

      // Apply diversity constraint (max 2 per cuisine)
      const cuisineCounts: Record<string, number> = {};
      const diverseRecipes: RecipeLibraryItem[] = [];

      for (const recipe of rankedRecipes) {
        const cuisine = recipe.cuisine || 'unknown';
        const currentCount = cuisineCounts[cuisine] || 0;

        if (currentCount < 2) {
          diverseRecipes.push(recipe);
          cuisineCounts[cuisine] = currentCount + 1;

          if (diverseRecipes.length >= limit) {
            break;
          }
        }
      }

      // Fill remaining slots if needed
      if (diverseRecipes.length < limit) {
        for (const recipe of rankedRecipes) {
          if (!diverseRecipes.find(r => r.id === recipe.id)) {
            diverseRecipes.push(recipe);
            if (diverseRecipes.length >= limit) {
              break;
            }
          }
        }
      }

      console.log(`[RECIPE LIBRARY] Returning ${diverseRecipes.length} AI suggestions (from end of database)`);
      return diverseRecipes.slice(0, limit);
    } catch (error) {
      console.error('[RECIPE LIBRARY] Suggestions error:', error);
      throw error;
    }
  },

  /**
   * Get recipe count for statistics
   * Uses recipes_core table
   */
  getRecipeCount: async (): Promise<number> => {
    const { count, error } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.error('[RECIPE LIBRARY] Count error:', error);
      return 0;
    }

    return count || 0;
  },

  /**
   * Get cluster variants for a recipe
   * Used for "More variations (N)" on recipe detail page
   */
  getClusterVariants: async (
    recipeId: string,
    limit: number = 10
  ): Promise<{
    clusterId: string | null;
    variantCount: number;
    variants: Array<{
      id: string;
      title: string;
      cuisine: string;
      quality_score: number;
      image_url: string | null;
    }>;
  }> => {
    console.log(`[RECIPE LIBRARY] Getting cluster variants for recipe ${recipeId}`);

    try {
      // Get the recipe's cluster_id
      const { data: recipe, error } = await supabase
        .from('recipes_core')
        .select('cluster_id')
        .eq('id', recipeId)
        .single();

      if (error || !recipe || !recipe.cluster_id) {
        return { clusterId: null, variantCount: 0, variants: [] };
      }

      // Get all variants in the cluster
      const { data: variants, error: variantsError } = await supabase
        .from('recipes_core')
        .select('id, title, cuisine, quality_score, image_url, variant_rank')
        .eq('cluster_id', recipe.cluster_id)
        .neq('id', recipeId) // Exclude current recipe
        .order('variant_rank', { ascending: true })
        .limit(limit);

      if (variantsError || !variants) {
        return { clusterId: recipe.cluster_id, variantCount: 0, variants: [] };
      }

      // Get total count in cluster
      const { count: totalCount } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('cluster_id', recipe.cluster_id);

      return {
        clusterId: recipe.cluster_id,
        variantCount: (totalCount || 0) - 1, // Exclude current recipe
        variants: variants.map(v => ({
          id: v.id,
          title: v.title,
          cuisine: v.cuisine,
          quality_score: v.quality_score,
          image_url: v.image_url,
        })),
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Cluster variants error:', error);
      return { clusterId: null, variantCount: 0, variants: [] };
    }
  },

  /**
   * Get tier statistics for dashboard
   */
  getTierStats: async (): Promise<{
    coreCount: number;
    extendedCount: number;
    totalCount: number;
    clusterCount: number;
    avgQualityScore: number;
  }> => {
    const { count: coreCount } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true })
      .eq('tier', 'core');

    const { count: extendedCount } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true })
      .eq('tier', 'extended');

    const { count: clusterCount } = await supabase
      .from('recipe_clusters')
      .select('id', { count: 'exact', head: true });

    const { data: avgData } = await supabase
      .from('recipes_core')
      .select('quality_score')
      .limit(1000);

    const avgScore = avgData && avgData.length > 0
      ? avgData.reduce((sum, r) => sum + (r.quality_score || 0), 0) / avgData.length
      : 0;

    return {
      coreCount: coreCount || 0,
      extendedCount: extendedCount || 0,
      totalCount: (coreCount || 0) + (extendedCount || 0),
      clusterCount: clusterCount || 0,
      avgQualityScore: Math.round(avgScore),
    };
  },

  /**
   * Check if translation exists for a recipe
   * Uses recipes_core_translations table
   */
  hasTranslation: async (recipeId: string, language: SupportedLanguageCode): Promise<boolean> => {
    const { data, error } = await supabase
      .from('recipes_core_translations')
      .select('id')
      .eq('recipe_id', recipeId)
      .eq('language_code', language)
      .single();

    return !error && !!data;
  },

  /**
   * Get a random recipe from the database
   * Used for "Another Recipe" button - NO AI, just database lookup
   * Only returns recipes that have translations (with title, ingredients, steps)
   *
   * "At random" describes how the recipe is chosen, not whether it may be
   * recommended: a random recipe is still a recommendation, so the member's
   * allergies apply to it exactly as they do to a search. `dietType` was
   * accepted here and then never used, which is how tapping "Another recipe" on
   * a browsed dish could hand a vegetarian a chicken one.
   *
   * NOTE: `mealType` is still accepted and ignored. Left alone deliberately —
   * narrowing the pool by it would change which recipes this returns, which is
   * not this change.
   */
  getRandomRecipe: async (
    language: SupportedLanguageCode = 'en',
    excludeIds: string[] = [],
    mealType?: string,
    dietType?: string,
    allergens: string[] = []
  ): Promise<RecipeLibraryItem | null> => {
    const allergenList = profileAllergens(allergens);
    const dietFilter = String(dietType || '').trim();
    console.log(
      `[RECIPE LIBRARY] Getting random recipe (lang=${language}, excluding ${excludeIds.length} recipes, ` +
      `meal=${mealType || 'any'}, diet=${dietFilter || 'any'}, allergens=${allergenList.join('/') || 'none'})`
    );

    try {
      // Get recipes directly from recipes_core (data is already in the table)
      let randomQuery = supabase
        .from('recipes_core')
        .select(`
          id,
          title,
          description,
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
          license_id,
          attribution_text,
          source_url,
          quality_score,
          matched_image_id,
          ingredients,
          steps,
          tags
        `)
        .not('title', 'is', null); // Ensure title exists

      if (dietFilter) randomQuery = applyDietFilter(randomQuery as any, dietFilter) as any;

      const { data: recipes, error } = await randomQuery.limit(100); // Get a batch to pick randomly from

      if (error) {
        console.error('[RECIPE LIBRARY] Random recipe error:', error);
        throw error;
      }

      if (!recipes || recipes.length === 0) {
        console.log('[RECIPE LIBRARY] No recipes found');
        return null;
      }

      console.log(`[RECIPE LIBRARY] Found ${recipes.length} recipes`);

      // Filter out excluded IDs and pick a random one
      let availableRecipes = excludeIds.length > 0 
        ? recipes.filter(r => !excludeIds.includes(r.id))
        : recipes;

      // The rows carry the base English ingredient names, which is the side the
      // allergen gate can actually read.
      if (allergenList.length > 0) {
        const candidatesBeforeGate = availableRecipes.length;
        availableRecipes = availableRecipes.filter(
          (r: any) => !firstAllergenConflict(recipeIngredientNames(r), allergenList)
        );
        const withheld = candidatesBeforeGate - availableRecipes.length;
        if (withheld > 0) {
          console.log(`[RECIPE LIBRARY] Random pick withheld ${withheld} recipes for allergens: ${allergenList.join(', ')}`);
        }
      }
      if (dietFilter) {
        availableRecipes = applyDietToRecipes(availableRecipes as any[], dietFilter);
      }

      if (availableRecipes.length === 0) {
        console.log('[RECIPE LIBRARY] All recipes excluded');
        return null;
      }

      // Normalize language
      const effectiveLanguage = normalizeRecipeLanguageCode(language);

      // For a non-English request, restrict the random pick to recipes that
      // actually have a translation in the requested language. Otherwise the
      // "Another Recipe" button can randomly land on an untranslated recipe and
      // show it in English to e.g. a Ukrainian user.
      let candidateRecipes = availableRecipes;
      const translationByRecipeId: Record<string, any> = {};

      if (effectiveLanguage !== 'en') {
        const candidateIds = availableRecipes.map(r => r.id);
        const { data: candidateTranslations } = await supabase
          .from('recipes_core_translations')
          .select('*')
          .in('recipe_id', candidateIds);

        for (const t of candidateTranslations || []) {
          if (translationLangMatches(t, effectiveLanguage)) {
            translationByRecipeId[t.recipe_id] = t;
          }
        }

        const translatedRecipes = availableRecipes.filter(r => translationByRecipeId[r.id]);
        if (translatedRecipes.length > 0) {
          candidateRecipes = translatedRecipes;
        } else {
          console.log(`[RECIPE LIBRARY] No ${effectiveLanguage} translations among candidates, using English base`);
        }
      }

      // Pick a random recipe (from translated candidates when possible)
      const randomIndex = Math.floor(Math.random() * candidateRecipes.length);
      const recipe = candidateRecipes[randomIndex];

      // Find translation or use base data (accept both uk and ua for Ukrainian)
      let translation = translationByRecipeId[recipe.id];
      let isTranslated = !!translation;

      // NO AI TRANSLATION - recipes are fully free
      // Only use pre-saved translations from database
      // If no translation exists, use English base data
      if (!translation && effectiveLanguage !== 'en') {
        console.log(`[RECIPE LIBRARY] No translation found for recipe ${recipe.id} in ${effectiveLanguage}, using English base (no AI translation)`);
        // Use base recipe data as fallback
        translation = {
          title: recipe.title,
          description: recipe.description,
          ingredients: recipe.ingredients,
          steps: recipe.steps,
          tags: recipe.tags,
        };
        isTranslated = false;
      }
      
      console.log(`[RECIPE LIBRARY] Selected recipe: ${recipe.id}`);
      
      // Use translation title if available, otherwise use base recipe title
      const finalTitle = translation?.title || recipe.title;
      if (!finalTitle) return null; // Don't return recipe without title

      let matchedImageRow: any = null;
      if (recipe.matched_image_id) {
        const { data: img } = await supabase
          .from('recipe_images_matched')
          .select('id, url_full, author_name, source_url, license_type, attribution_required, match_score')
          .eq('id', recipe.matched_image_id)
          .gte('match_score', 45)
          .single();
        matchedImageRow = img;
      }
      const primary = getPrimaryRecipeImage({
        recipeId: recipe.id,
        title: recipe.title || '',
        meal_type: recipe.meal_type,
        cuisine: recipe.cuisine,
        matchedImage: matchedImageRow || undefined,
        recipeImageUrl: recipe.image_url,
      });
      
      return {
        id: recipe.id,
        title: finalTitle,
        description: getTranslatedDescription(translation?.description || recipe.description, effectiveLanguage),
        image_url: primary.url,
        cuisine: recipe.cuisine,
        meal_type: recipe.meal_type,
        diet_type: recipe.diet_type,
        prep_time_minutes: recipe.prep_time_minutes,
        cook_time_minutes: recipe.cook_time_minutes,
        servings: recipe.servings,
        total_weight_g: recipe.total_weight_g,
        ...libraryNutritionFields(recipe),
        ingredients: sanitizeRecipeIngredients(translation?.ingredients || recipe.ingredients || []),
        steps: translation?.steps || recipe.steps || [],
        tags: translation?.tags || recipe.tags || [],
        license_type: recipe.license_id,
        attribution_text: recipe.attribution_text,
        source_url: recipe.source_url,
        quality_score: recipe.quality_score,
        equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
        is_translated: isTranslated,
      };
    } catch (error) {
      console.error('[RECIPE LIBRARY] Random recipe error:', error);
      throw error;
    }
  },
};

/**
 * Helper function to transform raw recipe data to RecipeLibraryItem
 * Data is directly in recipes_core table (no translations table needed)
 */
function transformRecipeToLibraryItem(recipe: any, language: string): RecipeLibraryItem {
  // Data is directly in the recipe object from recipes_core
  const imageUrl = recipe.image_url || '';

  return {
    id: recipe.id,
    title: recipe.title || 'Untitled Recipe',
    description: getTranslatedDescription(recipe.description, language),
    image_url: imageUrl,
    cuisine: recipe.cuisine,
    meal_type: recipe.meal_type,
    diet_type: recipe.diet_type,
    prep_time_minutes: recipe.prep_time_minutes,
    cook_time_minutes: recipe.cook_time_minutes,
    servings: recipe.servings,
    total_weight_g: recipe.total_weight_g,
    ...libraryNutritionFields(recipe),
    ingredients: sanitizeRecipeIngredients(recipe.ingredients || []),
    steps: recipe.steps || [],
    tags: recipe.tags || [],
    license_type: recipe.license_id,
    attribution_text: recipe.attribution_text,
    source_url: recipe.source_url,
    quality_score: recipe.quality_score,
    equipment: Array.isArray((recipe as any).equipment) ? (recipe as any).equipment : undefined,
    is_translated: true, // Data is in English in recipes_core
  };
}
