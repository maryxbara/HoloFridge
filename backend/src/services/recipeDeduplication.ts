/**
 * Recipe Deduplication Service
 * 
 * Identifies and handles duplicate recipes using multiple fingerprinting strategies:
 * - Title hash matching
 * - Ingredients hash matching
 * - Steps hash matching
 * - Combined content hash matching
 * - Fuzzy title similarity
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Types
interface DuplicateMatch {
  primaryId: string;
  duplicateId: string;
  matchType: 'title' | 'ingredients' | 'steps' | 'content' | 'fuzzy';
  similarityScore: number;
}

interface DeduplicationResult {
  totalRecipes: number;
  duplicatesFound: number;
  duplicatesMarked: number;
  errors: number;
}

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[b.length][a.length];
}

/**
 * Calculate similarity score between two strings (0-1)
 */
function calculateSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) return 1;
  
  const distance = levenshteinDistance(a.toLowerCase(), b.toLowerCase());
  return 1 - distance / maxLength;
}

/**
 * Calculate Jaccard similarity for ingredient sets
 */
function calculateJaccardSimilarity(set1: string[], set2: string[]): number {
  const s1 = new Set(set1.map(s => s.toLowerCase()));
  const s2 = new Set(set2.map(s => s.toLowerCase()));
  
  const intersection = new Set([...s1].filter(x => s2.has(x)));
  const union = new Set([...s1, ...s2]);
  
  if (union.size === 0) return 0;
  return intersection.size / union.size;
}

/**
 * Find exact hash duplicates
 */
async function findHashDuplicates(hashField: string): Promise<DuplicateMatch[]> {
  const matches: DuplicateMatch[] = [];
  
  // Find all recipes with duplicate hashes
  const { data: duplicates, error } = await supabase
    .rpc('find_duplicate_hashes', { hash_field: hashField });
  
  if (error) {
    // Fallback to manual query if RPC doesn't exist
    const { data: recipes, error: fetchError } = await supabase
      .from('recipes_raw')
      .select(`id, ${hashField}, quality_score:recipe_quality(quality_score)`)
      .not(hashField, 'is', null)
      .order(hashField);
    
    if (fetchError || !recipes) {
      console.error(`[DEDUPE] Error fetching recipes for ${hashField}:`, fetchError);
      return matches;
    }
    
    // Group by hash
    const hashGroups = new Map<string, any[]>();
    for (const recipe of recipes) {
      const hash = (recipe as any)[hashField];
      if (!hashGroups.has(hash)) {
        hashGroups.set(hash, []);
      }
      hashGroups.get(hash)!.push(recipe);
    }
    
    // Find duplicates
    for (const [hash, group] of hashGroups) {
      if (group.length > 1) {
        // Sort by quality score (highest first)
        group.sort((a, b) => {
          const scoreA = a.quality_score?.[0]?.quality_score || 0;
          const scoreB = b.quality_score?.[0]?.quality_score || 0;
          return scoreB - scoreA;
        });
        
        const primary = group[0];
        for (let i = 1; i < group.length; i++) {
          matches.push({
            primaryId: primary.id,
            duplicateId: group[i].id,
            matchType: hashField.replace('_hash', '') as any,
            similarityScore: 1.0,
          });
        }
      }
    }
  }
  
  return matches;
}

/**
 * Find fuzzy title duplicates
 */
async function findFuzzyTitleDuplicates(threshold: number = 0.85): Promise<DuplicateMatch[]> {
  const matches: DuplicateMatch[] = [];
  
  // Fetch all recipes with titles
  const { data: recipes, error } = await supabase
    .from('recipes_raw')
    .select('id, title, import_status')
    .eq('import_status', 'normalized')
    .order('title');
  
  if (error || !recipes) {
    console.error('[DEDUPE] Error fetching recipes for fuzzy matching:', error);
    return matches;
  }
  
  console.log(`[DEDUPE] Checking ${recipes.length} recipes for fuzzy title duplicates...`);
  
  // Compare each pair (O(n^2) but necessary for fuzzy matching)
  // Optimize by only comparing adjacent titles after sorting
  for (let i = 0; i < recipes.length - 1; i++) {
    const recipe1 = recipes[i];
    
    // Only compare with nearby recipes (within 50 positions after sorting)
    for (let j = i + 1; j < Math.min(i + 50, recipes.length); j++) {
      const recipe2 = recipes[j];
      
      const similarity = calculateSimilarity(recipe1.title, recipe2.title);
      
      if (similarity >= threshold) {
        matches.push({
          primaryId: recipe1.id,
          duplicateId: recipe2.id,
          matchType: 'fuzzy',
          similarityScore: similarity,
        });
      }
    }
  }
  
  return matches;
}

