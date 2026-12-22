/**
 * Recipe Quality Scoring Service
 * 
 * Computes quality scores (0-100) for recipes based on weighted factors:
 * - Completeness: ingredients >= 5, steps >= 4, has times (+20)
 * - Clarity: actionable verbs, reasonable step length (+15)
 * - Alignment: ingredient-step coverage (+15)
 * - Practicality: sane times, common ingredients (+15)
 * - Nutrition: plausibility checks (+10)
 * - Diversity: variety bonus (+10)
 * - Source: reliability score (+5)
 * - Penalties: missing measurements, walls of text (-X)
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Scoring weights
const WEIGHTS = {
  completeness: 20,
  clarity: 15,
  alignment: 15,
  practicality: 15,
  nutrition: 10,
  diversity: 10,
  source: 5,
};

// Auto-reject thresholds
const REJECT_THRESHOLDS = {
  minIngredients: 2,
  minSteps: 2,
  minStepLength: 10,
  maxStepLength: 1000,
  minTotalTime: 1,
  maxTotalTime: 480, // 8 hours
};

// Common cooking verbs for clarity scoring
const COOKING_VERBS = [
  'add', 'bake', 'beat', 'blend', 'boil', 'broil', 'brown', 'brush',
  'chop', 'combine', 'cook', 'cool', 'cover', 'cut', 'dice', 'drain',
  'fold', 'fry', 'grate', 'grill', 'heat', 'knead', 'layer', 'let',
  'marinate', 'melt', 'mix', 'peel', 'place', 'pour', 'preheat', 'press',
  'reduce', 'refrigerate', 'remove', 'rinse', 'roast', 'roll', 'saute',
  'season', 'serve', 'set', 'simmer', 'slice', 'spread', 'sprinkle',
  'steam', 'stir', 'strain', 'toss', 'transfer', 'turn', 'whisk', 'wrap',
];

// Common ingredients for practicality scoring
const COMMON_INGREDIENTS = [
  'salt', 'pepper', 'oil', 'butter', 'flour', 'sugar', 'egg', 'milk',
  'onion', 'garlic', 'tomato', 'chicken', 'beef', 'rice', 'pasta',
  'cheese', 'cream', 'water', 'lemon', 'olive oil', 'vegetable oil',
  'baking powder', 'baking soda', 'vanilla', 'cinnamon', 'paprika',
];

// Source reliability scores
const SOURCE_SCORES: Record<string, number> = {
  'wikibooks': 4,
  'gutenberg': 5,
  'foodista': 3,
  'usda': 5,
};

// Types
interface QualityScore {
  totalScore: number;
  completenessScore: number;
  clarityScore: number;
  alignmentScore: number;
  practicalityScore: number;
  nutritionScore: number;
  diversityScore: number;
  sourceScore: number;
  penaltyScore: number;
  isValid: boolean;
  autoRejected: boolean;
  rejectionReasons: string[];
  flags: {
    hasIngredients: boolean;
    hasSteps: boolean;
    hasTimes: boolean;
    hasServings: boolean;
    hasNutrition: boolean;
    isComplete: boolean;
    isClear: boolean;
    isPractical: boolean;
  };
}

/**
 * Calculate completeness score (0-20)
 */
function calculateCompletenessScore(recipe: any): { score: number; flags: any } {
  let score = 0;
  const flags = {
    hasIngredients: false,
    hasSteps: false,
    hasTimes: false,
    hasServings: false,
    hasNutrition: false,
  };
  
  const ingredients = recipe.ingredients || [];
  const steps = recipe.steps || [];
  
  // Ingredients (0-6 points)
  if (ingredients.length >= 2) {
    flags.hasIngredients = true;
    if (ingredients.length >= 5) score += 6;
    else if (ingredients.length >= 3) score += 4;
    else score += 2;
  }
  
  // Steps (0-6 points)
  if (steps.length >= 2) {
    flags.hasSteps = true;
    if (steps.length >= 4) score += 6;
    else if (steps.length >= 3) score += 4;
    else score += 2;
  }
  
  // Times (0-4 points)
  if (recipe.prep_time_minutes || recipe.cook_time_minutes || recipe.total_time_minutes) {
    flags.hasTimes = true;
    score += 4;
  }
  
  // Servings (0-2 points)
  if (recipe.servings && recipe.servings > 0) {
    flags.hasServings = true;
    score += 2;
  }
  
  // Nutrition (0-2 points)
  if (recipe.calories || recipe.protein || recipe.carbs || recipe.fats) {
    flags.hasNutrition = true;
    score += 2;
  }
  
  return { score: Math.min(score, WEIGHTS.completeness), flags };
}

