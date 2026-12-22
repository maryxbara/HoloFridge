/**
 * Full Loop Audit Test Script
 * Tests the complete HOLO system loop across all tiers
 * 
 * Usage: npm run test:full-loop
 * Or: ts-node backend/src/scripts/testFullLoopAudit.ts
 */

import { runFullLoopAudit, createMockInventory } from '../services/holoLoopAuditService.js';
import { supabase } from '../config/supabase.js';
import { getUserTier } from '../utils/userTier.js';

interface TestResult {
  tier: 'guest' | 'free' | 'premium';
  userId?: string;
  success: boolean;
  errors: string[];
  warnings: string[];
  processingTimeMs: number;
  stepResults: Array<{
    step: string;
    status: string;
    processingTimeMs: number;
  }>;
}

/**
 * Create a test user for premium tier testing
 */
async function createTestUser(email: string, isPremium: boolean = false): Promise<string | null> {
  try {
    // Check if user already exists
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .single();

    if (existingUser) {
      // Update premium status
      await supabase
        .from('user_settings')
        .upsert({
          user_id: existingUser.id,
          is_premium: isPremium,
        });
      return existingUser.id;
    }

    // Note: In a real scenario, you'd create the user via Supabase Auth
    // For testing, we'll assume the user exists
    console.warn(`User ${email} not found. Please create via Supabase Auth first.`);
    return null;
  } catch (error) {
    console.error('Error creating test user:', error);
    return null;
  }
}

/**
 * Run audit for a specific tier
 */
async function runTierAudit(
  tier: 'guest' | 'free' | 'premium',
  userId?: string
): Promise<TestResult> {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Testing ${tier.toUpperCase()} Tier`);
  console.log(`${'='.repeat(60)}\n`);

  const startTime = Date.now();
  
  try {
    const auditResult = await runFullLoopAudit(userId);

    const stepResults = auditResult.steps.map(step => ({
      step: step.step,
      status: step.status,
      processingTimeMs: step.processingTimeMs,
    }));

    // Print step results
    stepResults.forEach(step => {
      const statusIcon = step.status === 'completed' ? '✅' : step.status === 'failed' ? '❌' : '⏳';
      console.log(`${statusIcon} ${step.step} (${step.processingTimeMs}ms)`);
      if (step.status === 'failed') {
        console.log(`   Errors: ${auditResult.steps.find(s => s.step === step.step)?.errors.join(', ')}`);
      }
    });

    console.log(`\n📊 Summary:`);
    console.log(`   Model Used: ${auditResult.modelUsed || 'N/A'}`);
    console.log(`   Recipes Generated: ${auditResult.recipesGenerated.length}`);
    console.log(`   Shopping List Items: ${auditResult.shoppingListItems.length}`);
    console.log(`   Deduction Events: ${auditResult.deductionEvents.length}`);
    console.log(`   Expiration Updates: ${auditResult.expirationUpdates.length}`);
    console.log(`   Total Processing Time: ${auditResult.processingTimeMs}ms`);

    // Tier-specific checks
    console.log(`\n🔍 Tier Checks:`);
    const tierCheck = auditResult.tierChecks[tier];
    Object.entries(tierCheck).forEach(([key, value]) => {
      const icon = value ? '✅' : '❌';
      console.log(`   ${icon} ${key}: ${value}`);
    });

    return {
      tier,
      userId,
      success: auditResult.errors.length === 0,
      errors: auditResult.errors,
      warnings: auditResult.warnings,
      processingTimeMs: auditResult.processingTimeMs,
      stepResults,
    };
  } catch (error: any) {
    console.error(`❌ Audit failed for ${tier} tier:`, error.message);
    return {
      tier,
      userId,
      success: false,
      errors: [error.message],
      warnings: [],
      processingTimeMs: Date.now() - startTime,
      stepResults: [],
    };
  }
}

/**
 * Main test function
 */
async function main() {
  console.log('\n🧪 HOLO Full Loop Audit Test');
  console.log('='.repeat(60));
  console.log('Testing complete system loop across all tiers\n');

  const results: TestResult[] = [];

  // Test Guest Tier
  const guestResult = await runTierAudit('guest');
  results.push(guestResult);

  // Test Free Tier (requires authenticated user)
  // For testing, you can provide a test user ID
  const testFreeUserId = process.env.TEST_FREE_USER_ID;
  if (testFreeUserId) {
    const freeResult = await runTierAudit('free', testFreeUserId);
    results.push(freeResult);
  } else {
    console.log('\n⚠️  Skipping Free tier test (TEST_FREE_USER_ID not set)');
  }

  // Test Premium Tier (requires authenticated premium user)
  const testPremiumUserId = process.env.TEST_PREMIUM_USER_ID;
  if (testPremiumUserId) {
    const premiumResult = await runTierAudit('premium', testPremiumUserId);
    results.push(premiumResult);
  } else {
    console.log('\n⚠️  Skipping Premium tier test (TEST_PREMIUM_USER_ID not set)');
  }

  // Final Summary
  console.log('\n' + '='.repeat(60));
  console.log('FINAL SUMMARY');
  console.log('='.repeat(60));

  results.forEach(result => {
    const icon = result.success ? '✅' : '❌';
    console.log(`\n${icon} ${result.tier.toUpperCase()} Tier:`);
    console.log(`   Success: ${result.success}`);
    console.log(`   Errors: ${result.errors.length}`);
    console.log(`   Processing Time: ${result.processingTimeMs}ms`);
    if (result.errors.length > 0) {
      console.log(`   Error Details:`);
      result.errors.forEach(err => console.log(`     - ${err}`));
    }
  });

  const allPassed = results.every(r => r.success);
  const totalTime = results.reduce((sum, r) => sum + r.processingTimeMs, 0);

  console.log(`\n${'='.repeat(60)}`);
  console.log(`Overall: ${allPassed ? '✅ ALL TESTS PASSED' : '❌ SOME TESTS FAILED'}`);
  console.log(`Total Processing Time: ${totalTime}ms`);
  console.log('='.repeat(60) + '\n');

  process.exit(allPassed ? 0 : 1);
}

// Run if executed directly
if (require.main === module) {
  main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { main as runFullLoopAuditTest };

