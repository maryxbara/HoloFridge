/**
 * Finish Last 8 Translations
 * Finds and translates the remaining recipes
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

// Gemini API rate limiting
const GEMINI_RATE_LIMIT = 15; // requests per minute
const GEMINI_WINDOW_MS = 60000; // 1 minute window
let globalRequestCount = 0;
let globalRequestWindow = Date.now();
const rateLimitLock = { locked: false };

async function waitForRateLimit(): Promise<void> {
  while (rateLimitLock.locked) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  
  rateLimitLock.locked = true;
  
  try {
    const now = Date.now();
    
    if (now - globalRequestWindow >= GEMINI_WINDOW_MS) {
      globalRequestCount = 0;
      globalRequestWindow = now;
    }
    
    const elapsed = now - globalRequestWindow;
    
    if (globalRequestCount >= GEMINI_RATE_LIMIT) {
      const timeUntilReset = GEMINI_WINDOW_MS - elapsed;
      if (timeUntilReset > 0) {
        console.log(`⏳ Rate limit reached, waiting ${Math.ceil(timeUntilReset / 1000)}s...`);
        await new Promise(resolve => setTimeout(resolve, timeUntilReset));
        globalRequestCount = 0;
        globalRequestWindow = Date.now();
        return;
      } else {
        globalRequestCount = 0;
        globalRequestWindow = now;
      }
    }
    
    const minTimeBetweenRequests = GEMINI_WINDOW_MS / GEMINI_RATE_LIMIT;
    const expectedTimeForNextRequest = globalRequestCount * minTimeBetweenRequests;
    const waitTime = expectedTimeForNextRequest - elapsed;
    
    if (waitTime > 0 && waitTime < 1000) {
      await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 500)));
    } else if (waitTime >= 1000) {
      await new Promise(resolve => setTimeout(resolve, Math.min(waitTime, 2000)));
    }
    
    globalRequestCount++;
  } finally {
    rateLimitLock.locked = false;
  }
}

function tryParseJson<T>(text: string): T | null {
  try {
    // Remove markdown code blocks if present
    let cleaned = text.trim();
    if (cleaned.startsWith('```json')) {
      cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
    } else if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```\s*/i, '').replace(/\s*```$/i, '');
    }
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

async function translateRecipe(recipe: any, language: SupportedLanguageCode): Promise<any | null> {
  const languageName = getLanguageName(language);
  const dbLang = normalizeRecipeLanguageCode(language);
  
  // Get English translation as source
  const { data: englishTranslation } = await supabase
    .from('recipes_core_translations')
    .select('*')
    .eq('recipe_id', recipe.id)
    .eq('language_code', 'en')
    .single();
  
  if (!englishTranslation) {
    console.log(`  ⚠ No English translation found for recipe ${recipe.id}`);
    return null;
  }
  
  const sourceIngredients = Array.isArray(englishTranslation.ingredients)
    ? englishTranslation.ingredients.map((ing: any) => typeof ing === 'string' ? ing : (ing.name || ing.item || ing.ingredient || ''))
    : [];
  const sourceSteps = Array.isArray(englishTranslation.steps)
    ? englishTranslation.steps.map((step: any) => typeof step === 'string' ? step : (step.description || step.text || ''))
    : [];
  
  const sourcePayload = {
    title: englishTranslation.title,
    description: englishTranslation.description || '',
    ingredients: sourceIngredients,
    steps: sourceSteps,
    tags: englishTranslation.tags || [],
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
  
  const MAX_RETRIES = 5;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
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
      
      if (!Array.isArray(translated.ingredients)) {
        throw new Error('Ingredients must be an array');
      }
      if (!Array.isArray(translated.steps)) {
        throw new Error('Steps must be an array');
      }
      
      // Fix array length mismatches
      let fixedIngredients = [...translated.ingredients];
      if (fixedIngredients.length < sourceIngredients.length) {
        while (fixedIngredients.length < sourceIngredients.length) {
          fixedIngredients.push(sourceIngredients[fixedIngredients.length] || '');
        }
      } else if (fixedIngredients.length > sourceIngredients.length) {
        fixedIngredients = fixedIngredients.slice(0, sourceIngredients.length);
      }
      
      let fixedSteps = [...translated.steps];
      if (fixedSteps.length < sourceSteps.length) {
        while (fixedSteps.length < sourceSteps.length) {
          fixedSteps.push(sourceSteps[fixedSteps.length] || '');
        }
      } else if (fixedSteps.length > sourceSteps.length) {
        fixedSteps = fixedSteps.slice(0, sourceSteps.length);
      }
      
      translated.ingredients = fixedIngredients;
      translated.steps = fixedSteps;
      
      const translatedIngredients = recipe.ingredients.map((ing: any, idx: number) => {
        const translatedName = translated.ingredients?.[idx];
        if (typeof ing === 'string') {
          return translatedName || ing;
        }
        return {
          ...ing,
          name: translatedName || ing.name || ing.item || ing.ingredient,
        };
      });
      
      const translatedSteps = recipe.steps.map((step: any, idx: number) => {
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
      
      // Save translation
      const { error: saveError } = await supabase
        .from('recipes_core_translations')
        .upsert({
          recipe_id: recipe.id,
          language_code: dbLang,
          title: translated.title || recipe.title,
          description: translated.description || recipe.description,
          ingredients: translatedIngredients,
          steps: translatedSteps,
          tags: translated.tags || recipe.tags,
          translation_version: 1,
        }, {
          onConflict: 'recipe_id,language_code'
        });
      
      if (saveError) {
        throw new Error(`Failed to save: ${saveError.message}`);
      }
      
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
      
      if (attempt < MAX_RETRIES) {
        if (isRateLimit) {
          const waitTime = 15000 * attempt;
          console.log(`  ⚠ Rate limit hit, retrying in ${waitTime / 1000}s (attempt ${attempt}/${MAX_RETRIES})`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        } else {
          await new Promise(resolve => setTimeout(resolve, 2000));
          continue;
        }
      }
      if (attempt === MAX_RETRIES) {
        console.error(`  ✗ Failed to translate after ${MAX_RETRIES} attempts: ${error.message?.substring(0, 100)}`);
      }
      return null;
    }
  }
  
  return null;
}

async function main() {
  console.log('🔍 Finding recipes missing translations...\n');
  
  // Get all recipes
  const { data: allRecipes, error: recipesError } = await supabase
    .from('recipes_core')
    .select('id, title, ingredients, steps, tags, description')
    .order('id');
  
  if (recipesError || !allRecipes) {
    console.error('Failed to fetch recipes:', recipesError);
    process.exit(1);
  }
  
  console.log(`Total recipes: ${allRecipes.length}\n`);
  
  // Find missing translations for each language
  const missingTranslations: Array<{ recipeId: string; recipeTitle: string; language: SupportedLanguageCode; dbLang: string }> = [];
  
  for (const lang of TARGET_LANGUAGES) {
    const dbLang = normalizeRecipeLanguageCode(lang);
    const { data: translated } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id')
      .eq('language_code', dbLang)
      .eq('translation_version', 1);
    
    const translatedIds = new Set((translated || []).map(t => t.recipe_id));
    const missing = allRecipes.filter(r => !translatedIds.has(r.id));
    
    if (missing.length > 0) {
      console.log(`${getLanguageName(lang)} (${lang}): ${missing.length} missing`);
      for (const recipe of missing) {
        missingTranslations.push({
          recipeId: recipe.id,
          recipeTitle: recipe.title,
          language: lang,
          dbLang: dbLang,
        });
      }
    }
  }
  
  if (missingTranslations.length === 0) {
    console.log('\n✅ All translations complete!');
    return;
  }
  
  console.log(`\n📝 Found ${missingTranslations.length} missing translations\n`);
  console.log('Starting translation...\n');
  
  let successCount = 0;
  let errorCount = 0;
  
  for (const { recipeId, recipeTitle, language } of missingTranslations) {
    const recipe = allRecipes.find(r => r.id === recipeId);
    if (!recipe) continue;
    
    console.log(`[${language.toUpperCase()}] Translating: ${recipeTitle} (${recipeId})`);
    
    const result = await translateRecipe(recipe, language);
    
    if (result) {
      console.log(`  ✅ Translated successfully`);
      successCount++;
    } else {
      console.log(`  ❌ Translation failed`);
      errorCount++;
    }
  }
  
  console.log(`\n✅ Complete!`);
  console.log(`   Success: ${successCount}`);
  console.log(`   Errors: ${errorCount}`);
  console.log(`   Total: ${missingTranslations.length}`);
}

main().catch(console.error);
