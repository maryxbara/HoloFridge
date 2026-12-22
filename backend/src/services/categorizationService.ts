/**
 * Categorization Service
 * Tier-based AI categorization for inventory items
 * Handles all entry points: manual add, quick add, scan photo, barcode, receipt, recipe add, shopping list
 */

import { openai, groq, callGemini } from './aiService.js';
import { analyzeImageWithVision, parseVisionJSON } from './visionService.js';
import { HOLO_CALL_TOKEN_LIMITS } from './holoScopedContext.js';
import type { UserTier } from '../utils/userTier.js';
import { capitalizeProductName } from '../utils/capitalizeProductName.js';

export interface CategorizationResult {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expirationEstimate?: string | null; // Premium only: date range or days
  expirationDate?: string | null; // Specific date if provided
  storageAdvice?: string; // Premium only: detailed storage guidance
  aiConfidence?: number;
  source: 'manual' | 'quick_add' | 'scan_photo' | 'scan_barcode' | 'scan_receipt' | 'recipe_add' | 'shopping_list';
  // Premium only fields
  multiCategorySuggestion?: string; // e.g., "store half in freezer"
  humidityRecommendation?: string; // Premium only
  temperatureRecommendation?: string; // Premium only
  longTermStorage?: boolean; // Premium only
  dietaryTags?: string[]; // Premium only
  // Debug fields
  modelUsed?: string;
  fallbackUsed?: string;
  processingTimeMs?: number;
}

export interface CategorizationDebugInfo {
  userTier: UserTier;
  textModelUsed?: string;
  visionModelUsed?: string;
  fallbackUsed?: string;
  inferredCategory: string;
  inferredLocation: string;
  expirationEstimate?: string | null;
  storageAdvice?: string;
  aiConfidence?: number;
  source: string;
  processingTimeMs?: number;
  detectedItemsCount?: number; // For vision
}

/**
 * Simple keyword-based categorization for Guest tier
 * Returns accurate category based on product name
 */
