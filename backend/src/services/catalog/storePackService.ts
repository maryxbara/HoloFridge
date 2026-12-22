/**
 * Store Pack Service
 * 
 * Manages store-specific product catalogs learned from:
 * 1. Receipt scans (primary learning method)
 * 2. Product photo scans with store detection
 * 
 * Each store builds its own product catalog over time as users scan receipts.
 * Products are enriched with Open Food Facts data when barcode is available.
 */

import { supabase } from '../../config/supabase.js';
import { getStoreById, type StoreEntry } from '../../config/storeDirectory.js';
import { fetchOFFProductByBarcode, type NormalizedProduct, NormalizedProductSchema } from './basePackService.js';

// ============================================================
// TYPES
// ============================================================

export interface StoreProduct {
  store_id: string;
  barcode: string;
  first_seen_at: string;
  last_seen_at: string;
  source: 'receipt' | 'scan';
  occurrences: number;
}

export interface StoreProductEnriched extends StoreProduct {
  product?: NormalizedProduct;
}

// ============================================================
// STORE DETECTION
// ============================================================

// Keywords to detect store from receipt text
const STORE_KEYWORDS: Record<string, string[]> = {
  // Ukraine
  silpo: ['silpo', 'сільпо', 'le silpo'],
  atb: ['atb', 'атб', 'atb-market'],
  novus: ['novus', 'новус'],
  varus: ['varus', 'варус'],
  metro_ua: ['metro', 'метро'],
  auchan_ua: ['auchan', 'ашан'],
  
  // UK
  tesco: ['tesco', 'tesco express', 'tesco extra'],
  sainsburys: ['sainsbury', "sainsbury's", 'sainsburys'],
  asda: ['asda', 'asda stores'],
  morrisons: ['morrisons', 'morrison'],
  waitrose: ['waitrose', 'waitrose & partners'],
  aldi_uk: ['aldi'],
  lidl_uk: ['lidl'],
  
  // USA
  walmart_us: ['walmart', 'wal-mart', 'wal mart'],
  kroger_us: ['kroger'],
  costco_us: ['costco'],
  target_us: ['target'],
  wholefoods_us: ['whole foods', 'wholefoods'],
  traderjoes_us: ["trader joe's", 'trader joes'],
  
  // Germany
  rewe: ['rewe'],
  edeka: ['edeka'],
  lidl_de: ['lidl'],
  kaufland_de: ['kaufland'],
  aldi_sued: ['aldi süd', 'aldi sud'],
  aldi_nord: ['aldi nord'],
  penny_de: ['penny'],
  
  // Romania
  carrefour_ro: ['carrefour'],
  auchan_ro: ['auchan'],
  mega_image: ['mega image'],
  kaufland_ro: ['kaufland'],
  lidl_ro: ['lidl'],
  
  // Poland
  biedronka: ['biedronka'],
  lidl_pl: ['lidl'],
  carrefour_pl: ['carrefour'],
  zabka: ['żabka', 'zabka'],
  
  // Spain
  mercadona: ['mercadona'],
  carrefour_es: ['carrefour'],
  dia_es: ['dia', 'maxi dia'],
  lidl_es: ['lidl'],
  
  // Italy
  esselunga: ['esselunga'],
  coop_it: ['coop', 'e.coop'],
  conad: ['conad'],
  carrefour_it: ['carrefour'],
  eurospin: ['eurospin'],
  lidl_it: ['lidl'],
  
  // France
  carrefour_fr: ['carrefour'],
  leclerc: ['leclerc', 'e.leclerc'],
  intermarche: ['intermarché', 'intermarche'],
  auchan_fr: ['auchan'],
  monoprix: ['monoprix'],
  lidl_fr: ['lidl'],
  
  // Lithuania
  maxima: ['maxima', 'barbora'],
  iki: ['iki'],
  rimi_lt: ['rimi'],
  norfa: ['norfa'],
  lidl_lt: ['lidl'],
  
  // Russia
  pyaterochka: ['пятёрочка', 'пятерочка', '5ка'],
  perekrestok: ['перекрёсток', 'перекресток'],
  magnit: ['магнит'],
  lenta: ['лента'],
};

/**
 * Detect store from receipt text (best-effort)
 */
export function detectStoreFromText(text: string): string | null {
  const lowerText = text.toLowerCase();
  
  for (const [storeId, keywords] of Object.entries(STORE_KEYWORDS)) {
    for (const keyword of keywords) {
      if (lowerText.includes(keyword)) {
        // Verify store exists in our directory
        if (getStoreById(storeId)) {
          return storeId;
        }
      }
    }
  }
  
  return null;
}

// ============================================================
// DATABASE FUNCTIONS
// ============================================================

/**
 * Record a product seen at a store (from receipt or scan)
 */
export async function recordStoreProduct(
  storeId: string,
  barcode: string,
  source: 'receipt' | 'scan' = 'receipt'
): Promise<void> {
  const now = new Date().toISOString();
  
  // Upsert: increment occurrences if exists, else insert
  const { data: existing } = await supabase
    .from('store_products')
    .select('occurrences')
    .eq('store_id', storeId)
    .eq('barcode', barcode)
    .maybeSingle();
  
  if (existing) {
    await supabase
      .from('store_products')
      .update({
        last_seen_at: now,
        occurrences: existing.occurrences + 1,
      })
      .eq('store_id', storeId)
      .eq('barcode', barcode);
  } else {
    await supabase
      .from('store_products')
      .insert({
        store_id: storeId,
        barcode,
        first_seen_at: now,
        last_seen_at: now,
        source,
        occurrences: 1,
      });
  }
}

/**
 * Record multiple products from a receipt
 */
