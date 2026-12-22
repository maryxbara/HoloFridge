/**
 * Recipe Image Matching Batch Job
 * 
 * CLI tool for matching stock images to recipes.
 * 
 * Usage:
 *   npm run recipes:match-images -- [command] [options]
 * 
 * Commands:
 *   stats     Show current matching status
 *   process   Run matching for pending recipes
 *   review    List recipes needing manual review
 *   reset     Reset failed/rejected for retry
 * 
 * Options:
 *   --batch=N           Batch size (default: 50)
 *   --dry-run           Don't save to database
 *   --recipe-id=UUID    Process single recipe
 *   --provider=NAME     Use specific provider only
 *   --until-done        Keep processing until no pending recipes
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';
import {
  buildImageIntent,
  buildSearchQueries,
  scoreCandidates,
  getScoringThresholds,
  getAvailableProviders,
  getConfiguredProviderNames,
  hasConfiguredProviders,
  validateWithVision,
  isClipValidationEnabled,
  RecipeForMatching,
  ImageCandidate,
  MatchedImageRecord,
  BatchProcessingResult,
  MatchingQueueStats,
} from '../services/imageMatching/index.js';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Configuration
const DEFAULT_BATCH_SIZE = 50;
const CANDIDATES_PER_PROVIDER = 20;
const DELAY_BETWEEN_RECIPES_MS = 200;
const DELAY_BETWEEN_PROVIDERS_MS = 100;

/**
 * Get queue statistics
 */
async function getQueueStats(): Promise<MatchingQueueStats> {
  const { data: recipes, error } = await supabase
    .from('recipes_core')
    .select('image_match_status');
  
  if (error || !recipes) {
    console.error('[MATCH_IMAGES] Error fetching stats:', error);
    return {
      total: 0,
      pending: 0,
      processing: 0,
      matched: 0,
      needsReview: 0,
      noMatch: 0,
      manual: 0,
    };
  }
  
  const stats: MatchingQueueStats = {
    total: recipes.length,
    pending: 0,
    processing: 0,
    matched: 0,
    needsReview: 0,
    noMatch: 0,
    manual: 0,
  };
  
  for (const recipe of recipes) {
    switch (recipe.image_match_status) {
      case 'pending': stats.pending++; break;
      case 'processing': stats.processing++; break;
      case 'matched': stats.matched++; break;
      case 'needs_review': stats.needsReview++; break;
      case 'no_match': stats.noMatch++; break;
      case 'manual': stats.manual++; break;
    }
  }
  
  return stats;
}

/**
 * Get pending recipes for processing
 */
async function getPendingRecipes(limit: number, recipeId?: string): Promise<RecipeForMatching[]> {
  let query = supabase
    .from('recipes_core')
    .select(`
      id,
      title,
      description,
      cuisine,
      meal_type,
      diet_type,
      ingredients,
      tags,
      recipes_core_translations!inner(language_code, title, description, ingredients, tags)
    `)
    .eq('recipes_core_translations.language_code', 'en');
  
  if (recipeId) {
    query = query.eq('id', recipeId);
  } else {
    query = query.in('image_match_status', ['pending', null])
      .order('quality_score', { ascending: false })
      .limit(limit);
  }
  
  const { data: recipes, error } = await query;
  
  if (error || !recipes) {
    console.error('[MATCH_IMAGES] Error fetching recipes:', error);
    return [];
  }
  
  return recipes.map((r: any) => {
    const translation = Array.isArray(r.recipes_core_translations)
      ? r.recipes_core_translations[0]
      : r.recipes_core_translations;
    
    return {
      id: r.id,
      title: translation?.title || r.title,
      description: translation?.description || r.description,
      cuisine: r.cuisine,
      mealType: r.meal_type,
      dietType: r.diet_type,
      ingredients: translation?.ingredients || r.ingredients || [],
      tags: translation?.tags || r.tags || [],
    };
  });
}

/**
 * Fetch candidates from all providers
 */
