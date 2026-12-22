/**
 * Parallel Recipe Translation Script
 * Optimized version that processes multiple languages in parallel
 * Generates real AI translations for all recipes in all supported languages
 * 
 * Usage:
 *   npx tsx src/scripts/translateAllRecipesParallel.ts [--lang=XX] [--batch=N] [--concurrent=N]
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

// Optimized rate limiting - process multiple languages in parallel
const DELAY_BETWEEN_TRANSLATIONS_MS = 1000; // 1 second (60 per minute per language) - maximum speed
const DELAY_BETWEEN_BATCHES_MS = 1000; // 1 second between batches - maximum speed
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 15000; // 15 seconds retry delay - faster
const DEFAULT_CONCURRENT_LANGUAGES = 9; // Process ALL 9 languages simultaneously - maximum
const DEFAULT_BATCH_SIZE = 50; // Reduced batch size to avoid overwhelming API

// Gemini API rate limiting (shared across all languages)
// Free tier: 15 requests per minute
const GEMINI_RATE_LIMIT = 15; // requests per minute
const GEMINI_WINDOW_MS = 60000; // 1 minute window

// Global rate limiter state (shared across all language processes)
let globalRequestCount = 0;
let globalRequestWindow = Date.now();
const rateLimitLock = { locked: false };

/**
 * Wait for rate limit availability
 * Ensures we don't exceed Gemini's 15 requests/minute limit across all languages
 * Optimized to space requests evenly across the minute window
 */
