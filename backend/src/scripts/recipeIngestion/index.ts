/**
 * Recipe Pipeline CLI
 * 
 * Unified command-line interface for recipe database management:
 * - Import recipes from sources
 * - Normalize imported recipes
 * - Deduplicate recipes
 * - Score recipe quality
 * - Build core selection
 * - Manage image generation queue
 * 
 * Usage:
 *   npx ts-node src/scripts/recipeIngestion/index.ts <command> [options]
 * 
 * Commands:
 *   import --source=wikibooks|archive [--limit=N] [--dry-run]
 *   normalize [--batch=N] [--status=imported]
 *   dedupe [--fuzzy-threshold=0.85] [--ingredient-threshold=0.9]
 *   score [--batch=N]
 *   build-core [--target=2000] [--min-score=40] [--no-clear]
 *   images [init|stats|process|reset] [--batch=N]
 *   stats
 *   full-pipeline [--limit=N] [--target=N]
 */

import { ingestWikibooks } from './wikibooksIngestion.js';
import { ingestArchive } from './archiveIngestion.js';
import { normalizeAllRecipes, retagDietBooleans } from '../../services/recipeNormalization.js';
import { deduplicateRecipes, getDuplicateStats } from '../../services/recipeDeduplication.js';
import { purgeDuplicateRecipes } from '../../services/recipeDeduplication.js';
import { scoreAllRecipes, getQualityStats } from '../../services/recipeQualityScoring.js';
import { buildCoreSelection, addEnglishTranslations, getCoreStats } from '../buildRecipesCore.js';
import { 
  initializeImageQueue, 
  getQueueStats, 
  processImageBatch, 
  resetFailedItems,
  resetAllToPending
} from '../../services/recipeImageQueue.js';
import { printImportSummary } from '../../services/recipeImportLogger.js';
import { createClient } from '@supabase/supabase-js';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Parse command line arguments
function parseArgs(args: string[]): { command: string; options: Record<string, any> } {
  const command = args[0] || 'help';
  const options: Record<string, any> = {};
  
  for (const arg of args.slice(1)) {
    if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      if (value === undefined) {
        options[key] = true;
      } else if (value === 'true') {
        options[key] = true;
      } else if (value === 'false') {
        options[key] = false;
      } else if (!isNaN(Number(value))) {
        options[key] = Number(value);
      } else {
        options[key] = value;
      }
    }
  }
  
  return { command, options };
}

// Get pipeline statistics
async function getPipelineStats(): Promise<void> {
  console.log('\n📊 Recipe Pipeline Statistics\n');
  console.log('='.repeat(50));
  
  // Raw recipes by status
  const { data: rawStats } = await supabase
    .from('recipes_raw')
    .select('import_status');
  
  const statusCounts: Record<string, number> = {};
  for (const row of rawStats || []) {
    statusCounts[row.import_status] = (statusCounts[row.import_status] || 0) + 1;
  }
  
  console.log('\n📥 Raw Recipes (recipes_raw):');
  console.log(`   Total: ${rawStats?.length || 0}`);
  for (const [status, count] of Object.entries(statusCounts)) {
    console.log(`   - ${status}: ${count}`);
  }
  
  // Quality stats
  const qualityStats = await getQualityStats();
  console.log('\n⭐ Quality Scores:');
  console.log(`   Total scored: ${qualityStats.totalScored}`);
  console.log(`   Average score: ${qualityStats.avgScore}`);
  console.log('   Distribution:');
  for (const [range, count] of Object.entries(qualityStats.scoreDistribution)) {
    console.log(`     ${range}: ${count}`);
  }
  
  // Duplicate stats
  const dupeStats = await getDuplicateStats();
  console.log('\n🔄 Duplicates:');
  console.log(`   Total duplicates: ${dupeStats.totalDuplicates}`);
  console.log('   By match type:');
  for (const [type, count] of Object.entries(dupeStats.byMatchType)) {
    console.log(`     ${type}: ${count}`);
  }
  
  // Core selection stats
  const coreStats = await getCoreStats();
  if (coreStats) {
    console.log('\n🎯 Core Selection (recipes_core):');
    console.log(`   Total selected: ${coreStats.selected}`);
    console.log(`   Quality: avg=${coreStats.avgQualityScore}, min=${coreStats.minQualityScore}, max=${coreStats.maxQualityScore}`);
    console.log('   By cuisine:');
    for (const [cuisine, count] of Object.entries(coreStats.byCuisine)) {
      if (count > 0) console.log(`     ${cuisine}: ${count}`);
    }
    console.log('   By meal type:');
    for (const [mealType, count] of Object.entries(coreStats.byMealType)) {
      if (count > 0) console.log(`     ${mealType}: ${count}`);
    }
  }
  
  // Image queue stats
  const imageStats = await getQueueStats();
  console.log('\n🖼️  Image Queue:');
  console.log(`   Total: ${imageStats.total}`);
  console.log(`   Pending: ${imageStats.pending}`);
  console.log(`   Completed: ${imageStats.completed}`);
  console.log(`   Failed: ${imageStats.failed}`);
  
  console.log('\n' + '='.repeat(50));
}