async function fetchCandidates(
  searchQueries: string[],
  providerFilter?: string
): Promise<ImageCandidate[]> {
  const providers = getAvailableProviders();
  
  if (providers.length === 0) {
    console.warn('[MATCH_IMAGES] No image providers configured');
    return [];
  }
  
  const filteredProviders = providerFilter
    ? providers.filter(p => p.name.toLowerCase() === providerFilter.toLowerCase())
    : providers;
  
  if (filteredProviders.length === 0) {
    console.warn(`[MATCH_IMAGES] Provider "${providerFilter}" not found or not configured`);
    return [];
  }
  
  const allCandidates: ImageCandidate[] = [];
  const seenAssetIds = new Set<string>();
  
  // Use primary query for all providers
  const primaryQuery = searchQueries[0];
  
  for (const provider of filteredProviders) {
    try {
      const candidates = await provider.search(primaryQuery, CANDIDATES_PER_PROVIDER);
      
      // De-duplicate by provider asset ID
      for (const candidate of candidates) {
        const key = `${candidate.providerId}:${candidate.providerAssetId}`;
        if (!seenAssetIds.has(key)) {
          seenAssetIds.add(key);
          allCandidates.push(candidate);
        }
      }
      
      // Rate limiting between providers
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_PROVIDERS_MS));
    } catch (error) {
      console.error(`[MATCH_IMAGES] Error fetching from ${provider.name}:`, error);
    }
  }
  
  // If primary query didn't get enough results, try alternatives
  if (allCandidates.length < 10 && searchQueries.length > 1) {
    for (const altQuery of searchQueries.slice(1)) {
      for (const provider of filteredProviders) {
        try {
          const candidates = await provider.search(altQuery, 10);
          
          for (const candidate of candidates) {
            const key = `${candidate.providerId}:${candidate.providerAssetId}`;
            if (!seenAssetIds.has(key)) {
              seenAssetIds.add(key);
              allCandidates.push(candidate);
            }
          }
        } catch (error) {
          // Ignore errors on alternative queries
        }
      }
      
      if (allCandidates.length >= 20) break;
    }
  }
  
  return allCandidates;
}

/**
 * Check if image is already used for another recipe
 */
async function isImageAlreadyUsed(provider: string, assetId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('recipe_images_matched')
    .select('id')
    .eq('image_provider', provider)
    .eq('provider_asset_id', assetId)
    .eq('status', 'approved')
    .limit(1);
  
  return !error && data && data.length > 0;
}

/**
 * Save matched image to database
 */
async function saveMatchedImage(record: MatchedImageRecord): Promise<boolean> {
  const { error } = await supabase
    .from('recipe_images_matched')
    .upsert({
      recipe_id: record.recipeId,
      image_provider: record.imageProvider,
      provider_asset_id: record.providerAssetId,
      url_full: record.urlFull,
      url_thumb: record.urlThumb,
      width: record.width,
      height: record.height,
      aspect_ratio: record.aspectRatio,
      license_type: record.licenseType,
      license_url: record.licenseUrl,
      author_name: record.authorName,
      source_url: record.sourceUrl,
      attribution_required: record.attributionRequired,
      match_score: record.matchScore,
      match_debug: record.matchDebug,
      status: record.status,
    }, {
      onConflict: 'recipe_id,image_provider,provider_asset_id',
    });
  
  if (error) {
    console.error('[MATCH_IMAGES] Error saving matched image:', error);
    return false;
  }
  
  return true;
}

/**
 * Update recipe with matched image
 */
async function updateRecipeWithMatch(
  recipeId: string,
  matchedImageId: string | null,
  status: string,
  imageUrl?: string
): Promise<void> {
  const updates: any = {
    image_match_status: status,
  };
  
  if (matchedImageId) {
    updates.matched_image_id = matchedImageId;
  }
  
  if (imageUrl) {
    updates.image_url = imageUrl;
  }
  
  await supabase
    .from('recipes_core')
    .update(updates)
    .eq('id', recipeId);
}

/**
 * Process a single recipe
 */
