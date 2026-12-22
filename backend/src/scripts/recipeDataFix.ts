/**
 * Recipe Database Fix Script
 * Fixes all issues identified by the audit script
 * 
 * Run: npx tsx src/scripts/recipeDataFix.ts [--dry-run] [--category=<category>]
 * 
 * Categories:
 *   - titles: Fix sentence case, CAPSLOCK, junk titles
 *   - descriptions: Fix empty/junk descriptions
 *   - nutrition: Fix zero/invalid nutrition values
 *   - time: Fix zero/invalid time values
 *   - filters: Fix invalid meal_type, diet_type, inconsistent flags
 *   - instructions: Fix duplicate/short steps
 *   - images: Mark recipes needing unique images
 *   - all: Run all fixes (default)
 * 
 * Options:
 *   --dry-run: Show what would be changed without making changes
 *   --verbose: Show detailed progress
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

dotenv.config();

const supabase: SupabaseClient = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const BATCH_SIZE = 100;
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const VERBOSE = args.includes('--verbose');
const categoryArg = args.find(a => a.startsWith('--category='));
const CATEGORY = categoryArg ? categoryArg.split('=')[1] : 'all';

// ============================================================================
// LOGGING
// ============================================================================

interface FixLog {
  timestamp: string;
  dry_run: boolean;
  fixes: {
    category: string;
    recipe_id: string;
    field: string;
    old_value: any;
    new_value: any;
  }[];
  summary: {
    [category: string]: number;
  };
}

const fixLog: FixLog = {
  timestamp: new Date().toISOString(),
  dry_run: DRY_RUN,
  fixes: [],
  summary: {},
};

function log(message: string): void {
  console.log(message);
}

function logFix(category: string, recipe_id: string, field: string, old_value: any, new_value: any): void {
  fixLog.fixes.push({ category, recipe_id, field, old_value, new_value });
  if (!fixLog.summary[category]) fixLog.summary[category] = 0;
  fixLog.summary[category]++;
  
  if (VERBOSE) {
    log(`  [${category}] ${recipe_id}: ${field} "${String(old_value).substring(0, 30)}" -> "${String(new_value).substring(0, 30)}"`);
  }
}

// ============================================================================
// TITLE FIXES
// ============================================================================

/**
 * Convert title to sentence case:
 * - First word capitalized
 * - Rest lowercase (except proper nouns)
 */
