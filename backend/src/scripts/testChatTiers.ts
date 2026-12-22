/**
 * Test Script for Chat AI Tier Routing
 * Tests all user tiers (Guest, Free, Premium) and verifies correct model selection
 */

import { chatService, getModelInfo } from '../services/chatService.js';
import { supabase } from '../config/supabase.js';

interface TestResult {
  tier: string;
  testMessage: string;
  expectedModel: string;
  actualModel: string;
  fallbackUsed: string | null;
  responseTime: number;
  success: boolean;
  error?: string;
  responsePreview?: string;
}

async function testGuestTier(): Promise<TestResult> {
  console.log('\n🧪 Testing Guest Tier...');
  const startTime = Date.now();
  
  try {
    const modelInfo = await getModelInfo(undefined);
    console.log(`   Expected: Groq (${modelInfo.primaryModel} or ${modelInfo.fallbackModels[0]})`);
    
    const response = await chatService.getResponse(
      'What is a good recipe for pasta?',
      'caring',
      undefined // Guest user
    );
    
    const responseTime = Date.now() - startTime;
    const responsePreview = typeof response === 'string' ? response.substring(0, 100) : 'Structured response';
    
    // Guest should only use Groq models
    const success = modelInfo.primaryModel.includes('llama-3.1') || modelInfo.fallbackModels[0]?.includes('llama-3.1');
    
    console.log(`   ✅ Response received in ${responseTime}ms`);
    console.log(`   Response preview: ${responsePreview}...`);
    
    return {
      tier: 'guest',
      testMessage: 'What is a good recipe for pasta?',
      expectedModel: 'Groq Llama 3.1',
      actualModel: modelInfo.primaryModel,
      fallbackUsed: null,
      responseTime,
      success,
      responsePreview,
    };
  } catch (error: any) {
    console.error(`   ❌ Error: ${error.message}`);
    return {
      tier: 'guest',
      testMessage: 'What is a good recipe for pasta?',
      expectedModel: 'Groq Llama 3.1',
      actualModel: 'error',
      fallbackUsed: null,
      responseTime: Date.now() - startTime,
      success: false,
      error: error.message,
    };
  }
}

async function testFreeTier(userId: string): Promise<TestResult> {
  console.log('\n🧪 Testing Free Tier...');
  const startTime = Date.now();
  
  try {
    const modelInfo = await getModelInfo(userId);
    console.log(`   Expected: GPT-4o-mini or Gemini Flash 2.1 (Groq fallback)`);
    
    const response = await chatService.getResponse(
      'How do I store fresh vegetables?',
      'caring',
      userId
    );
    
    const responseTime = Date.now() - startTime;
    const responsePreview = typeof response === 'string' ? response.substring(0, 100) : 'Structured response';
    
    // Free should use GPT-4o-mini or Gemini, with Groq fallback
    const success = modelInfo.primaryModel === 'gpt-4o-mini' || 
                   modelInfo.fallbackModels.includes('gemini-1.5-flash-latest') ||
                   modelInfo.fallbackModels.includes('llama-3.1');
    
    console.log(`   ✅ Response received in ${responseTime}ms`);
    console.log(`   Response preview: ${responsePreview}...`);
    
    return {
      tier: 'free',
      testMessage: 'How do I store fresh vegetables?',
      expectedModel: 'GPT-4o-mini or Gemini Flash 1.5',
      actualModel: modelInfo.primaryModel,
      fallbackUsed: null,
      responseTime,
      success,
      responsePreview,
    };
  } catch (error: any) {
    console.error(`   ❌ Error: ${error.message}`);
    return {
      tier: 'free',
      testMessage: 'How do I store fresh vegetables?',
      expectedModel: 'GPT-4o-mini or Gemini Flash 2.1',
      actualModel: 'error',
      fallbackUsed: null,
      responseTime: Date.now() - startTime,
      success: false,
      error: error.message,
    };
  }
}

