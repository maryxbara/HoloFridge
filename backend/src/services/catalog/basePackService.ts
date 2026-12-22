/**
 * Base Catalog Pack Service
 * 
 * Builds country-based product catalogs using:
 * 1. Open Food Facts (primary source)
 * 2. USDA FoodData Central (nutrition enrichment for USA)
 * 
 * IMPORTANT:
 * - We do NOT scrape retailer websites
 * - Alcohol and tobacco/nicotine products are filtered OUT
 * - Products must have barcode + at least one image
 */

import { z } from 'zod';
import axios from 'axios';
import { supabase } from '../../config/supabase.js';
import { getNutritionByName } from '../usdaService.js';

// ============================================================
// SCHEMAS
// ============================================================

/**
 * Normalized product shape for catalog packs
 */
export const NutrimentSchema = z.object({
  kcal_100g: z.number().optional(),
  proteins_100g: z.number().optional(),
  carbs_100g: z.number().optional(),
  fat_100g: z.number().optional(),
  kcal_serving: z.number().optional(),
  proteins_serving: z.number().optional(),
  carbs_serving: z.number().optional(),
  fat_serving: z.number().optional(),
});

export const NormalizedProductSchema = z.object({
  barcode: z.string().min(8).max(14),
  name_localized: z.string().min(1),
  name_canonical: z.string().min(1),
  brand: z.string().nullable(),
  quantity_value: z.number().nullable(),
  quantity_unit: z.enum(['pcs', 'kg', 'ml', 'L']).nullable(),
  image_url: z.string().nullable(),
  nutriments: NutrimentSchema,
  ingredients_text: z.string().nullable().optional(),
  allergens: z.string().nullable().optional(),
  source: z.enum(['openfoodfacts', 'receipt']),
  confidence: z.number().min(0).max(1).nullable().optional(),
});

export type NormalizedProduct = z.infer<typeof NormalizedProductSchema>;
export type Nutriments = z.infer<typeof NutrimentSchema>;

// ============================================================
// CONSTANTS
// ============================================================

const OFF_API_BASE = 'https://world.openfoodfacts.org/api/v2';
const OFF_SEARCH_BASE = 'https://world.openfoodfacts.org/cgi/search.pl';
const USER_AGENT = 'HoloFridge/1.0 (contact@holofridge.app)';

// Country tags in Open Food Facts format
const COUNTRY_TAGS: Record<string, string[]> = {
  'GB': ['en:united-kingdom'],
  'US': ['en:united-states'],
  'UA': ['en:ukraine'],
  'RO': ['en:romania'],
  'PL': ['en:poland'],
  'DE': ['en:germany'],
  'ES': ['en:spain'],
  'IT': ['en:italy'],
  'FR': ['en:france'],
  'LT': ['en:lithuania'],
  'RU': ['en:russia'],
};

// Keywords/categories to filter out (alcohol, tobacco, nicotine)
const EXCLUDED_CATEGORIES = [
  'alcohol', 'alcoholic', 'wine', 'wines', 'beer', 'beers', 'liquor', 'spirits',
  'vodka', 'whisky', 'whiskey', 'rum', 'gin', 'tequila', 'brandy', 'cognac',
  'champagne', 'prosecco', 'cider', 'ale', 'lager', 'stout', 'mead',
  'tobacco', 'cigarette', 'cigar', 'smoking', 'nicotine', 'vape', 'e-cigarette',
  'en:alcoholic-beverages', 'en:wines', 'en:beers', 'en:spirits',
  'en:tobacco', 'en:cigarettes',
];

// ============================================================
// HELPERS
// ============================================================

/**
 * Check if product should be excluded (alcohol/tobacco)
 */
function shouldExcludeProduct(product: any): boolean {
  const name = (product.product_name || '').toLowerCase();
  const categories = (product.categories || '').toLowerCase();
  const categoryTags = product.categories_tags || [];
  
  // Check name
  if (EXCLUDED_CATEGORIES.some(kw => name.includes(kw))) {
    return true;
  }
  
  // Check categories string
  if (EXCLUDED_CATEGORIES.some(kw => categories.includes(kw))) {
    return true;
  }
  
  // Check category tags
  for (const tag of categoryTags) {
    if (EXCLUDED_CATEGORIES.includes(tag.toLowerCase())) {
      return true;
    }
  }
  
  return false;
}

