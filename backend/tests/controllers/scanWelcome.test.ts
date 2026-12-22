/**
 * The welcome scan on /item/multi-photo and /item/photo: spent only when the
 * scan found something. A scan that came back with zero products gives the
 * allowance back, so the new user still has their one scan. Premium is charged
 * its own counter either way.
 *
 * Runs the real gate and the real allowance against one in-memory
 * `usage_counters` row; only the scan pipeline is stubbed.
 */

import { EventEmitter } from 'node:events';

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const mockRow = { count: 0 };

jest.mock('../../src/config/supabase', () => {
  const from = () => {
    let pending: number | null = null;
    let expected: number | null = null;
    const q: any = {
      select: () => q,
      update: (values: { count: number }) => {
        pending = values.count;
        return q;
      },
      eq: (column: string, value: unknown) => {
        if (column === 'count') expected = value as number;
        return q;
      },
      maybeSingle: async () => ({ data: { count: mockRow.count } }),
      then: (resolve: (v: unknown) => void) => {
        if (pending !== null && expected === mockRow.count) mockRow.count = pending;
        resolve({ error: null });
      },
    };
    return q;
  };
  const getUserById = async () => ({ data: { user: { created_at: '2026-11-02T09:00:00Z' } }, error: null });
  return { supabase: { from, auth: { admin: { getUserById } } } };
});

jest.mock('../../src/utils/userTier', () => ({
  canUseFeatureServer: jest.fn(),
  checkAiCostCap: jest.fn(),
  featureLimitPeriods: jest.fn(() => ['monthly']),
  incrementUsageServer: jest.fn(async (_u: string, key: string) => (key === 'welcome.scan' ? ++mockRow.count : 1)),
  getUsageCount: jest.fn(async (_u: string, key: string) => (key === 'welcome.scan' ? mockRow.count : 0)),
  usagePeriodStart: () => '2024-01-01',
  getUserPlan: jest.fn(async () => 'free'),
  getUserTier: jest.fn(async () => 'free'),
  noteFeatureUsage: jest.fn(),
}));

jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(async () => 'en'),
  resolveUnits: jest.fn(async () => 'metric'),
}));

jest.mock('../../src/services/scan/scanPipeline', () => ({
  processScan: jest.fn(),
  processPhotoScan: jest.fn(),
  processBarcodeScan: jest.fn(),
  processReceiptScan: jest.fn(),
  processMultiPhotoScan: jest.fn(),
}));

import { requireFeature } from '../../src/middlewares/entitlementMiddleware';
import { scanController } from '../../src/controllers/scanController';
import { processMultiPhotoScan, processPhotoScan } from '../../src/services/scan/scanPipeline';
import { canUseFeatureServer, incrementUsageServer } from '../../src/utils/userTier';
import { welcomeAvailability } from '../../src/utils/welcomeAllowance';
import { runWithAiUsageContext } from '../../src/utils/aiUsageContext';

const mockCanUse = canUseFeatureServer as jest.Mock;
const mockIncrement = incrementUsageServer as jest.Mock;

const PLAN_LOCKED = { allowed: false, reason: 'plan_locked', requiredPlan: 'premium', planId: 'free' };
const NOTHING = { status: 'ok', confidence: 0, drafts: [] };
const FOUND = { status: 'ok', confidence: 0.9, drafts: [{ name: 'Milk' }] };

const ROUTES = [
  {
    path: '/item/multi-photo',
    featureKey: 'scan.multi_scan',
    pipeline: processMultiPhotoScan as jest.Mock,
    handler: scanController.scanMultiPhoto,
  },
  {
    path: '/item/photo',
    featureKey: 'scan.photo',
    pipeline: processPhotoScan as jest.Mock,
    handler: scanController.scanProductPhoto,
  },
];

function makeRes() {
  const res: any = new EventEmitter();
  res.statusCode = 200;
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((payload: unknown) => {
    res.payload = payload;
    res.emit('finish');
    return res;
  });
  return res;
}

async function scan(route: (typeof ROUTES)[number]) {
  const gate = requireFeature(route.featureKey, { incrementAfter: true, isAi: true, welcome: 'scan' });
  const req: any = { user: { id: 'u1' }, body: { image: 'aGVsbG8=' }, query: {} };
  const res = makeRes();
  let handled: Promise<unknown> = Promise.resolve();
  await runWithAiUsageContext({ userId: 'u1', featureKey: 'x', origin: 'request' }, async () => {
    await gate(req, res, () => {
      handled = route.handler(req, res);
    });
    await handled;
  });
  // The release on 'finish' is fire-and-forget.
  await new Promise((resolve) => setImmediate(resolve));
  return res;
}

const welcomeScanLeft = async () => (await welcomeAvailability('u1', 'free')).scan;

beforeAll(() => {
  process.env.WELCOME_ALLOWANCE_FROM = '2026-11-01T00:00:00Z';
});

afterAll(() => {
  delete process.env.WELCOME_ALLOWANCE_FROM;
});

beforeEach(() => {
  jest.clearAllMocks();
  mockRow.count = 0;
  mockCanUse.mockResolvedValue(PLAN_LOCKED);
});

describe.each(ROUTES)('the welcome scan on $path', (route) => {
  it('is given back when the scan found zero products', async () => {
    route.pipeline.mockResolvedValue(NOTHING);

    const res = await scan(route);

    expect(res.statusCode).toBe(200);
    expect(route.pipeline).toHaveBeenCalledTimes(1);
    expect(mockRow.count).toBe(0);
    expect(await welcomeScanLeft()).toBe(true);
  });

  it('is spent when the scan found products', async () => {
    route.pipeline.mockResolvedValue(FOUND);

    const res = await scan(route);

    expect(res.statusCode).toBe(200);
    expect(mockRow.count).toBe(1);
    expect(await welcomeScanLeft()).toBe(false);
  });

  it('after an empty scan, the next one is still let through', async () => {
    route.pipeline.mockResolvedValueOnce(NOTHING).mockResolvedValueOnce(FOUND);

    await scan(route);
    const res = await scan(route);

    expect(res.statusCode).toBe(200);
    expect(route.pipeline).toHaveBeenCalledTimes(2);
    expect(await welcomeScanLeft()).toBe(false);
  });
});

describe.each(ROUTES)('Premium on $path is unchanged', (route) => {
  beforeEach(() => mockCanUse.mockResolvedValue({ allowed: true, planId: 'premium' }));

  it.each([
    ['zero products', NOTHING],
    ['products found', FOUND],
  ])('is charged its own counter for %s and never touches the welcome one', async (_label, result) => {
    route.pipeline.mockResolvedValue(result);

    await scan(route);

    expect(mockIncrement).toHaveBeenCalledWith('u1', route.featureKey, 'monthly');
    expect(mockIncrement).not.toHaveBeenCalledWith('u1', 'welcome.scan', 'total');
    expect(mockRow.count).toBe(0);
  });
});
