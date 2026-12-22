/**
 * Barcode → product for the scan pipeline (inventory add, receipts, label photos).
 *
 * Order of resolution:
 *   1. Holo's own product base (schema `food`, services/foodDbService.ts):
 *      2.66 M products with nutrition + Holo grade, 4.59 M barcodes with a
 *      name. No network, no rate limit. Source 'holo'.
 *   2. Live Open Food Facts product read, behind the same global token bucket
 *      nutrition/off.ts uses (OFF_GLOBAL_PER_MINUTE, default 12 < OFF's
 *      15/min/IP), User-Agent and base URL from OFF_USER_AGENT / OFF_BASE_URL.
 *   3. Open Beauty / Products / Pet Food Facts for non-food barcodes.
 *
 * Nutrition values are database figures (ODbL); the Holo grade comes from the
 * kit's computation, never from a model.
 */

import axios from 'axios';
import { INVENTORY_CATEGORIES } from '../config/constants.js';
import { lookupFoodDb, type FoodDbProduct } from './foodDbService.js';
import { offConfig } from '../nutrition/config.js';
import { kv } from '../nutrition/kv.js';
import { offBucketKey } from '../nutrition/off.js';
import { recordOffRateLimited } from '../nutrition/telemetry.js';

// Open Facts sibling databases share the same API shape but cover different
// product domains. Querying all of them lets us resolve barcodes for any kind
// of product (food, cosmetics, household goods, pet food) from any country.
// Order matters: food is the most common scan, the rest are non-food fallbacks.
// The food base URL comes from OFF_BASE_URL so staging can point elsewhere.
function offSources(): { source: ProductData['source']; base: string }[] {
  return [
    { source: 'openfoodfacts', base: offConfig().baseUrl },
    { source: 'openbeautyfacts', base: 'https://world.openbeautyfacts.org/api/v2' },
    { source: 'openproductsfacts', base: 'https://world.openproductsfacts.org/api/v2' },
    { source: 'openpetfoodfacts', base: 'https://world.openpetfoodfacts.org/api/v2' },
  ];
}

// Trailing words that indicate incomplete or garbage text in product names
const TRAILING_GARBAGE_OFF = [
  'from', 'with', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'by', 'of', 'the', 'a', 'an',
  'made', 'containing', 'contains', 'includes', 'using', 'without', 'bio', 'eco',
  'concentrate', 'concentré', 'konzentrat', '-', '–', '—', ':', ';', ',', '.',
];

/**
 * Clean product name from Open Food Facts
 * Removes trailing garbage words, extra punctuation, and normalizes
 */
function cleanProductNameOFF(name: string): string {
  if (!name) return '';
  
  let cleaned = name.trim();
  
  // Remove content in parentheses at the end (often contains redundant info)
  cleaned = cleaned.replace(/\s*\([^)]*\)\s*$/, '');
  
  // Remove trailing punctuation
  cleaned = cleaned.replace(/[.,;:!?\-–—]+$/, '').trim();
  
  // Remove trailing garbage words
  let changed = true;
  while (changed) {
    changed = false;
    const words = cleaned.split(/\s+/);
    
    if (words.length > 1) {
      const lastWord = words[words.length - 1].toLowerCase().replace(/[.,;:!?\-–—]+$/, '');
      
      if (TRAILING_GARBAGE_OFF.includes(lastWord) || lastWord.length <= 2) {
        words.pop();
        cleaned = words.join(' ').trim();
        changed = true;
      }
    }
  }
  
  // Final cleanup
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  cleaned = cleaned.replace(/[.,;:!?\-–—]+$/, '').trim();
  
  return cleaned;
}

export interface OFFProduct {
  product_name?: string;
  brands?: string;
  quantity?: string;
  categories?: string;
  categories_tags?: string[];
  nutriments?: {
    'energy-kcal_100g'?: number;
    'proteins_100g'?: number;
    'fat_100g'?: number;
    'carbohydrates_100g'?: number;
  };
  image_url?: string;
  code?: string;
}

export interface OFFResponse {
  status: number;
  code: string;
  product?: OFFProduct;
  status_verbose?: string;
}

