/**
 * Quick diagnostic: Check image_url state across all active recipes.
 * Identifies: missing URLs, non-HTTP URLs, broken patterns, non-food photos.
 */
import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function main() {
  // Fetch all active recipes
  const allRecipes: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, image_url, calories, protein, carbs, fats, servings, ingredients, meal_type, diet_type, cuisine')
      .eq('core_exclude', false)
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += 1000;
  }

  console.log(`\n=== IMAGE DIAGNOSTICS (${allRecipes.length} active recipes) ===\n`);

  // Check image URLs
  let noUrl = 0;
  let emptyUrl = 0;
  let nonHttp = 0;
  let validUrls = 0;
  const missingImageRecipes: any[] = [];
  const nonHttpRecipes: any[] = [];

  for (const r of allRecipes) {
    if (!r.image_url) {
      noUrl++;
      missingImageRecipes.push(r);
    } else if (r.image_url.trim() === '') {
      emptyUrl++;
      missingImageRecipes.push(r);
    } else if (!r.image_url.startsWith('http')) {
      nonHttp++;
      nonHttpRecipes.push(r);
    } else {
      validUrls++;
    }
  }

  console.log(`  Valid HTTP URLs: ${validUrls}`);
  console.log(`  Null/undefined URL: ${noUrl}`);
  console.log(`  Empty string URL: ${emptyUrl}`);
  console.log(`  Non-HTTP URL: ${nonHttp}`);

  if (missingImageRecipes.length > 0) {
    console.log(`\n  📸 Recipes with NO image (first 10):`);
    for (const r of missingImageRecipes.slice(0, 10)) {
      console.log(`    - "${r.title}" (${r.id}) image_url=${JSON.stringify(r.image_url)}`);
    }
  }

  if (nonHttpRecipes.length > 0) {
    console.log(`\n  ⚠️ Recipes with non-HTTP image URLs (first 10):`);
    for (const r of nonHttpRecipes.slice(0, 10)) {
      console.log(`    - "${r.title}" (${r.id}) image_url=${r.image_url.substring(0, 80)}`);
    }
  }

  // Check for duplicate URLs
  const urlCounts = new Map<string, number>();
  for (const r of allRecipes) {
    if (r.image_url) urlCounts.set(r.image_url, (urlCounts.get(r.image_url) || 0) + 1);
  }
  let duplicated = 0;
  for (const [, count] of urlCounts) {
    if (count > 1) duplicated += count;
  }
  console.log(`\n  Unique URLs: ${urlCounts.size}`);
  console.log(`  Recipes sharing duplicate URLs: ${duplicated}`);

  // Check specific recipes from screenshots (Ukrainian titles)
  console.log(`\n=== SPECIFIC RECIPES FROM SCREENSHOTS ===\n`);
  
  // Search for mushroom soup, cassoulet, vichyssoise, stuffed tomatoes
  const searchTerms = ['mushroom soup', 'cassoulet', 'vichyssoise', 'stuffed tomato'];
  for (const term of searchTerms) {
    const matches = allRecipes.filter(r => r.title.toLowerCase().includes(term));
    for (const r of matches.slice(0, 2)) {
      console.log(`  "${r.title}" (${r.id})`);
      console.log(`    image_url: ${r.image_url ? r.image_url.substring(0, 100) : 'NULL'}`);
      console.log(`    calories: ${r.calories}, protein: ${r.protein}g, carbs: ${r.carbs}g, fats: ${r.fats}g`);
      console.log(`    servings: ${r.servings}, meal_type: ${r.meal_type}`);
      console.log('');
    }
  }

  // NUTRITION CHECK
  console.log(`\n=== NUTRITION DIAGNOSTICS ===\n`);
  let zeroCalories = 0;
  let extremeCalories = 0;
  let noNutrition = 0;
  let reasonableNutrition = 0;
  
  for (const r of allRecipes) {
    const cal = r.calories || 0;
    const prot = r.protein || 0;
    const carb = r.carbs || 0;
    const fat = r.fats || 0;
    
    if (cal === 0 && prot === 0 && carb === 0 && fat === 0) {
      noNutrition++;
    } else if (cal > 5000) {
      extremeCalories++;
    } else if (cal === 0 && (prot > 0 || carb > 0 || fat > 0)) {
      zeroCalories++;
    } else {
      reasonableNutrition++;
    }
  }
  
  console.log(`  Reasonable nutrition: ${reasonableNutrition}`);
  console.log(`  No nutrition data: ${noNutrition}`);
  console.log(`  Zero calories but has macros: ${zeroCalories}`);
  console.log(`  Extreme calories (>5000): ${extremeCalories}`);

  // Sample some recipes with suspicious nutrition
  const suspiciousNutrition = allRecipes.filter(r => {
    const cal = r.calories || 0;
    const prot = r.protein || 0;
    const carb = r.carbs || 0;
    const fat = r.fats || 0;
    // Check if calories don't match macros (cal should be ~4*prot + 4*carb + 9*fat)
    if (cal > 0 && prot + carb + fat > 0) {
      const calculated = 4 * prot + 4 * carb + 9 * fat;
      const ratio = cal / calculated;
      return ratio < 0.3 || ratio > 3; // More than 3x off
    }
    return false;
  });

  console.log(`  Calories vs macros mismatch (>3x off): ${suspiciousNutrition.length}`);
  if (suspiciousNutrition.length > 0) {
    console.log(`\n  Suspicious recipes (first 5):`);
    for (const r of suspiciousNutrition.slice(0, 5)) {
      const calculated = 4 * (r.protein || 0) + 4 * (r.carbs || 0) + 9 * (r.fats || 0);
      console.log(`    - "${r.title}": ${r.calories} kcal stated vs ${calculated} kcal from macros (P:${r.protein}g C:${r.carbs}g F:${r.fats}g)`);
    }
  }

  // Check how many recipes the recipe library endpoint would return
  console.log(`\n=== RECIPE COUNT CHECK ===\n`);
  console.log(`  Active recipes (core_exclude=false): ${allRecipes.length}`);
  
  // Check if there are recipes with quality_score or tier filtering
  const { count: totalCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const { count: excludedCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('core_exclude', true);
    
  console.log(`  Total recipes in DB: ${totalCount}`);
  console.log(`  Excluded (core_exclude=true): ${excludedCount}`);
  console.log(`  Active: ${(totalCount || 0) - (excludedCount || 0)}`);

  // Quick HTTP check on a few URLs
  console.log(`\n=== URL ACCESSIBILITY CHECK ===\n`);
  const sampleRecipes = allRecipes.filter(r => r.image_url?.startsWith('http')).slice(0, 10);
  for (const r of sampleRecipes) {
    try {
      const resp = await fetch(r.image_url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      console.log(`  ${resp.status} - "${r.title}" - ${r.image_url.substring(0, 80)}`);
    } catch (err: any) {
      console.log(`  ERROR - "${r.title}" - ${err.message} - ${r.image_url.substring(0, 80)}`);
    }
  }
}

main().catch(console.error);
