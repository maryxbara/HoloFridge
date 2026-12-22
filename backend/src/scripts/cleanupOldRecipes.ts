/**
 * Cleanup Old Recipes — keep only 5,023 recipes from assignments.json
 *
 * Usage:
 *   tsx src/scripts/cleanupOldRecipes.ts              # dry-run (default)
 *   tsx src/scripts/cleanupOldRecipes.ts --apply       # actually delete
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const APPLY = process.argv.includes('--apply');
const BATCH_SIZE = 200;

const ASSIGNMENTS_PATH = path.resolve(__dirname, 'pexels-matcher/data/assignments.json');
const BACKUP_DIR = path.resolve(__dirname, '../../migration-reports');

interface Assignment {
  recipe_id: string;
  recipe_title: string;
}

async function loadKeepIds(): Promise<Set<string>> {
  const raw = JSON.parse(fs.readFileSync(ASSIGNMENTS_PATH, 'utf-8')) as Assignment[];
  const ids = new Set(raw.map(r => r.recipe_id));
  console.log(`Loaded ${ids.size} recipe IDs to KEEP from assignments.json`);
  return ids;
}

async function exportBackup(keepIds: Set<string>) {
  console.log('\n--- BACKUP: exporting current recipes_core snapshot ---');
  const allIds: string[] = [];
  let from = 0;
  const PAGE = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, tier, image_url, quality_score')
      .range(from, from + PAGE - 1);
    if (error) { console.error('Backup query error:', error.message); break; }
    if (!data || data.length === 0) break;
    allIds.push(...data.map((r: any) => r.id));
    from += data.length;
    if (data.length < PAGE) break;
  }

  const backupPath = path.join(BACKUP_DIR, `recipes_core_backup_${Date.now()}.json`);
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const toDelete = allIds.filter(id => !keepIds.has(id));
  const backup = {
    timestamp: new Date().toISOString(),
    total_in_db: allIds.length,
    keep_count: keepIds.size,
    delete_count: toDelete.length,
    deleted_ids: toDelete,
    kept_ids: [...keepIds],
  };
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2));
  console.log(`  Backup saved: ${backupPath}`);
  console.log(`  Total in DB: ${allIds.length}, To keep: ${keepIds.size}, To delete: ${toDelete.length}`);
  return toDelete;
}

async function getTableCount(table: string): Promise<number> {
  const { count, error } = await supabase
    .from(table)
    .select('*', { count: 'exact', head: true });
  if (error) { console.warn(`  Could not count ${table}: ${error.message}`); return -1; }
  return count ?? 0;
}

async function deleteInBatches(idsToDelete: string[]) {
  let deleted = 0;
  for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
    const batch = idsToDelete.slice(i, i + BATCH_SIZE);
    const { error } = await supabase
      .from('recipes_core')
      .delete()
      .in('id', batch);

    if (error) {
      console.error(`  Batch ${i}-${i + batch.length} error: ${error.message}`);
    } else {
      deleted += batch.length;
      if (deleted % 1000 === 0 || i + BATCH_SIZE >= idsToDelete.length) {
        console.log(`  Deleted ${deleted}/${idsToDelete.length}...`);
      }
    }
  }
  return deleted;
}

async function cleanDependentTables(idsToDelete: string[]) {
  console.log('\n--- Cleaning dependent tables (no FK cascade) ---');

  for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
    const batch = idsToDelete.slice(i, i + BATCH_SIZE);
    await supabase.from('recipe_image_cache').delete().in('recipe_id', batch);
  }
  console.log('  recipe_image_cache: cleaned');

  for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
    const batch = idsToDelete.slice(i, i + BATCH_SIZE);
    await supabase.from('recipe_bookmarks').delete().in('recipe_id', batch);
  }
  console.log('  recipe_bookmarks: cleaned');
}

async function main() {
  console.log('='.repeat(70));
  console.log(APPLY ? 'CLEANUP OLD RECIPES — APPLY MODE' : 'CLEANUP OLD RECIPES — DRY-RUN MODE');
  console.log('='.repeat(70));

  const keepIds = await loadKeepIds();

  // Pre-counts
  console.log('\n--- Current table counts ---');
  const tables = [
    'recipes_core', 'recipe_translations', 'recipe_images_matched',
    'recipe_image_candidates', 'recipe_image_cache', 'recipe_bookmarks',
    'recipe_clusters',
  ];
  const preCounts: Record<string, number> = {};
  for (const t of tables) {
    preCounts[t] = await getTableCount(t);
    console.log(`  ${t}: ${preCounts[t]}`);
  }

  // Export backup
  const idsToDelete = await exportBackup(keepIds);

  if (idsToDelete.length === 0) {
    console.log('\nNothing to delete — DB already contains only our recipes.');
    return;
  }

  if (!APPLY) {
    console.log('\n--- DRY-RUN SUMMARY ---');
    console.log(`  Would delete ${idsToDelete.length} recipes from recipes_core`);
    console.log(`  FK CASCADE would auto-clean: recipe_translations, recipe_images_matched, recipe_image_candidates`);
    console.log(`  FK SET NULL: recipe_clusters.representative_recipe_id`);
    console.log(`  Manual clean: recipe_image_cache, recipe_bookmarks`);
    console.log(`  Remaining after: ${keepIds.size} recipes`);
    console.log('\n  Run with --apply to execute deletion.');
    return;
  }

  // APPLY mode
  console.log(`\n--- Deleting ${idsToDelete.length} old recipes ---`);

  // Clean tables without CASCADE first
  await cleanDependentTables(idsToDelete);

  // Delete from recipes_core (CASCADE handles translations, images_matched, image_candidates)
  const deleted = await deleteInBatches(idsToDelete);
  console.log(`  Deleted ${deleted} recipes from recipes_core`);

  // Post-counts
  console.log('\n--- Post-deletion table counts ---');
  for (const t of tables) {
    const count = await getTableCount(t);
    console.log(`  ${t}: ${preCounts[t]} → ${count}`);
  }

  const finalCount = await getTableCount('recipes_core');
  console.log(`\n${'='.repeat(70)}`);
  console.log(`RESULT: ${finalCount} recipes remain in recipes_core`);
  if (finalCount === keepIds.size) {
    console.log('SUCCESS — exactly 5,023 recipes remain');
  } else {
    console.warn(`WARNING — expected ${keepIds.size}, got ${finalCount}`);
  }
  console.log('='.repeat(70));
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });
