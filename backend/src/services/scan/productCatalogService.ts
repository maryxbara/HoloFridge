/**
 * Product Catalog Service for Exact 1:1 Barcode Matching
 * 
 * Provides exact barcode → product lookup with:
 * - Amount (value + unit)
 * - Price
 * - Location (section)
 * - Category
 * - Nutrition per 100g
 * 
 * Learning system:
 * - When users add products, data is stored in catalog
 * - Future scans of same barcode return exact match
 * - User overrides supported for personal preferences
 */

import { supabase } from '../../config/supabase.js';
import type { Location, Category, UiUnit } from '../../types/addItemSchemas.js';

// ============================================================
// TYPES
// ============================================================

export interface CatalogProduct {
  barcode: string;
  name: string;
  brand: string | null;
  amount_value: number;
  amount_unit: UiUnit;
  location: Location;
  category: Category;
  price: number | null;
  currency: string;
  calories_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  confidence: number;
  source: 'user_scan' | 'openfoodfacts' | 'manual' | 'receipt';
  has_user_override?: boolean;
}

export interface CatalogUpsertData {
  barcode: string;
  name: string;
  brand?: string | null;
  amount_value: number;
  amount_unit: UiUnit;
  location: Location;
  category: Category;
  price?: number | null;
  currency?: string;
  calories_per_100g?: number | null;
  protein_per_100g?: number | null;
  fat_per_100g?: number | null;
  carbs_per_100g?: number | null;
  source?: 'user_scan' | 'openfoodfacts' | 'manual' | 'receipt';
  confidence?: number;
}

// ============================================================
// LOOKUP FUNCTIONS
// ============================================================

/**
 * Get product from catalog by barcode
 * Returns exact 1:1 match with amount, price, location, category
 * 
 * @param barcode - Product barcode
 * @param userId - Optional user ID for applying user overrides
 * @returns CatalogProduct or null if not found
 */
export async function getProductByBarcode(
  barcode: string,
  userId?: string | null
): Promise<CatalogProduct | null> {
  try {
    // Use the database function if user overrides are needed
    if (userId) {
      const { data, error } = await supabase
        .rpc('get_product_by_barcode', {
          p_barcode: barcode,
          p_user_id: userId,
        });
      
      if (error) {
        console.warn('[ProductCatalog] RPC error:', error);
        // Fall back to direct query
      } else if (data && data.length > 0) {
        const row = data[0];
        return {
          barcode: row.barcode,
          name: row.name,
          brand: row.brand,
          amount_value: Number(row.amount_value) || 1,
          amount_unit: (row.amount_unit as UiUnit) || 'pcs',
          location: row.location as Location,
          category: row.category as Category,
          price: row.price ? Number(row.price) : null,
          currency: row.currency || 'USD',
          calories_per_100g: row.calories_per_100g ? Number(row.calories_per_100g) : null,
          protein_per_100g: row.protein_per_100g ? Number(row.protein_per_100g) : null,
          fat_per_100g: row.fat_per_100g ? Number(row.fat_per_100g) : null,
          carbs_per_100g: row.carbs_per_100g ? Number(row.carbs_per_100g) : null,
          confidence: Number(row.confidence) || 1.0,
          source: row.source as CatalogProduct['source'],
          has_user_override: row.has_user_override,
        };
      }
    }
    
    // Direct query without user overrides
    const { data, error } = await supabase
      .from('product_catalog')
      .select('*')
      .eq('barcode', barcode)
      .maybeSingle();
    
    if (error) {
      console.error('[ProductCatalog] Query error:', error);
      return null;
    }
    
    if (!data) {
      return null;
    }
    
    // Update scan count and last_scanned_at (fire and forget)
    incrementScanCount(barcode).catch(() => {});
    
    return {
      barcode: data.barcode,
      name: data.name,
      brand: data.brand,
      amount_value: Number(data.amount_value) || 1,
      amount_unit: (data.amount_unit as UiUnit) || 'pcs',
      location: data.location as Location,
      category: data.category as Category,
      price: data.price ? Number(data.price) : null,
      currency: data.currency || 'USD',
      calories_per_100g: data.calories_per_100g ? Number(data.calories_per_100g) : null,
      protein_per_100g: data.protein_per_100g ? Number(data.protein_per_100g) : null,
      fat_per_100g: data.fat_per_100g ? Number(data.fat_per_100g) : null,
      carbs_per_100g: data.carbs_per_100g ? Number(data.carbs_per_100g) : null,
      confidence: Number(data.confidence) || 1.0,
      source: data.source as CatalogProduct['source'],
    };
  } catch (err) {
    console.error('[ProductCatalog] getProductByBarcode failed:', err);
    return null;
  }
}

