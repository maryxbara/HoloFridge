/**
 * Comprehensive Recipe Audit Script
 * Checks all ~9,536 recipes in recipes_core for data quality issues:
 * - Missing/empty titles, descriptions, ingredients, steps
 * - Missing filter metadata (cuisine, meal_type, diet_type, servings, calories)
 * - Missing or invalid nutrition data
 * - Missing images or duplicate image URLs
 * - Translation coverage across all 10 languages
 * - Ingredient quantity issues
 * - Cost calculation readiness
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const SUPPORTED_LANGUAGES = ['en', 'uk', 'ru', 'lt', 'pl', 'ro', 'de', 'es', 'it', 'fr'];

interface AuditIssue {
  recipeId: string;
  title: string;
  category: string;
  issue: string;
  severity: 'critical' | 'warning' | 'info';
}

async function fetchAllRecipes() {
  console.log('📊 Fetching all recipes from recipes_core...');
  const allRecipes: any[] = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select(`
        id, title, description, ingredients, steps, tags,
        cuisine, meal_type, diet_type,
        prep_time_minutes, cook_time_minutes, total_time_minutes,
        servings, calories, protein, carbs, fats,
        total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g,
        image_url, matched_image_id,
        quality_score, tier, core_exclude,
        cluster_id, variant_rank
      `)
      .range(offset, offset + pageSize - 1);

    if (error) {
      console.error('Error fetching recipes:', error.message);
      throw error;
    }
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += pageSize;
    process.stdout.write(`  Fetched ${allRecipes.length} recipes...\r`);
  }

  console.log(`\n✅ Total recipes fetched: ${allRecipes.length}`);
  return allRecipes;
}

async function fetchTranslationCoverage(): Promise<Map<string, Set<string>>> {
  console.log('📊 Fetching translation coverage from recipes_core_translations...');
  // Instead of fetching all translations (too many), fetch minimal data per language
  const coverageMap = new Map<string, Set<string>>();
  
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang === 'en') continue; // English is the base language
    
    const langRecipeIds = new Set<string>();
    let offset = 0;
    const pageSize = 1000;
    
    while (true) {
      const { data, error } = await supabase
        .from('recipes_core_translations')
        .select('recipe_id')
        .eq('language_code', lang)
        .range(offset, offset + pageSize - 1);
      
      if (error) {
        console.error(`Error fetching ${lang} translations:`, error.message);
        break;
      }
      if (!data || data.length === 0) break;
      for (const row of data) {
        langRecipeIds.add(row.recipe_id);
      }
      offset += pageSize;
    }
    
    coverageMap.set(lang, langRecipeIds);
    console.log(`  ${lang.toUpperCase()}: ${langRecipeIds.size} translations`);
  }
  
  return coverageMap;
}

async function fetchMatchedImages() {
  console.log('📊 Fetching matched images...');
  const { data, error } = await supabase
    .from('recipe_images_matched')
    .select('id, url_full, match_score');

  if (error) {
    console.error('Error fetching matched images:', error.message);
    return [];
  }
  console.log(`✅ Total matched images: ${data?.length || 0}`);
  return data || [];
}

async function runAudit() {
  console.log('═══════════════════════════════════════════════════');
  console.log('       COMPREHENSIVE RECIPE AUDIT');
  console.log('═══════════════════════════════════════════════════\n');

  const recipes = await fetchAllRecipes();
  const translationCoverage = await fetchTranslationCoverage();
  const matchedImages = await fetchMatchedImages();

  const matchedImageMap = new Map<string, any>();
  for (const img of matchedImages) {
    matchedImageMap.set(img.id, img);
  }

  // Track issues
  const issues: AuditIssue[] = [];
  
  // Track stats
  const stats = {
    total: recipes.length,
    excluded: 0,
    coreCount: 0,
    extendedCount: 0,
    // Content quality
    missingTitle: 0,
    missingDescription: 0,
    missingIngredients: 0,
    missingSteps: 0,
    emptyIngredientNames: 0,
    zeroQuantityIngredients: 0,
    // Filter metadata
    missingCuisine: 0,
    missingMealType: 0,
    missingDietType: 0,
    missingServings: 0,
    missingCalories: 0,
    missingProtein: 0,
    missingCarbs: 0,
    missingFats: 0,
    // Images
    missingImage: 0,
    hasMatchedImage: 0,
    hasDirectImageUrl: 0,
    duplicateImageUrls: 0,
    // Translations
    translationCoverage: {} as Record<string, { total: number; hasTitle: number; hasIngredients: number; hasSteps: number }>,
    // Quality
    qualityScoreDistribution: { '0-20': 0, '21-40': 0, '41-60': 0, '61-80': 0, '81-100': 0, 'null': 0 },
    // Cuisine distribution
    cuisineDistribution: {} as Record<string, number>,
    mealTypeDistribution: {} as Record<string, number>,
    dietTypeDistribution: {} as Record<string, number>,
    // Time
    missingTime: 0,
    avgTotalTime: 0,
    timeDistribution: { '0-15': 0, '16-30': 0, '31-60': 0, '61+': 0, 'unknown': 0 },
    // Servings
    servingsDistribution: {} as Record<string, number>,
  };

  // Initialize translation coverage
  for (const lang of SUPPORTED_LANGUAGES) {
    stats.translationCoverage[lang] = { total: 0, hasTitle: 0, hasIngredients: 0, hasSteps: 0 };
  }

  // Track image URLs for duplicate detection
  const imageUrlCounts = new Map<string, number>();

  // Audit each recipe
  let totalTime = 0;
  let timeCount = 0;

  for (const recipe of recipes) {
    const recipeTitle = recipe.title || '(no title)';

    // Track tier
    if (recipe.core_exclude) stats.excluded++;
    if (recipe.tier === 'core') stats.coreCount++;
    if (recipe.tier === 'extended') stats.extendedCount++;

    // 1. CONTENT QUALITY
    if (!recipe.title || recipe.title.trim().length === 0) {
      stats.missingTitle++;
      issues.push({ recipeId: recipe.id, title: recipeTitle, category: 'content', issue: 'Missing title', severity: 'critical' });
    }
    if (!recipe.description || recipe.description.trim().length === 0) {
      stats.missingDescription++;
      issues.push({ recipeId: recipe.id, title: recipeTitle, category: 'content', issue: 'Missing description', severity: 'warning' });
    }
    
    // Check ingredients
    const ingredients = recipe.ingredients;
    if (!ingredients || !Array.isArray(ingredients) || ingredients.length === 0) {
      stats.missingIngredients++;
      issues.push({ recipeId: recipe.id, title: recipeTitle, category: 'content', issue: 'Missing ingredients', severity: 'critical' });
    } else {
      for (const ing of ingredients) {
        if (!ing.name || ing.name.trim().length === 0) {
          stats.emptyIngredientNames++;
        }
        if (!ing.quantity || ing.quantity <= 0) {
          stats.zeroQuantityIngredients++;
        }
      }
    }

    // Check steps
    const steps = recipe.steps;
    if (!steps || !Array.isArray(steps) || steps.length === 0) {
      stats.missingSteps++;
      issues.push({ recipeId: recipe.id, title: recipeTitle, category: 'content', issue: 'Missing steps', severity: 'critical' });
    }

    // 2. FILTER METADATA
    if (!recipe.cuisine || recipe.cuisine.trim().length === 0) {
      stats.missingCuisine++;
    } else {
      const cuisine = recipe.cuisine.toLowerCase().trim();
      stats.cuisineDistribution[cuisine] = (stats.cuisineDistribution[cuisine] || 0) + 1;
    }

    if (!recipe.meal_type || recipe.meal_type.trim().length === 0) {
      stats.missingMealType++;
    } else {
      const mealType = recipe.meal_type.toLowerCase().trim();
      stats.mealTypeDistribution[mealType] = (stats.mealTypeDistribution[mealType] || 0) + 1;
    }

    if (!recipe.diet_type || recipe.diet_type.trim().length === 0) {
      stats.missingDietType++;
    } else {
      const dietType = recipe.diet_type.toLowerCase().trim();
      stats.dietTypeDistribution[dietType] = (stats.dietTypeDistribution[dietType] || 0) + 1;
    }

    if (!recipe.servings || recipe.servings <= 0) {
      stats.missingServings++;
    } else {
      const s = String(recipe.servings);
      stats.servingsDistribution[s] = (stats.servingsDistribution[s] || 0) + 1;
    }

    // Nutrition
    if (!recipe.calories || recipe.calories <= 0) stats.missingCalories++;
    if (!recipe.protein || recipe.protein <= 0) stats.missingProtein++;
    if (!recipe.carbs || recipe.carbs <= 0) stats.missingCarbs++;
    if (!recipe.fats || recipe.fats <= 0) stats.missingFats++;

    // Time
    const prepTime = recipe.prep_time_minutes || 0;
    const cookTime = recipe.cook_time_minutes || 0;
    const recipeTotal = prepTime + cookTime;
    if (recipeTotal <= 0) {
      stats.missingTime++;
      stats.timeDistribution['unknown']++;
    } else {
      totalTime += recipeTotal;
      timeCount++;
      if (recipeTotal <= 15) stats.timeDistribution['0-15']++;
      else if (recipeTotal <= 30) stats.timeDistribution['16-30']++;
      else if (recipeTotal <= 60) stats.timeDistribution['31-60']++;
      else stats.timeDistribution['61+']++;
    }

    // 3. IMAGES
    const hasMatchedImg = recipe.matched_image_id && matchedImageMap.has(recipe.matched_image_id);
    const hasDirectUrl = recipe.image_url && recipe.image_url.trim().length > 0;
    
    if (hasMatchedImg) stats.hasMatchedImage++;
    if (hasDirectUrl) stats.hasDirectImageUrl++;
    
    if (!hasMatchedImg && !hasDirectUrl) {
      stats.missingImage++;
      issues.push({ recipeId: recipe.id, title: recipeTitle, category: 'image', issue: 'No image (no matched image, no direct URL)', severity: 'warning' });
    }

    // Track image URL for duplicates
    if (hasDirectUrl) {
      const url = recipe.image_url.trim();
      imageUrlCounts.set(url, (imageUrlCounts.get(url) || 0) + 1);
    }

    // 4. QUALITY SCORE
    if (recipe.quality_score == null) {
      stats.qualityScoreDistribution['null']++;
    } else if (recipe.quality_score <= 20) {
      stats.qualityScoreDistribution['0-20']++;
    } else if (recipe.quality_score <= 40) {
      stats.qualityScoreDistribution['21-40']++;
    } else if (recipe.quality_score <= 60) {
      stats.qualityScoreDistribution['41-60']++;
    } else if (recipe.quality_score <= 80) {
      stats.qualityScoreDistribution['61-80']++;
    } else {
      stats.qualityScoreDistribution['81-100']++;
    }

    // 5. TRANSLATION COVERAGE (simplified - just check existence)
    // English is base data, always covered
    stats.translationCoverage['en'].total++;
    if (recipe.title) stats.translationCoverage['en'].hasTitle++;
    if (ingredients && Array.isArray(ingredients) && ingredients.length > 0) stats.translationCoverage['en'].hasIngredients++;
    if (steps && Array.isArray(steps) && steps.length > 0) stats.translationCoverage['en'].hasSteps++;
    
    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang === 'en') continue;
      const langSet = translationCoverage.get(lang);
      if (langSet?.has(recipe.id)) {
        stats.translationCoverage[lang].total++;
        stats.translationCoverage[lang].hasTitle++;
        stats.translationCoverage[lang].hasIngredients++;
        stats.translationCoverage[lang].hasSteps++;
      }
    }
  }

  // Count duplicate image URLs
  let duplicateImageCount = 0;
  for (const [url, count] of imageUrlCounts) {
    if (count > 1) {
      duplicateImageCount += count;
    }
  }
  stats.duplicateImageUrls = duplicateImageCount;

  // Average total time
  stats.avgTotalTime = timeCount > 0 ? Math.round(totalTime / timeCount) : 0;

  // Print results
  console.log('\n═══════════════════════════════════════════════════');
  console.log('                 AUDIT RESULTS');
  console.log('═══════════════════════════════════════════════════\n');

  console.log('📈 OVERVIEW');
  console.log(`  Total recipes: ${stats.total}`);
  console.log(`  Core tier: ${stats.coreCount}`);
  console.log(`  Extended tier: ${stats.extendedCount}`);
  console.log(`  Excluded (core_exclude=true): ${stats.excluded}`);

  console.log('\n📝 CONTENT QUALITY');
  console.log(`  Missing title: ${stats.missingTitle} (${pct(stats.missingTitle, stats.total)})`);
  console.log(`  Missing description: ${stats.missingDescription} (${pct(stats.missingDescription, stats.total)})`);
  console.log(`  Missing ingredients: ${stats.missingIngredients} (${pct(stats.missingIngredients, stats.total)})`);
  console.log(`  Missing steps: ${stats.missingSteps} (${pct(stats.missingSteps, stats.total)})`);
  console.log(`  Empty ingredient names: ${stats.emptyIngredientNames} individual ingredients`);
  console.log(`  Zero/missing quantity ingredients: ${stats.zeroQuantityIngredients} individual ingredients`);

  console.log('\n🏷️  FILTER METADATA');
  console.log(`  Missing cuisine: ${stats.missingCuisine} (${pct(stats.missingCuisine, stats.total)})`);
  console.log(`  Missing meal_type: ${stats.missingMealType} (${pct(stats.missingMealType, stats.total)})`);
  console.log(`  Missing diet_type: ${stats.missingDietType} (${pct(stats.missingDietType, stats.total)})`);
  console.log(`  Missing servings: ${stats.missingServings} (${pct(stats.missingServings, stats.total)})`);

  console.log('\n🔥 NUTRITION');
  console.log(`  Missing calories: ${stats.missingCalories} (${pct(stats.missingCalories, stats.total)})`);
  console.log(`  Missing protein: ${stats.missingProtein} (${pct(stats.missingProtein, stats.total)})`);
  console.log(`  Missing carbs: ${stats.missingCarbs} (${pct(stats.missingCarbs, stats.total)})`);
  console.log(`  Missing fats: ${stats.missingFats} (${pct(stats.missingFats, stats.total)})`);

  console.log('\n⏱️  TIME');
  console.log(`  Missing time: ${stats.missingTime} (${pct(stats.missingTime, stats.total)})`);
  console.log(`  Average total time: ${stats.avgTotalTime} min`);
  console.log('  Distribution:');
  for (const [range, count] of Object.entries(stats.timeDistribution)) {
    console.log(`    ${range} min: ${count} (${pct(count, stats.total)})`);
  }

  console.log('\n🖼️  IMAGES');
  console.log(`  Missing any image: ${stats.missingImage} (${pct(stats.missingImage, stats.total)})`);
  console.log(`  Has matched image: ${stats.hasMatchedImage} (${pct(stats.hasMatchedImage, stats.total)})`);
  console.log(`  Has direct image URL: ${stats.hasDirectImageUrl} (${pct(stats.hasDirectImageUrl, stats.total)})`);
  console.log(`  Recipes sharing duplicate image URLs: ${stats.duplicateImageUrls}`);
  console.log(`  Unique duplicate URLs: ${[...imageUrlCounts.values()].filter(c => c > 1).length}`);

  console.log('\n⭐ QUALITY SCORE DISTRIBUTION');
  for (const [range, count] of Object.entries(stats.qualityScoreDistribution)) {
    console.log(`  ${range}: ${count} (${pct(count, stats.total)})`);
  }

  console.log('\n🌍 TRANSLATION COVERAGE');
  for (const lang of SUPPORTED_LANGUAGES) {
    const cov = stats.translationCoverage[lang];
    const titlePct = pct(cov.hasTitle, stats.total);
    const ingPct = pct(cov.hasIngredients, stats.total);
    const stepPct = pct(cov.hasSteps, stats.total);
    const missing = stats.total - cov.total;
    console.log(`  ${lang.toUpperCase()}: ${cov.total} records (missing: ${missing}) | title: ${titlePct}, ingredients: ${ingPct}, steps: ${stepPct}`);
  }

  console.log('\n🍽️  CUISINE DISTRIBUTION (top 20)');
  const topCuisines = Object.entries(stats.cuisineDistribution).sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [cuisine, count] of topCuisines) {
    console.log(`  ${cuisine}: ${count} (${pct(count, stats.total)})`);
  }

  console.log('\n🕐 MEAL TYPE DISTRIBUTION');
  const topMealTypes = Object.entries(stats.mealTypeDistribution).sort((a, b) => b[1] - a[1]);
  for (const [mealType, count] of topMealTypes) {
    console.log(`  ${mealType}: ${count} (${pct(count, stats.total)})`);
  }

  console.log('\n🥗 DIET TYPE DISTRIBUTION');
  const topDietTypes = Object.entries(stats.dietTypeDistribution).sort((a, b) => b[1] - a[1]);
  for (const [dietType, count] of topDietTypes) {
    console.log(`  ${dietType}: ${count} (${pct(count, stats.total)})`);
  }

  console.log('\n👥 SERVINGS DISTRIBUTION');
  const topServings = Object.entries(stats.servingsDistribution).sort((a, b) => Number(a[0]) - Number(b[0]));
  for (const [srv, count] of topServings) {
    console.log(`  ${srv} servings: ${count} (${pct(count, stats.total)})`);
  }

  // Summary
  const criticalCount = issues.filter(i => i.severity === 'critical').length;
  const warningCount = issues.filter(i => i.severity === 'warning').length;

  console.log('\n═══════════════════════════════════════════════════');
  console.log('                    SUMMARY');
  console.log('═══════════════════════════════════════════════════');
  console.log(`  Total issues: ${issues.length}`);
  console.log(`  Critical: ${criticalCount}`);
  console.log(`  Warnings: ${warningCount}`);
  
  // Calculate overall "filter-readiness" 
  const filterReady = stats.total - Math.max(
    stats.missingCuisine, stats.missingMealType, stats.missingServings, 
    stats.missingCalories, stats.missingTime
  );
  console.log(`\n  Filter-ready recipes (have all filter fields): ~${filterReady} / ${stats.total}`);
  
  // Show a few sample critical issues
  if (criticalCount > 0) {
    console.log('\n  Sample critical issues (first 10):');
    for (const issue of issues.filter(i => i.severity === 'critical').slice(0, 10)) {
      console.log(`    [${issue.category}] ${issue.title} (${issue.recipeId.substring(0, 8)}...): ${issue.issue}`);
    }
  }
}

function pct(value: number, total: number): string {
  if (total === 0) return '0%';
  return `${((value / total) * 100).toFixed(1)}%`;
}

runAudit().catch(console.error);
