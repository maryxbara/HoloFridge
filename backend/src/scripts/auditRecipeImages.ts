/**
 * Audit Recipe Images
 *
 * Runs vision-based analysis on every recipe image:
 *   - Captions the image with GPT-4o-mini vision
 *   - Classifies food-only / people / watermarks
 *   - Computes match score (caption vs title)
 *   - Computes perceptual hash (dHash)
 *   - Clusters near-duplicate images
 *   - Writes results to recipe_image_audit table
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/auditRecipeImages.ts                # full audit
 *   npx tsx src/scripts/auditRecipeImages.ts --batch=100     # audit 100 at a time
 *   npx tsx src/scripts/auditRecipeImages.ts --resume        # skip already-audited recipes
 *   npx tsx src/scripts/auditRecipeImages.ts --report        # just print report from DB
 */

import * as dotenv from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';
import {
  analyzeImageWithVision,
  computeMatchScore,
  computePhash,
  makeDecision,
  clusterByPhash,
  type RecipeRow,
  type AuditResult,
} from '../services/imageAuditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!OPENAI_API_KEY) {
  console.error('Missing OPENAI_API_KEY (needed for vision analysis)');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// --------------- CLI args ---------------

const args = process.argv.slice(2);
const isReport = args.includes('--report');
const isResume = args.includes('--resume');
const batchArg = args.find(a => a.startsWith('--batch='));
const BATCH_SIZE = batchArg ? parseInt(batchArg.split('=')[1]) : 5023;
const CONCURRENCY = 10;

// --------------- Report ---------------

