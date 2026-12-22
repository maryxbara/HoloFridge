/**
 * Recipe Tiers Builder
 * 
 * Builds the two-tier recipe system:
 * - CORE: 5,742 curated best recipes (existing recipes_core)
 * - EXTENDED: Remaining valid recipes from recipe_quality
 * 
 * Also runs clustering to group near-duplicate recipes.
 * 
 * Usage:
 *   npx tsx src/scripts/buildRecipeTiers.ts [command]
 * 
 * Commands:
 *   build-extended   - Populate extended tier from valid recipes not in core
 *   build-clusters   - Build near-duplicate clusters
 *   stats            - Show tier and clustering statistics
 *   full             - Run all steps (default)
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import {
  buildFingerprints,
  buildClusters,
  getClusteringStats,
} from '../services/recipeClusteringService.js';

// Load environment
import * as dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Configuration
const MIN_QUALITY_SCORE_EXTENDED = 30; // Same as core minimum

interface TierStats {
  coreCount: number;
  extendedCount: number;
  totalValid: number;
  coreAvgScore: number;
  extendedAvgScore: number;
  cuisineDistribution: Record<string, { core: number; extended: number }>;
}

/**
 * Get IDs of recipes already in core tier
 */
async function getCoreRecipeRawIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  let offset = 0;
  const batchSize = 1000;
  
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('raw_recipe_id')
      .eq('tier', 'core')
      .range(offset, offset + batchSize - 1);
    
    if (error || !data || data.length === 0) break;
    
    for (const row of data) {
      if (row.raw_recipe_id) {
        ids.add(row.raw_recipe_id);
      }
    }
    
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  
  return ids;
}

/**
 * Build extended tier from valid recipes not in core
 */
async function buildExtendedTier(): Promise<{ added: number; errors: number }> {
  console.log('[TIERS] Building extended tier...');
  
  // Get existing core recipe raw IDs
  const coreRawIds = await getCoreRecipeRawIds();
  console.log(`[TIERS] Found ${coreRawIds.size} recipes in core tier`);
  
  // Fetch valid recipes from recipe_quality that aren't in core
  let added = 0;
  let errors = 0;
  let offset = 0;
  const batchSize = 500;
  
  while (true) {
    const { data: qualityRows, error } = await supabase
      .from('recipe_quality')
      .select(`
        quality_score,
        recipe_id,
        recipes_raw!recipe_quality_recipe_id_fkey (*)
      `)
      .eq('is_valid', true)
      .gte('quality_score', MIN_QUALITY_SCORE_EXTENDED)
      .order('quality_score', { ascending: false })
      .range(offset, offset + batchSize - 1);
    
    if (error) {
      console.error('[TIERS] Error fetching recipes:', error);
      break;
    }
    
    if (!qualityRows || qualityRows.length === 0) break;
    
    for (const row of qualityRows) {
      const recipe = (row as any).recipes_raw;
      if (!recipe || coreRawIds.has(recipe.id)) continue;
      
      // Insert into recipes_core with tier='extended'
      const { error: insertError } = await supabase
        .from('recipes_core')
        .insert({
          raw_recipe_id: recipe.id,
          title: recipe.title,
          description: recipe.description,
          prep_time_minutes: recipe.prep_time_minutes || 15,
          cook_time_minutes: recipe.cook_time_minutes || 30,
          total_time_minutes: recipe.total_time_minutes || 45,
          servings: recipe.servings || 4,
          calories: recipe.calories || 300,
          protein: recipe.protein || 20,
          carbs: recipe.carbs || 30,
          fats: recipe.fats || 15,
          ingredients: recipe.ingredients || [],
          steps: recipe.steps || [],
          cuisine: recipe.cuisine || 'international',
          meal_type: recipe.meal_type || 'dinner',
          diet_type: recipe.diet_type,
          difficulty: recipe.difficulty || 'medium',
          tags: recipe.tags || [],
          allergens: recipe.allergens || [],
          source_name: recipe.source_name,
          source_title: recipe.source_title,
          license_id: recipe.license_id,
          attribution_text: recipe.attribution_text,
          source_url: recipe.source_url,
          ingredient_tokens: recipe.ingredient_tokens,
          normalized_title: recipe.title?.toLowerCase() || '',
          quality_score: row.quality_score || 0,
          image_status: 'pending',
          tier: 'extended', // Mark as extended tier
          is_vegan: recipe.is_vegan || false,
          is_vegetarian: recipe.is_vegetarian || false,
          is_gluten_free: recipe.is_gluten_free || false,
          is_sugar_free: recipe.is_sugar_free || false,
        });
      
      if (insertError) {
        // Skip duplicates silently
        if (!insertError.message?.includes('duplicate')) {
          errors++;
        }
      } else {
        added++;
        coreRawIds.add(recipe.id); // Track to avoid duplicates
      }
    }
    
    console.log(`[TIERS] Processed ${offset + qualityRows.length} recipes (${added} added to extended)`);
    
    if (qualityRows.length < batchSize) break;
    offset += batchSize;
  }
  
  console.log(`[TIERS] Extended tier complete: ${added} added, ${errors} errors`);
  return { added, errors };
}

/**
 * Get tier statistics
 */
