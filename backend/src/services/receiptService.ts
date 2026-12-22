/**
 * Receipt Parsing Service
 * Tier-based receipt parsing with OCR and AI extraction
 */

import { ocrService } from './ocrService.js';
import { optimizeForOCR, validateImage } from '../utils/imageProcessor.js';
import { cleanProductName, tidyModelProductName } from '../utils/capitalizeProductName.js';
import { languageNameForCode } from '../utils/languageDetection.js';
import { parseVisionJSON } from './visionService.js';
import { aiCall } from '../ai/aiCall.js';
import type { UserTier } from '../utils/userTier.js';
import { predictExpiration } from './expirationService.js';
import { categorizeItem } from './categorizationService.js';
import { findProductMatch } from './scan/productKnowledgeBase.js';
import { assertReceiptScanningEnabled } from '../middlewares/receiptScanGuard.js';
import { clipToTokens, estimateTokens, HOLO_CALL_TOKEN_LIMITS, PROMPT_TOKEN_BUDGET, RECEIPT_MAX_PRODUCTS, RECEIPT_TEXT_TOKEN_BUDGET } from './holoScopedContext.js';

// ============================================================
// OCR CORRECTION PATTERNS - ENHANCED FOR 80-90% CONFIDENCE
// ============================================================

/**
 * Common OCR abbreviation corrections for receipt parsing
 * Maps abbreviated/misread text to clean product names
 */
const OCR_ABBREVIATION_MAP: Record<string, string> = {
  // Meat & Protein
  'bnls': 'boneless',
  'chkn': 'chicken',
  'brst': 'breast',
  'thgh': 'thigh',
  'grnd': 'ground',
  'bf': 'beef',
  'prk': 'pork',
  'trky': 'turkey',
  'slm': 'salmon',
  'tna': 'tuna',
  'shrmp': 'shrimp',
  'ssg': 'sausage',
  'bcn': 'bacon',
  'ham': 'ham',
  
  // Dairy
  'mlk': 'milk',
  'ygt': 'yogurt',
  'ygrt': 'yogurt',
  'chz': 'cheese',
  'chse': 'cheese',
  'chs': 'cheese',
  'bttr': 'butter',
  'crm': 'cream',
  'eg': 'egg',
  'egs': 'eggs',
  'cttg': 'cottage',
  'kfr': 'kefir',
  'sr crm': 'sour cream',
  
  // Produce
  'org': 'organic',
  'frsh': 'fresh',
  'grn': 'green',
  'rd': 'red',
  'ylw': 'yellow',
  'wht': 'white',
  'brn': 'brown',
  'bnn': 'banana',
  'bnns': 'bananas',
  'apl': 'apple',
  'apls': 'apples',
  'orng': 'orange',
  'orngs': 'oranges',
  'lmn': 'lemon',
  'lmns': 'lemons',
  'tmt': 'tomato',
  'tmts': 'tomatoes',
  'ccmbr': 'cucumber',
  'lttc': 'lettuce',
  'spnch': 'spinach',
  'crrt': 'carrot',
  'crrts': 'carrots',
  'ppr': 'pepper',
  'pprs': 'peppers',
  'onn': 'onion',
  'onns': 'onions',
  'ptto': 'potato',
  'ptts': 'potatoes',
  'avcd': 'avocado',
  'brcl': 'broccoli',
  'clflwr': 'cauliflower',
  'grp': 'grape',
  'grps': 'grapes',
  'strwb': 'strawberry',
  'strwbs': 'strawberries',
  'blubry': 'blueberry',
  'blubrys': 'blueberries',
  
  // Bakery & Grains
  'brd': 'bread',
  'whl wht': 'whole wheat',
  'ww': 'whole wheat',
  'mltgrn': 'multigrain',
  'bgl': 'bagel',
  'bgls': 'bagels',
  'crssnt': 'croissant',
  'mffn': 'muffin',
  'mffns': 'muffins',
  'trtlla': 'tortilla',
  'trtlls': 'tortillas',
  'pst': 'pasta',
  'spghtt': 'spaghetti',
  'pnn': 'penne',
  'rc': 'rice',
  'ots': 'oats',
  'crl': 'cereal',
  
  // Beverages
  'jc': 'juice',
  'wtr': 'water',
  'cff': 'coffee',
  'cfe': 'coffee',
  'tea': 'tea',
  'sda': 'soda',
  'sprklng': 'sparkling',
  'mnrl': 'mineral',
  
  // Sizes
  'lg': 'large',
  'lrg': 'large',
  'sm': 'small',
  'sml': 'small',
  'md': 'medium',
  'med': 'medium',
  'xl': 'extra large',
  'xxl': 'extra extra large',
  'pk': 'pack',
  'ct': 'count',
  'dz': 'dozen',
  'dzn': 'dozen',
  
  // Common descriptors
  'lo': 'low',
  'hi': 'high',
  'lt': 'light',
  'ff': 'fat free',
  'rf': 'reduced fat',
  'lf': 'low fat',
  'nf': 'non fat',
  'ns': 'no sugar',
  'sf': 'sugar free',
  'gf': 'gluten free',
  'df': 'dairy free',
  'vgn': 'vegan',
  'vgt': 'vegetarian',
  'ntrl': 'natural',
  'pln': 'plain',
  'van': 'vanilla',
  'choc': 'chocolate',
  'strwbry': 'strawberry',
  'bluebry': 'blueberry',
  
  // Canned/Packaged
  'cnd': 'canned',
  'cn': 'can',
  'btl': 'bottle',
  'btls': 'bottles',
  'bx': 'box',
  'bg': 'bag',
  'jar': 'jar',
  'jrs': 'jars',
  'pch': 'pouch',
  'pchs': 'pouches',
  
  // Condiments
  'ktchp': 'ketchup',
  'mstrd': 'mustard',
  'myo': 'mayo',
  'maynnse': 'mayonnaise',
  'drssng': 'dressing',
  'sce': 'sauce',
  'vngr': 'vinegar',
  'ol': 'oil',
  'olv': 'olive',
  
  // Snacks
  'chps': 'chips',
  'crckrs': 'crackers',
  'ckies': 'cookies',
  'cky': 'cookie',
  'cndy': 'candy',
  'chclt': 'chocolate',
  'gmy': 'gummy',
  'ppcorn': 'popcorn',
  'prtzl': 'pretzel',
  'prtzls': 'pretzels',
};

