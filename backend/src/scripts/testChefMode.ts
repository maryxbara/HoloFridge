/**
 * Chef Mode Test Suite
 * Comprehensive testing of Premium Chef Mode functionality
 */

import { detectChefModeRequest, executeChefMode, getChefModeDebugInfo } from '../services/chefModeService.js';
import { supabase } from '../config/supabase.js';

interface TestResult {
  testName: string;
  passed: boolean;
  error?: string;
  details?: any;
}

const testResults: TestResult[] = [];

/**
 * Test Chef Mode detection
 */
function testChefModeDetection(): TestResult[] {
  const results: TestResult[] = [];
  
  const testCases = [
    {
      name: 'Reverse-sear detection',
      message: 'Explain how to perfectly reverse-sear a ribeye steak.',
      expectedDepth: 'expert' as const,
      expectedChefMode: true
    },
    {
      name: 'Dish construction detection',
      message: 'Create a restaurant-level dish using salmon, asparagus, and lemon.',
      expectedDepth: 'expert' as const,
      expectedChefMode: true
    },
    {
      name: 'Meal prep detection',
      message: 'Create a 3-day high-protein meal prep plan using batch-cooking techniques.',
      expectedDepth: 'expert' as const,
      expectedChefMode: true
    },
    {
      name: 'Recipe debugging detection',
      message: 'Why did my cheesecake crack? How to prevent it?',
      expectedDepth: 'deep' as const,
      expectedChefMode: true
    },
    {
      name: 'Chemistry detection',
      message: 'What happens if you add lemon juice to milk in a sauce?',
      expectedDepth: 'deep' as const,
      expectedChefMode: true
    },
    {
      name: 'Flavor profiling detection',
      message: 'Pair flavors for a gourmet chicken thigh dish, max 7 ingredients.',
      expectedDepth: 'expert' as const,
      expectedChefMode: true
    },
    {
      name: 'Simple question (no Chef Mode)',
      message: 'How do I cook pasta?',
      expectedDepth: 'standard' as const,
      expectedChefMode: false
    }
  ];
  
  for (const testCase of testCases) {
    const detection = detectChefModeRequest(testCase.message);
    const passed = 
      detection.requiresChefMode === testCase.expectedChefMode &&
      detection.reasoningDepth === testCase.expectedDepth;
    
    results.push({
      testName: testCase.name,
      passed,
      details: {
        detected: detection,
        expected: {
          requiresChefMode: testCase.expectedChefMode,
          reasoningDepth: testCase.expectedDepth
        }
      },
      error: passed ? undefined : 'Detection mismatch'
    });
  }
  
  return results;
}

/**
 * Test premium-only enforcement
 */
async function testPremiumEnforcement(): Promise<TestResult[]> {
  const results: TestResult[] = [];
  
  // Test with non-existent user (should fail)
  try {
    await executeChefMode(
      'Explain how to reverse-sear a steak',
      '00000000-0000-0000-0000-000000000000',
      'Test prompt',
      [],
      { reasoningDepth: 'deep' }
    );
    
    results.push({
      testName: 'Premium enforcement (non-existent user)',
      passed: false,
      error: 'Should have thrown error for non-premium user'
    });
  } catch (error: any) {
    const isExpectedError = error.message.includes('premium-only') || error.message.includes('premium');
    results.push({
      testName: 'Premium enforcement (non-existent user)',
      passed: isExpectedError,
      details: { error: error.message },
      error: isExpectedError ? undefined : 'Unexpected error type'
    });
  }
  
  return results;
}

/**
 * Test debug endpoint
 */
async function testDebugEndpoint(): Promise<TestResult[]> {
  const results: TestResult[] = [];
  
  // Test with guest user
  const guestDebug = await getChefModeDebugInfo(undefined);
  results.push({
    testName: 'Debug endpoint (guest)',
    passed: guestDebug.userTier === 'guest' && !guestDebug.chefModeActive,
    details: guestDebug
  });
  
  // Test with non-existent user (should be free)
  const freeDebug = await getChefModeDebugInfo('00000000-0000-0000-0000-000000000000');
  results.push({
    testName: 'Debug endpoint (free user)',
    passed: freeDebug.userTier === 'free' && !freeDebug.chefModeActive,
    details: freeDebug
  });
  
  return results;
}

/**
 * Run all tests
 */
export async function runChefModeTests(): Promise<void> {
  console.log('🧪 Starting Chef Mode Test Suite...\n');
  
  // Test 1: Detection
  console.log('📋 Test 1: Chef Mode Detection');
  const detectionResults = testChefModeDetection();
  testResults.push(...detectionResults);
  detectionResults.forEach(r => {
    console.log(`  ${r.passed ? '✅' : '❌'} ${r.testName}`);
    if (!r.passed) console.log(`     Error: ${r.error}`);
  });
  
  // Test 2: Premium enforcement
  console.log('\n🔒 Test 2: Premium-Only Enforcement');
  const enforcementResults = await testPremiumEnforcement();
  testResults.push(...enforcementResults);
  enforcementResults.forEach(r => {
    console.log(`  ${r.passed ? '✅' : '❌'} ${r.testName}`);
    if (!r.passed) console.log(`     Error: ${r.error}`);
  });
  
  // Test 3: Debug endpoint
  console.log('\n🔍 Test 3: Debug Endpoint');
  const debugResults = await testDebugEndpoint();
  testResults.push(...debugResults);
  debugResults.forEach(r => {
    console.log(`  ${r.passed ? '✅' : '❌'} ${r.testName}`);
  });
  
  // Summary
  console.log('\n📊 Test Summary');
  const passed = testResults.filter(r => r.passed).length;
  const total = testResults.length;
  console.log(`  Passed: ${passed}/${total}`);
  console.log(`  Failed: ${total - passed}/${total}`);
  
  if (passed === total) {
    console.log('\n✅ All tests passed!');
  } else {
    console.log('\n❌ Some tests failed. Review details above.');
  }
}

// Run tests if executed directly
if (require.main === module) {
  runChefModeTests().catch(console.error);
}

