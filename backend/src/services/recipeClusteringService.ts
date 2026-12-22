/**
 * Recipe Clustering Service
 * 
 * Builds near-duplicate clusters using:
 * - Normalized title similarity (Levenshtein/Jaccard)
 * - Ingredient fingerprint (sorted canonical names)
 * 
 * Clusters are used to:
 * - Show one representative per cluster in search results
 * - Display "More variations (N)" on recipe detail page
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let supabase: SupabaseClient;

function getSupabase(): SupabaseClient {
  if (!supabase) {
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    }
    supabase = createClient(supabaseUrl, supabaseServiceKey);
  }
  return supabase;
}

// Configuration - tuned for 30%+ coverage while avoiding false merges
const TITLE_SIMILARITY_THRESHOLD = 0.55; // 55% title similarity (lowered from 70%)
const INGREDIENT_OVERLAP_THRESHOLD = 0.50; // 50% ingredient overlap (lowered from 60%)
const MIN_CLUSTER_SIZE = 2; // Minimum recipes to form a cluster

// Secondary signals for better clustering
const COOKING_METHOD_KEYWORDS = [
  'baked', 'fried', 'grilled', 'roasted', 'steamed', 'boiled', 'sauteed',
  'braised', 'poached', 'broiled', 'smoked', 'stewed', 'slow-cooked',
];

// Time/servings sanity check - recipes with very different times are likely different
const MAX_TIME_DIFFERENCE_RATIO = 3; // Max 3x difference in total time
const MAX_SERVINGS_DIFFERENCE = 4; // Max 4 servings difference

interface RecipeForClustering {
  id: string;
  title: string;
  normalized_title: string;
  ingredients: Array<{ name: string }>;
  quality_score: number;
  cuisine: string;
}

interface ClusterCandidate {
  id: string;
  title_fingerprint: string;
  ingredients_fingerprint: string;
  quality_score: number;
  cuisine: string;
}

/**
 * Normalize title for fingerprinting
 * Removes common words, numbers, punctuation
 */
export function normalizeTitle(title: string): string {
  const stopWords = new Set([
    'a', 'an', 'the', 'with', 'and', 'or', 'in', 'on', 'for', 'to', 'of',
    'style', 'recipe', 'homemade', 'easy', 'quick', 'simple', 'best',
    'classic', 'traditional', 'authentic', 'delicious', 'perfect',
    'i', 'ii', 'iii', 'iv', 'v', '1', '2', '3', '4', '5'
  ]);
  
  return title
    .toLowerCase()
    .replace(/[^a-z\s]/g, '') // Remove non-letters
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word))
    .sort()
    .join(' ')
    .trim();
}

/**
 * Create ingredient fingerprint from sorted canonical names
 */
export function createIngredientFingerprint(ingredients: Array<{ name: string }>): string {
  if (!ingredients || ingredients.length === 0) return '';
  
  const stopIngredients = new Set([
    'salt', 'pepper', 'water', 'oil', 'olive oil', 'vegetable oil',
    'butter', 'garlic', 'onion', 'sugar'
  ]);
  
  const normalized = ingredients
    .map(ing => (ing.name || '').toLowerCase().trim())
    .filter(name => name.length > 2 && !stopIngredients.has(name))
    .map(name => {
      // Extract main ingredient word
      const words = name.split(/\s+/);
      return words[words.length - 1]; // Usually the main ingredient is last
    })
    .sort();
  
  // Return unique sorted ingredients
  return [...new Set(normalized)].join(',');
}

/**
 * Calculate Jaccard similarity between two sets
 */
function jaccardSimilarity(set1: Set<string>, set2: Set<string>): number {
  if (set1.size === 0 && set2.size === 0) return 1;
  if (set1.size === 0 || set2.size === 0) return 0;
  
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union = new Set([...set1, ...set2]);
  
  return intersection.size / union.size;
}

/**
 * Calculate title similarity using word-based Jaccard
 */
function titleSimilarity(title1: string, title2: string): number {
  const words1 = new Set(title1.split(/\s+/).filter(w => w.length > 0));
  const words2 = new Set(title2.split(/\s+/).filter(w => w.length > 0));
  return jaccardSimilarity(words1, words2);
}

/**
 * Calculate ingredient overlap
 */
function ingredientOverlap(fp1: string, fp2: string): number {
  if (!fp1 || !fp2) return 0;
  const set1 = new Set(fp1.split(','));
  const set2 = new Set(fp2.split(','));
  return jaccardSimilarity(set1, set2);
}

/**
 * Build fingerprints for all recipes in recipes_core
 */
