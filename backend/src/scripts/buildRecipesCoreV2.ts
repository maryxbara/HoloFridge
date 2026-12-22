/**
 * Recipe Core Selection Builder V2 - Idempotent with Canonical Deduplication
 * 
 * This version:
 * - Uses canonical_hash for deterministic deduplication
 * - Upserts into recipes_core (no duplicate key violations)
 * - Tracks progress in build_runs table for resumability
 * - Implements retry with exponential backoff
 * - Guarantees one recipe per canonical_hash in core
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { env } from '../config/env.js';

// Initialize Supabase client
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Configuration
const DEFAULT_TARGET_SIZE = 10000;
const DEFAULT_MIN_SCORE = 30;
const BATCH_SIZE = 100;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

// Types
interface BuildRunRecord {
  id: string;
  run_type: string;
  min_score: number;
  target_count: number;
  status: string;
  last_cursor: string | null;
  last_processed_id: string | null;
  total_candidates: number;
  inserted_count: number;
  updated_count: number;
  skipped_count: number;
  error_count: number;
  last_error: string | null;
  started_at: string;
  updated_at: string;
  completed_at: string | null;
  metadata: Record<string, any>;
}

interface CandidateRecipe {
  id: string;
  canonical_hash: string;
  quality_score: number;
  title: string;
  description: string;
  prep_time_minutes: number;
  cook_time_minutes: number;
  total_time_minutes: number;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: any;
  steps: any;
  cuisine: string;
  meal_type: string;
  diet_type: string;
  difficulty: string;
  tags: string[];
  allergens: string[];
  source_name: string;
  license_id: string;
  attribution_text: string;
  source_url: string;
  is_vegan: boolean;
  is_vegetarian: boolean;
  is_gluten_free: boolean;
  is_sugar_free: boolean;
  title_fingerprint: string;
  ingredients_fingerprint: string;
}

interface BuildStats {
  targetSize: number;
  totalCandidates: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: number;
  finalCoreCount: number;
}

/**
 * Generate canonical hash for a recipe
 */
function generateCanonicalHash(title: string, ingredients: any[]): string {
  // Normalize title
  const normalizedTitle = (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  // Extract and sort ingredient names
  let ingredientNames: string[] = [];
  if (Array.isArray(ingredients)) {
    ingredientNames = ingredients
      .map(ing => {
        const name = ing?.name || ing?.ingredient || (typeof ing === 'string' ? ing : '');
        return name.toLowerCase().trim();
      })
      .filter(name => name.length > 0)
      .sort();
  }
  
  const ingredientStr = ingredientNames.join('|');
  const combined = `${normalizedTitle}||${ingredientStr}`;
  
  return crypto.createHash('sha256').update(combined).digest('hex');
}

/**
 * Sleep with exponential backoff
 */
async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = MAX_RETRIES,
  baseDelay: number = RETRY_DELAY_MS
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`[RETRY] Attempt ${attempt + 1}/${maxRetries} failed, retrying in ${delay}ms...`);
      await sleep(delay);
    }
  }
  
  throw lastError;
}

/**
 * Create or resume a build run
 */
async function getOrCreateBuildRun(
  minScore: number,
  targetCount: number,
  forceNew: boolean = false
): Promise<BuildRunRecord> {
  // Check for existing running build
  if (!forceNew) {
    const { data: existing } = await supabase
      .from('build_runs')
      .select('*')
      .eq('run_type', 'build_core')
      .eq('status', 'running')
      .order('started_at', { ascending: false })
      .limit(1);
    
    if (existing && existing.length > 0) {
      console.log(`[BUILD] Resuming existing run ${existing[0].id}`);
      return existing[0] as BuildRunRecord;
    }
  }
  
  // Create new run
  const { data: newRun, error } = await supabase
    .from('build_runs')
    .insert({
      run_type: 'build_core',
      min_score: minScore,
      target_count: targetCount,
      status: 'running',
      metadata: { version: 'v2', started_by: 'buildRecipesCoreV2' },
    })
    .select()
    .single();
  
  if (error || !newRun) {
    throw new Error(`Failed to create build run: ${error?.message}`);
  }
  
  console.log(`[BUILD] Created new run ${newRun.id}`);
  return newRun as BuildRunRecord;
}

/**
 * Update build run progress
 */
async function updateBuildRun(
  runId: string,
  updates: Partial<BuildRunRecord>
): Promise<void> {
  await supabase
    .from('build_runs')
    .update(updates)
    .eq('id', runId);
}

