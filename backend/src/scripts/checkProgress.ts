/**
 * Progress Monitor Script
 * Shows current status of translations and image matching
 * 
 * Usage:
 *   npx tsx src/scripts/checkProgress.ts
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// App languages (frontend uses `ua` for Ukrainian; DB stores it as `uk`)
const APP_LANGUAGES = ['ua', 'ru', 'lt', 'pl', 'de', 'ro', 'it', 'fr', 'es'] as const;

async function checkProgress(): Promise<void> {
  console.log('=== HOLO FRIDGE PROGRESS REPORT ===');
  console.log(`Date: ${new Date().toISOString()}\n`);

  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  const TOTAL_RECIPES = totalRecipes || 0;

  // Image Matching Status
  console.log('📷 IMAGE MATCHING:');
  console.log('─'.repeat(40));
  
  // Count recipes with images (image_url not null/empty)
  const { count: recipesWithImages } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('image_url', 'is', null)
    .neq('image_url', '');
  
  const { count: matchedCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('image_match_status', 'matched');
  
  const recipesWithImagesCount = recipesWithImages || 0;
  const imageCoverage = ((recipesWithImagesCount / TOTAL_RECIPES) * 100).toFixed(1);
  const matchedCoverage = ((matchedCount || 0) / TOTAL_RECIPES * 100).toFixed(1);
  
  console.log(`  Recipes with images: ${recipesWithImagesCount}/${TOTAL_RECIPES} (${imageCoverage}%)`);
  console.log(`  Matched status: ${matchedCount || 0}/${TOTAL_RECIPES} (${matchedCoverage}%)`);
  console.log(`  Remaining: ${TOTAL_RECIPES - recipesWithImagesCount} recipes need images`);
  
  const statuses = ['matched', 'needs_review', 'pending', 'no_match', 'processing'];
  console.log('\n  Status breakdown:');
  for (const status of statuses) {
    const { count } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true })
      .eq('image_match_status', status);
    console.log(`    ${status.padEnd(15)}: ${count}`);
  }
  
  // Sample matched images
  const { data: sampleImages } = await supabase
    .from('recipes_core')
    .select('title, image_url')
    .eq('image_match_status', 'matched')
    .limit(3);
  
  if (sampleImages && sampleImages.length > 0) {
    console.log('\n  Sample matched:');
    for (const img of sampleImages) {
      console.log(`    - ${img.title?.substring(0, 30)}`);
    }
  }

  // Translation Status
  console.log('\n\n🌍 TRANSLATIONS:');
  console.log('─'.repeat(40));
  
  let totalRealTranslations = 0;
  
  for (const appLang of APP_LANGUAGES) {
    const dbLang = normalizeRecipeLanguageCode(appLang);
    const { count: realTrans } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', dbLang)
      .eq('translation_version', 1);
    
    const count = realTrans || 0;
    totalRealTranslations += count;
    const pct = (count / TOTAL_RECIPES * 100).toFixed(1);
    const bar = '█'.repeat(Math.floor(Number(pct) / 5)) + '░'.repeat(20 - Math.floor(Number(pct) / 5));
    
    console.log(`  ${String(appLang).toUpperCase()} [${bar}] ${pct.padStart(5)}% (${count}/${TOTAL_RECIPES})`);
  }
  
  const totalNeeded = TOTAL_RECIPES * APP_LANGUAGES.length;
  const overallPct = (totalRealTranslations / totalNeeded * 100).toFixed(1);
  console.log(`\n  Overall: ${totalRealTranslations}/${totalNeeded} (${overallPct}%)`);

  // Estimated time remaining
  console.log('\n\n⏱️  ESTIMATES:');
  console.log('─'.repeat(40));
  
  const imagesRemaining = TOTAL_RECIPES - (matchedCount || 0);
  const translationsRemaining = totalNeeded - totalRealTranslations;
  
  // Assuming ~3 seconds per image, ~5 seconds per translation
  const imageTimeHours = (imagesRemaining * 3) / 3600;
  const translationTimeHours = (translationsRemaining * 5) / 3600;
  
  console.log(`  Images remaining: ${imagesRemaining} (~${imageTimeHours.toFixed(1)} hours)`);
  console.log(`  Translations remaining: ${translationsRemaining} (~${translationTimeHours.toFixed(1)} hours)`);
  
  console.log('\n=== END REPORT ===\n');
}

checkProgress().catch(console.error);