// Run full pipeline for 10k recipes
async function runFullPipeline(options: { limit?: number; target?: number; maxBooks?: number }): Promise<void> {
  const { limit = 15000, target = 10000, maxBooks = 200 } = options;
  
  console.log('\n🚀 Running Full Recipe Pipeline (10k Target)\n');
  console.log('='.repeat(60));
  console.log(`   Import limit: ${limit}`);
  console.log(`   Core target: ${target}`);
  console.log(`   Max books per source: ${maxBooks}`);
  console.log('='.repeat(60));
  
  // Step 1: Import from Wikibooks (highest quality)
  console.log('\n📥 Step 1: Importing from Wikibooks...');
  const wikiStats = await ingestWikibooks({ limit: 2500 });
  console.log(`   Imported: ${wikiStats.imported}, Skipped: ${wikiStats.skipped}, Duplicates: ${wikiStats.duplicates}`);
  
  // Step 2: Import from Internet Archive
  console.log('\n📥 Step 2: Importing from Internet Archive...');
  const archiveStats = await ingestArchive({ limit: 6000, maxBooks });
  console.log(`   Imported: ${archiveStats.imported}, Skipped: ${archiveStats.skipped}, Duplicates: ${archiveStats.duplicates}`);
  
  const totalImported = wikiStats.imported + archiveStats.imported;
  console.log(`\n📊 Total imported: ${totalImported} recipes`);
  
  // Step 3: Normalize (includes diet boolean tagging)
  console.log('\n🔧 Step 3: Normalizing recipes...');
  const normalizeStats = await normalizeAllRecipes();
  console.log(`   Normalized: ${normalizeStats.normalized}, Errors: ${normalizeStats.errors}`);
  
  // Step 4: Deduplicate
  console.log('\n🔄 Step 4: Deduplicating recipes...');
  const dedupeStats = await deduplicateRecipes();
  console.log(`   Duplicates found: ${dedupeStats.duplicatesFound}, Marked: ${dedupeStats.duplicatesMarked}`);

  // Step 4b: Purge duplicates (hard delete)
  console.log('\n🧹 Step 4b: Purging duplicates...');
  const purge = await purgeDuplicateRecipes();
  console.log(`   Purged duplicates: recipes_raw=${purge.deletedRaw}, links=${purge.deletedLinks}`);
  
  // Step 5: Score quality
  console.log('\n⭐ Step 5: Scoring recipe quality...');
  const scoreStats = await scoreAllRecipes();
  console.log(`   Scored: ${scoreStats.scored}, Validated: ${scoreStats.validated}, Rejected: ${scoreStats.rejected}`);
  
  // Step 6: Build core selection
  console.log('\n🎯 Step 6: Building core selection...');
  const coreStats = await buildCoreSelection({ targetSize: target });
  console.log(`   Selected: ${coreStats.selected}/${coreStats.targetSize}`);
  
  // Step 7: Add English translations
  console.log('\n🌐 Step 7: Adding English translations...');
  const translationCount = await addEnglishTranslations();
  console.log(`   Added: ${translationCount} translations`);
  
  // Step 8: Initialize image queue
  console.log('\n🖼️  Step 8: Initializing image queue...');
  const imageCount = await initializeImageQueue();
  console.log(`   Queued: ${imageCount} images`);
  
  console.log('\n' + '='.repeat(60));
  console.log('✅ Pipeline complete!');
  console.log('='.repeat(60));
  
  // Show final stats
  await getPipelineStats();
  
  // Show import summary
  console.log('\n');
  await printImportSummary();
}