/**
 * Parse quantity string to value and unit
 */
function parseQuantity(raw: string | undefined): { value: number | null; unit: 'pcs' | 'kg' | 'ml' | 'L' | null } {
  if (!raw) return { value: null, unit: null };
  
  const s = raw.toLowerCase().trim();
  
  // Match "N kg" or "N g"
  const kgMatch = s.match(/([\d.,]+)\s*kg/);
  if (kgMatch) {
    return { value: parseFloat(kgMatch[1].replace(',', '.')), unit: 'kg' };
  }
  
  const gMatch = s.match(/([\d.,]+)\s*g(?!al)/); // Don't match "gal"
  if (gMatch) {
    const grams = parseFloat(gMatch[1].replace(',', '.'));
    return { value: grams >= 1000 ? grams / 1000 : grams / 1000, unit: 'kg' };
  }
  
  // Match "N L" or "N l"
  const lMatch = s.match(/([\d.,]+)\s*l(?!b)/); // Don't match "lb"
  if (lMatch) {
    return { value: parseFloat(lMatch[1].replace(',', '.')), unit: 'L' };
  }
  
  // Match "N ml"
  const mlMatch = s.match(/([\d.,]+)\s*ml/);
  if (mlMatch) {
    return { value: parseFloat(mlMatch[1].replace(',', '.')), unit: 'ml' };
  }
  
  // Match "N cl"
  const clMatch = s.match(/([\d.,]+)\s*cl/);
  if (clMatch) {
    return { value: parseFloat(clMatch[1].replace(',', '.')) * 10, unit: 'ml' };
  }
  
  return { value: null, unit: null };
}

/**
 * Extract nutriments from OFF product
 */
function extractNutriments(offProduct: any): Nutriments {
  const n = offProduct.nutriments || {};
  
  return {
    kcal_100g: n['energy-kcal_100g'] || n['energy_100g'] / 4.184 || undefined,
    proteins_100g: n.proteins_100g || undefined,
    carbs_100g: n.carbohydrates_100g || undefined,
    fat_100g: n.fat_100g || undefined,
    kcal_serving: n['energy-kcal_serving'] || undefined,
    proteins_serving: n.proteins_serving || undefined,
    carbs_serving: n.carbohydrates_serving || undefined,
    fat_serving: n.fat_serving || undefined,
  };
}

/**
 * Get best image URL from OFF product
 */
function getBestImageUrl(offProduct: any): string | null {
  // Prefer front image
  if (offProduct.image_front_url) {
    return offProduct.image_front_url;
  }
  
  // Try selected images
  if (offProduct.selected_images?.front?.display) {
    return offProduct.selected_images.front.display;
  }
  
  // Fall back to any image
  if (offProduct.image_url) {
    return offProduct.image_url;
  }
  
  return null;
}

/**
 * Normalize OFF product to our schema
 */
function normalizeOFFProduct(offProduct: any, language: string): NormalizedProduct | null {
  const barcode = offProduct.code || offProduct._id;
  if (!barcode || barcode.length < 8) return null;
  
  // Must have at least one image
  const imageUrl = getBestImageUrl(offProduct);
  if (!imageUrl) return null;
  
  // Filter out alcohol/tobacco
  if (shouldExcludeProduct(offProduct)) return null;
  
  // Get product name (try localized first)
  let name = offProduct[`product_name_${language}`] || offProduct.product_name || '';
  if (!name || name.length < 2) return null;
  
  // Clean the name
  name = name.trim().replace(/\s+/g, ' ');
  
  const brand = offProduct.brands?.trim() || null;
  const { value, unit } = parseQuantity(offProduct.quantity);
  const nutriments = extractNutriments(offProduct);
  
  try {
    return NormalizedProductSchema.parse({
      barcode,
      name_localized: name,
      name_canonical: offProduct.product_name || name,
      brand,
      quantity_value: value,
      quantity_unit: unit,
      image_url: imageUrl,
      nutriments,
      ingredients_text: offProduct.ingredients_text || null,
      allergens: offProduct.allergens || null,
      source: 'openfoodfacts',
      confidence: 0.85,
    });
  } catch (err) {
    console.warn('[BasePack] Failed to normalize product:', barcode, err);
    return null;
  }
}

