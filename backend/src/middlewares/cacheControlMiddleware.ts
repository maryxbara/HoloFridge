/**
 * Cache-Control Middleware
 * Sets appropriate cache headers for different route types so CDN/proxies
 * can cache public read-heavy endpoints while never caching mutations.
 */

import type { Request, Response, NextFunction } from 'express';

const READ_CACHE_ROUTES: Array<{ prefix: string; maxAge: number }> = [
  { prefix: '/api/catalog', maxAge: 300 },
  { prefix: '/api/config', maxAge: 600 },
  { prefix: '/api/recipe-photos', maxAge: 3600 },
];

export function cacheControlMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'no-store');
    return next();
  }

  for (const route of READ_CACHE_ROUTES) {
    if (req.path.startsWith(route.prefix)) {
      res.setHeader('Cache-Control', `public, max-age=${route.maxAge}, s-maxage=${route.maxAge}, stale-while-revalidate=60`);
      res.setHeader('Vary', 'Authorization, Accept-Language');
      return next();
    }
  }

  res.setHeader('Cache-Control', 'private, no-cache');
  next();
}
