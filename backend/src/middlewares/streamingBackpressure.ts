/**
 * Streaming backpressure middleware.
 *
 * Caps concurrent open SSE / streaming connections per instance. Past the cap
 * returns 503 + Retry-After so clients show "Holo is busy" instead of timing out.
 */

import type { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';

const MAX_STREAMING_CONNECTIONS = Number(process.env.MAX_STREAMING_CONNECTIONS ?? 500);
let activeStreams = 0;

export function streamingBackpressure(req: Request, res: Response, next: NextFunction): void {
  if (activeStreams >= MAX_STREAMING_CONNECTIONS) {
    const retryAfterSec = 15;
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(503).json({
      success: false,
      code: 'HOLO_BUSY',
      message: 'Holo is busy. Please try again shortly.',
      queuePosition: activeStreams - MAX_STREAMING_CONNECTIONS + 1,
      retryAfterSec,
    });
    return;
  }

  activeStreams += 1;
  logger.debug({ activeStreams, path: req.path }, 'Streaming connection opened');

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeStreams = Math.max(0, activeStreams - 1);
  };

  res.on('close', release);
  res.on('finish', release);
  next();
}

/** Exposed for health / metrics endpoints. */
export function getActiveStreamCount(): number {
  return activeStreams;
}