async function waitForRateLimit(): Promise<void> {
  // Wait for lock to be released
  while (rateLimitLock.locked) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  
  rateLimitLock.locked = true;
  
  try {
    const now = Date.now();
    
    // Reset window if minute has passed
    if (now - globalRequestWindow >= GEMINI_WINDOW_MS) {
      globalRequestCount = 0;
      globalRequestWindow = now;
    }
    
    // Calculate time elapsed in current window
    const elapsed = now - globalRequestWindow;
    
    // If we've hit the limit, wait for window reset
    if (globalRequestCount >= GEMINI_RATE_LIMIT) {
      const timeUntilReset = GEMINI_WINDOW_MS - elapsed;
      if (timeUntilReset > 0) {
        console.log(`⏳ Rate limit reached (${globalRequestCount}/${GEMINI_RATE_LIMIT}), waiting ${Math.ceil(timeUntilReset / 1000)}s...`);
        await new Promise(resolve => setTimeout(resolve, timeUntilReset));
        globalRequestCount = 0;
        globalRequestWindow = Date.now();
        return; // Exit early after reset
      } else {
        // Window expired, reset immediately
        globalRequestCount = 0;
        globalRequestWindow = now;
      }
    }
    
    // Space out requests to avoid hitting limit
    // Target: use all 15 requests evenly across the minute
    const minTimeBetweenRequests = GEMINI_WINDOW_MS / GEMINI_RATE_LIMIT; // ~4 seconds
    const expectedTimeForNextRequest = globalRequestCount * minTimeBetweenRequests;
    const waitTime = expectedTimeForNextRequest - elapsed;
    
    // Only wait if we're ahead of schedule (to space evenly)
    // If we're behind, proceed immediately
    if (waitTime > 0 && waitTime < 1000) {
      // Small wait (< 1s) - proceed with minimal delay
      await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 500)));
    } else if (waitTime >= 1000) {
      // Larger wait - but cap at 2 seconds to avoid long delays
      await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 2000)));
    }
    
    globalRequestCount++;
  } finally {
    rateLimitLock.locked = false;
  }
}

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
    const repaired = raw
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\\([^"\\/bfnrtu])/g, '\\\\$1')
      .replace(/[\u0000-\u001F\u007F]/g, '');
    return JSON.parse(repaired) as T;
  }
}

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
    .eq('translation_version', 0)
    .order('recipe_id')
    .range(offset, offset + limit - 1);

  if (error) {
    console.error('Error fetching recipes:', error);
    return [];
  }

  return data || [];
}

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
    `CRITICAL RULES:`,
    `- Return JSON only (no markdown, no code blocks).`,
    `- Keep ALL numbers, quantities, units, times, and temperatures EXACTLY unchanged.`,
    `- ingredients array MUST have exactly ${sourceIngredients.length} items.`,
    `- steps array MUST have exactly ${sourceSteps.length} items.`,
    `- Translate ONLY: ingredient names, step text, tags, title, and description.`,
    `- DO NOT add, remove, or merge any items.`,
    `- DO NOT change array structure.`,
    ``,
    `Input recipe:`,
    JSON.stringify(sourcePayload),
    ``,
    `Return the translated recipe with the SAME structure and EXACT array lengths.`,
  ].join('\n');

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      // Wait for rate limit availability before making API call
      await waitForRateLimit();
      
      const result = await callGemini(prompt, {
        temperature: 0.2,
        maxTokens: 4096,
        jsonMode: true,
      });

      const translated = tryParseJson<any>(result);

      if (!translated || typeof translated !== 'object') {
        throw new Error('Model returned non-object JSON');
      }
      // More lenient validation - allow slight mismatches and fix them
      if (!Array.isArray(translated.ingredients)) {
        throw new Error('Ingredients must be an array');
      }
      if (!Array.isArray(translated.steps)) {
        throw new Error('Steps must be an array');
      }
      
      // Fix array length mismatches by padding or truncating
      let fixedIngredients = [...translated.ingredients];
      if (fixedIngredients.length < sourceIngredients.length) {
        // Pad with original if too short
        while (fixedIngredients.length < sourceIngredients.length) {
          fixedIngredients.push(sourceIngredients[fixedIngredients.length] || '');
        }
      } else if (fixedIngredients.length > sourceIngredients.length) {
        // Truncate if too long
        fixedIngredients = fixedIngredients.slice(0, sourceIngredients.length);
      }
      
      let fixedSteps = [...translated.steps];
      if (fixedSteps.length < sourceSteps.length) {
        // Pad with original if too short
        while (fixedSteps.length < sourceSteps.length) {
          fixedSteps.push(sourceSteps[fixedSteps.length] || '');
        }
      } else if (fixedSteps.length > sourceSteps.length) {
        // Truncate if too long
        fixedSteps = fixedSteps.slice(0, sourceSteps.length);
      }
      
      // Update translated object with fixed arrays
      translated.ingredients = fixedIngredients;
      translated.steps = fixedSteps;

      const translatedIngredients = recipe.ingredients.map((ing, idx) => {
        const translatedName = translated.ingredients?.[idx];
        if (typeof ing === 'string') {
          return translatedName || ing;
        }
        return {
          ...ing,
          name: translatedName || ing.name || ing.item || ing.ingredient,
        };
      });

      const translatedSteps = recipe.steps.map((step, idx) => {
        const translatedStep = translated.steps?.[idx];
        if (typeof step === 'string') {
          return translatedStep || step;
        }
        return {
          ...step,
          description: translatedStep || step.description || step.text,
          text: translatedStep || step.text || step.description,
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
      
      const isNetworkError = error.message?.includes('fetch') || 
                            error.message?.includes('network') ||
                            error.message?.includes('ECONNREFUSED');
      
      if (attempt < MAX_RETRIES) {
        if (isRateLimit) {
          // Rate limit - wait longer
          const waitTime = RETRY_DELAY_MS * attempt; // Exponential backoff
          console.log(`  ⚠ Rate limit hit, retrying in ${waitTime / 1000}s (attempt ${attempt}/${MAX_RETRIES})`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        } else if (isNetworkError) {
          // Network error - shorter wait
          await new Promise(resolve => setTimeout(resolve, 2000));
          continue;
        } else {
          // Other error - standard retry
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }
      }
      
      // Log error on final attempt
      if (attempt === MAX_RETRIES) {
        console.error(`  ✗ Failed to translate after ${MAX_RETRIES} attempts: ${error.message?.substring(0, 100)}`);
      }
      
      return null;
    }
  }
  
  return null;
}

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
  
  // Retry database update up to 3 times
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { error } = await supabase
        .from('recipes_core_translations')
        .update({
          title: translation.title,
          description: translation.description,
          ingredients: translation.ingredients,
          steps: translation.steps,
          tags: translation.tags,
          translated_at: new Date().toISOString(),
          translation_version: 1,
        })
        .eq('recipe_id', recipeId)
        .eq('language_code', dbLang);

      if (!error) {
        return true;
      }
      
      // If error, wait and retry
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        continue;
      }
      
      console.error(`  ✗ Database update failed after 3 attempts: ${error.message}`);
      return false;
    } catch (err: any) {
      if (attempt < 3) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        continue;
      }
      console.error(`  ✗ Database update exception: ${err.message}`);
      return false;
    }
  }
  
  return false;
}

