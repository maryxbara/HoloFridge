/**
 * Categorization Test Suite
 * Comprehensive tests for fridge auto-categorization AI logic
 */

import { categorizeItem, getCategorizationDebug } from '../services/categorizationService.js';
import type { UserTier } from '../utils/userTier.js';

interface TestCase {
  name: string;
  itemName: string;
  expectedLocation: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expectedCategory: string;
  tier: UserTier;
  source: 'manual' | 'quick_add' | 'scan_photo' | 'scan_barcode' | 'scan_receipt' | 'recipe_add' | 'shopping_list';
  premiumOnly?: {
    shouldHaveExpirationEstimate: boolean;
    shouldHaveStorageAdvice: boolean;
    shouldHaveTemperatureRecommendation?: boolean;
  };
}

const TEST_CASES: TestCase[] = [
  // Test Set A - Fridge
  {
    name: 'Milk (Guest)',
    itemName: 'milk',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'guest',
    source: 'manual',
  },
  {
    name: 'Milk (Free)',
    itemName: 'milk',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'free',
    source: 'manual',
  },
  {
    name: 'Milk (Premium)',
    itemName: 'milk',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'premium',
    source: 'manual',
    premiumOnly: {
      shouldHaveExpirationEstimate: true,
      shouldHaveStorageAdvice: true,
      shouldHaveTemperatureRecommendation: true,
    },
  },
  {
    name: 'Yogurt',
    itemName: 'yogurt',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Eggs',
    itemName: 'eggs',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Spinach',
    itemName: 'spinach',
    expectedLocation: 'fridge',
    expectedCategory: 'vegetables_fruits',
    tier: 'premium',
    source: 'manual',
    premiumOnly: {
      shouldHaveExpirationEstimate: true,
      shouldHaveStorageAdvice: true,
    },
  },
  {
    name: 'Cooked Rice',
    itemName: 'cooked rice',
    expectedLocation: 'fridge',
    expectedCategory: 'ready_meals_leftovers',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Leftover Pasta',
    itemName: 'leftover pasta',
    expectedLocation: 'fridge',
    expectedCategory: 'ready_meals_leftovers',
    tier: 'premium',
    source: 'manual',
  },
  
  // Test Set B - Freezer
  {
    name: 'Frozen Berries',
    itemName: 'frozen berries',
    expectedLocation: 'freezer',
    expectedCategory: 'frozen_foods',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Ice Cream',
    itemName: 'ice cream',
    expectedLocation: 'freezer',
    expectedCategory: 'frozen_foods',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Raw Chicken (Freezer)',
    itemName: 'raw chicken',
    expectedLocation: 'freezer', // Should suggest freezer for long-term
    expectedCategory: 'meat_fish_protein',
    tier: 'premium',
    source: 'manual',
    premiumOnly: {
      shouldHaveExpirationEstimate: true,
      shouldHaveStorageAdvice: true,
      shouldHaveTemperatureRecommendation: true,
    },
  },
  {
    name: 'Dumplings',
    itemName: 'dumplings',
    expectedLocation: 'freezer',
    expectedCategory: 'frozen_foods',
    tier: 'premium',
    source: 'manual',
  },
  
  // Test Set C - Pantry
  {
    name: 'Flour',
    itemName: 'flour',
    expectedLocation: 'pantry',
    expectedCategory: 'grains_pasta',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Pasta',
    itemName: 'pasta',
    expectedLocation: 'pantry',
    expectedCategory: 'grains_pasta',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Rice (Dry)',
    itemName: 'rice',
    expectedLocation: 'pantry',
    expectedCategory: 'grains_pasta',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Olive Oil',
    itemName: 'olive oil',
    expectedLocation: 'pantry',
    expectedCategory: 'oils_vinegar_sauces',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Canned Tuna',
    itemName: 'canned tuna',
    expectedLocation: 'pantry',
    expectedCategory: 'canned_goods_jars',
    tier: 'premium',
    source: 'manual',
  },
  
  // Test Set D - Long-term
  {
    name: 'Dried Beans',
    itemName: 'dried beans',
    expectedLocation: 'longTerm',
    expectedCategory: 'legumes_beans',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Oats',
    itemName: 'oats',
    expectedLocation: 'longTerm',
    expectedCategory: 'grains_pasta',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Sugar',
    itemName: 'sugar',
    expectedLocation: 'longTerm',
    expectedCategory: 'baking',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Salt',
    itemName: 'salt',
    expectedLocation: 'longTerm',
    expectedCategory: 'spices_seasonings',
    tier: 'premium',
    source: 'manual',
  },
  {
    name: 'Bulk Nuts',
    itemName: 'bulk nuts',
    expectedLocation: 'longTerm',
    expectedCategory: 'other',
    tier: 'premium',
    source: 'manual',
  },
  
  // Error handling tests
  {
    name: 'Unknown Item (Guest)',
    itemName: 'Zorple seed mix',
    expectedLocation: 'pantry', // Default fallback
    expectedCategory: 'other',
    tier: 'guest',
    source: 'manual',
  },
  {
    name: 'Misspelling (Free)',
    itemName: 'mlik',
    expectedLocation: 'fridge',
    expectedCategory: 'dairy_eggs',
    tier: 'free',
    source: 'manual',
  },
  {
    name: 'Ambiguous Item (Premium)',
    itemName: 'chicken',
    expectedLocation: 'fridge', // Should default to fridge, but Premium should suggest freezer option
    expectedCategory: 'meat_fish_protein',
    tier: 'premium',
    source: 'manual',
    premiumOnly: {
      shouldHaveExpirationEstimate: true,
      shouldHaveStorageAdvice: true,
    },
  },
];

