/**
 * Vision Service
 * Tier-based Vision model routing for image analysis
 */

import { env } from '../config/env.js';
import { openai, groq } from './aiService.js';
import { callGeminiVision } from './aiService.js';
import type { UserTier } from '../utils/userTier.js';
import { parseDataImage } from '../utils/image.js';
import { fitForVision } from '../utils/imageProcessor.js';
import { isPaidCallBlocked } from '../utils/paidCallGuard.js';

export interface VisionAnalysisResult {
  text?: string;
  json?: any;
  confidence?: number;
  modelUsed: string;
  fallbackUsed?: string;
  processingTimeMs: number;
}

/**
 * Call OpenAI Vision API on the shared client (answered by the primary)
 */
async function callOpenAIVision(
  prompt: string,
  imageBase64: string,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  if (!openai) {
    throw new Error('OpenAI API key not configured');
  }

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: prompt,
          },
          {
            type: 'image_url',
            image_url: {
              url: `data:image/jpeg;base64,${imageBase64}`,
            },
          },
        ],
      },
    ],
    temperature: options?.temperature || 0.3,
    max_tokens: options?.maxTokens || 1000,
  });

  if (!response.choices || response.choices.length === 0) {
    throw new Error('No response from OpenAI Vision');
  }

  return response.choices[0].message.content || '';
}

/**
 * Call Groq API (TEXT-ONLY - NOT USED FOR VISION)
 * WARNING: Groq does NOT support vision/image analysis
 * This function is deprecated for vision tasks - use Gemini or OpenAI instead
 * @deprecated Use callGeminiVision or callOpenAIVision for image analysis
 */
async function callGroqTextOnly(
  prompt: string,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  if (!groq) {
    throw new Error('Groq API key not configured');
  }

  const response = await groq.chat.completions.create({
    model: 'llama-3.1-70b',
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature: options?.temperature || 0.3,
    max_tokens: options?.maxTokens || 500,
  });

  if (!response.choices || response.choices.length === 0) {
    throw new Error('No response from Groq');
  }

  return response.choices[0].message.content || '';
}

/**
 * Analyze image with tier-based Vision model routing
 */
export async function analyzeImageWithVision(
  prompt: string,
  imageBase64: string,
  userTier: UserTier,
  options?: { temperature?: number; maxTokens?: number }
): Promise<VisionAnalysisResult> {
  const startTime = Date.now();
  let modelUsed = '';
  let fallbackUsed: string | undefined;
  let result = '';

  try {
    // Validate image data URL if it starts with 'data:image/'
    if (imageBase64.startsWith('data:image/')) {
      try {
        const parsed = parseDataImage(imageBase64);
        if (parsed.bytes < 1024) {
          throw new Error('IMAGE_TOO_SMALL: Image too small for vision analysis (minimum 1KB)');
        }
        // Extract just the base64 part for the AI APIs
        imageBase64 = parsed.base64;
      } catch (err: any) {
        if (err.message?.includes('IMAGE_TOO_SMALL')) {
          throw err;
        }
        throw new Error(`BAD_REQUEST: ${err.message || 'Invalid image data URL'}`);
      }
    }
    if (imageBase64) {
      imageBase64 = await fitForVision(imageBase64);
    }
    // Guest Tier: Gemini Vision (Groq doesn't support vision - can't see images)
    // Using Gemini Flash for all guest tier vision requests
    if (userTier === 'guest') {
      modelUsed = 'gemini-flash-vision';
      try {
        console.log(`[Vision] Guest tier: Using Gemini Flash Vision, image size: ${imageBase64.length} bytes`);
        result = await callGeminiVision(prompt, imageBase64, options);
        console.log(`[Vision] Gemini Flash Vision success, response length: ${result.length}`);
      } catch (error: any) {
        if (isPaidCallBlocked(error)) throw error;
        console.warn(`[Vision] Gemini failed for guest, trying GPT-4o-mini:`, error.message);
        fallbackUsed = 'gpt-4o-mini-vision';
        modelUsed = 'gpt-4o-mini-vision';
        result = await callOpenAIVision(prompt, imageBase64, options);
      }
    }
    // Free Tier: Gemini Flash Vision with GPT-4o-mini fallback
    else if (userTier === 'free') {
      modelUsed = 'gemini-flash-vision';
      try {
        console.log(`[Vision] Free tier: Using Gemini Flash Vision`);
        result = await callGeminiVision(prompt, imageBase64, options);
        console.log(`[Vision] Gemini Flash Vision success, response length: ${result.length}`);
      } catch (error: any) {
        if (isPaidCallBlocked(error)) throw error;
        console.warn(`[Vision] Gemini failed for free tier, trying GPT-4o-mini:`, error.message);
        fallbackUsed = 'gpt-4o-mini-vision';
        modelUsed = 'gpt-4o-mini-vision';
        result = await callOpenAIVision(prompt, imageBase64, options);
      }
    }
    // Premium: one call on the shared client, which answers it with the
    // primary (gpt-4o-mini if Luna fails).
    //
    // Reached by every tier that is not guest or free, which in practice is
    // premium: standard is refused at the provider boundary like the others. The
    // comment used to read "premium, standard, family" and describe standard as
    // a paid tier, which is true of the subscription and false of the API budget
    // — standard buys everything except our variable cost.
    else {
      modelUsed = 'gpt-4o-mini-vision';
      result = await callOpenAIVision(prompt, imageBase64, options);
    }

    const processingTime = Date.now() - startTime;

    return {
      text: result,
      modelUsed,
      fallbackUsed,
      processingTimeMs: processingTime,
    };
  } catch (error: any) {
    // Rewrapping a refusal would lose the status and the paywall flag with it, and
    // the caller would answer 500 "Vision analysis failed" to a user who is simply
    // at their monthly budget or on the wrong plan.
    if (isPaidCallBlocked(error)) throw error;
    console.error(`[Vision] All models failed for tier ${userTier}:`, error.message);
    throw new Error(`Vision analysis failed: ${error.message}`);
  }
}

