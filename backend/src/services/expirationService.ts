/**
 * Expiration Prediction Service
 * AI-powered expiration prediction with tier-based model routing
 * Supports Guest/Free/Premium tiers with appropriate model selection
 */

import { openai, groq, callGemini } from './aiService.js';
import { analyzeImageWithVision, parseVisionJSON } from './visionService.js';
import type { UserTier } from '../utils/userTier.js';
import { env } from '../config/env.js';

export interface ExpirationPrediction {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  estimatedExpirationDate: string | null; // ISO date string
  expirationRange: {
    min: number; // days
    max: number; // days
  };
  freshnessScore: number | null; // 0-100, Premium only
  spoilageRisk: 'low' | 'medium' | 'high' | 'critical' | null; // Premium only
  storageAdvice: string | null; // Premium only
  aiConfidence: number; // 0-1
  source: 'manual' | 'scan_photo' | 'barcode' | 'receipt' | 'quick_add' | 'recipe_leftover' | 'shopping_list';
  // Premium-only fields
  temperatureAware?: boolean;
  humidityEffects?: string | null;
  crossContaminationRisk?: boolean;
  moldRisk?: boolean;
  batchCookingLeftover?: boolean;
  dynamicUpdate?: boolean; // Whether expiration updates over time
}

export interface ExpirationDebugInfo {
  userTier: UserTier;
  textModelUsed: string;
  visionModelUsed?: string;
  fallbackUsed?: string;
  estimatedExpirationDate: string | null;
  expirationRange: { min: number; max: number };
  freshnessScore: number | null;
  spoilageRisk: string | null;
  storageAdvice: string | null;
  source: string;
  processingTimeMs: number;
  rawResponse?: any;
}

/**
 * Static expiration rules for Guest tier (fallback)
 */
const STATIC_EXPIRATION_RULES: Record<string, { min: number; max: number }> = {
  // Dairy
  'milk': { min: 3, max: 7 },
  'yogurt': { min: 7, max: 14 },
  'cottage cheese': { min: 5, max: 10 },
  'cheese': { min: 7, max: 21 },
  'butter': { min: 30, max: 90 },
  'eggs': { min: 14, max: 28 },
  
  // Meat
  'chicken': { min: 1, max: 2 },
  'beef': { min: 1, max: 3 },
  'pork': { min: 1, max: 3 },
  'fish': { min: 1, max: 2 },
  'ground beef': { min: 1, max: 2 },
  'minced beef': { min: 1, max: 2 },
  
  // Produce
  'spinach': { min: 3, max: 7 },
  'lettuce': { min: 5, max: 10 },
  'broccoli': { min: 3, max: 7 },
  'carrots': { min: 14, max: 30 },
  'tomatoes': { min: 5, max: 10 },
  'berries': { min: 3, max: 7 },
  'bananas': { min: 3, max: 7 },
  
  // Cooked foods
  'cooked rice': { min: 1, max: 2 },
  'leftover pasta': { min: 3, max: 4 },
  'cooked meat': { min: 3, max: 4 },
  'soup': { min: 3, max: 4 },
  
  // Frozen
  'frozen chicken': { min: 180, max: 365 },
  'frozen berries': { min: 180, max: 365 },
  'frozen vegetables': { min: 180, max: 365 },
};

/**
 * Get static expiration for Guest tier
 */
function getStaticExpiration(name: string, category: string): { min: number; max: number } {
  const lowerName = name.toLowerCase();
  
  // Check exact matches first
  if (STATIC_EXPIRATION_RULES[lowerName]) {
    return STATIC_EXPIRATION_RULES[lowerName];
  }
  
  // Check category-based rules
  if (category.includes('dairy') || category.includes('egg')) {
    return { min: 5, max: 14 };
  }
  if (category.includes('meat') || category.includes('fish') || category.includes('protein')) {
    return { min: 1, max: 3 };
  }
  if (category.includes('vegetable') || category.includes('fruit')) {
    return { min: 3, max: 7 };
  }
  if (category.includes('frozen')) {
    return { min: 180, max: 365 };
  }
  
  // Default
  return { min: 3, max: 7 };
}

/**
 * Today, as the ISO date the models are anchored to and predictions are
 * compared against.
 */
