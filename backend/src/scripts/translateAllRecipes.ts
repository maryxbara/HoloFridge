/**
 * Translate All Recipes Script
 * Generates real AI translations for all recipes in all supported languages
 * 
 * This script:
 * 1. Identifies recipes that have English-copy translations (translation_version=0)
 * 2. Generates real AI translations using Gemini
 * 3. Updates the database with proper translations
 * 
 * Usage:
 *   npx tsx src/scripts/translateAllRecipes.ts [--lang=XX] [--batch=N] [--start=N]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { callGemini } from '../services/aiService.js';
import { SUPPORTED_LANGUAGES, SupportedLanguageCode, getLanguageName, normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Languages to translate (exclude English and 'ua' alias)
const TARGET_LANGUAGES = Object.keys(SUPPORTED_LANGUAGES).filter(
  (lang) => lang !== 'en' && lang !== 'ua'
) as SupportedLanguageCode[];

// Rate limiting - Gemini free tier: 15 RPM, 1M TPM
// Running multiple languages in parallel, so need to be conservative
const DELAY_BETWEEN_TRANSLATIONS_MS = 8000; // 8 seconds between translations (~7-8 per minute)
const DELAY_BETWEEN_BATCHES_MS = 15000; // 15 seconds between batches
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 60000; // 60 seconds retry delay

interface RecipeToTranslate {
  recipe_id: string;
  title: string;
  description: string | null;
  ingredients: any[];
  steps: any[];
  tags: string[];
}

function stripCodeFences(text: string): string {
  let t = text.trim();
  if (t.startsWith('```json')) {
    t = t.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  } else if (t.startsWith('```')) {
    t = t.replace(/```\n?/g, '');
  }
  return t.trim();
}

function tryParseJson<T = any>(text: string): T {
  const raw = stripCodeFences(text);
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Repair common model JSON issues:
    // - trailing commas
    // - invalid escapes like "\m" (convert to "\\m" to preserve backslash)
    // - stray control characters
    const repaired = raw
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\\([^"\\/bfnrtu])/g, '\\\\$1')
      .replace(/[\u0000-\u001F\u007F]/g, '');
    return JSON.parse(repaired) as T;
  }
}

/**
 * Get recipes that need real translation (have version 0 = English copy)
 */
async function getRecipesNeedingTranslation(
  language: string,
  limit: number,
  offset: number
): Promise<RecipeToTranslate[]> {
  const dbLang = normalizeRecipeLanguageCode(language);
  const { data, error } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id, title, description, ingredients, steps, tags')
    .eq('language_code', dbLang)
    .eq('translation_version', 0) // Only get English copies
    .order('recipe_id')
    .range(offset, offset + limit - 1);

  if (error) {
    console.error('Error fetching recipes:', error);
    return [];
  }

  return data || [];
}

/**
 * Count recipes needing translation
 */
async function countRecipesNeedingTranslation(language: string): Promise<number> {
  const dbLang = normalizeRecipeLanguageCode(language);
  const { count, error } = await supabase
    .from('recipes_core_translations')
    .select('id', { count: 'exact', head: true })
    .eq('language_code', dbLang)
    .eq('translation_version', 0);

  if (error) {
    console.error('Error counting recipes:', error);
    return 0;
  }

  return count || 0;
}

/**
 * Translate recipe content using Gemini with retries
 */
