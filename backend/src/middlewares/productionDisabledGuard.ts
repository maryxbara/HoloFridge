/**
 * Make a route unreachable without deleting it.
 *
 * There is code here that is good, that the product may want back, and that no
 * screen currently calls — text-to-speech and the realtime voice session are the
 * examples, and they are also the two most expensive things in the codebase per
 * minute of use. Deleting them loses work. Leaving them mounted means a live route
 * to a paid provider that nothing tests, nothing monitors and nobody would notice
 * being called.
 *
 * So they answer 404 — the same thing an unmounted route answers, so a caller
 * cannot tell the feature exists and probe it — until an env var says otherwise.
 * Turning one back on is then a deliberate act with a name in the deploy log,
 * rather than the default.
 */

import type { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';

export function disabledInProduction(params: {
  /** What is switched off, for the log line. */
  feature: string;
  /** Whether it is currently on. Read from config/costGuard.ts at import time. */
  enabled: boolean;
  /** The env var that turns it on, named in the log so the fix is obvious. */
  envVar: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (params.enabled) return next();

    // Info rather than warn: a call here is a stale client or a probe, not an
    // incident. It is logged at all because a sudden stream of them is the
    // signal that something in the app still expects the feature.
    logger.info(
      { feature: params.feature, path: req.path, envVar: params.envVar },
      'Refused a call to a feature that is switched off in production',
    );

    return res.status(404).json({
      success: false,
      message: `Route ${req.method} ${req.path} not found`,
    });
  };
}