function categorizeWithKeywords(itemName: string): {
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  confidence: number;
} {
  const lowerName = itemName.toLowerCase();
  
  // Dairy & Eggs - IMPORTANT: eggs go here, not snacks!
  const dairyEggsKeywords = [
    'milk', 'yogurt', 'yoghurt', 'cheese', 'butter', 'cream', 'sour cream',
    'cottage cheese', 'ricotta', 'mozzarella', 'cheddar', 'parmesan',
    'egg', 'eggs', 'large eggs', 'medium eggs', 'organic eggs',
    'kefir', 'buttermilk', 'half and half', 'whipping cream'
  ];
  
  // Vegetables & Fruits
  const vegetablesFruitsKeywords = [
    'banana', 'bananas', 'apple', 'apples', 'orange', 'oranges',
    'lemon', 'lemons', 'lime', 'limes', 'grape', 'grapes',
    'strawberry', 'strawberries', 'blueberry', 'blueberries',
    'raspberry', 'raspberries', 'cherry', 'cherries', 'peach', 'peaches',
    'pear', 'pears', 'mango', 'mangoes', 'pineapple', 'watermelon', 'melon',
    'kiwi', 'avocado', 'tomato', 'tomatoes', 'cherry tomato', 'cherry tomatoes',
    'cucumber', 'cucumbers', 'carrot', 'carrots', 'celery',
    'lettuce', 'spinach', 'kale', 'cabbage', 'broccoli',
    'cauliflower', 'pepper', 'peppers', 'onion', 'onions',
    'garlic', 'mushroom', 'mushrooms', 'zucchini', 'squash',
    'eggplant', 'potato', 'potatoes', 'sweet potato',
    'corn', 'peas', 'green beans', 'asparagus'
  ];
  
  // Meat, Fish & Protein
  const meatFishKeywords = [
    'chicken', 'beef', 'pork', 'lamb', 'turkey', 'duck',
    'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'shrimp', 'prawns',
    'crab', 'lobster', 'seafood', 'ham', 'bacon', 'sausage', 'sausages',
    'steak', 'ground beef', 'ground turkey', 'deli meat', 'cold cuts',
    'tofu', 'tempeh', 'seitan'
  ];
  
  // Grains & Bakery
  const grainsBakeryKeywords = [
    'bread', 'bagel', 'bagels', 'croissant', 'muffin', 'muffins',
    'baguette', 'roll', 'rolls', 'bun', 'buns', 'tortilla', 'tortillas',
    'pita', 'naan', 'flatbread', 'english muffin'
  ];
  
  // Sweets & Snacks - INCLUDING CHOCOLATE BRANDS (check before dairy!)
  const sweetsSnacksKeywords = [
    // Chocolate brands (important: "milka" contains "milk" but is chocolate!)
    'milka', 'lindt', 'ferrero', 'kinder', 'nutella', 'oreo', 'snickers', 'mars', 'twix',
    'bounty', 'kitkat', 'kit kat', 'toblerone', 'raffaello', 'ritter sport', 'cadbury',
    'hershey', 'reese', 'maltesers', 'm&m', 'skittles', 'haribo', 'trolli',
    'roshen', 'korona', 'svitoch', 'avk',
    // Generic sweets
    'chocolate', 'candy', 'cookie', 'cookies', 'cake', 'pie',
    'donut', 'doughnut', 'ice cream', 'chips', 'crisps', 'crackers',
    'popcorn', 'pretzel', 'pretzels', 'gummy', 'snack bar', 'granola bar',
    'wafer', 'biscuit', 'brownie', 'muffin', 'cupcake'
  ];
  
  // Grains & Pasta
  const grainsPastaKeywords = [
    'pasta', 'spaghetti', 'noodles', 'rice', 'quinoa', 'oats', 'oatmeal',
    'cereal', 'cornflakes', 'granola', 'couscous', 'barley'
  ];
  
  // Legumes & Beans
  const legumesKeywords = [
    'beans', 'lentils', 'chickpeas', 'black beans', 'kidney beans',
    'pinto beans', 'hummus'
  ];
  
  // Drinks
  const drinksKeywords = [
    'coffee', 'tea', 'juice', 'soda', 'cola', 'water', 'sparkling water'
  ];
  
  // Oils & Fats
  const oilsFatsKeywords = [
    'oil', 'olive oil', 'vegetable oil', 'coconut oil', 'cooking spray'
  ];
  
  // Spices & Seasonings
  const spicesKeywords = [
    'salt', 'pepper', 'black pepper', 'spice', 'spices', 'herb', 'herbs',
    'oregano', 'basil', 'thyme', 'rosemary', 'cumin', 'paprika',
    'cinnamon', 'nutmeg', 'curry', 'garlic powder', 'onion powder'
  ];
  
  // Canned goods
  const cannedKeywords = [
    'canned', 'can of', 'soup', 'tomato sauce', 'tomato paste'
  ];
  
  // Freezer items
  const freezerKeywords = [
    'frozen', 'ice cream', 'ice', 'frozen berries', 'frozen vegetables',
    'frozen chicken', 'frozen meat', 'frozen fish', 'dumplings', 'pizza',
    'frozen meal', 'frozen dinner', 'ice cubes', 'popsicle'
  ];
  
  // Check freezer first
  for (const keyword of freezerKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'ready_meals_leftovers', location: 'freezer', confidence: 0.85 };
    }
  }
  
  // IMPORTANT: Check Sweets & Snacks BEFORE Dairy!
  // This catches brand names like "Milka" that contain "milk" but are chocolate
  for (const keyword of sweetsSnacksKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'sweets_snacks', location: 'pantry', confidence: 0.9 };
    }
  }
  
  // Dairy & Eggs - check after sweets to avoid false matches (Milka != Milk)
  for (const keyword of dairyEggsKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'dairy_eggs', location: 'fridge', confidence: 0.9 };
    }
  }
  
  // Meat & Fish
  for (const keyword of meatFishKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'meat_fish_protein', location: 'fridge', confidence: 0.85 };
    }
  }
  
  // Vegetables & Fruits
  for (const keyword of vegetablesFruitsKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'vegetables_fruits', location: 'fridge', confidence: 0.85 };
    }
  }
  
  // Grains & Bakery
  for (const keyword of grainsBakeryKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'grains_bakery', location: 'pantry', confidence: 0.8 };
    }
  }
  
  // Sweets & Snacks already checked earlier (to catch chocolate brands before dairy)
  
  // Grains & Pasta
  for (const keyword of grainsPastaKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'grains_pasta', location: 'pantry', confidence: 0.8 };
    }
  }
  
  // Legumes
  for (const keyword of legumesKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'legumes_beans', location: 'pantry', confidence: 0.8 };
    }
  }
  
  // Drinks
  for (const keyword of drinksKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'drinks', location: 'pantry', confidence: 0.75 };
    }
  }
  
  // Oils
  for (const keyword of oilsFatsKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'fats_oils', location: 'pantry', confidence: 0.8 };
    }
  }
  
  // Spices
  for (const keyword of spicesKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'spices_seasonings', location: 'pantry', confidence: 0.8 };
    }
  }
  
  // Canned
  for (const keyword of cannedKeywords) {
    if (lowerName.includes(keyword)) {
      return { category: 'canned_goods_jars', location: 'pantry', confidence: 0.75 };
    }
  }
  
  // Default fallback
  return {
    category: 'other',
    location: 'pantry',
    confidence: 0.5
  };
}