/**
 * Check if a product exists in the catalog
 */
export async function existsInCatalog(barcode: string): Promise<boolean> {
  try {
    const { count, error } = await supabase
      .from('product_catalog')
      .select('*', { count: 'exact', head: true })
      .eq('barcode', barcode);
    
    if (error) {
      console.error('[ProductCatalog] existsInCatalog error:', error);
      return false;
    }
    
    return (count ?? 0) > 0;
  } catch (err) {
    console.error('[ProductCatalog] existsInCatalog failed:', err);
    return false;
  }
}

// ============================================================
// LEARNING FUNCTIONS (Upsert to catalog)
// ============================================================

/**
 * Save or update product in catalog
 * Called when users successfully add items to inventory
 * 
 * This enables future exact 1:1 matching for the same barcode
 */
export async function upsertProduct(data: CatalogUpsertData): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('product_catalog')
      .upsert({
        barcode: data.barcode,
        name: data.name,
        brand: data.brand || null,
        amount_value: data.amount_value,
        amount_unit: data.amount_unit,
        location: data.location,
        category: data.category,
        price: data.price || null,
        currency: data.currency || 'USD',
        calories_per_100g: data.calories_per_100g ?? null,
        protein_per_100g: data.protein_per_100g ?? null,
        fat_per_100g: data.fat_per_100g ?? null,
        carbs_per_100g: data.carbs_per_100g ?? null,
        source: data.source || 'user_scan',
        confidence: data.confidence ?? 1.0,
        scan_count: 1,
        last_scanned_at: new Date().toISOString(),
      }, {
        onConflict: 'barcode',
        ignoreDuplicates: false,
      });
    
    if (error) {
      console.error('[ProductCatalog] upsertProduct error:', error);
      return false;
    }
    
    console.log(`[ProductCatalog] ✅ Saved product to catalog: ${data.barcode} → ${data.name}`);
    return true;
  } catch (err) {
    console.error('[ProductCatalog] upsertProduct failed:', err);
    return false;
  }
}

/**
 * Increment scan count for a product
 * Called when product is looked up successfully
 */
async function incrementScanCount(barcode: string): Promise<void> {
  try {
    // Use raw SQL for increment
    const { error } = await supabase.rpc('increment_scan_count', { p_barcode: barcode });
    
    if (error) {
      // Fallback: simple update without increment
      await supabase
        .from('product_catalog')
        .update({ last_scanned_at: new Date().toISOString() })
        .eq('barcode', barcode);
    }
  } catch (err) {
    // Silently fail - this is non-critical
  }
}

/**
 * Learn from Open Food Facts data and save to catalog
 * Called after successful OFF lookup
 */
export async function learnFromOpenFoodFacts(
  barcode: string,
  offData: {
    name: string;
    brand?: string;
    quantity?: string;
    location: Location;
    category: Category;
    calories_per_100g?: number;
    protein_per_100g?: number;
    fat_per_100g?: number;
    carbs_per_100g?: number;
  },
  amount: { value: number; unit: UiUnit }
): Promise<boolean> {
  return upsertProduct({
    barcode,
    name: offData.name,
    brand: offData.brand,
    amount_value: amount.value,
    amount_unit: amount.unit,
    location: offData.location,
    category: offData.category,
    calories_per_100g: offData.calories_per_100g,
    protein_per_100g: offData.protein_per_100g,
    fat_per_100g: offData.fat_per_100g,
    carbs_per_100g: offData.carbs_per_100g,
    source: 'openfoodfacts',
    confidence: 0.85, // Slightly lower confidence for auto-learned
  });
}

// ============================================================
// USER OVERRIDE FUNCTIONS
// ============================================================

