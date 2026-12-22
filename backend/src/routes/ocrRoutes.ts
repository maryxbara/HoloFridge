/**
 * OCR Routes
 * Barcode scanning, product photo scanning, receipt parsing, nutrition label scanning, and OCR
 */

import { Router, text, json } from 'express';
import { ocrController } from '../controllers/ocrController.js';
import { requireAiConsent, requireFeature } from '../middlewares/entitlementMiddleware.js';
import { requireFeatureFlag } from '../middlewares/featureFlagMiddleware.js';
import { requireReceiptScanning } from '../middlewares/receiptScanGuard.js';

const router = Router();

// The AI kill switch guards every vision route here. /barcode is a database and
// Open Food Facts lookup with no model, free on every plan (14 Dec 2026), so it
// keeps working when AI is switched off (16 Dec 2026).
const aiScanFlag = requireFeatureFlag('ai_scan', { isAi: true });
router.use((req, res, next) => (req.path === '/barcode' ? next() : aiScanFlag(req, res, next)));

// Parse JSON bodies first (most common case from frontend)
router.use(json({ limit: '10mb' }));

// Fallback: Be lenient with clients that forget the Content-Type header (curl, bare fetch)
// Only apply to text/plain or missing content-type, NOT to application/json
router.use(text({ type: ['text/plain', 'text/*'], limit: '10mb' }));

/**
 * These routes are the older half of the scan system and were the only half
 * without entitlements: every endpoint below sends an image to Google Vision,
 * and the app reaches three of them in normal use (barcode and receipt from
 * AddItemScreen, plus `/image` as the receipt OCR step). Mounted under
 * `optionalAuthMiddleware`, that made paid vision calls free and unmetered for
 * anyone at all, signed out included, while the equivalent `/api/scan/*` routes
 * were gated and counted.
 *
 * They are metered against the SAME keys and counters as `/api/scan/*` rather
 * than new ones, so a user has one allowance per kind of scan no matter which
 * generation of the endpoint their build calls:
 *
 *   /barcode         -> scan.barcode   (Open Food Facts lookup; see below)
 *   /product-photo   -> scan.photo     (vision: text + label detection)
 *   /nutrition-label -> scan.photo     (vision on a product photo — the closest
 *                                       existing key; it is a photo scan whose
 *                                       output happens to be nutrition facts)
 *   /receipt         -> scan.receipt   (vision + receipt parsing)
 *   /image           -> scan.receipt   (generic OCR, but the app's only caller
 *                                       is productDetectionService.scanReceipt)
 *   /product-text    -> scan.photo     (checked, not charged — see below)
 *
 * `incrementAfter` throughout: the controllers call `req.recordUsage()` once
 * the scan has actually produced something, so a failed vision call does not
 * cost the user a scan.
 *
 * Barcode is deliberately not marked `isAi`, matching the same decision on
 * `/api/scan/item/barcode` (see routes/scanRoutes.ts): the app sends decoded
 * digits and the handler answers from Open Food Facts plus a cache without
 * touching a model. It still carries its own key and allowance.
 *
 * It carries no consent gate at the route because the route cannot tell the two
 * payloads apart. `/barcode` also accepts an image, and an image falls through
 * to Google Vision plus an expiration model call — so the gate lives in
 * `ocrController.scanBarcode`, which has the body: digits are answered as
 * before with no consent and no model, and anything else is refused with the
 * same 403 `AI_CONSENT_REQUIRED` the middleware returns.
 *
 * `requireAiConsent` leads each pair, ahead of the entitlement check, so a call
 * the user has not permitted also cannot spend a scan from their allowance.
 */
const requirePhotoScan = [
  requireAiConsent('scan.photo'),
  requireFeature('scan.photo', { incrementAfter: true, isAi: true }),
];
const requireReceiptScan = [
  requireAiConsent('scan.receipt'),
  requireFeature('scan.receipt', { incrementAfter: true, isAi: true }),
];

router.post(
  '/barcode',
  requireFeature('scan.barcode', { incrementAfter: true }),
  ocrController.scanBarcode,
);
router.post('/product-photo', requirePhotoScan, ocrController.scanProductPhoto);
router.post('/nutrition-label', requirePhotoScan, ocrController.scanNutritionLabel);

/**
 * The two receipt doors, refused before the entitlement check so a call that
 * cannot proceed also cannot spend a scan from the user's allowance.
 *
 * `productDetectionService.scanReceipt` reads a receipt through `/receipt`, and
 * falls back to `/image` — generic OCR by name, parsed on the device — when the
 * structured parse comes back with nothing. Only one of the two ever charges:
 * `/receipt` records the scan only once it has actually produced products.
 */
router.post('/receipt', requireReceiptScanning, requireReceiptScan, ocrController.scanReceipt);
router.post('/image', requireReceiptScanning, requireReceiptScan, ocrController.ocrImage);

/**
 * The text half of a photo scan: text one of the routes above returned, read
 * back as a single structured product.
 *
 * `skipIncrement`, unlike everything above it. This is the second leg of a scan
 * that has already been charged — the photo, barcode or label call that
 * produced the text spent the counter on the way past. Counting again would
 * bill one user action twice, which is the mistake this route exists to undo:
 * the client used to do this leg by posting a prompt to `/api/chat`, so a scan
 * cost a scan *and* a Holo Chat message.
 *
 * Gated on `scan.photo` all the same, so it is not a way to reach a model
 * without an allowance for one. That is the closest existing key — the same
 * reason `/nutrition-label` carries it — and no new key or limit is introduced.
 */
router.post(
  '/product-text',
  requireAiConsent('scan.photo'),
  requireFeature('scan.photo', { skipIncrement: true, isAi: true }),
  ocrController.classifyProductText,
);

export default router;