function toSentenceCase(title: string): string {
  if (!title || title.trim().length === 0) return title;
  
  // List of words that should remain capitalized (proper nouns, etc.)
  const properNouns = new Set([
    'italian', 'french', 'mexican', 'chinese', 'japanese', 'indian', 'thai',
    'greek', 'mediterranean', 'american', 'southern', 'cajun', 'asian',
    'african', 'german', 'british', 'irish', 'spanish', 'korean', 'vietnamese',
    'bbq', 'tex-mex', 'indonesian', 'malaysian', 'filipino', 'hawaiian',
    'caribbean', 'cuban', 'brazilian', 'peruvian', 'moroccan', 'ethiopian',
    'turkish', 'lebanese', 'persian', 'russian', 'polish', 'hungarian',
    'swedish', 'danish', 'norwegian', 'finnish', 'dutch', 'belgian',
    'swiss', 'austrian', 'portuguese', 'scottish', 'welsh', 'english',
    // Food-related proper nouns
    'parmesan', 'cheddar', 'mozzarella', 'gruyère', 'gruyere', 'brie',
    'camembert', 'gorgonzola', 'roquefort', 'feta', 'gouda', 'emmental',
    'worcestershire', 'tabasco', 'sriracha', 'dijon', 'béarnaise', 'bearnaise',
    'hollandaise', 'bolognese', 'carbonara', 'alfredo', 'marinara', 'puttanesca',
    'caesar', 'waldorf', 'cobb', 'niçoise', 'nicoise', 'caprese',
    // Roman numerals
    'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
  ]);
  
  const words = title.trim().split(/\s+/);
  
  return words.map((word, index) => {
    const lowerWord = word.toLowerCase();
    
    // First word always capitalized
    if (index === 0) {
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
    
    // Check if it's a proper noun (case-insensitive check)
    if (properNouns.has(lowerWord)) {
      // Special handling for Roman numerals
      if (/^(ii|iii|iv|vi|vii|viii|ix|x)$/i.test(lowerWord)) {
        return lowerWord.toUpperCase();
      }
      // Capitalize first letter for proper nouns
      return lowerWord.charAt(0).toUpperCase() + lowerWord.slice(1);
    }
    
    // Everything else lowercase
    return lowerWord;
  }).join(' ');
}

/**
 * Clean junk from title
 */
function cleanTitle(title: string): string {
  if (!title) return '';
  
  let cleaned = title;
  
  // Remove wiki markers
  cleaned = cleaned.replace(/__NOTOC__/gi, '');
  cleaned = cleaned.replace(/\[Illustration[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/\[http[^\]]*\]/gi, '');
  cleaned = cleaned.replace(/^\|[^|]*\|?/g, '');
  
  // Clean up whitespace
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  // Apply sentence case
  cleaned = toSentenceCase(cleaned);
  
  return cleaned;
}

async function fixTitles(): Promise<void> {
  log('\n📝 Fixing titles...');
  
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const originalTitle = recipe.title || '';
      const cleanedTitle = cleanTitle(originalTitle);
      
      if (cleanedTitle !== originalTitle && cleanedTitle.length > 0) {
        logFix('titles', recipe.id, 'title', originalTitle, cleanedTitle);
        
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update({ title: cleanedTitle })
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} titles`);
}

// ============================================================================
// DESCRIPTION FIXES
// ============================================================================

/**
 * Generate a meaningful description based on recipe metadata
 */
function generateDescription(title: string, cuisine: string | null, mealType: string | null): string {
  const cleanedTitle = title.toLowerCase()
    .replace(/\s+(i{1,3}|iv|v|vi{0,3}|ix|x)$/i, '')
    .replace(/\s+\d+$/, '');
  
  // Detect dish type from title
  const dishTypes: [RegExp, string][] = [
    [/pancake/i, 'Light and fluffy pancakes'],
    [/waffle/i, 'Crispy golden waffles'],
    [/crepe/i, 'Delicate French crêpes'],
    [/soup/i, 'A warming and comforting soup'],
    [/salad/i, 'A fresh and vibrant salad'],
    [/pie/i, 'A delicious homemade pie'],
    [/tart/i, 'An elegant and delicious tart'],
    [/bread/i, 'Freshly baked bread'],
    [/cookie/i, 'Delicious homemade cookies'],
    [/muffin/i, 'Freshly baked muffins'],
    [/brownie/i, 'Rich and fudgy brownies'],
    [/pudding/i, 'A rich and creamy pudding'],
    [/cake/i, 'A delightful cake'],
    [/sauce/i, 'A flavorful sauce'],
    [/stew/i, 'A hearty and satisfying stew'],
    [/casserole/i, 'A comforting baked casserole'],
    [/pasta|penne|spaghetti|linguine|fettuccine/i, 'A satisfying pasta dish'],
    [/rice|risotto|pilaf/i, 'A flavorful rice dish'],
    [/chicken/i, 'Tender and flavorful chicken'],
    [/beef|steak/i, 'Savory and satisfying beef'],
    [/pork|bacon|ham/i, 'Delicious and tender pork'],
    [/fish|salmon|tuna|cod/i, 'Fresh and flavorful fish'],
    [/shrimp|prawn|lobster|crab/i, 'Fresh seafood prepared to perfection'],
    [/curry/i, 'A rich and aromatic curry'],
    [/noodle/i, 'Delicious noodles'],
    [/sandwich/i, 'A satisfying sandwich'],
    [/burger/i, 'A juicy and flavorful burger'],
    [/roast/i, 'A perfectly roasted dish'],
    [/grill/i, 'Perfectly grilled to perfection'],
    [/fried/i, 'Crispy and golden'],
    [/baked/i, 'Freshly baked'],
    [/smoothie/i, 'A refreshing and healthy smoothie'],
    [/drink|beverage/i, 'A refreshing beverage'],
    [/ice cream|gelato/i, 'A creamy frozen treat'],
    [/dip/i, 'A delicious dip'],
    [/appetizer/i, 'A tasty appetizer'],
  ];
  
  let baseDescription = 'A delicious homemade recipe';
  for (const [pattern, desc] of dishTypes) {
    if (pattern.test(cleanedTitle)) {
      baseDescription = desc;
      break;
    }
  }
  
  // Add cuisine context
  const cuisineDescriptions: Record<string, string> = {
    'italian': 'with authentic Italian flavors',
    'french': 'with classic French technique',
    'mexican': 'with vibrant Mexican spices',
    'chinese': 'with traditional Chinese flavors',
    'japanese': 'with delicate Japanese flavors',
    'indian': 'with aromatic Indian spices',
    'thai': 'with bold Thai flavors',
    'greek': 'with Mediterranean flair',
    'mediterranean': 'with Mediterranean ingredients',
    'american': 'with classic American comfort',
    'korean': 'with Korean flavors',
    'vietnamese': 'with fresh Vietnamese ingredients',
    'indonesian': 'with Indonesian spices',
    'middle eastern': 'with Middle Eastern spices',
  };
  
  let cuisineContext = '';
  if (cuisine) {
    const cuisineLower = cuisine.toLowerCase();
    for (const [key, desc] of Object.entries(cuisineDescriptions)) {
      if (cuisineLower.includes(key)) {
        cuisineContext = ' ' + desc;
        break;
      }
    }
  }
  
  // Add meal type context
  let mealContext = '';
  if (mealType) {
    const mealLower = mealType.toLowerCase();
    if (mealLower === 'breakfast') {
      mealContext = ' perfect for starting your day';
    } else if (mealLower === 'lunch') {
      mealContext = ' ideal for a satisfying midday meal';
    } else if (mealLower === 'dinner') {
      mealContext = ' perfect for a memorable dinner';
    } else if (mealLower === 'snack' || mealLower === 'dessert') {
      mealContext = ' to satisfy your cravings';
    }
  }
  
  return `${baseDescription}${cuisineContext}${mealContext}.`;
}

/**
 * Check if description is junk
 */
function isJunkDescription(text: string | null): boolean {
  if (!text || text.trim().length === 0) return true;
  
  const junkPatterns = [
    /^(no illustration|NUMBER\s*\d+|placeholder|test|n\/a|none|null|undefined)/i,
    /^\s*$/,
    /^[0-9\s\-_]+$/,
    /\[Illustration:[^\]]*\]/i,
    /__NOTOC__/i,
    /\[http[^\]]*\]/i,
    /^\|/,
    /^Desserts?\.?$/i,
    /^Breakfast\.?$/i,
    /^Lunch\.?$/i,
    /^Dinner\.?$/i,
    /^Snack\.?$/i,
  ];
  
  return junkPatterns.some(p => p.test(text.trim()));
}

async function fixDescriptions(): Promise<void> {
  log('\n📄 Fixing descriptions...');
  
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, description, cuisine, meal_type')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const originalDesc = recipe.description;
      
      // Check if description needs fixing
      if (!originalDesc || originalDesc.trim().length < 20 || isJunkDescription(originalDesc)) {
        const newDesc = generateDescription(recipe.title, recipe.cuisine, recipe.meal_type);
        
        logFix('descriptions', recipe.id, 'description', originalDesc?.substring(0, 50), newDesc);
        
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update({ description: newDesc })
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} descriptions`);
}

// ============================================================================
// NUTRITION FIXES
// ============================================================================

async function fixNutrition(): Promise<void> {
  log('\n🥗 Fixing nutrition values...');
  
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, calories, protein, carbs, fats, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g, servings, ingredients')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const updates: Record<string, any> = {};
      
      // Check for zero or unrealistic calories_per_100g
      const cal100 = recipe.calories_per_100g;
      if (cal100 === null || cal100 === undefined || cal100 < 1 || cal100 > 900) {
        // Try to calculate from per-serving values
        const servings = Math.max(1, recipe.servings || 4);
        const totalCal = (recipe.calories || 0) * servings;
        const estimatedWeight = servings * 350; // Estimate 350g per serving
        
        if (totalCal > 0 && estimatedWeight > 0) {
          const newCal100 = Math.round((totalCal / estimatedWeight) * 100 * 100) / 100;
          if (newCal100 >= 1 && newCal100 <= 900) {
            updates.calories_per_100g = newCal100;
            logFix('nutrition', recipe.id, 'calories_per_100g', cal100, newCal100);
          }
        } else if (cal100 !== null && (cal100 < 1 || cal100 > 900)) {
          // Set a reasonable default based on dish type
          const defaultCal = 150; // Average for mixed dishes
          updates.calories_per_100g = defaultCal;
          logFix('nutrition', recipe.id, 'calories_per_100g', cal100, defaultCal);
        }
      }
      
      // Fix zero protein/carbs/fats per 100g
      for (const field of ['protein_per_100g', 'carbs_per_100g', 'fats_per_100g']) {
        const value = (recipe as any)[field];
        if (value === 0 || value === null) {
          // Estimate based on per-serving values
          const perServingField = field.replace('_per_100g', '');
          const perServing = (recipe as any)[perServingField] || 0;
          const servings = Math.max(1, recipe.servings || 4);
          const total = perServing * servings;
          const estimatedWeight = servings * 350;
          
          if (total > 0 && estimatedWeight > 0) {
            const newValue = Math.round((total / estimatedWeight) * 100 * 100) / 100;
            updates[field] = newValue;
            logFix('nutrition', recipe.id, field, value, newValue);
          }
        }
      }
      
      if (Object.keys(updates).length > 0) {
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update(updates)
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} recipes with nutrition issues`);
}

// ============================================================================
// TIME FIXES
// ============================================================================

async function fixTime(): Promise<void> {
  log('\n⏱️  Fixing time values...');
  
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, prep_time_minutes, cook_time_minutes, total_time_minutes, steps')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const updates: Record<string, any> = {};
      
      // Fix zero cook_time
      if (recipe.cook_time_minutes === 0 || recipe.cook_time_minutes === null) {
        // Estimate based on number of steps or set a reasonable default
        const steps = Array.isArray(recipe.steps) ? recipe.steps.length : 0;
        const estimatedCookTime = Math.max(10, steps * 5); // At least 10 min, or 5 min per step
        updates.cook_time_minutes = estimatedCookTime;
        logFix('time', recipe.id, 'cook_time_minutes', recipe.cook_time_minutes, estimatedCookTime);
      }
      
      // Fix zero prep_time
      if (recipe.prep_time_minutes === 0 || recipe.prep_time_minutes === null) {
        const estimatedPrepTime = 15; // Default 15 minutes prep
        updates.prep_time_minutes = estimatedPrepTime;
        logFix('time', recipe.id, 'prep_time_minutes', recipe.prep_time_minutes, estimatedPrepTime);
      }
      
      if (Object.keys(updates).length > 0) {
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update(updates)
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} recipes with time issues`);
}

