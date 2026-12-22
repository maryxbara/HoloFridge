/**
 * Product Cache Service
 * Two-tier caching: In-memory LRU cache + Database persistence
 * Reduces API calls to Open Food Facts and enables offline lookups
 */

import { supabase } from '../config/supabase.js';
import type { ProductData } from './openFoodFactsService.js';
import { logger } from '../utils/logger.js';

/**
 * Simple LRU (Least Recently Used) Cache implementation
 */
class LRUCache<K, V> {
  private capacity: number;
  private cache: Map<K, V>;
  private order: K[];

  constructor(capacity: number) {
    this.capacity = capacity;
    this.cache = new Map();
    this.order = [];
  }

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.order = this.order.filter(k => k !== key);
      this.order.push(key);
    }
    return value;
  }

  set(key: K, value: V): void {
    // If key exists, remove it from order
    if (this.cache.has(key)) {
      this.order = this.order.filter(k => k !== key);
    }
    // If at capacity, remove least recently used
    else if (this.cache.size >= this.capacity) {
      const lru = this.order.shift();
      if (lru !== undefined) {
        this.cache.delete(lru);
      }
    }

    // Add new entry
    this.cache.set(key, value);
    this.order.push(key);
  }

  has(key: K): boolean {
    return this.cache.has(key);
  }

  clear(): void {
    this.cache.clear();
    this.order = [];
  }

  size(): number {
    return this.cache.size;
  }
}

// In-memory LRU cache (200 items)
const memoryCache = new LRUCache<string, ProductData>(200);

/**
 * Get product from cache (memory first, then database)
 */
export async function getCachedProduct(barcode: string): Promise<ProductData | null> {
  // Check memory cache first (fastest)
  const memoryHit = memoryCache.get(barcode);
  if (memoryHit) {
    logger.debug({ barcode, cacheType: 'memory' }, 'Memory cache hit');
    return memoryHit;
  }

  // Check database cache (persistent)
  try {
    const { data, error } = await supabase
      .from('product_cache')
      .select('product_data')
      .eq('barcode', barcode)
      .single();

    if (error) {
      if (error.code !== 'PGRST116') { // PGRST116 = no rows returned
        logger.error({ barcode, error: error.message, code: error.code }, 'Database cache error');
      }
      return null;
    }

    if (data && data.product_data) {
      const productData = data.product_data as ProductData;
      logger.debug({ barcode, cacheType: 'database' }, 'Database cache hit');
      
      // Update last_accessed_at in background (don't await)
      updateCacheAccess(barcode).catch(err => 
        logger.warn({ barcode, error: err.message }, 'Failed to update cache access time')
      );
      
      // Store in memory cache for faster future access
      memoryCache.set(barcode, productData);
      
      return productData;
    }
  } catch (error: any) {
    logger.error({ barcode, error: error?.message }, 'Error reading from database cache');
  }

  logger.debug({ barcode }, 'Cache miss');
  return null;
}

/**
 * Store product in cache (both memory and database)
 */
export async function cacheProduct(barcode: string, productData: ProductData): Promise<void> {
  // Store in memory cache (synchronous)
  memoryCache.set(barcode, productData);
  logger.debug({ barcode, cacheType: 'memory' }, 'Stored in memory cache');

  // Store in database cache (asynchronous, don't block)
  try {
    const { error } = await supabase
      .from('product_cache')
      .upsert({
        barcode,
        product_data: productData,
        created_at: new Date().toISOString(),
        last_accessed_at: new Date().toISOString(),
        access_count: 1,
      }, {
        onConflict: 'barcode',
      });

    if (error) {
      logger.error({ barcode, error: error.message }, 'Failed to store in database cache');
    } else {
      logger.debug({ barcode, cacheType: 'database' }, 'Stored in database cache');
    }
  } catch (error: any) {
    logger.error({ barcode, error: error?.message }, 'Error storing in database cache');
  }
}

/**
 * Update cache access timestamp (for LRU tracking in database)
 */
async function updateCacheAccess(barcode: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('product_cache')
      .update({
        last_accessed_at: new Date().toISOString(),
      })
      .eq('barcode', barcode);

    if (error) {
      logger.warn({ barcode, error: error.message }, 'Failed to update cache access time');
    }
  } catch (error: any) {
    logger.warn({ barcode, error: error?.message }, 'Error updating cache access time');
  }
}

/**
 * Clear old cache entries from database (cleanup)
 * Remove entries not accessed in the last 90 days
 */
export async function cleanupOldCacheEntries(): Promise<number> {
  try {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const { data, error } = await supabase
      .from('product_cache')
      .delete()
      .lt('last_accessed_at', ninetyDaysAgo.toISOString())
      .select('barcode');

    if (error) {
      logger.error({ error: error.message }, 'Failed to cleanup old cache entries');
      return 0;
    }

    const deletedCount = data?.length || 0;
    if (deletedCount > 0) {
      logger.info({ deletedCount }, 'Cleaned up old cache entries');
    }

    return deletedCount;
  } catch (error) {
    console.error('[Cache] Error during cleanup:', error);
    return 0;
  }
}

/**
 * Get cache statistics
 */
export async function getCacheStats(): Promise<{
  memorySize: number;
  databaseSize: number;
}> {
  const memorySize = memoryCache.size();

  let databaseSize = 0;
  try {
    const { count, error } = await supabase
      .from('product_cache')
      .select('*', { count: 'exact', head: true });

    if (!error && count !== null) {
      databaseSize = count;
    }
  } catch (error: any) {
    logger.error({ error: error?.message }, 'Error getting database cache size');
  }

  return { memorySize, databaseSize };
}

/**
 * Clear memory cache (useful for testing or memory management)
 */
export function clearMemoryCache(): void {
  memoryCache.clear();
  logger.info({}, 'Memory cache cleared');
}

/**
 * Prefetch products into cache (useful for common items)
 */
export async function prefetchProducts(barcodes: string[]): Promise<void> {
  logger.debug({ count: barcodes.length }, 'Prefetching products');
  
  try {
    const { data, error } = await supabase
      .from('product_cache')
      .select('barcode, product_data')
      .in('barcode', barcodes);

    if (error) {
      logger.error({ error: error.message, count: barcodes.length }, 'Prefetch error');
      return;
    }

    if (data) {
      for (const item of data) {
        if (item.product_data) {
          memoryCache.set(item.barcode, item.product_data as ProductData);
        }
      }
      logger.info({ prefetched: data.length, requested: barcodes.length }, 'Prefetched products into memory');
    }
  } catch (error: any) {
    logger.error({ error: error?.message, count: barcodes.length }, 'Prefetch error');
  }
}