/**
 * Calculate clarity score (0-15)
 */
function calculateClarityScore(recipe: any): number {
  let score = 0;
  const steps = recipe.steps || [];
  
  if (steps.length === 0) return 0;
  
  let actionableSteps = 0;
  let reasonableLengthSteps = 0;
  let totalStepLength = 0;
  
  for (const step of steps) {
    const description = (step.description || '').toLowerCase();
    totalStepLength += description.length;
    
    // Check for cooking verbs
    const hasVerb = COOKING_VERBS.some(verb => description.includes(verb));
    if (hasVerb) actionableSteps++;
    
    // Check step length (reasonable: 20-300 chars)
    if (description.length >= 20 && description.length <= 300) {
      reasonableLengthSteps++;
    }
  }
  
  // Actionable verbs (0-8 points)
  const actionableRatio = actionableSteps / steps.length;
  score += Math.round(actionableRatio * 8);
  
  // Reasonable length (0-5 points)
  const lengthRatio = reasonableLengthSteps / steps.length;
  score += Math.round(lengthRatio * 5);
  
  // Penalty for very short or very long average step length
  const avgLength = totalStepLength / steps.length;
  if (avgLength < 15 || avgLength > 500) {
    score -= 2;
  }
  
  // Bonus for having specific measurements/times in steps
  const stepsText = steps.map((s: any) => s.description || '').join(' ');
  if (/\d+\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)/i.test(stepsText)) {
    score += 2;
  }
  if (/\d+\s*(degrees?|°|fahrenheit|celsius)/i.test(stepsText)) {
    score += 1;
  }
  
  return Math.max(0, Math.min(score, WEIGHTS.clarity));
}

/**
 * Calculate ingredient-step alignment score (0-15)
 */
function calculateAlignmentScore(recipe: any): number {
  const ingredients = recipe.ingredients || [];
  const steps = recipe.steps || [];
  
  if (ingredients.length === 0 || steps.length === 0) return 0;
  
  const stepsText = steps.map((s: any) => (s.description || '').toLowerCase()).join(' ');
  
  let mentionedCount = 0;
  for (const ingredient of ingredients) {
    const name = (ingredient.canonical_name || ingredient.name || '').toLowerCase();
    if (name.length >= 3 && stepsText.includes(name)) {
      mentionedCount++;
    }
  }
  
  // Calculate coverage ratio
  const coverageRatio = mentionedCount / ingredients.length;
  
  // Score based on coverage
  if (coverageRatio >= 0.8) return WEIGHTS.alignment;
  if (coverageRatio >= 0.6) return Math.round(WEIGHTS.alignment * 0.8);
  if (coverageRatio >= 0.4) return Math.round(WEIGHTS.alignment * 0.6);
  if (coverageRatio >= 0.2) return Math.round(WEIGHTS.alignment * 0.4);
  
  return Math.round(WEIGHTS.alignment * 0.2);
}

/**
 * Calculate practicality score (0-15)
 */
function calculatePracticalityScore(recipe: any): number {
  let score = 0;
  const ingredients = recipe.ingredients || [];
  
  // Time sanity (0-5 points)
  const totalTime = recipe.total_time_minutes || 
    ((recipe.prep_time_minutes || 0) + (recipe.cook_time_minutes || 0));
  
  if (totalTime > 0) {
    if (totalTime >= 10 && totalTime <= 120) {
      score += 5; // Ideal time range
    } else if (totalTime >= 5 && totalTime <= 180) {
      score += 3;
    } else if (totalTime > 0 && totalTime <= 480) {
      score += 1;
    }
  }
  
  // Common ingredients (0-5 points)
  let commonCount = 0;
  for (const ingredient of ingredients) {
    const name = (ingredient.canonical_name || ingredient.name || '').toLowerCase();
    if (COMMON_INGREDIENTS.some(common => name.includes(common))) {
      commonCount++;
    }
  }
  
  const commonRatio = ingredients.length > 0 ? commonCount / ingredients.length : 0;
  score += Math.round(commonRatio * 5);
  
  // Ingredient count sanity (0-3 points)
  if (ingredients.length >= 4 && ingredients.length <= 15) {
    score += 3;
  } else if (ingredients.length >= 3 && ingredients.length <= 20) {
    score += 2;
  } else if (ingredients.length >= 2) {
    score += 1;
  }
  
  // Servings sanity (0-2 points)
  if (recipe.servings && recipe.servings >= 1 && recipe.servings <= 12) {
    score += 2;
  }
  
  return Math.min(score, WEIGHTS.practicality);
}

