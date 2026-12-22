/**
 * POST /api/scan (barcode and auto modes, and the photo fallback) no longer
 * asks the model for nutrition or shows its numbers. Each detected item is
 * grounded through nutrition/ground.ts and scaled with nutrition/math.ts; an
 * item the databases cannot ground ships `nutrition: null`, never a guess.
 * Price is not guessed either: a model or table figure in USD used to be saved
 * as the item's price for users in every country.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));
jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../../src/utils/userTier', () => ({ getUserTier: jest.fn(async () => 'premium') }));
jest.mock('../../src/services/scan/scanPipeline', () => ({
  processScan: jest.fn(),
  processPhotoScan: jest.fn(),
  processBarcodeScan: jest.fn(),
  processReceiptScan: jest.fn(),
  processMultiPhotoScan: jest.fn(),
}));

jest.mock('@google-cloud/vision', () => ({
  ImageAnnotatorClient: jest.fn(() => {
    throw new Error('no Google Vision in tests');
  }),
}));

const mockVision = jest.fn();
jest.mock('../../src/services/visionService', () => ({
  analyzeImageWithVision: (...a: unknown[]) => mockVision(...a),
  parseVisionJSON: (t: string) => JSON.parse(t),
}));

import { scanController, scanNutritionDeps } from '../../src/controllers/scanController';

const MILK = {
  db_source: 'off',
  db_ref: '4006040052890',
  name: 'Vollmilch 3,5%',
  brand: null,
  kcal_100g: 64,
  protein_100g: 3.3,
  carbs_100g: 4.8,
  fat_100g: 3.5,
  serving_g: null,
  serving_label: null,
  barcode: '4006040052890',
};

const mockGround = jest.fn();
const realGround = scanNutritionDeps.ground;

function makeRes() {
  const res: any = {};
  res.statusCode = 200;
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload: unknown) => {
    res.payload = payload;
    return res;
  });
  return res;
}

async function scanWith(modelItems: unknown[]) {
  mockVision.mockResolvedValue({ text: JSON.stringify({ items: modelItems }), modelUsed: 'test' });
  const req: any = { user: { id: 'u1' }, body: { image: 'aGVsbG8=', mode: 'auto' }, query: {}, recordUsage: jest.fn() };
  const res = makeRes();
  await scanController.scan(req, res);
  return { res, items: res.payload?.data?.items as any[] };
}

beforeAll(() => {
  scanNutritionDeps.ground = mockGround as any;
});
afterAll(() => {
  scanNutritionDeps.ground = realGround;
});
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('/api/scan nutrition', () => {
  it('does not ask the model for nutrition', async () => {
    mockGround.mockResolvedValue({ status: 'unmatched', reason: 'no_match' });
    await scanWith([]);

    const prompt = String(mockVision.mock.calls[0][0]);
    expect(prompt).not.toMatch(/nutrition|calories|protein|carbs|fat/i);
  });

  it('computes nutrition from the database and ignores model numbers', async () => {
    mockGround.mockResolvedValue({ status: 'matched', food: MILK, via: 'off' });
    const { res, items } = await scanWith([
      { name: 'milk', quantity: '1 l', nutrition: { calories: 999, protein: 99, fat: 99, carbs: 99 } },
    ]);

    expect(res.statusCode).toBe(200);
    expect(mockGround).toHaveBeenCalledWith({ name: 'milk', barcode: null, userId: 'u1' }, {});
    expect(items[0]).toMatchObject({
      name: 'milk',
      nutrition: { calories: 640, protein: 33, fat: 35, carbs: 48 },
      nutrition_source: 'db',
    });
  });

  it('ships null, not the model guess, when nothing grounds', async () => {
    mockGround.mockResolvedValue({ status: 'unmatched', reason: 'no_match' });
    const { items } = await scanWith([
      { name: 'homemade soup', quantity: '300 g', nutrition: { calories: 250, protein: 10, fat: 8, carbs: 30 } },
    ]);

    expect(items[0].nutrition).toBeNull();
    expect(items[0].nutrition_source).toBe('unavailable');
  });

  it('looks a visible barcode up and uses the database name for it', async () => {
    mockGround.mockResolvedValue({ status: 'matched', food: MILK, via: 'off' });
    const { items } = await scanWith([{ name: 'milk 4006040052890', quantity: '500 ml' }]);

    expect(mockGround).toHaveBeenCalledWith({ name: 'milk 4006040052890', barcode: '4006040052890', userId: 'u1' }, {});
    expect(items[0]).toMatchObject({ name: 'Vollmilch 3,5%', nutrition: { calories: 320 } });
  });

  it('neither asks for nor returns a guessed price', async () => {
    mockGround.mockResolvedValue({ status: 'unmatched', reason: 'no_match' });
    const { items } = await scanWith([
      { name: 'milk', quantity: '1 l', estimated_price: '$4.99' },
      { name: 'apples', quantity: '1 kg' },
    ]);

    expect(String(mockVision.mock.calls[0][0])).not.toMatch(/price|USD|\$/i);
    expect(items.map((i) => i.estimated_price)).toEqual(['', '']);
  });

  it('keeps the scan when the lookup itself fails', async () => {
    mockGround.mockRejectedValue(new Error('provider down'));
    const { res, items } = await scanWith([{ name: 'apple', quantity: '2 pcs' }]);

    expect(res.statusCode).toBe(200);
    expect(items[0]).toMatchObject({ name: 'apple', nutrition: null, nutrition_source: 'unavailable' });
  });
});
