/**
 * Budget AI Test Suite
 * Comprehensive tests for Financial/Budget AI in Meal Plan system
 */

import { budgetAIService, type BudgetMealPlanRequest } from '../services/budgetAIService.js';
import { getUserTier } from '../utils/userTier.js';

interface TestResult {
  testName: string;
  passed: boolean;
  error?: string;
  details?: any;
}

/**
 * Test 1: Guest users - Budget feature blocked
 */
export async function testGuestBudgetBlocked(): Promise<TestResult> {
  try {
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 10,
      currency: 'EUR',
    };
    
    try {
      await budgetAIService.generateBudgetMealPlan(undefined, request);
      return {
        testName: 'Guest Budget Blocked',
        passed: false,
        error: 'Guest users should not be able to use budget features',
      };
    } catch (error: any) {
      if (error.message?.includes('Premium') || error.message?.includes('available')) {
        return {
          testName: 'Guest Budget Blocked',
          passed: true,
          details: { message: error.message },
        };
      }
      return {
        testName: 'Guest Budget Blocked',
        passed: false,
        error: `Unexpected error: ${error.message}`,
      };
    }
  } catch (error: any) {
    return {
      testName: 'Guest Budget Blocked',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 2: Free tier - Limited cost estimation
 */
export async function testFreeTierLimitedFeatures(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier !== 'free') {
      return {
        testName: 'Free Tier Limited Features',
        passed: false,
        error: `User is ${tier}, not free`,
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 10,
      currency: 'EUR',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    // Check that free tier has limited features
    const hasDetailedBreakdown = result.costBreakdown?.breakfast?.ingredients?.length > 0;
    const hasOptimizationNotes = result.optimizationNotes?.length > 0 && 
                                 !result.optimizationNotes[0]?.includes('Free tier');
    
    if (hasDetailedBreakdown || hasOptimizationNotes) {
      return {
        testName: 'Free Tier Limited Features',
        passed: false,
        error: 'Free tier should not have detailed breakdowns or optimization',
        details: { hasDetailedBreakdown, hasOptimizationNotes },
      };
    }
    
    return {
      testName: 'Free Tier Limited Features',
      passed: true,
      details: {
        totalCost: result.totalCost,
        hasApproximateCosts: true,
      },
    };
  } catch (error: any) {
    return {
      testName: 'Free Tier Limited Features',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 3: Premium tier - Full financial features
 */
export async function testPremiumTierFullFeatures(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier !== 'premium') {
      return {
        testName: 'Premium Tier Full Features',
        passed: false,
        error: `User is ${tier}, not premium`,
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 10,
      currency: 'EUR',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    // Check for full features
    const hasDetailedBreakdown = result.costBreakdown?.breakfast?.ingredients?.length > 0;
    const hasShoppingListCosts = result.shoppingList?.some(item => item.price !== undefined);
    const hasSubstitutions = result.substitutionsApplied?.length >= 0; // Can be 0 if not needed
    
    if (!hasDetailedBreakdown || !hasShoppingListCosts) {
      return {
        testName: 'Premium Tier Full Features',
        passed: false,
        error: 'Premium tier should have detailed breakdowns and shopping list costs',
        details: { hasDetailedBreakdown, hasShoppingListCosts },
      };
    }
    
    return {
      testName: 'Premium Tier Full Features',
      passed: true,
      details: {
        totalCost: result.totalCost,
        hasDetailedBreakdown,
        hasShoppingListCosts,
        hasSubstitutions,
      },
    };
  } catch (error: any) {
    return {
      testName: 'Premium Tier Full Features',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 4: Cost breakdown structure
 */
export async function testCostBreakdown(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier === 'guest') {
      return {
        testName: 'Cost Breakdown',
        passed: false,
        error: 'Guest users cannot test cost breakdown',
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 10,
      currency: 'EUR',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    if (!result.costBreakdown) {
      return {
        testName: 'Cost Breakdown',
        passed: false,
        error: 'Cost breakdown is missing',
      };
    }
    
    const breakdown = result.costBreakdown;
    const hasMealTypes = breakdown.breakfast && breakdown.lunch && breakdown.dinner;
    const hasTotalDailyCost = breakdown.totalDailyCost !== undefined;
    const hasBudgetStatus = breakdown.budgetStatus !== undefined;
    
    if (!hasMealTypes || !hasTotalDailyCost || !hasBudgetStatus) {
      return {
        testName: 'Cost Breakdown',
        passed: false,
        error: 'Cost breakdown is incomplete',
        details: { hasMealTypes, hasTotalDailyCost, hasBudgetStatus },
      };
    }
    
    return {
      testName: 'Cost Breakdown',
      passed: true,
      details: breakdown,
    };
  } catch (error: any) {
    return {
      testName: 'Cost Breakdown',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 5: Over-budget detection (Premium only)
 */
export async function testOverBudgetDetection(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier !== 'premium') {
      return {
        testName: 'Over-Budget Detection',
        passed: false,
        error: `User is ${tier}, premium required`,
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 2,
      budget: 5, // Very low budget
      currency: 'EUR',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    if (result.overBudget && !result.budgetExceededBy) {
      return {
        testName: 'Over-Budget Detection',
        passed: false,
        error: 'Over-budget but no exceeded amount provided',
      };
    }
    
    if (result.overBudget && result.budgetExceededBy && result.budgetExceededBy <= 0) {
      return {
        testName: 'Over-Budget Detection',
        passed: false,
        error: 'Budget exceeded amount should be positive',
      };
    }
    
    return {
      testName: 'Over-Budget Detection',
      passed: true,
      details: {
        overBudget: result.overBudget,
        budgetExceededBy: result.budgetExceededBy,
        totalCost: result.totalCost,
        budgetLimit: result.budgetLimit,
      },
    };
  } catch (error: any) {
    return {
      testName: 'Over-Budget Detection',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 6: Shopping list cost integration
 */
export async function testShoppingListCosts(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier === 'guest') {
      return {
        testName: 'Shopping List Costs',
        passed: false,
        error: 'Guest users cannot test shopping list costs',
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 3,
      budget: 25,
      currency: 'EUR',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    if (!result.shoppingList || result.shoppingList.length === 0) {
      return {
        testName: 'Shopping List Costs',
        passed: false,
        error: 'Shopping list is empty',
      };
    }
    
    // Check that items have cost information
    const itemsWithCosts = result.shoppingList.filter(item => 
      item.price !== undefined || item.totalItemCost !== undefined
    );
    
    if (itemsWithCosts.length === 0) {
      return {
        testName: 'Shopping List Costs',
        passed: false,
        error: 'No items have cost information',
      };
    }
    
    // Premium should have more detailed cost info
    if (tier === 'premium') {
      const hasCheaperAlternatives = result.shoppingList.some(item => item.cheaperAlternative);
      const hasAlreadyHave = result.shoppingList.some(item => item.alreadyHave !== undefined);
      
      return {
        testName: 'Shopping List Costs',
        passed: true,
        details: {
          totalItems: result.shoppingList.length,
          itemsWithCosts: itemsWithCosts.length,
          hasCheaperAlternatives,
          hasAlreadyHave,
        },
      };
    }
    
    return {
      testName: 'Shopping List Costs',
      passed: true,
      details: {
        totalItems: result.shoppingList.length,
        itemsWithCosts: itemsWithCosts.length,
      },
    };
  } catch (error: any) {
    return {
      testName: 'Shopping List Costs',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 7: Regional price adjustment (Premium only)
 */
export async function testRegionalPricing(userId: string): Promise<TestResult> {
  try {
    const tier = await getUserTier(userId);
    if (tier !== 'premium') {
      return {
        testName: 'Regional Pricing',
        passed: false,
        error: `User is ${tier}, premium required`,
      };
    }
    
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 20,
      currency: 'EUR',
      region: 'Lithuania',
    };
    
    const result = await budgetAIService.generateBudgetMealPlan(userId, request);
    
    if (!result.regionalPricingUsed) {
      return {
        testName: 'Regional Pricing',
        passed: false,
        error: 'Regional pricing flag not set',
      };
    }
    
    return {
      testName: 'Regional Pricing',
      passed: true,
      details: {
        region: request.region,
        regionalPricingUsed: result.regionalPricingUsed,
      },
    };
  } catch (error: any) {
    return {
      testName: 'Regional Pricing',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Test 8: Debug endpoint
 */
export async function testDebugEndpoint(userId: string | undefined): Promise<TestResult> {
  try {
    const request: BudgetMealPlanRequest = {
      days: 1,
      budget: 10,
      currency: 'EUR',
    };
    
    const debugInfo = await budgetAIService.getBudgetAIDebugInfo(userId, request);
    
    const requiredFields = [
      'userTier',
      'modelUsed',
      'totalCost',
      'budgetLimit',
      'overBudget',
      'processingTimeMs',
    ];
    
    const missingFields = requiredFields.filter(field => !(field in debugInfo));
    
    if (missingFields.length > 0) {
      return {
        testName: 'Debug Endpoint',
        passed: false,
        error: `Missing fields: ${missingFields.join(', ')}`,
      };
    }
    
    return {
      testName: 'Debug Endpoint',
      passed: true,
      details: debugInfo,
    };
  } catch (error: any) {
    return {
      testName: 'Debug Endpoint',
      passed: false,
      error: error.message,
    };
  }
}

/**
 * Run all tests
 */
export async function runAllTests(freeUserId?: string, premiumUserId?: string): Promise<{
  passed: number;
  failed: number;
  results: TestResult[];
}> {
  const results: TestResult[] = [];
  
  // Test 1: Guest
  results.push(await testGuestBudgetBlocked());
  
  // Test 2: Free tier
  if (freeUserId) {
    results.push(await testFreeTierLimitedFeatures(freeUserId));
    results.push(await testCostBreakdown(freeUserId));
    results.push(await testShoppingListCosts(freeUserId));
  }
  
  // Test 3: Premium tier
  if (premiumUserId) {
    results.push(await testPremiumTierFullFeatures(premiumUserId));
    results.push(await testCostBreakdown(premiumUserId));
    results.push(await testOverBudgetDetection(premiumUserId));
    results.push(await testShoppingListCosts(premiumUserId));
    results.push(await testRegionalPricing(premiumUserId));
  }
  
  // Test 8: Debug endpoint (works for all tiers)
  results.push(await testDebugEndpoint(undefined));
  if (freeUserId) {
    results.push(await testDebugEndpoint(freeUserId));
  }
  if (premiumUserId) {
    results.push(await testDebugEndpoint(premiumUserId));
  }
  
  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  
  return { passed, failed, results };
}