/**
 * Calculate nutrition plausibility score (0-10)
 */
function calculateNutritionScore(recipe: any): number {
  let score = 0;
  
  // Check if nutrition data exists
  if (!recipe.calories && !recipe.protein && !recipe.carbs && !recipe.fats) {
    return 0;
  }
  
  // Calories sanity (0-4 points)
  if (recipe.calories) {
    if (recipe.calories >= 100 && recipe.calories <= 1500) {
      score += 4;
    } else if (recipe.calories >= 50 && recipe.calories <= 2000) {
      score += 2;
    }
  }
  
  // Macros sanity (0-3 points each, max 6)
  let macroScore = 0;
  
  if (recipe.protein && recipe.protein >= 0 && recipe.protein <= 100) {
    macroScore += 2;
  }
  if (recipe.carbs && recipe.carbs >= 0 && recipe.carbs <= 200) {
    macroScore += 2;
  }
  if (recipe.fats && recipe.fats >= 0 && recipe.fats <= 100) {
    macroScore += 2;
  }
  
  score += Math.min(macroScore, 6);
  
  return Math.min(score, WEIGHTS.nutrition);
}

/**
 * Calculate diversity score (0-10)
 * Rewards recipes that add variety to the collection
 */
async function calculateDiversityScore(recipe: any): Promise<number> {
  let score = WEIGHTS.diversity; // Start with full score
  
  // Check cuisine distribution
  if (recipe.cuisine) {
    const { count: cuisineCount } = await supabase
      .from('recipes_raw')
      .select('id', { count: 'exact', head: true })
      .eq('cuisine', recipe.cuisine)
      .eq('import_status', 'validated');
    
    // Penalize over-represented cuisines
    if (cuisineCount && cuisineCount > 100) {
      score -= 3;
    } else if (cuisineCount && cuisineCount > 50) {
      score -= 1;
    }
  }
  
  // Check meal type distribution
  if (recipe.meal_type) {
    const { count: mealCount } = await supabase
      .from('recipes_raw')
      .select('id', { count: 'exact', head: true })
      .eq('meal_type', recipe.meal_type)
      .eq('import_status', 'validated');
    
    // Penalize over-represented meal types
    if (mealCount && mealCount > 200) {
      score -= 2;
    }
  }
  
  return Math.max(0, score);
}

/**
 * Calculate source reliability score (0-5)
 */
function calculateSourceScore(recipe: any): number {
  const sourceName = recipe.source_name || '';
  return SOURCE_SCORES[sourceName] || 2;
}

/**
 * Calculate penalty score (negative)
 */
function calculatePenaltyScore(recipe: any): { score: number; reasons: string[] } {
  let penalty = 0;
  const reasons: string[] = [];
  const ingredients = recipe.ingredients || [];
  const steps = recipe.steps || [];
  
  // Missing measurements in ingredients
  const ingredientsWithMeasurements = ingredients.filter((i: any) => 
    i.quantity !== null || i.unit !== null
  );
  const measurementRatio = ingredients.length > 0 
    ? ingredientsWithMeasurements.length / ingredients.length 
    : 0;
  
  if (measurementRatio < 0.3) {
    penalty += 5;
    reasons.push('Most ingredients missing measurements');
  } else if (measurementRatio < 0.5) {
    penalty += 2;
    reasons.push('Many ingredients missing measurements');
  }
  
  // Wall of text in steps
  const longSteps = steps.filter((s: any) => (s.description || '').length > 500);
  if (longSteps.length > 0) {
    penalty += longSteps.length * 2;
    reasons.push('Steps contain walls of text');
  }
  
  // Very short steps (likely incomplete)
  const shortSteps = steps.filter((s: any) => (s.description || '').length < 15);
  if (shortSteps.length > steps.length * 0.3) {
    penalty += 3;
    reasons.push('Many steps are too short');
  }
  
  // Repetitive steps
  const stepTexts = steps.map((s: any) => (s.description || '').toLowerCase().substring(0, 50));
  const uniqueSteps = new Set(stepTexts);
  if (uniqueSteps.size < steps.length * 0.7) {
    penalty += 3;
    reasons.push('Repetitive steps detected');
  }
  
  // Vague instructions
  const vaguePatterns = ['cook until done', 'season to taste', 'add as needed'];
  const vagueCount = steps.filter((s: any) => 
    vaguePatterns.some(p => (s.description || '').toLowerCase().includes(p))
  ).length;
  
  if (vagueCount > steps.length * 0.5) {
    penalty += 4;
    reasons.push('Too many vague instructions');
  }
  
  return { score: -penalty, reasons };
}

