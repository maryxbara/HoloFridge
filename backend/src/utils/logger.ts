/**
 * Structured Logging Utility
 * Uses pino for fast, structured logging with log levels
 */

import pino from 'pino';
import { env } from '../config/env.js';

// Determine log level from environment
const logLevel = (process.env.LOG_LEVEL || (env.NODE_ENV === 'production' ? 'info' : 'debug')).toLowerCase();

// Create logger instance
export const logger = pino({
  level: logLevel,
  transport: env.NODE_ENV === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss.l',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  base: {
    env: env.NODE_ENV,
  },
});

// Request ID tracking for request correlation
let requestIdCounter = 0;

/**
 * Generate a unique request ID
 */
export function generateRequestId(): string {
  return `req-${Date.now()}-${++requestIdCounter}`;
}

/**
 * Create a child logger with context
 */
export function createChildLogger(context: Record<string, unknown>): pino.Logger {
  return logger.child(context);
}

/**
 * Log levels:
 * - debug: Detailed information for debugging
 * - info: General informational messages
 * - warn: Warning messages for potentially harmful situations
 * - error: Error messages for error events
 */