async function processRecipe(
  recipe: RecipeForMatching,
  options: {
    dryRun?: boolean;
    providerFilter?: string;
  } = {}
): Promise<{
  status: string;
  matchScore?: number;
  error?: string;
}> {
  const { dryRun = false, providerFilter } = options;
  const thresholds = getScoringThresholds();
  
  try {
    // Mark as processing
    if (!dryRun) {
      await supabase
        .from('recipes_core')
        .update({ image_match_status: 'processing' })
        .eq('id', recipe.id);
    }
    
    // Build image intent
    const intent = buildImageIntent(recipe);
    const searchQueries = buildSearchQueries(intent);
    
    console.log(`[MATCH_IMAGES] Processing: ${recipe.title}`);
    console.log(`[MATCH_IMAGES]   Query: ${searchQueries[0]}`);
    console.log(`[MATCH_IMAGES]   Canonical: ${intent.canonicalDish || 'N/A'}`);
    
    // Fetch candidates from providers
    const candidates = await fetchCandidates(searchQueries, providerFilter);
    
    if (candidates.length === 0) {
      console.log(`[MATCH_IMAGES]   No candidates found`);
      if (!dryRun) {
        await updateRecipeWithMatch(recipe.id, null, 'no_match');
      }
      return { status: 'no_match' };
    }
    
    console.log(`[MATCH_IMAGES]   Found ${candidates.length} candidates`);
    
    // Filter out already-used images
    const availableCandidates: ImageCandidate[] = [];
    for (const candidate of candidates) {
      const used = await isImageAlreadyUsed(candidate.providerId, candidate.providerAssetId);
      if (!used) {
        availableCandidates.push(candidate);
      }
    }
    
    if (availableCandidates.length === 0) {
      console.log(`[MATCH_IMAGES]   All candidates already used`);
      if (!dryRun) {
        await updateRecipeWithMatch(recipe.id, null, 'no_match');
      }
      return { status: 'no_match' };
    }
    
    // Score candidates
    const scored = scoreCandidates(intent, availableCandidates, {
      approveThreshold: thresholds.approveThreshold,
      reviewThreshold: thresholds.reviewThreshold,
      limit: 5,
    });
    
    if (scored.length === 0) {
      console.log(`[MATCH_IMAGES]   No valid candidates after scoring`);
      if (!dryRun) {
        await updateRecipeWithMatch(recipe.id, null, 'no_match');
      }
      return { status: 'no_match' };
    }
    
    const best = scored[0];
    console.log(`[MATCH_IMAGES]   Best score: ${best.result.score} (${best.result.status})`);
    
    // Optional CLIP validation for borderline cases
    if (best.result.status === 'needs_review' && isClipValidationEnabled()) {
      console.log(`[MATCH_IMAGES]   Running CLIP validation...`);
      const validation = await validateWithVision(
        best.candidate.urlFull,
        intent.canonicalDish || intent.recipeTitle,
        intent.topIngredients
      );
      
      if (validation.valid && validation.confidence >= 0.8) {
        best.result.status = 'approved';
        best.result.debug.clipSimilarity = validation.confidence;
        console.log(`[MATCH_IMAGES]   CLIP approved with confidence ${validation.confidence}`);
      } else {
        console.log(`[MATCH_IMAGES]   CLIP: ${validation.reason}`);
      }
    }
    
    // Save to database
    if (!dryRun) {
      const aspectRatio = `${best.candidate.width}:${best.candidate.height}`;
      
      const record: MatchedImageRecord = {
        recipeId: recipe.id,
        imageProvider: best.candidate.providerId,
        providerAssetId: best.candidate.providerAssetId,
        urlFull: best.candidate.urlFull,
        urlThumb: best.candidate.urlThumb,
        width: best.candidate.width,
        height: best.candidate.height,
        aspectRatio,
        licenseType: best.candidate.licenseType,
        licenseUrl: best.candidate.licenseUrl,
        authorName: best.candidate.authorName,
        sourceUrl: best.candidate.sourceUrl,
        attributionRequired: best.candidate.attributionRequired,
        matchScore: best.result.score,
        matchDebug: best.result.debug,
        status: best.result.status,
      };
      
      const saved = await saveMatchedImage(record);
      
      if (saved) {
        // Get the saved record ID
        const { data: savedRecord } = await supabase
          .from('recipe_images_matched')
          .select('id')
          .eq('recipe_id', recipe.id)
          .eq('image_provider', best.candidate.providerId)
          .eq('provider_asset_id', best.candidate.providerAssetId)
          .single();
        
        const matchedImageId = savedRecord?.id || null;
        const recipeStatus = best.result.status === 'approved' ? 'matched' : 'needs_review';
        const imageUrl = best.result.status === 'approved' ? best.candidate.urlFull : undefined;
        
        await updateRecipeWithMatch(recipe.id, matchedImageId, recipeStatus, imageUrl);
      }
    }
    
    return {
      status: best.result.status,
      matchScore: best.result.score,
    };
  } catch (error: any) {
    console.error(`[MATCH_IMAGES] Error processing ${recipe.title}:`, error.message);
    
    if (!dryRun) {
      await updateRecipeWithMatch(recipe.id, null, 'pending'); // Reset to pending for retry
    }
    
    return {
      status: 'error',
      error: error.message,
    };
  }
}