/**
 * Find ingredient-based duplicates
 */
async function findIngredientDuplicates(threshold: number = 0.9): Promise<DuplicateMatch[]> {
  const matches: DuplicateMatch[] = [];
  
  // Fetch recipes with same title hash (potential duplicates)
  const { data: recipes, error } = await supabase
    .from('recipes_raw')
    .select('id, title, ingredients, normalized_title_hash')
    .eq('import_status', 'normalized')
    .not('normalized_title_hash', 'is', null);
  
  if (error || !recipes) {
    console.error('[DEDUPE] Error fetching recipes for ingredient matching:', error);
    return matches;
  }
  
  // Group by title hash
  const titleGroups = new Map<string, any[]>();
  for (const recipe of recipes) {
    const hash = recipe.normalized_title_hash;
    if (!titleGroups.has(hash)) {
      titleGroups.set(hash, []);
    }
    titleGroups.get(hash)!.push(recipe);
  }
  
  // Check ingredient similarity within title groups
  for (const [hash, group] of titleGroups) {
    if (group.length > 1) {
      for (let i = 0; i < group.length - 1; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const ingredients1 = (group[i].ingredients || []).map((ing: any) => ing.canonical_name || ing.name || '');
          const ingredients2 = (group[j].ingredients || []).map((ing: any) => ing.canonical_name || ing.name || '');
          
          const similarity = calculateJaccardSimilarity(ingredients1, ingredients2);
          
          if (similarity >= threshold) {
            matches.push({
              primaryId: group[i].id,
              duplicateId: group[j].id,
              matchType: 'ingredients',
              similarityScore: similarity,
            });
          }
        }
      }
    }
  }
  
  return matches;
}

/**
 * Mark a recipe as duplicate
 */
async function markDuplicate(match: DuplicateMatch): Promise<boolean> {
  try {
    // Insert into duplicates table
    const { error: insertError } = await supabase
      .from('recipe_duplicates')
      .upsert({
        primary_recipe_id: match.primaryId,
        duplicate_recipe_id: match.duplicateId,
        match_type: match.matchType,
        similarity_score: match.similarityScore,
      }, {
        onConflict: 'primary_recipe_id,duplicate_recipe_id',
      });
    
    if (insertError) {
      console.error('[DEDUPE] Error inserting duplicate record:', insertError);
      return false;
    }
    
    // Update duplicate recipe status
    const { error: updateError } = await supabase
      .from('recipes_raw')
      .update({
        import_status: 'duplicate',
        rejection_reason: `Duplicate of ${match.primaryId} (${match.matchType} match, ${(match.similarityScore * 100).toFixed(1)}% similar)`,
      })
      .eq('id', match.duplicateId);
    
    if (updateError) {
      console.error('[DEDUPE] Error updating duplicate status:', updateError);
      return false;
    }
    
    return true;
  } catch (error) {
    console.error('[DEDUPE] Error marking duplicate:', error);
    return false;
  }
}

/**
 * Run full deduplication process
 */
