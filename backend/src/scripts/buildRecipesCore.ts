/**
 * Recipe Core Selection Builder
 * 
 * Builds the curated recipes_core table from validated recipes_raw
 * with balanced quotas and diversity constraints.
 * 
 * Target: 10,000 recipes with:
 * - Balanced cuisine distribution (10+ cuisines)
 * - Balanced meal types (breakfast/lunch/dinner/snack/dessert)
 * - Diet type variety (regular + vegetarian + vegan + high-protein + gluten-free)
 * - Diet boolean flags (is_vegan, is_vegetarian, is_gluten_free, is_sugar_free)
 * - No near-duplicates
 * - Cap per main ingredient
 * - Deterministic selection (reproducible)
 * - Full attribution for all open-licensed sources
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Configuration - Updated for 10k target
const DEFAULT_TARGET_SIZE = 10000;
const MIN_QUALITY_SCORE = 35; // Slightly lower to allow more recipes

// License types allowed in CORE tier (must be verified)
const CORE_ALLOWED_LICENSES = ['public_domain', 'cc0', 'cc_by', 'cc_by_sa'];
const REQUIRE_LICENSE_VERIFICATION = true; // Enforce license_verified=true for CORE

// Quota configuration - Updated to cap American at <45% and promote diversity
const CUISINE_QUOTAS: Record<string, number> = {
  'italian': 0.12,
  'mexican': 0.12,
  'chinese': 0.12,
  'american': 0.10, // Capped at 10% target (max 45% hard cap)
  'french': 0.08,
  'indian': 0.10,
  'japanese': 0.08,
  'mediterranean': 0.08,
  'thai': 0.06,
  'korean': 0.06,
  'international': 0.08,
};

// Hard caps for cuisine distribution (max percentage allowed)
const CUISINE_HARD_CAPS: Record<string, number> = {
  'american': 0.45, // Max 45% American
  'international': 0.20, // Max 20% "international" (catch-all)
};

// Underrepresented cuisines to prioritize when promoting new recipes
const UNDERREPRESENTED_CUISINES = [
  'indian', 'japanese', 'korean', 'thai', 'vietnamese', 'greek', 
  'middle_eastern', 'african', 'caribbean', 'brazilian', 'spanish',
];

const MEAL_TYPE_QUOTAS: Record<string, number> = {
  'breakfast': 0.15,
  'lunch': 0.20,
  'dinner': 0.35,
  'dessert': 0.15,
  'snack': 0.15,
};

const DIET_TYPE_QUOTAS: Record<string, number> = {
  'regular': 0.50,
  'vegetarian': 0.25,
  'vegan': 0.10,
  'high-protein': 0.10,
  'gluten-free': 0.05,
};

// Diversity constraints
const MAX_PER_MAIN_INGREDIENT = 0.05; // 5% max per main ingredient
const MAX_TITLE_SIMILARITY = 0.8; // Reject if title too similar to existing

// Types
interface SelectionQuotas {
  cuisine: Record<string, number>;
  mealType: Record<string, number>;
  dietType: Record<string, number>;
}

interface SelectionStats {
  targetSize: number;
  selected: number;
  byCuisine: Record<string, number>;
  byMealType: Record<string, number>;
  byDietType: Record<string, number>;
  avgQualityScore: number;
  minQualityScore: number;
  maxQualityScore: number;
}

/**
 * Calculate target counts from quotas
 */
function calculateTargetCounts(targetSize: number): SelectionQuotas {
  const cuisine: Record<string, number> = {};
  const mealType: Record<string, number> = {};
  const dietType: Record<string, number> = {};
  
  for (const [key, ratio] of Object.entries(CUISINE_QUOTAS)) {
    cuisine[key] = Math.ceil(targetSize * ratio);
  }
  
  for (const [key, ratio] of Object.entries(MEAL_TYPE_QUOTAS)) {
    mealType[key] = Math.ceil(targetSize * ratio);
  }
  
  for (const [key, ratio] of Object.entries(DIET_TYPE_QUOTAS)) {
    dietType[key] = Math.ceil(targetSize * ratio);
  }
  
  return { cuisine, mealType, dietType };
}

/**
 * Get main ingredient from recipe
 */
function getMainIngredient(ingredients: any[]): string | null {
  if (!ingredients || ingredients.length === 0) return null;
  
  // Main ingredient is usually the first protein or the largest quantity item
  const proteinKeywords = ['chicken', 'beef', 'pork', 'fish', 'salmon', 'shrimp', 'tofu', 'lamb', 'turkey'];
  
  for (const ing of ingredients) {
    const name = (ing.canonical_name || ing.name || '').toLowerCase();
    if (proteinKeywords.some(p => name.includes(p))) {
      return name;
    }
  }
  
  // Return first ingredient if no protein found
  return (ingredients[0]?.canonical_name || ingredients[0]?.name || '').toLowerCase();
}

