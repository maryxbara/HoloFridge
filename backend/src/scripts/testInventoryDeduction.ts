/**
 * Test Script for Inventory Auto-Deduction System
 * Tests all tier-based scenarios and edge cases
 */

import { deductIngredients, getDeductionDebugInfo, type RecipeIngredient } from '../services/inventoryDeductionService.js';
import { supabase } from '../config/supabase.js';

interface TestCase {
  name: string;
  userTier: 'guest' | 'free' | 'premium';
  userId?: string;
  recipeIngredients: RecipeIngredient[];
  inventorySetup: Array<{
    name: string;
    quantity: number;
    unit: string;
    expiration_date?: string;
    is_open?: boolean;
  }>;
  expectedResults: {
    shouldDeduct: boolean;
    matchedCount?: number;
    shortagesCount?: number;
    leftoversCount?: number;
    expirationUpdatedCount?: number;
  };
}

const testCases: TestCase[] = [
  // Guest tier tests
  {
    name: 'Guest: Auto-deduction disabled',
    userTier: 'guest',
    recipeIngredients: [
      { name: 'chicken breast', quantity: 150, unit: 'g' },
    ],
    inventorySetup: [
      { name: 'chicken breast', quantity: 300, unit: 'g' },
    ],
    expectedResults: {
      shouldDeduct: false,
    },
  },

  // Free tier tests
  {
    name: 'Free: Basic matching and deduction',
    userTier: 'free',
    recipeIngredients: [
      { name: 'chicken breast', quantity: 150, unit: 'g' },
      { name: 'olive oil', quantity: 1, unit: 'tbsp' },
    ],
    inventorySetup: [
      { name: 'chicken breast', quantity: 300, unit: 'g' },
      { name: 'olive oil', quantity: 500, unit: 'ml' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 2,
    },
  },

  {
    name: 'Free: Unit conversion (tbsp to ml)',
    userTier: 'free',
    recipeIngredients: [
      { name: 'olive oil', quantity: 1, unit: 'tbsp' },
    ],
    inventorySetup: [
      { name: 'olive oil', quantity: 500, unit: 'ml' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
    },
  },

  {
    name: 'Free: Shortage detection',
    userTier: 'free',
    recipeIngredients: [
      { name: 'mushrooms', quantity: 300, unit: 'g' },
    ],
    inventorySetup: [
      { name: 'mushrooms', quantity: 120, unit: 'g' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
      shortagesCount: 1,
    },
  },

  // Premium tier tests
  {
    name: 'Premium: Semantic matching',
    userTier: 'premium',
    recipeIngredients: [
      { name: '2 cups spinach', quantity: 2, unit: 'cup' },
      { name: 'chicken breast', quantity: 150, unit: 'g' },
    ],
    inventorySetup: [
      { name: 'spinach', quantity: 120, unit: 'g' },
      { name: 'frozen chicken breast', quantity: 300, unit: 'g' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 2,
    },
  },

  {
    name: 'Premium: Leftover creation',
    userTier: 'premium',
    recipeIngredients: [
      { name: 'tomato sauce', quantity: 200, unit: 'ml' },
    ],
    inventorySetup: [
      { name: 'tomato sauce', quantity: 400, unit: 'ml', is_open: false },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
      leftoversCount: 1,
    },
  },

  {
    name: 'Premium: Expiration recalculation',
    userTier: 'premium',
    recipeIngredients: [
      { name: 'milk', quantity: 250, unit: 'ml' },
    ],
    inventorySetup: [
      { name: 'milk', quantity: 500, unit: 'ml', expiration_date: '2024-12-31', is_open: false },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
      expirationUpdatedCount: 1,
    },
  },

  {
    name: 'Premium: Shortage + shopping list',
    userTier: 'premium',
    recipeIngredients: [
      { name: 'mushrooms', quantity: 300, unit: 'g' },
    ],
    inventorySetup: [
      { name: 'mushrooms', quantity: 120, unit: 'g' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
      shortagesCount: 1,
    },
  },

  {
    name: 'Premium: Complex unit conversion (cups to grams)',
    userTier: 'premium',
    recipeIngredients: [
      { name: 'rice', quantity: 1, unit: 'cup' },
    ],
    inventorySetup: [
      { name: 'rice', quantity: 500, unit: 'g' },
    ],
    expectedResults: {
      shouldDeduct: true,
      matchedCount: 1,
    },
  },
];

async function runTests() {
  console.log('\n🧪 Inventory Auto-Deduction Test Suite');
  console.log('═══════════════════════════════════════════════════════════\n');

  let passed = 0;
  let failed = 0;

  for (const testCase of testCases) {
    console.log(`\n📋 Test: ${testCase.name}`);
    console.log(`   Tier: ${testCase.userTier}`);
    console.log(`   Ingredients: ${testCase.recipeIngredients.map(i => `${i.quantity} ${i.unit} ${i.name}`).join(', ')}`);

    try {
      // Setup: Create test inventory (if userId provided)
      if (testCase.userId) {
        // Clean up existing test items
        await supabase
          .from('inventory_items')
          .delete()
          .eq('user_id', testCase.userId)
          .in('name', testCase.inventorySetup.map(i => i.name));

        // Insert test inventory
        for (const item of testCase.inventorySetup) {
          await supabase.from('inventory_items').insert({
            user_id: testCase.userId,
            name: item.name,
            quantity: item.quantity,
            unit: item.unit,
            category: 'other',
            location: 'pantry',
            expiration_date: item.expiration_date || null,
            is_open: item.is_open || false,
          });
        }
      }

      // Execute deduction
      const result = await deductIngredients(testCase.userId, testCase.recipeIngredients, {
        createLeftovers: testCase.userTier === 'premium',
        updateExpiration: testCase.userTier === 'premium',
        addToShoppingList: testCase.userTier === 'premium',
      });

      // Verify results
      const checks: string[] = [];

      if (testCase.expectedResults.shouldDeduct) {
        if (result.success) {
          checks.push('✅ Deduction succeeded');
        } else {
          checks.push(`❌ Deduction failed: ${result.errors.join(', ')}`);
        }

        if (testCase.expectedResults.matchedCount !== undefined) {
          if (result.matchedIngredients.length === testCase.expectedResults.matchedCount) {
            checks.push(`✅ Matched ${result.matchedIngredients.length} ingredients`);
          } else {
            checks.push(`❌ Expected ${testCase.expectedResults.matchedCount} matches, got ${result.matchedIngredients.length}`);
          }
        }

        if (testCase.expectedResults.shortagesCount !== undefined) {
          if (result.shortagesDetected.length === testCase.expectedResults.shortagesCount) {
            checks.push(`✅ Detected ${result.shortagesDetected.length} shortages`);
          } else {
            checks.push(`❌ Expected ${testCase.expectedResults.shortagesCount} shortages, got ${result.shortagesDetected.length}`);
          }
        }

        if (testCase.expectedResults.leftoversCount !== undefined) {
          if (result.leftoversCreated.length === testCase.expectedResults.leftoversCount) {
            checks.push(`✅ Created ${result.leftoversCreated.length} leftovers`);
          } else {
            checks.push(`❌ Expected ${testCase.expectedResults.leftoversCount} leftovers, got ${result.leftoversCreated.length}`);
          }
        }

        if (testCase.expectedResults.expirationUpdatedCount !== undefined) {
          if (result.expirationUpdated.length === testCase.expectedResults.expirationUpdatedCount) {
            checks.push(`✅ Updated ${result.expirationUpdated.length} expiration dates`);
          } else {
            checks.push(`❌ Expected ${testCase.expectedResults.expirationUpdatedCount} expiration updates, got ${result.expirationUpdated.length}`);
          }
        }
      } else {
        // Guest tier: Should not deduct
        if (!result.success && result.errors.some(e => e.includes('disabled'))) {
          checks.push('✅ Auto-deduction correctly disabled for guest');
        } else {
          checks.push('❌ Auto-deduction should be disabled for guest');
        }
      }

      // Print results
      checks.forEach(check => console.log(`   ${check}`));
      console.log(`   Model: ${result.modelUsed || 'N/A'}`);
      console.log(`   Processing time: ${result.processingTimeMs}ms`);

      // Count pass/fail
      const hasFailures = checks.some(c => c.startsWith('❌'));
      if (hasFailures) {
        failed++;
      } else {
        passed++;
      }

    } catch (error: any) {
      console.log(`   ❌ Test failed with error: ${error.message}`);
      failed++;
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════');
  console.log(`\n📊 Test Results: ${passed} passed, ${failed} failed\n`);

  // Test debug endpoint
  console.log('\n🔍 Testing Debug Endpoint...');
  try {
    const debugInfo = await getDeductionDebugInfo(undefined);
    console.log(`   ✅ Debug endpoint accessible`);
    console.log(`   User tier: ${debugInfo.userTier}`);
  } catch (error: any) {
    console.log(`   ❌ Debug endpoint failed: ${error.message}`);
  }

  console.log('\n');
}

// Run tests
runTests().catch(console.error);