/**
 * Apply OCR corrections to a product name
 */
function applyOcrCorrections(name: string): string {
  if (!name) return name;
  
  let corrected = name.toLowerCase();
  
  // Apply abbreviation corrections
  for (const [abbrev, full] of Object.entries(OCR_ABBREVIATION_MAP)) {
    // Match whole words only
    const regex = new RegExp(`\\b${abbrev}\\b`, 'gi');
    corrected = corrected.replace(regex, full);
  }
  
  // Clean up multiple spaces
  corrected = corrected.replace(/\s+/g, ' ').trim();
  
  return corrected;
}

/**
 * Calculate string similarity using Levenshtein distance
 * Returns value between 0 (no match) and 1 (exact match)
 */
function calculateSimilarity(str1: string, str2: string): number {
  const s1 = str1.toLowerCase();
  const s2 = str2.toLowerCase();
  
  if (s1 === s2) return 1;
  if (s1.length === 0 || s2.length === 0) return 0;
  
  const matrix: number[][] = [];
  
  for (let i = 0; i <= s1.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= s2.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= s1.length; i++) {
    for (let j = 1; j <= s2.length; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  
  const distance = matrix[s1.length][s2.length];
  const maxLen = Math.max(s1.length, s2.length);
  return 1 - distance / maxLen;
}

/**
 * Fuzzy match product name against knowledge base
 * Returns best match if similarity > threshold
 */
function fuzzyMatchProduct(name: string, threshold: number = 0.7): { 
  match: string | null; 
  confidence: number;
  method: 'exact' | 'fuzzy' | 'none';
} {
  // First try exact match via knowledge base
  const exactMatch = findProductMatch(name);
  if (exactMatch) {
    return { match: exactMatch.name, confidence: 0.95, method: 'exact' };
  }
  
  // Apply OCR corrections and try again
  const correctedName = applyOcrCorrections(name);
  if (correctedName !== name.toLowerCase()) {
    const correctedMatch = findProductMatch(correctedName);
    if (correctedMatch) {
      return { match: correctedMatch.name, confidence: 0.88, method: 'exact' };
    }
  }
  
  // No match found
  return { match: null, confidence: 0.6, method: 'none' };
}

/**
 * Calculate receipt item confidence based on extraction quality
 */
function calculateReceiptItemConfidence(
  product: any,
  kbMatch: { match: string | null; confidence: number; method: string }
): number {
  // Base confidence for AI extraction from OCR text (every product comes from
  // a receipt line, so the old raw-line boost is part of the base)
  let confidence = 0.70;
  
  // Boost for knowledge base match
  if (kbMatch.method === 'exact') {
    confidence += 0.2;
  } else if (kbMatch.method === 'fuzzy') {
    confidence += 0.1;
  }
  
  // Boost for having price (indicates good OCR)
  if (product.price_total && product.price_total > 0) {
    confidence += 0.05;
  }
  
  // Boost for explicit quantity
  if (product.quantity_value && product.quantity_value !== 1) {
    confidence += 0.03;
  }
  
  // Penalty for very short names
  if (product.name && product.name.length < 3) {
    confidence -= 0.15;
  }
  
  // Penalty for "Unknown" in name
  if (product.name && product.name.toLowerCase().includes('unknown')) {
    confidence -= 0.2;
  }
  
  return Math.max(0.5, Math.min(0.95, confidence));
}

export interface ReceiptProduct {
  name: string;
  quantity: number;
  unit: string;
  price?: number;
  price_per_unit?: number | null;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expiration_date?: string | null;
  is_open?: boolean;
}

// Map our taxonomy location to frontend format
function mapLocationToFrontend(location: string): 'fridge' | 'freezer' | 'pantry' | 'longTerm' {
  const map: Record<string, 'fridge' | 'freezer' | 'pantry' | 'longTerm'> = {
    'Fridge': 'fridge',
    'fridge': 'fridge',
    'Freezer': 'freezer',
    'freezer': 'freezer',
    'Pantry': 'pantry',
    'pantry': 'pantry',
    'Long-term': 'longTerm',
    'longTerm': 'longTerm',
  };
  return map[location] || 'fridge';
}

// Map unit to UI units (pcs, kg, ml, L - convert g to kg)
function normalizeUnitForFrontend(unit: string, quantity: number): { unit: string; quantity: number } {
  const u = (unit || '').toLowerCase().trim();
  
  if (u === 'g' || u === 'gram' || u === 'grams') {
    return { unit: 'kg', quantity: quantity / 1000 };
  }
  if (u === 'kg' || u === 'kilogram') {
    return { unit: 'kg', quantity };
  }
  if (u === 'l' || u === 'liter' || u === 'liters' || u === 'lt') {
    return { unit: 'L', quantity };
  }
  if (u === 'ml' || u === 'milliliter') {
    return { unit: 'ml', quantity };
  }
  if (u === 'pcs' || u === 'pieces' || u === 'piece' || u === 'pc') {
    return { unit: 'pieces', quantity: Math.max(1, Math.round(quantity)) };
  }
  
  return { unit: 'pieces', quantity: Math.max(1, Math.round(quantity)) };
}

// Map backend category to frontend INVENTORY_CATEGORIES format
function mapCategoryToFrontend(category: string): string {
  const cat = (category || '').toLowerCase().replace(/\s+/g, '_').trim();
  
  const categoryMap: Record<string, string> = {
    // Direct matches
    'vegetables_fruits': 'vegetables_fruits',
    'dairy_eggs': 'dairy_eggs',
    'meat_fish_protein': 'meat_fish_protein',
    'grains_bakery': 'grains_bakery',
    'fats_oils': 'fats_oils',
    'ready_meals_leftovers': 'ready_meals_leftovers',
    'sweets_snacks': 'sweets_snacks',
    'grains_pasta': 'grains_pasta',
    'legumes_beans': 'legumes_beans',
    'spices_seasonings': 'spices_seasonings',
    'baking': 'baking',
    'canned_goods_jars': 'canned_goods_jars',
    'drinks': 'drinks',
    'oils_vinegar_sauces': 'oils_vinegar_sauces',
    
    // Mappings from backend variations
    'frozen_foods': 'ready_meals_leftovers',
    'frozen': 'ready_meals_leftovers',
    'grains_bread': 'grains_bakery',
    'drinks_beverages': 'drinks',
    'tea_coffee': 'drinks',
    'beverages': 'drinks',
    'condiments_sauces': 'oils_vinegar_sauces',
    'condiments': 'oils_vinegar_sauces',
    'sauces': 'oils_vinegar_sauces',
    'canned_goods': 'canned_goods_jars',
    'canned': 'canned_goods_jars',
    'other': 'sweets_snacks',
    'snacks': 'sweets_snacks',
    'bakery': 'grains_bakery',
    'bread': 'grains_bakery',
    'dairy': 'dairy_eggs',
    'eggs': 'dairy_eggs',
    'meat': 'meat_fish_protein',
    'fish': 'meat_fish_protein',
    'protein': 'meat_fish_protein',
    'vegetables': 'vegetables_fruits',
    'fruits': 'vegetables_fruits',
    'produce': 'vegetables_fruits',
    'spices': 'spices_seasonings',
    'seasonings': 'spices_seasonings',
    'oils': 'fats_oils',
    'fats': 'fats_oils',
    'pasta': 'grains_pasta',
    'rice': 'grains_pasta',
    'grains': 'grains_pasta',
    'beans': 'legumes_beans',
    'legumes': 'legumes_beans',
    'lentils': 'legumes_beans',
    'coffee': 'drinks',
    'tea': 'drinks',
    'juice': 'drinks',
    'soda': 'drinks',
    'water': 'drinks',
  };
  
  return categoryMap[cat] || 'sweets_snacks';
}

export interface ReceiptData {
  products: ReceiptProduct[];
  storeName?: string;
  date?: string;
  total?: number;
  modelUsed?: string;
  fallbackUsed?: string;
  processingTimeMs?: number;
  // Premium enhancements
  duplicateItems?: string[];
  categoryGroups?: Record<string, number>;
  predictedExpirations?: Record<string, string>;
  totalSavings?: number;
}

/**
 * The receipt parser's prompt with the OCR text fitted to the call's input
 * budget; the top of the receipt is kept, where the product lines are. Category
 * and storage place are not asked for: every line is categorised again by
 * `categorizeItem`, so they were answer tokens nothing read, as were the raw
 * line, the per-unit price (derived from total and quantity) and the receipt
 * totals.
 */
export function buildReceiptParsePrompt(ocrText: string, language: string = 'en'): string {
  const languageName = languageNameForCode(language);
  const rules = `You parse grocery receipt text. List the product lines in receipt order, at most ${RECEIPT_MAX_PRODUCTS}, with names cleaned for people.

Per product:
- name: readable name in ${languageName}, translated if the receipt is in another language; drop codes, SKUs, stray letters, weight and volume (they go in quantity); keep fat %, flavour and a helpful brand. "BNLS CHKN BRST" → "Boneless Chicken Breast", "ORG MILK 2% 1L" → "Organic Milk 2%", "LG EGGS 12PK" → "Large Eggs" (12 pcs)
- quantity_value + quantity_unit: "pcs" for counts, "kg" for weight (g÷1000, lb×0.4536, oz×0.02835), "L" or "ml" for volume. "BANANAS B 0.45" → 0.45 kg, "500G" → 0.5 kg, "1.5L" → 1.5 L, "x3" or "2 @ 1.99" → 2 pcs
- price_total: paid for the line, or null

Skip what is not a product: totals, balance, payment, change, tax, VAT, discounts, card numbers, transaction IDs, barcodes, store info, addresses, thank-you lines.

Return ONLY valid JSON, no markdown:
{"storeName":"name or null","date":"YYYY-MM-DD or null","currency":"symbol","products":[{"name":"Clean Name","quantity_value":1,"quantity_unit":"pcs","price_total":2.99}]}

Receipt text:
`;
  const text = ocrText.replace(/[ \t]+/g, ' ').trim();
  return rules + clipToTokens(text, Math.min(RECEIPT_TEXT_TOKEN_BUDGET, PROMPT_TOKEN_BUDGET - estimateTokens(rules)));
}

/**
 * Parse receipt from image with tier-based OCR and extraction
 * Guest: Minimal OCR only (no full extraction)
 * Free: Gemini OCR or GPT-4o-mini Vision, fallback to Tesseract/cheap OCR
 * Premium: GPT-4o Vision with structured extraction (tables, units, quantities)
 */
export async function parseReceipt(image: string, userTier: UserTier = 'guest', language: string = 'en'): Promise<ReceiptData> {
  // The most billable function in the receipt path — Google Vision, then a
  // vision model. Checked here as well as at the route so a future caller
  // cannot reintroduce the spend by reaching it from somewhere new.
  assertReceiptScanningEnabled();

  const startTime = Date.now();
  let modelUsed = '';
  let fallbackUsed: string | undefined;

  try {
    // Validate image
    const validation = validateImage(image);
    if (!validation.valid) {
      const error: any = new Error(validation.error || 'Invalid image');
      error.code = validation.error?.includes('too small') ? 'IMAGE_TOO_SMALL' : 'BAD_REQUEST';
      error.status = 422;
      throw error;
    }
    
    // Optimize image for OCR
    const optimizedImage = await optimizeForOCR(image);
    
    // Guest tier: Minimal OCR only, no full extraction
    if (userTier === 'guest') {
      const ocrText = await ocrService.ocrImage(optimizedImage, userTier);
      if (!ocrText || ocrText.trim().length === 0) {
        throw new Error('Could not read receipt. Please ensure the image is clear and well-lit.');
      }
      console.log('[Receipt] Guest tier: OCR completed, no extraction');
      return {
        products: [],
        modelUsed: 'google-vision-ocr',
        processingTimeMs: Date.now() - startTime,
      };
    }
    
    // Free/Premium: Full OCR + AI extraction
    // Step 1: Extract text using OCR
    console.log(`[Receipt] Tier ${userTier}: Extracting text with OCR...`);
    const ocrText = await ocrService.ocrImage(optimizedImage, userTier);
    
    if (!ocrText || ocrText.trim().length === 0) {
      throw new Error('No text detected in receipt image');
    }
    
    console.log('[Receipt] OCR extracted text:', ocrText.substring(0, 200) + '...');
    
    // Step 2: One text-only model call reads the OCR text. The image is not
    // sent again: its tokens alone were past the per-call limit.
    console.log(`[Receipt] Tier ${userTier}: Parsing receipt with AI...`);
    
    const prompt = buildReceiptParsePrompt(ocrText, language);

    const textResult = await aiCall('legacy_text', {
      user: prompt,
      jsonMode: true,
      temperature: 0.2,
      maxOutputTokens: HOLO_CALL_TOKEN_LIMITS.output,
    });

    modelUsed = `ocr+${textResult.model}`;
    fallbackUsed = textResult.fallbackUsed ? textResult.model : undefined;

    // Parse JSON response
    const receiptData = parseVisionJSON(textResult.text || '{}');
    
    console.log(`[Receipt] Extracted ${receiptData.products?.length || 0} products from ${receiptData.storeName || 'unknown store'}`);
    
    // Process products with enhanced 1:1 matching and OCR corrections.
    // Category, place and expiry come from local rules: the extraction above
    // is this scan's only model call.
    if (receiptData.products && Array.isArray(receiptData.products)) {
      receiptData.products = await Promise.all(
        receiptData.products.slice(0, RECEIPT_MAX_PRODUCTS).map(async (product: any) => {
          // The model already wrote the name in the user's language; that is
          // the name shown. The abbreviation map and the knowledge base below
          // are English-first and misread other languages ("Smør" → "Smallør",
          // "Voi" → "Oats"), so they only steer category, expiry and confidence.
          const rawName = product.name || 'Unknown Product';
          const displayName = tidyModelProductName(rawName) || 'Unknown Product';
          
          const ocrCorrectedName = applyOcrCorrections(rawName);
          const cleanedName = cleanProductName(ocrCorrectedName);
          
          const kbMatch = fuzzyMatchProduct(cleanedName);
          const finalName = kbMatch.match || cleanedName;
          
          // Extract quantity from enhanced format
          let quantity = product.quantity_value ?? product.quantity ?? 1;
          let rawUnit = (product.quantity_unit || product.unit || 'pcs').toLowerCase();
          
          // Use categorization service for proper tier-based categorization
          const categorizationResult = await categorizeItem(
            finalName, // Use KB-matched name if available
            userTier,
            {
              source: 'scan_receipt',
              quantity: quantity,
              unit: rawUnit,
              allowAi: false,
            }
          );
          
          // ENHANCED: Calculate confidence based on extraction quality
          const itemConfidence = calculateReceiptItemConfidence(product, kbMatch);
          
          // Predict expiration using dedicated expiration service
          let expirationPrediction: any = null;
          try {
            expirationPrediction = await predictExpiration({
              name: categorizationResult.name,
              category: categorizationResult.category,
              quantity: categorizationResult.quantity,
              unit: categorizationResult.unit,
              source: 'receipt',
              receiptDate: receiptData.date,
              storageLocation: categorizationResult.location as any,
            }, userTier, { allowAi: false });
          } catch (expError: any) {
            console.warn(`[Receipt] Expiration prediction failed for ${categorizationResult.name}:`, expError.message);
          }

          // Normalize unit and quantity for frontend (convert g to kg, etc.)
          const normalized = normalizeUnitForFrontend(
            categorizationResult.unit || rawUnit || 'pieces',
            categorizationResult.quantity || quantity || 1
          );

          // Extract prices from enhanced format - EXACT matching
          const priceTotal = typeof product.price_total === 'number' ? product.price_total : 
                            (typeof product.price === 'number' ? product.price : null);
          const pricePerUnit = priceTotal != null && quantity > 0
            ? Math.round((priceTotal / quantity) * 100) / 100
            : priceTotal;

          return {
            name: displayName,
            quantity: normalized.quantity,
            unit: normalized.unit,
            price: priceTotal,
            price_per_unit: pricePerUnit,
            category: mapCategoryToFrontend(categorizationResult.category),
            location: mapLocationToFrontend(categorizationResult.location),
            expiration_date: expirationPrediction?.estimatedExpirationDate || null,
            is_open: false,
            // ENHANCED: Include confidence score
            confidence: itemConfidence,
            // Evidence for transparency
            raw_receipt_line: null,
            ocr_corrected: ocrCorrectedName !== rawName.toLowerCase(), // Flag if OCR correction applied
            kb_matched: kbMatch.method !== 'none', // Flag if KB match found
            // Extra fields for enhanced display
            expirationEstimate: expirationPrediction?.expirationRange || categorizationResult.expirationEstimate,
            estimatedExpirationDate: expirationPrediction?.estimatedExpirationDate || null,
            expirationRange: expirationPrediction?.expirationRange || null,
            freshnessScore: expirationPrediction?.freshnessScore || null,
            spoilageRisk: expirationPrediction?.spoilageRisk || null,
            storageAdvice: expirationPrediction?.storageAdvice || categorizationResult.storageAdvice,
            source: 'receipt_scan',
            // Premium fields
            ...(userTier === 'premium' && {
              multiCategorySuggestion: categorizationResult.multiCategorySuggestion,
              humidityRecommendation: expirationPrediction?.humidityEffects || categorizationResult.humidityRecommendation,
              temperatureRecommendation: expirationPrediction?.temperatureAware ? 'Temperature-aware prediction' : categorizationResult.temperatureRecommendation,
              longTermStorage: categorizationResult.longTermStorage,
              dietaryTags: categorizationResult.dietaryTags,
              crossContaminationRisk: expirationPrediction?.crossContaminationRisk,
              moldRisk: expirationPrediction?.moldRisk,
            }),
          };
        })
      );
    }
    
    receiptData.modelUsed = modelUsed;
    receiptData.fallbackUsed = fallbackUsed;
    receiptData.processingTimeMs = Date.now() - startTime;
    
    // ENHANCED: Calculate average confidence for logging
    const avgConfidence = receiptData.products && receiptData.products.length > 0
      ? receiptData.products.reduce((sum: number, p: any) => sum + (p.confidence || 0.6), 0) / receiptData.products.length
      : 0;
    
    console.log(`[Receipt] ✅ Tier ${userTier}: Parsed ${receiptData.products?.length || 0} products | AvgConf: ${avgConfidence.toFixed(2)} | Model: ${modelUsed} | Fallback: ${fallbackUsed || 'none'} | Time: ${receiptData.processingTimeMs}ms`);
    return receiptData;
    
  } catch (error: any) {
    const processingTime = Date.now() - startTime;
    console.error(`[Receipt] ❌ Error for tier ${userTier}:`, error);
    
    // Provide helpful error messages
    if (error.message?.includes('No text detected')) {
      throw new Error('Could not read receipt. Please ensure the image is clear and well-lit.');
    }
    
    // Guest tier: Minimal error message
    if (userTier === 'guest') {
      throw new Error('Receipt scanning is not available in guest mode. Please sign up for full features.');
    }
    
    throw new Error('Failed to parse receipt. Please try again or add items manually.');
  }
}

/**
 * Validate receipt data
 */
export function validateReceiptData(data: ReceiptData): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  if (!data.products || !Array.isArray(data.products)) {
    errors.push('No products found in receipt');
  } else if (data.products.length === 0) {
    errors.push('Receipt contains no products');
  } else {
    // Validate each product
    data.products.forEach((product, index) => {
      if (!product.name || product.name.trim().length === 0) {
        errors.push(`Product ${index + 1}: Missing name`);
      }
      if (!product.quantity || product.quantity <= 0) {
        errors.push(`Product ${index + 1}: Invalid quantity`);
      }
      if (!product.unit) {
        errors.push(`Product ${index + 1}: Missing unit`);
      }
      if (!product.category) {
        errors.push(`Product ${index + 1}: Missing category`);
      }
    });
  }
  
  return {
    valid: errors.length === 0,
    errors,
  };
}