export interface NutritionFacts {
  calories_per_100g?: number;
  protein_per_100g?: number;
  fat_per_100g?: number;
  carbs_per_100g?: number;
  // Present when the product comes from Holo's base (kit stores the full panel).
  sat_fat_per_100g?: number;
  sugars_per_100g?: number;
  fibre_per_100g?: number;
  salt_per_100g?: number;
}

export interface ProductData {
  barcode: string;
  name: string;
  brand?: string;
  quantity?: string;
  category: string;
  nutrition?: NutritionFacts;
  image_url?: string;
  /** 'holo' = Holo's own product base (OFF-derived, ODbL); the rest are live API reads. */
  source: 'holo' | 'openfoodfacts' | 'openbeautyfacts' | 'openproductsfacts' | 'openpetfoodfacts';
  /** Unicode emoji from the Holo set, when the base knows one. */
  emoji?: string;
  /** Holo grade A–E and its score, computed by the kit (never by a model). */
  holo_grade?: 'A' | 'B' | 'C' | 'D' | 'E';
  holo_score?: number;
  /** Grams in the product's own serving, when the base knows it. */
  serving_g?: number;
  /** Product names by OFF language code plus "main", for locale-aware display. */
  names?: Record<string, string>;
}

/**
 * Map Open Food Facts categories to our inventory categories.
 * OFF returns tags in many languages (en:, fr:, de:, es:, it:, etc.).
 */
function mapOFFCategoryToInventory(categories: string = '', tags: string[] = []): string {
  const lc = categories.toLowerCase();
  const lt = tags.map(t => t.toLowerCase());
  const anyTag = (fragments: string[]) => lt.some(t => fragments.some(f => t.includes(f)));
  const anyCat = (fragments: string[]) => fragments.some(f => lc.includes(f));

  // Dairy
  if (anyCat(['dairy', 'milk', 'cheese', 'yogurt', 'egg',
              'produits-laitiers', 'lait', 'fromage', 'milchprodukt', 'milch', 'käse',
              'lacteo', 'leche', 'queso', 'latticini', 'latte', 'formaggio']) ||
      anyTag(['dairy', 'milk', 'produits-laitiers', 'milchprodukt', 'lacteo', 'latticini'])) {
    return INVENTORY_CATEGORIES.DAIRY_EGGS;
  }

  // Meat, Fish & Protein
  if (anyCat(['meat', 'fish', 'seafood', 'poultry',
              'viande', 'poisson', 'fleisch', 'fisch', 'carne', 'pescado', 'pesce']) ||
      anyTag(['meat', 'fish', 'seafood', 'viande', 'poisson', 'fleisch', 'fisch', 'carne'])) {
    return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
  }

  // Vegetables & Fruits
  if (anyCat(['fruit', 'vegetable', 'légume', 'gemüse', 'verdura', 'frutta', 'legume', 'fructe']) ||
      anyTag(['fruit', 'vegetable', 'légume', 'gemüse', 'verdura', 'frutta'])) {
    return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
  }

  // Pasta & Noodles -> Grains & Pasta (CHECK BEFORE bakery/bread)
  if (anyCat(['pasta', 'noodle', 'spaghetti', 'pâtes', 'nudeln', 'fideos', 'macarrão']) ||
      anyTag(['pasta', 'noodle', 'pâtes', 'nudeln'])) {
    return INVENTORY_CATEGORIES.GRAINS_PASTA;
  }

  // Bread & Bakery -> Grains & Bakery
  if (anyCat(['bread', 'bakery', 'cereal', 'pain', 'brot', 'bäckerei', 'pan', 'pane', 'pâine']) ||
      anyTag(['bread', 'cereal', 'pain', 'brot', 'pan', 'pane'])) {
    return INVENTORY_CATEGORIES.GRAINS_BAKERY;
  }

  // Fats & Oils
  if (anyCat(['oil', 'butter', 'fat', 'huile', 'öl', 'aceite', 'olio']) ||
      anyTag(['oil', 'butter', 'huile', 'öl', 'aceite', 'olio'])) {
    return INVENTORY_CATEGORIES.FATS_OILS;
  }

  // Sweets & Snacks
  if (anyCat(['snack', 'sweet', 'candy', 'chocolate', 'confiserie', 'süßwaren', 'dulce', 'dolci', 'bonbon']) ||
      anyTag(['snack', 'sweet', 'candy', 'confiserie', 'süßwaren', 'dolci'])) {
    return INVENTORY_CATEGORIES.SWEETS_SNACKS;
  }

  // Canned & Preserved
  if (anyCat(['canned', 'preserved', 'conserve', 'konserve', 'conserva']) ||
      anyTag(['canned', 'preserved', 'conserve', 'konserve', 'conserva'])) {
    return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
  }

  // Drinks
  if (anyCat(['tea', 'coffee', 'boisson', 'getränk', 'bebida', 'bevanda']) ||
      anyTag(['tea', 'coffee', 'juice', 'soda', 'beverage', 'drink',
              'boisson', 'getränk', 'bebida', 'bevanda'])) {
    return INVENTORY_CATEGORIES.DRINKS;
  }

  // Spices & Seasonings
  if (anyCat(['spice', 'seasoning', 'herb', 'épice', 'gewürz', 'especia', 'spezia']) ||
      anyTag(['spice', 'herb', 'épice', 'gewürz', 'especia', 'spezia'])) {
    return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
  }

  // Sauces & Condiments
  if (anyCat(['sauce', 'condiment', 'vinegar', 'vinaigre', 'essig', 'aceto']) ||
      anyTag(['sauce', 'condiment', 'vinaigre', 'essig', 'aceto'])) {
    return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
  }

  // Legumes & Beans
  if (anyCat(['bean', 'legume', 'lentil', 'légumineuse', 'hülsenfrucht', 'leguminosa']) ||
      anyTag(['bean', 'legume', 'légumineuse', 'hülsenfrucht'])) {
    return INVENTORY_CATEGORIES.LEGUMES_BEANS;
  }

  // Baking
  if (anyCat(['flour', 'sugar', 'baking', 'farine', 'mehl', 'harina', 'farina', 'zucchero', 'zucker']) ||
      anyTag(['baking', 'farine', 'mehl', 'harina'])) {
    return INVENTORY_CATEGORIES.BAKING;
  }

  // Rice & Grains
  if (anyCat(['rice', 'grain', 'riz', 'reis', 'arroz', 'riso']) ||
      anyTag(['rice', 'grain', 'riz', 'reis', 'arroz', 'riso'])) {
    return INVENTORY_CATEGORIES.GRAINS_PASTA;
  }

  return 'other';
}

