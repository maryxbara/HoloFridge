/**
 * Dashboard Report Generator
 * 
 * Generates comprehensive statistics about the recipe database:
 * - Tier counts (core/extended)
 * - Cuisine distribution
 * - Meal type distribution
 * - Quality score distribution
 * - Clustering statistics
 * - Source attribution
 * 
 * Usage:
 *   npx tsx src/scripts/generateDashboardReport.ts [--json] [--output=file.json]
 */

import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import * as fs from 'fs';
import * as dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

interface DashboardReport {
  generatedAt: string;
  summary: {
    totalRecipes: number;
    coreRecipes: number;
    extendedRecipes: number;
    totalClusters: number;
    clusteredRecipes: number;
    uniqueRecipes: number;
    avgQualityScore: number;
    targetGap: number; // Gap to 10,000
  };
  cuisineDistribution: Record<string, { core: number; extended: number; total: number; percentage: number }>;
  mealTypeDistribution: Record<string, { core: number; extended: number; total: number; percentage: number }>;
  dietTypeDistribution: Record<string, { count: number; percentage: number }>;
  qualityScoreDistribution: Record<string, number>;
  clusteringStats: {
    totalClusters: number;
    avgClusterSize: number;
    largestCluster: number;
    clusterSizeDistribution: Record<string, number>;
  };
  sourceStats: Record<string, { count: number; avgScore: number }>;
  recommendations: string[];
}

/**
 * Fetch all recipes with pagination
 */
async function fetchAllRecipes(table: string, select: string): Promise<any[]> {
  const allRecipes: any[] = [];
  let offset = 0;
  const batchSize = 1000;
  
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .range(offset, offset + batchSize - 1);
    
    if (error || !data || data.length === 0) break;
    allRecipes.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  
  return allRecipes;
}

/**
 * Generate the dashboard report
 */
