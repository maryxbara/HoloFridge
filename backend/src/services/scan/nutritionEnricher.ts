/**
 * Nutrition Enricher Service
 * 
 * Comprehensive nutrition data lookup with multiple fallback sources:
 * 1. Local Product Knowledge Base (fastest, curated data)
 * 2. USDA FoodData Central (authoritative for US products)
 * 3. Open Food Facts (crowdsourced, good for packaged goods)
 * 4. Estimation tables (fallback for common items)
 */

import { getNutritionByName } from '../usdaService.js';
import { fetchProductByBarcode } from '../openFoodFactsService.js';
import { getNutritionFromKnowledgeBase, findProductMatch } from './productKnowledgeBase.js';

// ============================================================
// TYPES
// ============================================================

export interface Nutrition100g {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  source: 'knowledge_base' | 'usda' | 'openfoodfacts' | 'estimation' | 'default';
}

// ============================================================
// FALLBACK NUTRITION TABLE
// For products not in any database
// ============================================================

const FALLBACK_NUTRITION: Record<string, { calories: number; protein: number; fat: number; carbs: number }> = {
  // Fruits (per 100g)
  'apple': { calories: 52, protein: 0.3, fat: 0.2, carbs: 14 },
  'banana': { calories: 89, protein: 1.1, fat: 0.3, carbs: 23 },
  'orange': { calories: 47, protein: 0.9, fat: 0.1, carbs: 12 },
  'grape': { calories: 69, protein: 0.7, fat: 0.2, carbs: 18 },
  'strawberry': { calories: 32, protein: 0.7, fat: 0.3, carbs: 8 },
  'blueberry': { calories: 57, protein: 0.7, fat: 0.3, carbs: 14 },
  'raspberry': { calories: 52, protein: 1.2, fat: 0.7, carbs: 12 },
  'mango': { calories: 60, protein: 0.8, fat: 0.4, carbs: 15 },
  'pineapple': { calories: 50, protein: 0.5, fat: 0.1, carbs: 13 },
  'watermelon': { calories: 30, protein: 0.6, fat: 0.2, carbs: 8 },
  'peach': { calories: 39, protein: 0.9, fat: 0.3, carbs: 10 },
  'pear': { calories: 57, protein: 0.4, fat: 0.1, carbs: 15 },
  'kiwi': { calories: 61, protein: 1.1, fat: 0.5, carbs: 15 },
  'lemon': { calories: 29, protein: 1.1, fat: 0.3, carbs: 9 },
  'lime': { calories: 30, protein: 0.7, fat: 0.2, carbs: 11 },
  'avocado': { calories: 160, protein: 2, fat: 15, carbs: 9 },
  'coconut': { calories: 354, protein: 3.3, fat: 33, carbs: 15 },
  
  // Vegetables (per 100g)
  'tomato': { calories: 18, protein: 0.9, fat: 0.2, carbs: 4 },
  'cucumber': { calories: 15, protein: 0.7, fat: 0.1, carbs: 4 },
  'carrot': { calories: 41, protein: 0.9, fat: 0.2, carbs: 10 },
  'potato': { calories: 77, protein: 2, fat: 0.1, carbs: 17 },
  'onion': { calories: 40, protein: 1.1, fat: 0.1, carbs: 9 },
  'garlic': { calories: 149, protein: 6.4, fat: 0.5, carbs: 33 },
  'broccoli': { calories: 34, protein: 2.8, fat: 0.4, carbs: 7 },
  'cauliflower': { calories: 25, protein: 1.9, fat: 0.3, carbs: 5 },
  'spinach': { calories: 23, protein: 2.9, fat: 0.4, carbs: 4 },
  'lettuce': { calories: 15, protein: 1.4, fat: 0.2, carbs: 3 },
  'cabbage': { calories: 25, protein: 1.3, fat: 0.1, carbs: 6 },
  'pepper': { calories: 31, protein: 1, fat: 0.3, carbs: 6 },
  'zucchini': { calories: 17, protein: 1.2, fat: 0.3, carbs: 3 },
  'eggplant': { calories: 25, protein: 1, fat: 0.2, carbs: 6 },
  'mushroom': { calories: 22, protein: 3.1, fat: 0.3, carbs: 3 },
  'celery': { calories: 16, protein: 0.7, fat: 0.2, carbs: 3 },
  'asparagus': { calories: 20, protein: 2.2, fat: 0.1, carbs: 4 },
  'corn': { calories: 86, protein: 3.3, fat: 1.4, carbs: 19 },
  'peas': { calories: 81, protein: 5.4, fat: 0.4, carbs: 14 },
  'green beans': { calories: 31, protein: 1.8, fat: 0.1, carbs: 7 },
  
  // Dairy (per 100g/ml)
  'milk': { calories: 62, protein: 3.2, fat: 3.4, carbs: 5 },
  'yogurt': { calories: 59, protein: 10, fat: 0.7, carbs: 4 },
  'cheese': { calories: 402, protein: 25, fat: 33, carbs: 1 },
  'butter': { calories: 717, protein: 0.9, fat: 81, carbs: 0 },
  'cream': { calories: 195, protein: 2.8, fat: 20, carbs: 4 },
  'kefir': { calories: 41, protein: 3.4, fat: 1, carbs: 5 },
  'cottage cheese': { calories: 98, protein: 11, fat: 4.3, carbs: 3 },
  
  // Proteins (per 100g)
  'chicken': { calories: 165, protein: 31, fat: 3.6, carbs: 0 },
  'beef': { calories: 250, protein: 26, fat: 15, carbs: 0 },
  'pork': { calories: 242, protein: 27, fat: 14, carbs: 0 },
  'fish': { calories: 82, protein: 18, fat: 0.7, carbs: 0 },
  'salmon': { calories: 208, protein: 20, fat: 13, carbs: 0 },
  'tuna': { calories: 132, protein: 28, fat: 1.3, carbs: 0 },
  'shrimp': { calories: 99, protein: 24, fat: 0.3, carbs: 0 },
  'egg': { calories: 155, protein: 13, fat: 11, carbs: 1 },
  'tofu': { calories: 76, protein: 8, fat: 4.8, carbs: 2 },
  'ham': { calories: 145, protein: 21, fat: 6, carbs: 2 },
  'bacon': { calories: 541, protein: 37, fat: 42, carbs: 1 },
  'sausage': { calories: 301, protein: 12, fat: 27, carbs: 2 },
  
  // Grains (per 100g dry)
  'rice': { calories: 365, protein: 7.1, fat: 0.7, carbs: 80 },
  'pasta': { calories: 371, protein: 13, fat: 1.5, carbs: 75 },
  'bread': { calories: 265, protein: 9, fat: 3.2, carbs: 49 },
  'oats': { calories: 389, protein: 17, fat: 7, carbs: 66 },
  'quinoa': { calories: 368, protein: 14, fat: 6, carbs: 64 },
  'buckwheat': { calories: 343, protein: 13, fat: 3.4, carbs: 72 },
  
  // Baking (per 100g)
  'flour': { calories: 364, protein: 10, fat: 1, carbs: 76 },
  'sugar': { calories: 387, protein: 0, fat: 0, carbs: 100 },
  'honey': { calories: 304, protein: 0.3, fat: 0, carbs: 82 },
  
  // Oils (per 100g)
  'oil': { calories: 884, protein: 0, fat: 100, carbs: 0 },
  'olive oil': { calories: 884, protein: 0, fat: 100, carbs: 0 },
  
  // Beverages (per 100ml)
  'juice': { calories: 45, protein: 0.7, fat: 0.2, carbs: 10 },
  'soda': { calories: 42, protein: 0, fat: 0, carbs: 11 },
  'coffee': { calories: 0, protein: 0.1, fat: 0, carbs: 0 },
  'tea': { calories: 0, protein: 0, fat: 0, carbs: 0 },
  
  // Snacks (per 100g)
  'chocolate': { calories: 546, protein: 5, fat: 31, carbs: 60 },
  'chips': { calories: 536, protein: 7, fat: 35, carbs: 53 },
  'cookies': { calories: 502, protein: 6, fat: 25, carbs: 64 },
  'crackers': { calories: 421, protein: 10, fat: 12, carbs: 72 },
  'nuts': { calories: 607, protein: 20, fat: 54, carbs: 20 },
  'almonds': { calories: 579, protein: 21, fat: 50, carbs: 22 },
  'peanuts': { calories: 567, protein: 26, fat: 49, carbs: 16 },
  
  // Legumes (per 100g dry)
  'beans': { calories: 347, protein: 21, fat: 1.2, carbs: 63 },
  'lentils': { calories: 353, protein: 25, fat: 1.1, carbs: 60 },
  'chickpeas': { calories: 364, protein: 19, fat: 6, carbs: 61 },
  
  // Condiments (per 100g)
  'ketchup': { calories: 112, protein: 1.8, fat: 0.1, carbs: 26 },
  'mayonnaise': { calories: 680, protein: 1, fat: 75, carbs: 1 },
  'mustard': { calories: 66, protein: 4.4, fat: 4, carbs: 5 },
  'soy sauce': { calories: 53, protein: 8, fat: 0.1, carbs: 5 },
};

