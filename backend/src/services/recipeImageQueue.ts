/**
 * Recipe Image Queue Service
 *
 * Manages end-to-end recipe photo generation for `recipes_core`:
 * - Resets queue (regenerate everything with --force)
 * - Batches of 100
 * - Per-recipe strict prompt (A-F template) + automatic verification (vision)
 * - Upload to Supabase Storage + DB updates
 *
 * This is the production image generation phase (no placeholders/fallback stock).
 */

import { createClient } from '@supabase/supabase-js';
import { generateAndAttachRecipePhoto, type RecipeCoreForImage } from './recipePhotoGenerationService.js';
import { env } from '../config/env.js';
import { fileURLToPath } from 'url';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Configuration
const DEFAULT_BATCH_SIZE = 100;
const MAX_RETRY_ATTEMPTS = 3;
const PROMPT_VERSION = '3.0'; // Updated for gpt-image-1 prompt template
const STYLE_VERSION = process.env.RECIPE_IMAGE_STYLE_VERSION || 'style-2026-01-14-white-studio-gpt-image-1';
const STORAGE_BUCKET = process.env.RECIPE_IMAGE_BUCKET || 'recipe-images';

// Image specifications for gpt-image-1
const IMAGE_SPECS = {
  width: 1920,
  height: 1080, // 16:9 Full HD aspect ratio
  format: 'webp',
  model: 'gpt-image-1',
  quality: 'high',
  style: 'Professional studio food photography, clean pure white background, centered dish, soft diffused studio lighting, ultra-realistic, 85mm lens, shallow depth of field',
};

// Negative prompt elements to avoid
const NEGATIVE_PROMPT = [
  'no people',
  'no hands',
  'no text',
  'no watermark',
  'no tableware',
  'no kitchen background',
  'no dark background',
  'no extra objects',
  'no distorted food',
  'no unrealistic colors',
];

// Types
interface ImageQueueItem {
  id: string;
  recipeId: string;
  title: string;
  status: 'pending' | 'queued' | 'generating' | 'completed' | 'failed';
  prompt: string;
  attempts: number;
  lastError?: string;
}

interface QueueStats {
  total: number;
  pending: number;
  queued: number;
  generating: number;
  completed: number;
  failed: number;
}

/**
 * Generate image prompt for a recipe using gpt-image-1 template
 * Follows the strict white-background studio photography style
 */
function generateImagePrompt(recipe: any): string {
  const title = recipe.title || 'dish';
  
  // Extract key ingredients for visual description (filter out non-visual ingredients)
  const ingredients = recipe.ingredients || [];
  const nonVisualIngredients = new Set([
    'salt', 'pepper', 'black pepper', 'white pepper', 'water', 'oil',
    'vegetable oil', 'olive oil', 'canola oil', 'flour', 'all-purpose flour',
    'wheat flour', 'sugar', 'brown sugar', 'baking powder', 'baking soda',
    'vanilla', 'vanilla extract', 'butter', 'margarine', 'milk', 'cream', 'egg', 'eggs'
  ]);
  
  const mainIngredients = ingredients
    .slice(0, 8)
    .map((i: any) => (i.canonical_name || i.name || '').toLowerCase())
    .filter((n: string) => n.length > 0 && !nonVisualIngredients.has(n))
    .slice(0, 5)
    .join(', ');
  
  // Build prompt using the gpt-image-1 template for consistent white-background studio photography
  const promptParts = [
    `Professional studio food photography of ${title}.`,
    'Single dish only.',
    'Golden baked texture, fresh ingredients, realistic food details.',
    'One portion slightly separated if applicable (e.g. slice pulled out, cheese stretch).',
    'Clean pure white background.',
    'Centered composition.',
    'Soft diffused studio lighting.',
    'No people, no hands, no text, no props, no plates, no table.',
    'Ultra-realistic, high-detail food photography.',
    'Shot on 85mm lens, shallow depth of field.',
    'Horizontal composition.',
    '16:9 aspect ratio.',
  ];
  
  // Add key ingredients if available
  if (mainIngredients) {
    promptParts.push(`Must clearly show: ${mainIngredients}.`);
  }
  
  // Add negative prompt
  promptParts.push(`Avoid: ${NEGATIVE_PROMPT.join(', ')}.`);
  
  return promptParts.join('\n');
}

/**
 * Initialize image queue for all core recipes
 */