// ============================================================================
// FILTER FIXES
// ============================================================================

async function fixFilters(): Promise<void> {
  log('\n🔍 Fixing filter fields...');
  
  let offset = 0;
  let fixed = 0;
  
  // Valid values
  const validMealTypes = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'];
  const mealTypeMapping: Record<string, string> = {
    'appetizer': 'snack',
    'side': 'dinner',
    'main': 'dinner',
    'brunch': 'breakfast',
    'supper': 'dinner',
  };
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, meal_type, diet_type, is_vegan, is_vegetarian')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const updates: Record<string, any> = {};
      
      // Fix invalid meal_type
      const mealType = recipe.meal_type?.toLowerCase();
      if (mealType && !validMealTypes.includes(mealType)) {
        const mappedType = mealTypeMapping[mealType] || 'dinner'; // Default to dinner
        updates.meal_type = mappedType;
        logFix('filters', recipe.id, 'meal_type', recipe.meal_type, mappedType);
      }
      
      // Fix invalid diet_type (set to null if "regular" or other invalid values)
      const dietType = recipe.diet_type?.toLowerCase();
      if (dietType && ['regular', 'standard', 'normal', 'high-protein', 'low-carb', 'low-fat'].includes(dietType)) {
        updates.diet_type = null;
        logFix('filters', recipe.id, 'diet_type', recipe.diet_type, null);
      }
      
      // Fix inconsistent vegan/vegetarian flags (vegan implies vegetarian)
      if (recipe.is_vegan && !recipe.is_vegetarian) {
        updates.is_vegetarian = true;
        logFix('filters', recipe.id, 'is_vegetarian', false, true);
      }
      
      if (Object.keys(updates).length > 0) {
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update(updates)
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} recipes with filter issues`);
}

// ============================================================================
// INSTRUCTION FIXES
// ============================================================================

async function fixInstructions(): Promise<void> {
  log('\n📋 Fixing instructions...');
  
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, steps')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const steps = recipe.steps;
      if (!steps || !Array.isArray(steps)) continue;
      
      // Extract step texts
      const stepTexts = steps.map((s: any) => {
        if (typeof s === 'string') return s;
        return s.description || s.text || s.instruction || '';
      });
      
      // Remove duplicates while preserving order
      const seen = new Set<string>();
      const uniqueSteps: any[] = [];
      let hasDuplicates = false;
      
      for (let i = 0; i < steps.length; i++) {
        const text = stepTexts[i].toLowerCase().trim();
        if (!seen.has(text) && text.length > 0) {
          seen.add(text);
          uniqueSteps.push(steps[i]);
        } else if (seen.has(text)) {
          hasDuplicates = true;
        }
      }
      
      // Renumber steps if they have number property
      const renumberedSteps = uniqueSteps.map((step, index) => {
        if (typeof step === 'object' && step.number !== undefined) {
          return { ...step, number: index + 1 };
        }
        return step;
      });
      
      if (hasDuplicates) {
        logFix('instructions', recipe.id, 'steps', `${steps.length} steps`, `${renumberedSteps.length} steps (removed duplicates)`);
        
        if (!DRY_RUN) {
          await supabase
            .from('recipes_core')
            .update({ steps: renumberedSteps })
            .eq('id', recipe.id);
        }
        fixed++;
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, fixed ${fixed}...`);
  }
  
  log(`\n   ✅ Fixed ${fixed} recipes with instruction issues`);
}