/**
 * Convert a raw Open Facts product record into our normalized ProductData.
 */
function buildProductData(
  product: OFFProduct,
  barcode: string,
  source: ProductData['source']
): ProductData {
  // Extract product name (prefer product_name, fallback to brands)
  let name = product.product_name?.trim() || '';
  const brand = product.brands?.trim() || '';

  // Clean the product name - remove trailing garbage and normalize
  name = cleanProductNameOFF(name);

  if (!name && brand) {
    name = cleanProductNameOFF(brand);
  } else if (name && brand && !name.toLowerCase().includes(brand.toLowerCase())) {
    // Don't prepend brand if it would make the name too long or redundant
    const brandLower = brand.toLowerCase();
    const nameLower = name.toLowerCase();
    if (!nameLower.startsWith(brandLower) && name.length + brand.length < 50) {
      name = `${brand} ${name}`;
    }
  }

  if (!name) {
    name = 'Unknown Product';
  }

  // Extract nutrition facts
  const nutrition: NutritionFacts = {};
  if (product.nutriments) {
    if (product.nutriments['energy-kcal_100g'] !== undefined) {
      nutrition.calories_per_100g = product.nutriments['energy-kcal_100g'];
    }
    if (product.nutriments['proteins_100g'] !== undefined) {
      nutrition.protein_per_100g = product.nutriments['proteins_100g'];
    }
    if (product.nutriments['fat_100g'] !== undefined) {
      nutrition.fat_per_100g = product.nutriments['fat_100g'];
    }
    if (product.nutriments['carbohydrates_100g'] !== undefined) {
      nutrition.carbs_per_100g = product.nutriments['carbohydrates_100g'];
    }
  }

  // Map category
  const category = mapOFFCategoryToInventory(
    product.categories || '',
    product.categories_tags || []
  );

  return {
    barcode,
    name,
    brand,
    quantity: product.quantity,
    category,
    nutrition: Object.keys(nutrition).length > 0 ? nutrition : undefined,
    image_url: product.image_url,
    source,
  };
}