function todayIso(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Take the model's absolute date only when it is today or later.
 *
 * The models answer with a bare `YYYY-MM-DD`, so a reply anchored to anything
 * but today's date — or an unparseable one — lands in the past, and a product
 * saved as "expired weeks ago" is deleted by the inventory auto-cleanup the
 * next time the app starts. When that happens, count the predicted shelf life
 * forward from today instead.
 */
function resolveExpirationDate(predicted: unknown, fallbackDays: number): string {
  if (typeof predicted === 'string' && predicted.trim()) {
    const parsed = new Date(predicted);
    if (!isNaN(parsed.getTime())) {
      const iso = parsed.toISOString().split('T')[0];
      if (iso >= todayIso()) return iso;
    }
  }

  const fallback = new Date();
  fallback.setDate(fallback.getDate() + Math.max(1, Math.round(fallbackDays)));
  return fallback.toISOString().split('T')[0];
}

/**
 * Predict expiration using AI models based on tier
 */
export async function predictExpiration(
  item: {
    name: string;
    category: string;
    quantity: number;
    unit: string;
    source: ExpirationPrediction['source'];
    purchaseDate?: string; // ISO date string
    receiptDate?: string; // ISO date string
    imageBase64?: string; // For vision-based spoilage detection (Premium)
    storageLocation?: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
    temperature?: number; // Celsius (Premium only)
    humidity?: number; // Percentage (Premium only)
    isOpen?: boolean;
    daysSincePurchase?: number; // For dynamic updates (Premium)
  },
  userTier: UserTier,
  /**
   * Whether this caller may reach a model. Defaults to true; false takes the
   * guest's static rules. Receipt scanning passes false: its one model call
   * per scan is the extraction, not one more per product.
   */
  options: { allowAi?: boolean } = {}
): Promise<ExpirationPrediction & { debugInfo?: ExpirationDebugInfo }> {
  const startTime = Date.now();
  let textModelUsed = '';
  let visionModelUsed: string | undefined;
  let fallbackUsed: string | undefined;
  
  try {
    // Guest Tier, or a caller that may not reach a model: Static rules only
    if (userTier === 'guest' || options.allowAi === false) {
      const staticRule = getStaticExpiration(item.name, item.category);
      const today = new Date();
      const minDate = new Date(today);
      minDate.setDate(minDate.getDate() + staticRule.min);
      const maxDate = new Date(today);
      maxDate.setDate(maxDate.getDate() + staticRule.max);
      
      const result: ExpirationPrediction = {
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        estimatedExpirationDate: maxDate.toISOString().split('T')[0],
        expirationRange: staticRule,
        freshnessScore: null,
        spoilageRisk: null,
        storageAdvice: null,
        aiConfidence: 0.5, // Low confidence for static rules
        source: item.source,
      };
      
      return {
        ...result,
        debugInfo: {
          userTier,
          textModelUsed: 'static-rules',
          estimatedExpirationDate: result.estimatedExpirationDate,
          expirationRange: result.expirationRange,
          freshnessScore: null,
          spoilageRisk: null,
          storageAdvice: null,
          source: item.source,
          processingTimeMs: Date.now() - startTime,
        },
      };
    }
    
    // Free Tier: GPT-4o-mini or Gemini Flash
    if (userTier === 'free') {
      textModelUsed = 'gpt-4o-mini';
      let prompt = `Estimate expiration date for this food item:

Today's date: ${todayIso()}
Name: ${item.name}
Category: ${item.category}
Quantity: ${item.quantity} ${item.unit}
${item.purchaseDate ? `Purchase Date: ${item.purchaseDate}` : ''}
${item.receiptDate ? `Receipt Date: ${item.receiptDate}` : ''}
${item.isOpen ? 'Status: Opened' : 'Status: Unopened'}

Return JSON in this exact format:
{
  "estimatedExpirationDate": "YYYY-MM-DD",
  "expirationRange": {
    "min": <days>,
    "max": <days>
  },
  "storageAdvice": "Brief storage recommendation",
  "aiConfidence": <0-1>
}

"estimatedExpirationDate" must be today's date or later.
Use general food safety rules. Do not include advanced microbiology or temperature-specific reasoning.`;

      let response = '';
      try {
        if (openai) {
          const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            max_tokens: 500,
            response_format: { type: 'json_object' },
          });
          response = completion.choices[0].message.content || '';
        } else if (groq) {
          // Dead since S2: `groq` is always null. Gemini's branch was removed.
          textModelUsed = 'groq-llama-70b';
          fallbackUsed = 'groq-llama-70b';
          const completion = await groq.chat.completions.create({
            model: 'llama-3.1-70b',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            max_tokens: 500,
            response_format: { type: 'json_object' },
          });
          response = completion.choices[0].message.content || '';
        } else {
          throw new Error('No AI service available');
        }
      } catch (error: any) {
        console.warn('[Expiration] Free tier AI failed, using static rules:', error.message);
        fallbackUsed = 'static-rules';
        const staticRule = getStaticExpiration(item.name, item.category);
        const today = new Date();
        const maxDate = new Date(today);
        maxDate.setDate(maxDate.getDate() + staticRule.max);
        
        return {
          name: item.name,
          category: item.category,
          quantity: item.quantity,
          unit: item.unit,
          estimatedExpirationDate: maxDate.toISOString().split('T')[0],
          expirationRange: staticRule,
          freshnessScore: null,
          spoilageRisk: null,
          storageAdvice: 'Store according to category guidelines',
          aiConfidence: 0.5,
          source: item.source,
          debugInfo: {
            userTier: 'free',
            textModelUsed: 'static-rules',
            fallbackUsed: 'static-rules',
            estimatedExpirationDate: maxDate.toISOString().split('T')[0],
            expirationRange: staticRule,
            freshnessScore: null,
            spoilageRisk: null,
            storageAdvice: 'Store according to category guidelines',
            source: item.source,
            processingTimeMs: Date.now() - startTime,
          },
        };
      }
      
      const parsed = parseVisionJSON(response);

      const result: ExpirationPrediction = {
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        estimatedExpirationDate: resolveExpirationDate(
          parsed.estimatedExpirationDate,
          parsed.expirationRange?.max || 7,
        ),
        expirationRange: parsed.expirationRange || { min: 3, max: 7 },
        freshnessScore: null,
        spoilageRisk: null,
        storageAdvice: parsed.storageAdvice || null,
        aiConfidence: parsed.aiConfidence || 0.7,
        source: item.source,
      };
      
      return {
        ...result,
        debugInfo: {
          userTier: 'free',
          textModelUsed,
          fallbackUsed,
          estimatedExpirationDate: result.estimatedExpirationDate,
          expirationRange: result.expirationRange,
          freshnessScore: null,
          spoilageRisk: null,
          storageAdvice: result.storageAdvice,
          source: item.source,
          processingTimeMs: Date.now() - startTime,
          rawResponse: parsed,
        },
      };
    }
    
    // Premium Tier: one model call with advanced features
    if (userTier === 'premium') {
      textModelUsed = 'gpt-4o-mini';
      
      // Build comprehensive prompt for Premium
      let prompt = `You are a food safety expert. Provide detailed expiration prediction for this item:

Today's date: ${todayIso()}
Name: ${item.name}
Category: ${item.category}
Quantity: ${item.quantity} ${item.unit}
${item.purchaseDate ? `Purchase Date: ${item.purchaseDate}` : ''}
${item.receiptDate ? `Receipt Date: ${item.receiptDate}` : ''}
${item.storageLocation ? `Storage Location: ${item.storageLocation}` : ''}
${item.temperature !== undefined ? `Storage Temperature: ${item.temperature}°C` : ''}
${item.humidity !== undefined ? `Storage Humidity: ${item.humidity}%` : ''}
${item.isOpen !== undefined ? `Status: ${item.isOpen ? 'Opened' : 'Unopened'}` : ''}
${item.daysSincePurchase !== undefined ? `Days Since Purchase: ${item.daysSincePurchase}` : ''}

Provide detailed analysis including:
1. Accurate expiration estimation using item origin
2. Temperature-aware predictions (if temperature provided)
3. Humidity effects (if humidity provided)
4. Cross-contamination risk detection
5. Mold/spoilage risk identification
6. Batch cooking leftovers prediction (if applicable)
7. Dynamic updates over time (if daysSincePurchase provided)

Return JSON in this exact format:
{
  "estimatedExpirationDate": "YYYY-MM-DD",
  "expirationRange": {
    "min": <days>,
    "max": <days>
  },
  "freshnessScore": <0-100>,
  "spoilageRisk": "low" | "medium" | "high" | "critical",
  "storageAdvice": "Detailed storage recommendation",
  "temperatureAware": <boolean>,
  "humidityEffects": "<description or null>",
  "crossContaminationRisk": <boolean>,
  "moldRisk": <boolean>,
  "batchCookingLeftover": <boolean>,
  "dynamicUpdate": <boolean>,
  "aiConfidence": <0-1>
}

"estimatedExpirationDate" must be today's date or later.`;

      // If image provided, use vision for spoilage detection
      if (item.imageBase64) {
        visionModelUsed = 'gpt-4o-mini-vision';
        try {
          const visionResult = await analyzeImageWithVision(
            `Analyze this food item image for visual spoilage indicators:
- Wilted leaves
- Mold spots
- Browning/discoloration
- Cracks or damage
- Liquid separation
- Freezer burn
- Any signs of spoilage

${prompt}

Also assess visual freshness indicators and adjust expiration prediction accordingly.`,
            item.imageBase64,
            'premium',
            { temperature: 0.2, maxTokens: 1000 }
          );
          
          visionModelUsed = visionResult.modelUsed;
          fallbackUsed = visionResult.fallbackUsed;
          
          // Merge vision analysis with text prediction
          const visionParsed = parseVisionJSON(visionResult.text || '{}');
          
          // Use vision-enhanced prompt
          prompt += `\n\nVisual Analysis Results:\n${JSON.stringify(visionParsed, null, 2)}`;
        } catch (visionError: any) {
          console.warn('[Expiration] Vision analysis failed, continuing with text-only:', visionError.message);
          visionModelUsed = 'none';
        }
      }
      
      const completion = await openai!.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens: 1000,
        response_format: { type: 'json_object' },
      });
      const response = completion.choices[0].message.content || '';
      
      const parsed = parseVisionJSON(response);

      const result: ExpirationPrediction = {
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        estimatedExpirationDate: resolveExpirationDate(
          parsed.estimatedExpirationDate,
          parsed.expirationRange?.max || 7,
        ),
        expirationRange: parsed.expirationRange || { min: 3, max: 7 },
        freshnessScore: parsed.freshnessScore !== undefined ? parsed.freshnessScore : null,
        spoilageRisk: parsed.spoilageRisk || null,
        storageAdvice: parsed.storageAdvice || null,
        aiConfidence: parsed.aiConfidence || 0.85,
        source: item.source,
        temperatureAware: parsed.temperatureAware || false,
        humidityEffects: parsed.humidityEffects || null,
        crossContaminationRisk: parsed.crossContaminationRisk || false,
        moldRisk: parsed.moldRisk || false,
        batchCookingLeftover: parsed.batchCookingLeftover || false,
        dynamicUpdate: parsed.dynamicUpdate || false,
      };
      
      return {
        ...result,
        debugInfo: {
          userTier: 'premium',
          textModelUsed,
          visionModelUsed,
          fallbackUsed,
          estimatedExpirationDate: result.estimatedExpirationDate,
          expirationRange: result.expirationRange,
          freshnessScore: result.freshnessScore,
          spoilageRisk: result.spoilageRisk,
          storageAdvice: result.storageAdvice,
          source: item.source,
          processingTimeMs: Date.now() - startTime,
          rawResponse: parsed,
        },
      };
    }
    
    // Fallback (should not reach here)
    throw new Error(`Unknown user tier: ${userTier}`);
    
  } catch (error: any) {
    console.error(`[Expiration] Error for tier ${userTier}:`, error);
    
    // Fallback to static rules
    const staticRule = getStaticExpiration(item.name, item.category);
    const today = new Date();
    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + staticRule.max);
    
    return {
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      unit: item.unit,
      estimatedExpirationDate: maxDate.toISOString().split('T')[0],
      expirationRange: staticRule,
      freshnessScore: null,
      spoilageRisk: null,
      storageAdvice: 'Store according to category guidelines',
      aiConfidence: 0.3,
      source: item.source,
      debugInfo: {
        userTier,
        textModelUsed: 'static-rules-fallback',
        fallbackUsed: 'static-rules',
        estimatedExpirationDate: maxDate.toISOString().split('T')[0],
        expirationRange: staticRule,
        freshnessScore: null,
        spoilageRisk: null,
        storageAdvice: 'Store according to category guidelines',
        source: item.source,
        processingTimeMs: Date.now() - startTime,
      },
    };
  }
}

