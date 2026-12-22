/**
 * Authentication Middleware
 * Validates Supabase JWT tokens
 *
 * Verification uses `auth.getClaims()` rather than `auth.getUser()`. With
 * asymmetric signing keys (ES256/RS256) it verifies the signature locally
 * against the project's cached JWKS, so no Auth-server round-trip happens at
 * all. On a project still using the legacy HS256 shared secret the JWKS
 * endpoint serves no keys and getClaims falls back to asking the Auth server,
 * i.e. exactly what getUser did — so this is safe either way and turns into a
 * latency win the moment the project migrates its signing keys.
 *
 * Trade-off of local verification: a token stays valid until its `exp` even if
 * the user is deleted or signed out server-side, because nothing contacts the
 * Auth server to check. Supabase behaves this way by design; keep access-token
 * lifetimes short and revoke sessions explicitly for sensitive operations.
 *
 * Performance: verification results are cached in-process with a short TTL. The
 * cache key is a SHA-256 of the raw token (we never store tokens in plaintext
 * in memory). Cache TTL is capped by the JWT's own `exp` claim so an expired
 * token is never served from cache.
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { setAiUsageUser } from '../utils/aiUsageContext.js';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email?: string;
  };
  /**
   * Attached by `requireFeature` middleware when `incrementAfter: true`.
   * Controllers must call this after a successful action to consume quota.
   */
  recordUsage?: () => Promise<void>;
}

type CachedAuth = {
  user: { id: string; email?: string } | null;
  expiresAt: number;
};

// Capped LRU-ish cache. Map preserves insertion order so we evict the oldest
// entry when we exceed the soft limit.
const AUTH_CACHE_MAX = 50_000;
const AUTH_CACHE_TTL_MS = 5 * 60 * 1000;      // 5 minutes — well below typical JWT lifetime
const AUTH_NEG_CACHE_TTL_MS = 30 * 1000;       // 30s for invalid tokens (mitigates auth-storm)
const authCache = new Map<string, CachedAuth>();

// In-flight de-duplication: collapse concurrent verifications of the same
// token into one upstream Supabase call. Otherwise a burst of requests with
// the same token still hits Supabase once per request before the cache fills.
const inflight = new Map<string, Promise<CachedAuth>>();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Pull `exp` (seconds since epoch) from a JWT without verifying the signature.
// Used only to cap our cache TTL — the token itself is still verified below.
function jwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function cacheGet(key: string): CachedAuth | null {
  const entry = authCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    authCache.delete(key);
    return null;
  }
  // touch for LRU
  authCache.delete(key);
  authCache.set(key, entry);
  return entry;
}

function cacheSet(key: string, value: CachedAuth): void {
  authCache.set(key, value);
  if (authCache.size > AUTH_CACHE_MAX) {
    const oldest = authCache.keys().next().value;
    if (oldest !== undefined) authCache.delete(oldest);
  }
}

/**
 * Does this rejection mean "the token is invalid" or "we could not check"?
 *
 * getClaims reports a bad structure or a bad signature as an `AuthError` in its
 * return value, which the negative cache below already handles. Expiry is the
 * exception: `validateExp` throws a plain `Error`, and getClaims rethrows
 * anything that is not an `AuthError`. So an expired token arrives here looking
 * exactly like a network fault.
 *
 * The distinction decides whether the verdict may be cached. A verdict on the
 * token itself may be; "Supabase was unreachable" may not, or one blip would
 * turn into 30s of 401s for a token that is perfectly good.
 */
function isDefinitivelyInvalidToken(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return message === 'JWT has expired' || message === 'Missing exp claim';
}

async function verifyAndCache(token: string): Promise<CachedAuth> {
  const key = hashToken(token);
  const cached = cacheGet(key);
  if (cached) return cached;

  const existing = inflight.get(key);
  if (existing) return existing;

  const rejected = (): CachedAuth => {
    const neg: CachedAuth = { user: null, expiresAt: Date.now() + AUTH_NEG_CACHE_TTL_MS };
    cacheSet(key, neg);
    return neg;
  };

  const promise = (async (): Promise<CachedAuth> => {
    try {
      // An `exp` already in the past is grounds for rejection on its own, so
      // settle it here instead of spending a round-trip to learn the same
      // thing. This reads `exp` without verifying the signature, which is only
      // sound because the outcome is always rejection — a forged claim of
      // expiry cannot grant access, and every token that is not rejected here
      // still goes through full verification below.
      const exp = jwtExpiryMs(token);
      if (exp != null && exp <= Date.now()) return rejected();

      const { data, error } = await supabase.auth.getClaims(token);
      // `sub` is the user id and is a required claim, but a token minted
      // outside Supabase Auth could omit it, so treat its absence as invalid
      // rather than propagating an undefined user id downstream.
      if (error || !data?.claims?.sub) return rejected();

      const ttlMs = exp != null
        ? Math.max(0, Math.min(AUTH_CACHE_TTL_MS, exp - Date.now() - 5_000)) // 5s safety margin
        : AUTH_CACHE_TTL_MS;

      const entry: CachedAuth = {
        user: { id: data.claims.sub, email: data.claims.email },
        expiresAt: Date.now() + ttlMs,
      };
      cacheSet(key, entry);
      return entry;
    } catch (err) {
      // A token we can name as invalid is a verdict, and gets cached like any
      // other. Anything else is our problem, not the caller's, so it stays
      // uncached and propagates to the middleware.
      if (isDefinitivelyInvalidToken(err)) return rejected();
      throw err;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}

export const authMiddleware = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'UNAUTHORIZED',
      });
    }

    const token = authHeader.substring(7);
    const result = await verifyAndCache(token);

    if (!result.user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token',
        code: 'UNAUTHORIZED',
      });
    }

    req.user = result.user;
    // Tell the AI billing context who this request belongs to. Model calls made
    // anywhere downstream are charged to this user without the call sites
    // having to know a user exists.
    setAiUsageUser(result.user.id);
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Authentication failed',
      code: 'UNAUTHORIZED',
    });
  }
};

/**
 * Admin-only middleware (must run AFTER authMiddleware).
 * Checks the authenticated user's ID against ADMIN_USER_IDS env var.
 */
export const adminMiddleware = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const adminIds = (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (!req.user || !adminIds.includes(req.user.id)) {
    return res.status(403).json({
      success: false,
      message: 'Admin access required',
      code: 'FORBIDDEN',
    });
  }

  next();
};

/**
 * Optional authentication middleware
 * Allows requests with or without authentication (for guest users)
 */
export const optionalAuthMiddleware = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const result = await verifyAndCache(token);
      if (result.user) {
        req.user = result.user;
        setAiUsageUser(result.user.id);
      } else {
        logger.debug({ path: req.path }, 'Optional auth token validation failed');
      }
    }

    // Continue even if no auth (guest user)
    next();
  } catch (error: any) {
    logger.warn({ err: error, path: req.path }, 'Unexpected error during optional auth');
    next();
  }
};

