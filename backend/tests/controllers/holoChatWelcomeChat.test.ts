/**
 * The welcome chat on /respond: three messages a new Free account may send to
 * the premium pipeline, once (`welcome: 'chat'`).
 *
 * Runs the real allowance (utils/welcomeAllowance.ts) against a fake
 * `usage_counters` row, so "three, then refused" is the counter's verdict and
 * not a mock's. What has to hold: three answers, a fourth refused with the
 * ordinary feature_locked 403, AI consent first, each model call held to the
 * per-call token allowance with the welcome bypass set for the request only,
 * a failed answer gives its message back, and Standard and Premium chat are
 * as they were.
 */

import { EventEmitter } from 'node:events';

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

/** The account and the `welcome.chat` row, shared with the mocks below. */
const mockDb = { createdAt: '2026-11-02T09:00:00Z', counts: {} as Record<string, number> };

jest.mock('../../src/config/supabase', () => {
  const from = jest.fn(() => {
    let key = '';
    let pending: number | null = null;
    let expected: number | null = null;
    const q: any = {
      select: () => q,
      update: (values: { count: number }) => {
        pending = values.count;
        return q;
      },
      eq: (column: string, value: unknown) => {
        if (column === 'feature_key') key = value as string;
        if (column === 'count') expected = value as number;
        return q;
      },
      maybeSingle: async () => ({ data: { count: mockDb.counts[key] ?? 0 } }),
      then: (resolve: (v: unknown) => void) => {
        if (pending !== null && expected === (mockDb.counts[key] ?? 0)) mockDb.counts[key] = pending;
        resolve({ error: null });
      },
    };
    return q;
  });
  return {
    supabase: {
      from,
      auth: { admin: { getUserById: jest.fn(async () => ({ data: { user: { created_at: mockDb.createdAt } }, error: null })) } },
    },
  };
});

jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: jest.fn(),
  isPremiumUser: jest.fn(() => Promise.resolve(false)),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
  checkAiCostCap: jest.fn(),
  incrementUsageServerBy: jest.fn(() => Promise.resolve(1)),
  incrementUsageServer: jest.fn(async (_userId: string, key: string) => {
    mockDb.counts[key] = (mockDb.counts[key] ?? 0) + 1;
    return mockDb.counts[key];
  }),
  getUsageCount: jest.fn(async (_userId: string, key: string) => mockDb.counts[key] ?? 0),
  usagePeriodStart: () => '1970-01-01',
  featureLimitPeriods: jest.fn(() => ['monthly', 'daily']),
  spendFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
}));

jest.mock('../../src/services/holoMainChatService', () => ({
  respondToMainChat: jest.fn(),
}));

jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(() => Promise.resolve('en')),
}));

jest.mock('../../src/services/holoChatContextService', () => ({ buildContextSnapshot: jest.fn() }));
jest.mock('../../src/services/holoChatIntentRouter', () => ({ routeIntent: jest.fn(), clearCache: jest.fn() }));
jest.mock('../../src/services/holoChatActionExecutor', () => ({ executeAction: jest.fn() }));
jest.mock('../../src/services/holoIntentRouter', () => ({ routeIntent: jest.fn() }));
jest.mock('../../src/services/holoResponseGenerator', () => ({ generateHoloResponse: jest.fn() }));
jest.mock('../../src/services/fridgeSnapshotService', () => ({ buildFridgeSnapshot: jest.fn(), getUserProfile: jest.fn() }));
jest.mock('../../src/services/holoPremiumRecipeMatcher', () => ({
  matchRecipesFromDB: jest.fn(),
  getFallbackRecipesFromDB: jest.fn(),
  hasEnforceableFocus: jest.fn(() => false),
}));
jest.mock('../../src/services/openaiResponseClient', () => ({ callResponsesAPI: jest.fn() }));
jest.mock('../../src/services/holoBasicChatService', () => ({ clearCache: jest.fn() }));
jest.mock('../../src/services/holoChatRecipeEngine', () => ({ searchRecipes: jest.fn(() => Promise.resolve([])) }));

import { holoChatController } from '../../src/controllers/holoChatController';
import { getUserPlan, canUseFeatureServer } from '../../src/utils/userTier';
import { respondToMainChat } from '../../src/services/holoMainChatService';
import { hasAiConsent } from '../../src/utils/aiConsent';
import { WELCOME_FEATURE_KEYS } from '../../src/utils/welcomeAllowance';
import { getAiUsageContext, newActionTokenLedger, runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import { actionTokensLeft } from '../../src/utils/actionTokenBudget';
import { ACTION_TOKEN_LIMITS } from '../../src/config/costGuard';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockCanUse = canUseFeatureServer as jest.Mock;
const mockRespond = respondToMainChat as jest.Mock;
const mockConsent = hasAiConsent as jest.Mock;

const ANSWER = { data: { message: 'Soak the beans overnight.', cards: [] }, meta: { plan: 'premium', model: 'gpt-6-luna' } };
const CHAT_KEY = WELCOME_FEATURE_KEYS.chat;

function makeReq(body: Record<string, unknown> = {}) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: { message: 'Why do my beans stay hard?', welcome: 'chat', ...body },
  } as any;
}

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

/** One request, inside the per-request AI context the app opens for it. */
async function send(body: Record<string, unknown> = {}) {
  const res = makeRes();
  await runWithAiUsageContext(
    { userId: 'user-1', featureKey: 'chat', origin: 'request', actionTokens: newActionTokenLedger(), limitNotices: new Set() },
    () => holoChatController.respond(makeReq(body), res),
  );
  // A release is fire-and-forget on 'finish'; let it land.
  await new Promise((resolve) => setImmediate(resolve));
  return res;
}

