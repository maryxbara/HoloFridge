/**
 * Recipe Library API Service
 * Handles all API calls to the local recipe database (Welmi-style)
 * No AI recipe generation - only search, rank, and translate from DB
 */

import { apiClient } from './api';
import type { Recipe } from '@/store/useRecipeStore';

export interface RecipeLibrarySearchParams {
  ingredients?: string[];
  cuisine?: string;
  meal_type?: string;
  diet_type?: string;
  max_time?: number;
  /** Kitchen tool key (recipes_core.equipment), e.g. oven, blender, stove, no_cook. */
  equipment?: string;
  servings_min?: number;
  servings_max?: number;
  limit?: number;
  offset?: number;
  cursor?: string; // Base64 encoded cursor for pagination
  tier?: 'core' | 'extended' | 'all'; // Filter by tier (default: core)
  include_extended?: boolean; // Include extended tier after core
  lang?: string; // Language code for translations
}

export interface RecipeLibrarySearchResult {
  recipes: Recipe[];
  total: number;
  totalCount: number;
  hasMore: boolean;
  nextCursor?: string | null; // Cursor for next page
  hasExtended?: boolean; // True if there are more recipes in extended tier
  extendedCount?: number; // Count of recipes in extended tier
  searchType: 'library';
  tier?: string;
  language?: string;
  /** Recipes the server held back for the member's allergies (27 Nov 2026). */
  withheldForAllergens?: number;
  withheldAllergens?: string[];
}

export interface CuisineFilterOption {
  value: string;
  label: string;
  count: number;
}

export interface RecipeFilterOptions {
  cuisines: CuisineFilterOption[];
  mealTypes: CuisineFilterOption[];
  dietTypes: CuisineFilterOption[];
  totalRecipes: number;
}

export interface RecipeClusterVariant {
  id: string;
  title: string;
  cuisine: string;
  quality_score: number;
  image_url: string | null;
}

export interface RecipeClusterVariantsResult {
  clusterId: string | null;
  variantCount: number;
  variants: RecipeClusterVariant[];
}

export interface RecipeTierStats {
  coreCount: number;
  extendedCount: number;
  totalCount: number;
  clusterCount: number;
  avgQualityScore: number;
}

export interface RecipeLibrarySuggestionsResult {
  recipes: Recipe[];
  pantryItemCount: number;
  excludedCount: number;
  searchType: 'library-suggestions';
}

/**
 * Get available filter options from the database
 * Returns all unique cuisines, meal types, and diet types with counts
 */
export async function getRecipeFilters(token?: string): Promise<RecipeFilterOptions> {
  const url = '/api/recipes/library/filters';
  
  // Use longer timeout (30 seconds) for filter queries on large datasets
  const response = await apiClient.get<RecipeFilterOptions>(url, token, true, 30000);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    return response.data;
  }

  throw new Error(response.message || 'Failed to get recipe filters');
}

/**
 * Search recipes from the local database by ingredients
 * Supports cursor-based pagination for reliable loading of all 10,000+ recipes
 */
export async function searchRecipeLibrary(
  params: RecipeLibrarySearchParams,
  token?: string
): Promise<RecipeLibrarySearchResult> {
  const queryParams = new URLSearchParams();
  
  if (params.ingredients && params.ingredients.length > 0) {
    queryParams.set('ingredients', params.ingredients.join(','));
  }
  if (params.cuisine) {
    queryParams.set('cuisine', params.cuisine);
  }
  if (params.meal_type) {
    queryParams.set('meal_type', params.meal_type);
  }
  if (params.diet_type) {
    queryParams.set('diet_type', params.diet_type);
  }
  if (params.max_time) {
    queryParams.set('max_time', String(params.max_time));
  }
  // Kitchen tool (27 Nov 2026): the server filters the whole library; before, only the
  // first page was narrowed on the phone, so blender/oven often showed nothing.
  if (params.equipment) {
    queryParams.set('equipment', params.equipment);
  }
  if (params.servings_min != null) {
    queryParams.set('servings_min', String(params.servings_min));
  }
  if (params.servings_max != null) {
    queryParams.set('servings_max', String(params.servings_max));
  }
  if (params.limit) {
    queryParams.set('limit', String(params.limit));
  }
  // Cursor-based pagination (preferred over offset)
  if (params.cursor) {
    queryParams.set('cursor', params.cursor);
  } else if (params.offset) {
    queryParams.set('offset', String(params.offset));
  }
  // Tier-aware search parameters
  if (params.tier) {
    queryParams.set('tier', params.tier);
  }
  if (params.include_extended) {
    queryParams.set('include_extended', 'true');
  }
  // Language for translations
  if (params.lang) {
    queryParams.set('lang', params.lang);
  }

  const url = `/api/recipes/library/search?${queryParams.toString()}`;
  
  // Use 90s timeout for library search (initial load can run batch translation for many recipes)
  const response = await apiClient.get<{
    recipes: Recipe[];
    total: number;
    totalCount: number;
    hasMore: boolean;
    nextCursor?: string | null;
    hasExtended?: boolean;
    extendedCount?: number;
    searchType: string;
    ingredientCount: number;
    tier?: string;
    language?: string;
    withheldForAllergens?: number;
    withheldAllergens?: string[];
  }>(url, token, true, 90000);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    const data = response.data;
    return {
      recipes: data.recipes || [],
      total: data.total || data.totalCount || 0,
      totalCount: data.totalCount || data.total || 0,
      hasMore: data.hasMore || false,
      nextCursor: data.nextCursor || null,
      hasExtended: data.hasExtended || false,
      extendedCount: data.extendedCount || 0,
      searchType: 'library',
      tier: data.tier,
      language: data.language,
      withheldForAllergens: data.withheldForAllergens || 0,
      withheldAllergens: data.withheldAllergens || [],
    };
  }

  throw new Error(response.message || 'Failed to search recipe library');
}

