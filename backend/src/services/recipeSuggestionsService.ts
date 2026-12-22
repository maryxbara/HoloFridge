/**
 * Recipe Suggestions Service
 * Handles AI Suggestions with session-based "5 new recipes per tap" functionality
 * Uses local recipe library only - no AI recipe generation
 * AI is only used for ranking and translation, never for creating new recipes
 */

import { supabase } from '../config/supabase.js';
import { Recipe } from './recipeService.js';
import { recipeLibraryService } from './recipeLibraryService.js';
import { SupportedLanguageCode } from '../utils/languageDetection.js';

export interface SuggestionSession {
  id: string;
  user_id: string | null;
  lang_code: string;
  seed: number;
  exclude_recipe_ids: string[];
  from_pantry: boolean;
  tags: string[];
  last_cursor: any;
  created_at: string;
  updated_at: string;
}

export interface CreateSessionParams {
  userId?: string;
  lang: SupportedLanguageCode;
  fromPantry?: boolean;
  tags?: string[];
}

export interface GetNextParams {
  sessionId: string;
  count?: number;
  pantryItems?: string[];
  lang: SupportedLanguageCode;
}

export interface SuggestionResult {
  items: Recipe[];
  sessionId: string;
  hasMore: boolean;
  totalExcluded: number;
}

/**
 * Generate a random seed for session-based ordering
 */
function generateSeed(): number {
  return Math.floor(Math.random() * 2147483647);
}

/**
 * Recipe Suggestions Service
 */
export const recipeSuggestionsService = {
  /**
   * Create a new suggestion session
   * POST /recipes/suggestions/session
   */
  createSession: async (params: CreateSessionParams): Promise<{ sessionId: string }> => {
    const { userId, lang, fromPantry = false, tags = [] } = params;
    
    const seed = generateSeed();
    
    const { data, error } = await supabase
      .from('recipe_suggestion_sessions')
      .insert({
        user_id: userId || null,
        lang_code: lang,
        seed,
        exclude_recipe_ids: [],
        from_pantry: fromPantry,
        tags,
        last_cursor: null,
      })
      .select('id')
      .single();
    
    if (error) {
      console.error('[SUGGESTIONS] Failed to create session:', error);
      throw new Error('Failed to create suggestion session');
    }
    
    console.log(`[SUGGESTIONS] Created session ${data.id} for user ${userId || 'guest'}`);
    return { sessionId: data.id };
  },

  /**
   * Get next batch of suggestions (exactly 5 new recipes)
   * Uses local recipe library only - no AI generation
   * POST /recipes/suggestions/next
   */
  getNext: async (params: GetNextParams): Promise<SuggestionResult> => {
    const { sessionId, count = 5, pantryItems = [], lang } = params;
    
    // Get session
    const { data: session, error: sessionError } = await supabase
      .from('recipe_suggestion_sessions')
      .select('*')
      .eq('id', sessionId)
      .single();
    
    if (sessionError || !session) {
      console.error('[SUGGESTIONS] Session not found:', sessionId);
      throw new Error('Suggestion session not found');
    }
    
    const excludeIds = session.exclude_recipe_ids || [];
    
    console.log(`[SUGGESTIONS] Getting ${count} recipes from local library for session ${sessionId}, excluding ${excludeIds.length} already seen`);
    
    // Use recipe library service to get suggestions (no AI generation)
    const suggestions = await recipeLibraryService.getSuggestions(
      pantryItems,
      lang,
      excludeIds,
      count
    );
    
    // Update session with new excluded IDs
    const newExcludeIds = [...excludeIds, ...suggestions.map(r => r.id)];
    
    const { error: updateError } = await supabase
      .from('recipe_suggestion_sessions')
      .update({
        exclude_recipe_ids: newExcludeIds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId);
    
    if (updateError) {
      console.error('[SUGGESTIONS] Failed to update session:', updateError);
    }
    
    // Format recipes for response
    const formattedRecipes: Recipe[] = suggestions.map((r: any) => ({
      id: r.id,
      title: r.title,
      description: r.description || '',
      image_url: r.image_url,
      prepTime: r.prep_time_minutes || 0,
      cookTime: r.cook_time_minutes || 0,
      servings: r.servings || 4,
      calories: r.calories || 0,
      protein: r.protein || 0,
      carbs: r.carbs || 0,
      fats: r.fats || 0,
      // getSuggestions resolves the batch weight; dropping it here left the
      // recipe card quoting calories per serving while library recipes in the
      // same list quoted per 100 g.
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
    
    // Check if there are more recipes available in the library
    const totalCount = await recipeLibraryService.getRecipeCount();
    const hasMore = totalCount > newExcludeIds.length;
    
    console.log(`[SUGGESTIONS] Returning ${formattedRecipes.length} recipes from library, ${hasMore ? 'more available' : 'no more'}`);
    
    return {
      items: formattedRecipes,
      sessionId,
      hasMore,
      totalExcluded: newExcludeIds.length,
    };
  },

  /**
   * Delete a suggestion session
   */
  deleteSession: async (sessionId: string): Promise<void> => {
    const { error } = await supabase
      .from('recipe_suggestion_sessions')
      .delete()
      .eq('id', sessionId);
    
    if (error) {
      console.error('[SUGGESTIONS] Failed to delete session:', error);
    }
  },

  /**
   * Clean up old sessions (older than 24 hours)
   */
  cleanupOldSessions: async (): Promise<number> => {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    
    const { data, error } = await supabase
      .from('recipe_suggestion_sessions')
      .delete()
      .lt('created_at', cutoff)
      .select('id');
    
    if (error) {
      console.error('[SUGGESTIONS] Failed to cleanup sessions:', error);
      return 0;
    }
    
    const count = data?.length || 0;
    if (count > 0) {
      console.log(`[SUGGESTIONS] Cleaned up ${count} old sessions`);
    }
    
    return count;
  },
};