export async function initializeImageQueue(options: { force?: boolean } = {}): Promise<number> {
  console.log('[IMAGE_QUEUE] Initializing image queue for core recipes...');
  const { force = false } = options;
  
  // Get all core recipes (or only pending, if not forcing)
  let recipesQuery = supabase
    .from('recipes_core')
    .select('id, title, cuisine, meal_type, ingredients');
  if (!force) {
    recipesQuery = recipesQuery.eq('image_status', 'pending');
  }
  const { data: recipes, error: fetchError } = await recipesQuery;
  
  if (fetchError || !recipes) {
    console.error('[IMAGE_QUEUE] Error fetching recipes:', fetchError);
    return 0;
  }
  
  console.log(`[IMAGE_QUEUE] Found ${recipes.length} recipes needing images`);
  
  const rows = recipes.map((recipe: any) => {
    const prompt = generateImagePrompt(recipe);
    return {
      recipe_id: recipe.id,
      asset_type: 'image',
      status: 'pending', // always pending for regenerate pipeline
      prompt,
      prompt_version: PROMPT_VERSION,
      style_version: STYLE_VERSION,
      dish_name: recipe.title,
      width: IMAGE_SPECS.width,
      height: IMAGE_SPECS.height,
      format: IMAGE_SPECS.format,
      attempts: 0,
      max_attempts: MAX_RETRY_ATTEMPTS,
    };
  });

  const chunkSize = 100;
  let created = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error: upsertError } = await supabase.from('recipe_assets').upsert(chunk, {
      onConflict: 'recipe_id,asset_type',
    });
    if (upsertError) {
      console.error('[IMAGE_QUEUE] Error upserting recipe_assets chunk:', upsertError);
      throw new Error(`Failed to upsert recipe_assets: ${upsertError.message}`);
    }
    created += chunk.length;
    if (rows.length > chunkSize) {
      console.log(`[IMAGE_QUEUE] Upserted ${Math.min(i + chunk.length, rows.length)}/${rows.length} queue rows`);
    }
  }
  
  console.log(`[IMAGE_QUEUE] Created ${created} image queue entries`);
  return created;
}

/**
 * Reset queue to regenerate everything:
 * - sets ALL recipe_assets (image) to pending for ALL recipes_core
 * - does NOT clear recipes_core.image_url until a new image succeeds
 */
export async function resetAllToPending(): Promise<{ assetsUpdated: number; coreUpdated: number }> {
  console.log('[IMAGE_QUEUE] Resetting ALL recipes_core image assets to pending...');

  // Ensure asset rows exist for every core recipe
  await initializeImageQueue({ force: true });

  // Mark all assets as pending (keep existing url/storage_path until replaced on success)
  const { data: updatedAssets, error: assetsError } = await supabase
    .from('recipe_assets')
    .update({
      status: 'pending',
      attempts: 0,
      last_error: null,
      last_attempt_at: null,
      queued_at: null,
      started_at: null,
      completed_at: null,
      batch_id: null,
      batch_position: null,
      style_version: STYLE_VERSION,
      verified: false,
    })
    .eq('asset_type', 'image')
    .select('id');

  if (assetsError) {
    throw new Error(`Failed to reset recipe_assets: ${assetsError.message}`);
  }

  // PostgREST requires a WHERE clause for UPDATE; use a safe always-true filter.
  const { data: updatedCore, error: coreError } = await supabase
    .from('recipes_core')
    .update({ image_status: 'pending' })
    .neq('id', '00000000-0000-0000-0000-000000000000')
    .select('id');

  if (coreError) {
    throw new Error(`Failed to reset recipes_core: ${coreError.message}`);
  }

  return { assetsUpdated: updatedAssets?.length || 0, coreUpdated: updatedCore?.length || 0 };
}

/**
 * Get next batch of images to generate
 */
export async function getNextBatch(batchSize: number = DEFAULT_BATCH_SIZE): Promise<ImageQueueItem[]> {
  const { data: items, error } = await supabase
    .from('recipe_assets')
    .select(`
      id,
      recipe_id,
      prompt,
      attempts,
      last_error,
      recipes_core!inner(title)
    `)
    .eq('asset_type', 'image')
    .eq('status', 'pending')
    .lt('attempts', MAX_RETRY_ATTEMPTS)
    .order('created_at', { ascending: true })
    .limit(batchSize);
  
  if (error || !items) {
    console.error('[IMAGE_QUEUE] Error fetching batch:', error);
    return [];
  }
  
  return items.map((item: any) => ({
    id: item.id,
    recipeId: item.recipe_id,
    title: item.recipes_core?.title || 'Unknown',
    status: 'pending' as const,
    prompt: item.prompt,
    attempts: item.attempts,
    lastError: item.last_error,
  }));
}