// ============================================================================
// IMAGE FIXES - Mark recipes needing unique images
// ============================================================================

async function fixImages(): Promise<void> {
  log('\n🖼️  Analyzing image duplicates...');
  
  // First, collect all image URLs and their recipe IDs
  const imageHashes = new Map<string, string[]>();
  let offset = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, image_url')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    for (const recipe of recipes) {
      const url = recipe.image_url;
      if (url) {
        const hash = crypto.createHash('sha256').update(url.trim()).digest('hex');
        if (!imageHashes.has(hash)) {
          imageHashes.set(hash, []);
        }
        imageHashes.get(hash)!.push(recipe.id);
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Scanned ${offset} recipes...`);
  }
  
  // Find duplicates
  const duplicateGroups = Array.from(imageHashes.entries())
    .filter(([, ids]) => ids.length > 1);
  
  log(`\n   Found ${duplicateGroups.length} duplicate image groups`);
  
  // Mark all but the first recipe in each group as needing image review
  let marked = 0;
  
  for (const [hash, recipeIds] of duplicateGroups) {
    // Keep the first one, mark the rest
    const toMark = recipeIds.slice(1);
    
    for (const recipeId of toMark) {
      logFix('images', recipeId, 'image_status', 'duplicate', 'needs_unique_image');
      
      if (!DRY_RUN) {
        await supabase
          .from('recipes_core')
          .update({ 
            image_status: 'needs_unique_image',
            image_match_status: 'pending'
          })
          .eq('id', recipeId);
      }
      marked++;
    }
  }
  
  log(`   ✅ Marked ${marked} recipes as needing unique images`);
}

// ============================================================================
// TRANSLATION FIXES - Update translations to match fixed base data
// ============================================================================

async function fixTranslations(): Promise<void> {
  log('\n🌍 Syncing translations with fixed base data...');
  
  const LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'lt', 'pl', 'ro', 'ru', 'uk'];
  let offset = 0;
  let fixed = 0;
  
  while (true) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, description, cuisine, meal_type')
      .order('id')
      .range(offset, offset + BATCH_SIZE - 1);
    
    if (error || !recipes || recipes.length === 0) break;
    
    // For English translations, sync title and description
    for (const recipe of recipes) {
      // Update English translation to match base
      const { data: enTrans } = await supabase
        .from('recipes_core_translations')
        .select('id, title, description')
        .eq('recipe_id', recipe.id)
        .eq('language_code', 'en')
        .single();
      
      if (enTrans) {
        const updates: Record<string, any> = {};
        
        if (enTrans.title !== recipe.title) {
          updates.title = recipe.title;
        }
        if (enTrans.description !== recipe.description) {
          updates.description = recipe.description;
        }
        
        if (Object.keys(updates).length > 0) {
          logFix('translations', recipe.id, 'en_translation', 'outdated', 'synced');
          
          if (!DRY_RUN) {
            await supabase
              .from('recipes_core_translations')
              .update(updates)
              .eq('id', enTrans.id);
          }
          fixed++;
        }
      }
    }
    
    offset += BATCH_SIZE;
    process.stdout.write(`\r   Processed ${offset} recipes, synced ${fixed}...`);
  }
  
  log(`\n   ✅ Synced ${fixed} English translations`);
}

// ============================================================================
// MAIN
// ============================================================================

async function main(): Promise<void> {
  log('='.repeat(60));
  log('RECIPE DATABASE FIX SCRIPT');
  log('='.repeat(60));
  log(`Mode: ${DRY_RUN ? 'DRY RUN (no changes will be made)' : 'LIVE (changes will be applied)'}`);
  log(`Category: ${CATEGORY}`);
  log(`Started: ${fixLog.timestamp}\n`);
  
  // Skip translations by default as it's slow - run separately with --category=translations
  const categories = CATEGORY === 'all' 
    ? ['titles', 'descriptions', 'nutrition', 'time', 'filters', 'instructions', 'images']
    : [CATEGORY];
  
  for (const category of categories) {
    switch (category) {
      case 'titles':
        await fixTitles();
        break;
      case 'descriptions':
        await fixDescriptions();
        break;
      case 'nutrition':
        await fixNutrition();
        break;
      case 'time':
        await fixTime();
        break;
      case 'filters':
        await fixFilters();
        break;
      case 'instructions':
        await fixInstructions();
        break;
      case 'images':
        await fixImages();
        break;
      case 'translations':
        await fixTranslations();
        break;
      default:
        log(`Unknown category: ${category}`);
    }
  }
  
  // Print summary
  log('\n' + '='.repeat(60));
  log('FIX SUMMARY');
  log('='.repeat(60));
  log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);
  log(`Total fixes: ${fixLog.fixes.length}`);
  log('');
  log('Fixes by category:');
  for (const [category, count] of Object.entries(fixLog.summary)) {
    log(`  ${category}: ${count}`);
  }
  
  // Save log
  const logPath = path.join(process.cwd(), `recipe_fix_log_${DRY_RUN ? 'dryrun_' : ''}${Date.now()}.json`);
  fs.writeFileSync(logPath, JSON.stringify(fixLog, null, 2));
  log(`\n📁 Fix log saved to: ${logPath}`);
  
  if (DRY_RUN) {
    log('\n⚠️  This was a DRY RUN. No changes were made.');
    log('   Run without --dry-run to apply fixes.');
  }
}

main().catch(console.error);
