/**
 * Extraction LLM Service (heuristic fallback)
 * For now, uses rule-based parsing to avoid hallucinations.
 */

import crypto from 'crypto';
import { scanResponseSchema, type ScanResponse } from '../types/scanSchema.js';

type ExtractArgs = {
  cleanedText: string;
  barcode?: string | null;
  region?: string | null;
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  dairy: ['milk', 'cheese', 'yogurt', 'butter', 'cream'],
  meat: ['chicken', 'beef', 'pork', 'turkey'],
  fish: ['salmon', 'tuna', 'fish', 'mackerel'],
  vegetables: ['tomato', 'lettuce', 'carrot', 'cabbage', 'broccoli', 'spinach'],
  fruits: ['apple', 'banana', 'orange', 'pear', 'grape'],
  frozen: ['frozen', 'ice cream'],
  snacks: ['chips', 'cookie', 'snack', 'chocolate', 'bar'],
  drinks: ['juice', 'water', 'cola', 'soda', 'drink'],
  sauces: ['sauce', 'ketchup', 'mustard', 'mayo'],
  bakery: ['bread', 'bun', 'baguette', 'croissant'],
};

function detectCategory(text: string): { category: ScanResponse['product']['category']; confidence: number } {
  const lower = text.toLowerCase();
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some(w => lower.includes(w))) {
      return { category: cat as ScanResponse['product']['category'], confidence: 0.7 };
    }
  }
  return { category: 'other', confidence: 0.3 };
}

function detectStorage(category: ScanResponse['product']['category']): { recommended: 'fridge' | 'freezer' | 'pantry'; confidence: number } {
  if (category === 'frozen') return { recommended: 'freezer', confidence: 0.8 };
  if (['dairy', 'meat', 'fish'].includes(category)) return { recommended: 'fridge', confidence: 0.7 };
  return { recommended: 'pantry', confidence: 0.6 };
}

function parseQuantity(text: string): { value: number | null; unit: 'g' | 'kg' | 'ml' | 'l' | 'pcs' | null; confidence: number } {
  const match = text.match(/(\d+(?:[\.,]\d+)?)\s?(kg|g|ml|l|pcs?)/i);
  if (!match) return { value: null, unit: null, confidence: 0.2 };
  const value = parseFloat(match[1].replace(',', '.'));
  const unit = match[2].toLowerCase() as 'g' | 'kg' | 'ml' | 'l' | 'pcs';
  return { value, unit, confidence: 0.6 };
}

function extractName(text: string): string | null {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return lines[0] || null;
}

export const extractionLlmService = {
  async extract(args: ExtractArgs): Promise<ScanResponse> {
    const { cleanedText, barcode, region } = args;
    const name = extractName(cleanedText);
    const { category, confidence: catConf } = detectCategory(cleanedText);
    const { recommended, confidence: storageConf } = detectStorage(category);
    const quantityInfo = parseQuantity(cleanedText);

    const followUp: string[] = [];
    if (!quantityInfo.value) {
      followUp.push('What is the net weight/volume of the product?');
    }

    const price = {
      amount: null,
      currency: (region === 'UA' ? 'UAH' : region === 'EU' ? 'EUR' : null) as 'EUR' | 'USD' | 'UAH' | null,
      source: 'user_input' as const,
      region: region || null,
    };

    const draft: ScanResponse = {
      correlation_id: crypto.randomUUID(),
      source: barcode ? 'barcode' : 'ocr',
      product: {
        name,
        brand: null,
        category,
        net_quantity: {
          value: quantityInfo.value,
          unit: quantityInfo.unit,
        },
        ingredients: null,
        allergens: null,
        nutrition: {
          per_100: { kcal: null, protein: null, carbs: null, fat: null, fiber: null },
          serving_size: { value: null, unit: null },
        },
        storage: {
          recommended,
          section: null,
        },
        price,
      },
      confidence: {
        name: name ? 0.6 : 0.2,
        brand: 0.1,
        category: catConf,
        quantity: quantityInfo.confidence,
        nutrition: 0.2,
        storage: storageConf,
        price: 0.1,
      },
      follow_up_questions: followUp,
      debug: {
        ocr_text: cleanedText || null,
        barcode: barcode || null,
      },
    };

    // Validate and return
    const parsed = scanResponseSchema.parse(draft);
    return parsed;
  },
};