/**
 * Mark batch as queued for processing
 */
export async function markBatchQueued(itemIds: string[], batchId: string): Promise<void> {
  // PostgREST filter params are placed on the URL; large `.in()` lists can exceed URL limits.
  // Chunk updates to keep requests small and avoid silent hangs/timeouts.
  const chunkSize = 20;
  const queuedAt = new Date().toISOString();

  for (let i = 0; i < itemIds.length; i += chunkSize) {
    const chunk = itemIds.slice(i, i + chunkSize);
    const { error } = await supabase
      .from('recipe_assets')
      .update({
        status: 'queued',
        batch_id: batchId,
        queued_at: queuedAt,
      })
      .in('id', chunk);

    if (error) {
      console.error('[IMAGE_QUEUE] Error marking batch queued:', error);
    }
  }
}

/**
 * Mark item as generating
 */
export async function markGenerating(itemId: string): Promise<void> {
  // Manual increment to avoid DB functions
  const { data: item } = await supabase.from('recipe_assets').select('attempts').eq('id', itemId).single();
  await supabase
    .from('recipe_assets')
    .update({
      status: 'generating',
      started_at: new Date().toISOString(),
      attempts: (item?.attempts || 0) + 1,
      last_attempt_at: new Date().toISOString(),
    })
    .eq('id', itemId);
}

/**
 * Mark item as completed with image URL
 */
export async function markCompleted(itemId: string, imageUrl: string, storagePath?: string, fileSize?: number): Promise<void> {
  const { error: assetError } = await supabase
    .from('recipe_assets')
    .update({
      status: 'completed',
      url: imageUrl,
      storage_path: storagePath,
      file_size_bytes: fileSize,
      completed_at: new Date().toISOString(),
    })
    .eq('id', itemId);
  
  if (assetError) {
    console.error('[IMAGE_QUEUE] Error marking completed:', assetError);
    return;
  }
  
  // Update core recipe image status
  const { data: asset } = await supabase
    .from('recipe_assets')
    .select('recipe_id')
    .eq('id', itemId)
    .single();
  
  if (asset) {
    await supabase
      .from('recipes_core')
      .update({
        image_status: 'completed',
        image_url: imageUrl,
      })
      .eq('id', asset.recipe_id);
  }
}

/**
 * Mark item as failed
 */
export async function markFailed(itemId: string, error: string): Promise<void> {
  const { data: item } = await supabase
    .from('recipe_assets')
    .select('attempts, max_attempts, recipe_id')
    .eq('id', itemId)
    .single();
  
  const attempts = (item?.attempts || 0) + 1;
  const maxAttempts = item?.max_attempts || MAX_RETRY_ATTEMPTS;
  const isFinalFailure = attempts >= maxAttempts;
  
  await supabase
    .from('recipe_assets')
    .update({
      status: isFinalFailure ? 'failed' : 'pending',
      attempts,
      last_error: error,
      last_attempt_at: new Date().toISOString(),
    })
    .eq('id', itemId);
  
  // Update core recipe if final failure
  if (isFinalFailure && item?.recipe_id) {
    await supabase
      .from('recipes_core')
      .update({
        image_status: 'failed',
      })
      .eq('id', item.recipe_id);
  }
}

/**
 * Get queue statistics
 */
export async function getQueueStats(): Promise<QueueStats> {
  const { data: items, error } = await supabase
    .from('recipe_assets')
    .select('status')
    .eq('asset_type', 'image');
  
  if (error || !items) {
    return { total: 0, pending: 0, queued: 0, generating: 0, completed: 0, failed: 0 };
  }
  
  const stats: QueueStats = {
    total: items.length,
    pending: 0,
    queued: 0,
    generating: 0,
    completed: 0,
    failed: 0,
  };
  
  for (const item of items) {
    switch (item.status) {
      case 'pending': stats.pending++; break;
      case 'queued': stats.queued++; break;
      case 'generating': stats.generating++; break;
      case 'completed': stats.completed++; break;
      case 'failed': stats.failed++; break;
    }
  }
  
  return stats;
}

/**
 * Reset failed items for retry
 */
export async function resetFailedItems(): Promise<number> {
  const { data: items, error } = await supabase
    .from('recipe_assets')
    .update({
      status: 'pending',
      attempts: 0,
      last_error: null,
    })
    .eq('status', 'failed')
    .select('id');
  
  if (error) {
    console.error('[IMAGE_QUEUE] Error resetting failed items:', error);
    return 0;
  }
  
  // Also reset core recipe status
  const recipeIds = items?.map(i => i.id) || [];
  if (recipeIds.length > 0) {
    await supabase
      .from('recipes_core')
      .update({ image_status: 'pending' })
      .eq('image_status', 'failed');
  }
  
  return items?.length || 0;
}