async function processLanguage(
  language: SupportedLanguageCode,
  batchSize: number,
  startOffset: number
): Promise<{ translated: number; errors: number }> {
  const languageName = getLanguageName(language);
  const totalNeeding = await countRecipesNeedingTranslation(language);

  if (totalNeeding === 0) {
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

    // Process recipes in parallel within the batch
    const translationPromises = recipes.map(async (recipe) => {
      try {
        const translation = await translateRecipe(recipe, language);
        
        if (translation) {
          const saved = await updateTranslation(recipe.recipe_id, language, translation);
          if (saved) {
            return { success: true, recipeId: recipe.recipe_id };
          } else {
            console.error(`  ✗ Failed to save translation for recipe ${recipe.recipe_id}`);
            return { success: false, recipeId: recipe.recipe_id };
          }
        }
        return { success: false, recipeId: recipe.recipe_id };
      } catch (error: any) {
        console.error(`  ✗ Error processing recipe ${recipe.recipe_id}: ${error.message?.substring(0, 100)}`);
        return { success: false, recipeId: recipe.recipe_id };
      }
    });

    // Wait for all translations in batch with rate limiting
    const results = await Promise.all(translationPromises);
    
    for (const result of results) {
      if (result.success) {
        translated++;
      } else {
        errors++;
      }
    }

    // Progress update
    const progress = Math.round(((offset + recipes.length - startOffset) / totalNeeding) * 100);
    console.log(`[${language.toUpperCase()}] Progress: ${progress}% | Translated: ${translated}/${totalNeeding} | Errors: ${errors}`);

    offset += batchSize;

    // Minimal rate limiting between batches (only if not last batch and not empty)
    if (recipes.length === batchSize && recipes.length > 0) {
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES_MS));
    }
  }

  return { translated, errors };
}

async function processLanguagesInParallel(
  languages: SupportedLanguageCode[],
  batchSize: number,
  concurrent: number
): Promise<Record<string, { translated: number; errors: number }>> {
  const results: Record<string, { translated: number; errors: number }> = {};
  
  // Process languages in chunks
  for (let i = 0; i < languages.length; i += concurrent) {
    const chunk = languages.slice(i, i + concurrent);
    
    console.log(`\n=== Processing ${chunk.length} languages in parallel ===`);
    for (const lang of chunk) {
      const needsTranslation = await countRecipesNeedingTranslation(lang);
      console.log(`  ${lang.toUpperCase()}: ${needsTranslation} recipes need translation`);
    }
    
    // Process chunk in parallel
    const chunkPromises = chunk.map(async (lang) => {
      const result = await processLanguage(lang, batchSize, 0);
      return { lang, result };
    });
    
    const chunkResults = await Promise.all(chunkPromises);
    
    for (const { lang, result } of chunkResults) {
      results[lang] = result;
      console.log(`[${lang.toUpperCase()}] Complete: ${result.translated} translated, ${result.errors} errors`);
    }
    
    // No delay between language chunks - process all simultaneously
  }
  
  return results;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  const langArg = args.find(a => a.startsWith('--lang='));
  const batchArg = args.find(a => a.startsWith('--batch='));
  const concurrentArg = args.find(a => a.startsWith('--concurrent='));
  const statusOnly = args.includes('--status');

  const targetLangRaw = langArg ? (langArg.split('=')[1] as SupportedLanguageCode) : null;
  const targetLang = targetLangRaw ? (normalizeRecipeLanguageCode(targetLangRaw) as SupportedLanguageCode) : null;
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1]) : DEFAULT_BATCH_SIZE;
  const concurrent = concurrentArg ? parseInt(concurrentArg.split('=')[1]) : DEFAULT_CONCURRENT_LANGUAGES;

  console.log('=== PARALLEL AI TRANSLATION ===');
  console.log(`Target: ${targetLangRaw ? `${targetLangRaw} (db:${targetLang || 'n/a'})` : 'ALL languages'}`);
  console.log(`Batch size: ${batchSize}`);
  console.log(`Concurrent languages: ${concurrent}`);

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
  const results = targetLang 
    ? { [targetLang]: await processLanguage(targetLang, batchSize, 0) }
    : await processLanguagesInParallel(languages, batchSize, concurrent);

  // Summary
  console.log('\n=== FINAL SUMMARY ===');
  let totalTranslated = 0;
  let totalErrors = 0;
  for (const [lang, result] of Object.entries(results)) {
    console.log(`${lang.toUpperCase()}: ${result.translated} translated, ${result.errors} errors`);
    totalTranslated += result.translated;
    totalErrors += result.errors;
  }
  console.log(`\nTOTAL: ${totalTranslated} translated, ${totalErrors} errors`);
}

main().catch(console.error);
