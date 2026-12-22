/**
 * Cache Invalidation Utility
 * Provides centralized cache invalidation across different cache layers
 */

import { logger } from './logger.js';

/**
 * Cache invalidation patterns
 * Used to match and invalidate related cache entries
 */
export type CachePattern = 
  | 'inventory' 
  | 'shopping' 
  | 'recipes' 
  | 'user' 
  | 'chat' 
  | 'all';

/**
 * Cache invalidation registry
 * Stores cache invalidation callbacks for different patterns
 */
const invalidationCallbacks: Map<CachePattern, Set<() => void>> = new Map();

/**
 * Register a cache invalidation callback
 */
export function registerCacheInvalidation(
  pattern: CachePattern,
  callback: () => void
): () => void {
  if (!invalidationCallbacks.has(pattern)) {
    invalidationCallbacks.set(pattern, new Set());
  }
  invalidationCallbacks.get(pattern)!.add(callback);

  // Return unregister function
  return () => {
    invalidationCallbacks.get(pattern)?.delete(callback);
  };
}

/**
 * Invalidate cache entries matching a pattern
 */
export function invalidateCache(pattern: CachePattern): void {
  logger.debug({ pattern }, 'Invalidating cache');

  // Invalidate specific pattern
  if (pattern !== 'all') {
    const callbacks = invalidationCallbacks.get(pattern);
    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback();
        } catch (error: any) {
          logger.error({ pattern, error: error?.message }, 'Error during cache invalidation');
        }
      });
    }
  } else {
    // Invalidate all patterns
    invalidationCallbacks.forEach((callbacks) => {
      callbacks.forEach(callback => {
        try {
          callback();
        } catch (error: any) {
          logger.error({ error: error?.message }, 'Error during cache invalidation');
        }
      });
    });
  }
}

/**
 * Generate cache version based on timestamp
 * This can be used to version cache entries
 */
export function getCacheVersion(): number {
  return Date.now();
}

/**
 * Check if cache entry is stale based on version
 */
export function isCacheStale(entryVersion: number, currentVersion: number): boolean {
  return entryVersion < currentVersion;
}
