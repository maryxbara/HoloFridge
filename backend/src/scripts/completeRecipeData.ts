/**
 * Script to complete recipe data for all recipes in recipes_core
 * 
 * Run from backend directory:
 *   npx ts-node src/scripts/completeRecipeData.ts
 * 
 * Or from project root:
 *   npx ts-node backend/src/scripts/completeRecipeData.ts
 */

import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import { completeRecipesDataBatch, auditRecipesData } from '../services/recipeDataCompletionService.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

async function main() {
  console.log('🔍 Auditing recipe data...');
  
  // First, audit current state
  const audit = await auditRecipesData();
  console.log('\n📊 Current Data Status:');
  console.log(`  Total recipes: ${audit.total}`);
  console.log(`  Missing quantities: ${audit.missingQuantities}`);
  console.log(`  Missing nutrition: ${audit.missingNutrition}`);
  console.log(`  Missing cost: ${audit.missingCost}`);
  console.log(`  Missing portions: ${audit.missingPortions}`);
  console.log(`  Incomplete recipes: ${audit.incomplete.length}`);

  if (audit.incomplete.length === 0) {
    console.log('\n✅ All recipes are complete!');
    return;
  }

  console.log(`\n🚀 Starting data completion for ${audit.incomplete.length} recipes...`);

  let completed = 0;
  let errors = 0;

  const results = await completeRecipesDataBatch(
    audit.incomplete,
    {
      preserveExisting: true, // Don't overwrite existing data
      batchSize: 10,
      onProgress: (done, total) => {
        const percent = Math.round((done / total) * 100);
        process.stdout.write(`\r  Progress: ${done}/${total} (${percent}%)`);
      },
    }
  );

  console.log('\n\n📈 Results:');
  for (const result of results) {
    if (result.issues.length === 0) {
      completed++;
    } else {
      errors++;
      console.log(`  ❌ ${result.recipeId}: ${result.issues.join(', ')}`);
    }
  }

  console.log(`\n✅ Completed: ${completed}`);
  console.log(`❌ Errors: ${errors}`);

  // Final audit
  console.log('\n🔍 Final audit...');
  const finalAudit = await auditRecipesData();
  console.log(`  Missing quantities: ${finalAudit.missingQuantities} (was ${audit.missingQuantities})`);
  console.log(`  Missing nutrition: ${finalAudit.missingNutrition} (was ${audit.missingNutrition})`);
  console.log(`  Missing cost: ${finalAudit.missingCost} (was ${audit.missingCost})`);
  console.log(`  Missing portions: ${finalAudit.missingPortions} (was ${audit.missingPortions})`);
  console.log(`  Incomplete recipes: ${finalAudit.incomplete.length} (was ${audit.incomplete.length})`);
}

main().catch(console.error);
