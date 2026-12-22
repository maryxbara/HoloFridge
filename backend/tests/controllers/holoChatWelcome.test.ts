/**
 * The welcome recipe on /respond: a Free or Standard user's one AI recipe from
 * the products they picked, answered by the premium pipeline.
 *
 * Asked for explicitly (`welcome: 'recipe'` with focus products), so ordinary
 * free chat never spends it. AI consent is still required, a second attempt
 * gets the ordinary feature_locked 403, and the allowance is spent only when a
 * recipe actually came back. Premium chat does not look at it.
 */

import { EventEmitter } from 'node:events';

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
  isPremiumUser: jest.fn(() => Promise.resolve(false)),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
  checkAiCostCap: jest.fn(),
  incrementUsageServerBy: jest.fn(() => Promise.resolve(1)),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
  featureLimitPeriods: jest.fn(() => ['monthly', 'daily']),
  spendFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
}));

jest.mock('../../src/utils/welcomeAllowance', () => ({
  reserveWelcome: jest.fn(),
  releaseWelcome: jest.fn(async () => {}),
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
import { releaseWelcome, reserveWelcome } from '../../src/utils/welcomeAllowance';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockCanUse = canUseFeatureServer as jest.Mock;
const mockRespond = respondToMainChat as jest.Mock;
const mockConsent = hasAiConsent as jest.Mock;
const mockReserve = reserveWelcome as jest.Mock;
const mockRelease = releaseWelcome as jest.Mock;

const RECIPE_REPLY = { data: { message: 'here', cards: [{ type: 'recipe', title: 'Omelette' }] }, meta: {} };
const PROSE_REPLY = { data: { message: 'nothing to cook here', cards: [] }, meta: {} };

function makeReq(body: Record<string, unknown> = {}) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: {
      message: 'Create a recipe using only these ingredients from my fridge: eggs, spinach.',
      focusIngredients: ['eggs', 'spinach'],
      welcome: 'recipe',
      ...body,
    },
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

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserPlan.mockResolvedValue('free');
  mockConsent.mockResolvedValue(true);
  mockReserve.mockResolvedValue(true);
  mockRespond.mockResolvedValue(RECIPE_REPLY);
});

describe.each(['free', 'standard'])('the welcome recipe on %s', (plan) => {
  beforeEach(() => mockGetUserPlan.mockResolvedValue(plan));

  it('is answered by the premium pipeline and stays spent when a recipe came back', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(mockReserve).toHaveBeenCalledWith('user-1', plan, 'recipe');
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: true, userPlan: plan }));
    expect(res.statusCode).toBe(200);
    expect(mockRelease).not.toHaveBeenCalled();
    // The premium chat allowance is Premium's; the welcome recipe does not draw on it.
    expect(mockCanUse).not.toHaveBeenCalledWith('user-1', 'chat.premium_holo');
  });

  it('is given back when the answer had no recipe in it', async () => {
    mockRespond.mockResolvedValue(PROSE_REPLY);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(200);
    expect(mockRelease).toHaveBeenCalledWith('user-1', 'recipe');
  });

  it('is given back when the pipeline failed', async () => {
    mockRespond.mockRejectedValue(new Error('provider down'));
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(mockRelease).toHaveBeenCalledWith('user-1', 'recipe');
  });

  it('a second attempt gets the normal Premium upsell and reaches no model', async () => {
    mockReserve.mockResolvedValue(false);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({
      error: 'feature_locked',
      featureKey: 'recipes.ai_generate_from_products',
      requiredPlan: 'premium',
    });
    expect(mockRespond).not.toHaveBeenCalled();
  });

  it('still needs AI consent, and asking costs nothing', async () => {
    mockConsent.mockResolvedValue(false);
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(res.statusCode).toBe(403);
    expect(res.payload).toMatchObject({ code: 'AI_CONSENT_REQUIRED' });
    expect(mockReserve).not.toHaveBeenCalled();
    expect(mockRespond).not.toHaveBeenCalled();
  });
});

describe('ordinary chat never spends it', () => {
  it('free chat without the welcome flag stays on the free pipeline', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ welcome: undefined }), res);

    expect(mockReserve).not.toHaveBeenCalled();
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: false }));
  });

  it('the flag without focus products is ignored', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ focusIngredients: undefined }), res);

    expect(mockReserve).not.toHaveBeenCalled();
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: false }));
  });

  it('Premium is unchanged: its own allowance, never the welcome one', async () => {
    mockGetUserPlan.mockResolvedValue('premium');
    const res = makeRes();

    await holoChatController.respond(makeReq(), res);

    expect(mockReserve).not.toHaveBeenCalled();
    expect(mockCanUse).toHaveBeenCalledWith('user-1', 'chat.premium_holo');
    expect(mockRespond).toHaveBeenCalledWith(expect.objectContaining({ isPremium: true, userPlan: 'premium' }));
  });
});