/**
 * Process batch of recipes
 */
async function processBatch(options: {
  batchSize?: number;
  dryRun?: boolean;
  recipeId?: string;
  providerFilter?: string;
  untilDone?: boolean;
}): Promise<BatchProcessingResult> {
  const {
    batchSize = DEFAULT_BATCH_SIZE,
    dryRun = false,
    recipeId,
    providerFilter,
    untilDone = false,
  } = options;
  
  const result: BatchProcessingResult = {
    processed: 0,
    approved: 0,
    needsReview: 0,
    rejected: 0,
    noMatch: 0,
    errors: 0,
    details: [],
  };
  
  // Check providers
  if (!hasConfiguredProviders()) {
    console.error('[MATCH_IMAGES] No image providers configured. Set PEXELS_API_KEY.');
    return result;
  }
  
  console.log(`[MATCH_IMAGES] Configured providers: ${getConfiguredProviderNames().join(', ')}`);
  
  do {
    const recipes = await getPendingRecipes(batchSize, recipeId);
    
    if (recipes.length === 0) {
      console.log('[MATCH_IMAGES] No pending recipes to process');
      break;
    }
    
    console.log(`[MATCH_IMAGES] Processing batch of ${recipes.length} recipes...`);
    
    for (const recipe of recipes) {
      const processResult = await processRecipe(recipe, { dryRun, providerFilter });
      
      result.processed++;
      result.details.push({
        recipeId: recipe.id,
        recipeTitle: recipe.title,
        status: processResult.status,
        matchScore: processResult.matchScore,
        error: processResult.error,
      });
      
      switch (processResult.status) {
        case 'approved':
          result.approved++;
          break;
        case 'needs_review':
          result.needsReview++;
          break;
        case 'rejected':
          result.rejected++;
          break;
        case 'no_match':
          result.noMatch++;
          break;
        case 'error':
          result.errors++;
          break;
      }
      
      // Rate limiting between recipes
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_RECIPES_MS));
    }
    
    // If processing single recipe, don't loop
    if (recipeId) break;
    
  } while (untilDone);
  
  return result;
}

/**
 * Get recipes needing review
 */
async function getReviewQueue(limit: number = 50): Promise<any[]> {
  const { data, error } = await supabase
    .from('recipe_image_review_queue')
    .select('*')
    .limit(limit);
  
  if (error) {
    console.error('[MATCH_IMAGES] Error fetching review queue:', error);
    return [];
  }
  
  return data || [];
}

/**
 * Reset failed/rejected recipes for retry
 */
