/**
 * Sentry Error Monitoring Configuration
 * Initializes Sentry for error tracking and performance monitoring
 */

import * as Sentry from '@sentry/node';

import { env } from './env.js';
import { scrubSentryEvent } from '../observability/scrub.js';

/**
 * Initialize Sentry if DSN is provided
 */
export function initSentry(): void {
  if (!env.SENTRY_DSN) {
    return;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || env.NODE_ENV,
    release: process.env.SENTRY_RELEASE || undefined,
    
    // Performance monitoring — 5% traces, 1% profiles at 1M-user scale.
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.05 : 1.0,
    profilesSampleRate: env.NODE_ENV === 'production' ? 0.01 : 0,
    
    // Filter out health check endpoints
    ignoreErrors: [
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
    ],
    
    // Don't send errors for these paths
    denyUrls: [
      /\/health/,
      /\/healthcheck/,
    ],
    
    // Additional options
    beforeSend(event: any, _hint: any) {
      // Don't send events in test environment
      if (env.NODE_ENV === 'test') {
        return null;
      }
      // B4.7: no request bodies on the nutrition / health / consent routes, no
      // photo paths, signed URLs or image bytes anywhere.
      return scrubSentryEvent(event);
    },
  });

  console.log('✅ Sentry initialized for error monitoring');
}

/**
 * Set user context for error tracking
 */
export function setSentryUser(userId: string, email?: string, tier?: string): void {
  if (!env.SENTRY_DSN) return;
  
  Sentry.setUser({
    id: userId,
    email,
    username: email,
    tier,
  });
}

/**
 * Clear user context
 */
export function clearSentryUser(): void {
  if (!env.SENTRY_DSN) return;
  Sentry.setUser(null);
}

/**
 * Capture exception manually
 */
export function captureException(error: Error, context?: Record<string, unknown>): void {
  if (!env.SENTRY_DSN) return;
  
  Sentry.withScope((scope: any) => {
    if (context) {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value);
      });
    }
    Sentry.captureException(error);
  });
}

/**
 * Capture message manually
 */
export function captureMessage(message: string, level: any = 'info', context?: Record<string, unknown>): void {
  if (!env.SENTRY_DSN) return;
  
  Sentry.withScope((scope: any) => {
    if (context) {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value);
      });
    }
    Sentry.captureMessage(message, level);
  });
}