async function printReport(): Promise<void> {
  console.log('\n═══ RECIPE IMAGE AUDIT REPORT ═══\n');

  const { count: totalCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('core_exclude', false);

  const { count: auditedCount } = await supabase
    .from('recipe_image_audit')
    .select('id', { count: 'exact', head: true });

  const { data: decisions } = await supabase
    .from('recipe_image_audit')
    .select('decision');

  // Count decisions manually
  const counts = { keep: 0, replace: 0, manual_review: 0, pending: 0 };
  for (const row of decisions || []) {
    const d = row.decision as keyof typeof counts;
    if (d in counts) counts[d]++;
  }

  console.log(`Total recipes:     ${totalCount}`);
  console.log(`Audited:           ${auditedCount}`);
  console.log(`  KEEP:            ${counts.keep}`);
  console.log(`  REPLACE:         ${counts.replace}`);
  console.log(`  MANUAL_REVIEW:   ${counts.manual_review}`);
  console.log(`  PENDING:         ${counts.pending}`);

  // Worst 20 by match_score
  const { data: worst } = await supabase
    .from('recipe_image_audit')
    .select('recipe_id, match_score, is_food, ai_caption, decision')
    .order('match_score', { ascending: true })
    .limit(20);

  if (worst && worst.length > 0) {
    console.log('\nWorst 20 by match_score:');
    for (const w of worst) {
      // Get title
      const { data: r } = await supabase
        .from('recipes_core')
        .select('title')
        .eq('id', w.recipe_id)
        .single();
      console.log(`  [${w.match_score}] ${w.decision} | food=${w.is_food} | "${r?.title}" → "${w.ai_caption?.slice(0, 60)}"`);
    }
  }

  // Duplicate groups
  const { data: dups } = await supabase
    .from('recipe_image_audit')
    .select('duplicate_group_id, recipe_id')
    .not('duplicate_group_id', 'is', null);

  const groups = new Map<string, number>();
  for (const d of dups || []) {
    groups.set(d.duplicate_group_id, (groups.get(d.duplicate_group_id) || 0) + 1);
  }
  const dupGroupCount = [...groups.values()].filter(v => v > 1).length;
  console.log(`\nDuplicate image groups: ${dupGroupCount}`);

  console.log('\n═══ END REPORT ═══\n');
}

// --------------- Main audit ---------------

async function runAudit(): Promise<void> {
  console.log('═══ RECIPE IMAGE AUDIT ═══\n');

  // Fetch recipes
  let query = supabase
    .from('recipes_core')
    .select('id, title, cuisine, meal_type, ingredients, image_url, image_locked')
    .eq('core_exclude', false)
    .not('image_url', 'is', null)
    .order('quality_score', { ascending: false });

  if (isResume) {
    const { data: auditedIds } = await supabase
      .from('recipe_image_audit')
      .select('recipe_id');
    const done = new Set((auditedIds || []).map(r => r.recipe_id));
    console.log(`Resuming: ${done.size} already audited, skipping those.\n`);
    // We'll filter in JS since Supabase doesn't support NOT IN easily for large sets
    var skipSet = done;
  }

  const { data: recipes, error } = await query.limit(BATCH_SIZE);

  if (error || !recipes) {
    console.error('Failed to fetch recipes:', error?.message);
    process.exit(1);
  }

  let toAudit = recipes as RecipeRow[];
  if (isResume && skipSet!) {
    toAudit = toAudit.filter(r => !skipSet.has(r.id));
  }

  console.log(`Recipes to audit: ${toAudit.length}\n`);

  const allResults: AuditResult[] = [];
  let processed = 0;
  let errors = 0;

  // Process in concurrent batches
  for (let i = 0; i < toAudit.length; i += CONCURRENCY) {
    const batch = toAudit.slice(i, i + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map(async (recipe) => {
        if (!recipe.image_url) return null;

        try {
          // Vision analysis
          const analysis = await analyzeImageWithVision(openai, recipe.image_url);

          // Match score
          const matchScore = computeMatchScore(analysis.caption, recipe.title);

          // pHash
          let phash = '';
          try {
            phash = await computePhash(recipe.image_url);
          } catch (e: any) {
            console.error(`  [PHASH ERROR] ${recipe.id}: ${e.message}`);
          }

          // Decision
          const decision = makeDecision(analysis, matchScore);

          const result: AuditResult = {
            recipeId: recipe.id,
            imageUrl: recipe.image_url,
            caption: analysis.caption,
            matchScore,
            isFoodScore: analysis.isFoodScore,
            isFood: analysis.isFood,
            hasPeople: analysis.hasPeople,
            hasTextWatermark: analysis.hasTextWatermark,
            phash,
            decision,
          };

          allResults.push(result);
          return result;
        } catch (e: any) {
          errors++;
          console.error(`  [ERROR] ${recipe.id} "${recipe.title}": ${e.message}`);
          return null;
        }
      })
    );

    processed += batch.length;
    const validResults = results
      .filter((r): r is PromiseFulfilledResult<AuditResult | null> => r.status === 'fulfilled' && r.value !== null)
      .map(r => r.value!);

    // Write batch to DB
    if (validResults.length > 0) {
      const rows = validResults.map(r => ({
        recipe_id: r.recipeId,
        image_url: r.imageUrl,
        ai_caption: r.caption,
        match_score: r.matchScore,
        is_food_score: r.isFoodScore,
        is_food: r.isFood,
        has_people: r.hasPeople,
        has_text_watermark: r.hasTextWatermark,
        phash: r.phash,
        decision: r.decision,
        audit_model: 'gpt-4o-mini',
        audited_at: new Date().toISOString(),
      }));

      const { error: upsertError } = await supabase
        .from('recipe_image_audit')
        .upsert(rows, { onConflict: 'recipe_id' });

      if (upsertError) {
        console.error(`  [DB ERROR] Upsert failed: ${upsertError.message}`);
      }
    }

    const keepCount = validResults.filter(r => r.decision === 'keep').length;
    const replaceCount = validResults.filter(r => r.decision === 'replace').length;
    const reviewCount = validResults.filter(r => r.decision === 'manual_review').length;

    console.log(
      `[${processed}/${toAudit.length}] +${validResults.length} audited ` +
      `(keep=${keepCount}, replace=${replaceCount}, review=${reviewCount}, errors=${errors})`
    );

    // Rate-limit: ~10 vision calls at a time, add small delay
    if (i + CONCURRENCY < toAudit.length) {
      await sleep(500);
    }
  }

  // Phase 2: Cluster duplicates by phash
  console.log('\nClustering near-duplicate images by phash...');
  const hashItems = allResults
    .filter(r => r.phash && r.phash.length === 16)
    .map(r => ({ recipeId: r.recipeId, phash: r.phash }));

  const clusters = clusterByPhash(hashItems, 5);
  let dupCount = 0;

  for (const [groupId, recipeIds] of clusters) {
    dupCount += recipeIds.length;
    const { error: dupErr } = await supabase
      .from('recipe_image_audit')
      .update({ duplicate_group_id: groupId })
      .in('recipe_id', recipeIds);

    if (dupErr) {
      console.error(`  [DUP ERROR] Failed to tag group ${groupId}: ${dupErr.message}`);
    }
  }

  console.log(`Tagged ${dupCount} recipes in ${clusters.size} duplicate groups.`);

  // Summary
  const summary = {
    total: toAudit.length,
    audited: allResults.length,
    errors,
    keep: allResults.filter(r => r.decision === 'keep').length,
    replace: allResults.filter(r => r.decision === 'replace').length,
    manual_review: allResults.filter(r => r.decision === 'manual_review').length,
    duplicateGroups: clusters.size,
    duplicateRecipes: dupCount,
  };

  console.log('\n═══ AUDIT SUMMARY ═══');
  console.log(JSON.stringify(summary, null, 2));
  console.log('═══ DONE ═══\n');
}

// --------------- Entry point ---------------

(async () => {
  try {
    if (isReport) {
      await printReport();
    } else {
      await runAudit();
    }
  } catch (e: any) {
    console.error('Fatal error:', e);
    process.exit(1);
  }
})();