// Main CLI handler
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const { command, options } = parseArgs(args);
  
  console.log(`\n🍳 HOLO Recipe Pipeline CLI\n`);
  
  try {
    switch (command) {
      case 'import':
        const source = options.source || 'wikibooks';
        const limit = options.limit || 2500;
        const dryRun = options['dry-run'] || false;
        const maxBooks = options['max-books'] || 200;
        
        console.log(`Importing from ${source} (limit: ${limit}, dryRun: ${dryRun})...`);
        
        if (source === 'wikibooks') {
          const stats = await ingestWikibooks({ limit, dryRun });
          console.log('Import stats:', stats);
        } else if (source === 'archive') {
          const stats = await ingestArchive({ limit, dryRun, maxBooks });
          console.log('Import stats:', stats);
        } else if (source === 'all') {
          // Import from all sources
          console.log('\n📚 Importing from all sources...\n');
          
          console.log('1/2: Wikibooks...');
          const wikiStats = await ingestWikibooks({ limit: Math.ceil(limit * 0.25), dryRun });
          console.log('   Wikibooks:', wikiStats);
          
          console.log('2/2: Internet Archive...');
          const archiveStats = await ingestArchive({ limit: Math.ceil(limit * 0.35), dryRun, maxBooks });
          console.log('   Archive:', archiveStats);
          
          console.log('\n📊 Total import stats:');
          console.log(`   Imported: ${wikiStats.imported + archiveStats.imported}`);
          console.log(`   Skipped: ${wikiStats.skipped + archiveStats.skipped}`);
          console.log(`   Errors: ${wikiStats.errors + archiveStats.errors}`);
        } else {
          console.error(`Unknown source: ${source}`);
          console.log('Available sources: wikibooks, archive, all');
        }
        break;
      
      case 'normalize':
        console.log('Normalizing recipes...');
        const normalizeStats = await normalizeAllRecipes({
          batchSize: options.batch || 100,
          status: options.status || 'imported',
        });
        console.log('Normalize stats:', normalizeStats);
        break;
      
      case 'dedupe':
        console.log('Deduplicating recipes...');
        const dedupeStats = await deduplicateRecipes({
          fuzzyThreshold: options['fuzzy-threshold'] || 0.85,
          ingredientThreshold: options['ingredient-threshold'] || 0.9,
        });
        console.log('Dedupe stats:', dedupeStats);
        break;

      case 'purge-duplicates':
        console.log('Purging duplicates (hard delete)...');
        const purge = await purgeDuplicateRecipes();
        console.log('Purge result:', purge);
        break;
      
      case 'score':
        console.log('Scoring recipe quality...');
        const scoreStats = await scoreAllRecipes({
          batchSize: options.batch || 100,
        });
        console.log('Score stats:', scoreStats);
        break;
      
      case 'build-core':
        console.log('Building core selection...');
        const coreStats = await buildCoreSelection({
          targetSize: options.target || 2000,
          minQualityScore: options['min-score'] || 40,
          clearExisting: !options['no-clear'],
        });
        console.log('Core stats:', coreStats);
        
        // Add translations
        const translationCount = await addEnglishTranslations();
        console.log(`Added ${translationCount} English translations`);
        break;
      
      case 'images':
        const imageCommand = args[1] || 'stats';
        
        switch (imageCommand) {
          case 'init':
            const created = await initializeImageQueue();
            console.log(`Created ${created} image queue entries`);
            break;
          case 'stats':
            const stats = await getQueueStats();
            console.log('Image queue stats:', stats);
            break;
          case 'process':
            if (options['until-done'] || options.loop) {
              const batchSize = options.batch || 100;
              const dryRun = !!options['dry-run'];

              // Apply reset/init flags once, then loop on plain "pending" processing.
              const firstAll = !!options.all;
              const firstForce = !!options.force;

              let iteration = 0;
              let totalCompleted = 0;
              let totalFailed = 0;

              while (iteration < 10000) {
                iteration++;

                const statsBefore = await getQueueStats();
                if (statsBefore.pending <= 0) {
                  console.log(`[IMAGES] ✅ Done. completed=${statsBefore.completed}, failed=${statsBefore.failed}, total=${statsBefore.total}`);
                  break;
                }

                console.log(
                  `[IMAGES] Loop ${iteration}: pending=${statsBefore.pending}, completed=${statsBefore.completed}, failed=${statsBefore.failed} (batch=${batchSize})`
                );

                const result = await processImageBatch({
                  batchSize,
                  dryRun,
                  all: iteration === 1 ? firstAll : false,
                  force: iteration === 1 ? firstForce : false,
                });
                totalCompleted += result.completed;
                totalFailed += result.failed;

                console.log(`[IMAGES] Batch result: processed=${result.processed}, completed=${result.completed}, failed=${result.failed}`);

                // If we didn't process anything, avoid a tight loop (likely no pending items meet criteria).
                if (result.processed === 0) {
                  const statsAfter = await getQueueStats();
                  console.log(`[IMAGES] No progress. pending=${statsAfter.pending}, completed=${statsAfter.completed}, failed=${statsAfter.failed}`);
                  break;
                }
              }

              console.log(`[IMAGES] Summary: totalCompleted=${totalCompleted}, totalFailed=${totalFailed}, iterations=${iteration}`);
            } else {
              const result = await processImageBatch({
                batchSize: options.batch || 100,
                dryRun: !!options['dry-run'],
                all: !!options.all,
                force: !!options.force,
              });
              console.log('Process result:', result);
            }
            break;
          case 'reset':
            const reset = await resetFailedItems();
            console.log(`Reset ${reset} failed items`);
            break;
          case 'reset-all':
            const resetAll = await resetAllToPending();
            console.log(`Reset all assets to pending: assetsUpdated=${resetAll.assetsUpdated}, coreUpdated=${resetAll.coreUpdated}`);
            break;
          default:
            console.log('Image commands: init, stats, process, reset, reset-all');
        }
        break;
      
      case 'stats':
        await getPipelineStats();
        break;
      
      case 'import-stats':
        console.log('Fetching import statistics...');
        await printImportSummary();
        break;
      
      case 'diet-tag':
        console.log('Re-tagging diet booleans for all recipes...');
        const dietTagStats = await retagDietBooleans({
          batchSize: options.batch || 100,
        });
        console.log('Diet tag stats:', dietTagStats);
        break;
      
      case 'full-pipeline':
        await runFullPipeline({
          limit: options.limit || 15000,
          target: options.target || 10000,
          maxBooks: options['max-books'] || 200,
        });
        break;
      
      case 'help':
      default:
        console.log(`
Usage: npx ts-node src/scripts/recipeIngestion/index.ts <command> [options]

Commands:
  import          Import recipes from a source
                  --source=wikibooks|archive|all (default: wikibooks)
                  --limit=N (default: 2500)
                  --max-books=N (for archive, default: 200)
                  --dry-run (preview only)

  normalize       Normalize imported recipes (includes diet boolean tagging)
                  --batch=N (default: 100)
                  --status=imported|normalized (default: imported)

  diet-tag        Re-run diet boolean tagging on all normalized recipes
                  --batch=N (default: 100)

  dedupe          Find and mark duplicate recipes
                  --fuzzy-threshold=0.85
                  --ingredient-threshold=0.9

  purge-duplicates Delete duplicates that were marked as import_status='duplicate'

  score           Score recipe quality
                  --batch=N (default: 100)

  build-core      Build curated core selection
                  --target=N (default: 10000)
                  --min-score=N (default: 40)
                  --no-clear (keep existing)

  images          Manage image generation queue
                  init - Initialize queue for core recipes
                  stats - Show queue statistics
                  process - Process pending images
                          --batch=N (default: 100)
                          --all --force (reset everything to pending first)
                          --until-done (loop batches until pending=0)
                          --loop (alias for --until-done)
                  reset - Reset failed items for retry

  stats           Show pipeline statistics

  import-stats    Show import log statistics by source

  full-pipeline   Run complete 10k recipe pipeline
                  --limit=N (import limit, default: 15000)
                  --target=N (core target, default: 10000)
                  --max-books=N (books per source, default: 200)

  help            Show this help message

Sources (all open-licensed):
  - wikibooks: Wikibooks Cookbook (CC BY-SA 4.0)
  - archive: Internet Archive cookbooks (Public Domain)
`);
    }
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

// Run CLI
main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
