/**
 * Cache Version Middleware
 * Adds cache version headers to responses for cache invalidation
 */

import { Request, Response, NextFunction } from 'express';

// Global cache version (increments on mutations)
let globalCacheVersion = Date.now();

/**
 * Get current cache version
 */
export function getCacheVersion(): number {
  return globalCacheVersion;
}

/**
 * Invalidate cache by incrementing version
 */
export function invalidateGlobalCache(): void {
  globalCacheVersion = Date.now();
}

/**
 * Middleware to add cache version header to responses
 */
export function cacheVersionMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // Add cache version header to all responses
  res.setHeader('X-Cache-Version', globalCacheVersion.toString());
  next();
}