/**
 * Fetch ALL unique candidate recipes, deduplicated by canonical_hash
 * Returns them sorted by quality_score DESC
 */
async function fetchAllUniqueCandidates(
  minScore: number
): Promise<CandidateRecipe[]> {
  console.log('[FETCH] Fetching all unique candidates...');
  
  // Fetch all valid recipes in batches, then dedupe in memory
  const allRows: any[] = [];
  let offset = 0;
  const pageSize = 1000;
  
  while (true) {
    const { data, error } = await supabase
      .from('recipe_quality')
      .select(`
        quality_score,
        recipe_id,
        recipes_raw!recipe_quality_recipe_id_fkey (
          id,
          canonical_hash,
          title,
          description,
          prep_time_minutes,
          cook_time_minutes,
          total_time_minutes,
          servings,
          calories,
          protein,
          carbs,
          fats,
          ingredients,
          steps,
          cuisine,
          meal_type,
          diet_type,
          difficulty,
          tags,
          allergens,
          source_name,
          license_id,
          attribution_text,
          source_url,
          is_vegan,
          is_vegetarian,
          is_gluten_free,
          is_sugar_free
        )
      `)
      .eq('is_valid', true)
      .gte('quality_score', minScore)
      .order('quality_score', { ascending: false })
      .range(offset, offset + pageSize - 1);
    
    if (error) {
      console.error('[FETCH] Error:', error.message);
      break;
    }
    
    if (!data || data.length === 0) break;
    
    allRows.push(...data);
    console.log(`[FETCH] Fetched ${allRows.length} rows so far...`);
    
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  
  console.log(`[FETCH] Total rows fetched: ${allRows.length}`);
  
  // Dedupe by canonical_hash, keeping highest score (already sorted by score DESC)
  const seenHashes = new Map<string, CandidateRecipe>();
  
  for (const row of allRows) {
    const raw = row.recipes_raw as any;
    if (!raw || !raw.canonical_hash) continue;
    
    const canonicalHash = raw.canonical_hash;
    
    // Only keep first occurrence (highest score due to sort order)
    if (!seenHashes.has(canonicalHash)) {
      seenHashes.set(canonicalHash, {
        id: raw.id,
        canonical_hash: canonicalHash,
        quality_score: row.quality_score,
        title: raw.title,
        description: raw.description,
        prep_time_minutes: raw.prep_time_minutes || 15,
        cook_time_minutes: raw.cook_time_minutes || 30,
        total_time_minutes: raw.total_time_minutes || 45,
        servings: raw.servings || 4,
        calories: raw.calories || 300,
        protein: raw.protein || 20,
        carbs: raw.carbs || 30,
        fats: raw.fats || 15,
        ingredients: raw.ingredients || [],
        steps: raw.steps || [],
        cuisine: raw.cuisine || 'international',
        meal_type: raw.meal_type || 'dinner',
        diet_type: raw.diet_type || 'regular',
        difficulty: raw.difficulty || 'medium',
        tags: raw.tags || [],
        allergens: raw.allergens || [],
        source_name: raw.source_name,
        license_id: raw.license_id,
        attribution_text: raw.attribution_text,
        source_url: raw.source_url,
        is_vegan: raw.is_vegan || false,
        is_vegetarian: raw.is_vegetarian || false,
        is_gluten_free: raw.is_gluten_free || false,
        is_sugar_free: raw.is_sugar_free || false,
        title_fingerprint: raw.title?.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 50) || '',
        ingredients_fingerprint: '',
      });
    }
  }
  
  console.log(`[FETCH] Unique candidates: ${seenHashes.size}`);
  
  // Return sorted by quality_score DESC
  return Array.from(seenHashes.values()).sort((a, b) => b.quality_score - a.quality_score);
}

/**
 * Upsert a batch of recipes into recipes_core
 */
