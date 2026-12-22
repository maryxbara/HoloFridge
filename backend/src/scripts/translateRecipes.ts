/**
 * Recipe Translation Script
 * 
 * Translates all core recipes to all supported languages using OpenAI.
 * 
 * Supported languages: de, es, fr, it, lt, pl, ro, ru, ua
 * (English is the source language, so no translation needed)
 * 
 * Usage:
 *   npx tsx src/scripts/translateRecipes.ts [--language=de] [--limit=100] [--batch-size=5]
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { fileURLToPath } from 'url';
import { env } from '../config/env.js';

// Initialize clients using env config
const supabaseUrl = env.SUPABASE_URL;
const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const openaiApiKey = env.OPENAI_API_KEY;

if (!openaiApiKey) {
  throw new Error('Missing OPENAI_API_KEY');
}

const supabase: SupabaseClient = createClient(supabaseUrl, supabaseServiceKey);
const openai = new OpenAI({ apiKey: openaiApiKey });

// Supported languages (excluding English which is the source)
const TARGET_LANGUAGES = ['de', 'es', 'fr', 'it', 'lt', 'pl', 'ro', 'ru', 'ua'] as const;
type TargetLanguage = typeof TARGET_LANGUAGES[number];

const LANGUAGE_NAMES: Record<TargetLanguage, string> = {
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  lt: 'Lithuanian',
  pl: 'Polish',
  ro: 'Romanian',
  ru: 'Russian',
  ua: 'Ukrainian',
};

// Configuration
const MODEL = 'gpt-4o-mini';
const BATCH_SIZE = 5; // Number of recipes to translate in parallel
const RATE_LIMIT_DELAY = 200; // ms between batches

interface RecipeCore {
  id: string;
  title: string;
  description: string | null;
  ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: string | null;
    notes: string | null;
  }>;
  steps: Array<{
    number: number;
    description: string;
  }>;
}

interface TranslatedRecipe {
  title: string;
  description: string | null;
  ingredients: Array<{
    name: string;
    quantity: number | null;
    unit: string | null;
    notes: string | null;
  }>;
  steps: Array<{
    number: number;
    description: string;
  }>;
}

/**
 * Translate a single recipe to a target language
 */
async function translateRecipe(
  recipe: RecipeCore,
  targetLanguage: TargetLanguage
): Promise<TranslatedRecipe | null> {
  const languageName = LANGUAGE_NAMES[targetLanguage];
  
  const prompt = `Translate this recipe from English to ${languageName}. 
Keep the JSON structure exactly the same. Only translate the text content.
For ingredients: translate "name", "unit" (if present), and "notes" (if present). Keep "quantity" as-is (numbers).
For steps: translate "description". Keep "number" as-is.

Recipe to translate:
${JSON.stringify({
  title: recipe.title,
  description: recipe.description,
  ingredients: recipe.ingredients,
  steps: recipe.steps,
}, null, 2)}

Return ONLY the translated JSON object, no markdown, no explanation.`;

  try {
    const response = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: `You are a professional recipe translator. Translate recipes accurately to ${languageName}, preserving culinary terminology and measurements. Return only valid JSON.`,
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.3,
      max_tokens: 4000,
    });

    const content = response.choices[0]?.message?.content?.trim();
    if (!content) {
      console.error(`[TRANSLATE] Empty response for recipe ${recipe.id}`);
      return null;
    }

    // Parse JSON response
    let translated: TranslatedRecipe;
    try {
      // Remove markdown code blocks if present
      const jsonStr = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      translated = JSON.parse(jsonStr);
    } catch (parseError) {
      console.error(`[TRANSLATE] JSON parse error for recipe ${recipe.id}:`, parseError);
      console.error('Response was:', content.substring(0, 500));
      return null;
    }

    // Validate structure
    if (!translated.title || !Array.isArray(translated.ingredients) || !Array.isArray(translated.steps)) {
      console.error(`[TRANSLATE] Invalid structure for recipe ${recipe.id}`);
      return null;
    }

    return translated;
  } catch (error: any) {
    console.error(`[TRANSLATE] API error for recipe ${recipe.id}:`, error.message);
    return null;
  }
}

/**
 * Save translation to database
 */
async function saveTranslation(
  recipeId: string,
  language: string,
  translated: TranslatedRecipe
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('recipe_translations')
      .upsert({
        recipe_id: recipeId,
        language,
        title: translated.title,
        description: translated.description,
        ingredients: translated.ingredients,
        steps: translated.steps,
        translation_source: 'openai',
        translation_model: MODEL,
      }, {
        onConflict: 'recipe_id,language',
      });

    if (error) {
      console.error(`[TRANSLATE] DB error saving ${recipeId}/${language}:`, error.message);
      return false;
    }
    return true;
  } catch (error: any) {
    console.error(`[TRANSLATE] Error saving ${recipeId}/${language}:`, error.message);
    return false;
  }
}

/**
 * Get recipes that need translation for a specific language
 */
async function getRecipesToTranslate(
  language: string,
  limit: number
): Promise<RecipeCore[]> {
  // Get core recipes that don't have a translation for this language
  const { data: recipes, error } = await supabase
    .from('recipes_core')
    .select(`
      id,
      title,
      description,
      ingredients,
      steps
    `)
    .eq('tier', 'core')
    .not('id', 'in', 
      supabase
        .from('recipe_translations')
        .select('recipe_id')
        .eq('language', language)
    )
    .limit(limit);

  if (error) {
    console.error(`[TRANSLATE] Error fetching recipes:`, error.message);
    return [];
  }

  return recipes || [];
}

/**
 * Get recipes without translations using a different approach
 */
