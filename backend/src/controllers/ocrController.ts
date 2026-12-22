/**
 * OCR Controller
 * Handles barcode scanning, product photo scanning, receipt parsing, and image OCR
 * With tier-based Vision model routing
 */

import { Response } from 'express';
import { ocrService } from '../services/ocrService.js';
import { parseReceipt, validateReceiptData } from '../services/receiptService.js';
import { classifyProductFromText } from '../services/scanTextService.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserTier, getUserPlan, featureAllowedForPlan } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { resolveLanguage } from './scanLang.js';

const statusFromErr = (err: any, fallback = 500) => {
  if (err && typeof err.status === 'number') return err.status;
  if (err && typeof err.code === 'string') {
    if (err.code === 'BAD_REQUEST' || err.code === 'IMAGE_TOO_SMALL') return 422;
    if (String(err.code).startsWith('VISION_')) return 502;
  }
  return fallback;
};

/** A barcode photo goes to Google Vision: only for plans that have photo scans. */
async function canReadBarcodePhoto(userId?: string): Promise<boolean> {
  if (!userId) return false;
  try {
    return featureAllowedForPlan(await getUserPlan(userId), 'scan.photo');
  } catch {
    return false;
  }
}

export const ocrController = {
  scanBarcode: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      console.log('[Scan Barcode] Request received:', {
        contentType: req.headers['content-type'],
        bodyType: typeof req.body,
        bodyKeys: typeof req.body === 'object' ? Object.keys(req.body || {}) : 'N/A',
        bodyPreview: typeof req.body === 'string' 
          ? req.body.substring(0, 100) 
          : JSON.stringify(req.body).substring(0, 100),
      });

      let image = (req.body as any)?.image as string || (req.body as any)?.imageBase64 as string;

      // If Content-Type was missing, req.body may be a raw string (thanks to express.text)
      if (!image && typeof req.body === 'string') {
        const raw = req.body.trim();
        
        // Try to parse JSON if it looks like JSON
        if (raw.startsWith('{')) {
          try {
            const parsed = JSON.parse(raw);
            image = parsed.image || parsed.imageBase64 || '';
          } catch {
            // fall through
          }
        }
        
        // Or treat raw numeric text as the barcode itself
        if (!image && /^\d+$/.test(raw)) {
          image = raw;
        }
      }

      // If urlencoded parser handled the body without a proper JSON shape (curl without header),
      // it may look like { '{"image":"123"}': '' } – try to recover.
      if (!image && req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
        const keys = Object.keys(req.body);
        if (keys.length === 1 && keys[0].trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(keys[0]);
            image = parsed.image || parsed.imageBase64 || '';
          } catch {
            // ignore
          }
        }
      }
      
      console.log('[Scan Barcode] Extracted image/barcode:', image ? `${image.substring(0, 50)}...` : 'NONE');
      
      if (!image) {
        console.error('[Scan Barcode] No image/barcode found in request body');
        return res.status(422).json({
          success: false,
          message: 'Image is required',
          code: 'BAD_REQUEST',
        });
      }
      
      // Determine user tier
      const userTier = await getUserTier(req.user?.id);
      console.log(`[Scan Barcode] User: ${req.user?.id || 'guest'} | Tier: ${userTier}`);

      // The route carries no consent gate because a decoded barcode is digits,
      // answered from Open Food Facts and a cache without touching a model. But
      // this endpoint accepts an image too, and an image goes to Google Vision —
      // so the split has to happen here, where the payload is, rather than on the
      // route, where it is not yet known which of the two arrived.
      const isDecodedBarcode = /^\d+$/.test(image.trim());
      const aiConsented = await hasAiConsent(req.user?.id);

      if (!isDecodedBarcode && !aiConsented) {
        return res.status(403).json({
          success: false,
          code: 'AI_CONSENT_REQUIRED',
          featureKey: 'scan.photo',
          message: 'Holo needs your permission to use AI features.',
        });
      }

      // Barcode digits are free on every plan (14 Dec 2026); a barcode *photo*
      // is a paid vision call, so it keeps the photo scan's plan rule.
      if (!isDecodedBarcode && !(await canReadBarcodePhoto(req.user?.id))) {
        return res.status(403).json({
          success: false,
          error: 'feature_locked',
          featureKey: 'scan.photo',
          message: 'Reading a barcode from a photo comes with Premium. Scan it live with the camera instead.',
        });
      }

      const result = await ocrService.scanBarcode(image, userTier, { aiConsented });
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: result,
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [Scan Barcode] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
        responseStatus: error.response?.status,
        responseData: error.response?.data,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to scan barcode',
        code: error.code || 'BARCODE_SCAN_ERROR',
      });
    }
  },

  scanProductPhoto: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const image = (req.body?.image as string) || (req.body?.imageBase64 as string);
      
      if (!image) {
        return res.status(422).json({
          success: false,
          message: 'Image is required',
          code: 'BAD_REQUEST',
        });
      }
      
      // Determine user tier
      const userTier = await getUserTier(req.user?.id);
      console.log(`[Scan Product Photo] User: ${req.user?.id || 'guest'} | Tier: ${userTier}`);
      
      const result = await ocrService.scanProductPhoto(image, userTier);
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: result,
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [Scan Product Photo] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
        responseStatus: error.response?.status,
        responseData: error.response?.data,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to scan product photo',
        code: error.code || 'PHOTO_SCAN_ERROR',
      });
    }
  },

  scanReceipt: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const image = (req.body?.image as string) || (req.body?.imageBase64 as string);
      
      if (!image) {
        return res.status(422).json({
          success: false,
          message: 'Image is required',
          code: 'BAD_REQUEST',
        });
      }
      
      // Determine user tier
      const userTier = await getUserTier(req.user?.id);
      const language = await resolveLanguage(req);
      console.log(`[Scan Receipt] User: ${req.user?.id || 'guest'} | Tier: ${userTier} | Lang: ${language}`);
      
      const receiptData = await parseReceipt(image, userTier, language);
      
      // Validate receipt data (skip for guest tier with no products)
      if (userTier !== 'guest' && receiptData.products.length > 0) {
        const validation = validateReceiptData(receiptData);
        if (!validation.valid) {
          return res.status(422).json({
            success: false,
            message: 'Invalid receipt data',
            errors: validation.errors,
          });
        }
      }
      
      // The scan is charged here, and only once it produced something. Every
      // other handler in this file already did this; this one never did, so the
      // `scan.receipt` allowance the route declares was never actually spent.
      // A parse that came back empty is not a scan the user got anything from,
      // and its caller falls back to plain OCR — which charges instead.
      if (receiptData.products.length > 0) {
        await req.recordUsage?.();
      }

      res.json({
        success: true,
        data: receiptData,
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [Scan Receipt] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
        responseStatus: error.response?.status,
        responseData: error.response?.data,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to parse receipt',
        code: error.code || 'RECEIPT_PARSE_ERROR',
      });
    }
  },

  ocrImage: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const image = (req.body?.image as string) || (req.body?.imageBase64 as string);
      
      if (!image) {
        return res.status(422).json({
          success: false,
          message: 'Image is required',
          code: 'BAD_REQUEST',
        });
      }
      
      // Determine user tier
      const userTier = await getUserTier(req.user?.id);
      console.log(`[OCR Image] User: ${req.user?.id || 'guest'} | Tier: ${userTier}`);
      
      const text = await ocrService.ocrImage(image, userTier);
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: { text },
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [OCR Image] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
        responseStatus: error.response?.status,
        responseData: error.response?.data,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to process image',
        code: error.code || 'OCR_ERROR',
      });
    }
  },

  scanNutritionLabel: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const image = (req.body?.image as string) || (req.body?.imageBase64 as string);
      
      if (!image) {
        return res.status(422).json({
          success: false,
          message: 'Image is required',
          code: 'BAD_REQUEST',
        });
      }
      
      // Determine user tier
      const userTier = await getUserTier(req.user?.id);
      console.log(`[Scan Nutrition Label] User: ${req.user?.id || 'guest'} | Tier: ${userTier}`);
      
      const result = await ocrService.scanNutritionLabel(image, userTier);
      
      await req.recordUsage?.();
      res.json({
        success: true,
        data: result,
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [Scan Nutrition Label] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
        responseStatus: error.response?.status,
        responseData: error.response?.data,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to scan nutrition label',
        code: error.code || 'NUTRITION_SCAN_ERROR',
      });
    }
  },

  /**
   * The text half of a photo scan: text one of the handlers above returned,
   * read back as a single structured product.
   *
   * No `req.recordUsage()` — deliberately. The route gates on `scan.photo`
   * without incrementing it, because the scan that produced this text has
   * already been charged and one user action must not spend two.
   */
  classifyProductText: async (req: AuthRequest, res: Response) => {
    const startTime = Date.now();
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text : '';

      if (!text.trim()) {
        return res.status(422).json({
          success: false,
          message: 'Text is required',
          code: 'BAD_REQUEST',
        });
      }

      const userTier = await getUserTier(req.user?.id);
      console.log(`[Classify Product Text] User: ${req.user?.id || 'guest'} | Tier: ${userTier}`);

      const product = await classifyProductFromText(text, userTier);

      res.json({
        success: true,
        data: { product },
        meta: {
          userTier,
          processingTimeMs: Date.now() - startTime,
        },
      });
    } catch (error: any) {
      console.error('🔥 [Classify Product Text] Error:', {
        message: error.message,
        stack: error.stack,
        code: error.code,
      });
      const status = statusFromErr(error, 502);
      res.status(status).json({
        success: false,
        message: error.message || 'Failed to classify product',
        code: error.code || 'PRODUCT_TEXT_ERROR',
      });
    }
  },
};
