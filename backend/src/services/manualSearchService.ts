/**
 * Manual Search Service
 * Fast, deterministic keyword search for recipes without AI
 * Works offline and when AI is unavailable
 */

import { supabase } from '../config/supabase.js';
import { normalizeSearchQuery, getSearchTerms } from '../utils/searchDictionary.js';
import { detectLanguage } from '../utils/languageDetection.js';

export interface ManualSearchResult {
  id: string;
  title: string;
  description?: string;
  image_url?: string;
  prep_time?: number;
  cook_time?: number;
  servings?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  cost_per_serving?: number;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
  }>;
  steps: Array<{
    number: number;
    description: string;
  }>;
  tags?: string[];
  meal_type?: string;
  diet_type?: string;
  created_at?: string;
  matchScore: number;
}

export interface ManualSearchOptions {
  query: string;
  lang?: string;
  limit?: number;
  userId?: string;
}

/**
 * Calculate match score for a recipe based on query
 * Higher score = better match
 */
function calculateMatchScore(
  recipe: any,
  query: string,
  normalizedQuery: string
): number {
  const queryLower = query.toLowerCase();
  const normalizedLower = normalizedQuery.toLowerCase();
  const titleLower = (recipe.title || '').toLowerCase();
  const descriptionLower = (recipe.description || '').toLowerCase();
  const tags = (recipe.tags || []).map((t: string) => t.toLowerCase());
  const ingredients = (recipe.ingredients || []).map((ing: any) => 
    (ing.name || '').toLowerCase()
  );
  
  let score = 0;
  
  // Exact title match (highest priority)
  if (titleLower === queryLower || titleLower === normalizedLower) {
    score += 100;
  } else if (titleLower.includes(queryLower) || titleLower.includes(normalizedLower)) {
    score += 50;
  }
  
  // Title starts with query
  if (titleLower.startsWith(queryLower) || titleLower.startsWith(normalizedLower)) {
    score += 30;
  }
  
  // Ingredient match (high priority)
  const queryWords = [...queryLower.split(/\s+/), ...normalizedLower.split(/\s+/)];
  for (const word of queryWords) {
    if (ingredients.some((ing: string) => ing.includes(word) || word.includes(ing))) {
      score += 40;
    }
  }
  
  // Tag match
  for (const tag of tags) {
    if (queryWords.some(word => tag.includes(word) || word.includes(tag))) {
      score += 20;
    }
  }
  
  // Description match
  if (descriptionLower.includes(queryLower) || descriptionLower.includes(normalizedLower)) {
    score += 10;
  }
  
  // Partial word matches
  const titleWords = titleLower.split(/\s+/);
  for (const queryWord of queryWords) {
    for (const titleWord of titleWords) {
      if (titleWord.includes(queryWord) || queryWord.includes(titleWord)) {
        score += 5;
      }
    }
  }
  
  return score;
}

/**
 * Sort results by match score (highest first)
 */
function sortByMatchScore(results: ManualSearchResult[]): ManualSearchResult[] {
  return results.sort((a, b) => {
    // First by match score (descending)
    if (b.matchScore !== a.matchScore) {
      return b.matchScore - a.matchScore;
    }
    // Then by creation date (newest first)
    const aDate = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bDate = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bDate - aDate;
  });
}

/**
 * Manual search for recipes using keyword matching
 * Fast, deterministic, works without AI
 */
