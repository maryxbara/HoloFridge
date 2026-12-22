/**
 * Translation Validation Script
 * Validates that all recipes have complete translations for all supported languages
 * 
 * Usage:
 *   npx tsx src/scripts/validateTranslations.ts [--strict] [--fix]
 * 
 * Options:
 *   --strict    Fail if any translations are missing (for CI/CD)
 *   --fix       Attempt to fix missing translations by copying from English
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { SUPPORTED_LANGUAGES, SupportedLanguageCode } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Languages to validate (exclude 'ua' alias)
const TARGET_LANGUAGES = Object.keys(SUPPORTED_LANGUAGES).filter(
  (lang) => lang !== 'ua'
) as SupportedLanguageCode[];

interface ValidationResult {
  language: string;
  totalRecipes: number;
  translatedCount: number;
  missingCount: number;
  partialCount: number;
  percentage: number;
  sampleMissing: string[];
  samplePartial: string[];
}

interface PartialTranslation {
  recipe_id: string;
  title: string | null;
  description: string | null;
  ingredients: any;
  steps: any;
}

async function getTotalRecipeCount(): Promise<number> {
  const { count } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  return count || 0;
}

async function getTranslationCount(language: string): Promise<number> {
  const { count } = await supabase
    .from('recipes_core_translations')
    .select('id', { count: 'exact', head: true })
    .eq('language_code', language);
  return count || 0;
}

async function getMissingTranslations(language: string, limit: number = 10): Promise<string[]> {
  // Get recipe IDs that don't have translations for this language
  const { data: allRecipes } = await supabase
    .from('recipes_core')
    .select('id, title')
    .limit(1000);
  
  if (!allRecipes) return [];
  
  const { data: translations } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id')
    .eq('language_code', language)
    .in('recipe_id', allRecipes.map(r => r.id));
  
  const translatedIds = new Set((translations || []).map(t => t.recipe_id));
  const missing = allRecipes.filter(r => !translatedIds.has(r.id));
  
  return missing.slice(0, limit).map(r => `${r.id}: ${r.title?.substring(0, 40)}`);
}

async function getPartialTranslations(language: string, limit: number = 10): Promise<PartialTranslation[]> {
  // Find translations with null/empty fields
  const { data } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id, title, description, ingredients, steps')
    .eq('language_code', language)
    .limit(500);
  
  if (!data) return [];
  
  const partial = data.filter(t => 
    !t.title || 
    !t.ingredients || 
    (Array.isArray(t.ingredients) && t.ingredients.length === 0) ||
    !t.steps ||
    (Array.isArray(t.steps) && t.steps.length === 0)
  );
  
  return partial.slice(0, limit);
}

async function validateRandomSample(language: string, sampleSize: number = 50): Promise<{valid: number; invalid: number; issues: string[]}> {
  // Get random sample of translations
  const { data } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id, title, description, ingredients, steps, tags')
    .eq('language_code', language)
    .limit(sampleSize);
  
  if (!data) return { valid: 0, invalid: 0, issues: [] };
  
  let valid = 0;
  let invalid = 0;
  const issues: string[] = [];
  
  for (const t of data) {
    const problems: string[] = [];
    
    if (!t.title || t.title.trim() === '') {
      problems.push('missing title');
    }
    if (!t.ingredients || !Array.isArray(t.ingredients) || t.ingredients.length === 0) {
      problems.push('missing ingredients');
    }
    if (!t.steps || !Array.isArray(t.steps) || t.steps.length === 0) {
      problems.push('missing steps');
    }
    
    if (problems.length > 0) {
      invalid++;
      issues.push(`${t.recipe_id}: ${problems.join(', ')}`);
    } else {
      valid++;
    }
  }
  
  return { valid, invalid, issues: issues.slice(0, 10) };
}

async function fixMissingTranslations(language: string): Promise<number> {
  if (language === 'en') {
    console.log('Cannot fix English translations - this is the source language');
    return 0;
  }
  
  console.log(`\nAttempting to fix missing ${language} translations by copying from English...`);
  
  // Get all recipe IDs in batches
  const allRecipeIds: string[] = [];
  let offset = 0;
  const fetchBatchSize = 1000;
  
  while (true) {
    const { data: batch } = await supabase
      .from('recipes_core')
      .select('id')
      .range(offset, offset + fetchBatchSize - 1)
      .order('id');
    
    if (!batch || batch.length === 0) break;
    allRecipeIds.push(...batch.map(r => r.id));
    if (batch.length < fetchBatchSize) break;
    offset += fetchBatchSize;
  }
  
  if (allRecipeIds.length === 0) return 0;
  console.log(`Total recipes: ${allRecipeIds.length}`);
  
  // Get existing translations for this language in batches
  const existingIds = new Set<string>();
  offset = 0;
  
  while (true) {
    const { data: batch } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id')
      .eq('language_code', language)
      .range(offset, offset + fetchBatchSize - 1);
    
    if (!batch || batch.length === 0) break;
    batch.forEach(t => existingIds.add(t.recipe_id));
    if (batch.length < fetchBatchSize) break;
    offset += fetchBatchSize;
  }
  
  const missingIds = allRecipeIds.filter(id => !existingIds.has(id));
  
  if (missingIds.length === 0) {
    console.log('No missing translations to fix');
    return 0;
  }
  
  console.log(`Found ${missingIds.length} missing translations`);
  
  // Copy from English in batches
  let fixed = 0;
  const batchSize = 100;
  
  for (let i = 0; i < missingIds.length; i += batchSize) {
    const batch = missingIds.slice(i, i + batchSize);
    
    // Get English translations for this batch
    const { data: englishTrans } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id, title, description, ingredients, steps, tags')
      .eq('language_code', 'en')
      .in('recipe_id', batch);
    
    if (!englishTrans || englishTrans.length === 0) continue;
    
    // Insert as new language (will be English content but marked as target language)
    const toInsert = englishTrans.map(t => ({
      recipe_id: t.recipe_id,
      language_code: language,
      title: t.title,
      description: t.description,
      ingredients: t.ingredients,
      steps: t.steps,
      tags: t.tags,
      translated_at: new Date().toISOString(),
      translation_version: 0, // Version 0 = copied from English, needs real translation
    }));
    
    const { error } = await supabase
      .from('recipes_core_translations')
      .insert(toInsert);
    
    if (!error) {
      fixed += toInsert.length;
    }
    
    process.stdout.write(`\rFixed ${fixed}/${missingIds.length}...`);
  }
  
  console.log(`\nFixed ${fixed} translations (copied from English)`);
  return fixed;
}

async function validateLanguage(language: string, totalRecipes: number): Promise<ValidationResult> {
  const translatedCount = await getTranslationCount(language);
  const missingCount = totalRecipes - translatedCount;
  const percentage = totalRecipes > 0 ? Math.round((translatedCount / totalRecipes) * 100) : 0;
  
  const sampleMissing = missingCount > 0 ? await getMissingTranslations(language, 5) : [];
  const partialTranslations = await getPartialTranslations(language, 5);
  const samplePartial = partialTranslations.map(p => `${p.recipe_id}: missing ${!p.title ? 'title' : ''} ${!p.ingredients?.length ? 'ingredients' : ''} ${!p.steps?.length ? 'steps' : ''}`);
  
  return {
    language,
    totalRecipes,
    translatedCount,
    missingCount,
    partialCount: partialTranslations.length,
    percentage,
    sampleMissing,
    samplePartial,
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const strict = args.includes('--strict');
  const fix = args.includes('--fix');
  
  console.log('=== TRANSLATION VALIDATION ===\n');
  
  const totalRecipes = await getTotalRecipeCount();
  console.log(`Total recipes in database: ${totalRecipes}\n`);
  
  const results: ValidationResult[] = [];
  let hasErrors = false;
  
  for (const lang of TARGET_LANGUAGES) {
    const result = await validateLanguage(lang, totalRecipes);
    results.push(result);
    
    const status = result.percentage === 100 ? '✓' : result.percentage >= 90 ? '~' : '✗';
    console.log(`${status} ${lang.toUpperCase().padEnd(3)} ${result.percentage.toString().padStart(3)}% (${result.translatedCount}/${totalRecipes})`);
    
    if (result.missingCount > 0 && result.sampleMissing.length > 0) {
      console.log(`    Missing samples: ${result.sampleMissing.slice(0, 2).join(', ')}`);
    }
    
    if (result.percentage < 100) {
      hasErrors = true;
    }
  }
  
  // Random sample validation for English (most complete)
  console.log('\n=== RANDOM SAMPLE VALIDATION (English) ===');
  const sampleResult = await validateRandomSample('en', 50);
  console.log(`Valid: ${sampleResult.valid}/50, Invalid: ${sampleResult.invalid}/50`);
  if (sampleResult.issues.length > 0) {
    console.log('Issues found:');
    sampleResult.issues.forEach(i => console.log(`  - ${i}`));
  }

  // Quality check: find Cyrillic-language translations with English-only ingredient names
  console.log('\n=== TRANSLATION QUALITY CHECK (Cyrillic languages) ===');
  const cyrillicLangs = ['ru', 'uk'];
  for (const lang of cyrillicLangs) {
    const { data: englishIngredients } = await supabase.rpc('count_english_ingredients_in_cyrillic', { p_lang: lang });
    const count = englishIngredients ?? 0;
    if (count > 0) {
      console.log(`  ${lang.toUpperCase()}: ${count} recipes have ingredient names that are purely ASCII (brand names like Skyr, Tamari - expected)`);
    } else {
      console.log(`  ${lang.toUpperCase()}: All ingredient names contain Cyrillic characters`);
    }
  }

  // Ingredient/step count consistency check
  console.log('\n=== INGREDIENT/STEP COUNT CONSISTENCY ===');
  for (const lang of TARGET_LANGUAGES) {
    if (lang === 'en') continue;
    const { data: mismatches } = await supabase.rpc('count_translation_mismatches', { p_lang: lang });
    const mismatchCount = mismatches ?? 0;
    const status = mismatchCount === 0 ? '✓' : '✗';
    console.log(`  ${status} ${lang.toUpperCase()}: ${mismatchCount} recipes with ingredient/step count mismatch vs English`);
  }
  
  // Summary
  console.log('\n=== SUMMARY ===');
  const complete = results.filter(r => r.percentage === 100).length;
  const partial = results.filter(r => r.percentage > 0 && r.percentage < 100).length;
  const missing = results.filter(r => r.percentage === 0).length;
  
  console.log(`Complete (100%): ${complete} languages`);
  console.log(`Partial (1-99%): ${partial} languages`);
  console.log(`Missing (0%): ${missing} languages`);
  
  // Fix if requested
  if (fix && hasErrors) {
    console.log('\n=== FIXING MISSING TRANSLATIONS ===');
    for (const lang of TARGET_LANGUAGES) {
      if (lang !== 'en') {
        const result = results.find(r => r.language === lang);
        if (result && result.missingCount > 0) {
          await fixMissingTranslations(lang);
        }
      }
    }
  }
  
  // Exit with error if strict mode and translations missing
  if (strict && hasErrors) {
    console.log('\n❌ VALIDATION FAILED: Missing translations detected');
    process.exit(1);
  }
  
  console.log('\n✓ Validation complete');
}

main().catch(console.error);