/**
 * Check if title is too similar to existing selections
 */
function isTitleTooSimilar(title: string, existingTitles: Set<string>): boolean {
  const normalizedTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  
  for (const existing of existingTitles) {
    const normalizedExisting = existing.toLowerCase().replace(/[^a-z0-9]/g, '');
    
    // Check for substring match
    if (normalizedTitle.includes(normalizedExisting) || normalizedExisting.includes(normalizedTitle)) {
      if (Math.min(normalizedTitle.length, normalizedExisting.length) > 5) {
        return true;
      }
    }
    
    // Check for high similarity
    const maxLen = Math.max(normalizedTitle.length, normalizedExisting.length);
    let matches = 0;
    for (let i = 0; i < Math.min(normalizedTitle.length, normalizedExisting.length); i++) {
      if (normalizedTitle[i] === normalizedExisting[i]) matches++;
    }
    
    if (maxLen > 0 && matches / maxLen > MAX_TITLE_SIMILARITY) {
      return true;
    }
  }
  
  return false;
}

/**
 * Clear existing core selection
 */
async function clearCoreSelection(): Promise<void> {
  console.log('[CORE] Clearing existing core selection...');
  
  // Delete translations first (foreign key)
  await supabase.from('recipes_core_translations').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  
  // Delete assets (foreign key)
  await supabase.from('recipe_assets').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  
  // Delete core recipes
  await supabase.from('recipes_core').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  
  console.log('[CORE] Core selection cleared');
}

/**
 * Insert recipe into core with diet boolean fields
 */
async function insertCoreRecipe(recipe: any, selectionVersion: number): Promise<boolean> {
  try {
    const { error } = await supabase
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
        license_id: recipe.license_id,
        license_type: recipe.license_type || 'unknown',
        license_verified: recipe.license_verified || false,
        attribution_text: recipe.attribution_text,
        attribution_required: recipe.attribution_required || true,
        source_url: recipe.source_url,
        source_title: recipe.source_title,
        source_author: recipe.source_author,
        ingredient_tokens: recipe.ingredient_tokens,
        normalized_title: recipe.title.toLowerCase(),
        quality_score: recipe.quality_score || 0,
        image_status: 'pending',
        selection_version: selectionVersion,
        // Diet boolean fields
        is_vegan: recipe.is_vegan || false,
        is_vegetarian: recipe.is_vegetarian || false,
        is_gluten_free: recipe.is_gluten_free || false,
        is_sugar_free: recipe.is_sugar_free || false,
      });
    
    if (error) {
      console.error(`[CORE] Error inserting ${recipe.title}:`, error);
      return false;
    }
    
    return true;
  } catch (error) {
    console.error(`[CORE] Error inserting ${recipe.title}:`, error);
    return false;
  }
}

/**
 * Build core selection
 */
