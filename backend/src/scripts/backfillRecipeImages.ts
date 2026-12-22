/**
 * Backfill Recipe Images — Master Orchestrator
 *
 * Single entry point to run the full image fix pipeline in phases.
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=audit              # Phase 1: Vision audit
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=audit --resume     # Resume audit
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=seed-registry      # Seed registry with KEEP images
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=replace            # Phase 2: Pexels replacement
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=replace --batch=200 --offset=0
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=generate           # Phase 3: AI generation
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=generate --batch=50
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=report             # Print status report
 *   npx tsx src/scripts/backfillRecipeImages.ts --phase=lock-good          # Lock all KEEP images
 */

import * as dotenv from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { seedRegistryFromExisting } from '../services/imageRegistryService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// --------------- CLI parsing ---------------

const args = process.argv.slice(2);
const phaseArg = args.find(a => a.startsWith('--phase='));
const phase = phaseArg ? phaseArg.split('=')[1] : null;

if (!phase) {
  console.log(`
Usage: npx tsx src/scripts/backfillRecipeImages.ts --phase=<phase> [options]

Phases:
  audit           Run vision audit on all recipes (Phase 1)
  seed-registry   Seed image registry with KEEP images from audit
  replace         Pexels re-match for REPLACE recipes (Phase 2)
  generate        AI generation for remaining failures (Phase 3)
  report          Print current status report
  lock-good       Lock all KEEP images (image_locked = true)

Options:
  --batch=N       Process N recipes at a time
  --offset=N      Skip first N recipes
  --resume        Skip already-processed recipes
  --dry-run       Don't write to DB
`);
  process.exit(0);
}

// --------------- Report ---------------

async function printReport(): Promise<void> {
  console.log('\n═══ BACKFILL STATUS REPORT ═══\n');

  // Total recipes
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('core_exclude', false);

  // Audit status
  const { count: auditedCount } = await supabase
    .from('recipe_image_audit')
    .select('id', { count: 'exact', head: true });

  const { data: auditDecisions } = await supabase
    .from('recipe_image_audit')
    .select('decision');

  const decisions = { keep: 0, replace: 0, manual_review: 0, pending: 0 };
  for (const row of auditDecisions || []) {
    const d = row.decision as keyof typeof decisions;
    if (d in decisions) decisions[d]++;
  }

  // Registry
  const { count: registryCount } = await supabase
    .from('recipe_image_registry')
    .select('id', { count: 'exact', head: true });

  // Locked
  const { count: lockedCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('image_locked', true);

  // Image sources
  const { data: sources } = await supabase
    .from('recipe_image_registry')
    .select('image_source');

  const sourceCounts: Record<string, number> = {};
  for (const row of sources || []) {
    sourceCounts[row.image_source] = (sourceCounts[row.image_source] || 0) + 1;
  }

  console.log(`Total recipes (core_exclude=false): ${totalRecipes}`);
  console.log(`\nAudit phase:`);
  console.log(`  Audited:         ${auditedCount}/${totalRecipes}`);
  console.log(`  KEEP:            ${decisions.keep}`);
  console.log(`  REPLACE:         ${decisions.replace}`);
  console.log(`  MANUAL_REVIEW:   ${decisions.manual_review}`);
  console.log(`  PENDING:         ${decisions.pending}`);

  console.log(`\nRegistry:`);
  console.log(`  Registered:      ${registryCount}`);
  for (const [src, cnt] of Object.entries(sourceCounts)) {
    console.log(`    ${src}: ${cnt}`);
  }

  console.log(`\nLocked images:     ${lockedCount}`);

  // Remaining work
  const remainReplace = decisions.replace;
  const remainReview = decisions.manual_review;
  console.log(`\nRemaining work:`);
  console.log(`  Need Pexels re-match:  ${remainReplace}`);
  console.log(`  Need AI gen / review:  ${remainReview}`);
  console.log(`  Unaudited:             ${(totalRecipes || 0) - (auditedCount || 0)}`);

  console.log('\n═══ END REPORT ═══\n');
}

// --------------- Seed registry ---------------

async function runSeedRegistry(): Promise<void> {
  console.log('═══ SEEDING IMAGE REGISTRY ═══\n');
  const count = await seedRegistryFromExisting(supabase, { onlyKeep: true });
  console.log(`Seeded ${count} images into registry.\n`);
}

// --------------- Lock good images ---------------

async function lockGoodImages(): Promise<void> {
  console.log('═══ LOCKING KEEP IMAGES ═══\n');

  const { data: keepIds } = await supabase
    .from('recipe_image_audit')
    .select('recipe_id')
    .eq('decision', 'keep');

  if (!keepIds || keepIds.length === 0) {
    console.log('No KEEP decisions found. Run audit first.');
    return;
  }

  const ids = keepIds.map(r => r.recipe_id);
  const CHUNK = 200;
  let locked = 0;

  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const { error } = await supabase
      .from('recipes_core')
      .update({ image_locked: true })
      .in('id', chunk);

    if (error) {
      console.error(`Error locking chunk ${i}: ${error.message}`);
    } else {
      locked += chunk.length;
    }
  }

  console.log(`Locked ${locked} recipe images.\n`);
}

// --------------- Delegate to sub-scripts ---------------

async function runSubScript(scriptName: string, extraArgs: string[]): Promise<void> {
  const { execSync } = await import('child_process');
  const scriptPath = resolve(__dirname, scriptName);
  const cmd = `npx tsx "${scriptPath}" ${extraArgs.join(' ')}`;
  console.log(`Running: ${cmd}\n`);

  try {
    execSync(cmd, {
      stdio: 'inherit',
      cwd: resolve(__dirname, '../..'),
      env: process.env,
    });
  } catch (e: any) {
    console.error(`Sub-script failed with exit code ${e.status}`);
    process.exit(e.status || 1);
  }
}

// --------------- Main ---------------

(async () => {
  try {
    // Forward extra args (--batch, --offset, --resume, --dry-run)
    const passthrough = args.filter(a => !a.startsWith('--phase='));

    switch (phase) {
      case 'audit':
        await runSubScript('auditRecipeImages.ts', passthrough);
        break;

      case 'seed-registry':
        await runSeedRegistry();
        break;

      case 'replace':
        await runSubScript('imageReplacementPipeline.ts', passthrough);
        break;

      case 'generate':
        await runSubScript('generateRecipeImage.ts', passthrough);
        break;

      case 'report':
        await printReport();
        break;

      case 'lock-good':
        await lockGoodImages();
        break;

      default:
        console.error(`Unknown phase: ${phase}`);
        process.exit(1);
    }
  } catch (e: any) {
    console.error('Fatal error:', e);
    process.exit(1);
  }
})();