export async function deduplicateRecipes(options: {
  titleHashMatch?: boolean;
  ingredientsHashMatch?: boolean;
  stepsHashMatch?: boolean;
  fuzzyTitleMatch?: boolean;
  ingredientSimilarity?: boolean;
  fuzzyThreshold?: number;
  ingredientThreshold?: number;
} = {}): Promise<DeduplicationResult> {
  const {
    titleHashMatch = true,
    ingredientsHashMatch = true,
    stepsHashMatch = true,
    fuzzyTitleMatch = true,
    ingredientSimilarity = true,
    fuzzyThreshold = 0.85,
    ingredientThreshold = 0.9,
  } = options;
  
  console.log('[DEDUPE] Starting deduplication process...');
  
  const result: DeduplicationResult = {
    totalRecipes: 0,
    duplicatesFound: 0,
    duplicatesMarked: 0,
    errors: 0,
  };
  
  // Get total recipe count
  const { count } = await supabase
    .from('recipes_raw')
    .select('id', { count: 'exact', head: true })
    .eq('import_status', 'normalized');
  
  result.totalRecipes = count || 0;
  console.log(`[DEDUPE] Processing ${result.totalRecipes} normalized recipes`);
  
  const allMatches: DuplicateMatch[] = [];
  
  // Find exact hash duplicates
  if (titleHashMatch) {
    console.log('[DEDUPE] Finding title hash duplicates...');
    const titleMatches = await findHashDuplicates('normalized_title_hash');
    console.log(`[DEDUPE] Found ${titleMatches.length} title hash duplicates`);
    allMatches.push(...titleMatches);
  }
  
  if (ingredientsHashMatch) {
    console.log('[DEDUPE] Finding ingredients hash duplicates...');
    const ingredientMatches = await findHashDuplicates('ingredients_hash');
    console.log(`[DEDUPE] Found ${ingredientMatches.length} ingredients hash duplicates`);
    allMatches.push(...ingredientMatches);
  }
  
  if (stepsHashMatch) {
    console.log('[DEDUPE] Finding steps hash duplicates...');
    const stepsMatches = await findHashDuplicates('steps_hash');
    console.log(`[DEDUPE] Found ${stepsMatches.length} steps hash duplicates`);
    allMatches.push(...stepsMatches);
  }
  
  // Find fuzzy duplicates
  if (fuzzyTitleMatch) {
    console.log('[DEDUPE] Finding fuzzy title duplicates...');
    const fuzzyMatches = await findFuzzyTitleDuplicates(fuzzyThreshold);
    console.log(`[DEDUPE] Found ${fuzzyMatches.length} fuzzy title duplicates`);
    allMatches.push(...fuzzyMatches);
  }
  
  if (ingredientSimilarity) {
    console.log('[DEDUPE] Finding ingredient similarity duplicates...');
    const ingredientMatches = await findIngredientDuplicates(ingredientThreshold);
    console.log(`[DEDUPE] Found ${ingredientMatches.length} ingredient similarity duplicates`);
    allMatches.push(...ingredientMatches);
  }
  
  // Deduplicate matches (same pair might be found multiple times)
  const uniqueMatches = new Map<string, DuplicateMatch>();
  for (const match of allMatches) {
    const key = `${match.primaryId}-${match.duplicateId}`;
    const reverseKey = `${match.duplicateId}-${match.primaryId}`;
    
    if (!uniqueMatches.has(key) && !uniqueMatches.has(reverseKey)) {
      uniqueMatches.set(key, match);
    }
  }
  
  result.duplicatesFound = uniqueMatches.size;
  console.log(`[DEDUPE] Total unique duplicates found: ${result.duplicatesFound}`);
  
  // Mark duplicates
  for (const match of uniqueMatches.values()) {
    const success = await markDuplicate(match);
    if (success) {
      result.duplicatesMarked++;
    } else {
      result.errors++;
    }
  }
  
  console.log(`[DEDUPE] Deduplication complete: ${result.duplicatesMarked} marked, ${result.errors} errors`);
  return result;
}

/**
 * Get duplicate statistics
 */