/**
 * Update expiration dynamically for Premium tier
 * Recalculates expiration based on current age
 */
export async function updateExpirationDynamically(
  item: {
    name: string;
    category: string;
    originalExpirationDate: string; // ISO date string
    purchaseDate: string; // ISO date string
    daysSincePurchase: number;
    storageLocation?: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
    isOpen?: boolean;
  },
  userTier: UserTier
): Promise<ExpirationPrediction> {
  if (userTier !== 'premium') {
    // Free/Guest: Return static expiration (no dynamic updates)
    const staticRule = getStaticExpiration(item.name, item.category);
    const today = new Date();
    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + staticRule.max);
    
    return {
      name: item.name,
      category: item.category,
      quantity: 1,
      unit: 'pieces',
      estimatedExpirationDate: maxDate.toISOString().split('T')[0],
      expirationRange: staticRule,
      freshnessScore: null,
      spoilageRisk: null,
      storageAdvice: null,
      aiConfidence: 0.5,
      source: 'manual',
    };
  }
  
  // Premium: Dynamic update
  return predictExpiration({
    name: item.name,
    category: item.category,
    quantity: 1,
    unit: 'pieces',
    source: 'manual',
    purchaseDate: item.purchaseDate,
    daysSincePurchase: item.daysSincePurchase,
    storageLocation: item.storageLocation,
    isOpen: item.isOpen,
  }, 'premium');
}