/**
 * Get recipe suggestions from the local database based on pantry items
 */
export async function getRecipeLibrarySuggestions(
  limit: number = 5,
  excludeIds: string[] = [],
  token?: string,
  lang?: string
): Promise<RecipeLibrarySuggestionsResult> {
  const queryParams = new URLSearchParams();
  queryParams.set('limit', String(limit));
  
  if (excludeIds.length > 0) {
    queryParams.set('exclude', excludeIds.join(','));
  }
  
  // Language for translations
  if (lang) {
    queryParams.set('lang', lang);
  }

  const url = `/api/recipes/library/suggestions?${queryParams.toString()}`;
  
  // Use longer timeout (30 seconds) for suggestions queries
  const response = await apiClient.get<{
    recipes: Recipe[];
    pantryItemCount: number;
    excludedCount: number;
    searchType: string;
  }>(url, token, true, 30000);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    const data = response.data;
    return {
      recipes: data.recipes || [],
      pantryItemCount: data.pantryItemCount || 0,
      excludedCount: data.excludedCount || 0,
      searchType: 'library-suggestions',
    };
  }

  throw new Error(response.message || 'Failed to get recipe suggestions');
}

/**
 * Get a single recipe from the local database by ID
 * Returns recipe with strict schema and full translation in requested language
 */
export async function getRecipeLibraryById(
  recipeId: string,
  token?: string,
  lang?: string
): Promise<Recipe | null> {
  const queryParams = new URLSearchParams();
  if (lang) {
    queryParams.set('lang', lang);
  }
  
  const url = `/api/recipes/library/${recipeId}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
  
  // Use longer timeout (30 seconds) for recipe detail queries
  const response = await apiClient.get<Recipe>(url, token, true, 30000);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    return response.data;
  }

  return null;
}

/**
 * A library read that asks again when the answer is empty: a busy or cold
 * server answers the first read with an error although the recipe exists.
 * `stop` is asked before each retry and ends the wait early, when the screen
 * has the recipe from elsewhere or has moved on.
 */
export async function getRecipeLibraryByIdWithRetry(
  recipeId: string,
  token: string | undefined,
  lang: string | undefined,
  { attempts = 3, delayMs = 1500, stop = () => false }: { attempts?: number; delayMs?: number; stop?: () => boolean } = {},
): Promise<Recipe | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      if (stop()) break;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
      if (stop()) break;
    }
    const recipe = await getRecipeLibraryById(recipeId, token, lang).catch(() => null);
    if (recipe) return recipe;
  }
  return null;
}

/**
 * Get the total count of recipes in the library
 */
export async function getRecipeLibraryCount(token?: string): Promise<number> {
  const url = '/api/recipes/library/count';
  
  const response = await apiClient.get<{ count: number }>(url, token);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    return response.data.count || 0;
  }

  return 0;
}

/**
 * Check if the recipe library has recipes available
 */
export async function isRecipeLibraryAvailable(token?: string): Promise<boolean> {
  try {
    const count = await getRecipeLibraryCount(token);
    return count > 0;
  } catch {
    return false;
  }
}

/**
 * Get cluster variants for a recipe (other variations of the same dish)
 * Used for "More variations (N)" on recipe detail page
 */
export async function getRecipeClusterVariants(
  recipeId: string,
  limit: number = 10,
  token?: string
): Promise<RecipeClusterVariantsResult> {
  const url = `/api/recipes/library/${recipeId}/variants?limit=${limit}`;
  
  const response = await apiClient.get<RecipeClusterVariantsResult>(url, token);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    return response.data;
  }

  return { clusterId: null, variantCount: 0, variants: [] };
}

/**
 * Get tier statistics for dashboard/admin
 */
export async function getRecipeTierStats(token?: string): Promise<RecipeTierStats> {
  const url = '/api/recipes/library/stats';
  
  const response = await apiClient.get<RecipeTierStats>(url, token);

  if (response.success && response.data) {
    // apiClient already extracts data.data from server response
    return response.data;
  }

  return {
    coreCount: 0,
    extendedCount: 0,
    totalCount: 0,
    clusterCount: 0,
    avgQualityScore: 0,
  };
}

/**
 * Fetch multiple recipes by their IDs
 * Used for loading favorite recipes
 */
export async function getRecipesByIds(
  recipeIds: string[],
  token?: string,
  lang?: string
): Promise<Recipe[]> {
  if (!recipeIds || recipeIds.length === 0) {
    return [];
  }

  // The by-ids route answers at most 100 ids. Walk the full list in chunks so
  // a long fridge pool or favorites list is not silently truncated.
  const CHUNK = 100;
  const byId = new Map<string, Recipe>();
  for (let i = 0; i < recipeIds.length; i += CHUNK) {
    const chunk = recipeIds.slice(i, i + CHUNK);
    const queryParams = new URLSearchParams();
    queryParams.set('ids', chunk.join(','));
    if (lang) {
      queryParams.set('lang', lang);
    }

    const url = `/api/recipes/library/by-ids?${queryParams.toString()}`;
    const response = await apiClient.get<{ recipes: Recipe[] }>(url, token, true, 60000);

    if (response.success && response.data?.recipes) {
      for (const recipe of response.data.recipes) {
        if (recipe?.id) byId.set(String(recipe.id), recipe);
      }
      continue;
    }

    for (const id of chunk) {
      try {
        const recipe = await getRecipeLibraryById(id, token, lang);
        if (recipe?.id) byId.set(String(recipe.id), recipe);
      } catch {
        // Skip failed recipes
      }
    }
  }

  return recipeIds.map((id) => byId.get(id)).filter((r): r is Recipe => !!r);
}
