/**
 * OpenAI Responses API Probe
 * Tests access to the newer /responses endpoint (different from /chat/completions)
 * 
 * Usage:
 *   npx tsx src/scripts/probe-openai-responses.ts
 * 
 * Expected: 200 with JSON response
 * If 403: Permission denied - check API key permissions
 * If 404: Model not available or endpoint not accessible
 * If 429: Quota exceeded - rate limiter + Gemini-first will help
 */

const KEY = process.env.OPENAI_API_KEY;
const BASE = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const MODEL = process.env.OPENAI_RESPONSES_MODEL || 'gpt-4o-mini';

if (!KEY) {
  console.error('❌ OPENAI_API_KEY not set in environment');
  process.exit(1);
}

(async () => {
  console.log('🔍 Probing OpenAI Responses API...');
  console.log(`   Endpoint: ${BASE}/responses`);
  console.log(`   Model: ${MODEL}`);
  console.log('');

  try {
    const r = await fetch(`${BASE}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        input: 'ping',
        max_output_tokens: 4,
      }),
    });

    const text = await r.text();
    
    console.log(`Status: ${r.status} ${r.statusText}`);
    console.log('');
    
    if (r.ok) {
      console.log('✅ SUCCESS - Responses API is accessible');
      console.log('');
      console.log('Response:');
      try {
        const json = JSON.parse(text);
        console.log(JSON.stringify(json, null, 2));
      } catch {
        console.log(text);
      }
      process.exit(0);
    } else {
      console.log('❌ FAILED');
      console.log('');
      console.log('Response:');
      console.log(text);
      console.log('');
      
      // Provide specific guidance based on status code
      if (r.status === 403) {
        console.log('💡 Diagnosis: Permission Denied');
        console.log('   - Your API key may not have access to the Responses API');
        console.log('   - This is a newer endpoint that may require special permissions');
        console.log('   - Action: Use Chat Completions API instead (/chat/completions)');
        console.log('   - Your current system already uses Chat Completions ✅');
      } else if (r.status === 404) {
        console.log('💡 Diagnosis: Not Found');
        console.log('   - Model may not be available for Responses API');
        console.log('   - Or Responses endpoint not accessible to your account');
        console.log('   - Action: Stick with Chat Completions API (already implemented) ✅');
      } else if (r.status === 429) {
        console.log('💡 Diagnosis: Rate Limited / Quota Exceeded');
        console.log('   - Add billing at: https://platform.openai.com/account/billing');
        console.log('   - Or keep using free tier (Gemini + GROQ)');
        console.log('   - Your rate limiter will protect against quota exhaustion ✅');
      } else if (r.status === 401) {
        console.log('💡 Diagnosis: Unauthorized');
        console.log('   - API key is invalid or expired');
        console.log('   - Action: Verify OPENAI_API_KEY in .env');
        console.log('   - Regenerate at: https://platform.openai.com/account/api-keys');
      } else {
        console.log('💡 Diagnosis: Unknown Error');
        console.log('   - Check OpenAI status: https://status.openai.com');
        console.log('   - Verify network connectivity');
      }
      
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Network Error:', error);
    console.log('');
    console.log('💡 Diagnosis: Connection Failed');
    console.log('   - Check internet connectivity');
    console.log('   - Verify firewall allows HTTPS to api.openai.com');
    console.log('   - Check proxy settings if applicable');
    process.exit(1);
  }
})();