export async function manualSearchRecipes(
  options: ManualSearchOptions
): Promise<ManualSearchResult[]> {
  const { query, lang, limit = 20, userId } = options;
  
  if (!query || query.trim().length === 0) {
    return [];
  }
  
  const startTime = Date.now();
  const detectedLang = lang || detectLanguage(query);
  const normalizedQuery = normalizeSearchQuery(query, detectedLang);
  const searchTerms = getSearchTerms(query, detectedLang);
  
  console.log(`[MANUAL SEARCH] Query: "${query}", Normalized: "${normalizedQuery}", Lang: ${detectedLang}`);
  
  try {
    // Use the database search function if available, otherwise fallback to manual query
    // Try using the search_recipes function first (from migration 006)
    let data: any[] | null = null;
    let error: any = null;
    
    // Try the database search function first (more efficient)
    try {
      const { data: functionData, error: functionError } = await supabase.rpc('search_recipes', {
        search_query: query
      });
      
      if (!functionError && functionData) {
        data = functionData;
      } else {
        error = functionError;
      }
    } catch (rpcError) {
      // Fallback to manual query if RPC fails
      console.log('[MANUAL SEARCH] RPC function not available, using manual query');
    }
    
    // If RPC didn't work, use manual query
    if (!data) {
      // Build OR conditions for search terms
      // Search in title and description for each term
      const orConditions: string[] = [];
      for (const term of searchTerms) {
        const termLower = term.toLowerCase();
        orConditions.push(`title.ilike.%${termLower}%`);
        orConditions.push(`description.ilike.%${termLower}%`);
      }
      
      // Build base query
      let queryBuilder = supabase
        .from('recipes')
        .select('*')
        .limit(limit * 3); // Get more results to calculate scores
      
      // Apply search OR conditions
      if (orConditions.length > 0) {
        queryBuilder = queryBuilder.or(orConditions.join(','));
      }
      
      // Apply user access filter - use separate OR for access control
      // This is a bit tricky with Supabase, so we'll fetch and filter
      const { data: fetchedData, error: fetchedError } = await queryBuilder;
      data = fetchedData;
      error = fetchedError;
      
      // Filter by user access after fetching
      if (data && !error) {
        data = data.filter((recipe: any) => {
          // Allow if: user's own recipe, public recipe, or no user_id (public)
          if (userId) {
            return recipe.user_id === userId || recipe.user_id === null || recipe.is_public === true;
          } else {
            return recipe.user_id === null || recipe.is_public === true;
          }
        });
      }
    }
    
    if (error) {
      console.error('[MANUAL SEARCH] Database error:', error);
      throw error;
    }
    
    if (!data || data.length === 0) {
      console.log(`[MANUAL SEARCH] No results found for "${query}"`);
      return [];
    }
    
    // Calculate match scores and filter
    const results: ManualSearchResult[] = data
      .map((recipe: any): ManualSearchResult | null => {
        const matchScore = calculateMatchScore(recipe, query, normalizedQuery);
        
        // Only include recipes with a match score > 0
        if (matchScore === 0) {
          return null;
        }
        
        return {
          id: recipe.id,
          title: recipe.title,
          description: recipe.description,
          image_url: recipe.image_url,
          prep_time: recipe.prep_time,
          cook_time: recipe.cook_time,
          servings: recipe.servings,
          calories: recipe.calories,
          protein: recipe.protein,
          carbs: recipe.carbs,
          fats: recipe.fats,
          cost_per_serving: recipe.cost_per_serving,
          ingredients: recipe.ingredients || [],
          steps: recipe.steps || [],
          tags: recipe.tags || [],
          meal_type: recipe.meal_type,
          diet_type: recipe.diet_type,
          created_at: recipe.created_at,
          matchScore,
        };
      })
      .filter((r): r is ManualSearchResult => r !== null);
    
    // Sort by match score and limit
    const sortedResults = sortByMatchScore(results).slice(0, limit);
    
    const latencyMs = Date.now() - startTime;
    console.log(`[MANUAL SEARCH] Found ${sortedResults.length} results in ${latencyMs}ms`);
    
    return sortedResults;
  } catch (error: any) {
    console.error('[MANUAL SEARCH] Error:', error);
    throw new Error(`Manual search failed: ${error.message}`);
  }
}

/**
 * Get search statistics for debugging
 */
export async function getManualSearchStats(
  query: string,
  lang?: string
): Promise<{
  query: string;
  normalizedQuery: string;
  resultsCount: number;
  searchSource: 'local' | 'server';
  lang: string;
  latencyMs: number;
}> {
  const startTime = Date.now();
  const detectedLang = lang || detectLanguage(query);
  const normalizedQuery = normalizeSearchQuery(query, detectedLang);
  
  const results = await manualSearchRecipes({
    query,
    lang: detectedLang,
    limit: 100, // Get all for stats
  });
  
  const latencyMs = Date.now() - startTime;
  
  return {
    query,
    normalizedQuery,
    resultsCount: results.length,
    searchSource: 'server',
    lang: detectedLang,
    latencyMs,
  };
}