export async function recordReceiptProducts(
  storeId: string,
  barcodes: string[]
): Promise<number> {
  let recorded = 0;
  
  for (const barcode of barcodes) {
    if (barcode && barcode.length >= 8) {
      try {
        await recordStoreProduct(storeId, barcode, 'receipt');
        recorded++;
      } catch (err) {
        console.warn('[StorePack] Failed to record product:', barcode, err);
      }
    }
  }
  
  return recorded;
}

/**
 * Get store products with optional enrichment from OFF
 */
export async function getStoreProducts(
  storeId: string,
  language: string,
  limit: number = 100,
  offset: number = 0,
  enrichFromOFF: boolean = true
): Promise<StoreProductEnriched[]> {
  const { data, error } = await supabase
    .from('store_products')
    .select('*')
    .eq('store_id', storeId)
    .order('occurrences', { ascending: false })
    .order('last_seen_at', { ascending: false })
    .range(offset, offset + limit - 1);
  
  if (error) {
    console.error('[StorePack] Get products failed:', error.message);
    return [];
  }
  
  const products: StoreProductEnriched[] = data || [];
  
  if (enrichFromOFF) {
    // Enrich with OFF data (in parallel, max 10 at a time)
    const enrichedProducts: StoreProductEnriched[] = [];
    
    for (let i = 0; i < products.length; i += 10) {
      const batch = products.slice(i, i + 10);
      const enrichedBatch = await Promise.all(
        batch.map(async (sp) => {
          const offProduct = await fetchOFFProductByBarcode(sp.barcode, language);
          return { ...sp, product: offProduct || undefined };
        })
      );
      enrichedProducts.push(...enrichedBatch);
    }
    
    return enrichedProducts;
  }
  
  return products;
}

/**
 * Get store products as NormalizedProduct array (for catalog API)
 */
export async function getStorePackProducts(
  storeId: string,
  language: string,
  limit: number = 100,
  offset: number = 0
): Promise<NormalizedProduct[]> {
  const storeProducts = await getStoreProducts(storeId, language, limit, offset, true);
  
  return storeProducts
    .filter(sp => sp.product !== undefined)
    .map(sp => sp.product!);
}

/**
 * Get store product count
 */
export async function getStoreProductCount(storeId: string): Promise<number> {
  const { count, error } = await supabase
    .from('store_products')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', storeId);
  
  if (error) {
    console.error('[StorePack] Count failed:', error.message);
    return 0;
  }
  
  return count || 0;
}

/**
 * Get popular products across all stores in a country
 */
export async function getPopularProductsByCountry(
  countryCode: string,
  language: string,
  limit: number = 50
): Promise<NormalizedProduct[]> {
  // Get all stores for the country from store_products
  // Note: This requires joining with stores table or filtering in-memory
  const { data: stores } = await supabase
    .from('stores')
    .select('store_id')
    .eq('country_code', countryCode);
  
  if (!stores || stores.length === 0) return [];
  
  const storeIds = stores.map(s => s.store_id);
  
  // Get top products across these stores
  const { data: topProducts } = await supabase
    .from('store_products')
    .select('barcode, occurrences')
    .in('store_id', storeIds)
    .order('occurrences', { ascending: false })
    .limit(limit);
  
  if (!topProducts || topProducts.length === 0) return [];
  
  // Aggregate by barcode (sum occurrences)
  const barcodeMap = new Map<string, number>();
  for (const p of topProducts) {
    barcodeMap.set(p.barcode, (barcodeMap.get(p.barcode) || 0) + p.occurrences);
  }
  
  // Sort by total occurrences
  const sortedBarcodes = [...barcodeMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([barcode]) => barcode);
  
  // Enrich with OFF
  const products: NormalizedProduct[] = [];
  for (const barcode of sortedBarcodes) {
    const product = await fetchOFFProductByBarcode(barcode, language);
    if (product) {
      products.push(product);
    }
  }
  
  return products;
}

// ============================================================
// STORES TABLE HELPERS
// ============================================================

/**
 * Sync store directory to database
 */
export async function syncStoresToDatabase(): Promise<number> {
  const { STORE_DIRECTORY } = await import('../../config/storeDirectory.js');
  
  const rows = STORE_DIRECTORY.map(store => ({
    store_id: store.store_id,
    name: store.name,
    country_code: store.country_code,
    language_group: store.language_group,
    website_url: store.website_url,
    catalog_url: store.catalog_url,
    catalog_type: store.catalog_type,
    notes: store.notes,
    updated_at: new Date().toISOString(),
  }));
  
  const { error } = await supabase
    .from('stores')
    .upsert(rows, { onConflict: 'store_id' });
  
  if (error) {
    console.error('[StorePack] Sync stores failed:', error.message);
    return 0;
  }
  
  console.log(`[StorePack] Synced ${rows.length} stores to database`);
  return rows.length;
}

/**
 * Get stores from database (with optional filtering)
 */
export async function getStoresFromDB(options?: {
  countryCode?: string;
  languageGroup?: string;
}): Promise<StoreEntry[]> {
  let query = supabase.from('stores').select('*');
  
  if (options?.countryCode) {
    query = query.eq('country_code', options.countryCode);
  }
  
  if (options?.languageGroup) {
    query = query.eq('language_group', options.languageGroup);
  }
  
  const { data, error } = await query.order('name');
  
  if (error) {
    console.error('[StorePack] Get stores failed:', error.message);
    return [];
  }
  
  return data || [];
}

/**
 * Get store info from database
 */
export async function getStoreInfoFromDB(storeId: string): Promise<StoreEntry | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('store_id', storeId)
    .maybeSingle();
  
  if (error || !data) {
    return null;
  }
  
  return data;
}