// ============================================================
// HELPER FUNCTIONS
// ============================================================

function normalizeProductName(name: string): string {
  return name.toLowerCase()
    .replace(/[^a-zа-яіїєґ\s]/g, '')
    .trim();
}

function findInFallbackTable(productName: string): { calories: number; protein: number; fat: number; carbs: number } | null {
  const normalized = normalizeProductName(productName);
  
  // Direct match
  if (FALLBACK_NUTRITION[normalized]) {
    return FALLBACK_NUTRITION[normalized];
  }
  
  // Partial match
  for (const [key, value] of Object.entries(FALLBACK_NUTRITION)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }
  }
  
  return null;
}

// ============================================================
// MAIN ENRICHMENT FUNCTION
// ============================================================

export async function enrichNutrition(
  productName: string,
  barcode?: string | null
): Promise<Nutrition100g> {
  console.log(`[NutritionEnricher] Looking up nutrition for: ${productName}`);
  
  // 1. Try knowledge base first (fastest, curated)
  const kbNutrition = getNutritionFromKnowledgeBase(productName);
  if (kbNutrition) {
    console.log('[NutritionEnricher] Found in knowledge base');
    return { ...kbNutrition, source: 'knowledge_base' };
  }
  
  // 2. Try barcode lookup if available
  if (barcode) {
    try {
      const offProduct = await fetchProductByBarcode(barcode);
      if (offProduct?.nutrition) {
        console.log('[NutritionEnricher] Found via barcode in Open Food Facts');
        return {
          calories: offProduct.nutrition.calories_per_100g || 0,
          protein: offProduct.nutrition.protein_per_100g || 0,
          fat: offProduct.nutrition.fat_per_100g || 0,
          carbs: offProduct.nutrition.carbs_per_100g || 0,
          source: 'openfoodfacts',
        };
      }
    } catch (error) {
      console.warn('[NutritionEnricher] Barcode lookup failed:', error);
    }
  }
  
  // 3. Try USDA (authoritative for generic products)
  try {
    const usdaNutrition = await getNutritionByName(productName);
    if (usdaNutrition) {
      console.log('[NutritionEnricher] Found in USDA database');
      return { ...usdaNutrition, source: 'usda' };
    }
  } catch (error) {
    console.warn('[NutritionEnricher] USDA lookup failed:', error);
  }
  
  // 4. Try product match for nutrition
  const productMatch = findProductMatch(productName);
  if (productMatch?.nutrition100g) {
    console.log('[NutritionEnricher] Found via product match');
    return { ...productMatch.nutrition100g, source: 'knowledge_base' };
  }
  
  // 5. Try fallback estimation table
  const fallbackNutrition = findInFallbackTable(productName);
  if (fallbackNutrition) {
    console.log('[NutritionEnricher] Using fallback estimation');
    return { ...fallbackNutrition, source: 'estimation' };
  }
  
  // 6. Default values for completely unknown products
  console.log('[NutritionEnricher] Using default values');
  return {
    calories: 100,
    protein: 2,
    fat: 2,
    carbs: 15,
    source: 'default',
  };
}

/**
 * Calculate total nutrition for a given quantity
 */
export function calculateTotalNutrition(
  nutrition100g: Nutrition100g,
  quantityGrams: number
): {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
} {
  const factor = quantityGrams / 100;
  return {
    calories: Math.round(nutrition100g.calories * factor),
    protein: Math.round(nutrition100g.protein * factor * 10) / 10,
    fat: Math.round(nutrition100g.fat * factor * 10) / 10,
    carbs: Math.round(nutrition100g.carbs * factor * 10) / 10,
  };
}

/**
 * Convert quantity + unit to grams for nutrition calculation
 */
export function quantityToGrams(quantity: number, unit: 'pcs' | 'kg' | 'ml' | 'L'): number {
  switch (unit) {
    case 'kg':
      return quantity * 1000;
    case 'L':
      return quantity * 1000; // Approximate for water-density liquids
    case 'ml':
      return quantity; // Approximate
    case 'pcs':
      return quantity * 100; // Assume ~100g per piece for generic items
    default:
      return quantity * 100;
  }
}

