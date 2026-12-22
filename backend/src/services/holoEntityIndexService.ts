/**
 * Holo Entity Index Service
 * Manages product/recipe name resolution for deterministic chat
 * 
 * - Products are per-user (owner_user_id = userId)
 * - Recipes are global (owner_user_id = null)
 * - Uses trigram similarity for fuzzy matching
 */

import { supabase } from '../config/supabase.js';

// ============================================================================
// TYPES
// ============================================================================

export interface EntityMatch {
  entityId: string;
  entityType: 'product' | 'recipe';
  name: string;
  similarity: number;
  meta?: Record<string, unknown>;
}

export interface ProductEntity {
  id: string;
  name: string;
  category?: string;
  location?: string;
}

export interface RecipeEntity {
  id: string;
  title: string;
  tier?: string;
  clusterId?: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const SUPPORTED_LOCALES = ['en', 'uk', 'lt', 'pl', 'ro', 'de', 'es', 'it', 'fr', 'ru'] as const;
type Locale = (typeof SUPPORTED_LOCALES)[number];

// Similarity thresholds per language (Cyrillic languages need lower threshold)
const SIMILARITY_THRESHOLDS: Record<string, number> = {
  en: 0.35,
  uk: 0.30,
  ru: 0.30,
  lt: 0.35,
  pl: 0.35,
  ro: 0.35,
  de: 0.35,
  es: 0.35,
  it: 0.35,
  fr: 0.35,
};

// ============================================================================
// SYNC FUNCTIONS
// ============================================================================

/**
 * Sync user's inventory items to entity index
 * Called after inventory mutations (add/edit/remove)
 */
export async function syncProductsForUser(userId: string): Promise<{ synced: number; errors: string[] }> {
  const errors: string[] = [];
  let synced = 0;

  try {
    // Fetch user's inventory items
    const { data: items, error: fetchError } = await supabase
      .from('inventory_items')
      .select('id, name, category, location')
      .eq('user_id', userId);

    if (fetchError) {
      errors.push(`Failed to fetch inventory: ${fetchError.message}`);
      return { synced, errors };
    }

    if (!items || items.length === 0) {
      // No items - clean up any existing entries for this user
      await supabase
        .from('holo_entity_index')
        .delete()
        .eq('owner_user_id', userId)
        .eq('entity_type', 'product');
      return { synced: 0, errors };
    }

    // Get existing entity index entries for this user
    const { data: existingEntries } = await supabase
      .from('holo_entity_index')
      .select('entity_id')
      .eq('owner_user_id', userId)
      .eq('entity_type', 'product');

    const existingIds = new Set((existingEntries || []).map(e => e.entity_id));
    const currentIds = new Set(items.map(i => i.id));

    // Delete entries for items that no longer exist
    const toDelete = [...existingIds].filter(id => !currentIds.has(id));
    if (toDelete.length > 0) {
      await supabase
        .from('holo_entity_index')
        .delete()
        .eq('owner_user_id', userId)
        .eq('entity_type', 'product')
        .in('entity_id', toDelete);
    }

    // Upsert entries for all locales
    for (const item of items) {
      const name = item.name?.trim();
      if (!name) continue;

      // Generate aliases (lowercase, without special chars)
      const aliases = generateAliases(name);

      // Upsert for each locale (products use same name across locales for now)
      for (const locale of SUPPORTED_LOCALES) {
        try {
          const { error: upsertError } = await supabase
            .from('holo_entity_index')
            .upsert({
              entity_type: 'product',
              entity_id: item.id,
              owner_user_id: userId,
              locale,
              name,
              aliases,
              meta: {
                category: item.category,
                location: item.location,
              },
              is_enabled: true,
            }, {
              onConflict: 'entity_type,entity_id,owner_user_id,locale',
              ignoreDuplicates: false,
            });

          if (upsertError) {
            // Try insert/update separately if upsert fails
            const { error: insertError } = await supabase
              .from('holo_entity_index')
              .insert({
                entity_type: 'product',
                entity_id: item.id,
                owner_user_id: userId,
                locale,
                name,
                aliases,
                meta: {
                  category: item.category,
                  location: item.location,
                },
                is_enabled: true,
              });

            if (insertError && insertError.code !== '23505') { // Ignore duplicate key
              errors.push(`Failed to upsert product ${item.id} for locale ${locale}: ${insertError.message}`);
            }
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(`Error syncing product ${item.id}: ${message}`);
        }
      }
      synced++;
    }

    return { synced, errors };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`Sync failed: ${message}`);
    return { synced, errors };
  }
}

/**
 * Sync all recipes to entity index (global, no owner)
 * Run on startup or daily via cron
 */
export async function syncRecipesGlobal(options?: { 
  limit?: number; 
  offset?: number;
  tier?: 'core' | 'extended' | 'all';
}): Promise<{ synced: number; errors: string[] }> {
  const errors: string[] = [];
  let synced = 0;
  const limit = options?.limit || 1000;
  const offset = options?.offset || 0;
  const tier = options?.tier || 'core';

  try {
    // Fetch recipes from recipes_core
    let query = supabase
      .from('recipes_core')
      .select('id, title, tier, cluster_id')
      .order('quality_score', { ascending: false })
      .range(offset, offset + limit - 1);

    if (tier !== 'all') {
      query = query.eq('tier', tier);
    }

    const { data: recipes, error: fetchError } = await query;

    if (fetchError) {
      errors.push(`Failed to fetch recipes: ${fetchError.message}`);
      return { synced, errors };
    }

    if (!recipes || recipes.length === 0) {
      return { synced: 0, errors };
    }

    // Fetch translations for all recipes
    const recipeIds = recipes.map(r => r.id);
    const { data: translations } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id, language_code, title')
      .in('recipe_id', recipeIds);

    // Build translation map
    const translationMap = new Map<string, Map<string, string>>();
    for (const t of translations || []) {
      if (!translationMap.has(t.recipe_id)) {
        translationMap.set(t.recipe_id, new Map());
      }
      translationMap.get(t.recipe_id)!.set(t.language_code, t.title);
    }

    // Upsert entries for each recipe and locale
    for (const recipe of recipes) {
      const recipeTranslations = translationMap.get(recipe.id);
      const englishTitle = recipe.title?.trim();
      if (!englishTitle) continue;

      for (const locale of SUPPORTED_LOCALES) {
        try {
          // Use translated title if available, otherwise English
          const localizedTitle = recipeTranslations?.get(locale) || englishTitle;
          const aliases = generateAliases(localizedTitle);

          // Also add English title as alias if different
          if (localizedTitle !== englishTitle) {
            aliases.push(...generateAliases(englishTitle));
          }

          const { error: upsertError } = await supabase
            .from('holo_entity_index')
            .upsert({
              entity_type: 'recipe',
              entity_id: recipe.id,
              owner_user_id: null, // Global
              locale,
              name: localizedTitle,
              aliases: [...new Set(aliases)], // Dedupe
              meta: {
                tier: recipe.tier,
                cluster_id: recipe.cluster_id,
              },
              is_enabled: true,
            }, {
              onConflict: 'entity_type,entity_id,locale',
              ignoreDuplicates: false,
            });

          if (upsertError) {
            // Try insert if upsert fails
            const { error: insertError } = await supabase
              .from('holo_entity_index')
              .insert({
                entity_type: 'recipe',
                entity_id: recipe.id,
                owner_user_id: null,
                locale,
                name: localizedTitle,
                aliases: [...new Set(aliases)],
                meta: {
                  tier: recipe.tier,
                  cluster_id: recipe.cluster_id,
                },
                is_enabled: true,
              });

            if (insertError && insertError.code !== '23505') {
              errors.push(`Failed to upsert recipe ${recipe.id} for locale ${locale}: ${insertError.message}`);
            }
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(`Error syncing recipe ${recipe.id}: ${message}`);
        }
      }
      synced++;
    }

    return { synced, errors };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errors.push(`Sync failed: ${message}`);
    return { synced, errors };
  }
}

// ============================================================================
// MATCHING FUNCTIONS
// ============================================================================

/**
 * Match user text to product/recipe entities
 * Uses trigram similarity with tie-breaking rules
 */
export async function matchEntities(
  text: string,
  locale: string,
  entityType: 'product' | 'recipe' | 'all',
  userId?: string,
  options?: {
    threshold?: number;
    limit?: number;
  }
): Promise<EntityMatch[]> {
  const normalizedLocale = normalizeLocale(locale);
  const threshold = options?.threshold || SIMILARITY_THRESHOLDS[normalizedLocale] || 0.35;
  const limit = options?.limit || 5;

  // Normalize search text
  const searchText = text.toLowerCase().trim();
  if (!searchText || searchText.length < 2) {
    return [];
  }

  try {
    // Use the database function for matching
    const { data, error } = await supabase.rpc('match_entities_by_similarity', {
      p_text: searchText,
      p_locale: normalizedLocale,
      p_entity_type: entityType,
      p_owner_user_id: entityType === 'product' || entityType === 'all' ? userId : null,
      p_threshold: threshold,
      p_limit: limit,
    });

    if (error) {
      console.error('[EntityIndex] RPC error:', error);
      // Fallback to manual query
      return await matchEntitiesFallback(searchText, normalizedLocale, entityType, userId, threshold, limit);
    }

    return (data || []).map((row: { entity_id: string; entity_type: string; name: string; similarity: number }) => ({
      entityId: row.entity_id,
      entityType: row.entity_type as 'product' | 'recipe',
      name: row.name,
      similarity: row.similarity,
    }));
  } catch (err) {
    console.error('[EntityIndex] Match error:', err);
    return await matchEntitiesFallback(searchText, normalizedLocale, entityType, userId, threshold, limit);
  }
}

/**
 * Fallback matching when RPC is not available
 */
async function matchEntitiesFallback(
  searchText: string,
  locale: string,
  entityType: 'product' | 'recipe' | 'all',
  userId?: string,
  threshold: number = 0.35,
  limit: number = 5
): Promise<EntityMatch[]> {
  let query = supabase
    .from('holo_entity_index')
    .select('entity_id, entity_type, name, meta')
    .eq('locale', locale)
    .eq('is_enabled', true);

  if (entityType !== 'all') {
    query = query.eq('entity_type', entityType);
  }

  // Filter by owner for products
  if (entityType === 'product' && userId) {
    query = query.eq('owner_user_id', userId);
  } else if (entityType === 'recipe') {
    query = query.is('owner_user_id', null);
  } else if (entityType === 'all') {
    // For 'all', we need to handle both cases
    query = query.or(`owner_user_id.is.null,owner_user_id.eq.${userId}`);
  }

  // Use ILIKE for basic matching
  query = query.or(`name.ilike.%${searchText}%,aliases.cs.{${searchText}}`);

  const { data, error } = await query.limit(limit * 2); // Fetch more for filtering

  if (error) {
    console.error('[EntityIndex] Fallback query error:', error);
    return [];
  }

  // Calculate similarity manually and filter
  const results: EntityMatch[] = [];
  for (const row of data || []) {
    const sim = calculateSimilarity(row.name.toLowerCase(), searchText);
    if (sim >= threshold) {
      results.push({
        entityId: row.entity_id,
        entityType: row.entity_type as 'product' | 'recipe',
        name: row.name,
        similarity: sim,
        meta: row.meta,
      });
    }
  }

  // Sort by similarity and return top N
  return results
    .sort((a, b) => {
      // Prefer exact starts-with
      const aStartsWith = a.name.toLowerCase().startsWith(searchText) ? 0 : 1;
      const bStartsWith = b.name.toLowerCase().startsWith(searchText) ? 0 : 1;
      if (aStartsWith !== bStartsWith) return aStartsWith - bStartsWith;
      // Then by similarity
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      // Then by shorter name
      return a.name.length - b.name.length;
    })
    .slice(0, limit);
}

/**
 * Match products from user's inventory
 */
export async function matchUserProducts(
  text: string,
  locale: string,
  userId: string,
  options?: { threshold?: number; limit?: number }
): Promise<EntityMatch[]> {
  return matchEntities(text, locale, 'product', userId, options);
}

/**
 * Match recipes from global database
 */
export async function matchRecipes(
  text: string,
  locale: string,
  options?: { threshold?: number; limit?: number }
): Promise<EntityMatch[]> {
  return matchEntities(text, locale, 'recipe', undefined, options);
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Generate aliases for a name (lowercase, without special chars, etc.)
 */
function generateAliases(name: string): string[] {
  const aliases: string[] = [];
  const lower = name.toLowerCase().trim();
  
  if (lower !== name) {
    aliases.push(lower);
  }

  // Remove special characters
  const noSpecial = lower.replace(/[^a-zа-яіїєґ0-9\s]/gi, '').trim();
  if (noSpecial && noSpecial !== lower) {
    aliases.push(noSpecial);
  }

  // Split into words and add individual words (for multi-word items)
  const words = lower.split(/\s+/).filter(w => w.length > 2);
  if (words.length > 1) {
    aliases.push(...words);
  }

  return [...new Set(aliases)];
}

/**
 * Calculate simple similarity between two strings
 * Uses character-level comparison as fallback
 */
function calculateSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 1;
  if (!str1 || !str2) return 0;

  // Check for substring match
  if (str1.includes(str2) || str2.includes(str1)) {
    const shorter = str1.length < str2.length ? str1 : str2;
    const longer = str1.length < str2.length ? str2 : str1;
    return shorter.length / longer.length;
  }

  // Simple trigram-like similarity
  const trigrams1 = getTrigrams(str1);
  const trigrams2 = getTrigrams(str2);
  
  if (trigrams1.size === 0 || trigrams2.size === 0) return 0;

  let matches = 0;
  for (const t of trigrams1) {
    if (trigrams2.has(t)) matches++;
  }

  return (2 * matches) / (trigrams1.size + trigrams2.size);
}

/**
 * Get trigrams from a string
 */
function getTrigrams(str: string): Set<string> {
  const trigrams = new Set<string>();
  const padded = `  ${str}  `;
  for (let i = 0; i < padded.length - 2; i++) {
    trigrams.add(padded.slice(i, i + 3));
  }
  return trigrams;
}

/**
 * Normalize locale code (handle 'ua' -> 'uk', etc.)
 */
function normalizeLocale(locale: string): string {
  const base = (locale || 'en').toLowerCase().split(/[-_]/)[0];
  if (base === 'ua') return 'uk';
  return SUPPORTED_LOCALES.includes(base as Locale) ? base : 'en';
}

// ============================================================================
// EXPORTS
// ============================================================================

export const holoEntityIndexService = {
  syncProductsForUser,
  syncRecipesGlobal,
  matchEntities,
  matchUserProducts,
  matchRecipes,
};

export default holoEntityIndexService;
