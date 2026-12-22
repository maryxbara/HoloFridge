/**
 * `/api/ocr/barcode` carries no consent gate on the route, and that is correct
 * for the payload the app actually sends: decoded digits, answered from Open
 * Food Facts and a cache without touching a model.
 *
 * The endpoint accepts an image too, though, and an image falls through to
 * Google Vision. The route cannot tell the two apart — only the body can — so
 * the split lives in the controller, and this suite is the proof that it holds
 * in both directions: a photo from a user who declined AI is refused before
 * Vision, and a barcode from that same user is answered exactly as before.
 */

jest.mock('../../src/middlewares/featureFlagMiddleware', () => ({
  requireFeatureFlag: () => (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../../src/middlewares/receiptScanGuard', () => ({
  RECEIPT_SCANNING_ENABLED: false,
  requireReceiptScanning: (_req: any, _res: any, next: any) => next(),
  assertReceiptScanningEnabled: () => undefined,
}));

jest.mock('../../src/middlewares/entitlementMiddleware', () => ({
  ...jest.requireActual('../../src/middlewares/entitlementMiddleware'),
  requireAiConsent: () => (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserTier: jest.fn(() => Promise.resolve('premium')),
  getUserPlan: jest.fn(() => Promise.resolve('premium')),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true, planId: 'premium' })),
  checkAiCostCap: jest.fn(() => Promise.resolve({ allowed: true })),
  featureLimitPeriods: jest.fn(() => ['monthly']),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
  planCanUsePaidAi: jest.fn((plan: string) => plan === 'premium'),
}));

jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(),
}));

// The two egress points on this path, mocked so the assertions below are about
// what was reached rather than about what was configured. `ocrService` itself is
// real — the split under test is the one it and the controller make together.
//
// The real service only builds its (mocked) Vision client when credentials are
// configured, and without one a photo fails with "not configured" before the
// mock is ever reached. Locally a .env happened to supply them; CI has none, so
// the suite names them itself. The client is mocked, so the values are inert.
process.env.GOOGLE_CLOUD_KEY_FILE ||= '/dev/null';
process.env.GOOGLE_CLOUD_PROJECT_ID ||= 'test-project';
const mockTextDetection = jest.fn();
const mockLabelDetection = jest.fn();
jest.mock('@google-cloud/vision', () => ({
  ImageAnnotatorClient: jest.fn(() => ({
    textDetection: mockTextDetection,
    labelDetection: mockLabelDetection,
  })),
}));

jest.mock('../../src/services/openFoodFactsService', () => ({
  fetchProductByBarcode: jest.fn(),
  isValidBarcode: jest.fn(() => true),
}));

jest.mock('../../src/services/productCacheService', () => ({
  getCachedProduct: jest.fn(() => Promise.resolve(null)),
  cacheProduct: jest.fn(() => Promise.resolve(undefined)),
}));

jest.mock('../../src/services/expirationService', () => ({
  predictExpiration: jest.fn(),
}));

jest.mock('../../src/utils/imageProcessor', () => ({
  validateImage: jest.fn(() => ({ valid: true })),
  optimizeForOCR: jest.fn((image: string) => Promise.resolve(image)),
}));

jest.mock('../../src/utils/aiBilling', () => ({
  billVisionCall: jest.fn(),
  GOOGLE_VISION_MODEL: 'google-vision',
  installAiBilling: jest.fn((client: any) => client),
  billSpend: jest.fn(),
}));

jest.mock('../../src/utils/paidCallGuard', () => ({
  guardRawCall: jest.fn(() => Promise.resolve({ userId: 'user-1', periodMonth: '2026-10-01', amountEur: 0.0028 })),
  isPaidCallBlocked: jest.fn(() => false),
}));

jest.mock('../../src/services/categorizationService', () => ({
  categorizeItem: jest.fn(),
}));

import express from 'express';
import request from 'supertest';

import ocrRoutes from '../../src/routes/ocrRoutes';
import { hasAiConsent } from '../../src/utils/aiConsent';
import { getUserTier } from '../../src/utils/userTier';
import { fetchProductByBarcode } from '../../src/services/openFoodFactsService';
import { predictExpiration } from '../../src/services/expirationService';
import { optimizeForOCR } from '../../src/utils/imageProcessor';
import { billVisionCall } from '../../src/utils/aiBilling';

const mockHasAiConsent = hasAiConsent as jest.Mock;
const mockGetUserTier = getUserTier as jest.Mock;
const mockFetchProduct = fetchProductByBarcode as jest.Mock;
const mockPredictExpiration = predictExpiration as jest.Mock;
const mockOptimize = optimizeForOCR as jest.Mock;
const mockBillVisionCall = billVisionCall as jest.Mock;

const signedIn = express();
signedIn.use(express.json({ limit: '10mb' }));
signedIn.use((req: any, _res, next) => {
  req.user = { id: 'user-1' };
  next();
});
signedIn.use('/api/ocr', ocrRoutes);