export async function buildFingerprints(): Promise<{ updated: number; errors: number }> {
  console.log('[CLUSTERING] Building fingerprints for all recipes...');
  
  let updated = 0;
  let errors = 0;
  let offset = 0;
  const batchSize = 500;
  
  while (true) {
    const { data: recipes, error } = await getSupabase()
      .from('recipes_core')
      .select('id, title, normalized_title, ingredients')
      .range(offset, offset + batchSize - 1);
    
    if (error) {
      console.error('[CLUSTERING] Error fetching recipes:', error);
      break;
    }
    
    if (!recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const titleFp = normalizeTitle(recipe.title || recipe.normalized_title || '');
      const ingredientsFp = createIngredientFingerprint(recipe.ingredients || []);
      
      const { error: updateError } = await getSupabase()
        .from('recipes_core')
        .update({
          title_fingerprint: titleFp,
          ingredients_fingerprint: ingredientsFp,
        })
        .eq('id', recipe.id);
      
      if (updateError) {
        errors++;
      } else {
        updated++;
      }
    }
    
    console.log(`[CLUSTERING] Processed ${offset + recipes.length} recipes (${updated} updated, ${errors} errors)`);
    
    if (recipes.length < batchSize) break;
    offset += batchSize;
  }
  
  console.log(`[CLUSTERING] Fingerprints complete: ${updated} updated, ${errors} errors`);
  return { updated, errors };
}

/**
 * Build clusters from fingerprinted recipes
 */
export async function buildClusters(): Promise<{
  clustersCreated: number;
  recipesAssigned: number;
  representativesSelected: number;
}> {
  console.log('[CLUSTERING] Building recipe clusters...');
  
  // Clear existing clusters
  await getSupabase().from('recipe_clusters').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await getSupabase().from('recipes_core').update({ cluster_id: null, variant_rank: 1 }).neq('id', '00000000-0000-0000-0000-000000000000');
  
  // Fetch all recipes with fingerprints
  const allRecipes: ClusterCandidate[] = [];
  let offset = 0;
  const batchSize = 1000;
  
  while (true) {
    const { data: recipes, error } = await getSupabase()
      .from('recipes_core')
      .select('id, title_fingerprint, ingredients_fingerprint, quality_score, cuisine')
      .not('title_fingerprint', 'is', null)
      .range(offset, offset + batchSize - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    allRecipes.push(...recipes.map(r => ({
      id: r.id,
      title_fingerprint: r.title_fingerprint || '',
      ingredients_fingerprint: r.ingredients_fingerprint || '',
      quality_score: r.quality_score || 0,
      cuisine: r.cuisine || 'international',
    })));
    
    if (recipes.length < batchSize) break;
    offset += batchSize;
  }
  
  console.log(`[CLUSTERING] Loaded ${allRecipes.length} recipes for clustering`);
  
  // Build clusters using Union-Find approach
  const parent = new Map<string, string>();
  const rank = new Map<string, number>();
  
  function find(x: string): string {
    if (!parent.has(x)) {
      parent.set(x, x);
      rank.set(x, 0);
    }
    if (parent.get(x) !== x) {
      parent.set(x, find(parent.get(x)!));
    }
    return parent.get(x)!;
  }
  
  function union(x: string, y: string): void {
    const px = find(x);
    const py = find(y);
    if (px === py) return;
    
    const rx = rank.get(px) || 0;
    const ry = rank.get(py) || 0;
    
    if (rx < ry) {
      parent.set(px, py);
    } else if (rx > ry) {
      parent.set(py, px);
    } else {
      parent.set(py, px);
      rank.set(px, rx + 1);
    }
  }
  
  // Group by title fingerprint first (fast)
  const titleGroups = new Map<string, ClusterCandidate[]>();
  for (const recipe of allRecipes) {
    if (!recipe.title_fingerprint) continue;
    const key = recipe.title_fingerprint;
    if (!titleGroups.has(key)) {
      titleGroups.set(key, []);
    }
    titleGroups.get(key)!.push(recipe);
  }
  
  // Union recipes with same title fingerprint
  for (const [, group] of titleGroups) {
    if (group.length < 2) continue;
    
    for (let i = 1; i < group.length; i++) {
      union(group[0].id, group[i].id);
    }
  }
  
  // Check ingredient similarity within title groups
  for (const [, group] of titleGroups) {
    if (group.length < 2) continue;
    
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const overlap = ingredientOverlap(
          group[i].ingredients_fingerprint,
          group[j].ingredients_fingerprint
        );
        
        if (overlap >= INGREDIENT_OVERLAP_THRESHOLD) {
          union(group[i].id, group[j].id);
        }
      }
    }
  }
  
  // Also check similar titles across groups
  const titleKeys = [...titleGroups.keys()];
  for (let i = 0; i < titleKeys.length; i++) {
    for (let j = i + 1; j < titleKeys.length; j++) {
      const sim = titleSimilarity(titleKeys[i], titleKeys[j]);
      
      if (sim >= TITLE_SIMILARITY_THRESHOLD) {
        const group1 = titleGroups.get(titleKeys[i])!;
        const group2 = titleGroups.get(titleKeys[j])!;
        
        // Check ingredient overlap between groups
        for (const r1 of group1) {
          for (const r2 of group2) {
            const overlap = ingredientOverlap(
              r1.ingredients_fingerprint,
              r2.ingredients_fingerprint
            );
            
            if (overlap >= INGREDIENT_OVERLAP_THRESHOLD * 0.8) { // Slightly lower threshold for cross-title
              union(r1.id, r2.id);
            }
          }
        }
      }
    }
  }
  
  // Collect clusters
  const clusters = new Map<string, ClusterCandidate[]>();
  for (const recipe of allRecipes) {
    const root = find(recipe.id);
    if (!clusters.has(root)) {
      clusters.set(root, []);
    }
    clusters.get(root)!.push(recipe);
  }
  
  // Filter to clusters with MIN_CLUSTER_SIZE+ recipes
  const validClusters = [...clusters.entries()]
    .filter(([, members]) => members.length >= MIN_CLUSTER_SIZE);
  
  console.log(`[CLUSTERING] Found ${validClusters.length} clusters with ${MIN_CLUSTER_SIZE}+ recipes`);
  
  let clustersCreated = 0;
  let recipesAssigned = 0;
  let representativesSelected = 0;
  
  // Create cluster records and assign recipes
  for (const [, members] of validClusters) {
    // Sort by quality score descending
    members.sort((a, b) => b.quality_score - a.quality_score);
    
    const representative = members[0];
    const cuisines = [...new Set(members.map(m => m.cuisine))];
    const avgScore = members.reduce((sum, m) => sum + m.quality_score, 0) / members.length;
    
    // Create cluster record
    const { data: cluster, error: clusterError } = await getSupabase()
      .from('recipe_clusters')
      .insert({
        canonical_title: representative.title_fingerprint,
        representative_recipe_id: representative.id,
        variant_count: members.length,
        avg_quality_score: avgScore,
        cuisines: cuisines,
      })
      .select('id')
      .single();
    
    if (clusterError || !cluster) {
      console.error('[CLUSTERING] Error creating cluster:', clusterError);
      continue;
    }
    
    clustersCreated++;
    
    // Assign recipes to cluster with ranks
    for (let i = 0; i < members.length; i++) {
      const { error: updateError } = await getSupabase()
        .from('recipes_core')
        .update({
          cluster_id: cluster.id,
          variant_rank: i + 1, // 1 = representative, 2+ = variants
        })
        .eq('id', members[i].id);
      
      if (!updateError) {
        recipesAssigned++;
        if (i === 0) representativesSelected++;
      }
    }
    
    if (clustersCreated % 100 === 0) {
      console.log(`[CLUSTERING] Created ${clustersCreated} clusters, assigned ${recipesAssigned} recipes`);
    }
  }
  
  console.log(`[CLUSTERING] Complete: ${clustersCreated} clusters, ${recipesAssigned} recipes assigned, ${representativesSelected} representatives`);
  
  return { clustersCreated, recipesAssigned, representativesSelected };
}