async function upsertBatch(
  recipes: CandidateRecipe[],
  selectionVersion: number
): Promise<{ inserted: number; updated: number; errors: number }> {
  let inserted = 0;
  let updated = 0;
  let errors = 0;
  
  for (const recipe of recipes) {
    try {
      const result = await withRetry(async () => {
        const { data, error } = await supabase
          .from('recipes_core')
          .upsert({
            canonical_hash: recipe.canonical_hash,
            raw_recipe_id: recipe.id,
            title: recipe.title,
            description: recipe.description,
            prep_time_minutes: recipe.prep_time_minutes,
            cook_time_minutes: recipe.cook_time_minutes,
            total_time_minutes: recipe.total_time_minutes,
            servings: recipe.servings,
            calories: recipe.calories,
            protein: recipe.protein,
            carbs: recipe.carbs,
            fats: recipe.fats,
            ingredients: recipe.ingredients,
            steps: recipe.steps,
            cuisine: recipe.cuisine,
            meal_type: recipe.meal_type,
            diet_type: recipe.diet_type,
            difficulty: recipe.difficulty,
            tags: recipe.tags,
            allergens: recipe.allergens,
            source_name: recipe.source_name,
            license_id: recipe.license_id,
            attribution_text: recipe.attribution_text,
            source_url: recipe.source_url,
            quality_score: recipe.quality_score,
            is_vegan: recipe.is_vegan,
            is_vegetarian: recipe.is_vegetarian,
            is_gluten_free: recipe.is_gluten_free,
            is_sugar_free: recipe.is_sugar_free,
            title_fingerprint: recipe.title_fingerprint,
            ingredients_fingerprint: recipe.ingredients_fingerprint,
            normalized_title: recipe.title.toLowerCase(),
            tier: 'core',
            selection_version: selectionVersion,
            selected_at: new Date().toISOString(),
            image_status: 'pending',
          }, {
            onConflict: 'canonical_hash',
            ignoreDuplicates: false,
          })
          .select('id')
          .single();
        
        if (error) {
          throw error;
        }
        
        return data;
      });
      
      // Count as inserted (upsert doesn't tell us if it was insert vs update)
      inserted++;
    } catch (error: any) {
      console.error(`[UPSERT] Error for ${recipe.title}:`, error.message);
      errors++;
    }
  }
  
  return { inserted, updated, errors };
}

/**
 * Get count of unique canonical hashes in valid recipes
 */