const ORIGINAL_FROM = process.env.WELCOME_ALLOWANCE_FROM;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.WELCOME_ALLOWANCE_FROM = '2026-11-01T00:00:00Z';
  mockDb.createdAt = '2026-11-02T09:00:00Z';
  mockDb.counts = {};
  mockGetUserPlan.mockResolvedValue('free');
  mockConsent.mockResolvedValue(true);
  mockRespond.mockResolvedValue(ANSWER);
});

afterAll(() => {
  if (ORIGINAL_FROM === undefined) delete process.env.WELCOME_ALLOWANCE_FROM;
  else process.env.WELCOME_ALLOWANCE_FROM = ORIGINAL_FROM;
});

describe('the welcome chat on Free', () => {
  it('answers three messages with the premium pipeline, once per account, and refuses the fourth', async () => {
    for (const left of [2, 1, 0]) {
      const res = await send();
      expect(res.statusCode).toBe(200);
      expect(res.payload.meta.welcomeChatLeft).toBe(left);
    }
    expect(mockRespond).toHaveBeenCalledTimes(3);
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: true, userPlan: 'free' }));
    expect(mockDb.counts[CHAT_KEY]).toBe(3);

    const fourth = await send();
    expect(fourth.statusCode).toBe(403);
    expect(fourth.payload).toEqual({
      success: false,
      error: 'feature_locked',
      featureKey: 'chat.premium_holo',
      requiredPlan: 'premium',
      message: 'This feature requires the premium plan.',
    });
    expect(mockRespond).toHaveBeenCalledTimes(3);
    expect(mockDb.counts[CHAT_KEY]).toBe(3);
    // Premium's monthly chat allowance is not drawn on.
    expect(mockCanUse).not.toHaveBeenCalledWith('user-1', 'chat.premium_holo');
  });

  it('needs AI consent first, and asking costs no message', async () => {
    mockConsent.mockResolvedValue(false);
    const res = await send();

    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({ success: false, code: 'AI_CONSENT_REQUIRED', featureKey: 'chat.premium_holo' });
    expect(mockRespond).not.toHaveBeenCalled();
    expect(mockDb.counts[CHAT_KEY]).toBeUndefined();
  });

  it('holds each model call to the per-call token allowance, with the welcome bypass on this request', async () => {
    let seen: { welcome?: boolean; perCall?: boolean; left?: { input: number; output: number } } = {};
    mockRespond.mockImplementation(async () => {
      const ctx = getAiUsageContext();
      seen = { welcome: ctx?.welcomeAllowance, perCall: ctx?.actionTokens?.perCall, left: actionTokensLeft() };
      return ANSWER;
    });

    await send();

    expect(seen).toEqual({ welcome: true, perCall: true, left: { ...ACTION_TOKEN_LIMITS } });
    expect(ACTION_TOKEN_LIMITS).toEqual({ input: 1500, output: 1500 });
  });

  it('an ordinary free message gets no bypass and stays on the free pipeline', async () => {
    let welcome: boolean | undefined;
    mockRespond.mockImplementation(async () => {
      welcome = getAiUsageContext()?.welcomeAllowance;
      return ANSWER;
    });

    const res = await send({ welcome: undefined });

    expect(welcome).toBeUndefined();
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: false }));
    expect(res.payload.meta.welcomeChatLeft).toBeUndefined();
    expect(mockDb.counts[CHAT_KEY]).toBeUndefined();
  });

  it("gives the message back when Holo's limit answered instead of the model", async () => {
    mockRespond.mockResolvedValue({ data: { message: 'limit' }, meta: { plan: 'premium', limitReached: true } });
    const res = await send();

    expect(res.statusCode).toBe(200);
    expect(res.payload.meta.welcomeChatLeft).toBeUndefined();
    expect(mockDb.counts[CHAT_KEY]).toBe(0);
  });

  it('gives the message back when the pipeline failed', async () => {
    mockRespond.mockRejectedValue(new Error('provider down'));
    await send();

    expect(mockDb.counts[CHAT_KEY]).toBe(0);
  });

  it('an account created before the welcome date never gets it', async () => {
    mockDb.createdAt = '2026-03-01T09:00:00Z';
    const res = await send();

    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({ error: 'feature_locked', featureKey: 'chat.premium_holo' });
    expect(mockRespond).not.toHaveBeenCalled();
  });
});

describe('paid plans are unchanged', () => {
  it('Standard chat stays on its pipeline, and the flag earns it no model call', async () => {
    mockGetUserPlan.mockResolvedValue('standard');

    const ordinary = await send({ welcome: undefined });
    expect(ordinary.statusCode).toBe(200);
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: false, userPlan: 'standard' }));

    mockRespond.mockClear();
    const flagged = await send();
    expect(flagged.statusCode).toBe(403);
    expect(mockRespond).not.toHaveBeenCalled();
    expect(mockDb.counts[CHAT_KEY]).toBeUndefined();
  });

  it('Premium spends its own allowance and never the welcome one', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    const res = await send();

    expect(res.statusCode).toBe(200);
    expect(mockCanUse).toHaveBeenCalledWith('user-1', 'chat.premium_holo');
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: true, userPlan: 'premium' }));
    expect(res.payload.meta.welcomeChatLeft).toBeUndefined();
    expect(mockDb.counts[CHAT_KEY]).toBeUndefined();
  });
});
