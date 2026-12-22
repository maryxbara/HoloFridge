/**
 * Rate Limiter Middleware
 * Production-ready sliding window limiter with Redis + in-memory fallback
 */

import type { Request, Response, NextFunction } from 'express';
import { getRedisClient } from '../config/redis.js';

export type Store = {
  incr: (key: string, ttlSec: number) => Promise<number>;
};

/**
 * In-memory store for development/single-instance or when Redis is unavailable.
 * Uses sliding window with automatic cleanup.
 */
class MemoryStore implements Store {
  private buckets = new Map<string, { count: number; expiresAt: number }>();
  
  async incr(key: string, ttlSec: number): Promise<number> {
    const now = Date.now();
    
    if (Math.random() < 0.01) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.expiresAt < now) {
          this.buckets.delete(k);
        }
      }
    }
    
    const rec = this.buckets.get(key);
    if (!rec || rec.expiresAt < now) {
      const expiresAt = now + ttlSec * 1000;
      this.buckets.set(key, { count: 1, expiresAt });
      return 1;
    }
    rec.count += 1;
    return rec.count;
  }
}

/**
 * Redis store that uses the shared Redis client.
 * Automatically falls back to the MemoryStore on errors.
 */
class RedisStore implements Store {
  private fallback = new MemoryStore();

  async incr(key: string, ttlSec: number): Promise<number> {
    const redis = getRedisClient();
    if (!redis) return this.fallback.incr(key, ttlSec);

    try {
      // Pipeline INCR + EXPIRE NX in a single round-trip.
      // EXPIRE with NX only sets the TTL when the key has no existing TTL
      // (i.e. on first increment of a new bucket). This collapses what was
      // previously up to 3 round-trips (INCR, TTL, EXPIRE) into 1.
      const results = await redis
        .multi()
        .incr(key)
        .expire(key, ttlSec, 'NX')
        .exec();

      const newVal = Array.isArray(results)
        ? Number(results[0])
        : Number(results?.[0]?.[1] ?? results?.[0]);

      if (!Number.isFinite(newVal)) {
        // Should not happen, but guard against client-shape changes.
        return this.fallback.incr(key, ttlSec);
      }
      return newVal;
    } catch {
      return this.fallback.incr(key, ttlSec);
    }
  }
}

/**
 * Creates a store that prefers Redis when available, falling back to memory.
 */
export function createAutoStore(): Store {
  return new RedisStore();
}

// `/api/meal-plans/generate` only: the rest of that router is plan CRUD that
// costs nothing per call, and the prefix is matched with startsWith.
const AI_PREFIXES = [
  '/api/recipes',
  '/api/chat',
  '/api/holo',
  '/api/voice',
  '/api/ocr',
  '/api/scan',
  '/api/meal-plans/generate',
];
// Read-only, cached DB endpoints that live under an AI prefix but cost us
// nothing per call (no model usage). They must NOT inherit the strict AI
// limit, otherwise guests sharing a mobile carrier IP throttle each other
// while browsing. These get the general (higher) limit instead.
const READ_ONLY_PREFIXES = ['/api/recipes/library'];

function isAiPath(fullPath: string): boolean {
  if (READ_ONLY_PREFIXES.some(p => fullPath.startsWith(p))) return false;
  return AI_PREFIXES.some(p => fullPath.startsWith(p));
}

export interface RateLimitOptions {
  windowSec: number;      // e.g., 60 for 1 minute window
  max: number;            // e.g., 60 requests per window
  /** Limit for AI paths. Defaults to min(max, 30). */
  aiMax?: number;
  /** Count AI paths only and let every other path through untouched. */
  aiPathsOnly?: boolean;
  key?: (req: Request) => string; // Function to extract rate limit key
  headerPrefix?: string;  // Header prefix for rate limit info
  store?: Store;          // Storage backend (memory or Redis)
  skipPaths?: string[];   // Paths to skip rate limiting
}

/**
 * Rate limiter middleware factory.
 * Applies to ALL routes by default (not just AI endpoints).
 * Uses Redis when available, in-memory otherwise.
 */
