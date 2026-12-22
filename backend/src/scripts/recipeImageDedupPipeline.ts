/**
 * Recipe image deduplication pipeline
 * - Computes image_hash for primary image (matched url_full or recipe image_url)
 * - Detects duplicates; keeps image for best-matching recipe, assigns fallback + needs_image_review for others
 * - Enforces unique constraint on primary image hash
 *
 * Usage:
 *   npx tsx src/scripts/recipeImageDedupPipeline.ts compute   # Compute hashes, backfill DB
 *   npx tsx src/scripts/recipeImageDedupPipeline.ts dedupe    # Fix duplicates, set needs_image_review
 *   npx tsx src/scripts/recipeImageDedupPipeline.ts enforce    # Create unique index (run after dedupe)
 *   npx tsx src/scripts/recipeImageDedupPipeline.ts run        # compute + dedupe + enforce
 *   npx tsx src/scripts/recipeImageDedupPipeline.ts report      # Print report (duplicates=0, validation)
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import * as crypto from 'crypto';

const supabase: SupabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const BATCH = 200;

function imageHash(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string' || url.trim() === '') return null;
  return crypto.createHash('sha256').update(url.trim()).digest('hex');
}

function imageConfidenceFromScore(score: number | null | undefined): 'high' | 'medium' | 'low' | 'none' {
  if (score == null) return 'none';
  if (score >= 80) return 'high';
  if (score >= 60) return 'medium';
  if (score >= 45) return 'low';
  return 'none';
}

/** Compute and backfill image_hash for recipes_core and recipe_images_matched */
async function computeHashes(): Promise<void> {
  console.log('=== COMPUTE IMAGE HASHES ===\n');

  // 1) Backfill recipe_images_matched.image_hash and image_confidence from url_full and match_score
  const { data: matchedRows } = await supabase
    .from('recipe_images_matched')
    .select('id, url_full, match_score');

  if (matchedRows?.length) {
    let updated = 0;
    for (const row of matchedRows) {
      const hash = imageHash(row.url_full);
      const confidence = row.match_score ?? null;
      const { error } = await supabase
        .from('recipe_images_matched')
        .update({
          image_hash: hash,
          image_confidence: confidence,
        })
        .eq('id', row.id);
      if (!error) updated++;
    }
    console.log(`Updated recipe_images_matched: ${updated} rows (image_hash, image_confidence).`);
  }

  // 2) For each recipe, determine primary image URL and set recipes_core.image_hash
  let offset = 0;
  let totalUpdated = 0;
  while (true) {
    const { data: recipes } = await supabase
      .from('recipes_core')
      .select('id, image_url, matched_image_id, quality_score')
      .range(offset, offset + BATCH - 1);

    if (!recipes?.length) break;

    const matchedIds = recipes.map((r: any) => r.matched_image_id).filter(Boolean);
    let matchedMap: Record<string, { url_full: string; match_score: number }> = {};
    if (matchedIds.length > 0) {
      const { data: imgs } = await supabase
        .from('recipe_images_matched')
        .select('id, url_full, match_score')
        .in('id', matchedIds)
        .eq('status', 'approved');
      if (imgs) {
        matchedMap = imgs.reduce((acc: any, img: any) => {
          acc[img.id] = { url_full: img.url_full, match_score: img.match_score ?? 0 };
          return acc;
        }, {});
      }
    }

    for (const r of recipes) {
      const primaryUrl =
        r.matched_image_id && matchedMap[r.matched_image_id]
          ? matchedMap[r.matched_image_id].url_full
          : r.image_url || null;
      const hash = imageHash(primaryUrl);
      const score =
        r.matched_image_id && matchedMap[r.matched_image_id]
          ? matchedMap[r.matched_image_id].match_score
          : null;
      const confidence = imageConfidenceFromScore(score);

      const { error } = await supabase
        .from('recipes_core')
        .update({ image_hash: hash, image_confidence: confidence })
        .eq('id', r.id);
      if (!error) totalUpdated += 1;
    }

    offset += BATCH;
  }
  console.log(`Updated recipes_core: ${totalUpdated} rows (image_hash, image_confidence).\n`);
}

