/**
 * Image Registry Service
 * Global recipe image registry for deduplication and provenance tracking.
 * Checks phash and provider_asset_id before assigning any image to a recipe.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { hammingDistance } from './imageAuditService.js';

export interface RegistryEntry {
  id: string;
  recipe_id: string;
  image_source: 'pexels' | 'unsplash' | 'ai_generated' | 'manual';
  provider_asset_id: string | null;
  image_url: string;
  phash: string | null;
  match_score: number | null;
  ai_caption: string | null;
  author_name: string | null;
  source_page_url: string | null;
  assigned_at: string;
}

/**
 * Check if an image is already used by another recipe.
 * Returns the recipe_id using it, or null if available.
 */
export async function isImageUsed(
  supabase: SupabaseClient,
  opts: {
    phash?: string | null;
    providerAssetId?: string | null;
    excludeRecipeId?: string;
  },
): Promise<string | null> {
  // Check by provider_asset_id first (fast, exact)
  if (opts.providerAssetId) {
    let q = supabase
      .from('recipe_image_registry')
      .select('recipe_id')
      .eq('provider_asset_id', opts.providerAssetId)
      .limit(1);

    if (opts.excludeRecipeId) {
      q = q.neq('recipe_id', opts.excludeRecipeId);
    }

    const { data } = await q;
    if (data && data.length > 0) return data[0].recipe_id;
  }

  // Check by phash (near-duplicate)
  if (opts.phash && opts.phash.length === 16) {
    let q = supabase
      .from('recipe_image_registry')
      .select('recipe_id, phash')
      .not('phash', 'is', null);

    if (opts.excludeRecipeId) {
      q = q.neq('recipe_id', opts.excludeRecipeId);
    }

    const { data } = await q;
    if (data) {
      for (const row of data) {
        if (row.phash && hammingDistance(opts.phash, row.phash) <= 5) {
          return row.recipe_id;
        }
      }
    }
  }

  return null;
}

/**
 * Register an image assignment for a recipe.
 * Upserts (one image per recipe).
 */
export async function registerImage(
  supabase: SupabaseClient,
  entry: {
    recipeId: string;
    imageSource: 'pexels' | 'unsplash' | 'ai_generated' | 'manual';
    providerAssetId?: string | null;
    imageUrl: string;
    phash?: string | null;
    matchScore?: number | null;
    aiCaption?: string | null;
    authorName?: string | null;
    sourcePageUrl?: string | null;
  },
): Promise<void> {
  const { error } = await supabase
    .from('recipe_image_registry')
    .upsert({
      recipe_id: entry.recipeId,
      image_source: entry.imageSource,
      provider_asset_id: entry.providerAssetId || null,
      image_url: entry.imageUrl,
      phash: entry.phash || null,
      match_score: entry.matchScore ?? null,
      ai_caption: entry.aiCaption || null,
      author_name: entry.authorName || null,
      source_page_url: entry.sourcePageUrl || null,
      assigned_at: new Date().toISOString(),
    }, { onConflict: 'recipe_id' });

  if (error) {
    console.error(`[REGISTRY] Failed to register image for ${entry.recipeId}: ${error.message}`);
  }
}

/**
 * Remove a recipe from the registry (used when re-matching).
 */
export async function unregisterImage(
  supabase: SupabaseClient,
  recipeId: string,
): Promise<void> {
  await supabase
    .from('recipe_image_registry')
    .delete()
    .eq('recipe_id', recipeId);
}

/**
 * Seed the registry from existing recipes_core.image_url values.
 * Used for initial population before running the replacement pipeline.
 */
export async function seedRegistryFromExisting(
  supabase: SupabaseClient,
  options?: { onlyKeep?: boolean },
): Promise<number> {
  let query = supabase
    .from('recipes_core')
    .select('id, image_url')
    .not('image_url', 'is', null)
    .eq('core_exclude', false);

  const { data: recipes, error } = await query;
  if (error || !recipes) {
    console.error('[REGISTRY] Failed to fetch recipes:', error?.message);
    return 0;
  }

  // If onlyKeep, filter to recipes with 'keep' decision in audit
  let toSeed = recipes;
  if (options?.onlyKeep) {
    const { data: keepIds } = await supabase
      .from('recipe_image_audit')
      .select('recipe_id')
      .eq('decision', 'keep');

    const keepSet = new Set((keepIds || []).map(r => r.recipe_id));
    toSeed = recipes.filter(r => keepSet.has(r.id));
  }

  let count = 0;
  const CHUNK = 100;
  for (let i = 0; i < toSeed.length; i += CHUNK) {
    const chunk = toSeed.slice(i, i + CHUNK);
    const rows = chunk.map(r => {
      const isPexels = (r.image_url || '').includes('pexels.com');
      const pexelsId = isPexels
        ? (r.image_url.match(/pexels-photo-(\d+)/)?.[1] || null)
        : null;

      return {
        recipe_id: r.id,
        image_source: isPexels ? 'pexels' : 'manual' as const,
        provider_asset_id: pexelsId,
        image_url: r.image_url,
        assigned_at: new Date().toISOString(),
      };
    });

    const { error: uErr } = await supabase
      .from('recipe_image_registry')
      .upsert(rows, { onConflict: 'recipe_id' });

    if (uErr) {
      console.error(`[REGISTRY] Seed chunk error: ${uErr.message}`);
    } else {
      count += chunk.length;
    }
  }

  return count;
}
