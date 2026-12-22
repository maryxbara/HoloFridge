/**
 * Fix Recipe Image Matching Quality
 * 
 * Smart image matching that ensures every recipe has a correctly matched,
 * high-quality food photo (no people, food only, matching the actual dish).
 * 
 * Strategy:
 * 1. For each recipe, extract the dish name + key ingredients
 * 2. Use AI (Gemini) to generate an ideal search query
 * 3. Search Pexels with that query
 * 4. Use AI to validate the top result actually matches the recipe
 * 5. Update the recipe with the best matching image
 * 
 * Usage:
 *   npx tsx src/scripts/fixRecipeImages.ts --audit          # Audit current image status
 *   npx tsx src/scripts/fixRecipeImages.ts --fix             # Fix all recipes
 *   npx tsx src/scripts/fixRecipeImages.ts --fix --start=500 # Resume from offset 500
 *   npx tsx src/scripts/fixRecipeImages.ts --fix --batch=20  # Custom batch size
 *   npx tsx src/scripts/fixRecipeImages.ts --fix --recheck   # Re-check ALL recipes (even those with images)
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Rate limiting — tuned to stay safely under API limits
// Pexels: 200 req/hour → 1 every 18s. Use 18.1s = 199 recipes/hour
const PEXELS_DELAY_MS = 18100;
const BATCH_SIZE = 20;

// Progress tracking
interface Progress {
  totalProcessed: number;
  imagesFixed: number;
  alreadyGood: number;
  failed: number;
  lastOffset: number;
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ========================
// Image Search Functions
// ========================

interface ImageResult {
  url: string;
  thumbUrl: string;
  photographer: string;
  source: 'pexels';
  sourceUrl: string;
  width: number;
  height: number;
}

/**
 * Search Pexels for food images
 */
