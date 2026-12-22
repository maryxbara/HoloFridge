/**
 * Every Add Item method follows the Holo per-call limits — voice, photo,
 * Multi-Scan, receipt and the barcode/photo text follow-ups: the text that
 * reaches the model fits PROMPT_TOKEN_BUDGET and the answer is capped at
 * 1,500 output tokens. Scans send one image per call; the image's own tokens
 * are counted by the provider and are not part of the text budget. Receipts
 * send no image to the model at all: Google Vision reads the text and one
 * text-only call lists the products, so the whole scan fits one call's limits.
 */

const mockCreate = jest.fn();
const mockVision = jest.fn();
const mockOcr = jest.fn();
const mockAiCall = jest.fn();

jest.mock('../../src/config/env', () => ({
  env: { OPENAI_API_KEY: 'test-key', NODE_ENV: 'test', SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-key' },
}));
jest.mock('openai', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: (...a: unknown[]) => mockCreate(...a) } } })),
  toFile: jest.fn(),
}));
jest.mock('../../src/utils/aiBilling.js', () => ({ installAiBilling: (client: unknown) => client, billSpend: jest.fn() }));
jest.mock('../../src/services/visionService.js', () => ({
  analyzeImageWithVision: (...a: unknown[]) => mockVision(...a),
  parseVisionJSON: (t: string) => JSON.parse(t),
}));
jest.mock('../../src/services/ocrService', () => ({ ocrService: { ocrImage: (...a: unknown[]) => mockOcr(...a) } }));
jest.mock('../../src/ai/aiCall.js', () => ({ aiCall: (...a: unknown[]) => mockAiCall(...a) }));
jest.mock('../../src/utils/imageProcessor', () => ({
  validateImage: () => ({ valid: true }),
  optimizeForOCR: async (image: string) => image,
}));
jest.mock('../../src/middlewares/receiptScanGuard.js', () => ({ assertReceiptScanningEnabled: () => undefined }));