/**
 * Convert a row from Holo's product base into ProductData. Same name cleaning
 * and category mapping as the live path so the two are indistinguishable
 * downstream. Null when the row has neither a name nor a brand (a bare
 * barcode-index entry), so the caller can still try the live databases.
 */
export function buildProductDataFromFoodDb(row: FoodDbProduct): ProductData | null {
  const rawName = row.product_name ?? row.names?.main ?? '';
  const brand = row.brands ?? '';
  let name = cleanProductNameOFF(rawName);
  if (!name && brand) {
    name = cleanProductNameOFF(brand);
  } else if (name && brand && !name.toLowerCase().includes(brand.toLowerCase())) {
    const firstBrand = brand.split(',')[0].trim();
    if (firstBrand && !name.toLowerCase().startsWith(firstBrand.toLowerCase()) && name.length + firstBrand.length < 50) {
      name = `${firstBrand} ${name}`;
    }
  }
  if (!name) return null;

  const nutrition: NutritionFacts = {};
  if (row.has_nutrition) {
    const kcal = row.energy_kcal ?? (row.energy_kj != null ? Math.round(row.energy_kj / 4.184) : null);
    if (kcal != null) nutrition.calories_per_100g = kcal;
    if (row.protein != null) nutrition.protein_per_100g = row.protein;
    if (row.fat != null) nutrition.fat_per_100g = row.fat;
    if (row.carbs != null) nutrition.carbs_per_100g = row.carbs;
    if (row.sat_fat != null) nutrition.sat_fat_per_100g = row.sat_fat;
    if (row.sugars != null) nutrition.sugars_per_100g = row.sugars;
    if (row.fibre != null) nutrition.fibre_per_100g = row.fibre;
    if (row.salt != null) nutrition.salt_per_100g = row.salt;
  }

  const data: ProductData = {
    barcode: row.code,
    name,
    brand: brand || undefined,
    quantity: row.quantity ?? undefined,
    category: mapOFFCategoryToInventory('', row.categories ?? []),
    nutrition: Object.keys(nutrition).length > 0 ? nutrition : undefined,
    source: 'holo',
  };
  if (row.emoji) data.emoji = row.emoji;
  if (row.holo_grade) data.holo_grade = row.holo_grade;
  if (row.holo_score != null) data.holo_score = row.holo_score;
  if (row.serving_quantity_g != null && row.serving_quantity_g > 0) data.serving_g = row.serving_quantity_g;
  if (row.names) data.names = row.names;
  return data;
}

/**
 * One slot from the global OFF read budget for this minute. False means the
 * budget is spent and the caller must not hit the live API.
 */
async function takeOffSlot(): Promise<boolean> {
  try {
    const count = await kv().incr(offBucketKey(new Date()), 60);
    if (count > offConfig().globalPerMinute) {
      recordOffRateLimited('global');
      return false;
    }
    return true;
  } catch {
    return true; // a broken KV must not take barcode scanning down
  }
}

/**
 * Query a single Open Facts database for a barcode.
 * Returns the raw product record, or null when the product is not present.
 * A 404 (v2 API's "not found") is treated as null rather than an error.
 * Only genuine failures (timeout / rate limit / server errors) throw.
 */