// ============================================================
// API FUNCTIONS
// ============================================================

/**
 * Fetch products from Open Food Facts API (Search API v2)
 * Used when JSONL dump is not available
 */
export async function fetchOFFProductsByCountry(
  countryCode: string,
  language: string,
  page: number = 1,
  pageSize: number = 100
): Promise<{ products: NormalizedProduct[]; totalPages: number }> {
  const countryTags = COUNTRY_TAGS[countryCode];
  if (!countryTags || countryTags.length === 0) {
    console.warn(`[BasePack] No country tags for ${countryCode}`);
    return { products: [], totalPages: 0 };
  }
  
  try {
    const response = await axios.get(OFF_SEARCH_BASE, {
      params: {
        action: 'process',
        json: 1,
        page,
        page_size: pageSize,
        countries_tags_contains: countryTags[0],
        // Only products with images
        image_front_url: 'set',
        // Fields to fetch
        fields: [
          'code', 'product_name', `product_name_${language}`, 'brands', 'quantity',
          'categories', 'categories_tags', 'nutriments', 'image_front_url', 'image_url',
          'selected_images', 'ingredients_text', 'allergens',
        ].join(','),
      },
      headers: {
        'User-Agent': USER_AGENT,
      },
      timeout: 30000,
    });
    
    const data = response.data;
    const rawProducts = data.products || [];
    const totalPages = Math.ceil((data.count || 0) / pageSize);
    
    const products: NormalizedProduct[] = [];
    for (const raw of rawProducts) {
      const normalized = normalizeOFFProduct(raw, language);
      if (normalized) {
        products.push(normalized);
      }
    }
    
    console.log(`[BasePack] Fetched page ${page}/${totalPages}, got ${products.length} valid products`);
    
    return { products, totalPages };
  } catch (error: any) {
    console.error('[BasePack] OFF search failed:', error.message);
    return { products: [], totalPages: 0 };
  }
}

/**
 * Fetch single product by barcode
 */
export async function fetchOFFProductByBarcode(
  barcode: string,
  language: string
): Promise<NormalizedProduct | null> {
  try {
    const response = await axios.get(`${OFF_API_BASE}/product/${barcode}.json`, {
      headers: { 'User-Agent': USER_AGENT },
      timeout: 10000,
    });
    
    if (response.data.status !== 1 || !response.data.product) {
      return null;
    }
    
    return normalizeOFFProduct(response.data.product, language);
  } catch (error: any) {
    console.error('[BasePack] OFF barcode lookup failed:', error.message);
    return null;
  }
}

/**
 * Enrich product with USDA nutrition data (for USA products)
 */
export async function enrichWithUSDA(product: NormalizedProduct): Promise<NormalizedProduct> {
  // Only enrich if missing key nutriments
  if (product.nutriments.kcal_100g !== undefined) {
    return product;
  }
  
  try {
    const usda = await getNutritionByName(product.name_canonical);
    if (usda) {
      return {
        ...product,
        nutriments: {
          ...product.nutriments,
          kcal_100g: usda.calories,
          proteins_100g: usda.protein,
          carbs_100g: usda.carbs,
          fat_100g: usda.fat,
        },
      };
    }
  } catch (err) {
    console.warn('[BasePack] USDA enrichment failed:', err);
  }
  
  return product;
}

// ============================================================
// DATABASE FUNCTIONS
// ============================================================

/**
 * Get or create a base pack for country/language
 */
