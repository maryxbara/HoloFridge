/**
 * Batch Recipe Translation Worker
 * Translates all recipes in recipes_core to all supported languages
 * 
 * Features:
 * - Resumable: tracks progress in translation_runs table
 * - Idempotent: skips already translated recipes
 * - Rate-limited: respects API limits
 * - Progress reporting: shows real-time progress per language
 * 
 * Usage:
 *   npx tsx src/scripts/batchTranslateRecipes.ts [--lang=XX] [--batch=N] [--resume]
 * 
 * Options:
 *   --lang=XX    Translate only to specific language (e.g., --lang=uk)
 *   --batch=N    Batch size (default: 10)
 *   --resume     Resume from last checkpoint
 *   --status     Show translation progress status only
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { translateRecipeContent } from '../services/recipeTranslationService.js';
import { SUPPORTED_LANGUAGES, SupportedLanguageCode } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Languages to translate (exclude English as it's the source)
const TARGET_LANGUAGES = Object.keys(SUPPORTED_LANGUAGES).filter(
  (lang) => lang !== 'en' && lang !== 'ua' // 'ua' is alias for 'uk'
) as SupportedLanguageCode[];

interface TranslationProgress {
  language: string;
  totalRecipes: number;
  translatedCount: number;
  pendingCount: number;
  percentage: number;
}

interface TranslationRun {
  id: string;
  language: string;
  status: 'running' | 'completed' | 'failed' | 'paused';
  lastRecipeId: string | null;
  translatedCount: number;
  errorCount: number;
  lastError: string | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

/**
 * Get translation progress for all languages
 */
async function getTranslationProgress(): Promise<TranslationProgress[]> {
  const progress: TranslationProgress[] = [];

  // Get total recipe count
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });

  const total = totalRecipes || 0;

  for (const lang of TARGET_LANGUAGES) {
    // Count translations for this language
    const { count: translatedCount } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', lang);

    const translated = translatedCount || 0;
    const pending = total - translated;
    const percentage = total > 0 ? Math.round((translated / total) * 100) : 0;

    progress.push({
      language: lang,
      totalRecipes: total,
      translatedCount: translated,
      pendingCount: pending,
      percentage,
    });
  }

  return progress;
}

/**
 * Print translation progress
 */
async function printProgress(): Promise<void> {
  const progress = await getTranslationProgress();

  console.log('\n=== TRANSLATION PROGRESS ===\n');
  console.log(`Total recipes: ${progress[0]?.totalRecipes || 0}\n`);

  for (const p of progress) {
    const bar = '█'.repeat(Math.floor(p.percentage / 5)) + '░'.repeat(20 - Math.floor(p.percentage / 5));
    console.log(
      `${p.language.toUpperCase().padEnd(4)} [${bar}] ${p.percentage}% (${p.translatedCount}/${p.totalRecipes}) - ${p.pendingCount} pending`
    );
  }

  console.log('');
}

/**
 * Get or create translation run for a language
 */
