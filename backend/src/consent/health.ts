/**
 * Health consent (GDPR Art. 9), separate from AI consent (B4.5, B5.12).
 *
 * The only health fact the server ever holds is a boolean: whether the user
 * connected HealthKit / Health Connect. Values stay on the device. This module
 * answers "did the user consent to that connection" and refuses otherwise.
 *
 * Fails closed like `utils/aiConsent.ts`: no user, no row, or an unreadable row
 * all answer false, and the guard answers 403 rather than 503 — there is nothing
 * to retry into, and a request that proceeded on a database blip would defeat
 * the purpose of the gate.
 */

import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export async function hasHealthConsent(userId: string | null | undefined, db: any = defaultSupabase): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data, error } = await db.from('user_settings').select('health_consent_accepted').eq('user_id', userId).maybeSingle();
    if (error) {
      logger.error({ code: error.code }, 'health consent read failed');
      return false;
    }
    return data?.health_consent_accepted === true;
  } catch (err) {
    logger.error({ code: (err as { code?: string })?.code }, 'health consent read threw');
    return false;
  }
}

export const HEALTH_CONSENT_REQUIRED = 'HEALTH_CONSENT_REQUIRED';

/** 401 without a user, 403 HEALTH_CONSENT_REQUIRED without an accepted consent. */
export function requireHealthConsent(deps: { supabase?: any } = {}) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
    if (!(await hasHealthConsent(userId, deps.supabase ?? defaultSupabase))) {
      return res.status(403).json({ success: false, code: HEALTH_CONSENT_REQUIRED, message: 'Connect your activity first.' });
    }
    return next();
  };
}