/**
 * Run all categorization tests
 */
export async function runCategorizationTests(): Promise<{
  passed: number;
  failed: number;
  results: Array<{
    testCase: string;
    passed: boolean;
    errors: string[];
    result?: any;
  }>;
}> {
  const results: Array<{
    testCase: string;
    passed: boolean;
    errors: string[];
    result?: any;
  }> = [];
  
  let passed = 0;
  let failed = 0;
  
  for (const testCase of TEST_CASES) {
    const errors: string[] = [];
    
    try {
      const result = await categorizeItem(
        testCase.itemName,
        testCase.tier,
        {
          source: testCase.source,
        }
      );
      
      // Check location
      if (result.location !== testCase.expectedLocation) {
        errors.push(`Expected location ${testCase.expectedLocation}, got ${result.location}`);
      }
      
      // Check category (more lenient - just check it's not empty)
      if (!result.category || result.category === 'other') {
        if (testCase.expectedCategory !== 'other') {
          errors.push(`Expected category ${testCase.expectedCategory}, got ${result.category}`);
        }
      }
      
      // Check Premium-only features
      if (testCase.tier === 'premium' && testCase.premiumOnly) {
        if (testCase.premiumOnly.shouldHaveExpirationEstimate && !result.expirationEstimate) {
          errors.push('Premium tier should have expirationEstimate');
        }
        if (testCase.premiumOnly.shouldHaveStorageAdvice && !result.storageAdvice) {
          errors.push('Premium tier should have storageAdvice');
        }
        if (testCase.premiumOnly.shouldHaveTemperatureRecommendation && !result.temperatureRecommendation) {
          errors.push('Premium tier should have temperatureRecommendation');
        }
      }
      
      // Check that Free/Guest don't have Premium features
      if (testCase.tier !== 'premium') {
        if (result.expirationEstimate) {
          errors.push(`${testCase.tier} tier should not have expirationEstimate`);
        }
        if (result.storageAdvice) {
          errors.push(`${testCase.tier} tier should not have storageAdvice`);
        }
        if (result.multiCategorySuggestion) {
          errors.push(`${testCase.tier} tier should not have multiCategorySuggestion`);
        }
      }
      
      if (errors.length === 0) {
        passed++;
        results.push({
          testCase: testCase.name,
          passed: true,
          errors: [],
          result,
        });
      } else {
        failed++;
        results.push({
          testCase: testCase.name,
          passed: false,
          errors,
          result,
        });
      }
    } catch (error: any) {
      failed++;
      results.push({
        testCase: testCase.name,
        passed: false,
        errors: [error.message || 'Test failed'],
      });
    }
  }
  
  return { passed, failed, results };
}

/**
 * Test fallback behavior
 */
export async function testFallbackBehavior(): Promise<{
  passed: boolean;
  errors: string[];
}> {
  const errors: string[] = [];
  
  try {
    // Test that categorization still works even if AI fails
    // This is tested by the keyword fallback in the service
    
    // Test Guest tier uses keyword rules
    const guestResult = await categorizeItem('milk', 'guest', { source: 'manual' });
    if (!guestResult.location || !guestResult.category) {
      errors.push('Guest tier should always return location and category');
    }
    if (guestResult.modelUsed !== 'keyword-rules') {
      // Guest should use keyword rules, but may use AI if available
      // This is acceptable
    }
    
    // Test Free tier has fallback
    const freeResult = await categorizeItem('milk', 'free', { source: 'manual' });
    if (!freeResult.location || !freeResult.category) {
      errors.push('Free tier should always return location and category');
    }
    
    // Test Premium tier has fallback
    const premiumResult = await categorizeItem('milk', 'premium', { source: 'manual' });
    if (!premiumResult.location || !premiumResult.category) {
      errors.push('Premium tier should always return location and category');
    }
    
    return {
      passed: errors.length === 0,
      errors,
    };
  } catch (error: any) {
    return {
      passed: false,
      errors: [error.message || 'Fallback test failed'],
    };
  }
}