/**
 * Check auto-reject criteria
 */
function checkAutoReject(recipe: any): { rejected: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const ingredients = recipe.ingredients || [];
  const steps = recipe.steps || [];
  
  // Missing essential fields
  if (ingredients.length < REJECT_THRESHOLDS.minIngredients) {
    reasons.push(`Too few ingredients (${ingredients.length} < ${REJECT_THRESHOLDS.minIngredients})`);
  }
  
  if (steps.length < REJECT_THRESHOLDS.minSteps) {
    reasons.push(`Too few steps (${steps.length} < ${REJECT_THRESHOLDS.minSteps})`);
  }
  
  // Check for empty/invalid title
  if (!recipe.title || recipe.title.length < 3) {
    reasons.push('Missing or invalid title');
  }
  
  // Check for unrealistic times
  const totalTime = recipe.total_time_minutes || 
    ((recipe.prep_time_minutes || 0) + (recipe.cook_time_minutes || 0));
  
  if (totalTime > REJECT_THRESHOLDS.maxTotalTime) {
    reasons.push(`Unrealistic total time (${totalTime} > ${REJECT_THRESHOLDS.maxTotalTime} minutes)`);
  }
  
  // Check for servings = 0
  if (recipe.servings === 0) {
    reasons.push('Servings is 0');
  }
  
  // Check step quality
  const validSteps = steps.filter((s: any) => {
    const desc = s.description || '';
    return desc.length >= REJECT_THRESHOLDS.minStepLength && 
           desc.length <= REJECT_THRESHOLDS.maxStepLength;
  });
  
  if (validSteps.length < REJECT_THRESHOLDS.minSteps) {
    reasons.push('Not enough valid steps');
  }
  
  return { rejected: reasons.length > 0, reasons };
}

/**
 * Score a single recipe
 */
export async function scoreRecipe(recipeId: string): Promise<QualityScore | null> {
  // Fetch recipe
  const { data: recipe, error: fetchError } = await supabase
    .from('recipes_raw')
    .select('*')
    .eq('id', recipeId)
    .single();
  
  if (fetchError || !recipe) {
    console.error(`[QUALITY] Failed to fetch recipe ${recipeId}:`, fetchError);
    return null;
  }
  
  // Check auto-reject
  const rejectCheck = checkAutoReject(recipe);
  
  // Calculate scores
  const { score: completenessScore, flags } = calculateCompletenessScore(recipe);
  const clarityScore = calculateClarityScore(recipe);
  const alignmentScore = calculateAlignmentScore(recipe);
  const practicalityScore = calculatePracticalityScore(recipe);
  const nutritionScore = calculateNutritionScore(recipe);
  const diversityScore = await calculateDiversityScore(recipe);
  const sourceScore = calculateSourceScore(recipe);
  const { score: penaltyScore, reasons: penaltyReasons } = calculatePenaltyScore(recipe);
  
  // Calculate total score
  let totalScore = 
    completenessScore + 
    clarityScore + 
    alignmentScore + 
    practicalityScore + 
    nutritionScore + 
    diversityScore + 
    sourceScore + 
    penaltyScore;
  
  // Clamp to 0-100
  totalScore = Math.max(0, Math.min(100, totalScore));
  
  // Determine validity
  const isValid = !rejectCheck.rejected && totalScore >= 30;
  
  const result: QualityScore = {
    totalScore,
    completenessScore,
    clarityScore,
    alignmentScore,
    practicalityScore,
    nutritionScore,
    diversityScore,
    sourceScore,
    penaltyScore,
    isValid,
    autoRejected: rejectCheck.rejected,
    rejectionReasons: [...rejectCheck.reasons, ...penaltyReasons],
    flags: {
      ...flags,
      isComplete: completenessScore >= WEIGHTS.completeness * 0.7,
      isClear: clarityScore >= WEIGHTS.clarity * 0.7,
      isPractical: practicalityScore >= WEIGHTS.practicality * 0.7,
    },
  };
  
  // Save to database
  try {
    const { error: upsertError } = await supabase
      .from('recipe_quality')
      .upsert({
        recipe_id: recipeId,
        quality_score: result.totalScore,
        completeness_score: result.completenessScore,
        clarity_score: result.clarityScore,
        alignment_score: result.alignmentScore,
        practicality_score: result.practicalityScore,
        nutrition_score: result.nutritionScore,
        diversity_score: result.diversityScore,
        source_score: result.sourceScore,
        penalty_score: result.penaltyScore,
        has_ingredients: result.flags.hasIngredients,
        has_steps: result.flags.hasSteps,
        has_times: result.flags.hasTimes,
        has_servings: result.flags.hasServings,
        has_nutrition: result.flags.hasNutrition,
        is_complete: result.flags.isComplete,
        is_clear: result.flags.isClear,
        is_practical: result.flags.isPractical,
        is_valid: result.isValid,
        auto_rejected: result.autoRejected,
        rejection_reasons: result.rejectionReasons,
        scored_at: new Date().toISOString(),
      }, {
        onConflict: 'recipe_id',
      });
    
    if (upsertError) {
      console.error(`[QUALITY] Failed to save score for ${recipeId}:`, upsertError);
    }
    
    // Update recipe status
    const newStatus = result.autoRejected ? 'rejected' : 'validated';
    await supabase
      .from('recipes_raw')
      .update({
        import_status: newStatus,
        rejection_reason: result.autoRejected ? result.rejectionReasons.join('; ') : null,
      })
      .eq('id', recipeId);
    
  } catch (error) {
    console.error(`[QUALITY] Error saving score for ${recipeId}:`, error);
  }
  
  return result;
}