export async function getDuplicateStats(): Promise<{
  totalDuplicates: number;
  byMatchType: Record<string, number>;
  topDuplicatedRecipes: Array<{ id: string; title: string; duplicateCount: number }>;
}> {
  // Count by match type
  const { data: byType, error: typeError } = await supabase
    .from('recipe_duplicates')
    .select('match_type');
  
  const byMatchType: Record<string, number> = {};
  if (byType) {
    for (const row of byType) {
      byMatchType[row.match_type] = (byMatchType[row.match_type] || 0) + 1;
    }
  }
  
  // Get total count
  const { count: totalDuplicates } = await supabase
    .from('recipe_duplicates')
    .select('id', { count: 'exact', head: true });
  
  // Get top duplicated recipes
  const { data: topRecipes, error: topError } = await supabase
    .from('recipe_duplicates')
    .select('primary_recipe_id, recipes_raw!recipe_duplicates_primary_recipe_id_fkey(title)')
    .limit(100);
  
  const duplicateCounts = new Map<string, { title: string; count: number }>();
  if (topRecipes) {
    for (const row of topRecipes) {
      const id = row.primary_recipe_id;
      const title = (row as any).recipes_raw?.title || 'Unknown';
      if (!duplicateCounts.has(id)) {
        duplicateCounts.set(id, { title, count: 0 });
      }
      duplicateCounts.get(id)!.count++;
    }
  }
  
  const topDuplicatedRecipes = Array.from(duplicateCounts.entries())
    .map(([id, data]) => ({ id, title: data.title, duplicateCount: data.count }))
    .sort((a, b) => b.duplicateCount - a.duplicateCount)
    .slice(0, 10);
  
  return {
    totalDuplicates: totalDuplicates || 0,
    byMatchType,
    topDuplicatedRecipes,
  };
}

/**
 * Purge duplicates from recipes_raw (hard delete)
 * - Deletes rows in recipes_raw with import_status='duplicate'
 * - Cleans recipe_duplicates rows referencing them
 *
 * IMPORTANT: Only purge after core selection is built (or ensure duplicates were never selected).
 */
export async function purgeDuplicateRecipes(): Promise<{ deletedRaw: number; deletedLinks: number }> {
  // Collect duplicate IDs
  const { data: dupeRows, error: dupeFetchErr } = await supabase
    .from('recipes_raw')
    .select('id')
    .eq('import_status', 'duplicate')
    .limit(50000);

  if (dupeFetchErr) {
    throw new Error(`Failed to fetch duplicates: ${dupeFetchErr.message}`);
  }

  const dupeIds = (dupeRows || []).map((r) => r.id);
  if (dupeIds.length === 0) {
    return { deletedRaw: 0, deletedLinks: 0 };
  }

  // Delete links first (avoid FK surprises) - do it in two calls to avoid PostgREST .or edge cases
  const { data: deletedLinksA, error: linkErrA } = await supabase
    .from('recipe_duplicates')
    .delete()
    .in('primary_recipe_id', dupeIds)
    .select('id');

  if (linkErrA) {
    throw new Error(`Failed to delete recipe_duplicates links (primary): ${linkErrA.message}`);
  }

  const { data: deletedLinksB, error: linkErrB } = await supabase
    .from('recipe_duplicates')
    .delete()
    .in('duplicate_recipe_id', dupeIds)
    .select('id');

  if (linkErrB) {
    throw new Error(`Failed to delete recipe_duplicates links (duplicate): ${linkErrB.message}`);
  }

  // Delete duplicate raw recipes
  const { data: deletedRaw, error: delErr } = await supabase
    .from('recipes_raw')
    .delete()
    .in('id', dupeIds)
    .select('id');

  if (delErr) {
    throw new Error(`Failed to delete duplicate recipes_raw rows: ${delErr.message}`);
  }

  return { deletedRaw: deletedRaw?.length || 0, deletedLinks: (deletedLinksA?.length || 0) + (deletedLinksB?.length || 0) };
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const fuzzyThreshold = parseFloat(args.find(a => a.startsWith('--fuzzy-threshold='))?.split('=')[1] || '0.85');
  const ingredientThreshold = parseFloat(args.find(a => a.startsWith('--ingredient-threshold='))?.split('=')[1] || '0.9');
  
  deduplicateRecipes({ fuzzyThreshold, ingredientThreshold })
    .then(result => {
      console.log('Final result:', result);
      process.exit(0);
    })
    .catch(error => {
      console.error('Deduplication failed:', error);
      process.exit(1);
    });
}