/**
 * Categorize item using AI based on tier
 */
async function categorizeWithAI(
  itemName: string,
  userTier: UserTier,
  context?: {
    image?: string;
    quantity?: number;
    unit?: string;
  },
  /**
   * Whether this caller may reach a model at all. Defaults to true so every
   * existing call site is unchanged; false takes the same keyword path a guest
   * takes. See `categorizeItem`.
   */
  allowAi: boolean = true
): Promise<{
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expirationEstimate?: string | null;
  storageAdvice?: string;
  multiCategorySuggestion?: string;
  humidityRecommendation?: string;
  temperatureRecommendation?: string;
  longTermStorage?: boolean;
  dietaryTags?: string[];
  confidence: number;
  modelUsed: string;
  fallbackUsed?: string;
}> {
  const startTime = Date.now();
  let modelUsed = '';
  let fallbackUsed: string | undefined;
  
  try {
    // Guest tier, or a user who has not allowed AI: keyword matching only. The
    // item name is exactly what would have been sent to the model, so for a
    // caller without consent this is the whole point — and it still returns a
    // sensible category and location rather than nothing.
    if (userTier === 'guest' || !allowAi) {
      const keywordResult = categorizeWithKeywords(itemName);
      return {
        ...keywordResult,
        modelUsed: 'keyword-rules',
        fallbackUsed: undefined,
      };
    }
    
    // Free tier: Use GPT-4o-mini or Gemini Flash, fallback to Groq
    if (userTier === 'free') {
      const prompt = `Categorize this food item: "${itemName}"

Return JSON with:
{
  "category": "One of: dairy_eggs, vegetables_fruits, meat_fish_protein, grains_bread, grains_pasta, sweets_snacks, drinks_beverages, condiments_sauces, frozen_foods, canned_goods, other",
  "location": "One of: fridge, freezer, pantry, longTerm",
  "confidence": 0.0-1.0,
  "rationale": "Brief explanation"
}

Return ONLY the JSON, no other text.`;

      try {
        // Try Gemini Flash first (fast and free)
        if (callGemini) {
          const response = await callGemini(prompt, { temperature: 0.2, maxTokens: 200 });
          modelUsed = 'gemini-flash';
          
          const parsed = parseVisionJSON(response);
          if (parsed.category && parsed.location) {
            return {
              category: parsed.category,
              location: parsed.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
              confidence: parsed.confidence || 0.7,
              modelUsed,
              fallbackUsed,
            };
          }
        }
      } catch (geminiError: any) {
        console.warn('[Categorization] Gemini failed, trying GPT-4o-mini:', geminiError.message);
        fallbackUsed = 'gemini-flash';
      }
      
      // Fallback to GPT-4o-mini
      if (openai) {
        try {
          const response = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 200,
          });
          
          modelUsed = fallbackUsed ? 'gpt-4o-mini' : 'gpt-4o-mini';
          if (fallbackUsed) {
            fallbackUsed = 'gemini-flash';
          }
          
          const content = response.choices[0]?.message?.content || '{}';
          const parsed = parseVisionJSON(content);
          
          if (parsed.category && parsed.location) {
            return {
              category: parsed.category,
              location: parsed.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
              confidence: parsed.confidence || 0.7,
              modelUsed,
              fallbackUsed,
            };
          }
        } catch (gptError: any) {
          console.warn('[Categorization] GPT-4o-mini failed, trying Groq:', gptError.message);
          if (!fallbackUsed) fallbackUsed = 'gpt-4o-mini';
        }
      }
      
      // Final fallback to Groq
      if (groq) {
        try {
          const response = await groq.chat.completions.create({
            model: 'llama-3.1-70b',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 200,
          });
          
          modelUsed = 'groq-llama-70b';
          if (!fallbackUsed) fallbackUsed = 'gpt-4o-mini';
          
          const content = response.choices[0]?.message?.content || '{}';
          const parsed = parseVisionJSON(content);
          
          if (parsed.category && parsed.location) {
            return {
              category: parsed.category,
              location: parsed.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
              confidence: parsed.confidence || 0.6,
              modelUsed,
              fallbackUsed,
            };
          }
        } catch (groqError: any) {
          console.error('[Categorization] All AI models failed, using keyword fallback');
        }
      }
      
      // Ultimate fallback: keyword matching
      const keywordResult = categorizeWithKeywords(itemName);
      return {
        ...keywordResult,
        modelUsed: 'keyword-rules',
        fallbackUsed: 'groq-llama-70b',
      };
    }
    
    // Premium tier: one model call, keyword rules if it fails
    if (userTier === 'premium') {
      const prompt = `Analyze this food item and provide comprehensive categorization: "${itemName}"

Return JSON with:
{
  "category": "One of: dairy_eggs, vegetables_fruits, meat_fish_protein, grains_bread, grains_pasta, sweets_snacks, drinks_beverages, condiments_sauces, frozen_foods, canned_goods, other",
  "location": "One of: fridge, freezer, pantry, longTerm",
  "expirationEstimate": "Estimated expiration date range (e.g., '5-7 days' or '2024-12-20 to 2024-12-25')",
  "storageAdvice": "Detailed storage recommendations including temperature, humidity, placement",
  "multiCategorySuggestion": "If item can be stored in multiple locations, suggest (e.g., 'store half in freezer for long-term')",
  "humidityRecommendation": "Humidity level recommendation",
  "temperatureRecommendation": "Temperature recommendation (e.g., '0-4°C' or '-18°C')",
  "longTermStorage": true/false,
  "dietaryTags": ["tag1", "tag2"],
  "confidence": 0.0-1.0
}

Return ONLY the JSON, no other text.`;

      if (openai) {
        try {
          const response = await openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.2,
            max_tokens: 500,
          });
          
          modelUsed = 'gpt-4o-mini';
          
          const content = response.choices[0]?.message?.content || '{}';
          const parsed = parseVisionJSON(content);
          
          if (parsed.category && parsed.location) {
            return {
              category: parsed.category,
              location: parsed.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
              expirationEstimate: parsed.expirationEstimate || null,
              storageAdvice: parsed.storageAdvice,
              multiCategorySuggestion: parsed.multiCategorySuggestion,
              humidityRecommendation: parsed.humidityRecommendation,
              temperatureRecommendation: parsed.temperatureRecommendation,
              longTermStorage: parsed.longTermStorage || false,
              dietaryTags: parsed.dietaryTags || [],
              confidence: parsed.confidence || 0.85,
              modelUsed,
              fallbackUsed,
            };
          }
        } catch (gptMiniError: any) {
          console.error('[Categorization] Premium model call failed, using keyword fallback');
        }
      }
      
      // Fallback to keyword matching
      const keywordResult = categorizeWithKeywords(itemName);
      return {
        ...keywordResult,
        modelUsed: 'keyword-rules',
        fallbackUsed: 'gpt-4o-mini',
      };
    }
    
    // Should never reach here, but provide fallback
    const keywordResult = categorizeWithKeywords(itemName);
    return {
      ...keywordResult,
      modelUsed: 'keyword-rules',
      fallbackUsed: undefined,
    };
    
  } catch (error: any) {
    console.error('[Categorization] Error:', error);
    const keywordResult = categorizeWithKeywords(itemName);
    return {
      ...keywordResult,
      modelUsed: 'keyword-rules',
      fallbackUsed: modelUsed || 'unknown',
    };
  }
}

