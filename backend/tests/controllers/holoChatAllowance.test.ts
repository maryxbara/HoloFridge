/**
 * The monthly chat allowance on /respond.
 *
 * Premium chat is the one branch of this endpoint that reaches a model, so it
 * is the one branch that spends the 1200/month allowance. Free and standard
 * answer from the deterministic pipeline at no AI cost and must keep working
 * whatever the counter says — which is why the check lives in the controller
 * and not in route middleware, and why "free chat is never charged" is a test
 * and not a comment.
 *
 * The pipeline itself is mocked away: what matters here is who gets charged,
 * who gets refused, and that a refusal costs nothing.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: jest.fn(),
  isPremiumUser: jest.fn(() => Promise.resolve(true)),
  canUseFeatureServer: jest.fn(),
  incrementUsageServerBy: jest.fn(() => Promise.resolve(1)),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
  // Premium chat declares a monthly quota and a daily guard; the controller
  // charges every window the matrix names, so the mock has to name them too.
  featureLimitPeriods: jest.fn(() => ['monthly', 'daily']),
  spendFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
}));

jest.mock('../../src/services/holoMainChatService', () => ({
  respondToMainChat: jest.fn(() =>
    Promise.resolve({ data: { message: 'answer' }, meta: {} }),
  ),
}));

jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(() => Promise.resolve('en')),
}));

jest.mock('../../src/services/holoChatContextService', () => ({
  buildContextSnapshot: jest.fn(),
}));

jest.mock('../../src/services/holoChatIntentRouter', () => ({
  routeIntent: jest.fn(),
  clearCache: jest.fn(),
}));

jest.mock('../../src/services/holoChatActionExecutor', () => ({
  executeAction: jest.fn(),
}));

jest.mock('../../src/services/holoIntentRouter', () => ({
  routeIntent: jest.fn(),
}));

jest.mock('../../src/services/holoResponseGenerator', () => ({
  generateHoloResponse: jest.fn(),
}));

jest.mock('../../src/services/fridgeSnapshotService', () => ({
  buildFridgeSnapshot: jest.fn(),
  getUserProfile: jest.fn(),
}));

jest.mock('../../src/services/holoPremiumRecipeMatcher', () => ({
  matchRecipesFromDB: jest.fn(),
  getFallbackRecipesFromDB: jest.fn(),
  hasEnforceableFocus: jest.fn(() => false),
}));

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

jest.mock('../../src/services/holoBasicChatService', () => ({
  clearCache: jest.fn(),
}));

jest.mock('../../src/services/holoChatRecipeEngine', () => ({
  searchRecipes: jest.fn(() => Promise.resolve([])),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import {
  getUserPlan,
  canUseFeatureServer,
  incrementUsageServer,
} from '../../src/utils/userTier';
import { respondToMainChat } from '../../src/services/holoMainChatService';
import { hasAiConsent } from '../../src/utils/aiConsent';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockCanUseFeature = canUseFeatureServer as jest.Mock;
const mockIncrement = incrementUsageServer as jest.Mock;
const mockRespondToMainChat = respondToMainChat as jest.Mock;
const mockHasAiConsent = hasAiConsent as jest.Mock;

function makeReq() {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: { message: "what's in my fridge?" },
  } as any;
}

function makeRes() {
  const res: any = { statusCode: 200, payload: undefined };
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

beforeEach(() => {
  jest.clearAllMocks();
  mockCanUseFeature.mockResolvedValue({ allowed: true });
  mockRespondToMainChat.mockResolvedValue({ data: { message: 'answer' }, meta: {} });
  mockHasAiConsent.mockResolvedValue(true);
});

describe('premium chat allowance', () => {
  it('charges one message to every window the matrix declares', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(mockCanUseFeature).toHaveBeenCalledWith('user-1', 'chat.premium_holo');
    // Both, not just the month: charging one of two caps would leave the other
    // permanently unreached.
    expect(mockIncrement).toHaveBeenCalledWith('user-1', 'chat.premium_holo', 'monthly');
    expect(mockIncrement).toHaveBeenCalledWith('user-1', 'chat.premium_holo', 'daily');
    expect(res.statusCode).toBe(200);
  });

  it('tells the client which window was spent, so it can promise the right reset', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    mockCanUseFeature.mockResolvedValue({
      allowed: false,
      reason: 'limit_reached',
      limit: 150,
      used: 150,
      period: 'daily',
    });
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(429);
    expect(res.payload).toMatchObject({ period: 'daily', limit: 150 });
  });

  it('refuses the message once the allowance is spent, before any model call', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    mockCanUseFeature.mockResolvedValue({
      allowed: false,
      reason: 'limit_reached',
      limit: 1200,
      used: 1200,
    });
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(429);
    expect(res.payload).toMatchObject({
      success: false,
      code: 'usage_limit_reached',
      feature: 'chat.premium_holo',
      limit: 1200,
      used: 1200,
    });
    // The point of checking on the way in: nothing downstream ran.
    expect(mockRespondToMainChat).not.toHaveBeenCalled();
    expect(mockIncrement).not.toHaveBeenCalled();
  });

  it('refuses when the AI cost cap is hit, not just the message count', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    mockCanUseFeature.mockResolvedValue({ allowed: false, reason: 'ai_cost_cap' });
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(429);
    expect(mockRespondToMainChat).not.toHaveBeenCalled();
  });
});

describe.each(['free', 'standard'])('%s chat', (plan) => {
  it('is never charged and never refused — the pipeline costs nothing', async () => {
    mockGetUserPlan.mockResolvedValue(plan);
    // Even with the allowance exhausted, this plan does not consult it.
    mockCanUseFeature.mockResolvedValue({ allowed: false, reason: 'limit_reached' });
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(mockCanUseFeature).not.toHaveBeenCalled();
    expect(mockIncrement).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(mockRespondToMainChat).toHaveBeenCalled();
  });

  it('answers a user who declined AI, and never asks whether they consented', async () => {
    mockGetUserPlan.mockResolvedValue(plan);
    mockHasAiConsent.mockResolvedValue(false);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    // The whole reason consent is checked here and not as route middleware:
    // this branch reaches no model, so there is nothing to permit, and asking
    // would only cost a query on the app's chattiest endpoint.
    expect(mockHasAiConsent).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(mockRespondToMainChat).toHaveBeenCalled();
  });
});

/**
 * Consent, on the one branch that reaches a model.
 *
 * These sit next to the allowance tests because the ordering is the point: a
 * refusal has to land before `spendPremiumChatMessage`, or saying no to AI would
 * quietly cost the user a message out of the 1200 they paid for.
 */
describe('premium chat consent', () => {
  it('refuses with AI_CONSENT_REQUIRED, spending nothing and calling no model', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    mockHasAiConsent.mockResolvedValue(false);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({
      success: false,
      code: 'AI_CONSENT_REQUIRED',
    });
    expect(mockCanUseFeature).not.toHaveBeenCalled();
    expect(mockIncrement).not.toHaveBeenCalled();
    expect(mockRespondToMainChat).not.toHaveBeenCalled();
  });

  it('lets the message through once consent is given', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    mockHasAiConsent.mockResolvedValue(true);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(200);
    expect(mockRespondToMainChat).toHaveBeenCalled();
  });
});