export function rateLimiter(opts: RateLimitOptions) {
  const {
    windowSec,
    max,
    aiMax = Math.min(max, 30),
    aiPathsOnly = false,
    store = createAutoStore(),
    key = (req) => {
      // SECURITY: never key on client-supplied headers (x-user-id,
      // x-forwarded-for) — a caller can rotate them to bypass the limit.
      // Trust only the authenticated user id, then req.ip (which Express
      // derives from the proxy chain only when `trust proxy` is enabled).
      return (req as any).user?.id || req.ip || 'unknown';
    },
    headerPrefix = 'X-RateLimit',
    skipPaths = [],
  } = opts;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Inside a router `req.path` is relative to the mount; the prefixes are absolute.
      const fullPath = req.baseUrl + req.path;
      if (skipPaths.some(path => fullPath.startsWith(path))) {
        return next();
      }

      const isAIEndpoint = isAiPath(fullPath);
      if (aiPathsOnly && !isAIEndpoint) {
        return next();
      }
      const effectiveMax = isAIEndpoint ? aiMax : max;

      const userKey = key(req);
      const tier = aiPathsOnly ? 'ai-user' : isAIEndpoint ? 'ai' : 'general';
      const windowKey = Math.floor(Date.now() / (windowSec * 1000));
      const bucketKey = `rl:${tier}:${userKey}:${windowKey}`;

      const count = await store.incr(bucketKey, windowSec);

      res.setHeader(`${headerPrefix}-Limit`, String(effectiveMax));
      res.setHeader(`${headerPrefix}-Remaining`, String(Math.max(0, effectiveMax - count)));
      res.setHeader(`${headerPrefix}-Reset`, String(windowSec));

      if (count > effectiveMax) {
        res.setHeader('Retry-After', String(windowSec));

        return res.status(429).json({
          success: false,
          error: 'rate_limit_exceeded',
          message: `Too many requests. Please try again in ${windowSec} seconds.`,
          retryAfter: windowSec,
        });
      }

      return next();
    } catch (err) {
      return next();
    }
  };
}

const AI_COUNTED = Symbol('aiRateLimitCounted');
let aiUserLimiter: ReturnType<typeof rateLimiter> | undefined;

/**
 * The AI-path limit per signed-in user. Mount it after `authMiddleware` on AI
 * routes: the global limiter runs before auth, sees only the IP, and would make
 * everyone behind one carrier NAT share a single AI allowance.
 *
 * Several routers share `/api/recipes`, so a request is counted at most once.
 * Built on first use, because `RATE_LIMIT_PER_MIN` comes from dotenv, which
 * loads after this module is imported.
 */
export function aiRateLimit(req: Request, res: Response, next: NextFunction) {
  if ((req as any)[AI_COUNTED]) return next();
  (req as any)[AI_COUNTED] = true;
  aiUserLimiter ??= rateLimiter({
    windowSec: 60,
    max: Number(process.env.RATE_LIMIT_PER_MIN ?? 120),
    aiPathsOnly: true,
  });
  return aiUserLimiter(req, res, next);
}

/**
 * Per-provider budget tracker
 * Tracks token usage per AI provider to prevent quota exhaustion
 */
export class ProviderBudgetTracker {
  private usage = new Map<string, { tokens: number; resetAt: number }>();
  
  constructor(private budgets: Record<string, number>) {}
  
  canUseProvider(provider: string): boolean {
    const budget = this.budgets[provider];
    if (!budget) return true; // No budget = unlimited
    
    const now = Date.now();
    const usage = this.usage.get(provider);
    
    // Reset daily
    if (!usage || usage.resetAt < now) {
      return true;
    }
    
    return usage.tokens < budget;
  }
  
  recordUsage(provider: string, tokens: number): void {
    const now = Date.now();
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const resetAt = tomorrow.getTime();
    
    const usage = this.usage.get(provider);
    if (!usage || usage.resetAt < now) {
      this.usage.set(provider, { tokens, resetAt });
    } else {
      usage.tokens += tokens;
    }
  }
  
  getUsage(provider: string): { used: number; limit: number; remaining: number } {
    const budget = this.budgets[provider] || Infinity;
    const usage = this.usage.get(provider);
    const used = usage && usage.resetAt > Date.now() ? usage.tokens : 0;
    
    return {
      used,
      limit: budget,
      remaining: Math.max(0, budget - used),
    };
  }
}

