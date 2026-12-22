/**
 * Receipt scanning is retained code, not a shipped feature.
 *
 * No screen in the app can reach it: `ScanScreen` renders its mode selector
 * only when the mode is not `multi`, and every navigation into that screen
 * passes `multi`, so the Receipt tab cannot be tapped. `AddItemScreen` still
 * has a route that would pass `receipt`, and the client still has
 * `productDetectionService.scanReceipt`, but nothing calls either.
 *
 * The endpoints behind it stayed live, and they are the expensive ones —
 * `parseReceipt` sends the image to Google Vision and then to a vision model.
 * GOOGLE_CLOUD_API_KEY is set on the production service, so an authenticated
 * premium user posting to `/api/ocr/receipt` by hand would have been billed
 * for real, against a feature they cannot see. That is the hole this closes.
 *
 * Refusal happens before entitlement middleware, before multer accepts the
 * upload, and again inside the two receipt implementations, so no door reaches
 * a vendor. Set RECEIPT_SCANNING_ENABLED=true to open it again when the
 * feature actually ships; a Render environment variable change is enough, no
 * deploy.
 */

import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';

export const RECEIPT_SCANNING_ENABLED = env.RECEIPT_SCANNING_ENABLED === 'true';

/** Why a refused receipt request looks the way it does, in one place. */
const REFUSAL = {
  success: false,
  error: 'FEATURE_NOT_AVAILABLE',
  // 404 rather than 403: a plan upgrade would not help, because there is
  // nothing to upgrade to. As far as the product is concerned this route does
  // not exist yet.
  message: 'Receipt scanning is not available.',
} as const;

/** Express guard for the receipt-only routes. */
export function requireReceiptScanning(_req: Request, res: Response, next: NextFunction) {
  if (RECEIPT_SCANNING_ENABLED) return next();
  res.status(404).json(REFUSAL);
}

/**
 * The same refusal for the code paths reached by a `mode` in the request body
 * rather than by their own route, where there is no middleware to hang on.
 */
export function assertReceiptScanningEnabled(): void {
  if (RECEIPT_SCANNING_ENABLED) return;
  const error: any = new Error(REFUSAL.message);
  error.code = REFUSAL.error;
  error.status = 404;
  throw error;
}