/** A photo, which is what the image fallthrough to Google Vision needs. */
const PHOTO = 'data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAA';
/** A decoded barcode, which is what the app actually sends. */
const BARCODE = '4820001234567';

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchProduct.mockResolvedValue({
    name: 'Morshynska Mineral Water',
    brand: 'Morshynska',
    category: 'beverages',
    quantity: '1.5 L',
  });
});

describe('POST /api/ocr/barcode — a photo from a user who declined AI', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(false));

  it('is refused with the same 403 the middleware returns', async () => {
    const r = await request(signedIn).post('/api/ocr/barcode').send({ image: PHOTO });

    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ success: false, code: 'AI_CONSENT_REQUIRED' });
  });

  it('never reaches Google Vision', async () => {
    await request(signedIn).post('/api/ocr/barcode').send({ image: PHOTO });

    expect(mockTextDetection).not.toHaveBeenCalled();
    expect(mockLabelDetection).not.toHaveBeenCalled();
    // The step immediately before the Vision call. Refused earlier than this,
    // the photo was never even prepared for sending.
    expect(mockOptimize).not.toHaveBeenCalled();
  });
});

describe('POST /api/ocr/barcode — a barcode from that same user', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(false));

  it('is still answered from Open Food Facts', async () => {
    const r = await request(signedIn).post('/api/ocr/barcode').send({ image: BARCODE });

    expect(r.status).toBe(200);
    expect(mockFetchProduct).toHaveBeenCalledWith(BARCODE);
    expect(r.body.data).toMatchObject({ barcode: BARCODE, modelUsed: 'barcode-direct+openfoodfacts' });
    // `brand` reaches the response unmodified, so it is the field that shows the
    // Open Food Facts record is what answered.
    expect(r.body.data.product).toMatchObject({ brand: 'Morshynska', source: 'barcode_scan' });
  });

  it('touches no model on the way', async () => {
    await request(signedIn).post('/api/ocr/barcode').send({ image: BARCODE });

    expect(mockTextDetection).not.toHaveBeenCalled();
    // The expiration estimate asks a model for a shelf life. Without consent the
    // product still comes back, dated from the static table instead.
    expect(mockPredictExpiration).not.toHaveBeenCalled();
  });
});

describe('POST /api/ocr/barcode — with consent', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(true));

  it('estimates expiration for a barcode, as it did before the gate', async () => {
    mockPredictExpiration.mockResolvedValue({ estimatedExpirationDate: '2026-12-01' });

    const r = await request(signedIn).post('/api/ocr/barcode').send({ image: BARCODE });

    expect(r.status).toBe(200);
    expect(mockPredictExpiration).toHaveBeenCalled();
    expect(r.body.data.product).toMatchObject({ expiration_date: '2026-12-01' });
  });

  it('lets a photo through to Vision', async () => {
    mockTextDetection.mockResolvedValue([{ textAnnotations: [{ description: BARCODE }] }]);
    mockLabelDetection.mockResolvedValue([{ labelAnnotations: [{ description: 'water' }] }]);

    await request(signedIn).post('/api/ocr/barcode').send({ image: PHOTO });

    expect(mockOptimize).toHaveBeenCalled();
  });

  it('skips the label call, and its bill, when the photo shows a readable barcode', async () => {
    mockTextDetection.mockResolvedValue([{ textAnnotations: [{ description: BARCODE }] }]);

    await request(signedIn).post('/api/ocr/barcode').send({ image: PHOTO });

    expect(mockTextDetection).toHaveBeenCalledTimes(1);
    expect(mockLabelDetection).not.toHaveBeenCalled();
    expect(mockBillVisionCall).toHaveBeenCalledTimes(1);
    // One unit, settled against the reservation the guard made for it.
    expect(mockBillVisionCall).toHaveBeenCalledWith(1, expect.objectContaining({ userId: 'user-1' }));
  });

  it('asks Vision for labels only when no barcode could be read, to name the product', async () => {
    mockTextDetection.mockResolvedValue([{ textAnnotations: [{ description: 'no digits here' }] }]);
    mockLabelDetection.mockResolvedValue([{ labelAnnotations: [{ description: 'water' }] }]);

    await request(signedIn).post('/api/ocr/barcode').send({ image: PHOTO });

    expect(mockLabelDetection).toHaveBeenCalledTimes(1);
    expect(mockBillVisionCall).toHaveBeenCalledTimes(2);
  });
});

describe('POST /api/ocr/barcode — a consenting user on a plan without paid AI', () => {
  beforeEach(() => mockHasAiConsent.mockResolvedValue(true));

  it.each(['free', 'standard'])('dates a %s barcode from the static table, without the model', async (plan) => {
    mockGetUserTier.mockResolvedValueOnce(plan);

    const r = await request(signedIn).post('/api/ocr/barcode').send({ image: BARCODE });

    expect(r.status).toBe(200);
    expect(mockPredictExpiration).not.toHaveBeenCalled();
    expect(r.body.data.product.expiration_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