/**
 * Score all normalized recipes
 */
export async function scoreAllRecipes(options: { batchSize?: number } = {}): Promise<{
  scored: number;
  validated: number;
  rejected: number;
  errors: number;
}> {
  const { batchSize = 100 } = options;
  
  console.log('[QUALITY] Starting quality scoring...');
  
  const stats = { scored: 0, validated: 0, rejected: 0, errors: 0 };
  let offset = 0;
  
  while (true) {
    // Fetch batch of normalized recipes
    const { data: recipes, error } = await supabase
      .from('recipes_raw')
      .select('id')
      .eq('import_status', 'normalized')
      .range(offset, offset + batchSize - 1);
    
    if (error) {
      console.error('[QUALITY] Error fetching recipes:', error);
      break;
    }
    
    if (!recipes || recipes.length === 0) {
      break;
    }
    
    // Score each recipe
    for (const recipe of recipes) {
      const result = await scoreRecipe(recipe.id);
      
      if (result) {
        stats.scored++;
        if (result.isValid) {
          stats.validated++;
        } else {
          stats.rejected++;
        }
      } else {
        stats.errors++;
      }
    }
    
    offset += batchSize;
    console.log(`[QUALITY] Progress: ${stats.scored} scored (${stats.validated} valid, ${stats.rejected} rejected)`);
  }
  
  console.log(`[QUALITY] Complete: ${stats.scored} scored, ${stats.validated} validated, ${stats.rejected} rejected, ${stats.errors} errors`);
  return stats;
}

/**
 * Get quality statistics
 */
export async function getQualityStats(): Promise<{
  totalScored: number;
  avgScore: number;
  scoreDistribution: Record<string, number>;
  topScores: Array<{ id: string; title: string; score: number }>;
}> {
  // Get average score
  const { data: avgData } = await supabase
    .from('recipe_quality')
    .select('quality_score');
  
  const scores = avgData?.map(r => r.quality_score) || [];
  const avgScore = scores.length > 0 
    ? scores.reduce((a, b) => a + b, 0) / scores.length 
    : 0;
  
  // Get score distribution
  const scoreDistribution: Record<string, number> = {
    '0-20': 0,
    '21-40': 0,
    '41-60': 0,
    '61-80': 0,
    '81-100': 0,
  };
  
  for (const score of scores) {
    if (score <= 20) scoreDistribution['0-20']++;
    else if (score <= 40) scoreDistribution['21-40']++;
    else if (score <= 60) scoreDistribution['41-60']++;
    else if (score <= 80) scoreDistribution['61-80']++;
    else scoreDistribution['81-100']++;
  }
  
  // Get top scores
  const { data: topData } = await supabase
    .from('recipe_quality')
    .select('recipe_id, quality_score, recipes_raw!inner(title)')
    .order('quality_score', { ascending: false })
    .limit(10);
  
  const topScores = (topData || []).map((r: any) => ({
    id: r.recipe_id,
    title: r.recipes_raw?.title || 'Unknown',
    score: r.quality_score,
  }));
  
  return {
    totalScored: scores.length,
    avgScore: Math.round(avgScore * 10) / 10,
    scoreDistribution,
    topScores,
  };
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || '100');
  
  scoreAllRecipes({ batchSize })
    .then(stats => {
      console.log('Final stats:', stats);
      process.exit(0);
    })
    .catch(error => {
      console.error('Scoring failed:', error);
      process.exit(1);
    });
}