/**
 * Categorize item from image (for scan photo)
 */
async function categorizeFromImage(
  imageBase64: string,
  userTier: UserTier
): Promise<{
  items: Array<{
    name: string;
    category: string;
    location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
    expirationEstimate?: string | null;
    storageAdvice?: string;
    confidence: number;
  }>;
  modelUsed: string;
  fallbackUsed?: string;
}> {
  const startTime = Date.now();
  let modelUsed = '';
  let fallbackUsed: string | undefined;
  
  try {
    let prompt = `Analyze this image and detect all food items. For each item, return JSON array:
[
  {
    "name": "Product name",
    "category": "One of: dairy_eggs, vegetables_fruits, meat_fish_protein, grains_bread, grains_pasta, sweets_snacks, drinks_beverages, condiments_sauces, frozen_foods, canned_goods, other",
    "location": "One of: fridge, freezer, pantry, longTerm",
    "confidence": 0.0-1.0`;

    if (userTier === 'premium') {
      prompt += `,
    "expirationEstimate": "Estimated expiration date range",
    "storageAdvice": "Detailed storage recommendations"`;
    }

    prompt += `
  }
]

Return ONLY the JSON array, no other text.`;

    const visionResult = await analyzeImageWithVision(
      prompt,
      imageBase64,
      userTier,
      {
        temperature: 0.3,
        maxTokens: userTier === 'premium' ? HOLO_CALL_TOKEN_LIMITS.output : 1000,
      }
    );

    modelUsed = visionResult.modelUsed;
    fallbackUsed = visionResult.fallbackUsed;

    const parsed = parseVisionJSON(visionResult.text || '[]');
    const items = Array.isArray(parsed) ? parsed : [parsed];

    return {
      items: items.map((item: any) => ({
        name: item.name || 'Unknown',
        category: item.category || 'other',
        location: item.location || 'pantry',
        expirationEstimate: item.expirationEstimate || null,
        storageAdvice: item.storageAdvice,
        confidence: item.confidence || 0.7,
      })),
      modelUsed,
      fallbackUsed,
    };
  } catch (error: any) {
    console.error('[Categorization] Image analysis failed:', error);
    return {
      items: [],
      modelUsed: 'none',
      fallbackUsed: modelUsed || 'unknown',
    };
  }
}