async function generateReport(): Promise<DashboardReport> {
  console.log('Generating dashboard report...\n');
  
  // Fetch all recipes
  const recipes = await fetchAllRecipes('recipes_core', 
    'id, tier, cuisine, meal_type, diet_type, quality_score, source_name, cluster_id, variant_rank'
  );
  
  // Fetch cluster data
  const { data: clusters } = await supabase
    .from('recipe_clusters')
    .select('id, variant_count');
  
  // Calculate summary stats
  const coreRecipes = recipes.filter(r => r.tier === 'core');
  const extendedRecipes = recipes.filter(r => r.tier === 'extended');
  const clusteredRecipes = recipes.filter(r => r.cluster_id !== null);
  const totalQualityScore = recipes.reduce((sum, r) => sum + (r.quality_score || 0), 0);
  
  // Cuisine distribution
  const cuisineDistribution: Record<string, { core: number; extended: number; total: number; percentage: number }> = {};
  for (const recipe of recipes) {
    const cuisine = recipe.cuisine || 'unknown';
    if (!cuisineDistribution[cuisine]) {
      cuisineDistribution[cuisine] = { core: 0, extended: 0, total: 0, percentage: 0 };
    }
    cuisineDistribution[cuisine].total++;
    if (recipe.tier === 'core') {
      cuisineDistribution[cuisine].core++;
    } else {
      cuisineDistribution[cuisine].extended++;
    }
  }
  
  // Calculate percentages
  for (const cuisine of Object.keys(cuisineDistribution)) {
    cuisineDistribution[cuisine].percentage = Math.round(
      (cuisineDistribution[cuisine].total / recipes.length) * 100 * 10
    ) / 10;
  }
  
  // Meal type distribution
  const mealTypeDistribution: Record<string, { core: number; extended: number; total: number; percentage: number }> = {};
  for (const recipe of recipes) {
    const mealType = recipe.meal_type || 'unknown';
    if (!mealTypeDistribution[mealType]) {
      mealTypeDistribution[mealType] = { core: 0, extended: 0, total: 0, percentage: 0 };
    }
    mealTypeDistribution[mealType].total++;
    if (recipe.tier === 'core') {
      mealTypeDistribution[mealType].core++;
    } else {
      mealTypeDistribution[mealType].extended++;
    }
  }
  
  for (const mealType of Object.keys(mealTypeDistribution)) {
    mealTypeDistribution[mealType].percentage = Math.round(
      (mealTypeDistribution[mealType].total / recipes.length) * 100 * 10
    ) / 10;
  }
  
  // Diet type distribution
  const dietTypeDistribution: Record<string, { count: number; percentage: number }> = {};
  for (const recipe of recipes) {
    const dietType = recipe.diet_type || 'regular';
    if (!dietTypeDistribution[dietType]) {
      dietTypeDistribution[dietType] = { count: 0, percentage: 0 };
    }
    dietTypeDistribution[dietType].count++;
  }
  
  for (const dietType of Object.keys(dietTypeDistribution)) {
    dietTypeDistribution[dietType].percentage = Math.round(
      (dietTypeDistribution[dietType].count / recipes.length) * 100 * 10
    ) / 10;
  }
  
  // Quality score distribution
  const qualityScoreDistribution: Record<string, number> = {
    '0-20': 0,
    '21-40': 0,
    '41-60': 0,
    '61-80': 0,
    '81-100': 0,
  };
  
  for (const recipe of recipes) {
    const score = recipe.quality_score || 0;
    if (score <= 20) qualityScoreDistribution['0-20']++;
    else if (score <= 40) qualityScoreDistribution['21-40']++;
    else if (score <= 60) qualityScoreDistribution['41-60']++;
    else if (score <= 80) qualityScoreDistribution['61-80']++;
    else qualityScoreDistribution['81-100']++;
  }
  
  // Clustering stats
  const clusterSizeDistribution: Record<string, number> = {
    '2': 0,
    '3-5': 0,
    '6-10': 0,
    '10+': 0,
  };
  
  let largestCluster = 0;
  let totalClusterSize = 0;
  
  for (const cluster of (clusters || [])) {
    const size = cluster.variant_count || 0;
    totalClusterSize += size;
    if (size > largestCluster) largestCluster = size;
    
    if (size === 2) clusterSizeDistribution['2']++;
    else if (size <= 5) clusterSizeDistribution['3-5']++;
    else if (size <= 10) clusterSizeDistribution['6-10']++;
    else clusterSizeDistribution['10+']++;
  }
  
  // Source stats
  const sourceStats: Record<string, { count: number; avgScore: number; totalScore: number }> = {};
  for (const recipe of recipes) {
    const source = recipe.source_name || 'unknown';
    if (!sourceStats[source]) {
      sourceStats[source] = { count: 0, avgScore: 0, totalScore: 0 };
    }
    sourceStats[source].count++;
    sourceStats[source].totalScore += recipe.quality_score || 0;
  }
  
  for (const source of Object.keys(sourceStats)) {
    sourceStats[source].avgScore = Math.round(
      sourceStats[source].totalScore / sourceStats[source].count
    );
    delete (sourceStats[source] as any).totalScore;
  }
  
  // Generate recommendations
  const recommendations: string[] = [];
  
  const targetGap = 10000 - recipes.length;
  if (targetGap > 0) {
    recommendations.push(`Need ${targetGap} more recipes to reach 10,000 target.`);
  }
  
  // Check cuisine balance with targets
  const cuisineTargets: Record<string, number> = {
    'italian': 12, 'mexican': 12, 'chinese': 12, 'american': 10,
    'french': 8, 'indian': 10, 'japanese': 8, 'mediterranean': 8,
    'thai': 6, 'korean': 6, 'international': 8,
  };
  
  const americanPct = cuisineDistribution['american']?.percentage || 0;
  if (americanPct > 45) {
    recommendations.push(`CRITICAL: American cuisine is ${americanPct}% - exceeds 45% cap. Target: <45%.`);
  } else if (americanPct > 35) {
    recommendations.push(`American cuisine is ${americanPct}% - approaching 45% cap. Target: <45%.`);
  }
  
  // Check all cuisines against targets
  const cuisineGaps: string[] = [];
  for (const [cuisine, target] of Object.entries(cuisineTargets)) {
    const actual = cuisineDistribution[cuisine]?.percentage || 0;
    const gap = target - actual;
    if (gap > 3) { // More than 3% below target
      cuisineGaps.push(`${cuisine}: ${actual.toFixed(1)}% (target: ${target}%, gap: +${gap.toFixed(1)}%)`);
    }
  }
  
  if (cuisineGaps.length > 0) {
    recommendations.push(`Cuisines below target: ${cuisineGaps.join('; ')}`);
  }
  
  // Check for underrepresented cuisines (< 2%)
  const underrepresented = ['thai', 'korean', 'japanese', 'mediterranean', 'indian', 'vietnamese', 'greek'].filter(
    c => (cuisineDistribution[c]?.percentage || 0) < 2
  );
  if (underrepresented.length > 0) {
    recommendations.push(`Underrepresented cuisines (<2%): ${underrepresented.join(', ')} - prioritize these for new additions.`);
  }
  
  // Check quality score
  const avgScore = recipes.length > 0 ? Math.round(totalQualityScore / recipes.length) : 0;
  if (avgScore < 50) {
    recommendations.push(`Average quality score is ${avgScore} - consider improving recipe quality.`);
  }
  
  // Check clustering effectiveness
  const clusterPct = Math.round((clusteredRecipes.length / recipes.length) * 100);
  if (clusterPct > 30) {
    recommendations.push(`${clusterPct}% of recipes are in clusters - good deduplication.`);
  }
  
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalRecipes: recipes.length,
      coreRecipes: coreRecipes.length,
      extendedRecipes: extendedRecipes.length,
      totalClusters: (clusters || []).length,
      clusteredRecipes: clusteredRecipes.length,
      uniqueRecipes: recipes.length - clusteredRecipes.length,
      avgQualityScore: avgScore,
      targetGap,
    },
    cuisineDistribution,
    mealTypeDistribution,
    dietTypeDistribution,
    qualityScoreDistribution,
    clusteringStats: {
      totalClusters: (clusters || []).length,
      avgClusterSize: (clusters || []).length > 0 
        ? Math.round(totalClusterSize / (clusters || []).length * 10) / 10 
        : 0,
      largestCluster,
      clusterSizeDistribution,
    },
    sourceStats,
    recommendations,
  };
}

