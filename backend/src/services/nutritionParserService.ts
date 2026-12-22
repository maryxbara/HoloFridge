/**
 * Nutrition Label Parser Service
 * Parses nutrition facts from OCR text in multiple languages (EN, UK)
 * Extracts: calories, protein, fat, carbs, and serving size information
 */

export interface ParsedNutrition {
  calories_per_100g?: number;
  protein_per_100g?: number;
  fat_per_100g?: number;
  carbs_per_100g?: number;
  per?: 'per_100g' | 'per_serving';
  serving_size?: string;
  confidence: number; // 0-1 score based on how many fields were extracted
}

/**
 * Regex patterns for nutrition label parsing
 * Supports English and Ukrainian with various formatting styles
 */
const PATTERNS = {
  // Calories patterns (kcal or calories)
  calories: [
    // English: "Energy 240 kcal", "Calories: 240", "240 kcal per 100g"
    /(?:energy|calories?|калорії|енергія)[:\s-]*(\d+(?:[.,]\d+)?)\s*(?:kcal|ккал)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:kcal|ккал)/i,
  ],
  
  // Protein patterns
  protein: [
    // English: "Protein 12g", "Proteins: 12.5 g", "Білки 12г"
    /(?:protein|proteins|білки?|протеїн)[:\s-]*(\d+(?:[.,]\d+)?)\s*g/i,
    /білки?[:\s-]*(\d+(?:[.,]\d+)?)\s*г/i,
  ],
  
  // Fat patterns
  fat: [
    // English: "Fat 10g", "Total Fat: 10.5g", "Жири 10г"
    /(?:total\s+)?(?:fat|fats|жири?)[:\s-]*(\d+(?:[.,]\d+)?)\s*g/i,
    /жири?[:\s-]*(\d+(?:[.,]\d+)?)\s*г/i,
  ],
  
  // Carbohydrates patterns
  carbs: [
    // English: "Carbohydrates 30g", "Carbs: 30g", "Вуглеводи 30г"
    /(?:carbohydrate|carbohydrates|carbs|вуглевод[иів])[:\s-]*(\d+(?:[.,]\d+)?)\s*g/i,
    /вуглевод[иів][:\s-]*(\d+(?:[.,]\d+)?)\s*г/i,
  ],
  
  // Per 100g/100ml indicators
  per100g: [
    /per\s+100\s*(?:g|ml)/i,
    /на\s+100\s*(?:г|мл)/i,
    /в\s+100\s*(?:г|мл)/i,
    /\(100\s*(?:g|ml|г|мл)\)/i,
  ],
  
  // Per serving indicators
  perServing: [
    /per\s+serving/i,
    /на\s+порцію/i,
    /на\s+порцию/i,
    /serving\s+size/i,
  ],
  
  // Serving size extraction
  servingSize: [
    /serving\s+size[:\s-]*(\d+(?:[.,]\d+)?)\s*(?:g|ml|oz)/i,
    /порція[:\s-]*(\d+(?:[.,]\d+)?)\s*(?:г|мл)/i,
  ],
};

/**
 * Extract first matching number from text using regex patterns
 */
function extractNumber(text: string, patterns: RegExp[]): number | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      // Replace comma with period for decimal parsing
      const numStr = match[1].replace(',', '.');
      const num = parseFloat(numStr);
      if (!isNaN(num) && num >= 0) {
        return num;
      }
    }
  }
  return undefined;
}

/**
 * Check if text contains any of the patterns
 */
function containsPattern(text: string, patterns: RegExp[]): boolean {
  return patterns.some(pattern => pattern.test(text));
}

/**
 * Extract serving size from text
 */
function extractServingSize(text: string): string | undefined {
  for (const pattern of PATTERNS.servingSize) {
    const match = text.match(pattern);
    if (match && match[1]) {
      return match[0]; // Return full match including unit
    }
  }
  return undefined;
}

/**
 * Parse nutrition facts from OCR text
 * Supports English and Ukrainian labels
 */
