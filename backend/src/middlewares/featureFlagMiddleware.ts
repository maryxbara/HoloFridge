/**
 * Feature-flag gate middleware.
 * Returns 503 when a remote kill switch is off.
 */

import type { Response, NextFunction } from 'express';
import { supabase } from '../config/supabase.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';

const cache = new Map<string, { enabled: boolean; expiresAt: number }>();
const TTL_MS = 30_000;

async function isFlagEnabled(key: string): Promise<boolean> {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.enabled;
  const { data } = await supabase.from('feature_flags').select('enabled').eq('key', key).maybeSingle();
  const enabled = data?.enabled !== false;
  cache.set(key, { enabled, expiresAt: Date.now() + TTL_MS });
  return enabled;
}

/**
 * @param options.isAi  This flag guards routes that reach a paid model, so a
 *   lookup that fails refuses instead of waving the request through. These
 *   flags exist to stop spend on demand; a flag that cannot be read is the one
 *   case where honouring that intent matters most, and the alternative is a
 *   kill switch that silently stops working exactly when the backing store is
 *   in trouble.
 */
export function requireFeatureFlag(flagKey: string, options?: { isAi?: boolean }) {
  const isAi = options?.isAi ?? false;

  return async (_req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const ok = await isFlagEnabled(flagKey);
      if (!ok) {
        return res.status(503).json({
          success: false,
          code: 'FEATURE_DISABLED',
          message: 'This feature is temporarily unavailable. Please try again later.',
        });
      }
      next();
    } catch (error) {
      console.error(`[featureFlagMiddleware] Error reading flag "${flagKey}":`, error);
      if (isAi) {
        return res.status(503).json({
          success: false,
          code: 'FEATURE_DISABLED',
          message: 'This feature is temporarily unavailable. Please try again later.',
        });
      }
      next();
    }
  };
}