/**
 * Main categorization function
 */
export async function categorizeItem(
  itemName: string,
  userTier: UserTier,
  options: {
    source: CategorizationResult['source'];
    image?: string;
    quantity?: number;
    unit?: string;
    expirationDate?: string | null;
    /**
     * Whether the user has allowed AI. Defaults to true, so the callers that
     * are already refused at the route when consent is missing — photo scan,
     * receipt scan — behave exactly as before and need no change. The inventory
     * controller passes the real answer, because `POST /api/inventory` cannot be
     * refused at the route: adding an item by hand is not an AI feature, it only
     * asks a model which shelf the item belongs on.
     */
    allowAi?: boolean;
  }
): Promise<CategorizationResult> {
  const startTime = Date.now();
  const allowAi = options.allowAi ?? true;
  
  // If image provided, use vision-based categorization
  if (allowAi && options.image) {
    const imageResult = await categorizeFromImage(options.image, userTier);
    
    if (imageResult.items.length > 0) {
      const firstItem = imageResult.items[0];
      return {
        name: capitalizeProductName(firstItem.name),
        quantity: options.quantity || 1,
        unit: options.unit || 'pieces',
        category: firstItem.category,
        location: firstItem.location,
        expirationEstimate: firstItem.expirationEstimate,
        storageAdvice: firstItem.storageAdvice,
        expirationDate: options.expirationDate || null,
        aiConfidence: firstItem.confidence,
        source: options.source,
        modelUsed: imageResult.modelUsed,
        fallbackUsed: imageResult.fallbackUsed,
        processingTimeMs: Date.now() - startTime,
      };
    }
  }
  
  // Use text-based categorization
  const aiResult = await categorizeWithAI(
    itemName,
    userTier,
    {
      image: options.image,
      quantity: options.quantity,
      unit: options.unit,
    },
    allowAi
  );
  
  return {
    name: capitalizeProductName(itemName),
    quantity: options.quantity || 1,
    unit: options.unit || 'pieces',
    category: aiResult.category,
    location: aiResult.location,
    expirationEstimate: aiResult.expirationEstimate,
    storageAdvice: aiResult.storageAdvice,
    expirationDate: options.expirationDate || null,
    multiCategorySuggestion: aiResult.multiCategorySuggestion,
    humidityRecommendation: aiResult.humidityRecommendation,
    temperatureRecommendation: aiResult.temperatureRecommendation,
    longTermStorage: aiResult.longTermStorage,
    dietaryTags: aiResult.dietaryTags,
    aiConfidence: aiResult.confidence,
    source: options.source,
    modelUsed: aiResult.modelUsed,
    fallbackUsed: aiResult.fallbackUsed,
    processingTimeMs: Date.now() - startTime,
  };
}

/**
 * Get debug information about categorization
 */
export async function getCategorizationDebug(
  itemName: string,
  userTier: UserTier,
  source: CategorizationResult['source'],
  image?: string
): Promise<CategorizationDebugInfo> {
  const result = await categorizeItem(itemName, userTier, {
    source,
    image,
  });
  
  return {
    userTier,
    textModelUsed: result.modelUsed,
    visionModelUsed: image ? result.modelUsed : undefined,
    fallbackUsed: result.fallbackUsed,
    inferredCategory: result.category,
    inferredLocation: result.location,
    expirationEstimate: result.expirationEstimate,
    storageAdvice: result.storageAdvice,
    aiConfidence: result.aiConfidence,
    source: result.source,
    processingTimeMs: result.processingTimeMs,
  };
}