export function parseNutritionLabel(text: string): ParsedNutrition | null {
  if (!text || text.trim().length === 0) {
    return null;
  }
  
  // Normalize text: lowercase for pattern matching
  const normalizedText = text.toLowerCase();
  
  // Extract nutrition values
  const calories = extractNumber(normalizedText, PATTERNS.calories);
  const protein = extractNumber(normalizedText, PATTERNS.protein);
  const fat = extractNumber(normalizedText, PATTERNS.fat);
  const carbs = extractNumber(normalizedText, PATTERNS.carbs);
  
  // Check if we found any nutrition data
  const foundValues = [calories, protein, fat, carbs].filter(v => v !== undefined).length;
  if (foundValues === 0) {
    console.log('[Nutrition Parser] No nutrition values found in text');
    return null;
  }
  
  // Determine if values are per 100g or per serving
  const isPer100g = containsPattern(normalizedText, PATTERNS.per100g);
  const isPerServing = containsPattern(normalizedText, PATTERNS.perServing);
  
  let per: 'per_100g' | 'per_serving' = 'per_100g'; // Default assumption
  if (isPerServing && !isPer100g) {
    per = 'per_serving';
  }
  
  // Extract serving size if available
  const servingSize = extractServingSize(normalizedText);
  
  // Calculate confidence score (0-1)
  // Based on: number of fields found + per indicator found
  let confidence = foundValues / 4; // 0.25 per field
  if (isPer100g || isPerServing) {
    confidence += 0.2; // Bonus for having serving indicator
  }
  confidence = Math.min(confidence, 1.0);
  
  const result: ParsedNutrition = {
    calories_per_100g: calories,
    protein_per_100g: protein,
    fat_per_100g: fat,
    carbs_per_100g: carbs,
    per,
    serving_size: servingSize,
    confidence,
  };
  
  console.log(`[Nutrition Parser] ✅ Parsed nutrition: ${foundValues}/4 fields, confidence: ${(confidence * 100).toFixed(0)}%`);
  console.log(`[Nutrition Parser] Values: ${calories}kcal, P:${protein}g, F:${fat}g, C:${carbs}g (${per})`);
  
  return result;
}

/**
 * Convert per-serving values to per-100g
 * Requires serving size in grams
 */
export function convertToPerHundredGrams(
  nutrition: ParsedNutrition,
  servingSizeGrams: number
): ParsedNutrition {
  if (nutrition.per === 'per_100g' || servingSizeGrams <= 0) {
    return nutrition;
  }
  
  const factor = 100 / servingSizeGrams;
  
  return {
    calories_per_100g: nutrition.calories_per_100g !== undefined 
      ? nutrition.calories_per_100g * factor 
      : undefined,
    protein_per_100g: nutrition.protein_per_100g !== undefined 
      ? nutrition.protein_per_100g * factor 
      : undefined,
    fat_per_100g: nutrition.fat_per_100g !== undefined 
      ? nutrition.fat_per_100g * factor 
      : undefined,
    carbs_per_100g: nutrition.carbs_per_100g !== undefined 
      ? nutrition.carbs_per_100g * factor 
      : undefined,
    per: 'per_100g',
    confidence: nutrition.confidence * 0.9, // Slightly lower confidence for converted values
  };
}

/**
 * Validate nutrition values (sanity checks)
 */
export function validateNutritionValues(nutrition: ParsedNutrition): boolean {
  // Check for reasonable ranges
  if (nutrition.calories_per_100g !== undefined) {
    if (nutrition.calories_per_100g < 0 || nutrition.calories_per_100g > 900) {
      console.warn('[Nutrition Parser] Calories out of range:', nutrition.calories_per_100g);
      return false;
    }
  }
  
  if (nutrition.protein_per_100g !== undefined) {
    if (nutrition.protein_per_100g < 0 || nutrition.protein_per_100g > 100) {
      console.warn('[Nutrition Parser] Protein out of range:', nutrition.protein_per_100g);
      return false;
    }
  }
  
  if (nutrition.fat_per_100g !== undefined) {
    if (nutrition.fat_per_100g < 0 || nutrition.fat_per_100g > 100) {
      console.warn('[Nutrition Parser] Fat out of range:', nutrition.fat_per_100g);
      return false;
    }
  }
  
  if (nutrition.carbs_per_100g !== undefined) {
    if (nutrition.carbs_per_100g < 0 || nutrition.carbs_per_100g > 100) {
      console.warn('[Nutrition Parser] Carbs out of range:', nutrition.carbs_per_100g);
      return false;
    }
  }
  
  // Check if macros sum is reasonable (shouldn't exceed ~110g per 100g, allowing for rounding)
  const macroSum = (nutrition.protein_per_100g || 0) + 
                   (nutrition.fat_per_100g || 0) + 
                   (nutrition.carbs_per_100g || 0);
  
  if (macroSum > 110) {
    console.warn('[Nutrition Parser] Macro sum exceeds 110g:', macroSum);
    return false;
  }
  
  return true;
}
