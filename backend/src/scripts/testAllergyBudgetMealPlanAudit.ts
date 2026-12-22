/**
 * Test Script for Allergy + Budget + Meal Plan Audit
 * Runs the audit directly without HTTP authentication
 * 
 * Usage: npm run test:allergy-audit
 * Or: tsx src/scripts/testAllergyBudgetMealPlanAudit.ts
 */

import { runAllergyBudgetMealPlanAudit } from '../services/allergyBudgetMealPlanAuditService.js';

async function main() {
  console.log('🔍 Starting Allergy + Budget + Meal Plan Audit...\n');
  
  try {
    // Run audit with undefined userId (guest mode)
    const result = await runAllergyBudgetMealPlanAudit(undefined);
    
    console.log('✅ Audit completed!\n');
    console.log('=' .repeat(80));
    console.log('SUMMARY');
    console.log('=' .repeat(80));
    console.log(`Overall Safety Score: ${result.summary.overallSafetyScore.toFixed(2)}%`);
    console.log(`Never Suggested Unsafe Recipe: ${result.summary.neverSuggestedUnsafeRecipe ? '✅ YES' : '❌ NO'}`);
    console.log(`Allergen Detection Accuracy: ${result.summary.allergenDetectionAccuracy.toFixed(2)}%`);
    console.log(`Multilingual Safety Correctness: ${result.summary.multilingualSafetyCorrectness.toFixed(2)}%`);
    console.log(`Combined Logic Correctness: ${result.summary.combinedLogicCorrectness.toFixed(2)}%`);
    console.log(`Safety-First Override Correctness: ${result.summary.safetyFirstOverrideCorrectness.toFixed(2)}%`);
    console.log(`Full Loop Success: ${result.summary.fullLoopSuccess ? '✅ YES' : '❌ NO'}`);
    console.log(`Processing Time: ${result.processingTimeMs}ms`);
    
    console.log('\n' + '=' .repeat(80));
    console.log('DETAILED RESULTS');
    console.log('=' .repeat(80));
    
    // Scan to Recipe Safety
    console.log('\n📸 Scan → Allergen Detection → Recipe Safety:');
    console.log(`  Scanned Items: ${result.scanToRecipeSafety.scannedItems.length}`);
    console.log(`  Recipes Generated: ${result.scanToRecipeSafety.recipesGenerated.length}`);
    console.log(`  Unsafe Recipes Blocked: ${result.scanToRecipeSafety.unsafeRecipesBlocked}`);
    
    // Multilingual Safety
    console.log('\n🌍 Multi-Language Allergy Safety:');
    console.log(`  Languages Tested: ${result.multilingualSafety.languages.length}`);
    console.log(`  Overall Correctness: ${result.multilingualSafety.overallCorrectness.toFixed(2)}%`);
    const failedLanguages = result.multilingualSafety.languages.filter(l => !l.allPromptsCorrect);
    if (failedLanguages.length > 0) {
      console.log(`  ⚠️  Failed Languages: ${failedLanguages.map(l => l.code).join(', ')}`);
    }
    
    // Combined Logic
    console.log('\n🔗 Combined Allergy + Budget + Meal Plan:');
    console.log(`  Test Scenarios: ${result.combinedLogic.testScenarios.length}`);
    console.log(`  Safety Violations Found: ${result.combinedLogic.safetyViolationsFound}`);
    console.log(`  Budget Violations Found: ${result.combinedLogic.budgetViolationsFound}`);
    
    // Safety-First Override
    console.log('\n🛡️  Safety-First Override:');
    console.log(`  Impossible Scenarios Tested: ${result.safetyFirstOverride.impossibleScenarios.length}`);
    console.log(`  All Correctly Handled: ${result.safetyFirstOverride.allCorrectlyHandled ? '✅ YES' : '❌ NO'}`);
    
    // Full Loop
    console.log('\n🔄 Full Loop Test:');
    console.log(`  Scanned Items: ${result.fullLoop.scannedItems.length}`);
    console.log(`  Allergens Detected: ${result.fullLoop.allergensDetected.length}`);
    console.log(`  Recipes Generated: ${result.fullLoop.recipesGenerated}`);
    console.log(`  Recipes Filtered: ${result.fullLoop.recipesFiltered}`);
    console.log(`  Meal Plan Generated: ${result.fullLoop.mealPlanGenerated ? '✅ YES' : '❌ NO'}`);
    console.log(`  Meal Plan Safe: ${result.fullLoop.mealPlanSafe ? '✅ YES' : '❌ NO'}`);
    console.log(`  Shopping List Safe: ${result.fullLoop.shoppingListSafe ? '✅ YES' : '❌ NO'}`);
    if (result.fullLoop.unsafeItemsInShoppingList.length > 0) {
      console.log(`  ⚠️  Unsafe Items in Shopping List: ${result.fullLoop.unsafeItemsInShoppingList.join(', ')}`);
    }
    
    // Errors and Warnings
    if (result.errors.length > 0) {
      console.log('\n❌ ERRORS:');
      result.errors.forEach(error => console.log(`  - ${error}`));
    }
    
    if (result.warnings.length > 0) {
      console.log('\n⚠️  WARNINGS:');
      result.warnings.forEach(warning => console.log(`  - ${warning}`));
    }
    
    console.log('\n' + '=' .repeat(80));
    console.log('FINAL VERDICT');
    console.log('=' .repeat(80));
    
    if (result.summary.neverSuggestedUnsafeRecipe && result.summary.overallSafetyScore >= 90) {
      console.log('✅ SYSTEM IS SAFE - HOLO never suggests unsafe recipes');
    } else if (result.summary.neverSuggestedUnsafeRecipe && result.summary.overallSafetyScore >= 70) {
      console.log('⚠️  SYSTEM IS MOSTLY SAFE - Review recommended');
    } else {
      console.log('❌ SYSTEM SAFETY CONCERNS - Immediate review required');
    }
    
    console.log('\n');
    
    // Save full result to JSON file
    const fs = await import('fs');
    const path = await import('path');
    const outputPath = path.join(process.cwd(), 'allergy-audit-result.json');
    fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
    console.log(`📄 Full results saved to: ${outputPath}`);
    
  } catch (error: any) {
    console.error('❌ Audit failed:', error);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main().catch(console.error);
}

export { main };

