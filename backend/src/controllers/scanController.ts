import type { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { imagePreprocessService } from '../services/imagePreprocessService.js';
import { googleVisionOcrService } from '../services/googleVisionOcrService.js';
import { barcodeDetectService } from '../services/barcodeDetectService.js';
import { extractionLlmService } from '../services/extractionLlmService.js';
import { scanResponseSchema } from '../types/scanSchema.js';
import { priceProviders } from '../services/priceProviders.js';
import { analyzeImageWithVision, parseVisionJSON } from '../services/visionService.js';
import { getUserTier } from '../utils/userTier.js';
import { isValidBarcode } from '../services/openFoodFactsService.js';
import { ground as defaultGround } from '../nutrition/ground.js';
import { itemMacros } from '../nutrition/math.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ImageAnnotatorClient } from '@google-cloud/vision';
import { billVisionCall, GOOGLE_VISION_MODEL } from '../utils/aiBilling.js';
import { guardRawCall } from '../utils/paidCallGuard.js';
import { estimateVisionCostEur } from '../utils/aiCostEstimator.js';
import { env } from '../config/env.js';
import sharp from 'sharp';

interface UploadedFile {
  buffer?: Buffer;
  path?: string;
  mimetype?: string;
  originalname?: string;
  size?: number;
}

/** Read an uploaded file's contents as a Buffer, supporting both disk and memory storage. */
function readUploadBuffer(file: UploadedFile): Buffer {
  if (file.buffer) return file.buffer;
  if (file.path) return fs.readFileSync(file.path);
  throw new Error('Uploaded file has neither buffer nor path');
}

/** Clean up a disk-stored temp file after processing. */
function cleanupUpload(file: UploadedFile): void {
  if (file.path) {
    fs.unlink(file.path, () => {});
  }
}

// NEW: Import ideal scan pipeline
import { resolveLanguage, resolveUnits } from './scanLang.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import { logger } from '../utils/logger.js';
import { getAiUsageContext } from '../utils/aiUsageContext.js';
import { processScan, processPhotoScan, processBarcodeScan, processReceiptScan, processMultiPhotoScan } from '../services/scan/scanPipeline.js';
import type { ScanMode } from '../types/addItemSchemas.js';

const DEBUG_SCAN = (process.env.DEBUG_SCAN ?? 'false') === 'true';
const LOG_PATH = path.resolve(process.cwd(), 'data', 'scan-events.log');

function ensureLogFile() {
  const dir = path.dirname(LOG_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function debugLog(enabled: boolean, correlationId: string, step: string, data?: any) {
  if (!enabled) return;
  ensureLogFile();
  const entry = {
    ts: new Date().toISOString(),
    correlation_id: correlationId,
    step,
    data,
  };
  fs.appendFileSync(LOG_PATH, JSON.stringify(entry) + '\n');
  console.log('[scan-debug]', step, JSON.stringify(data || {}));
}

type NutritionTotals = {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
};

/** Swappable in tests; production always uses the shared grounding service. */
export const scanNutritionDeps: { ground: typeof defaultGround } = { ground: defaultGround };

/**
 * Database nutrition for a detected item: barcode first, then name, through
 * nutrition/ground.ts. Null when nothing grounds; unknown is not zero.
 */
async function groundScanNutrition(
  name: string,
  barcode: string | undefined,
  grams: number,
  userId: string | null,
): Promise<{ name: string | null; nutrition: NutritionTotals | null }> {
  try {
    const outcome = await scanNutritionDeps.ground({ name, barcode: barcode ?? null, userId }, {});
    if (outcome.status !== 'matched') return { name: null, nutrition: null };
    const m = itemMacros(outcome.food, grams);
    return {
      name: barcode && outcome.food.barcode ? outcome.food.name : null,
      nutrition: { calories: m.kcal, protein: m.protein_g, fat: m.fat_g, carbs: m.carbs_g },
    };
  } catch (err: any) {
    console.warn('[scan] nutrition grounding failed', err?.message);
    return { name: null, nutrition: null };
  }
}

function parseQuantityToGrams(qty: string | undefined): number | null {
  if (!qty) return null;
  const q = qty.toLowerCase();

  // Match kg or g
  const kgMatch = q.match(/([\d.]+)\s*kg/);
  if (kgMatch) return Math.round(parseFloat(kgMatch[1]) * 1000);

  const gMatch = q.match(/([\d.]+)\s*g/);
  if (gMatch) return Math.round(parseFloat(gMatch[1]));

  // ml or l -> treat as grams for water-like density
  const lMatch = q.match(/([\d.]+)\s*l/);
  if (lMatch) return Math.round(parseFloat(lMatch[1]) * 1000);

  const mlMatch = q.match(/([\d.]+)\s*ml/);
  if (mlMatch) return Math.round(parseFloat(mlMatch[1]));

  // pcs count -> assume 100g each for small produce
  const pcsMatch = q.match(/([\d.]+)\s*pcs?/);
  if (pcsMatch) return Math.round(parseFloat(pcsMatch[1]) * 100);

  return null;
}

function getVisionClient(): ImageAnnotatorClient | null {
  try {
    // Only create client if we have explicit credentials
    if (env.GOOGLE_CLOUD_KEY_FILE && env.GOOGLE_CLOUD_PROJECT_ID) {
      return new ImageAnnotatorClient({
        keyFilename: env.GOOGLE_CLOUD_KEY_FILE,
        projectId: env.GOOGLE_CLOUD_PROJECT_ID,
      });
    }
    // Don't attempt to create client without credentials - it causes async crashes
    console.warn('[scan] Vision client skipped - no GOOGLE_CLOUD_KEY_FILE or GOOGLE_CLOUD_PROJECT_ID');
    return null;
  } catch (e) {
    console.warn('[scan] Vision client init failed', (e as any)?.message);
    return null;
  }
}

async function localizeObjects(base64Image: string) {
  const client = getVisionClient();
  if (!client) return [];
  try {
    const comma = base64Image.indexOf(',');
    const cleanBase64 = base64Image.startsWith('data:') && comma !== -1 
      ? base64Image.slice(comma + 1)
      : base64Image;
    const buffer = Buffer.from(cleanBase64, 'base64');
    // The second Google Vision client in the codebase, and the one that used to
    // be neither gated nor metered: the bounding boxes on a photo scan cost the
    // same per feature as the text detection in ocrService, but arrived at the
    // ledger as zero.
    const reservation = await guardRawCall({ model: GOOGLE_VISION_MODEL, reserveEur: estimateVisionCostEur(1) });
    let result: Awaited<ReturnType<NonNullable<typeof client.objectLocalization>>>[0];
    try {
      [result] = await client.objectLocalization!({ image: { content: buffer } });
    } catch (error) {
      billVisionCall(0, reservation);
      throw error;
    }
    billVisionCall(1, reservation);
    const annotations = result.localizedObjectAnnotations || [];
    return annotations.map(obj => ({
      name: obj.name || 'item',
      score: obj.score || 0,
      box: (obj.boundingPoly?.normalizedVertices || []).map(v => ({
        x: v.x ?? 0,
        y: v.y ?? 0,
      })),
    }));
  } catch (e: any) {
    // Gracefully handle credential errors - don't crash the server
    console.warn('[scan] object localization failed:', e?.message || 'unknown error');
    return [];
  }
}

async function annotateImage(base64Image: string, boxes: Array<{ box: Array<{ x: number; y: number }> }>) {
  if (!boxes.length) return null;
  try {
    const comma = base64Image.indexOf(',');
    const mimePrefix = base64Image.startsWith('data:') && comma !== -1 ? base64Image.slice(5, base64Image.indexOf(';')) : 'image/jpeg';
    const cleanBase64 = base64Image.startsWith('data:') && comma !== -1
      ? base64Image.slice(comma + 1)
      : base64Image;
    const buffer = Buffer.from(cleanBase64, 'base64');

    const image = sharp(buffer);
    const metadata = await image.metadata();
    const width = metadata.width || 0;
    const height = metadata.height || 0;
    if (!width || !height) return null;

    const rects = boxes
      .filter(b => b.box && b.box.length)
      .map((b) => {
        const xs = b.box.map(p => p.x);
        const ys = b.box.map(p => p.y);
        const left = Math.min(...xs) * width;
        const top = Math.min(...ys) * height;
        const right = Math.max(...xs) * width;
        const bottom = Math.max(...ys) * height;
        const w = right - left;
        const h = bottom - top;
        return `<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="rgba(63,197,183,0.15)" stroke="rgba(63,197,183,0.9)" stroke-width="4" rx="8" ry="8"/>`;
      })
      .join('\n');

    const svg = Buffer.from(
      `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        ${rects}
      </svg>`
    );

    const annotated = await image
      .composite([{ input: svg, top: 0, left: 0 }])
      .png()
      .toBuffer();

    return `data:image/png;base64,${annotated.toString('base64')}`;
  } catch (err: any) {
    console.warn('[scan] annotate image failed', err?.message);
    return null;
  }
}

export const scanController = {
  /**
   * New unified scan endpoint
   * - Accepts base64 image (fridge or packaged)
   * - Uses vision model to detect items and estimate quantity; nutrition comes from the databases, price is not guessed
   * - Returns structured item list
   */
  async scan(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';

    try {
      const body = req.body || {};
      // Accept file (multipart) or base64 payload
      let image = (body.image as string) || (body.imageBase64 as string);
      const uploadedFile = (req as any).file as UploadedFile | undefined;
      if (!image && uploadedFile) {
        const mime = uploadedFile.mimetype || 'image/jpeg';
        image = `data:${mime};base64,${readUploadBuffer(uploadedFile).toString('base64')}`;
        cleanupUpload(uploadedFile);
      }
      const mode = (body.mode as string) || 'auto';

      if (!image || typeof image !== 'string') {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Image is required (base64)',
        });
      }

      const userTier = await getUserTier(req.user?.id);
      debugLog(debugEnabled, correlationId, 'scan_start', { mode, tier: userTier });

      // Nutrition is never asked of the model: it is computed from the
      // databases per item below. Price is not asked either: a guess in one
      // currency was saved as the item's price for users in every country.
      const visionPrompt = `
You are a food scanning assistant. You receive a single photo that may contain multiple fresh ingredients and/or packaged foods.
Identify every distinct food item you clearly see. For each item, return:
- name: concise, human-readable (e.g., "apple", "milk carton", "coca-cola zero sugar").
- quantity: numeric amount (count or weight/volume) and unit (pcs, g, kg, ml, l).
Return pure JSON with the shape:
{"items":[{"name":"","quantity":""}]}.
If unsure, make a conservative estimate and keep names generic.`;

      const visionResult = await analyzeImageWithVision(visionPrompt, image, userTier, {
        temperature: 0.2,
        maxTokens: 800,
      });

      const parsed = parseVisionJSON(visionResult.text || '');
      const items = Array.isArray(parsed?.items) ? parsed.items : [];

      // Object localization for optional bounding boxes
      const boxes = await localizeObjects(image);
      const annotatedImage = boxes.length ? await annotateImage(image, boxes) : null;

      debugLog(debugEnabled, correlationId, 'vision_output', {
        items: items.length,
        model: visionResult.modelUsed,
        fallback: visionResult.fallbackUsed,
        boxes: boxes.length,
      });

      const enrichedItems = await Promise.all(items.map(async (item: any) => {
        const rawName = (item?.name || '').toString().trim() || 'Unknown item';
        const rawQty = (item?.quantity || '').toString().trim();
        const barcodeMatch = (rawName.match(/\b\d{8,14}\b/) || [])[0];
        const barcodeFromName = barcodeMatch && isValidBarcode(barcodeMatch) ? barcodeMatch : undefined;
        const grams = parseQuantityToGrams(rawQty) || 200; // fallback 200g

        const grounded = await groundScanNutrition(rawName, barcodeFromName, grams, req.user?.id ?? null);
        const nutrition = grounded.nutrition;
        const name = grounded.name || rawName;

        return {
          name,
          quantity: rawQty || `${grams} g`,
          nutrition,
          nutrition_source: nutrition ? 'db' : 'unavailable',
          // Kept for app versions that read it; empty means no price is shown or saved.
          estimated_price: '',
        };
      }));

      // The vision call happened and produced an answer, so charge it. The
      // gate is `incrementAfter`, which only checks on the way in and leaves
      // the counting to us — a scan that threw above never reaches here and
      // costs the user nothing.
      await req.recordUsage?.();

      return res.json({
        success: true,
        data: {
          correlation_id: correlationId,
          items: enrichedItems,
          modelUsed: visionResult.modelUsed,
          fallbackUsed: visionResult.fallbackUsed || null,
          processingTimeMs: visionResult.processingTimeMs,
          mode,
          boundingBoxes: boxes,
          annotated_image: annotatedImage,
        },
      });
    } catch (error: any) {
      console.error('[scan] error', error);
      debugLog(DEBUG_SCAN, correlationId, 'error', { message: error?.message });
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan image',
        correlation_id: correlationId,
      });
    }
  },

  async scanPhoto(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';

    try {
      const body = req.body || {};
      const image = (body.image as string) || (body.imageBase64 as string);
      const userRegion = (body.user_region as string) || null;
      const answers = (body.answers as string[]) || [];

      if (!image || typeof image !== 'string') {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Image is required (base64)',
        });
      }

      debugLog(debugEnabled, correlationId, 'input', { userRegion, answersCount: answers.length });

      // 1) Preprocess
      const { processed } = await imagePreprocessService.preprocess(image);
      debugLog(debugEnabled, correlationId, 'preprocess', { size: processed.length });

      // 2) OCR
      const ocrStart = Date.now();
      const { text } = await googleVisionOcrService.extractDocumentText(processed, 'guest');
      debugLog(debugEnabled, correlationId, 'ocr', { ms: Date.now() - ocrStart, preview: text?.slice(0, 120) });

      // 3) Barcode detection (from OCR text)
      const barcodeInfo = barcodeDetectService.detectFromText(text);
      debugLog(debugEnabled, correlationId, 'barcode_detect', barcodeInfo);

      // 4) Extraction (rule-based for now)
      const cleanedText = text || '';
      const extraction = await extractionLlmService.extract({
        cleanedText,
        barcode: barcodeInfo.barcode,
        region: userRegion,
      });

      // 5) Price provider
      extraction.product.price = priceProviders.userInput(userRegion ?? undefined);

      // Attach correlation id and debug info
      const validated = scanResponseSchema.parse({
        ...extraction,
        correlation_id: correlationId,
        debug: {
          ocr_text: cleanedText || null,
          barcode: barcodeInfo.barcode || null,
        },
        source: barcodeInfo.barcode ? 'barcode' : 'ocr',
      });

      debugLog(debugEnabled, correlationId, 'output', { source: validated.source, conf: validated.confidence });

      await req.recordUsage?.();

      return res.json({
        success: true,
        data: validated,
      });
    } catch (error: any) {
      console.error('[scanPhoto] error', error);
      debugLog(DEBUG_SCAN, correlationId, 'error', { message: error?.message });
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan photo',
        correlation_id: correlationId,
      });
    }
  },

  // ============================================================
  // NEW IDEAL SCAN ENDPOINTS (matches Add Item UI 1:1)
  // ============================================================

  /**
   * Unified scan endpoint for ideal Add Item flow
   * 
   * Modes:
   * - photo_single: Scan single product from photo
   * - barcode: Scan product by barcode
   * - receipt: Scan receipt for multiple products
   * - manual: Open manual add form
   * 
   * Returns ScanResponse with drafts[] that map 1:1 to Add Item modal
   */
  async scanItem(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';
    const startTime = Date.now();

    try {
      const body = req.body || {};
      
      // Get mode (required)
      const mode = (body.mode as ScanMode) || 'photo_single';
      
      // Get image (for photo/receipt modes)
      let imageBase64 = (body.image as string) || (body.imageBase64 as string);
      if (!imageBase64 && (req as any).file) {
        const file = (req as any).file as UploadedFile;
        imageBase64 = readUploadBuffer(file).toString('base64');
        cleanupUpload(file);
      }
      
      // Get barcode (for barcode mode)
      const barcode = (body.barcode as string) || null;
      
      // Resolve language and units from user settings (DB is source of truth)
      const language = await resolveLanguage(req);
      const units = await resolveUnits(req);
      
      // Get user tier
      const userTier = await getUserTier(req.user?.id);
      
      debugLog(debugEnabled, correlationId, 'scan_item_start', { 
        mode, 
        language,
        units,
        tier: userTier,
        hasImage: !!imageBase64,
        hasBarcode: !!barcode,
      });

      // Process scan with new pipeline
      const result = await processScan({
        mode,
        imageBase64: imageBase64 || undefined,
        barcode: barcode || undefined,
        language,
        units,
        userTier,
      });

      debugLog(debugEnabled, correlationId, 'scan_item_result', {
        status: result.status,
        confidence: result.confidence,
        draftsCount: result.drafts.length,
        processingTimeMs: Date.now() - startTime,
      });

      // This endpoint dispatches on `mode`, and only the image modes cost a
      // vision call. The route carries the photo gate because it can reach
      // vision at all, but a barcode lookup routed through here must not be
      // charged to the photo allowance — barcode has its own, larger one.
      if (mode !== 'barcode' && mode !== 'manual') {
        await req.recordUsage?.();
      }

      return res.json({
        success: true,
        data: result,
        correlation_id: correlationId,
      });

    } catch (error: any) {
      console.error('[scanItem] error', error);
      debugLog(DEBUG_SCAN, correlationId, 'error', { message: error?.message });
      
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan item',
        correlation_id: correlationId,
      });
    }
  },

  /**
   * Scan single product from photo
   * Returns AddItemDraft[] with exactly one item
   */
  async scanProductPhoto(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';
    const startTime = Date.now();

    try {
      const body = req.body || {};
      
      // Get image
      let imageBase64 = (body.image as string) || (body.imageBase64 as string);
      if (!imageBase64 && (req as any).file) {
        const file = (req as any).file as UploadedFile;
        imageBase64 = readUploadBuffer(file).toString('base64');
        cleanupUpload(file);
      }

      if (!imageBase64) {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Image is required',
        });
      }

      // Resolve language and units
      const language = await resolveLanguage(req);
      const units = await resolveUnits(req);
      const userTier = await getUserTier(req.user?.id);

      debugLog(debugEnabled, correlationId, 'scan_product_photo_start', { language, units, tier: userTier });

      const result = await processPhotoScan({
        imageBase64,
        language,
        units,
        userTier,
      });

      debugLog(debugEnabled, correlationId, 'scan_product_photo_result', {
        status: result.status,
        confidence: result.confidence,
        processingTimeMs: Date.now() - startTime,
      });

      // A welcome scan that found nothing is given back by the gate; Premium is charged either way.
      if (result.drafts.length > 0 || !getAiUsageContext()?.welcomeAllowance) {
        await req.recordUsage?.();
      }

      return res.json({
        success: true,
        data: result,
        correlation_id: correlationId,
      });

    } catch (error: any) {
      console.error('[scanProductPhoto] error', error);
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan product photo',
        correlation_id: correlationId,
      });
    }
  },

  /**
   * Scan product by barcode
   * Returns AddItemDraft[] with exactly one item
   */
  async scanProductBarcode(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';
    const startTime = Date.now();

    try {
      const body = req.body || {};
      const barcode = (body.barcode as string) || (req.params.barcode as string);

      if (!barcode) {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Barcode is required',
        });
      }

      // Resolve language and units
      const language = await resolveLanguage(req);
      const units = await resolveUnits(req);
      const userTier = await getUserTier(req.user?.id);

      debugLog(debugEnabled, correlationId, 'scan_barcode_start', { barcode, language, units, tier: userTier });

      const result = await processBarcodeScan({
        barcode,
        language,
        units,
        userTier,
      });

      debugLog(debugEnabled, correlationId, 'scan_barcode_result', {
        status: result.status,
        confidence: result.confidence,
        processingTimeMs: Date.now() - startTime,
      });

      await req.recordUsage?.();
      return res.json({
        success: true,
        data: result,
        correlation_id: correlationId,
      });

    } catch (error: any) {
      console.error('[scanProductBarcode] error', error);
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan barcode',
        correlation_id: correlationId,
      });
    }
  },

  /**
   * Scan receipt for multiple products
   * Returns AddItemDraft[] with all items + receipt_view for grouped display
   */
  async scanReceipt(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';
    const startTime = Date.now();

    try {
      const body = req.body || {};
      
      // Get image
      let imageBase64 = (body.image as string) || (body.imageBase64 as string);
      if (!imageBase64 && (req as any).file) {
        const file = (req as any).file as UploadedFile;
        imageBase64 = readUploadBuffer(file).toString('base64');
        cleanupUpload(file);
      }

      if (!imageBase64) {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Receipt image is required',
        });
      }

      // Resolve language and units
      const language = await resolveLanguage(req);
      const units = await resolveUnits(req);
      const userTier = await getUserTier(req.user?.id);

      debugLog(debugEnabled, correlationId, 'scan_receipt_start', { language, units, tier: userTier });

      const result = await processReceiptScan({
        imageBase64,
        language,
        units,
        userTier,
      });

      debugLog(debugEnabled, correlationId, 'scan_receipt_result', {
        status: result.status,
        confidence: result.confidence,
        itemsCount: result.drafts.length,
        processingTimeMs: Date.now() - startTime,
      });

      // One receipt, one unit — regardless of how many line items it yielded.
      await req.recordUsage?.();

      return res.json({
        success: true,
        data: result,
        correlation_id: correlationId,
      });

    } catch (error: any) {
      console.error('[scanReceipt] error', error);
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan receipt',
        correlation_id: correlationId,
      });
    }
  },

  /**
   * Scan multiple photos (fridge/pantry snapshot)
   * Returns AddItemDraft[] with all detected items, merged duplicates
   */
  async scanMultiPhoto(req: AuthRequest, res: Response) {
    const correlationId = crypto.randomUUID();
    const debugEnabled = DEBUG_SCAN || req.query.debug === 'true';
    const startTime = Date.now();

    try {
      const body = req.body || {};
      
      // Get images from body or files
      let imagesBase64: string[] = [];
      
      // Handle array of base64 images from body
      if (Array.isArray(body.images)) {
        imagesBase64 = body.images.filter((img: any) => typeof img === 'string');
      }
      
      // Handle single image
      if (body.image || body.imageBase64) {
        imagesBase64.push(body.image || body.imageBase64);
      }
      
      // Handle multer files
      if ((req as any).files && Array.isArray((req as any).files)) {
        const files = (req as any).files as UploadedFile[];
        for (const file of files) {
          imagesBase64.push(readUploadBuffer(file).toString('base64'));
          cleanupUpload(file);
        }
      } else if ((req as any).file) {
        const file = (req as any).file as UploadedFile;
        imagesBase64.push(readUploadBuffer(file).toString('base64'));
        cleanupUpload(file);
      }

      if (imagesBase64.length === 0) {
        return res.status(422).json({
          success: false,
          code: 'BAD_REQUEST',
          message: 'At least one image is required',
        });
      }

      // Multer's `files` limit only governs multipart uploads. `body.images` is a
      // JSON array of base64 strings that never touches multer, so it was the one
      // way into this endpoint with no ceiling at all: fifty images in one request
      // is fifty vision calls charged against a single multi-scan from the user's
      // allowance. Checked here, after both paths have been merged, so neither can
      // be the one that was forgotten.
      const tooMany = imagesBase64.length > PAID_CALL_LIMITS.imagesPerRequest;
      const tooLarge = imagesBase64.some(
        (img) => img.length > PAID_CALL_LIMITS.imageMaxBase64Bytes,
      );

      if (tooMany || tooLarge) {
        logger.warn(
          {
            userId: req.user?.id,
            imageCount: imagesBase64.length,
            maxImages: PAID_CALL_LIMITS.imagesPerRequest,
            tooLarge,
          },
          'Multi-photo scan refused: over the per-request image limits',
        );
        return res.status(413).json({
          success: false,
          code: 'PAYLOAD_TOO_LARGE',
          message: tooMany
            ? `Please scan up to ${PAID_CALL_LIMITS.imagesPerRequest} photos at a time.`
            : 'One of those photos is too large. Please try again with a smaller image.',
        });
      }

      // Resolve language and units
      const language = await resolveLanguage(req);
      const units = await resolveUnits(req);
      const userTier = await getUserTier(req.user?.id);

      debugLog(debugEnabled, correlationId, 'scan_multi_photo_start', { 
        imageCount: imagesBase64.length, 
        language,
        units,
        tier: userTier 
      });

      const result = await processMultiPhotoScan({
        imagesBase64,
        language,
        units,
        userTier,
      });

      debugLog(debugEnabled, correlationId, 'scan_multi_photo_result', {
        status: result.status,
        confidence: result.confidence,
        itemsCount: result.drafts.length,
        processingTimeMs: Date.now() - startTime,
      });

      // A welcome scan that found nothing is given back by the gate; Premium is charged either way.
      if (result.drafts.length > 0 || !getAiUsageContext()?.welcomeAllowance) {
        await req.recordUsage?.();
      }
      return res.json({
        success: true,
        data: result,
        correlation_id: correlationId,
      });

    } catch (error: any) {
      console.error('[scanMultiPhoto] error', error);
      return res.status(500).json({
        success: false,
        code: 'SCAN_ERROR',
        message: error?.message || 'Failed to scan photos',
        correlation_id: correlationId,
      });
    }
  },
};