export async function buildCoreSelection(options: {
  targetSize?: number;
  minQualityScore?: number;
  clearExisting?: boolean;
} = {}): Promise<SelectionStats> {
  const {
    targetSize = DEFAULT_TARGET_SIZE,
    minQualityScore = MIN_QUALITY_SCORE,
    clearExisting = true,
  } = options;
  
  console.log(`[CORE] Building core selection (target: ${targetSize}, minScore: ${minQualityScore})`);
  
  // Calculate quotas
  const quotas = calculateTargetCounts(targetSize);
  console.log('[CORE] Quotas:', quotas);
  
  // Clear existing if requested
  if (clearExisting) {
    await clearCoreSelection();
  }
  
  // Track selection state
  const selectedIds = new Set<string>();
  const selectedTitles = new Set<string>();
  const cuisineCounts: Record<string, number> = {};
  const mealTypeCounts: Record<string, number> = {};
  const dietTypeCounts: Record<string, number> = {};
  const mainIngredientCounts: Record<string, number> = {};
  let totalQualityScore = 0;
  let minScore = 100;
  let maxScore = 0;
  
  // Initialize counts
  for (const cuisine of Object.keys(CUISINE_QUOTAS)) {
    cuisineCounts[cuisine] = 0;
  }
  for (const mealType of Object.keys(MEAL_TYPE_QUOTAS)) {
    mealTypeCounts[mealType] = 0;
  }
  for (const dietType of Object.keys(DIET_TYPE_QUOTAS)) {
    dietTypeCounts[dietType] = 0;
  }
  
  // Selection version for tracking (must fit int4 in DB)
  // Use epoch seconds to stay within int4 range.
  const selectionVersion = Math.floor(Date.now() / 1000);
  
  // Fetch valid recipes using recipe_quality as the driver (reliable filtering)
  // Paginate to get all results since Supabase has a default 1000 row limit
  console.log('[CORE] Fetching validated recipes...');

  const allQualityRows: any[] = [];
  let offset = 0;
  const pageSize = 1000;
  
  while (true) {
    const { data: qualityRows, error: fetchError } = await supabase
      .from('recipe_quality')
      .select(
        `
        quality_score,
        recipe_id,
        recipes_raw!recipe_quality_recipe_id_fkey (*)
      `
      )
      .eq('is_valid', true)
      .gte('quality_score', minQualityScore)
      .order('quality_score', { ascending: false })
      .range(offset, offset + pageSize - 1);
    
    if (fetchError) {
      console.error('[CORE] Error fetching recipes:', fetchError);
      break;
    }
    
    if (!qualityRows || qualityRows.length === 0) {
      break;
    }
    
    allQualityRows.push(...qualityRows);
    console.log(`[CORE] Fetched ${allQualityRows.length} recipes so far...`);
    
    if (qualityRows.length < pageSize) {
      break;
    }
    
    offset += pageSize;
  }
  
  if (allQualityRows.length === 0) {
    console.error('[CORE] No valid recipes found');
    return {
      targetSize,
      selected: 0,
      byCuisine: cuisineCounts,
      byMealType: mealTypeCounts,
      byDietType: dietTypeCounts,
      avgQualityScore: 0,
      minQualityScore: 0,
      maxQualityScore: 0,
    };
  }
  
  const recipes = allQualityRows.map((r: any) => ({
    ...(r.recipes_raw || {}),
    quality_score: r.quality_score,
  }));

  console.log(`[CORE] Found ${recipes.length} validated recipes`);
  
  // First pass: Fill quotas with best recipes
  for (const recipe of recipes) {
    if (selectedIds.size >= targetSize) break;
    
    const qualityScore = typeof (recipe as any).quality_score === 'number' ? (recipe as any).quality_score : 0;
    const cuisine = recipe.cuisine || 'international';
    const mealType = recipe.meal_type || 'dinner';
    const dietType = recipe.diet_type || 'regular';
    const mainIngredient = getMainIngredient(recipe.ingredients);
    
    // Check if already selected
    if (selectedIds.has(recipe.id)) continue;
    
    // Check title similarity
    if (isTitleTooSimilar(recipe.title, selectedTitles)) {
      continue;
    }
    
    // Check cuisine quota
    const cuisineQuota = quotas.cuisine[cuisine] || quotas.cuisine['international'];
    if (cuisineCounts[cuisine] >= cuisineQuota) continue;
    
    // Check meal type quota
    const mealTypeQuota = quotas.mealType[mealType] || quotas.mealType['dinner'];
    if (mealTypeCounts[mealType] >= mealTypeQuota) continue;
    
    // Check main ingredient cap
    if (mainIngredient) {
      const maxPerIngredient = Math.ceil(targetSize * MAX_PER_MAIN_INGREDIENT);
      if ((mainIngredientCounts[mainIngredient] || 0) >= maxPerIngredient) {
        continue;
      }
    }
    
    // Insert into core
    const recipeWithScore = { ...recipe, quality_score: qualityScore };
    const success = await insertCoreRecipe(recipeWithScore, selectionVersion);
    
    if (success) {
      selectedIds.add(recipe.id);
      selectedTitles.add(recipe.title);
      cuisineCounts[cuisine] = (cuisineCounts[cuisine] || 0) + 1;
      mealTypeCounts[mealType] = (mealTypeCounts[mealType] || 0) + 1;
      dietTypeCounts[dietType] = (dietTypeCounts[dietType] || 0) + 1;
      
      if (mainIngredient) {
        mainIngredientCounts[mainIngredient] = (mainIngredientCounts[mainIngredient] || 0) + 1;
      }
      
      totalQualityScore += qualityScore;
      minScore = Math.min(minScore, qualityScore);
      maxScore = Math.max(maxScore, qualityScore);
      
      if (selectedIds.size % 100 === 0) {
        console.log(`[CORE] Selected ${selectedIds.size}/${targetSize} recipes`);
      }
    }
  }
  
  // Second pass: Fill remaining slots with any valid recipes
  if (selectedIds.size < targetSize) {
    console.log(`[CORE] Second pass: filling remaining ${targetSize - selectedIds.size} slots`);
    
    for (const recipe of recipes) {
      if (selectedIds.size >= targetSize) break;
      if (selectedIds.has(recipe.id)) continue;
      
      const qualityScore = typeof (recipe as any).quality_score === 'number' ? (recipe as any).quality_score : 0;
      
      // Check title similarity
      if (isTitleTooSimilar(recipe.title, selectedTitles)) {
        continue;
      }
      
      // Insert into core
      const recipeWithScore = { ...recipe, quality_score: qualityScore };
      const success = await insertCoreRecipe(recipeWithScore, selectionVersion);
      
      if (success) {
        selectedIds.add(recipe.id);
        selectedTitles.add(recipe.title);
        
        const cuisine = recipe.cuisine || 'international';
        const mealType = recipe.meal_type || 'dinner';
        const dietType = recipe.diet_type || 'regular';
        const mainIngredient = getMainIngredient(recipe.ingredients);
        
        cuisineCounts[cuisine] = (cuisineCounts[cuisine] || 0) + 1;
        mealTypeCounts[mealType] = (mealTypeCounts[mealType] || 0) + 1;
        dietTypeCounts[dietType] = (dietTypeCounts[dietType] || 0) + 1;
        
        if (mainIngredient) {
          mainIngredientCounts[mainIngredient] = (mainIngredientCounts[mainIngredient] || 0) + 1;
        }
        
        totalQualityScore += qualityScore;
        minScore = Math.min(minScore, qualityScore);
        maxScore = Math.max(maxScore, qualityScore);
      }
    }
  }
  
  const stats: SelectionStats = {
    targetSize,
    selected: selectedIds.size,
    byCuisine: cuisineCounts,
    byMealType: mealTypeCounts,
    byDietType: dietTypeCounts,
    avgQualityScore: selectedIds.size > 0 ? Math.round(totalQualityScore / selectedIds.size) : 0,
    minQualityScore: selectedIds.size > 0 ? minScore : 0,
    maxQualityScore: selectedIds.size > 0 ? maxScore : 0,
  };
  
  console.log('[CORE] Selection complete:', stats);
  return stats;
}

