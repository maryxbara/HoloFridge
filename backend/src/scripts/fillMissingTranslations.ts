/**
 * Targeted gap-filler for recipe translations.
 *
 * Unlike batchTranslateRecipes (which scans id windows and stops at the first
 * fully-translated window), this script computes the EXACT set of recipes that
 * are missing a translation for a given language and translates only those,
 * with bounded concurrency. Idempotent and safe to re-run.
 *
 * Usage:
 *   npx tsx src/scripts/fillMissingTranslations.ts --lang=nl[,sv,da,fi,pt] [--concurrency=6]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { translateRecipeContent } from '../services/recipeTranslationService.js';
import { SupportedLanguageCode, normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

/**
 * 24 Nov 2026: Ukrainian is `ua` for the AI and `uk` in the DB. `--lang=uk` used to send "uk" to the
 * translator, which produced British English. Both spellings now translate to Ukrainian and store as `uk`,
 * and a stored `uk` row without any Cyrillic counts as missing, so a re-run repairs it.
 */
const apiLang = (lang: string) => (lang === 'uk' || lang === 'ua' ? 'ua' : lang) as SupportedLanguageCode;
const dbLang = (lang: string) => normalizeRecipeLanguageCode(lang);

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PAGE = 1000;

async function fetchAllRecipes(): Promise<
  Array<{ id: string; title: string; description: string | null; ingredients: any; steps: any; tags: any }>
> {
  const all: any[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, description, ingredients, steps, tags')
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

async function fetchTranslatedIds(lang: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const code = dbLang(lang);
  const cyrillic = /[\u0400-\u04FF]/;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id, title')
      .eq('language_code', code)
      .order('recipe_id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data as { recipe_id: string; title: string | null }[]) {
      // A Ukrainian or Russian row with no Cyrillic in the title is an untranslated copy: redo it.
      if ((code === 'uk' || code === 'ru') && !cyrillic.test(r.title ?? '')) continue;
      ids.add(r.recipe_id);
    }
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return ids;
}

async function translateOne(
  recipe: { id: string; title: string; description: string | null; ingredients: any; steps: any; tags: any },
  language: SupportedLanguageCode
): Promise<boolean> {
  try {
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

    const translated = await translateRecipeContent(content, apiLang(language));

    const { error } = await supabase.from('recipes_core_translations').upsert(
      {
        recipe_id: recipe.id,
        language_code: dbLang(language),
        title: translated.title,
        description: translated.description,
        ingredients: translated.ingredients,
        steps: translated.steps,
        tags: translated.tags,
        translated_at: new Date().toISOString(),
        translation_version: 1,
      },
      { onConflict: 'recipe_id,language_code' }
    );

    if (error) {
      console.error(`  ✗ save ${recipe.id}: ${error.message}`);
      return false;
    }
    return true;
  } catch (e: any) {
    console.error(`  ✗ translate ${recipe.id}: ${e?.message || e}`);
    return false;
  }
}

async function fillLanguage(lang: SupportedLanguageCode, concurrency: number): Promise<void> {
  const [recipes, translatedIds] = await Promise.all([fetchAllRecipes(), fetchTranslatedIds(lang)]);
  const missing = recipes.filter((r) => !translatedIds.has(r.id));
  console.log(`\n[${lang.toUpperCase()}] total=${recipes.length} translated=${translatedIds.size} missing=${missing.length}`);

  let ok = 0;
  let fail = 0;
  let idx = 0;

  async function worker() {
    while (idx < missing.length) {
      const i = idx++;
      const recipe = missing[i];
      const success = await translateOne(recipe, lang);
      if (success) ok++;
      else fail++;
      if ((ok + fail) % 10 === 0 || ok + fail === missing.length) {
        console.log(`[${lang.toUpperCase()}] ${ok + fail}/${missing.length} (ok=${ok} fail=${fail})`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, missing.length) }, worker));
  console.log(`[${lang.toUpperCase()}] DONE ok=${ok} fail=${fail}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const langArg = args.find((a) => a.startsWith('--lang='));
  const concArg = args.find((a) => a.startsWith('--concurrency='));
  const concurrency = concArg ? parseInt(concArg.split('=')[1]) : 6;
  if (!langArg) {
    console.error('Provide --lang=xx[,yy,...]');
    process.exit(1);
  }
  const langs = langArg.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean) as SupportedLanguageCode[];

  for (const lang of langs) {
    // Re-run until no gaps remain (handles transient failures automatically)
    let pass = 0;
    while (true) {
      pass++;
      const translatedIds = await fetchTranslatedIds(lang);
      const recipes = await fetchAllRecipes();
      const remaining = recipes.filter((r) => !translatedIds.has(r.id)).length;
      if (remaining === 0) {
        console.log(`[${lang.toUpperCase()}] 100% complete (${translatedIds.size}/${recipes.length})`);
        break;
      }
      if (pass > 6) {
        console.log(`[${lang.toUpperCase()}] stopping after ${pass - 1} passes, ${remaining} still failing`);
        break;
      }
      await fillLanguage(lang, concurrency);
    }
  }

  console.log('\n=== ALL DONE ===');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
