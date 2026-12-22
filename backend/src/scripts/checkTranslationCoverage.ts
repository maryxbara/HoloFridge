/**
 * Check translation coverage for all 10931 recipes across all supported languages.
 * Reports per-language counts and optionally exports missing recipe IDs (no data changed).
 *
 * Run from backend dir: npm run check:translation-coverage
 * Or: npx tsx src/scripts/checkTranslationCoverage.ts
 * Optional: CHECK_LANG=ua node ... to report only one language (use DB code: en, de, es, fr, it, lt, pl, ro, ru, uk).
 * Optional: EXPORT_MISSING=1 to print missing recipe IDs for each language (for translation pipelines).
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// DB language_code values in recipes_core_translations (Ukrainian stored as 'uk')
const LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'German' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'it', label: 'Italian' },
  { code: 'lt', label: 'Lithuanian' },
  { code: 'pl', label: 'Polish' },
  { code: 'ro', label: 'Romanian' },
  { code: 'ru', label: 'Russian' },
  { code: 'uk', label: 'Ukrainian' },
];

const PAGE_SIZE = 1000;
const EXPORT_MISSING = process.env.EXPORT_MISSING === '1';
const CHECK_LANG = process.env.CHECK_LANG; // e.g. ua or uk

async function getAllRecipeIds(): Promise<string[]> {
  const ids: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id')
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`recipes_core fetch: ${error.message}`);
    if (!data?.length) break;
    ids.push(...data.map((r: { id: string }) => r.id));
    offset += PAGE_SIZE;
    if (data.length < PAGE_SIZE) break;
  }
  return ids;
}

async function getTranslatedRecipeIdsByLang(langCode: string): Promise<Set<string>> {
  const set = new Set<string>();
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core_translations')
      .select('recipe_id')
      .eq('language_code', langCode)
      .order('recipe_id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`translations fetch ${langCode}: ${error.message}`);
    if (!data?.length) break;
    data.forEach((r: { recipe_id: string }) => set.add(r.recipe_id));
    offset += PAGE_SIZE;
    if (data.length < PAGE_SIZE) break;
  }
  return set;
}

async function main() {
  console.log('=== Translation coverage (all recipes_core) ===\n');

  const allIds = await getAllRecipeIds();
  const total = allIds.length;
  console.log(`Total recipes: ${total}\n`);

  const languagesToCheck = CHECK_LANG
    ? LANGUAGES.filter((l) => l.code === CHECK_LANG || (CHECK_LANG === 'ua' && l.code === 'uk'))
    : LANGUAGES;

  for (const { code, label } of languagesToCheck) {
    const translated = await getTranslatedRecipeIdsByLang(code);
    const missing = allIds.filter((id) => !translated.has(id));
    const translatedCount = translated.size;
    const missingCount = missing.length;
    const pct = total > 0 ? ((translatedCount / total) * 100).toFixed(1) : '0';

    console.log(`${label} (${code}): ${translatedCount}/${total} translated (${pct}%), ${missingCount} missing`);

    if (EXPORT_MISSING && missing.length > 0) {
      console.log(`  Missing recipe IDs (first 50): ${missing.slice(0, 50).join(', ')}${missing.length > 50 ? '...' : ''}`);
      if (missing.length > 50) console.log(`  ... and ${missing.length - 50} more`);
    }
  }

  console.log('\n=== End report ===');
}

main().catch(console.error);