/**
 * Save user override for a product
 * Allows users to customize catalog defaults for their preferences
 */
export async function saveUserOverride(
  userId: string,
  barcode: string,
  overrides: {
    name?: string;
    location?: Location;
    category?: Category;
    price?: number;
  }
): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('user_product_overrides')
      .upsert({
        user_id: userId,
        barcode,
        name_override: overrides.name || null,
        location_override: overrides.location || null,
        category_override: overrides.category || null,
        price_override: overrides.price || null,
      }, {
        onConflict: 'user_id,barcode',
      });
    
    if (error) {
      console.error('[ProductCatalog] saveUserOverride error:', error);
      return false;
    }
    
    return true;
  } catch (err) {
    console.error('[ProductCatalog] saveUserOverride failed:', err);
    return false;
  }
}

/**
 * Delete user override for a product
 */
export async function deleteUserOverride(userId: string, barcode: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('user_product_overrides')
      .delete()
      .eq('user_id', userId)
      .eq('barcode', barcode);
    
    if (error) {
      console.error('[ProductCatalog] deleteUserOverride error:', error);
      return false;
    }
    
    return true;
  } catch (err) {
    console.error('[ProductCatalog] deleteUserOverride failed:', err);
    return false;
  }
}

// ============================================================
// BATCH OPERATIONS
// ============================================================

/**
 * Get multiple products by barcodes
 */
export async function getProductsByBarcodes(
  barcodes: string[]
): Promise<Map<string, CatalogProduct>> {
  const result = new Map<string, CatalogProduct>();
  
  if (barcodes.length === 0) return result;
  
  try {
    const { data, error } = await supabase
      .from('product_catalog')
      .select('*')
      .in('barcode', barcodes);
    
    if (error) {
      console.error('[ProductCatalog] getProductsByBarcodes error:', error);
      return result;
    }
    
    for (const row of data || []) {
      result.set(row.barcode, {
        barcode: row.barcode,
        name: row.name,
        brand: row.brand,
        amount_value: Number(row.amount_value) || 1,
        amount_unit: (row.amount_unit as UiUnit) || 'pcs',
        location: row.location as Location,
        category: row.category as Category,
        price: row.price ? Number(row.price) : null,
        currency: row.currency || 'USD',
        calories_per_100g: row.calories_per_100g ? Number(row.calories_per_100g) : null,
        protein_per_100g: row.protein_per_100g ? Number(row.protein_per_100g) : null,
        fat_per_100g: row.fat_per_100g ? Number(row.fat_per_100g) : null,
        carbs_per_100g: row.carbs_per_100g ? Number(row.carbs_per_100g) : null,
        confidence: Number(row.confidence) || 1.0,
        source: row.source as CatalogProduct['source'],
      });
    }
    
    return result;
  } catch (err) {
    console.error('[ProductCatalog] getProductsByBarcodes failed:', err);
    return result;
  }
}

/**
 * Bulk upsert products (for import/sync operations)
 */
export async function bulkUpsertProducts(products: CatalogUpsertData[]): Promise<number> {
  if (products.length === 0) return 0;
  
  try {
    const rows = products.map(p => ({
      barcode: p.barcode,
      name: p.name,
      brand: p.brand || null,
      amount_value: p.amount_value,
      amount_unit: p.amount_unit,
      location: p.location,
      category: p.category,
      price: p.price || null,
      currency: p.currency || 'USD',
      calories_per_100g: p.calories_per_100g ?? null,
      protein_per_100g: p.protein_per_100g ?? null,
      fat_per_100g: p.fat_per_100g ?? null,
      carbs_per_100g: p.carbs_per_100g ?? null,
      source: p.source || 'user_scan',
      confidence: p.confidence ?? 1.0,
      scan_count: 1,
      last_scanned_at: new Date().toISOString(),
    }));
    
    const { error } = await supabase
      .from('product_catalog')
      .upsert(rows, { onConflict: 'barcode', ignoreDuplicates: false });
    
    if (error) {
      console.error('[ProductCatalog] bulkUpsertProducts error:', error);
      return 0;
    }
    
    return products.length;
  } catch (err) {
    console.error('[ProductCatalog] bulkUpsertProducts failed:', err);
    return 0;
  }
}

