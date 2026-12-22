/**
 * Metrics Routes
 * Client-side metrics collection (optional, disabled by default)
 */

import { Router, Request, Response } from 'express';
import { env } from '../config/env.js';

const router = Router();

// In-memory metrics storage (no PII)
interface MetricEvent {
  event: string;
  timestamp: Date;
  count: number;
}

const metricsStore = new Map<string, number>();

/**
 * POST /api/metrics/client
 * Accepts client-side metrics for monitoring
 * Only enabled if ENABLE_CLIENT_METRICS=true
 */
router.post('/client', (req: Request, res: Response) => {
  // Check if metrics collection is enabled
  if (env.ENABLE_CLIENT_METRICS !== 'true') {
    return res.json({
      success: true,
      message: 'Metrics collection disabled',
    });
  }

  try {
    const { event, count = 1 } = req.body;

    if (!event || typeof event !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Invalid event name',
      });
    }

    // Validate event name (only allow specific events)
    const allowedEvents = [
      'voice_redirected',
      'voice_moderated',
      'voice_reconnect',
      'voice_autoplay_unlock_shown',
      'voice_ptt_enabled',
      'voice_connection_failed',
      'voice_ice_failed',
    ];

    if (!allowedEvents.includes(event)) {
      return res.status(400).json({
        success: false,
        message: 'Event not allowed',
      });
    }

    // Increment counter
    const currentCount = metricsStore.get(event) || 0;
    metricsStore.set(event, currentCount + count);

    // Log to stdout (can be collected by logging service)
    console.log(`[Metrics] ${event}: ${currentCount + count}`);

    res.json({
      success: true,
      message: 'Metric recorded',
    });
  } catch (error: any) {
    console.error('[Metrics] Error recording metric:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to record metric',
      error: error.message,
    });
  }
});

/**
 * GET /api/metrics/client
 * Returns current metrics (for debugging/monitoring)
 */
router.get('/client', (_req: Request, res: Response) => {
  if (env.ENABLE_CLIENT_METRICS !== 'true') {
    return res.json({
      success: true,
      enabled: false,
      metrics: {},
    });
  }

  const metrics: Record<string, number> = {};
  metricsStore.forEach((count, event) => {
    metrics[event] = count;
  });

  res.json({
    success: true,
    enabled: true,
    metrics,
  });
});

export default router;

