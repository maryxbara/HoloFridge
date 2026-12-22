/**
 * `requireFeature(..., { welcome })`: the gate the welcome scan goes through,
 * which is the same gate a Premium scan goes through.
 *
 * A plan-locked caller with the allowance left gets the request; without it they
 * get the ordinary feature_locked 403 the app already turns into the Premium
 * upsell. A request that did not succeed gives the allowance back; one that did
 * keeps it spent. Premium never reaches the allowance at all.
 */

import { EventEmitter } from 'node:events';

jest.mock('../../src/utils/userTier', () => ({
  canUseFeatureServer: jest.fn(),
  checkAiCostCap: jest.fn(),
  featureLimitPeriods: jest.fn(() => ['monthly']),
  incrementUsageServer: jest.fn(async () => 1),
  getUserPlan: jest.fn(),
  noteFeatureUsage: jest.fn(),
}));

jest.mock('../../src/utils/welcomeAllowance', () => ({
  reserveWelcome: jest.fn(),
  releaseWelcome: jest.fn(async () => {}),
}));

jest.mock('../../src/utils/aiConsent', () => ({ hasAiConsent: jest.fn(async () => true) }));

import { requireFeature } from '../../src/middlewares/entitlementMiddleware';
import { canUseFeatureServer, incrementUsageServer } from '../../src/utils/userTier';
import { releaseWelcome, reserveWelcome } from '../../src/utils/welcomeAllowance';
import { getAiUsageContext, runWithAiUsageContext } from '../../src/utils/aiUsageContext';

const mockCanUse = canUseFeatureServer as jest.Mock;
const mockReserve = reserveWelcome as jest.Mock;
const mockRelease = releaseWelcome as jest.Mock;
const mockIncrement = incrementUsageServer as jest.Mock;

function makeRes() {
  const res: any = new EventEmitter();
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

const PLAN_LOCKED = { allowed: false, reason: 'plan_locked', requiredPlan: 'premium', planId: 'free' };

async function run(gate: ReturnType<typeof requireFeature>, req: any = { user: { id: 'u1' } }) {
  const res = makeRes();
  const next = jest.fn();
  let welcomeFlag: boolean | undefined;
  await runWithAiUsageContext({ userId: 'u1', featureKey: 'x', origin: 'request' }, async () => {
    await gate(req, res, next);
    welcomeFlag = getAiUsageContext()?.welcomeAllowance;
  });
  return { req, res, next, welcomeFlag };
}

const welcomeScan = () => requireFeature('scan.multi_scan', { incrementAfter: true, isAi: true, welcome: 'scan' });

beforeEach(() => {
  jest.clearAllMocks();
  mockCanUse.mockResolvedValue(PLAN_LOCKED);
});

describe('a Free account with the welcome scan left', () => {
  it('is let through, marked for the paid-call guard, and charged nothing else', async () => {
    mockReserve.mockResolvedValue(true);

    const { next, res, welcomeFlag } = await run(welcomeScan());

    expect(mockReserve).toHaveBeenCalledWith('u1', 'free', 'scan');
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(welcomeFlag).toBe(true);
    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it('keeps it spent once the controller records a successful scan', async () => {
    mockReserve.mockResolvedValue(true);
    const { req, res } = await run(welcomeScan());

    await req.recordUsage();
    res.emit('finish');

    expect(mockRelease).not.toHaveBeenCalled();
    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it('gives it back when the scan failed and the controller recorded nothing', async () => {
    mockReserve.mockResolvedValue(true);
    const { res } = await run(welcomeScan());

    res.emit('finish');

    expect(mockRelease).toHaveBeenCalledWith('u1', 'scan');
  });
});

describe('a second attempt, or an account without it', () => {
  it('gets the normal Premium upsell and never reaches the controller', async () => {
    mockReserve.mockResolvedValue(false);

    const { next, res, welcomeFlag } = await run(welcomeScan());

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({ error: 'feature_locked', featureKey: 'scan.multi_scan', requiredPlan: 'premium' });
    expect(welcomeFlag).toBeUndefined();
  });

  it('a route that does not offer it never asks', async () => {
    const { res } = await run(requireFeature('scan.receipt', { incrementAfter: true, isAi: true }));

    expect(mockReserve).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
  });

  it('a spent Premium limit is a limit, not a reason to spend the welcome allowance', async () => {
    mockCanUse.mockResolvedValue({ allowed: false, reason: 'limit_reached', limit: 30, used: 30, planId: 'premium' });

    const { res } = await run(welcomeScan());

    expect(mockReserve).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(429);
  });
});

describe('Premium is unchanged', () => {
  it('is charged its own counter after success and never touches the welcome allowance', async () => {
    mockCanUse.mockResolvedValue({ allowed: true, planId: 'premium' });

    const { req, next, res, welcomeFlag } = await run(welcomeScan());
    await req.recordUsage();
    res.emit('finish');

    expect(next).toHaveBeenCalledTimes(1);
    expect(mockReserve).not.toHaveBeenCalled();
    expect(mockRelease).not.toHaveBeenCalled();
    expect(mockIncrement).toHaveBeenCalledWith('u1', 'scan.multi_scan', 'monthly');
    expect(welcomeFlag).toBeUndefined();
  });
});