/**
 * Print report to console
 */
function printReport(report: DashboardReport): void {
  console.log('\n╔══════════════════════════════════════════════════════════════════════════╗');
  console.log('║                    HOLO FRIDGE - RECIPE DATABASE REPORT                  ║');
  console.log('║                    Generated: ' + report.generatedAt.substring(0, 19).padEnd(43) + '║');
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Summary
  console.log('║ SUMMARY                                                                  ║');
  console.log(`║   Total Recipes:      ${String(report.summary.totalRecipes).padStart(6)}                                            ║`);
  console.log(`║   Core Tier:          ${String(report.summary.coreRecipes).padStart(6)}  (curated best)                             ║`);
  console.log(`║   Extended Tier:      ${String(report.summary.extendedRecipes).padStart(6)}  (valid, not curated)                       ║`);
  console.log(`║   Avg Quality Score:  ${String(report.summary.avgQualityScore).padStart(6)}                                            ║`);
  console.log(`║   Gap to 10,000:      ${String(report.summary.targetGap).padStart(6)}                                            ║`);
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Cuisine distribution
  console.log('║ CUISINE DISTRIBUTION                                                     ║');
  const sortedCuisines = Object.entries(report.cuisineDistribution)
    .sort((a, b) => b[1].total - a[1].total);
  
  for (const [cuisine, data] of sortedCuisines.slice(0, 10)) {
    const bar = '█'.repeat(Math.round(data.percentage / 5));
    console.log(`║   ${cuisine.padEnd(15)} ${String(data.total).padStart(5)} (${String(data.percentage).padStart(4)}%) ${bar.padEnd(20)} ║`);
  }
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Meal type distribution
  console.log('║ MEAL TYPE DISTRIBUTION                                                   ║');
  const sortedMealTypes = Object.entries(report.mealTypeDistribution)
    .sort((a, b) => b[1].total - a[1].total);
  
  for (const [mealType, data] of sortedMealTypes) {
    const bar = '█'.repeat(Math.round(data.percentage / 5));
    console.log(`║   ${mealType.padEnd(15)} ${String(data.total).padStart(5)} (${String(data.percentage).padStart(4)}%) ${bar.padEnd(20)} ║`);
  }
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Clustering stats
  console.log('║ CLUSTERING STATISTICS                                                    ║');
  console.log(`║   Total Clusters:     ${String(report.clusteringStats.totalClusters).padStart(6)}                                            ║`);
  console.log(`║   Clustered Recipes:  ${String(report.summary.clusteredRecipes).padStart(6)}                                            ║`);
  console.log(`║   Unique Recipes:     ${String(report.summary.uniqueRecipes).padStart(6)}                                            ║`);
  console.log(`║   Avg Cluster Size:   ${String(report.clusteringStats.avgClusterSize).padStart(6)}                                            ║`);
  console.log(`║   Largest Cluster:    ${String(report.clusteringStats.largestCluster).padStart(6)}                                            ║`);
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Quality distribution
  console.log('║ QUALITY SCORE DISTRIBUTION                                               ║');
  for (const [range, count] of Object.entries(report.qualityScoreDistribution)) {
    const pct = Math.round((count / report.summary.totalRecipes) * 100);
    const bar = '█'.repeat(Math.round(pct / 5));
    console.log(`║   ${range.padEnd(10)} ${String(count).padStart(5)} (${String(pct).padStart(3)}%) ${bar.padEnd(25)} ║`);
  }
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Source stats
  console.log('║ SOURCE STATISTICS                                                        ║');
  const sortedSources = Object.entries(report.sourceStats)
    .sort((a, b) => b[1].count - a[1].count);
  
  for (const [source, data] of sortedSources.slice(0, 5)) {
    console.log(`║   ${source.padEnd(15)} ${String(data.count).padStart(5)} recipes (avg score: ${data.avgScore})              ║`);
  }
  
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  
  // Recommendations
  console.log('║ RECOMMENDATIONS                                                          ║');
  for (const rec of report.recommendations) {
    const lines = rec.match(/.{1,68}/g) || [rec];
    for (const line of lines) {
      console.log(`║   • ${line.padEnd(68)} ║`);
    }
  }
  
  console.log('╚══════════════════════════════════════════════════════════════════════════╝\n');
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const outputFile = args.find(a => a.startsWith('--output='))?.split('=')[1];
  
  const report = await generateReport();
  
  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report);
  }
  
  if (outputFile) {
    fs.writeFileSync(outputFile, JSON.stringify(report, null, 2));
    console.log(`Report saved to ${outputFile}`);
  }
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  main()
    .then(() => process.exit(0))
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}

export { generateReport, DashboardReport };
