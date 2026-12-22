/**
 * Load the reviewed ingredient catalog artifact into
 * public.ingredient_catalog.
 *
 * ⚠️ Never run automatically. This is the only thing that writes the table,
 * and it writes exactly what `src/data/ingredientCatalog.json` says — the file
 * that was reviewed — so a load is reproducible from the repository rather
 * than from whatever a model happened to answer that day.
 *
 *   cd backend
 *   npm run ingredients:load -- --dry-run   # validate the artifact only
 *   npm run ingredients:load                # upsert on canonical_key
 *   npm run ingredients:load -- --prune     # also delete rows the artifact dropped
 *
 * Required env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SUPPORTED_LANGUAGES } from '../utils/languageDetection.js';

dotenv.config();

const LANGUAGES = Object.keys(SUPPORTED_LANGUAGES);
const HERE = dirname(fileURLToPath(import.meta.url));
const ARTIFACT_FILE = resolve(HERE, '../data/ingredientCatalog.json');
const BATCH_SIZE = 500;

const DRY_RUN = process.argv.includes('--dry-run');
const PRUNE = process.argv.includes('--prune');

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

interface CatalogEntry {
  canonical_key: string;
  name_en: string;
  name_i18n: Record<string, string>;
  search_i18n: Record<string, string>;
  category: string | null;
  popularity_rank: number;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  source: 'dictionary' | 'catalog';
}

/**
 * Refuse to write an artifact that would reintroduce the bug: a duplicate
 * canonical key, a missing English name, or a searchable text that lost its
 * English entry (the per-item fallback every language leans on).
 */
function validate(entries: CatalogEntry[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (!entry.canonical_key) problems.push('an entry has no canonical_key');
    else if (seen.has(entry.canonical_key)) problems.push(`duplicate canonical_key ${entry.canonical_key}`);
    else seen.add(entry.canonical_key);

    if (!entry.name_en?.trim()) problems.push(`${entry.canonical_key} has no English name`);
    if (!entry.name_i18n?.en) problems.push(`${entry.canonical_key} has no name_i18n.en`);
    if (!entry.search_i18n?.en) problems.push(`${entry.canonical_key} has no search_i18n.en`);
    if (entry.source !== 'dictionary' && entry.source !== 'catalog') {
      problems.push(`${entry.canonical_key} has an unknown source "${entry.source}"`);
    }
  }

  return problems;
}

async function main() {
  const artifact = JSON.parse(readFileSync(ARTIFACT_FILE, 'utf8')) as {
    languages?: string[];
    entries: CatalogEntry[];
  };
  const entries = artifact.entries ?? [];

  console.log(`Read ${entries.length} entries from ${ARTIFACT_FILE}`);

  const problems = validate(entries);
  if (problems.length > 0) {
    console.error(`Artifact is not loadable (${problems.length} problems):`);
    for (const problem of problems.slice(0, 20)) console.error(`  - ${problem}`);
    process.exit(1);
  }

  const complete = entries.filter((entry) =>
    LANGUAGES.every((language) => entry.name_i18n[language]),
  );
  console.log(
    `Coverage: ${complete.length}/${entries.length} entries have names in all ${LANGUAGES.length} languages.`,
  );
  for (const entry of entries) {
    const missing = LANGUAGES.filter((language) => !entry.name_i18n[language]);
    if (missing.length > 0) {
      console.log(`  falls back to English for ${missing.join(', ')}: ${entry.name_en}`);
    }
  }

  if (DRY_RUN) {
    console.log('\nDry run — artifact is valid, nothing written.');
    return;
  }

  let written = 0;
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = entries.slice(i, i + BATCH_SIZE);
    const { error } = await supabase
      .from('ingredient_catalog')
      .upsert(batch, { onConflict: 'canonical_key' });
    if (error) throw new Error(`batch ${i / BATCH_SIZE + 1} failed: ${error.message}`);
    written += batch.length;
    console.log(`  upserted ${written}/${entries.length}`);
  }

  if (PRUNE) {
    const keys = new Set(entries.map((entry) => entry.canonical_key));
    const { data, error } = await supabase.from('ingredient_catalog').select('canonical_key');
    if (error) throw new Error(`prune read failed: ${error.message}`);
    const orphans = (data ?? [])
      .map((row) => row.canonical_key as string)
      .filter((key) => !keys.has(key));
    if (orphans.length > 0) {
      const { error: deleteError } = await supabase
        .from('ingredient_catalog')
        .delete()
        .in('canonical_key', orphans);
      if (deleteError) throw new Error(`prune failed: ${deleteError.message}`);
      console.log(`  pruned ${orphans.length} rows no longer in the artifact`);
    }
  }

  console.log(`\nDone. ${written} rows in public.ingredient_catalog.`);
}

main().catch((error) => {
  console.error('Load failed:', error);
  process.exit(1);
});
