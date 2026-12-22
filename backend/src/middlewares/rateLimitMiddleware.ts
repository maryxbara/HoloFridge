/**
 * Rate Limit Middleware
 * Enforces message rate limits to prevent abuse.
 * Uses the shared Redis client from config/redis.ts.
 */

import { Response, NextFunction } from 'express';
import type { AuthRequest } from './authMiddleware.js';
import { getRedisClient, isRedisAvailable } from '../config/redis.js';
import { logger } from '../utils/logger.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
  lastRequest: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();

const RATE_LIMIT_PER_MINUTE = 30;
const RATE_LIMIT_PER_HOUR = 100;
const RATE_LIMIT_PER_DAY = 500;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Clean up expired entries periodically
 */
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now > entry.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}, 5 * MINUTE_MS); // Clean up every 5 minutes

/**
 * Get rate limit key for user
 */
function getRateLimitKey(userId: string, window: 'minute' | 'hour' | 'day'): string {
  return `${userId}:${window}`;
}

/**
 * Check and update rate limit (Redis or in-memory)
 */
async function checkRateLimit(
  userId: string,
  window: 'minute' | 'hour' | 'day',
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
  const key = getRateLimitKey(userId, window);
  const now = Date.now();
  
  const redis = getRedisClient();
  if (redis) {
    try {
      const data = await redis.get(key);
      let entry: RateLimitEntry | null = data ? JSON.parse(data) : null;

      if (!entry || now > entry.resetAt) {
        entry = {
          count: 1,
          resetAt: now + windowMs,
          lastRequest: now,
        };
        await redis.setEx(key, Math.ceil(windowMs / 1000), JSON.stringify(entry));

        return {
          allowed: true,
          remaining: limit - 1,
          resetAt: entry.resetAt,
        };
      }

      if (entry.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: entry.resetAt,
        };
      }

      entry.count++;
      entry.lastRequest = now;
      await redis.setEx(key, Math.ceil((entry.resetAt - now) / 1000), JSON.stringify(entry));

      return {
        allowed: true,
        remaining: limit - entry.count,
        resetAt: entry.resetAt,
      };
    } catch (error) {
      logger.warn({ err: error }, 'Redis rate limit check failed, falling back to in-memory');
    }
  }
  
  // In-memory fallback
  let entry = rateLimitStore.get(key);
  
  // Create new entry or reset if expired
  if (!entry || now > entry.resetAt) {
    entry = {
      count: 0,
      resetAt: now + windowMs,
      lastRequest: now,
    };
    rateLimitStore.set(key, entry);
  }
  
  // Check if limit exceeded
  if (entry.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.resetAt,
    };
  }
  
  // Update count
  entry.count++;
  entry.lastRequest = now;
  rateLimitStore.set(key, entry);
  
  return {
    allowed: true,
    remaining: limit - entry.count,
    resetAt: entry.resetAt,
  };
}

/**
 * Rate limit middleware for chat messages
 */
export const chatRateLimit = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.user?.id
    || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim()
    || req.ip
    || 'guest';
  const now = Date.now();
  
  try {
    // Check per-minute limit (burst protection)
    const minuteCheck = await checkRateLimit(userId, 'minute', RATE_LIMIT_PER_MINUTE, MINUTE_MS);
    if (!minuteCheck.allowed) {
      const resetIn = Math.ceil((minuteCheck.resetAt - now) / 1000);
      return res.status(429).json({
        success: false,
        message: "You're sending messages too quickly. Please wait a moment.",
        code: 'RATE_LIMIT_MINUTE',
        retryAfter: resetIn,
      });
    }
    
    // Check per-hour limit
    const hourCheck = await checkRateLimit(userId, 'hour', RATE_LIMIT_PER_HOUR, HOUR_MS);
    if (!hourCheck.allowed) {
      const resetIn = Math.ceil((hourCheck.resetAt - now) / 1000);
      return res.status(429).json({
        success: false,
        message: "You've reached the hourly message limit. Please try again later.",
        code: 'RATE_LIMIT_HOUR',
        retryAfter: resetIn,
      });
    }
    
    // Check per-day limit
    const dayCheck = await checkRateLimit(userId, 'day', RATE_LIMIT_PER_DAY, DAY_MS);
    if (!dayCheck.allowed) {
      const resetIn = Math.ceil((dayCheck.resetAt - now) / 1000);
      return res.status(429).json({
        success: false,
        message: "You've reached the daily message limit. Please try again tomorrow.",
        code: 'RATE_LIMIT_DAY',
        retryAfter: resetIn,
      });
    }
    
    // Add rate limit headers
    res.setHeader('X-RateLimit-Limit-Minute', RATE_LIMIT_PER_MINUTE.toString());
    res.setHeader('X-RateLimit-Remaining-Minute', minuteCheck.remaining.toString());
    res.setHeader('X-RateLimit-Limit-Hour', RATE_LIMIT_PER_HOUR.toString());
    res.setHeader('X-RateLimit-Remaining-Hour', hourCheck.remaining.toString());
    res.setHeader('X-RateLimit-Limit-Day', RATE_LIMIT_PER_DAY.toString());
    res.setHeader('X-RateLimit-Remaining-Day', dayCheck.remaining.toString());
    
    next();
  } catch (error) {
    logger.error({ err: error }, 'Rate limit check failed');
    // Fail open: allow request if rate limiting fails
    next();
  }
};

/**
 * Reset rate limits for a user (admin function)
 */
export function resetUserRateLimits(userId: string): void {
  rateLimitStore.delete(getRateLimitKey(userId, 'minute'));
  rateLimitStore.delete(getRateLimitKey(userId, 'hour'));
  rateLimitStore.delete(getRateLimitKey(userId, 'day'));
}

/**
 * Get rate limit status for a user
 */
export function getRateLimitStatus(userId: string): {
  minute: { count: number; limit: number; resetAt: number };
  hour: { count: number; limit: number; resetAt: number };
  day: { count: number; limit: number; resetAt: number };
} {
  const now = Date.now();
  
  const getStatus = (window: 'minute' | 'hour' | 'day', limit: number, windowMs: number) => {
    const key = getRateLimitKey(userId, window);
    const entry = rateLimitStore.get(key);
    
    if (!entry || now > entry.resetAt) {
      return { count: 0, limit, resetAt: now + windowMs };
    }
    
    return { count: entry.count, limit, resetAt: entry.resetAt };
  };
  
  return {
    minute: getStatus('minute', RATE_LIMIT_PER_MINUTE, MINUTE_MS),
    hour: getStatus('hour', RATE_LIMIT_PER_HOUR, HOUR_MS),
    day: getStatus('day', RATE_LIMIT_PER_DAY, DAY_MS),
  };
}