async function translateRecipe(
  recipe: RecipeToTranslate,
  targetLanguage: SupportedLanguageCode
): Promise<{
  title: string;
  description: string | null;
  ingredients: any[];
  steps: any[];
  tags: string[];
} | null> {
  const languageName = getLanguageName(targetLanguage);

  const sourceIngredients = recipe.ingredients.map((i) =>
    typeof i === 'string' ? i : (i.name || i.item || i.ingredient || '')
  );
  const sourceSteps = recipe.steps.map((s) =>
    typeof s === 'string' ? s : (s.description || s.text || s.instruction || '')
  );

  const sourcePayload = {
    title: recipe.title,
    description: recipe.description,
    ingredients: sourceIngredients,
    steps: sourceSteps,
    tags: recipe.tags,
  };

  const prompt = [
    `Translate this recipe to ${languageName}.`,
    `Rules:`,
    `- Return JSON only (no markdown).`,
    `- Keep ALL numbers, quantities, units, times, and temperatures unchanged.`,
    `- Preserve array lengths exactly (ingredients and steps must have same length as input).`,
    `- Translate ingredient names, step text, tags, title, and description.`,
    ``,
    JSON.stringify(sourcePayload),
  ].join('\n');

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await callGemini(prompt, {
        temperature: 0.2,
        maxTokens: 4096,
        jsonMode: true,
      });

      const translated = tryParseJson<any>(result);

      // Require full arrays to avoid partial translations.
      if (!translated || typeof translated !== 'object') {
        throw new Error('Model returned non-object JSON');
      }
      if (!Array.isArray(translated.ingredients) || translated.ingredients.length !== sourceIngredients.length) {
        throw new Error(`Model returned invalid ingredients array (${translated.ingredients?.length ?? 'n/a'} != ${sourceIngredients.length})`);
      }
      if (!Array.isArray(translated.steps) || translated.steps.length !== sourceSteps.length) {
        throw new Error(`Model returned invalid steps array (${translated.steps?.length ?? 'n/a'} != ${sourceSteps.length})`);
      }

      // Reconstruct full ingredients and steps with translated text
      const translatedIngredients = recipe.ingredients.map((ing, idx) => {
        if (typeof ing === 'string') {
          return translated.ingredients?.[idx] || ing;
        }
        return {
          ...ing,
          name: translated.ingredients?.[idx] || ing.name || ing.item || ing.ingredient,
        };
      });

      const translatedSteps = recipe.steps.map((step, idx) => {
        if (typeof step === 'string') {
          return translated.steps?.[idx] || step;
        }
        return {
          ...step,
          description: translated.steps?.[idx] || step.description || step.text,
          text: translated.steps?.[idx] || step.text || step.description,
        };
      });

      return {
        title: translated.title || recipe.title,
        description: translated.description || recipe.description,
        ingredients: translatedIngredients,
        steps: translatedSteps,
        tags: translated.tags || recipe.tags,
      };
    } catch (error: any) {
      const isRateLimit = error.message?.includes('circuit breaker') || 
                          error.message?.includes('rate limit') ||
                          error.message?.includes('429');
      
      if (isRateLimit && attempt < MAX_RETRIES) {
        console.log(` (rate limited, waiting ${RETRY_DELAY_MS / 1000}s, attempt ${attempt}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      
      console.error(`Translation error for ${recipe.recipe_id}:`, error.message || error);
      return null;
    }
  }
  
  return null;
}

/**
 * Update translation in database
 */
async function updateTranslation(
  recipeId: string,
  language: string,
  translation: {
    title: string;
    description: string | null;
    ingredients: any[];
    steps: any[];
    tags: string[];
  }
): Promise<boolean> {
  const dbLang = normalizeRecipeLanguageCode(language);
  const { error } = await supabase
    .from('recipes_core_translations')
    .update({
      title: translation.title,
      description: translation.description,
      ingredients: translation.ingredients,
      steps: translation.steps,
      tags: translation.tags,
      translated_at: new Date().toISOString(),
      translation_version: 1, // Mark as real translation
    })
    .eq('recipe_id', recipeId)
    .eq('language_code', dbLang);

  if (error) {
    console.error(`Error updating translation for ${recipeId}:`, error);
    return false;
  }

  return true;
}

/**
 * Process translations for a language
 */
async function processLanguage(
  language: SupportedLanguageCode,
  batchSize: number,
  startOffset: number
): Promise<{ translated: number; errors: number }> {
  const languageName = getLanguageName(language);
  const totalNeeding = await countRecipesNeedingTranslation(language);

  console.log(`\n=== ${languageName.toUpperCase()} (${language}) ===`);
  console.log(`Recipes needing translation: ${totalNeeding}`);

  if (totalNeeding === 0) {
    console.log('All recipes already translated!');
    return { translated: 0, errors: 0 };
  }

  let translated = 0;
  let errors = 0;
  let offset = startOffset;

  while (true) {
    const recipes = await getRecipesNeedingTranslation(language, batchSize, offset);

    if (recipes.length === 0) {
      break;
    }

    console.log(`\nProcessing batch at offset ${offset} (${recipes.length} recipes)...`);

    for (const recipe of recipes) {
      process.stdout.write(`  Translating: ${recipe.title.substring(0, 40)}...`);

      const translation = await translateRecipe(recipe, language);

      if (translation) {
        const saved = await updateTranslation(recipe.recipe_id, language, translation);
        if (saved) {
          translated++;
          console.log(' ✓');
        } else {
          errors++;
          console.log(' ✗ (save failed)');
        }
      } else {
        errors++;
        console.log(' ✗ (translation failed)');
      }

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_TRANSLATIONS_MS));
    }

    offset += batchSize;

    // Progress update
    const progress = Math.round(((offset - startOffset) / totalNeeding) * 100);
    console.log(`\nProgress: ${progress}% | Translated: ${translated} | Errors: ${errors}`);

    // Delay between batches
    await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES_MS));
  }

  return { translated, errors };
}

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);

  // Parse arguments
  const langArg = args.find(a => a.startsWith('--lang='));
  const batchArg = args.find(a => a.startsWith('--batch='));
  const startArg = args.find(a => a.startsWith('--start='));
  const statusOnly = args.includes('--status');

  const targetLangRaw = langArg ? (langArg.split('=')[1] as SupportedLanguageCode) : null;
  // If someone passes --lang=ua, we still operate on DB language `uk`.
  const targetLang = targetLangRaw ? (normalizeRecipeLanguageCode(targetLangRaw) as SupportedLanguageCode) : null;
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1]) : 10;
  const startOffset = startArg ? parseInt(startArg.split('=')[1]) : 0;

  console.log('=== REAL AI TRANSLATION ===');
  console.log(`Target: ${targetLangRaw ? `${targetLangRaw} (db:${targetLang || 'n/a'})` : 'ALL languages'}`);
  console.log(`Batch size: ${batchSize}`);
  console.log(`Start offset: ${startOffset}`);

  // Show status
  console.log('\n=== CURRENT STATUS ===');
  for (const lang of TARGET_LANGUAGES) {
    const needsTranslation = await countRecipesNeedingTranslation(lang);
    const { count: totalCount } = await supabase
      .from('recipes_core_translations')
      .select('id', { count: 'exact', head: true })
      .eq('language_code', normalizeRecipeLanguageCode(lang));

    const realTranslations = (totalCount || 0) - needsTranslation;
    console.log(`${lang.toUpperCase()}: ${realTranslations}/${totalCount} real translations (${needsTranslation} need translation)`);
  }

  if (statusOnly) {
    return;
  }

  // Process translations
  const languages = targetLang ? [targetLang] : TARGET_LANGUAGES;
  const results: Record<string, { translated: number; errors: number }> = {};

  for (const lang of languages) {
    results[lang] = await processLanguage(lang, batchSize, startOffset);
  }

  // Summary
  console.log('\n=== SUMMARY ===');
  for (const [lang, result] of Object.entries(results)) {
    console.log(`${lang.toUpperCase()}: ${result.translated} translated, ${result.errors} errors`);
  }
}

main().catch(console.error);