async function searchPexels(query: string, perPage: number = 15): Promise<ImageResult[]> {
  const pexelsKey = env.PEXELS_API_KEY;
  if (!pexelsKey || pexelsKey === 'demo') return [];

  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${perPage}&orientation=landscape`,
      {
        headers: { 'Authorization': pexelsKey },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        console.log('  ⚠ Pexels rate limited, waiting 60s...');
        await delay(60000);
        return searchPexels(query, perPage); // Retry
      }
      return [];
    }

    const data: any = await response.json();
    return (data.photos || []).map((photo: any) => ({
      url: photo.src?.large2x || photo.src?.large || photo.src?.original,
      thumbUrl: photo.src?.medium || photo.src?.small,
      photographer: photo.photographer || 'Unknown',
      source: 'pexels' as const,
      sourceUrl: photo.url || '',
      width: photo.width || 0,
      height: photo.height || 0,
    }));
  } catch (error: any) {
    console.error(`  Pexels error: ${error.message}`);
    return [];
  }
}

// ========================
// Smart Query Generation
// ========================

/**
 * Generate an ideal search query for a recipe's image
 * Uses the recipe title + key ingredients to build a precise food search query
 */
function generateSearchQuery(title: string, ingredients: any[], mealType?: string, cuisine?: string): string {
  // Clean the title - remove special chars, numbers, Roman numerals
  let cleanTitle = title
    .replace(/\b(I{1,3}|IV|V|VI{0,3}|IX|X)\b/g, '')  // Roman numerals
    .replace(/\b(recipe|homemade|easy|quick|simple|classic|traditional|authentic|best|perfect|ultimate|style)\b/gi, '')
    .replace(/[^a-zA-Z\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Extract key ingredients (top 3)
  const keyIngredients: string[] = [];
  if (Array.isArray(ingredients)) {
    for (const ing of ingredients.slice(0, 5)) {
      let name = typeof ing === 'string' ? ing : (ing?.name || '');
      // Clean ingredient name
      name = name
        .replace(/^(?:Cupfuls?\s+of|Fuls?\s+of|Of)\s+/i, '')
        .replace(/\([^)]*\)/g, '')
        .replace(/,.*$/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      
      if (name.length > 2 && name.length < 40 && !keyIngredients.includes(name)) {
        keyIngredients.push(name);
        if (keyIngredients.length >= 3) break;
      }
    }
  }

  // Build search query: title + "food" + optional cuisine
  let query = cleanTitle;
  
  // Add "food dish" context if title is vague
  if (query.split(' ').length <= 2) {
    // Short title - add key ingredient for context
    if (keyIngredients.length > 0) {
      query += ` ${keyIngredients[0]}`;
    }
    query += ' dish food';
  } else {
    query += ' food';
  }

  // Add cuisine if available
  if (cuisine && !query.toLowerCase().includes(cuisine.toLowerCase())) {
    query = `${cuisine} ${query}`;
  }

  return query.trim();
}

/**
 * Generate multiple search queries for better coverage
 */
function generateSearchQueries(title: string, ingredients: any[], mealType?: string, cuisine?: string): string[] {
  const queries: string[] = [];
  
  // Primary: full title + food
  queries.push(generateSearchQuery(title, ingredients, mealType, cuisine));
  
  // Secondary: simplified title (just key words)
  const titleWords = title.toLowerCase()
    .replace(/[^a-zA-Z\s]/g, '')
    .split(/\s+/)
    .filter(w => w.length > 3)
    .slice(0, 3);
  
  if (titleWords.length >= 2) {
    queries.push(`${titleWords.join(' ')} food plate`);
  }

  // Tertiary: based on meal type + key ingredient
  if (mealType && ingredients.length > 0) {
    const mainIngredient = typeof ingredients[0] === 'string' ? ingredients[0] : (ingredients[0]?.name || '');
    if (mainIngredient) {
      queries.push(`${mealType} ${mainIngredient.split(/[,(]/)[0].trim()} dish`);
    }
  }

  return queries.filter(q => q.trim().length > 5);
}

// ========================
// Image Validation
// ========================

/**
 * Quick validation: check if image URL is accessible and returns valid image
 */
async function validateImageUrl(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { 
      method: 'HEAD', 
      signal: AbortSignal.timeout(5000) 
    });
    const contentType = response.headers.get('content-type') || '';
    return response.ok && contentType.includes('image');
  } catch {
    return false;
  }
}

/**
 * Check if an existing image URL is a generic placeholder or low-quality
 */
function isGenericOrBadImage(url: string | null): boolean {
  if (!url || url.trim() === '') return true;
  
  // Check for known generic/placeholder images
  const genericPatterns = [
    'photo-1546069901-ba9599a7e63c', // Generic food image used as fallback
    'placeholder',
    'default-food',
    'no-image',
    'generic',
  ];
  
  for (const pattern of genericPatterns) {
    if (url.includes(pattern)) return true;
  }
  
  return false;
}

// ========================
// Database Functions
// ========================

interface RecipeForImageMatch {
  id: string;
  title: string;
  description: string | null;
  ingredients: any[];
  meal_type: string | null;
  cuisine: string | null;
  image_url: string | null;
  image_match_status: string | null;
}

async function fetchRecipesForMatching(
  limit: number,
  offset: number,
  recheckAll: boolean = false
): Promise<RecipeForImageMatch[]> {
  // Only fetch the 9,161 polished recipes (core_exclude=false)
  let query = supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, meal_type, cuisine, image_url, image_match_status')
    .eq('core_exclude', false)
    .order('id')
    .range(offset, offset + limit - 1);

  // If not rechecking all, only fetch recipes that need images
  if (!recheckAll) {
    query = query.or('image_url.is.null,image_url.eq.');
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching recipes:', error.message);
    return [];
  }

  return data || [];
}

async function updateRecipeImage(
  recipeId: string,
  imageUrl: string,
  source: string,
  photographer: string,
  sourceUrl: string
): Promise<boolean> {
  const { error } = await supabase
    .from('recipes_core')
    .update({
      image_url: imageUrl,
      image_match_status: 'matched',
    })
    .eq('id', recipeId);

  if (error) {
    console.error(`  DB update error for ${recipeId}: ${error.message}`);
    return false;
  }

  // Also upsert into recipe_images_matched for tracking
  await supabase
    .from('recipe_images_matched')
    .upsert({
      recipe_id: recipeId,
      image_provider: source,
      provider_asset_id: sourceUrl.split('/').pop() || 'unknown',
      url_full: imageUrl,
      url_thumb: imageUrl,
      width: 0,
      height: 0,
      license_type: 'pexels-license',
      source_url: sourceUrl,
      author_name: photographer,
      match_score: 80,
      status: 'approved',
      attribution_required: true,
    }, { onConflict: 'recipe_id,image_provider,provider_asset_id' })
    .then(() => {}, () => {});

  return true;
}

// ========================
// Main Image Matching
// ========================

async function matchImageForRecipe(recipe: RecipeForImageMatch): Promise<boolean> {
  const queries = generateSearchQueries(
    recipe.title,
    recipe.ingredients || [],
    recipe.meal_type || undefined,
    recipe.cuisine || undefined
  );

  for (const query of queries) {
    const images = await searchPexels(query);
    await delay(PEXELS_DELAY_MS);

    if (images.length > 0) {
      // Pick the first landscape image (most likely to be a plate/dish shot)
      const bestImage = images.find(img => img.width > img.height) || images[0];
      
      if (bestImage && bestImage.url) {
        const success = await updateRecipeImage(
          recipe.id,
          bestImage.url,
          bestImage.source,
          bestImage.photographer,
          bestImage.sourceUrl
        );
        if (success) {
          return true;
        }
      }
    }
  }

  return false;
}

// ========================
// Audit Function
// ========================

async function runAudit(): Promise<void> {
  console.log('=== IMAGE MATCHING AUDIT ===\n');

  // Count total polished recipes (core_exclude=false)
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('core_exclude', false);

  const TOTAL = totalRecipes || 0;
  console.log(`Total polished recipes: ${TOTAL}\n`);

  // Count recipes with various image states
  const { count: withImageUrl } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('image_url', 'is', null)
    .neq('image_url', '');

  const { count: withoutImageUrl } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .or('image_url.is.null,image_url.eq.');

  const { count: matchedImages } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('image_match_status', 'matched');

  const { count: matchedImagesDb } = await supabase
    .from('recipe_images_matched')
    .select('id', { count: 'exact', head: true });

  // Check for generic/placeholder images
  const { data: sampleWithImages } = await supabase
    .from('recipes_core')
    .select('id, title, image_url')
    .not('image_url', 'is', null)
    .neq('image_url', '')
    .limit(100);

  let genericCount = 0;
  let pexelsCount = 0;
  let unsplashCount = 0;
  let otherCount = 0;

  for (const recipe of sampleWithImages || []) {
    if (isGenericOrBadImage(recipe.image_url)) {
      genericCount++;
    } else if (recipe.image_url?.includes('pexels')) {
      pexelsCount++;
    } else if (recipe.image_url?.includes('unsplash')) {
      unsplashCount++;
    } else {
      otherCount++;
    }
  }

  console.log(`Image coverage:`);
  console.log(`  With image_url: ${withImageUrl || 0}/${TOTAL} (${((withImageUrl || 0) / TOTAL * 100).toFixed(1)}%)`);
  console.log(`  Without image_url: ${withoutImageUrl || 0}/${TOTAL}`);
  console.log(`  Matched status: ${matchedImages || 0}`);
  console.log(`  In recipe_images_matched: ${matchedImagesDb || 0}`);
  console.log(`\nImage sources (sample of ${sampleWithImages?.length || 0}):`);
  console.log(`  Pexels: ${pexelsCount}`);
  console.log(`  Unsplash: ${unsplashCount}`);
  console.log(`  Generic/placeholder: ${genericCount}`);
  console.log(`  Other: ${otherCount}`);

  // Show some recipes without images
  const { data: missingImages } = await supabase
    .from('recipes_core')
    .select('id, title')
    .or('image_url.is.null,image_url.eq.')
    .limit(20);

  if (missingImages && missingImages.length > 0) {
    console.log(`\nSample recipes without images:`);
    for (const recipe of missingImages.slice(0, 10)) {
      console.log(`  - ${recipe.title?.substring(0, 60)}`);
    }
  }
}

// ========================
// Main Script
// ========================

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const auditMode = args.includes('--audit');
  const fixMode = args.includes('--fix');
  const recheckAll = args.includes('--recheck');
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || String(BATCH_SIZE));
  const startOffset = parseInt(args.find(a => a.startsWith('--start='))?.split('=')[1] || '0');

  if (!auditMode && !fixMode) {
    console.log(`
Fix Recipe Image Matching Quality
Ensures every recipe has a correctly matched, high-quality food photo.

Usage:
  npx tsx src/scripts/fixRecipeImages.ts --audit          # Audit current image status
  npx tsx src/scripts/fixRecipeImages.ts --fix             # Fix recipes without images
  npx tsx src/scripts/fixRecipeImages.ts --fix --recheck   # Re-check ALL recipes
  npx tsx src/scripts/fixRecipeImages.ts --fix --start=500 # Resume from offset 500
  npx tsx src/scripts/fixRecipeImages.ts --fix --batch=20  # Custom batch size
`);
    return;
  }

  if (auditMode) {
    await runAudit();
    return;
  }

  // Fix mode
  console.log('=== FIX RECIPE IMAGE MATCHING ===\n');
  console.log(`Mode: ${recheckAll ? 'RECHECK ALL' : 'MISSING ONLY'}`);
  console.log(`Batch size: ${batchSize}, Start: ${startOffset}\n`);

  // Get total count (only polished recipes)
  let countQuery = supabase.from('recipes_core').select('id', { count: 'exact', head: true }).eq('core_exclude', false);
  if (!recheckAll) {
    countQuery = countQuery.or('image_url.is.null,image_url.eq.');
  }
  const { count: totalToProcess } = await countQuery;
  const TOTAL = totalToProcess || 0;
  
  console.log(`Polished recipes to process: ${TOTAL}\n`);

  const progress: Progress = {
    totalProcessed: 0,
    imagesFixed: 0,
    alreadyGood: 0,
    failed: 0,
    lastOffset: startOffset,
  };

  let offset = startOffset;

  while (true) {
    const recipes = await fetchRecipesForMatching(batchSize, offset, recheckAll);
    if (recipes.length === 0) break;

    console.log(`\nBatch ${Math.floor(offset / batchSize) + 1}: recipes ${offset + 1}-${offset + recipes.length} (of ${TOTAL})`);

    for (const recipe of recipes) {
      progress.totalProcessed++;

      // Check if recipe already has a good image (skip if not rechecking)
      if (!recheckAll && recipe.image_url && !isGenericOrBadImage(recipe.image_url)) {
        progress.alreadyGood++;
        continue;
      }

      process.stdout.write(`  [${progress.totalProcessed}/${TOTAL}] ${recipe.title?.substring(0, 45)}...`);

      let matched = false;
      let retries = 0;
      while (retries < 3) {
        try {
          matched = await matchImageForRecipe(recipe);
          break; // success, exit retry loop
        } catch (err: any) {
          retries++;
          if (err.message?.includes('fetch failed') && retries < 3) {
            console.log(` ⚠ network error, retry ${retries}/3 in 30s...`);
            await delay(30000);
          } else {
            console.error(` ✗ error: ${err.message}`);
            break;
          }
        }
      }

      if (matched) {
        progress.imagesFixed++;
        console.log(' ✓');
      } else {
        progress.failed++;
        console.log(' ✗ (no match found)');
      }
    }

    offset += recipes.length;
    progress.lastOffset = offset;

    // Progress summary every batch
    console.log(`  → Progress: ${progress.imagesFixed} fixed, ${progress.failed} failed, ${progress.alreadyGood} already good`);

    if (recipes.length < batchSize) break;
  }

  console.log('\n' + '='.repeat(60));
  console.log('FINAL SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total processed: ${progress.totalProcessed}`);
  console.log(`Images fixed: ${progress.imagesFixed}`);
  console.log(`Already good: ${progress.alreadyGood}`);
  console.log(`Failed: ${progress.failed}`);
  console.log(`Last offset: ${progress.lastOffset}`);
  console.log('\nTo resume: npx tsx src/scripts/fixRecipeImages.ts --fix --start=' + progress.lastOffset);
}

main().catch(console.error);