async function getUniqueValidCount(minScore: number): Promise<number> {
  // Count distinct canonical_hash from valid recipes - paginate to get all
  const uniqueHashes = new Set<string>();
  let offset = 0;
  const pageSize = 1000;
  
  while (true) {
    const { data, error } = await supabase
      .from('recipe_quality')
      .select(`
        recipes_raw!recipe_quality_recipe_id_fkey (
          canonical_hash
        )
      `)
      .eq('is_valid', true)
      .gte('quality_score', minScore)
      .range(offset, offset + pageSize - 1);
    
    if (error) {
      console.error('[COUNT] Error counting unique recipes:', error);
      break;
    }
    
    if (!data || data.length === 0) break;
    
    for (const row of data) {
      const raw = row.recipes_raw as any;
      if (raw?.canonical_hash) {
        uniqueHashes.add(raw.canonical_hash);
      }
    }
    
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  
  return uniqueHashes.size;
}

/**
 * Main build function - idempotent and resumable
 */
export async function buildCoreSelectionV2(options: {
  targetSize?: number;
  minScore?: number;
  forceNew?: boolean;
} = {}): Promise<BuildStats> {
  const {
    targetSize = DEFAULT_TARGET_SIZE,
    minScore = DEFAULT_MIN_SCORE,
    forceNew = false,
  } = options;
  
  console.log(`[BUILD] Starting idempotent core build (target: ${targetSize}, minScore: ${minScore})`);
  
  // Get or create build run
  const buildRun = await getOrCreateBuildRun(minScore, targetSize, forceNew);
  
  // Fetch ALL unique candidates upfront (deduplicated by canonical_hash)
  const allCandidates = await fetchAllUniqueCandidates(minScore);
  const uniqueValidCount = allCandidates.length;
  
  console.log(`[BUILD] Found ${uniqueValidCount} unique valid recipes (by canonical_hash)`);
  
  // Update run with total candidates
  await updateBuildRun(buildRun.id, { total_candidates: uniqueValidCount });
  
  // Selection version
  const selectionVersion = Math.floor(Date.now() / 1000);
  
  // Track progress
  let totalInserted = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  
  // Limit to target size
  const candidatesToProcess = allCandidates.slice(0, targetSize);
  console.log(`[BUILD] Processing ${candidatesToProcess.length} candidates (target: ${targetSize})`);
  
  // Process in batches
  for (let i = 0; i < candidatesToProcess.length; i += BATCH_SIZE) {
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const batch = candidatesToProcess.slice(i, i + BATCH_SIZE);
    
    console.log(`[BUILD] Processing batch ${batchNum} (${i + 1}-${i + batch.length} of ${candidatesToProcess.length})...`);
    
    try {
      // Upsert batch
      const { inserted, updated, errors } = await upsertBatch(batch, selectionVersion);
      
      totalInserted += inserted;
      totalUpdated += updated;
      totalErrors += errors;
      
      // Update build run progress
      await updateBuildRun(buildRun.id, {
        inserted_count: totalInserted,
        updated_count: totalUpdated,
        error_count: totalErrors,
        last_processed_id: batch[batch.length - 1].id,
      });
      
      console.log(`[BUILD] Batch ${batchNum}: +${inserted} inserted, ${errors} errors (total: ${totalInserted})`);
      
      // Small delay to avoid rate limiting
      await sleep(50);
    } catch (error: any) {
      console.error(`[BUILD] Batch ${batchNum} failed:`, error.message);
      totalErrors++;
      
      await updateBuildRun(buildRun.id, {
        error_count: totalErrors,
        last_error: error.message,
      });
      
      // Continue with next batch
      await sleep(RETRY_DELAY_MS);
    }
  }
  
  // Get final core count
  const { count: finalCoreCount } = await supabase
    .from('recipes_core')
    .select('*', { count: 'exact', head: true });
  
  // Mark run as completed
  await updateBuildRun(buildRun.id, {
    status: 'completed',
    completed_at: new Date().toISOString(),
    inserted_count: totalInserted,
    updated_count: totalUpdated,
    skipped_count: totalSkipped,
    error_count: totalErrors,
    metadata: {
      ...buildRun.metadata,
      final_core_count: finalCoreCount,
    },
  });
  
  const stats: BuildStats = {
    targetSize,
    totalCandidates: uniqueValidCount,
    inserted: totalInserted,
    updated: totalUpdated,
    skipped: totalSkipped,
    errors: totalErrors,
    finalCoreCount: finalCoreCount || 0,
  };
  
  console.log('[BUILD] Complete:', stats);
  return stats;
}

/**
 * Print pipeline diagnostics
 */
export async function printDiagnostics(): Promise<void> {
  console.log('\n=== RECIPE PIPELINE DIAGNOSTICS ===\n');
  
  // Raw counts
  const { count: rawTotal } = await supabase
    .from('recipes_raw')
    .select('*', { count: 'exact', head: true });
  
  // Unique canonical hashes in raw
  const { data: rawHashes } = await supabase
    .from('recipes_raw')
    .select('canonical_hash')
    .not('canonical_hash', 'is', null);
  
  const uniqueRawHashes = new Set(rawHashes?.map(r => r.canonical_hash) || []).size;
  
  // Core counts
  const { count: coreTotal } = await supabase
    .from('recipes_core')
    .select('*', { count: 'exact', head: true });
  
  // Quality counts
  const { count: qualityValid } = await supabase
    .from('recipe_quality')
    .select('*', { count: 'exact', head: true })
    .eq('is_valid', true);
  
  const { count: quality30Plus } = await supabase
    .from('recipe_quality')
    .select('*', { count: 'exact', head: true })
    .eq('is_valid', true)
    .gte('quality_score', 30);
  
  console.log('Raw Recipes:');
  console.log(`  Total: ${rawTotal}`);
  console.log(`  Unique (by canonical_hash): ${uniqueRawHashes}`);
  console.log('');
  console.log('Quality:');
  console.log(`  Valid: ${qualityValid}`);
  console.log(`  Score >= 30: ${quality30Plus}`);
  console.log('');
  console.log('Core:');
  console.log(`  Total: ${coreTotal}`);
  console.log(`  Gap to 10,000: ${10000 - (coreTotal || 0)}`);
  console.log('');
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const command = args[0] || 'build';
  
  if (command === 'diagnostics' || command === 'stats') {
    printDiagnostics()
      .then(() => process.exit(0))
      .catch(error => {
        console.error('Diagnostics failed:', error);
        process.exit(1);
      });
  } else {
    const targetSize = parseInt(args.find(a => a.startsWith('--target='))?.split('=')[1] || String(DEFAULT_TARGET_SIZE));
    const minScore = parseInt(args.find(a => a.startsWith('--min-score='))?.split('=')[1] || String(DEFAULT_MIN_SCORE));
    const forceNew = args.includes('--force-new');
    
    buildCoreSelectionV2({ targetSize, minScore, forceNew })
      .then(stats => {
        console.log('\nFinal stats:', stats);
        process.exit(0);
      })
      .catch(error => {
        console.error('Build failed:', error);
        process.exit(1);
      });
  }
}