/**
 * Extract structured JSON from Vision response
 */
export function parseVisionJSON(response: string): any {
  let jsonText = response.trim();

  // Remove markdown code fences anywhere in the text (models sometimes add
  // leading prose like "Here is the JSON:" before/around the fenced block)
  jsonText = jsonText.replace(/```json/gi, '').replace(/```/g, '').trim();

  // Fast path: try parsing as-is
  try {
    return JSON.parse(jsonText);
  } catch {
    // Fall through to recovery below
  }

  // Recovery: extract the outermost JSON object/array from surrounding text.
  // Large multi-product responses often include leading/trailing prose or get
  // truncated at the token limit, which breaks a naive JSON.parse.
  const objStart = jsonText.indexOf('{');
  const arrStart = jsonText.indexOf('[');
  let start = -1;
  if (objStart === -1) start = arrStart;
  else if (arrStart === -1) start = objStart;
  else start = Math.min(objStart, arrStart);

  if (start !== -1) {
    const candidate = jsonText.slice(start);

    // Try trimming back to the last closing bracket first
    const lastBrace = candidate.lastIndexOf('}');
    const lastBracket = candidate.lastIndexOf(']');
    const lastClose = Math.max(lastBrace, lastBracket);
    if (lastClose !== -1) {
      try {
        return JSON.parse(candidate.slice(0, lastClose + 1));
      } catch {
        // Fall through to brace-balancing repair
      }
    }

    // Repair truncated JSON by closing any unterminated string/brackets
    const repaired = closeTruncatedJSON(candidate);
    if (repaired) {
      try {
        return JSON.parse(repaired);
      } catch {
        // Give up and return raw text below
      }
    }
  }

  console.warn('[Vision] Failed to parse JSON, returning text');
  return { rawText: jsonText };
}

/**
 * Attempt to close a truncated JSON string by balancing open brackets and
 * terminating an unclosed string. Best-effort recovery for responses cut off
 * at the token limit.
 */
function closeTruncatedJSON(text: string): string | null {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ']') {
      stack.pop();
    }
  }

  if (stack.length === 0 && !inString) return null;

  let result = text;

  // Close an unterminated string
  if (inString) result += '"';

  // Drop a trailing comma or dangling key/colon that would break parsing
  result = result.replace(/,\s*$/, '').replace(/:\s*$/, ': null');

  // Close open brackets in reverse order
  for (let i = stack.length - 1; i >= 0; i--) {
    result += stack[i] === '{' ? '}' : ']';
  }

  return result;
}