async function getTierStats(): Promise<TierStats> {
  // Paginate to get all core recipes
  const coreRecipes: any[] = [];
  let offset = 0;
  const batchSize = 1000;
  
  while (true) {
    const { data } = await supabase
      .from('recipes_core')
      .select('quality_score, cuisine')
      .eq('tier', 'core')
      .range(offset, offset + batchSize - 1);
    
    if (!data || data.length === 0) break;
    coreRecipes.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  
  // Paginate to get all extended recipes
  const extendedRecipes: any[] = [];
  offset = 0;
  
  while (true) {
    const { data } = await supabase
      .from('recipes_core')
      .select('quality_score, cuisine')
      .eq('tier', 'extended')
      .range(offset, offset + batchSize - 1);
    
    if (!data || data.length === 0) break;
    extendedRecipes.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  
  // Total valid from recipe_quality
  const { count: totalValid } = await supabase
    .from('recipe_quality')
    .select('id', { count: 'exact', head: true })
    .eq('is_valid', true);
  
  const coreAvgScore = coreRecipes.length > 0
    ? coreRecipes.reduce((sum, r) => sum + (r.quality_score || 0), 0) / coreRecipes.length
    : 0;
  
  const extendedAvgScore = extendedRecipes.length > 0
    ? extendedRecipes.reduce((sum, r) => sum + (r.quality_score || 0), 0) / extendedRecipes.length
    : 0;
  
  // Cuisine distribution
  const cuisineDistribution: Record<string, { core: number; extended: number }> = {};
  
  for (const recipe of coreRecipes) {
    const cuisine = recipe.cuisine || 'international';
    if (!cuisineDistribution[cuisine]) {
      cuisineDistribution[cuisine] = { core: 0, extended: 0 };
    }
    cuisineDistribution[cuisine].core++;
  }
  
  for (const recipe of extendedRecipes) {
    const cuisine = recipe.cuisine || 'international';
    if (!cuisineDistribution[cuisine]) {
      cuisineDistribution[cuisine] = { core: 0, extended: 0 };
    }
    cuisineDistribution[cuisine].extended++;
  }
  
  return {
    coreCount: coreRecipes.length,
    extendedCount: extendedRecipes.length,
    totalValid: totalValid || 0,
    coreAvgScore: Math.round(coreAvgScore),
    extendedAvgScore: Math.round(extendedAvgScore),
    cuisineDistribution,
  };
}

/**
 * Print statistics
 */
async function printStats(): Promise<void> {
  console.log('\n╔════════════════════════════════════════════════════════════╗');
  console.log('║              RECIPE TIERS & CLUSTERING STATS               ║');
  console.log('╠════════════════════════════════════════════════════════════╣');
  
  const tierStats = await getTierStats();
  
  console.log('║ TIER COUNTS                                                ║');
  console.log(`║   Core (curated):      ${String(tierStats.coreCount).padStart(6)}  (avg score: ${tierStats.coreAvgScore})          ║`);
  console.log(`║   Extended (valid):    ${String(tierStats.extendedCount).padStart(6)}  (avg score: ${tierStats.extendedAvgScore})          ║`);
  console.log(`║   Total in DB:         ${String(tierStats.coreCount + tierStats.extendedCount).padStart(6)}                            ║`);
  console.log(`║   Total valid source:  ${String(tierStats.totalValid).padStart(6)}                            ║`);
  
  console.log('╠════════════════════════════════════════════════════════════╣');
  
  const clusterStats = await getClusteringStats();
  
  console.log('║ CLUSTERING STATS                                           ║');
  console.log(`║   Total clusters:      ${String(clusterStats.totalClusters).padStart(6)}                            ║`);
  console.log(`║   Clustered recipes:   ${String(clusterStats.clusteredRecipes).padStart(6)}                            ║`);
  console.log(`║   Unique recipes:      ${String(clusterStats.uniqueRecipes).padStart(6)}                            ║`);
  console.log(`║   Avg cluster size:    ${String(clusterStats.avgClusterSize).padStart(6)}                            ║`);
  console.log(`║   Largest cluster:     ${String(clusterStats.largestCluster).padStart(6)}                            ║`);
  
  console.log('╠════════════════════════════════════════════════════════════╣');
  console.log('║ CUISINE DISTRIBUTION                                       ║');
  
  const sortedCuisines = Object.entries(tierStats.cuisineDistribution)
    .sort((a, b) => (b[1].core + b[1].extended) - (a[1].core + a[1].extended));
  
  for (const [cuisine, counts] of sortedCuisines.slice(0, 12)) {
    const total = counts.core + counts.extended;
    console.log(`║   ${cuisine.padEnd(18)} ${String(counts.core).padStart(5)} core + ${String(counts.extended).padStart(5)} ext = ${String(total).padStart(5)} ║`);
  }
  
  console.log('╚════════════════════════════════════════════════════════════╝\n');
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] || 'full';
  
  console.log(`\n🍳 Recipe Tiers Builder - Command: ${command}\n`);
  
  switch (command) {
    case 'build-extended':
      await buildExtendedTier();
      break;
    
    case 'build-clusters':
      await buildFingerprints();
      await buildClusters();
      break;
    
    case 'stats':
      await printStats();
      break;
    
    case 'full':
    default:
      console.log('Step 1/3: Building extended tier...');
      await buildExtendedTier();
      
      console.log('\nStep 2/3: Building fingerprints...');
      await buildFingerprints();
      
      console.log('\nStep 3/3: Building clusters...');
      await buildClusters();
      
      console.log('\n=== FINAL STATISTICS ===');
      await printStats();
      break;
  }
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  main()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}

export { buildExtendedTier, getTierStats, printStats };
