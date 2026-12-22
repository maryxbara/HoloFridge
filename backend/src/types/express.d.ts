/**
 * Express Request Type Extensions
 * Augments Express Request to include user property from auth middleware
 */

import 'express';

declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      id: string;
      email?: string;
      roles?: string[];
      [key: string]: unknown;
    };
  }
}