async function getUntranslatedRecipes(
  language: string,
  limit: number
): Promise<RecipeCore[]> {
  // First get all core recipe IDs
  const { data: coreRecipes, error: coreError } = await supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, steps')
    .eq('tier', 'core')
    .order('quality_score', { ascending: false })
    .limit(limit * 2); // Get more to filter

  if (coreError || !coreRecipes) {
    console.error(`[TRANSLATE] Error fetching core recipes:`, coreError?.message);
    return [];
  }

  // Get existing translations for this language
  const { data: existingTranslations, error: transError } = await supabase
    .from('recipe_translations')
    .select('recipe_id')
    .eq('language', language);

  if (transError) {
    console.error(`[TRANSLATE] Error fetching translations:`, transError.message);
    return [];
  }

  const translatedIds = new Set(existingTranslations?.map(t => t.recipe_id) || []);
  
  // Filter out already translated recipes
  const untranslated = coreRecipes.filter(r => !translatedIds.has(r.id));
  
  return untranslated.slice(0, limit);
}

/**
 * Translate recipes for a specific language
 */
async function translateForLanguage(
  language: TargetLanguage,
  limit: number,
  batchSize: number
): Promise<{ translated: number; failed: number; skipped: number }> {
  console.log(`\n[TRANSLATE] Starting translation to ${LANGUAGE_NAMES[language]} (${language})`);
  
  const stats = { translated: 0, failed: 0, skipped: 0 };
  
  // Get recipes to translate
  const recipes = await getUntranslatedRecipes(language, limit);
  console.log(`[TRANSLATE] Found ${recipes.length} recipes to translate`);
  
  if (recipes.length === 0) {
    console.log(`[TRANSLATE] All recipes already translated for ${language}`);
    return stats;
  }

  // Process in batches
  for (let i = 0; i < recipes.length; i += batchSize) {
    const batch = recipes.slice(i, i + batchSize);
    console.log(`[TRANSLATE] Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(recipes.length / batchSize)}`);
    
    // Translate batch in parallel
    const results = await Promise.all(
      batch.map(async (recipe) => {
        const translated = await translateRecipe(recipe, language);
        if (translated) {
          const saved = await saveTranslation(recipe.id, language, translated);
          if (saved) {
            console.log(`[TRANSLATE] ✓ ${recipe.title} -> ${language}`);
            return 'translated';
          }
          return 'failed';
        }
        return 'failed';
      })
    );

    // Update stats
    results.forEach(result => {
      if (result === 'translated') stats.translated++;
      else stats.failed++;
    });

    // Rate limiting
    if (i + batchSize < recipes.length) {
      await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY));
    }
  }

  console.log(`[TRANSLATE] ${language} complete: ${stats.translated} translated, ${stats.failed} failed`);
  return stats;
}

/**
 * Get current translation stats
 */
async function getTranslationStats(): Promise<void> {
  const { data: stats, error } = await supabase
    .from('recipe_translation_stats')
    .select('*');

  if (error) {
    console.error('[TRANSLATE] Error fetching stats:', error.message);
    return;
  }

  console.log('\n=== TRANSLATION COVERAGE ===');
  console.log('Language | Translated | Total Core | Coverage');
  console.log('-'.repeat(50));
  
  for (const lang of TARGET_LANGUAGES) {
    const langStats = stats?.find(s => s.language === lang);
    if (langStats) {
      console.log(`${lang.padEnd(8)} | ${String(langStats.translated_count).padEnd(10)} | ${String(langStats.total_core_recipes).padEnd(10)} | ${langStats.coverage_percent}%`);
    } else {
      const { count: coreCount } = await supabase
        .from('recipes_core')
        .select('*', { count: 'exact', head: true })
        .eq('tier', 'core');
      console.log(`${lang.padEnd(8)} | 0          | ${String(coreCount || 0).padEnd(10)} | 0%`);
    }
  }
}

/**
 * Main function
 */
async function main() {
  const args = process.argv.slice(2);
  
  // Parse arguments
  const languageArg = args.find(a => a.startsWith('--language='))?.split('=')[1] as TargetLanguage | undefined;
  const limitArg = parseInt(args.find(a => a.startsWith('--limit='))?.split('=')[1] || '10000');
  const batchSizeArg = parseInt(args.find(a => a.startsWith('--batch-size='))?.split('=')[1] || String(BATCH_SIZE));
  const statsOnly = args.includes('--stats');

  if (statsOnly) {
    await getTranslationStats();
    return;
  }

  console.log('=== RECIPE TRANSLATION ===');
  console.log(`Limit: ${limitArg} recipes per language`);
  console.log(`Batch size: ${batchSizeArg}`);
  console.log(`Model: ${MODEL}`);

  // Get initial stats
  await getTranslationStats();

  const languages = languageArg ? [languageArg] : TARGET_LANGUAGES;
  const totalStats = { translated: 0, failed: 0 };

  for (const lang of languages) {
    if (!TARGET_LANGUAGES.includes(lang as TargetLanguage)) {
      console.error(`[TRANSLATE] Invalid language: ${lang}`);
      continue;
    }

    const stats = await translateForLanguage(lang as TargetLanguage, limitArg, batchSizeArg);
    totalStats.translated += stats.translated;
    totalStats.failed += stats.failed;
  }

  console.log('\n=== FINAL RESULTS ===');
  console.log(`Total translated: ${totalStats.translated}`);
  console.log(`Total failed: ${totalStats.failed}`);

  // Get final stats
  await getTranslationStats();
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  main()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Translation failed:', error);
      process.exit(1);
    });
}

export { translateForLanguage, getTranslationStats };