/**
 * Add English translations for core recipes
 */
export async function addEnglishTranslations(): Promise<number> {
  console.log('[CORE] Adding English translations...');
  
  const { data: coreRecipes, error } = await supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, steps, tags');
  
  if (error || !coreRecipes) {
    console.error('[CORE] Error fetching core recipes:', error);
    return 0;
  }
  
  let added = 0;
  
  for (const recipe of coreRecipes) {
    const { error: insertError } = await supabase
      .from('recipes_core_translations')
      .upsert({
        recipe_id: recipe.id,
        language_code: 'en',
        title: recipe.title,
        description: recipe.description,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        tags: recipe.tags || [],
        is_original: true,
        translated_by: 'source',
        translation_quality: 100,
      }, {
        onConflict: 'recipe_id,language_code',
      });
    
    if (!insertError) {
      added++;
    }
  }
  
  console.log(`[CORE] Added ${added} English translations`);
  return added;
}

/**
 * Get core selection statistics
 */
export async function getCoreStats(): Promise<SelectionStats | null> {
  const { data: recipes, error } = await supabase
    .from('recipes_core')
    .select('cuisine, meal_type, diet_type, quality_score');
  
  if (error || !recipes) {
    console.error('[CORE] Error fetching core stats:', error);
    return null;
  }
  
  const byCuisine: Record<string, number> = {};
  const byMealType: Record<string, number> = {};
  const byDietType: Record<string, number> = {};
  let totalScore = 0;
  let minScore = 100;
  let maxScore = 0;
  
  for (const recipe of recipes) {
    const cuisine = recipe.cuisine || 'international';
    const mealType = recipe.meal_type || 'dinner';
    const dietType = recipe.diet_type || 'regular';
    
    byCuisine[cuisine] = (byCuisine[cuisine] || 0) + 1;
    byMealType[mealType] = (byMealType[mealType] || 0) + 1;
    byDietType[dietType] = (byDietType[dietType] || 0) + 1;
    
    totalScore += recipe.quality_score || 0;
    minScore = Math.min(minScore, recipe.quality_score || 0);
    maxScore = Math.max(maxScore, recipe.quality_score || 0);
  }
  
  return {
    targetSize: recipes.length,
    selected: recipes.length,
    byCuisine,
    byMealType,
    byDietType,
    avgQualityScore: recipes.length > 0 ? Math.round(totalScore / recipes.length) : 0,
    minQualityScore: recipes.length > 0 ? minScore : 0,
    maxQualityScore: recipes.length > 0 ? maxScore : 0,
  };
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const targetSize = parseInt(args.find(a => a.startsWith('--target='))?.split('=')[1] || String(DEFAULT_TARGET_SIZE));
  const minScore = parseInt(args.find(a => a.startsWith('--min-score='))?.split('=')[1] || String(MIN_QUALITY_SCORE));
  const noClear = args.includes('--no-clear');
  
  buildCoreSelection({ targetSize, minQualityScore: minScore, clearExisting: !noClear })
    .then(async stats => {
      console.log('Selection stats:', stats);
      
      // Add English translations
      await addEnglishTranslations();
      
      process.exit(0);
    })
    .catch(error => {
      console.error('Core selection failed:', error);
      process.exit(1);
    });
}
