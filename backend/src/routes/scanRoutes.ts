/**
 * Scan Routes
 * 
 * Endpoints:
 * - POST /              - Legacy unified scan (vision-based)
 * - POST /photo         - Legacy photo scan
 * 
 * NEW Ideal Scan System (matches Add Item UI 1:1):
 * - POST /item          - Unified scan with mode selection
 * - POST /item/photo    - Scan single product from photo
 * - POST /item/barcode  - Scan product by barcode
 * - POST /item/receipt  - Scan receipt for multiple products
 */

import { Router } from 'express';
import { scanController } from '../controllers/scanController.js';
import { requireAiConsent, requireFeature } from '../middlewares/entitlementMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { requireReceiptScanning } from '../middlewares/receiptScanGuard.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import multer from 'multer';

const router = Router();

// `isAi`, to match /api/ocr: every route below except barcode sends an image to a
// paid vision model, so a flag that cannot be read must stop the scan rather than
// wave it through. This is the kill switch for exactly that spend.
const aiScanFlag = requireFeatureFlag('ai_scan', { isAi: true });
// /item/barcode is a lookup, not a vision call: it stays up when AI is switched off (16 Dec 2026).
router.use((req, res, next) => (req.path === '/item/barcode' ? next() : aiScanFlag(req, res, next)));

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
]);

// memoryStorage — no local disk; safe for multi-instance Render deployments.
//
// Both limits come from the cost config rather than from literals here, which is
// the whole point of that file having them. They disagreed before: multer accepted
// 8MB where the config said 6, and `files` was unset so only the per-route count
// applied. Uploads are the input side of a vision bill, so the size a request may
// carry is a spend decision, not a parsing detail.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PAID_CALL_LIMITS.imageMaxDecodedBytes,
    files: PAID_CALL_LIMITS.imagesPerRequest,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}. Allowed: ${[...ALLOWED_MIME_TYPES].join(', ')}`));
    }
  },
});

/**
 * Every route that sends an image to a vision model is gated and metered.
 *
 * Gating only the current endpoints would have achieved nothing: the client
 * catches any failure from `/item/photo` and retries on the legacy `/`
 * (productDetectionService.ts, "falling back to legacy"), so a 403 on the new
 * route would have been swallowed and the scan served for free by the old one.
 * The limit only exists if it exists on every door.
 *
 * Barcode keeps its own key and its own, larger allowance: it is a database
 * lookup, not a vision call, and is deliberately left as it was — including
 * having no `isAi`, so an entitlement blip degrades a barcode lookup rather than
 * refusing it.
 *
 * `isAi` on the vision keys is what makes the refusal hold when the entitlement
 * read itself fails. Without it the middleware calls `next()` on an error, and
 * the handler behind it will still send the image to a model — free and
 * signed-out callers included, since the vision service has branches for them.
 */
// Consent leads both pairs, ahead of the entitlement check, so a scan the user
// has not permitted cannot spend one from their allowance either. Barcode is
// left ungated for the same reason it carries no `isAi`: it reaches no model.
const requirePhotoScan = [
  requireAiConsent('scan.photo'),
  requireFeature('scan.photo', { incrementAfter: true, isAi: true }),
];
const requireReceiptScan = [
  requireAiConsent('scan.receipt'),
  requireFeature('scan.receipt', { incrementAfter: true, isAi: true }),
];

// ============================================================
// LEGACY ENDPOINTS (kept for backward compatibility)
// ============================================================

// Unified scan endpoint (vision-based) - supports multipart or base64.
// Takes a mode, including receipt, but is metered as a photo scan: the two
// allowances are identical, and splitting them by body content would put
// routing logic in the router.
router.post('/', upload.single('image'), requirePhotoScan, scanController.scan);

router.post('/photo', requirePhotoScan, scanController.scanPhoto);

// ============================================================
// NEW IDEAL SCAN ENDPOINTS (matches Add Item UI 1:1)
// ============================================================

/**
 * Unified scan endpoint - route by mode
 * 
 * Body:
 * - mode: 'photo_single' | 'barcode' | 'receipt' | 'manual'
 * - image/imageBase64: base64 image (for photo/receipt modes)
 * - barcode: barcode string (for barcode mode)
 * 
 * Headers:
 * - X-App-Lang: optional language override (default from user_settings DB)
 * 
 * Returns: ScanResponse with drafts[] matching Add Item modal
 */
// Every mode this dispatches to is already premium-only, so a single gate on
// the whole endpoint changes who may call it for none of them.
router.post('/item', upload.single('image'), requirePhotoScan, scanController.scanItem);

/**
 * Scan single product from photo
 * 
 * Body:
 * - image/imageBase64: base64 image
 * 
 * Returns: ScanResponse with exactly one draft
 */
// Its own chain rather than `requirePhotoScan`: this is the app's fallback when
// the multi-photo scan fails, so it honours the same welcome scan. One
// `welcome.scan` counter backs both, so the two together still give one scan.
router.post(
  '/item/photo',
  upload.single('image'),
  requireAiConsent('scan.photo'),
  requireFeature('scan.photo', { incrementAfter: true, isAi: true, welcome: 'scan' }),
  scanController.scanProductPhoto,
);

/**
 * Scan product by barcode
 * 
 * Body:
 * - barcode: barcode string (8-14 digits)
 * 
 * Returns: ScanResponse with exactly one draft
 */
router.post('/item/barcode', requireFeature('scan.barcode', { incrementAfter: true }), scanController.scanProductBarcode);

/**
 * Scan receipt for multiple products
 * 
 * Body:
 * - image/imageBase64: base64 receipt image
 * 
 * Returns: ScanResponse with multiple drafts + receipt_view for grouped display
 *
 * Guarded ahead of multer: a refused request should not have its image read
 * into memory first, let alone spend a scan from the user's allowance.
 */
router.post('/item/receipt', requireReceiptScanning, upload.single('image'), requireReceiptScan, scanController.scanReceipt);

/**
 * Scan multiple photos (fridge/pantry snapshot)
 * 
 * Body:
 * - images: array of base64 images OR
 * - multipart/form-data with multiple 'images' files
 * 
 * Returns: ScanResponse with all detected items, merged duplicates
 */
// The count is `imagesPerRequest`, not the 10 it used to be. Ten HD images in one
// request is about €0.74 of vision — most of a Premium user's monthly AI budget
// spent by a single call, and it consumed exactly one multi-scan from their
// allowance. The quota counted requests while the invoice counted images.
router.post(
  '/item/multi-photo',
  upload.array('images', PAID_CALL_LIMITS.imagesPerRequest),
  requireAiConsent('scan.multi_scan'),
  requireFeature('scan.multi_scan', { incrementAfter: true, isAi: true, welcome: 'scan' }),
  scanController.scanMultiPhoto,
);

export default router;
