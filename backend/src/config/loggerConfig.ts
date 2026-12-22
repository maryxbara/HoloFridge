/**
 * Logger Configuration
 * Centralized configuration for logging behavior
 */

import { env } from './env.js';

export const loggerConfig = {
  /**
   * Log level based on environment
   * - development: debug (all logs)
   * - production: info (info, warn, error only)
   * - test: error (errors only)
   */
  level: (process.env.LOG_LEVEL || (env.NODE_ENV === 'production' ? 'info' : 'debug')).toLowerCase(),

  /**
   * Enable pretty printing in development
   */
  prettyPrint: env.NODE_ENV === 'development',

  /**
   * Enable request ID tracking
   */
  enableRequestId: true,

  /**
   * Log rotation settings (for production)
   */
  rotation: {
    enabled: env.NODE_ENV === 'production',
    maxSize: '10m',
    maxFiles: '14d',
  },
};