/**
 * Process image generation batch
 * Implements: generate -> verify -> upload -> update DB
 */
export async function processImageBatch(options: {
  batchSize?: number;
  dryRun?: boolean;
  all?: boolean;
  force?: boolean;
} = {}): Promise<{ processed: number; completed: number; failed: number }> {
  const { batchSize = DEFAULT_BATCH_SIZE, dryRun = false, all = false, force = false } = options;

  if (all && force) {
    const reset = await resetAllToPending();
    console.log(`[IMAGE_QUEUE] Reset complete. assetsUpdated=${reset.assetsUpdated}, coreUpdated=${reset.coreUpdated}`);
  } else if (all) {
    // Ensure missing asset rows exist (no reset)
    await initializeImageQueue({ force: true });
  }

  const batch = await getNextBatch(batchSize);
  console.log(`[IMAGE_QUEUE] Processing batch size=${batch.length} (requested=${batchSize})`);

  if (dryRun) {
    for (const item of batch.slice(0, 10)) {
      console.log(`[IMAGE_QUEUE] DRY RUN: ${item.title}`);
    }
    return { processed: batch.length, completed: 0, failed: 0 };
  }

  if (batch.length === 0) {
    console.log('[IMAGE_QUEUE] No pending items to process. (Is recipes_core populated and reset to pending?)');
    return { processed: 0, completed: 0, failed: 0 };
  }

  const batchId = `img-${Date.now()}`;
  await markBatchQueued(
    batch.map((b) => b.id),
    batchId
  );

  let completed = 0;
  let failed = 0;

  for (let idx = 0; idx < batch.length; idx++) {
    const item = batch[idx];
    const position = idx + 1;

    try {
      await markGenerating(item.id);

      // Fetch recipe details + English translation to build strict prompt
      const { data: recipeRow, error: recipeErr } = await supabase
        .from('recipes_core')
        .select(
          `id, title, description, cuisine, meal_type, diet_type, ingredients, steps, image_url, recipes_core_translations(language_code,title,description,ingredients,steps,tags)`
        )
        .eq('id', item.recipeId)
        .single();

      if (recipeErr || !recipeRow) {
        throw new Error(`Failed to load recipe ${item.recipeId}: ${recipeErr?.message || 'not found'}`);
      }

      const translations = (recipeRow as any).recipes_core_translations || [];
      const en = Array.isArray(translations) ? translations.find((t: any) => t.language_code === 'en') : null;

      const recipe: RecipeCoreForImage = {
        id: recipeRow.id,
        title: en?.title || recipeRow.title,
        description: en?.description || recipeRow.description,
        cuisine: recipeRow.cuisine,
        meal_type: recipeRow.meal_type,
        diet_type: recipeRow.diet_type,
        ingredients: en?.ingredients || recipeRow.ingredients || [],
        steps: en?.steps || recipeRow.steps || [],
        image_url: recipeRow.image_url,
      };

      const imageTimeoutMs = Number(process.env.RECIPE_IMAGE_TIMEOUT_MS || 240000); // 4 minutes
      const result = await Promise.race([
        generateAndAttachRecipePhoto(recipe, {
          force,
          styleVersion: STYLE_VERSION,
          bucket: STORAGE_BUCKET,
          batchId,
          batchPosition: position,
          maxAttempts: MAX_RETRY_ATTEMPTS,
        }),
        new Promise<any>((_, reject) =>
          setTimeout(() => reject(new Error(`Image generation timed out after ${imageTimeoutMs}ms`)), imageTimeoutMs)
        ),
      ]);

      if (!result.ok || !result.imageUrl) {
        const lastError = (result.lastError || '').toString();
        const providerUnavailable =
          lastError.toLowerCase().includes('account is not active') ||
          lastError.toLowerCase().includes('billing') ||
          lastError.toLowerCase().includes("doesn't have any credits") ||
          lastError.toLowerCase().includes('credits or licenses') ||
          lastError.toLowerCase().includes('purchase those on') ||
          lastError.toLowerCase().includes('does not have permission to execute') ||
          lastError.toLowerCase().includes('billing hard limit') ||
          lastError.toLowerCase().includes('exceeded your current quota') ||
          lastError.toLowerCase().includes('quota');

        // If we still have retry attempts left, return item to pending instead of final fail.
        const nextStatus = (result.attempts || 1) >= MAX_RETRY_ATTEMPTS ? 'failed' : 'pending';
        await supabase
          .from('recipe_assets')
          .update({
            status: nextStatus,
            last_error: lastError || 'Generation failed',
            completed_at: new Date().toISOString(),
            prompt_used: result.promptUsed || item.prompt,
            model_used: result.modelUsed,
            verified: !!result.verified,
            verification_notes: result.verificationNotes || null,
            verification_json: result.verificationJson || null,
            style_version: STYLE_VERSION,
            dish_name: recipe.title,
            key_components: result.keyComponents || null,
            image_sha256: result.imageSha || null,
          })
          .eq('id', item.id);

        // Only mark core as failed on final failure.
        if (nextStatus === 'failed') {
          await supabase.from('recipes_core').update({ image_status: 'failed' }).eq('id', item.recipeId);
        } else {
          await supabase.from('recipes_core').update({ image_status: 'pending' }).eq('id', item.recipeId);
        }

        // If the provider is unavailable (no credits / billing inactive), stop cleanly and unqueue the rest of the batch.
        if (providerUnavailable) {
          // Don't count this as a "failed" recipe; it's a billing/quota pause.
          // Ensure this item is pending so it will be retried once billing is restored.
          await supabase
            .from('recipe_assets')
            .update({ status: 'pending', queued_at: null, started_at: null })
            .eq('id', item.id);

          console.log(`[IMAGE_QUEUE] ⛔ Provider unavailable; stopping batch. Reason: ${lastError}`);
          await supabase
            .from('recipe_assets')
            .update({ status: 'pending', queued_at: null })
            .eq('batch_id', batchId)
            .eq('status', 'queued');
          // Return processed=0 so the --until-done loop exits (prevents endless spam).
          return { processed: 0, completed, failed };
        }

        failed++;
        continue;
      }

      // Update recipe_assets and recipes_core
      await supabase
        .from('recipe_assets')
        .update({
          status: 'completed',
          url: result.imageUrl,
          storage_path: result.storagePath,
          file_size_bytes: null,
          completed_at: new Date().toISOString(),
          prompt_used: result.promptUsed,
          model_used: result.modelUsed,
          verification_model: process.env.OPENAI_VERIFY_MODEL || process.env.OPENAI_RESPONSES_MODEL || 'gpt-4o-mini',
          verified: true,
          verification_notes: result.verificationNotes || null,
          verification_json: result.verificationJson || null,
          style_version: STYLE_VERSION,
          dish_name: recipe.title,
          key_components: result.keyComponents || null,
          image_sha256: result.imageSha || null,
          batch_id: batchId,
          batch_position: position,
        })
        .eq('id', item.id);

      await supabase.from('recipes_core').update({ image_status: 'completed', image_url: result.imageUrl }).eq('id', item.recipeId);

      completed++;
      console.log(`[IMAGE_QUEUE] ✅ ${position}/${batch.length} done: ${recipe.title}`);
    } catch (err: any) {
      const msg = err?.message || String(err);
      await supabase
        .from('recipe_assets')
        .update({
          status: 'failed',
          last_error: msg,
          completed_at: new Date().toISOString(),
          style_version: STYLE_VERSION,
        })
        .eq('id', item.id);
      failed++;
      console.log(`[IMAGE_QUEUE] ❌ ${position}/${batch.length} failed: ${item.title} - ${msg}`);
    }
  }

  return { processed: batch.length, completed, failed };
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const command = args[0] || 'stats';
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || String(DEFAULT_BATCH_SIZE));
  
  async function main() {
    switch (command) {
      case 'init':
        const created = await initializeImageQueue();
        console.log(`Created ${created} queue entries`);
        break;
      
      case 'stats':
        const stats = await getQueueStats();
        console.log('Queue stats:', stats);
        break;
      
      case 'process':
        const dryRun = args.includes('--dry-run');
        const all = args.includes('--all');
        const force = args.includes('--force');
        const result = await processImageBatch({ batchSize, dryRun, all, force });
        console.log('Process result:', result);
        break;
      
      case 'reset':
        const reset = await resetFailedItems();
        console.log(`Reset ${reset} failed items`);
        break;
      
      case 'reset-all':
        const resetAll = await resetAllToPending();
        console.log(`Reset all: assetsUpdated=${resetAll.assetsUpdated}, coreUpdated=${resetAll.coreUpdated}`);
        break;
      
      default:
        console.log('Usage: npm run recipes:images -- [init|stats|process|reset|reset-all] [--batch=N] [--all] [--force] [--dry-run]');
    }
  }
  
  main()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}