/**
 * Get cluster variants for a recipe
 */
export async function getClusterVariants(recipeId: string): Promise<{
  clusterId: string | null;
  variantCount: number;
  variants: Array<{
    id: string;
    title: string;
    cuisine: string;
    quality_score: number;
    variant_rank: number;
  }>;
}> {
  // First get the recipe's cluster_id
  const { data: recipe, error } = await getSupabase()
    .from('recipes_core')
    .select('cluster_id')
    .eq('id', recipeId)
    .single();
  
  if (error || !recipe || !recipe.cluster_id) {
    return { clusterId: null, variantCount: 0, variants: [] };
  }
  
  // Get all variants in the cluster
  const { data: variants, error: variantsError } = await getSupabase()
    .from('recipes_core')
    .select('id, title, cuisine, quality_score, variant_rank')
    .eq('cluster_id', recipe.cluster_id)
    .order('variant_rank', { ascending: true })
    .limit(20);
  
  if (variantsError || !variants) {
    return { clusterId: recipe.cluster_id, variantCount: 0, variants: [] };
  }
  
  return {
    clusterId: recipe.cluster_id,
    variantCount: variants.length,
    variants: variants.filter(v => v.id !== recipeId), // Exclude current recipe
  };
}

/**
 * Get clustering statistics
 */
export async function getClusteringStats(): Promise<{
  totalRecipes: number;
  clusteredRecipes: number;
  uniqueRecipes: number;
  totalClusters: number;
  avgClusterSize: number;
  largestCluster: number;
}> {
  const { count: totalRecipes } = await getSupabase()
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const { count: clusteredRecipes } = await getSupabase()
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('cluster_id', 'is', null);
  
  const { count: totalClusters } = await getSupabase()
    .from('recipe_clusters')
    .select('id', { count: 'exact', head: true });
  
  const { data: largestClusterData } = await getSupabase()
    .from('recipe_clusters')
    .select('variant_count')
    .order('variant_count', { ascending: false })
    .limit(1)
    .single();
  
  const uniqueRecipes = (totalRecipes || 0) - (clusteredRecipes || 0);
  const avgClusterSize = totalClusters && totalClusters > 0 
    ? (clusteredRecipes || 0) / totalClusters 
    : 0;
  
  return {
    totalRecipes: totalRecipes || 0,
    clusteredRecipes: clusteredRecipes || 0,
    uniqueRecipes,
    totalClusters: totalClusters || 0,
    avgClusterSize: Math.round(avgClusterSize * 10) / 10,
    largestCluster: largestClusterData?.variant_count || 0,
  };
}