async function resetForRetry(status: string[]): Promise<number> {
  const { data, error } = await supabase
    .from('recipes_core')
    .update({ image_match_status: 'pending', matched_image_id: null })
    .in('image_match_status', status)
    .select('id');
  
  if (error) {
    console.error('[MATCH_IMAGES] Error resetting recipes:', error);
    return 0;
  }
  
  return data?.length || 0;
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const command = args[0] || 'stats';
  
  // Parse options
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || String(DEFAULT_BATCH_SIZE), 10);
  const dryRun = args.includes('--dry-run');
  const recipeId = args.find(a => a.startsWith('--recipe-id='))?.split('=')[1];
  const providerFilter = args.find(a => a.startsWith('--provider='))?.split('=')[1];
  const untilDone = args.includes('--until-done');
  
  async function main() {
    console.log('[MATCH_IMAGES] Recipe Image Matching Pipeline');
    console.log('━'.repeat(50));
    
    switch (command) {
      case 'stats': {
        const stats = await getQueueStats();
        console.log('\nQueue Statistics:');
        console.log(`  Total recipes:    ${stats.total}`);
        console.log(`  Pending:          ${stats.pending}`);
        console.log(`  Processing:       ${stats.processing}`);
        console.log(`  Matched:          ${stats.matched}`);
        console.log(`  Needs review:     ${stats.needsReview}`);
        console.log(`  No match:         ${stats.noMatch}`);
        console.log(`  Manual:           ${stats.manual}`);
        
        const coverage = stats.total > 0
          ? ((stats.matched + stats.manual) / stats.total * 100).toFixed(1)
          : '0';
        console.log(`\n  Coverage: ${coverage}%`);
        break;
      }
      
      case 'process': {
        console.log(`\nProcessing with options:`);
        console.log(`  Batch size: ${batchSize}`);
        console.log(`  Dry run: ${dryRun}`);
        console.log(`  Recipe ID: ${recipeId || 'all pending'}`);
        console.log(`  Provider: ${providerFilter || 'all'}`);
        console.log(`  Until done: ${untilDone}`);
        console.log('');
        
        const result = await processBatch({
          batchSize,
          dryRun,
          recipeId,
          providerFilter,
          untilDone,
        });
        
        console.log('\n' + '━'.repeat(50));
        console.log('Results:');
        console.log(`  Processed:     ${result.processed}`);
        console.log(`  Approved:      ${result.approved}`);
        console.log(`  Needs review:  ${result.needsReview}`);
        console.log(`  Rejected:      ${result.rejected}`);
        console.log(`  No match:      ${result.noMatch}`);
        console.log(`  Errors:        ${result.errors}`);
        
        const successRate = result.processed > 0
          ? ((result.approved / result.processed) * 100).toFixed(1)
          : '0';
        console.log(`\n  Auto-approve rate: ${successRate}%`);
        break;
      }
      
      case 'review': {
        const queue = await getReviewQueue(50);
        console.log(`\nReview Queue (${queue.length} items):\n`);
        
        for (const item of queue) {
          console.log(`  ${item.recipe_title}`);
          console.log(`    Score: ${item.match_score || 'N/A'}`);
          console.log(`    Provider: ${item.image_provider || 'N/A'}`);
          console.log(`    Status: ${item.image_status || item.image_match_status}`);
          console.log('');
        }
        break;
      }
      
      case 'reset': {
        const statusToReset = args.includes('--all')
          ? ['no_match', 'needs_review', 'processing']
          : ['no_match', 'processing'];
        
        console.log(`\nResetting recipes with status: ${statusToReset.join(', ')}`);
        const count = await resetForRetry(statusToReset);
        console.log(`Reset ${count} recipes to pending`);
        break;
      }
      
      default:
        console.log(`
Usage: npm run recipes:match-images -- [command] [options]

Commands:
  stats     Show current matching status
  process   Run matching for pending recipes
  review    List recipes needing manual review
  reset     Reset failed/rejected for retry

Options:
  --batch=N           Batch size (default: ${DEFAULT_BATCH_SIZE})
  --dry-run           Don't save to database
  --recipe-id=UUID    Process single recipe
  --provider=NAME     Use specific provider only
  --until-done        Keep processing until no pending recipes
  --all               (reset) Also reset needs_review status
`);
    }
  }
  
  main()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}

// Export for programmatic use
export {
  getQueueStats,
  getPendingRecipes,
  processRecipe,
  processBatch,
  getReviewQueue,
  resetForRetry,
};