import { buildVoiceParsePrompt, parseVoiceItemsService } from '../../src/services/voiceService';
import { buildEnhancedVisionPrompt, buildMultiProductPrompt, extractMultipleProductsFromPhoto } from '../../src/services/scan/enhancedVisionExtractor';
import { buildReceiptParsePrompt, parseReceipt } from '../../src/services/receiptService';
import { buildReceiptExtractionPrompt, processReceiptScan } from '../../src/services/scan/scanPipeline';
import { buildRepairPrompt } from '../../src/services/scan/draftRepairService';
import { classifyProductFromText } from '../../src/services/scanTextService';
import { categorizeItem } from '../../src/services/categorizationService';
import * as aiService from '../../src/services/aiService';
import { estimateTokens, HOLO_CALL_TOKEN_LIMITS, PROMPT_TOKEN_BUDGET, RECEIPT_MAX_PRODUCTS, RECEIPT_TEXT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';

const LANGS = ['en', 'ua', 'uk', 'ru', 'lt', 'ro', 'pl', 'de', 'es', 'it', 'fr'];

beforeEach(() => {
  jest.clearAllMocks();
  mockCreate.mockResolvedValue({ choices: [{ message: { content: '{"items":[{"name":"Milk","quantity":1,"unit":"L"}]}' } }] });
  mockVision.mockResolvedValue({ text: '{"products":[]}', modelUsed: 'gpt-4o-mini-vision', processingTimeMs: 1 });
});

const receiptAnswer = (count: number) => ({
  text: JSON.stringify({
    products: Array.from({ length: count }, (_, i) => ({
      name: `Milk ${i}`, quantity_value: 2, quantity_unit: 'pcs', price_total: 3.98, product_type: 'dairy', storage_hint: 'fridge',
    })),
  }),
  model: 'gpt-6-luna',
  fallbackUsed: false,
});

describe('prompt text fits the input budget in every language', () => {
  it.each(LANGS)('%s', (lang) => {
    expect(estimateTokens(buildVoiceParsePrompt(lang))).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(estimateTokens(buildMultiProductPrompt(lang))).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(estimateTokens(buildEnhancedVisionPrompt(lang))).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(estimateTokens(buildReceiptExtractionPrompt(lang, LONG_RECEIPT))).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
  });
});

describe('receipt text has its own budget', () => {
  // Upper-case receipt lines tokenize denser than the estimate assumes.
  const UPPER = 'BNLS CHKN BRST 2.5KG 12.99 ORG MILK 2% 1L 1.49 LG EGGS 12PK 3.29\n'.repeat(200);

  it('clips the receipt text to RECEIPT_TEXT_TOKEN_BUDGET in both parsers', () => {
    for (const prompt of [buildReceiptParsePrompt(UPPER), buildReceiptExtractionPrompt('en', UPPER)]) {
      const text = prompt.slice(prompt.indexOf('Receipt text:\n') + 'Receipt text:\n'.length);
      expect(estimateTokens(text)).toBeLessThanOrEqual(RECEIPT_TEXT_TOKEN_BUDGET);
      expect(text.length).toBeGreaterThan(0);
    }
  });
});

describe('voice parse', () => {
  it('caps the answer and clips a page-long transcript to the budget', async () => {
    const transcript = 'додай молоко, хліб, сир і ще трохи яблук '.repeat(300);
    await parseVoiceItemsService(transcript, 'Ukrainian', 'premium');

    const req = mockCreate.mock.calls[0][0];
    expect(req.max_tokens).toBe(HOLO_CALL_TOKEN_LIMITS.output);
    const input = req.messages.reduce((n: number, m: { content: string }) => n + estimateTokens(m.content), 0);
    expect(input).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
  });

  it('sends a short transcript whole', async () => {
    await parseVoiceItemsService('milk and bread', 'English', 'premium');
    expect(mockCreate.mock.calls[0][0].messages[1].content).toBe('milk and bread');
  });
});

describe('multi-scan', () => {
  it('asks for at most 1,500 output tokens per image', async () => {
    await extractMultipleProductsFromPhoto('aGVsbG8=', 'en', 'premium');
    expect(mockVision).toHaveBeenCalledTimes(1);
    expect(mockVision.mock.calls[0][3]).toMatchObject({ maxTokens: HOLO_CALL_TOKEN_LIMITS.output });
  });
});

const LONG_RECEIPT = Array.from({ length: 400 }, (_, i) => `ПРОДУКТ НОМЕР ${i} МОЛОКО 2.5% 1L     1 x 1.99   1.99`).join('\n');

describe('receipt scan', () => {
  it('fits a long receipt to the budget, keeping the top where the products are', () => {
    const prompt = buildReceiptParsePrompt(LONG_RECEIPT);
    expect(estimateTokens(prompt)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(prompt).toContain('ПРОДУКТ НОМЕР 0 МОЛОКО 2.5% 1L 1 x 1.99 1.99');
    expect(prompt).not.toContain('ПРОДУКТ НОМЕР 399');
  });

  it('sends a short receipt whole', () => {
    expect(buildReceiptParsePrompt('MILK 1L 1.99\nBREAD 2.49')).toContain('MILK 1L 1.99\nBREAD 2.49');
  });

  const expectOneTextCall = () => {
    expect(mockAiCall).toHaveBeenCalledTimes(1);
    expect(mockVision).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    const [task, payload] = mockAiCall.mock.calls[0];
    expect(task).toBe('legacy_text');
    expect(payload.images).toBeUndefined();
    expect(payload.maxOutputTokens).toBe(HOLO_CALL_TOKEN_LIMITS.output);
    expect(estimateTokens(payload.user)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
  };

  it('Add Item receipt: one text-only call on every tier, no per-product calls', async () => {
    mockOcr.mockResolvedValue(LONG_RECEIPT);
    for (const tier of ['free', 'premium'] as const) {
      jest.clearAllMocks();
      mockAiCall.mockResolvedValue(receiptAnswer(3));
      const result = await parseReceipt('aGVsbG8=', tier);
      expectOneTextCall();
      expect(result.products).toHaveLength(3);
      expect(result.products[0].price_per_unit).toBe(1.99);
    }
  });

  it('Add Item receipt: keeps the first RECEIPT_MAX_PRODUCTS products', async () => {
    mockOcr.mockResolvedValue(LONG_RECEIPT);
    mockAiCall.mockResolvedValue(receiptAnswer(RECEIPT_MAX_PRODUCTS + 15));
    const result = await parseReceipt('aGVsbG8=', 'premium');
    expect(result.products).toHaveLength(RECEIPT_MAX_PRODUCTS);
  });

  it('Scan receipt: one text-only call from the OCR text', async () => {
    mockOcr.mockResolvedValue(LONG_RECEIPT);
    mockAiCall.mockResolvedValue(receiptAnswer(3));
    await processReceiptScan({ imageBase64: 'aGVsbG8=', language: 'en', userTier: 'premium' });
    expectOneTextCall();
    expect(mockAiCall.mock.calls[0][1].user).toContain('ПРОДУКТ НОМЕР 0');
  });

  it('Scan receipt: no text read means no model call', async () => {
    mockOcr.mockResolvedValue('   ');
    const result = await processReceiptScan({ imageBase64: 'aGVsbG8=', language: 'en', userTier: 'free' });
    expect(mockAiCall).not.toHaveBeenCalled();
    expect(result.errors).toContain('NO_PRODUCTS_FOUND');
  });
});

describe('scan follow-ups', () => {
  it('keeps the draft repair inside the budget even for a huge draft', () => {
    const prompt = buildRepairPrompt({ name: 'Milk', evidence_text: 'x'.repeat(20000) } as any, ['category: invalid for location']);
    expect(estimateTokens(prompt)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(prompt).toContain('category: invalid for location');
  });

  it('fits the scanned product text to the budget', async () => {
    const spy = jest.spyOn(aiService, 'callOpenAI').mockResolvedValue('{"name":"Milk"}' as any);
    await classifyProductFromText('Молоко ультрапастеризоване 2,5% жиру '.repeat(200), 'premium');
    const [prompt, opts] = spy.mock.calls[0];
    expect(estimateTokens(prompt)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(opts?.maxTokens).toBeLessThanOrEqual(HOLO_CALL_TOKEN_LIMITS.output);
    spy.mockRestore();
  });

  it('caps the Premium photo categorisation', async () => {
    mockVision.mockResolvedValue({ text: '[]', modelUsed: 'gpt-4o-vision', processingTimeMs: 1 });
    await categorizeItem('', 'premium', { image: 'aGVsbG8=', source: 'scan_photo' } as any).catch(() => undefined);
    expect(mockVision.mock.calls[0][3].maxTokens).toBeLessThanOrEqual(HOLO_CALL_TOKEN_LIMITS.output);
  });
});