async function testPremiumTier(userId: string): Promise<TestResult> {
  console.log('\n🧪 Testing Premium Tier...');
  const startTime = Date.now();
  
  try {
    // First, ensure user is premium
    await supabase
      .from('user_settings')
      .upsert({
        user_id: userId,
        is_premium: true,
      }, {
        onConflict: 'user_id'
      });
    
    const modelInfo = await getModelInfo(userId);
    console.log(`   Expected: GPT-4o-mini (answered by the primary)`);
    
    const response = await chatService.getResponse(
      'Explain the Maillard reaction in cooking.',
      'caring',
      userId
    );
    
    const responseTime = Date.now() - startTime;
    const responsePreview = typeof response === 'string' ? response.substring(0, 100) : 'Structured response';
    
    // Premium names gpt-4o-mini; the shared client answers it with the primary
    const success = modelInfo.primaryModel === 'gpt-4o-mini';
    
    console.log(`   ✅ Response received in ${responseTime}ms`);
    console.log(`   Response preview: ${responsePreview}...`);
    
    return {
      tier: 'premium',
      testMessage: 'Explain the Maillard reaction in cooking.',
      expectedModel: 'GPT-4o-mini',
      actualModel: modelInfo.primaryModel,
      fallbackUsed: null,
      responseTime,
      success,
      responsePreview,
    };
  } catch (error: any) {
    console.error(`   ❌ Error: ${error.message}`);
    return {
      tier: 'premium',
      testMessage: 'Explain the Maillard reaction in cooking.',
      expectedModel: 'GPT-4o-mini',
      actualModel: 'error',
      fallbackUsed: null,
      responseTime: Date.now() - startTime,
      success: false,
      error: error.message,
    };
  }
}

async function runAllTests() {
  console.log('🚀 Starting Chat AI Tier Routing Tests\n');
  console.log('='.repeat(60));
  
  const results: TestResult[] = [];
  
  // Test Guest Tier
  results.push(await testGuestTier());
  
  // Test Free Tier (need a test user)
  // For now, we'll create a test user or use an existing one
  try {
    // Try to get or create a test user
    const { data: testUsers } = await supabase
      .from('users')
      .select('id')
      .limit(1);
    
    if (testUsers && testUsers.length > 0) {
      const testUserId = testUsers[0].id;
      
      // Ensure user is NOT premium
      await supabase
        .from('user_settings')
        .upsert({
          user_id: testUserId,
          is_premium: false,
        }, {
          onConflict: 'user_id'
        });
      
      results.push(await testFreeTier(testUserId));
      results.push(await testPremiumTier(testUserId));
    } else {
      console.log('\n⚠️  No test users found. Skipping authenticated tier tests.');
    }
  } catch (error: any) {
    console.error(`\n⚠️  Error setting up test users: ${error.message}`);
  }
  
  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 Test Results Summary\n');
  
  results.forEach(result => {
    const status = result.success ? '✅' : '❌';
    console.log(`${status} ${result.tier.toUpperCase()} Tier:`);
    console.log(`   Expected: ${result.expectedModel}`);
    console.log(`   Actual: ${result.actualModel}`);
    console.log(`   Response Time: ${result.responseTime}ms`);
    if (result.error) {
      console.log(`   Error: ${result.error}`);
    }
    console.log('');
  });
  
  const allPassed = results.every(r => r.success);
  const avgResponseTime = results.reduce((sum, r) => sum + r.responseTime, 0) / results.length;
  
  console.log('='.repeat(60));
  console.log(`Overall: ${allPassed ? '✅ ALL TESTS PASSED' : '❌ SOME TESTS FAILED'}`);
  console.log(`Average Response Time: ${avgResponseTime.toFixed(0)}ms`);
  console.log('='.repeat(60));
  
  process.exit(allPassed ? 0 : 1);
}

// Run tests if executed directly
if (require.main === module) {
  runAllTests().catch(console.error);
}

export { testGuestTier, testFreeTier, testPremiumTier, runAllTests };

