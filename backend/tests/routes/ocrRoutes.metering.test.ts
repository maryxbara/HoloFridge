/**
 * What a scan costs, and what it must not cost.
 *
 * `/product-text` is the second leg of a photo scan: text one of the other OCR
 * routes returned, read back as a structured product. The client used to do that
 * leg by posting a prompt to `/api/chat`, so one scan spent a `scan.*` counter
 * AND one of the user's Holo Chat messages. This route exists to end that, which
 * makes two things worth pinning down rather than describing in a comment:
 *
 * - it is checked against the scan allowance but never charged, because the scan
 *   that produced the text has already been charged;
 * - nothing on the path spends a chat message.
 *
 * `/receipt` is here for the other half of the same fix: the client now reads
 * receipts through it instead of chat, so it has to actually charge the scan —
 * the route declared `incrementAfter` but the controller never called
 * `recordUsage`, which made the endpoint free.
 */

jest.mock('../../src/middlewares/featureFlagMiddleware', () => ({
  requireFeatureFlag: () => (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../../src/middlewares/receiptScanGuard', () => ({
  RECEIPT_SCANNING_ENABLED: true,
  requireReceiptScanning: (_req: any, _res: any, next: any) => next(),
  assertReceiptScanningEnabled: () => undefined,
}));

// The entitlement middleware is otherwise real — this suite is about the
// counters it charges. Only the consent gate is stubbed, which would otherwise
// refuse every scan here: it reads `user_settings` through a Supabase client
// that is not mocked, and an unreadable consent record correctly means "no".
jest.mock('../../src/middlewares/entitlementMiddleware', () => ({
  ...jest.requireActual('../../src/middlewares/entitlementMiddleware'),
  requireAiConsent: () => (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserTier: jest.fn(() => Promise.resolve('premium')),
  getUserPlan: jest.fn(() => Promise.resolve('premium')),
  canUseFeatureServer: jest.fn(),
  checkAiCostCap: jest.fn(() => Promise.resolve({ allowed: true })),
  featureLimitPeriods: jest.fn(() => ['monthly']),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
}));

jest.mock('../../src/services/ocrService', () => ({
  ocrService: {
    scanBarcode: jest.fn(),
    scanProductPhoto: jest.fn(),
    ocrImage: jest.fn(() => Promise.resolve('MILK 1L 2.99')),
    scanNutritionLabel: jest.fn(),
  },
}));

jest.mock('../../src/services/receiptService', () => ({
  parseReceipt: jest.fn(),
  validateReceiptData: jest.fn(() => ({ valid: true, errors: [] })),
}));

jest.mock('../../src/services/scanTextService', () => ({
  classifyProductFromText: jest.fn(),
}));

// Imported by neither the routes nor the controller under test. Mocked so the
// assertion below is about this path and not about a coincidence.
jest.mock('../../src/utils/premiumChatAllowance', () => ({
  PREMIUM_CHAT_FEATURE_KEY: 'chat.premium_holo',
  spendPremiumChatMessage: jest.fn(),
}));

import express from 'express';
import request from 'supertest';

import ocrRoutes from '../../src/routes/ocrRoutes';
import { canUseFeatureServer, incrementUsageServer } from '../../src/utils/userTier';
import { parseReceipt } from '../../src/services/receiptService';
import { classifyProductFromText } from '../../src/services/scanTextService';
import { spendPremiumChatMessage } from '../../src/utils/premiumChatAllowance';

const mockCanUseFeature = canUseFeatureServer as jest.Mock;
const mockIncrement = incrementUsageServer as jest.Mock;
const mockParseReceipt = parseReceipt as jest.Mock;
const mockClassify = classifyProductFromText as jest.Mock;
const mockSpendChatMessage = spendPremiumChatMessage as jest.Mock;

/** Signed in, the way `authMiddleware` leaves the request. */
const signedIn = express();
signedIn.use((req: any, _res, next) => {
  req.user = { id: 'user-1' };
  next();
});
signedIn.use('/api/ocr', ocrRoutes);

/** No user on the request, the way a missing or bad token leaves it. */
const anonymous = express();
anonymous.use('/api/ocr', ocrRoutes);

beforeEach(() => {
  jest.clearAllMocks();
  mockCanUseFeature.mockResolvedValue({ allowed: true, planId: 'premium' });
  mockClassify.mockResolvedValue({
    name: 'Milk',
    category: 'dairy_eggs',
    location: 'fridge',
    quantity: 1,
    unit: 'L',
    expiration_date: null,
    is_open: false,
    price_per_unit: 2.99,
  });
  mockParseReceipt.mockResolvedValue({ products: [{ name: 'Milk', quantity: 1, unit: 'L' }] });
});

describe('POST /api/ocr/product-text', () => {
  it('refuses an anonymous caller without reaching a model', async () => {
    const r = await request(anonymous).post('/api/ocr/product-text').send({ text: 'MILK 1L' });

    expect(r.status).toBe(401);
    expect(mockClassify).not.toHaveBeenCalled();
  });

  it('is checked against the photo scan allowance', async () => {
    const r = await request(signedIn).post('/api/ocr/product-text').send({ text: 'MILK 1L' });

    expect(r.status).toBe(200);
    expect(r.body.data.product).toMatchObject({ name: 'Milk' });
    expect(mockCanUseFeature).toHaveBeenCalledWith('user-1', 'scan.photo');
  });

  it('does not charge the scan a second time', async () => {
    // The photo, barcode or label call that produced this text already spent the
    // counter. Counting here would bill one user action twice.
    await request(signedIn).post('/api/ocr/product-text').send({ text: 'MILK 1L' });

    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it('stops at a spent photo allowance, before the model call', async () => {
    mockCanUseFeature.mockResolvedValue({
      allowed: false,
      reason: 'limit_reached',
      limit: 80,
      used: 80,
      period: 'monthly',
    });

    const r = await request(signedIn).post('/api/ocr/product-text').send({ text: 'MILK 1L' });

    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ featureKey: 'scan.photo' });
    expect(mockClassify).not.toHaveBeenCalled();
  });

  it('spends no chat message — that is the whole point of the route', async () => {
    await request(signedIn).post('/api/ocr/product-text').send({ text: 'MILK 1L' });

    expect(mockSpendChatMessage).not.toHaveBeenCalled();
  });
});

describe('POST /api/ocr/receipt', () => {
  it('charges the receipt scan once, and to the receipt key', async () => {
    const r = await request(signedIn).post('/api/ocr/receipt').send({ image: 'data:image/jpeg;base64,AAAA' });

    expect(r.status).toBe(200);
    expect(mockCanUseFeature).toHaveBeenCalledWith('user-1', 'scan.receipt');
    expect(mockIncrement).toHaveBeenCalledTimes(1);
    expect(mockIncrement).toHaveBeenCalledWith('user-1', 'scan.receipt', 'monthly');
  });

  it('charges nothing when the parse found no products', async () => {
    // The client falls back to plain OCR when this happens, and that call is
    // charged instead — so a receipt costs one scan either way, never two.
    mockParseReceipt.mockResolvedValue({ products: [] });

    const r = await request(signedIn).post('/api/ocr/receipt').send({ image: 'data:image/jpeg;base64,AAAA' });

    expect(r.status).toBe(200);
    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it('refuses an anonymous caller without reaching Vision', async () => {
    const r = await request(anonymous).post('/api/ocr/receipt').send({ image: 'data:image/jpeg;base64,AAAA' });

    expect(r.status).toBe(401);
    expect(mockParseReceipt).not.toHaveBeenCalled();
  });

  it('spends no chat message', async () => {
    await request(signedIn).post('/api/ocr/receipt').send({ image: 'data:image/jpeg;base64,AAAA' });

    expect(mockSpendChatMessage).not.toHaveBeenCalled();
  });
});
