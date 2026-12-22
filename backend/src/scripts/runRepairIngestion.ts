/**
 * Re-run Ingestion with Structure Repair
 * 
 * This script re-runs the Archive ingestion pipeline with the enhanced
 * structure repair module, then generates a delta report.
 * 
 * Usage:
 *   npx tsx src/scripts/runRepairIngestion.ts [--dry-run] [--max-books=N]
 */

import * as dotenv from 'dotenv';
dotenv.config();

import { createClient } from '@supabase/supabase-js';
import { ingestArchive } from './recipeIngestion/archiveIngestion.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

interface Stats {
  raw: number;
  valid: number;
  core: number;
  extended: number;
  avgQualityScore: number;
  clustered: number;
  cuisineDistribution: Record<string, number>;
}

async function getStats(): Promise<Stats> {
  // Get raw count
  const { count: rawCount } = await supabase
    .from('recipes_raw')
    .select('id', { count: 'exact', head: true });

  // Get valid count (recipes with quality score)
  const { count: validCount } = await supabase
    .from('recipe_quality')
    .select('id', { count: 'exact', head: true });

  // Get core count
  const { count: coreCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('tier', 'core');

  // Get extended count
  const { count: extendedCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('tier', 'extended');

  // Get average quality score
  const { data: qualityData } = await supabase
    .from('recipes_core')
    .select('quality_score')
    .not('quality_score', 'is', null);

  const avgQualityScore = qualityData && qualityData.length > 0
    ? Math.round(qualityData.reduce((sum, r) => sum + (r.quality_score || 0), 0) / qualityData.length)
    : 0;

  // Get clustered count
  const { count: clusteredCount } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('cluster_id', 'is', null);

  // Get cuisine distribution (sample)
  const { data: cuisineData } = await supabase
    .from('recipes_core')
    .select('cuisine')
    .limit(5000);

  const cuisineDistribution: Record<string, number> = {};
  if (cuisineData) {
    for (const recipe of cuisineData) {
      const cuisine = recipe.cuisine || 'unknown';
      cuisineDistribution[cuisine] = (cuisineDistribution[cuisine] || 0) + 1;
    }
  }

  return {
    raw: rawCount || 0,
    valid: validCount || 0,
    core: coreCount || 0,
    extended: extendedCount || 0,
    avgQualityScore,
    clustered: clusteredCount || 0,
    cuisineDistribution,
  };
}

function printDeltaReport(before: Stats, after: Stats, ingestionStats: any) {
  console.log('\n' + '='.repeat(70));
  console.log('                    DELTA REPORT: REPAIR INGESTION');
  console.log('='.repeat(70));
  
  console.log('\n📊 INGESTION RESULTS');
  console.log('-'.repeat(50));
  console.log(`  Archive imported:    ${ingestionStats.archive.imported}`);
  console.log(`  Archive skipped:     ${ingestionStats.archive.skipped}`);
  console.log(`  Archive duplicates:  ${ingestionStats.archive.duplicates}`);
  console.log(`  Archive errors:      ${ingestionStats.archive.errors}`);
  console.log(`  Archive avg conf:    ${ingestionStats.archive.avgConfidence}%`);
  
  console.log('\n📈 DATABASE CHANGES');
  console.log('-'.repeat(50));
  console.log(`  Raw recipes:         ${before.raw} → ${after.raw} (${after.raw - before.raw >= 0 ? '+' : ''}${after.raw - before.raw})`);
  console.log(`  Valid recipes:       ${before.valid} → ${after.valid} (${after.valid - before.valid >= 0 ? '+' : ''}${after.valid - before.valid})`);
  console.log(`  Core recipes:        ${before.core} → ${after.core} (${after.core - before.core >= 0 ? '+' : ''}${after.core - before.core})`);
  console.log(`  Extended recipes:    ${before.extended} → ${after.extended} (${after.extended - before.extended >= 0 ? '+' : ''}${after.extended - before.extended})`);
  console.log(`  Avg quality score:   ${before.avgQualityScore} → ${after.avgQualityScore}`);
  console.log(`  Clustered recipes:   ${before.clustered} → ${after.clustered}`);
  
  console.log('\n🍽️  CUISINE DISTRIBUTION (AFTER)');
  console.log('-'.repeat(50));
  const sortedCuisines = Object.entries(after.cuisineDistribution)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  for (const [cuisine, count] of sortedCuisines) {
    const percentage = ((count / (after.core + after.extended)) * 100).toFixed(1);
    console.log(`  ${cuisine.padEnd(20)} ${count.toString().padStart(5)} (${percentage}%)`);
  }
  
  console.log('\n✅ SUMMARY');
  console.log('-'.repeat(50));
  const newRecipes = after.raw - before.raw;
  const newValid = after.valid - before.valid;
  console.log(`  New raw recipes added:   ${newRecipes}`);
  console.log(`  New valid recipes:       ${newValid}`);
  console.log(`  Recovery rate:           ${newRecipes > 0 ? ((newValid / newRecipes) * 100).toFixed(1) : 0}%`);
  
  console.log('\n' + '='.repeat(70));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const maxBooks = parseInt(args.find(a => a.startsWith('--max-books='))?.split('=')[1] || '50');
  
  console.log('🔧 Re-running ingestion with structure repair');
  console.log(`   Options: dryRun=${dryRun}, maxBooks=${maxBooks}`);
  console.log('');
  
  // Get stats before
  console.log('📊 Getting current stats...');
  const beforeStats = await getStats();
  console.log(`   Raw: ${beforeStats.raw}, Valid: ${beforeStats.valid}, Core: ${beforeStats.core}, Extended: ${beforeStats.extended}`);
  
  // Run Archive ingestion with repair
  console.log('\n📚 Running Archive ingestion with repair...');
  const archiveStats = await ingestArchive({
    limit: 5000,
    dryRun,
    maxBooks,
    useRepair: true,
  });
  
  // Get stats after
  console.log('\n📊 Getting updated stats...');
  const afterStats = await getStats();
  
  // Print delta report
  printDeltaReport(beforeStats, afterStats, {
    archive: archiveStats,
  });
  
  // Output JSON for programmatic use
  const report = {
    timestamp: new Date().toISOString(),
    dryRun,
    maxBooks,
    before: beforeStats,
    after: afterStats,
    ingestion: {
      archive: archiveStats,
    },
    delta: {
      raw: afterStats.raw - beforeStats.raw,
      valid: afterStats.valid - beforeStats.valid,
      core: afterStats.core - beforeStats.core,
      extended: afterStats.extended - beforeStats.extended,
    },
  };
  
  console.log('\n📄 JSON Report:');
  console.log(JSON.stringify(report, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error('Error:', error);
    process.exit(1);
  });
