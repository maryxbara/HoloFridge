/**
 * Error Middleware
 * Unified error handling and response format
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';
import { captureException, setSentryUser } from '../config/sentry.js';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  upgradeRequired?: boolean;
  /** Seconds until a retry can succeed, on errors that know their window. */
  retryAfterSeconds?: number;
}

export const errorMiddleware = (
  err: ApiError | Error | any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // Extract error details safely
  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal server error';
  const code = err.code || 'INTERNAL_ERROR';

  // Set user context for Sentry if available
  const userId = (req as any).user?.id;
  if (userId) {
    setSentryUser(userId, (req as any).user?.email, (req as any).user?.tier);
  }

  // Enhanced error logging with structured data
  logger.error({
    message,
    code,
    statusCode,
    path: req.path,
    method: req.method,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    responseStatus: err.response?.status,
    responseData: err.response?.data,
    userId,
  }, 'Error caught by middleware');

  // Send to Sentry for error tracking
  if (statusCode >= 500 || !err.statusCode) {
    // Only send server errors and unhandled errors to Sentry
    captureException(err instanceof Error ? err : new Error(message), {
      path: req.path,
      method: req.method,
      statusCode,
      code,
      userId,
    });
  }

  // A 429 that does not say when to come back invites the client to retry
  // immediately, which is how a rate limit becomes a retry storm.
  const retryAfter = Number(err.retryAfterSeconds);
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    res.setHeader('Retry-After', Math.ceil(retryAfter).toString());
  }

  // Always return JSON, never HTML
  res.status(statusCode).json({
    success: false,
    message,
    code,
    upgradeRequired: err.upgradeRequired,
    retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : undefined,
  });
};