async function getOrCreateRun(language: string): Promise<TranslationRun> {
  // Check for existing run
  const { data: existingRun } = await supabase
    .from('translation_runs')
    .select('*')
    .eq('language', language)
    .order('started_at', { ascending: false })
    .limit(1)
    .single();

  if (existingRun && existingRun.status === 'running') {
    return existingRun as TranslationRun;
  }

  // Create new run
  const { data: newRun, error } = await supabase
    .from('translation_runs')
    .insert({
      language,
      status: 'running',
      translated_count: 0,
      error_count: 0,
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    console.error('Failed to create translation run:', error);
    throw error;
  }

  return newRun as TranslationRun;
}

/**
 * Update translation run progress
 */
async function updateRun(
  runId: string,
  updates: Partial<TranslationRun>
): Promise<void> {
  await supabase
    .from('translation_runs')
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq('id', runId);
}

/**
 * Get recipes that need translation for a language
 */
async function getRecipesToTranslate(
  language: string,
  lastRecipeId: string | null,
  limit: number
): Promise<Array<{ id: string; title: string; description: string | null; ingredients: any; steps: any; tags: any }>> {
  // Get recipes that don't have translations yet
  let query = supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, steps, tags')
    .order('id', { ascending: true })
    .limit(limit);

  if (lastRecipeId) {
    query = query.gt('id', lastRecipeId);
  }

  const { data: recipes, error } = await query;

  if (error) {
    console.error('Failed to fetch recipes:', error);
    return [];
  }

  // Filter out recipes that already have translations
  const recipeIds = (recipes || []).map((r) => r.id);
  
  if (recipeIds.length === 0) {
    return [];
  }

  const { data: existingTranslations } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id')
    .eq('language_code', language)
    .in('recipe_id', recipeIds);

  const translatedIds = new Set((existingTranslations || []).map((t) => t.recipe_id));

  return (recipes || []).filter((r) => !translatedIds.has(r.id));
}

/**
 * Translate a single recipe
 */
async function translateRecipe(
  recipe: { id: string; title: string; description: string | null; ingredients: any; steps: any; tags: any },
  language: SupportedLanguageCode
): Promise<boolean> {
  try {
    // Prepare content for translation
    const content = {
      title: recipe.title,
      description: recipe.description,
      ingredients: Array.isArray(recipe.ingredients)
        ? recipe.ingredients.map((ing: any) => ({
            name: ing.name || ing.item || String(ing),
            quantity: ing.quantity || 1,
            unit: ing.unit || '',
          }))
        : [],
      steps: Array.isArray(recipe.steps)
        ? recipe.steps.map((step: any, idx: number) => ({
            number: step.number || step.index || idx + 1,
            description: step.description || step.text || String(step),
          }))
        : [],
      tags: Array.isArray(recipe.tags) ? recipe.tags : [],
    };

    // Translate
    const translated = await translateRecipeContent(content, language);

    // Save translation
    const { error } = await supabase.from('recipes_core_translations').upsert(
      {
        recipe_id: recipe.id,
        language_code: language,
        title: translated.title,
        description: translated.description,
        ingredients: translated.ingredients,
        steps: translated.steps,
        tags: translated.tags,
        translated_at: new Date().toISOString(),
        translation_version: 1,
      },
      {
        onConflict: 'recipe_id,language_code',
      }
    );

    if (error) {
      console.error(`Failed to save translation for ${recipe.id}:`, error);
      return false;
    }

    return true;
  } catch (error) {
    console.error(`Failed to translate recipe ${recipe.id}:`, error);
    return false;
  }
}

/**
 * Translate all recipes for a specific language
 */
async function translateLanguage(
  language: SupportedLanguageCode,
  batchSize: number,
  resume: boolean
): Promise<void> {
  console.log(`\n[${language.toUpperCase()}] Starting translation...`);

  // Get or create run
  const run = await getOrCreateRun(language);
  const lastRecipeId = resume ? run.lastRecipeId : null;

  let translatedCount = resume ? run.translatedCount : 0;
  let errorCount = resume ? run.errorCount : 0;
  let currentLastId = lastRecipeId;

  while (true) {
    // Get batch of recipes to translate
    const recipes = await getRecipesToTranslate(language, currentLastId, batchSize);

    if (recipes.length === 0) {
      console.log(`[${language.toUpperCase()}] No more recipes to translate`);
      break;
    }

    console.log(`[${language.toUpperCase()}] Processing batch of ${recipes.length} recipes...`);

    for (const recipe of recipes) {
      const success = await translateRecipe(recipe, language);

      if (success) {
        translatedCount++;
        console.log(`[${language.toUpperCase()}] ✓ Translated: ${recipe.title.substring(0, 50)}...`);
      } else {
        errorCount++;
        console.log(`[${language.toUpperCase()}] ✗ Failed: ${recipe.title.substring(0, 50)}...`);
      }

      currentLastId = recipe.id;

      // Update run progress
      await updateRun(run.id, {
        lastRecipeId: currentLastId,
        translatedCount,
        errorCount,
      });

      // Rate limiting: wait between translations
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    // Progress update
    const progress = await getTranslationProgress();
    const langProgress = progress.find((p) => p.language === language);
    if (langProgress) {
      console.log(
        `[${language.toUpperCase()}] Progress: ${langProgress.percentage}% (${langProgress.translatedCount}/${langProgress.totalRecipes})`
      );
    }
  }

  // Mark run as completed
  await updateRun(run.id, {
    status: 'completed',
    completedAt: new Date().toISOString(),
  });

  console.log(`[${language.toUpperCase()}] Completed: ${translatedCount} translated, ${errorCount} errors`);
}

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  // Parse arguments
  const langArg = args.find((a) => a.startsWith('--lang='));
  const batchArg = args.find((a) => a.startsWith('--batch='));
  const resume = args.includes('--resume');
  const statusOnly = args.includes('--status');

  const targetLang = langArg ? (langArg.split('=')[1] as SupportedLanguageCode) : null;
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1]) : 10;

  // Show status only
  if (statusOnly) {
    await printProgress();
    return;
  }

  console.log('=== BATCH RECIPE TRANSLATION ===');
  console.log(`Target language: ${targetLang || 'ALL'}`);
  console.log(`Batch size: ${batchSize}`);
  console.log(`Resume: ${resume}`);

  // Print current progress
  await printProgress();

  // Ensure translation_runs table exists
  try {
    await supabase.from('translation_runs').select('id').limit(1);
  } catch {
    console.log('Creating translation_runs table...');
    // Table will be created by migration
  }

  // Translate languages
  const languages = targetLang ? [targetLang] : TARGET_LANGUAGES;

  for (const lang of languages) {
    if (lang === 'en') continue; // Skip English (source language)

    await translateLanguage(lang, batchSize, resume);
  }

  // Final progress
  console.log('\n=== FINAL PROGRESS ===');
  await printProgress();
}

// Run
main().catch(console.error);
