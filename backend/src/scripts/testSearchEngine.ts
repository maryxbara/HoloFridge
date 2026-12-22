/**
 * Test Script for Search Engine Audit
 * Run comprehensive tests of the search & discovery system
 */

import { runSearchEngineAudit } from '../services/searchEngineAuditService.js';
import { getUserTier } from '../utils/userTier.js';

async function main() {
  console.log('🔍 Starting Search Engine Audit...\n');
  
  const userId = process.argv[2]; // Optional user ID from command line
  
  try {
    const auditResult = await runSearchEngineAudit(userId);
    
    console.log('\n' + '='.repeat(80));
    console.log('SEARCH ENGINE AUDIT RESULTS');
    console.log('='.repeat(80));
    console.log(`\nTimestamp: ${auditResult.timestamp}`);
    console.log(`User Tier: ${auditResult.userTier}`);
    console.log(`Overall Score: ${auditResult.score}/100`);
    console.log(`Status: ${auditResult.status.toUpperCase()}`);
    
    // Performance
    console.log('\n📊 PERFORMANCE METRICS:');
    console.log(`  Average Response Time: ${auditResult.performance.averageResponseTimeMs}ms`);
    console.log(`  Max Response Time: ${auditResult.performance.maxResponseTimeMs}ms`);
    console.log(`  Cache Hit Rate: ${auditResult.performance.cacheHitRate}%`);
    
    // Ingredient Search
    console.log('\n🍳 INGREDIENT → RECIPE SEARCH:');
    console.log(`  Single Ingredient: ${auditResult.ingredientSearch.singleIngredient.passed ? '✅' : '❌'} (${auditResult.ingredientSearch.singleIngredient.processingTimeMs}ms)`);
    console.log(`  Multi-Ingredient: ${auditResult.ingredientSearch.multiIngredient.passed ? '✅' : '❌'} (${auditResult.ingredientSearch.multiIngredient.processingTimeMs}ms)`);
    console.log(`  Inventory-Based: ${auditResult.ingredientSearch.inventoryBased.passed ? '✅' : '❌'} (${auditResult.ingredientSearch.inventoryBased.processingTimeMs || 0}ms)`);
    
    // Nutrition Search
    console.log('\n🥗 NUTRITION-AWARE SEARCH:');
    console.log(`  High Protein: ${auditResult.nutritionSearch.highProtein.passed ? '✅' : '❌'} (${auditResult.nutritionSearch.highProtein.processingTimeMs}ms)`);
    console.log(`  Low Carb: ${auditResult.nutritionSearch.lowCarb.passed ? '✅' : '❌'} (${auditResult.nutritionSearch.lowCarb.processingTimeMs}ms)`);
    console.log(`  Calorie Limit: ${auditResult.nutritionSearch.calorieLimit.passed ? '✅' : '❌'} (${auditResult.nutritionSearch.calorieLimit.processingTimeMs}ms)`);
    
    // Ranking
    console.log('\n⭐ AI RANKING OPTIMIZATION:');
    console.log(`  Ingredient Match: ${auditResult.ranking.ingredientMatch.passed ? '✅' : '❌'}`);
    console.log(`  Nutrition Fit: ${auditResult.ranking.nutritionFit.passed ? '✅' : '❌'}`);
    console.log(`  Cooking Time: ${auditResult.ranking.cookingTime.passed ? '✅' : '❌'}`);
    console.log(`  Budget Constraints: ${auditResult.ranking.budgetConstraints.passed ? '✅' : '❌'}`);
    
    // Multilingual
    console.log('\n🌍 MULTI-LANGUAGE SEARCH:');
    console.log(`  Ukrainian: ${auditResult.multilingual.ukrainian.passed ? '✅' : '❌'} (${auditResult.multilingual.ukrainian.processingTimeMs}ms)`);
    console.log(`  Russian: ${auditResult.multilingual.russian.passed ? '✅' : '❌'} (${auditResult.multilingual.russian.processingTimeMs}ms)`);
    console.log(`  Lithuanian: ${auditResult.multilingual.lithuanian.passed ? '✅' : '❌'} (${auditResult.multilingual.lithuanian.processingTimeMs}ms)`);
    console.log(`  Spanish: ${auditResult.multilingual.spanish.passed ? '✅' : '❌'} (${auditResult.multilingual.spanish.processingTimeMs}ms)`);
    console.log(`  All Languages: ${auditResult.multilingual.allLanguages.passed ? '✅' : '❌'}`);
    
    // Multilingual + Budget
    console.log('\n💰 MULTI-LANGUAGE + BUDGET:');
    console.log(`  Ukrainian Budget: ${auditResult.multilingualBudget.ukrainianBudget.passed ? '✅' : '❌'} (${auditResult.multilingualBudget.ukrainianBudget.processingTimeMs}ms)`);
    console.log(`  English Budget: ${auditResult.multilingualBudget.englishBudget.passed ? '✅' : '❌'} (${auditResult.multilingualBudget.englishBudget.processingTimeMs}ms)`);
    console.log(`  Lithuanian Budget: ${auditResult.multilingualBudget.lithuanianBudget.passed ? '✅' : '❌'} (${auditResult.multilingualBudget.lithuanianBudget.processingTimeMs}ms)`);
    
    // Scan Pipeline
    console.log('\n📸 SCAN → IDENTIFY → RECIPE SUGGESTIONS:');
    console.log(`  Photo Scan: ${auditResult.scanPipeline.photoScan.passed ? '✅' : '❌'}`);
    console.log(`  Barcode Scan: ${auditResult.scanPipeline.barcodeScan.passed ? '✅' : '❌'}`);
    console.log(`  Recipe Suggestions: ${auditResult.scanPipeline.recipeSuggestions.passed ? '✅' : '❌'} (${auditResult.scanPipeline.recipeSuggestions.processingTimeMs}ms)`);
    
    // Full Loop
    console.log('\n🔄 SEARCH-POWERED FULL LOOP:');
    console.log(`  Search → Meal Plan: ${auditResult.fullLoop.searchToMealPlan.passed ? '✅' : '❌'} (${auditResult.fullLoop.searchToMealPlan.processingTimeMs}ms)`);
    console.log(`  Meal Plan → Shopping: ${auditResult.fullLoop.mealPlanToShopping.passed ? '✅' : '❌'} (${auditResult.fullLoop.mealPlanToShopping.processingTimeMs}ms)`);
    console.log(`  Shopping → Cook: ${auditResult.fullLoop.shoppingToCook.passed ? '✅' : '❌'}`);
    console.log(`  Cook → Deduction: ${auditResult.fullLoop.cookToDeduction.passed ? '✅' : '❌'}`);
    
    // Issues and Warnings
    if (auditResult.issues.length > 0) {
      console.log('\n⚠️ ISSUES FOUND:');
      auditResult.issues.forEach(issue => console.log(`  - ${issue}`));
    }
    
    if (auditResult.warnings.length > 0) {
      console.log('\n⚠️ WARNINGS:');
      auditResult.warnings.forEach(warning => console.log(`  - ${warning}`));
    }
    
    console.log('\n' + '='.repeat(80));
    console.log('AUDIT COMPLETE');
    console.log('='.repeat(80) + '\n');
    
    // Exit with appropriate code
    process.exit(auditResult.status === 'fail' ? 1 : 0);
  } catch (error: any) {
    console.error('❌ Audit failed:', error);
    process.exit(1);
  }
}

main();

