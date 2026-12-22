/**
 * CLIP Validator (Optional)
 * 
 * Uses OpenAI Vision API to validate image-dish matching for borderline cases.
 * Only used when CLIP_VALIDATION_ENABLED=true and OPENAI_API_KEY is configured.
 */

import OpenAI from 'openai';
import { env } from '../../config/env.js';
import { installAiBilling } from '../../utils/aiBilling.js';

interface ValidationResult {
  valid: boolean;
  confidence: number;
  reason: string;
  details?: {
    dishMatch: boolean;
    ingredientsVisible: string[];
    issues: string[];
  };
}

/**
 * Check if CLIP validation is enabled and configured
 */
export function isClipValidationEnabled(): boolean {
  const enabled = process.env.CLIP_VALIDATION_ENABLED === 'true';
  const hasApiKey = !!env.OPENAI_API_KEY;
  return enabled && hasApiKey;
}

/**
 * Create OpenAI client for vision
 */
function createOpenAIClient(): OpenAI {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY not configured');
  }
  
  return installAiBilling(
    new OpenAI({
      apiKey,
      baseURL: env.OPENAI_BASE_URL || undefined,
      timeout: 60000, // 60 seconds
    }),
    'openai',
  )!;
}

/**
 * Validate image matches expected dish using vision model
 */
export async function validateWithVision(
  imageUrl: string,
  expectedDish: string,
  keyIngredients: string[]
): Promise<ValidationResult> {
  if (!isClipValidationEnabled()) {
    return {
      valid: true,
      confidence: 0.5,
      reason: 'CLIP validation disabled',
    };
  }
  
  try {
    const openai = createOpenAIClient();
    const model = process.env.OPENAI_VERIFY_MODEL || process.env.OPENAI_RESPONSES_MODEL || 'gpt-4o-mini';
    
    const prompt = `You are a food image validator. Analyze this image and determine if it shows "${expectedDish}".

Key ingredients that should be visible (if applicable): ${keyIngredients.join(', ')}

Respond with JSON only:
{
  "dishMatch": boolean (true if image clearly shows the expected dish),
  "confidence": number (0-1, how confident you are),
  "ingredientsVisible": string[] (list of key ingredients you can see),
  "issues": string[] (any problems with the image),
  "reason": string (brief explanation)
}

Be strict: the image must clearly show the dish, not a similar dish or raw ingredients.`;

    const response = await openai.chat.completions.create({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageUrl, detail: 'low' } },
          ],
        },
      ],
      max_tokens: 500,
      response_format: { type: 'json_object' },
    });
    
    const content = response.choices[0]?.message?.content;
    if (!content) {
      return {
        valid: false,
        confidence: 0,
        reason: 'Empty response from vision model',
      };
    }
    
    const result = JSON.parse(content);
    
    return {
      valid: result.dishMatch === true && result.confidence >= 0.7,
      confidence: result.confidence || 0,
      reason: result.reason || 'No reason provided',
      details: {
        dishMatch: result.dishMatch,
        ingredientsVisible: result.ingredientsVisible || [],
        issues: result.issues || [],
      },
    };
  } catch (error: any) {
    console.error('[CLIP_VALIDATOR] Error:', error.message);
    
    // Don't fail the whole pipeline if vision validation fails
    return {
      valid: true, // Assume valid if we can't check
      confidence: 0.5,
      reason: `Vision validation error: ${error.message}`,
    };
  }
}

/**
 * Batch validate multiple images (with rate limiting)
 */
export async function batchValidateWithVision(
  images: Array<{
    imageUrl: string;
    expectedDish: string;
    keyIngredients: string[];
  }>,
  options: {
    concurrency?: number;
    delayMs?: number;
  } = {}
): Promise<ValidationResult[]> {
  const { concurrency = 2, delayMs = 500 } = options;
  
  if (!isClipValidationEnabled()) {
    return images.map(() => ({
      valid: true,
      confidence: 0.5,
      reason: 'CLIP validation disabled',
    }));
  }
  
  const results: ValidationResult[] = [];
  
  // Process in batches
  for (let i = 0; i < images.length; i += concurrency) {
    const batch = images.slice(i, i + concurrency);
    
    const batchResults = await Promise.all(
      batch.map(img => validateWithVision(img.imageUrl, img.expectedDish, img.keyIngredients))
    );
    
    results.push(...batchResults);
    
    // Rate limiting delay
    if (i + concurrency < images.length) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  
  return results;
}