async function fetchFromSource(base: string, barcode: string): Promise<OFFProduct | null> {
  try {
    const response = await axios.get<OFFResponse>(
      `${base}/product/${barcode}.json`,
      {
        headers: { 'User-Agent': offConfig().userAgent },
        timeout: offConfig().timeoutMs,
      }
    );

    if (response.data.status !== 1 || !response.data.product) {
      return null;
    }
    return response.data.product;
  } catch (error: any) {
    // v2 API returns HTTP 404 when the product is simply not in this database.
    if (error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Fetch product data by barcode.
 * Holo's own product base first (no network); then live Open Food Facts (most
 * scans are food), then the non-food sibling databases (beauty, general
 * products, pet food) so that barcodes for any type of product from any
 * country can be resolved.
 */
export async function fetchProductByBarcode(barcode: string): Promise<ProductData | null> {
  const [primary, ...fallbacks] = offSources();
  let lastError: any = null;

  // 0) Holo's product base
  const own = await lookupFoodDb(barcode);
  if (own) {
    const productData = buildProductDataFromFoodDb(own);
    if (productData) {
      console.log(`[OFF] ✅ Product found (holo/${own.tier}): ${productData.name} (${productData.category})`);
      return productData;
    }
  }

  // 1) Primary live source: Open Food Facts, inside the shared read budget
  if (!(await takeOffSlot())) {
    throw new Error('Too many requests. Please wait a moment and try again.');
  }
  try {
    console.log(`[OFF] Fetching product data for barcode: ${barcode}`);

    const foodProduct = await fetchFromSource(primary.base, barcode);
    if (foodProduct) {
      const productData = buildProductData(foodProduct, barcode, primary.source);
      console.log(`[OFF] ✅ Product found (${primary.source}): ${productData.name} (${productData.category})`);
      return productData;
    }
  } catch (error: any) {
    lastError = error;
    console.warn(`[OFF] ${primary.source} lookup error:`, error.message);
  }

  // 2) Fallback sources: query non-food Open Facts databases in parallel
  const results = await Promise.allSettled(
    fallbacks.map(async (s) => {
      const product = await fetchFromSource(s.base, barcode);
      return product ? { product, source: s.source } : null;
    })
  );

  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      const { product, source } = result.value;
      const productData = buildProductData(product, barcode, source);
      console.log(`[OFF] ✅ Product found (${source}): ${productData.name} (${productData.category})`);
      return productData;
    }
    if (result.status === 'rejected') {
      lastError = result.reason;
    }
  }

  // Nothing found. Surface real infrastructure errors so the caller can inform
  // the user; a plain "not found in any database" resolves to null.
  if (lastError) {
    if (lastError.code === 'ECONNABORTED' || lastError.code === 'ETIMEDOUT') {
      throw new Error('Open Food Facts API timeout. Please try again.');
    }
    if (lastError.response?.status === 429) {
      throw new Error('Too many requests. Please wait a moment and try again.');
    }
    if (lastError.response?.status >= 500) {
      throw new Error('Open Food Facts service is temporarily unavailable.');
    }
  }

  console.log(`[OFF] Product not found for barcode: ${barcode}`);
  return null;
}

/**
 * Calculate EAN/UPC checksum digit
 * Works for EAN-8, EAN-13, UPC-A (12 digits), and GTIN-14
 */
function calculateChecksum(digits: string): number {
  const len = digits.length;
  let sum = 0;
  
  for (let i = 0; i < len - 1; i++) {
    const digit = parseInt(digits[i], 10);
    // For EAN-13/GTIN-14: odd positions (from right) multiply by 3
    // For EAN-8/UPC-A: same pattern
    const multiplier = (len - 1 - i) % 2 === 0 ? 1 : 3;
    sum += digit * multiplier;
  }
  
  return (10 - (sum % 10)) % 10;
}

/**
 * Verify barcode checksum
 * Returns true if checksum is valid
 */
function verifyChecksum(barcode: string): boolean {
  if (barcode.length < 8) return false;
  
  const expectedChecksum = calculateChecksum(barcode);
  const actualChecksum = parseInt(barcode[barcode.length - 1], 10);
  
  return expectedChecksum === actualChecksum;
}

/**
 * Check if a barcode is valid (enhanced validation with checksum)
 * ENHANCED: Now includes checksum verification for higher confidence
 */
export function isValidBarcode(barcode: string): boolean {
  // Remove any whitespace
  const cleaned = barcode.trim();
  
  // Check if it's a valid format (8, 12, 13, or 14 digits)
  const validLengths = [8, 12, 13, 14];
  if (!validLengths.includes(cleaned.length)) {
    return false;
  }
  
  // Check if it's all digits
  if (!/^\d+$/.test(cleaned)) {
    return false;
  }
  
  // ENHANCED: Verify checksum for higher confidence
  // Note: Some barcodes may have invalid checksums but still work
  // We log a warning but don't reject them
  const checksumValid = verifyChecksum(cleaned);
  if (!checksumValid) {
    console.warn(`[OFF] Barcode ${cleaned} has invalid checksum - may be misread`);
  }
  
  return true;
}

/**
 * Check if barcode has valid checksum (for confidence scoring)
 */
export function hasValidChecksum(barcode: string): boolean {
  const cleaned = barcode.trim();
  if (!/^\d{8,14}$/.test(cleaned)) return false;
  return verifyChecksum(cleaned);
}
