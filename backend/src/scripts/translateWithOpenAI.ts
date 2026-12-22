/**
 * Translate Recipes with OpenAI
 * Uses OpenAI GPT-4o-mini for faster translation (higher rate limits)
 * 
 * Usage:
 *   npx tsx src/scripts/translateWithOpenAI.ts --lang=XX [--batch=N]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { SUPPORTED_LANGUAGES, SupportedLanguageCode, getLanguageName } from '../utils/languageDetection.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

// Rate limiting - OpenAI has higher limits
const DELAY_BETWEEN_TRANSLATIONS_MS = 500; // 0.5 seconds
const DELAY_BETWEEN_BATCHES_MS = 2000;
const MAX_RETRIES = 3;

interface RecipeToTranslate {
  recipe_id: string;
  title: string;
  description: string | null;
  ingredients: any[];
  steps: any[];
  tags: string[];
}

async function getRecipesNeedingTranslation(
  language: string,
  limit: number,
  offset: number
): Promise<RecipeToTranslate[]> {
  const { data, error } = await supabase
    .from('recipes_core_translations')
    .select('recipe_id, title, description, ingredients, steps, tags')
    .eq('language_code', language)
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
  const { count, error } = await supabase
    .from('recipes_core_translations')
    .select('id', { count: 'exact', head: true })
    .eq('language_code', language)
    .eq('translation_version', 0);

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

  const prompt = `Translate this recipe to ${languageName}. Keep quantities/units/times unchanged. Return JSON only.

{
  "title": "${recipe.title}",
  "description": ${recipe.description ? `"${recipe.description.replace(/"/g, '\\"').substring(0, 500)}"` : 'null'},
  "ingredients": ${JSON.stringify(recipe.ingredients.slice(0, 20).map(i => typeof i === 'string' ? i : (i.name || i.item || '')))},
  "steps": ${JSON.stringify(recipe.steps.slice(0, 15).map(s => typeof s === 'string' ? s : (s.description || s.text || '')))},
  "tags": ${JSON.stringify(recipe.tags.slice(0, 10))}
}

Return translated JSON with same structure.`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens: 2000,
        response_format: { type: 'json_object' },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) throw new Error('Empty response');

      const translated = JSON.parse(content);

      const translatedIngredients = recipe.ingredients.map((ing, idx) => {
        if (typeof ing === 'string') {
          return translated.ingredients?.[idx] || ing;
        }
        return {
          ...ing,
          name: translated.ingredients?.[idx] || ing.name || ing.item,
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
      if (error.status === 429 && attempt < MAX_RETRIES) {
        console.log(` (rate limited, waiting 30s, attempt ${attempt}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, 30000));
        continue;
      }
      console.error(`Translation error:`, error.message || error);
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
    .eq('language_code', language);

  return !error;
}

async function processLanguage(
  language: SupportedLanguageCode,
  batchSize: number
): Promise<void> {
  const languageName = getLanguageName(language);
  const totalNeeding = await countRecipesNeedingTranslation(language);

  console.log(`\n=== ${languageName.toUpperCase()} (${language}) via OpenAI ===`);
  console.log(`Recipes needing translation: ${totalNeeding}`);

  if (totalNeeding === 0) {
    console.log('All recipes already translated!');
    return;
  }

  let translated = 0;
  let errors = 0;
  let offset = 0;

  while (true) {
    const recipes = await getRecipesNeedingTranslation(language, batchSize, offset);
    if (recipes.length === 0) break;

    console.log(`\nBatch at offset ${offset} (${recipes.length} recipes)...`);

    for (const recipe of recipes) {
      process.stdout.write(`  ${recipe.title.substring(0, 35)}...`);

      const translation = await translateRecipe(recipe, language);

      if (translation) {
        const saved = await updateTranslation(recipe.recipe_id, language, translation);
        if (saved) {
          translated++;
          console.log(' ✓');
        } else {
          errors++;
          console.log(' ✗ (save)');
        }
      } else {
        errors++;
        console.log(' ✗');
      }

      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_TRANSLATIONS_MS));
    }

    offset += batchSize;
    const progress = Math.round((offset / totalNeeding) * 100);
    console.log(`Progress: ${progress}% | Done: ${translated} | Errors: ${errors}`);

    await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES_MS));
  }

  console.log(`\nCompleted: ${translated} translated, ${errors} errors`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const langArg = args.find(a => a.startsWith('--lang='));
  const batchArg = args.find(a => a.startsWith('--batch='));

  if (!langArg) {
    console.log('Usage: npx tsx src/scripts/translateWithOpenAI.ts --lang=XX [--batch=N]');
    console.log('Languages: ru, lt, pl, de, ro, it, fr, es');
    return;
  }

  const targetLang = langArg.split('=')[1] as SupportedLanguageCode;
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1]) : 10;

  if (!env.OPENAI_API_KEY) {
    console.error('OPENAI_API_KEY not configured');
    return;
  }

  console.log('=== OPENAI TRANSLATION ===');
  console.log(`Language: ${targetLang}`);
  console.log(`Batch size: ${batchSize}`);

  await processLanguage(targetLang, batchSize);
}

main().catch(console.error);