export async function getOrCreateBasePack(
  countryCode: string,
  language: string,
  source: 'openfoodfacts_api' | 'openfoodfacts_dump' | 'store_receipts' = 'openfoodfacts_api'
): Promise<string> {
  // Check if pack exists
  const { data: existing } = await supabase
    .from('base_packs')
    .select('pack_id')
    .eq('country_code', countryCode)
    .eq('language', language)
    .maybeSingle();
  
  if (existing) {
    return existing.pack_id;
  }
  
  // Create new pack
  const { data: created, error } = await supabase
    .from('base_packs')
    .insert({
      country_code: countryCode,
      language,
      source,
    })
    .select('pack_id')
    .single();
  
  if (error) {
    throw new Error(`Failed to create base pack: ${error.message}`);
  }
  
  return created.pack_id;
}

/**
 * Save products to base pack
 */
export async function saveToBasePack(
  packId: string,
  products: NormalizedProduct[]
): Promise<number> {
  if (products.length === 0) return 0;
  
  const items = products.map(p => ({
    pack_id: packId,
    barcode: p.barcode,
    product_json: p,
  }));
  
  // Upsert in batches
  const batchSize = 100;
  let saved = 0;
  
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const { error } = await supabase
      .from('base_pack_items')
      .upsert(batch, { onConflict: 'pack_id,barcode' });
    
    if (error) {
      console.error('[BasePack] Save batch failed:', error.message);
    } else {
      saved += batch.length;
    }
  }
  
  return saved;
}

/**
 * Get products from base pack
 */
export async function getBasePackProducts(
  countryCode: string,
  language: string,
  limit: number = 1000,
  offset: number = 0
): Promise<NormalizedProduct[]> {
  const { data: pack } = await supabase
    .from('base_packs')
    .select('pack_id')
    .eq('country_code', countryCode)
    .eq('language', language)
    .maybeSingle();
  
  if (!pack) return [];
  
  const { data, error } = await supabase
    .from('base_pack_items')
    .select('product_json')
    .eq('pack_id', pack.pack_id)
    .range(offset, offset + limit - 1);
  
  if (error) {
    console.error('[BasePack] Get products failed:', error.message);
    return [];
  }
  
  return (data || []).map(d => d.product_json as NormalizedProduct);
}

/**
 * Build base pack by fetching from OFF API
 * This is an admin/manual job - fetches as many products as possible
 */
export async function buildBasePackFromOFF(
  countryCode: string,
  language: string,
  maxPages: number = 50
): Promise<{ packId: string; totalProducts: number }> {
  console.log(`[BasePack] Building pack for ${countryCode}/${language}...`);
  
  const packId = await getOrCreateBasePack(countryCode, language, 'openfoodfacts_api');
  let totalProducts = 0;
  
  for (let page = 1; page <= maxPages; page++) {
    const { products, totalPages } = await fetchOFFProductsByCountry(countryCode, language, page, 100);
    
    if (products.length === 0) break;
    
    // Enrich with USDA for US products
    const enrichedProducts = countryCode === 'US'
      ? await Promise.all(products.map(p => enrichWithUSDA(p)))
      : products;
    
    const saved = await saveToBasePack(packId, enrichedProducts);
    totalProducts += saved;
    
    console.log(`[BasePack] Page ${page}/${totalPages}: saved ${saved} products (total: ${totalProducts})`);
    
    if (page >= totalPages) break;
    
    // Rate limiting - be nice to OFF servers
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  // Update pack timestamp
  await supabase
    .from('base_packs')
    .update({ updated_at: new Date().toISOString() })
    .eq('pack_id', packId);
  
  console.log(`[BasePack] ✅ Built pack ${packId} with ${totalProducts} products`);
  
  return { packId, totalProducts };
}

/**
 * Get base pack count
 */
export async function getBasePackCount(countryCode: string, language: string): Promise<number> {
  const { data: pack } = await supabase
    .from('base_packs')
    .select('pack_id')
    .eq('country_code', countryCode)
    .eq('language', language)
    .maybeSingle();
  
  if (!pack) return 0;
  
  const { count } = await supabase
    .from('base_pack_items')
    .select('*', { count: 'exact', head: true })
    .eq('pack_id', pack.pack_id);
  
  return count || 0;
}