/** Find duplicate image_hashes and fix: keep best recipe, set others to fallback + needs_image_review */
async function dedupeInline(): Promise<void> {
  console.log('=== DEDUPE PRIMARY IMAGES ===\n');
  const { data: rows } = await supabase
    .from('recipes_core')
    .select('image_hash, id, matched_image_id, quality_score')
    .not('image_hash', 'is', null)
    .neq('image_hash', '');

  const byHash: Record<string, { id: string; matched_image_id: string | null; quality_score: number }[]> = {};
  for (const row of rows || []) {
    const h = row.image_hash as string;
    if (!byHash[h]) byHash[h] = [];
    byHash[h].push({
      id: row.id,
      matched_image_id: row.matched_image_id,
      quality_score: row.quality_score ?? 0,
    });
  }

  const duplicateHashes = Object.entries(byHash).filter(([, arr]) => arr.length > 1);
  let fixed = 0;
  for (const [, recipes] of duplicateHashes) {
    const sorted = [...recipes].sort((a, b) => {
      if (a.matched_image_id && !b.matched_image_id) return -1;
      if (!a.matched_image_id && b.matched_image_id) return 1;
      return (b.quality_score ?? 0) - (a.quality_score ?? 0);
    });
    const loserIds = sorted.slice(1).map((r) => r.id);
    for (const id of loserIds) {
      const { error } = await supabase
        .from('recipes_core')
        .update({
          matched_image_id: null,
          image_url: null,
          image_hash: null,
          image_confidence: 'none',
          needs_image_review: true,
        })
        .eq('id', id);
      if (!error) fixed++;
    }
  }
  console.log(`Fixed ${fixed} recipes (cleared primary image, set needs_image_review=true).\n`);
}

/** Print report: duplicate_image_hash_count = 0, content validation summary */
async function report(): Promise<void> {
  console.log('=== RECIPE IMAGE DEDUP & VALIDATION REPORT ===\n');

  const { data: reportRow } = await supabase.from('recipe_dedup_and_validation_report').select('*').single();
  if (reportRow) {
    console.log('Summary:');
    console.log(`  total_recipes: ${reportRow.total_recipes}`);
    console.log(`  duplicate_image_hash_count: ${reportRow.duplicate_image_hash_count} (should be 0)`);
    console.log(`  needs_image_review_count: ${reportRow.needs_image_review_count}`);
    console.log(`  content_valid_count: ${reportRow.content_valid_count}`);
    console.log(`  content_checked_count: ${reportRow.content_checked_count}`);
    const contentOk =
      reportRow.content_checked_count === 0 ||
      reportRow.content_valid_count === reportRow.content_checked_count;
    console.log(`  content_validation_passing: ${contentOk ? 'yes' : 'no'}`);
    console.log('');
    console.log(
      reportRow.duplicate_image_hash_count === 0 && contentOk
        ? 'OK: duplicates=0 and content validation passing.'
        : 'Fix: run dedupe or address content validation failures.'
    );
    return;
  }

  // Fallback if view does not exist yet
  const { data: dupCount } = await supabase
    .from('recipes_core')
    .select('image_hash')
    .not('image_hash', 'is', null)
    .neq('image_hash', '');
  const hashCounts: Record<string, number> = {};
  for (const r of dupCount || []) {
    const h = r.image_hash as string;
    hashCounts[h] = (hashCounts[h] || 0) + 1;
  }
  const duplicates = Object.values(hashCounts).filter((c) => c > 1).length;
  console.log(`Duplicate image_hash groups: ${duplicates} (should be 0).`);
  console.log('Run migration and report again for full summary.\n');
}

async function main(): Promise<void> {
  const cmd = process.argv[2] || 'report';
  switch (cmd) {
    case 'compute':
      await computeHashes();
      break;
    case 'dedupe':
      await dedupeInline();
      break;
    case 'enforce':
      console.log('Run migration 20260129100001_recipe_image_dedup_unique_index.sql to create unique index.');
      break;
    case 'run':
      await computeHashes();
      await dedupeInline();
      await report();
      console.log('Then run migration 20260129100001_recipe_image_dedup_unique_index.sql to enforce unique index.');
      break;
    case 'report':
      await report();
      break;
    default:
      console.log('Usage:');
      console.log('  npx tsx src/scripts/recipeImageDedupPipeline.ts compute');
      console.log('  npx tsx src/scripts/recipeImageDedupPipeline.ts dedupe');
      console.log('  npx tsx src/scripts/recipeImageDedupPipeline.ts enforce');
      console.log('  npx tsx src/scripts/recipeImageDedupPipeline.ts run');
      console.log('  npx tsx src/scripts/recipeImageDedupPipeline.ts report');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
