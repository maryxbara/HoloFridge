/**
 * Scoped chat: what happens when the model answers in the wrong shape.
 *
 * Both scoped panels render from JSON, and for a long time anything unreadable
 * was passed straight through as the message — so a reply like
 * {"answer": "You need 200 g of flour"} reached the user as literal braces on
 * screen. Now a bad answer gets one rewrite attempt, and if that fails too the
 * user gets prose or an apology, never our wire format.
 *
 * holoRepairService is deliberately NOT mocked here: the retry has to be billed
 * to the panel that caused it, and that is only observable through the real call
 * it makes.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const chain: any = {};
      chain.select = jest.fn(() => chain);
      chain.eq = jest.fn(() => chain);
      chain.limit = jest.fn(() => chain);
      chain.upsert = jest.fn(() => Promise.resolve({ data: null, error: null }));
      chain.single = jest.fn(() => Promise.resolve({ data: null, error: { message: 'not found' } }));
      return chain;
    }),
  },
}));

// The premium branch of /respond needs the user's AI consent. These suites are
// about what the pipeline answers, not about who consented, so the answer is yes.
jest.mock('../../src/utils/aiConsent', () => ({
  hasAiConsent: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserPlan: jest.fn(),
  isPremiumUser: jest.fn(() => Promise.resolve(true)),
  canUseFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
  incrementUsageServerBy: jest.fn(() => Promise.resolve(1)),
  incrementUsageServer: jest.fn(() => Promise.resolve(1)),
  // Premium chat declares a monthly quota and a daily guard; the controller
  // charges every window the matrix names, so the mock has to name them too.
  featureLimitPeriods: jest.fn(() => ['monthly', 'daily']),
  spendFeatureServer: jest.fn(() => Promise.resolve({ allowed: true })),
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

jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(() => Promise.resolve('en')),
}));

jest.mock('../../src/services/holoChatRecipeEngine', () => ({
  searchRecipes: jest.fn(() => Promise.resolve([])),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { getUserPlan } from '../../src/utils/userTier';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { HOLO_FALLBACK_COPY } from '../../src/services/holoFallbackCopy';
import { PaidCallBlockedError } from '../../src/utils/paidCallGuard';
import { AiCallError } from '../../src/ai/errors';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockCallResponsesAPI = callResponsesAPI as jest.Mock;

/** Valid JSON, none of the fields we asked for: the old raw-JSON-on-screen bug. */
const WRONG_SHAPE = JSON.stringify({ answer: 'You need 200 g of flour' });
/** Not JSON at all — an answer, just not in the shape we asked for. */
const PROSE = 'I think you need 200 g of flour.';

function fridge() {
  return {
    user: { id: 'user-1', locale: 'en', unitSystem: 'metric' },
    inventory: {
      counts: { fridge: 1, freezer: 0, pantry: 0, longTerm: 0, total: 1 },
      expiringSoon: [],
      expired: [],
      itemsIndex: {
        i1: { id: 'i1', name: 'Flour', quantity: 1, unit: 'kg', location: 'pantry' },
      },
    },
    shoppingList: { count: 0, items: [] },
  } as any;
}

function makeRecipeReq(body: Record<string, unknown> = {}) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: {
      message: 'how much flour does it need?',
      recipeContext: {
        recipe: {
          title: 'Flatbread',
          ingredients: ['Flour', 'Water', 'Salt'],
          steps: ['Mix', 'Rest', 'Bake'],
        },
        offTopicMessage: 'Here I can only help with this recipe.',
      },
      ...body,
    },
  } as any;
}

function makeShoppingReq(body: Record<string, unknown> = {}) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: {
      message: 'how much flour should I buy?',
      shoppingContext: {
        shoppingList: [{ name: 'Flour', quantity: 1, unit: 'kg' }],
        offTopicMessage: 'Here I can only help with your shopping list.',
      },
      ...body,
    },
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

/** Arguments of the second model call — the repair attempt. */
function repairCall() {
  expect(mockCallResponsesAPI).toHaveBeenCalledTimes(2);
  return mockCallResponsesAPI.mock.calls[1][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserPlan.mockResolvedValue('premium');
  mockBuildContextSnapshot.mockResolvedValue(fridge());
});

describe.each([
  {
    scope: 'recipe',
    makeReq: makeRecipeReq,
    answerKey: 'recipeAnswer',
    tokenCap: 700,
    repairIntent: 'RECIPE_SCOPED_REPAIR',
    offTopicReply: 'Here I can only help with this recipe.',
  },
  {
    scope: 'shopping',
    makeReq: makeShoppingReq,
    answerKey: 'shoppingAnswer',
    tokenCap: 900,
    repairIntent: 'SHOPPING_SCOPED_REPAIR',
    offTopicReply: 'Here I can only help with your shopping list.',
  },
])(
  '$scope-scoped chat repair',
  ({ scope, makeReq, answerKey, tokenCap, repairIntent, offTopicReply }) => {
    it('rewrites an answer that used the wrong fields and renders the result as a card', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(WRONG_SHAPE)
        .mockResolvedValueOnce(
          JSON.stringify({ title: 'Flour needed', intro: 'It takes 200 g of flour.' })
        );
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(mockCallResponsesAPI).toHaveBeenCalledTimes(2);
      expect(res.statusCode).toBe(200);
      expect(res.payload.data[answerKey]).toEqual({
        title: 'Flour needed',
        intro: 'It takes 200 g of flour.',
        bullets: [],
        steps: [],
        note: '',
      });
      expect(res.payload.data.message).toBe('Flour needed\nIt takes 200 g of flour.');
      // The shape we asked for never reaches the user as text.
      expect(res.payload.data.message).not.toContain('{');
    });

    it('rewrites prose into the card shape', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(PROSE)
        .mockResolvedValueOnce(JSON.stringify({ title: 'Flour needed', note: '200 g.' }));
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(mockCallResponsesAPI).toHaveBeenCalledTimes(2);
      expect(res.payload.data[answerKey]?.title).toBe('Flour needed');
    });

    it(`bills the retry to the ${scope} panel at the same ceiling as the call it repairs`, async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(WRONG_SHAPE)
        .mockResolvedValueOnce(JSON.stringify({ title: 'Flour needed' }));

      await holoChatController.respond(makeReq(), makeRes());

      const repair = repairCall();
      expect(repair.chatType).toBe(scope);
      expect(repair).not.toHaveProperty('model');
      expect(repair.maxOutputTokens).toBe(tokenCap);
      expect(repair.intent).toBe(repairIntent);
      expect(repair.userId).toBe('user-1');
    });

    it('asks for the scoped card shape, not the main chat response shape', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(WRONG_SHAPE)
        .mockResolvedValueOnce(JSON.stringify({ title: 'Flour needed' }));

      await holoChatController.respond(makeReq(), makeRes());

      const repair = repairCall();
      expect(repair.systemPrompt).toContain('"title": "2-5 word heading for the answer"');
      // The main repair prompt would faithfully rebuild the answer as a card
      // with a mode, which fails scoped validation all over again.
      expect(repair.systemPrompt).not.toContain('HoloChatResponseSchema');
      expect(repair.systemPrompt).not.toContain('message_short');
      // Both the broken answer and the question it answered have to travel.
      expect(repair.userContent).toContain('You need 200 g of flour');
      expect(repair.userContent).toContain('flour');
    });

    it('falls back to the original prose when the rewrite fails too', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(PROSE)
        .mockResolvedValueOnce('still not json, sorry');
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      // Byte-identical to what this returned before validation existed.
      expect(res.statusCode).toBe(200);
      expect(res.payload.success).toBe(true);
      expect(res.payload.data.message).toBe(PROSE);
      expect(res.payload.data[answerKey]).toBeUndefined();
    });

    it('apologizes instead of printing JSON when the rewrite fails on JSON', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(WRONG_SHAPE)
        .mockResolvedValueOnce(JSON.stringify({ answer: 'still the wrong field' }));
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.en.serverError);
      expect(res.payload.data.message).not.toContain('{');
      expect(res.payload.data.message).not.toContain('answer');
      expect(res.payload.data[answerKey]).toBeUndefined();
    });

    it('apologizes in the language of the chat', async () => {
      mockCallResponsesAPI
        .mockResolvedValueOnce(WRONG_SHAPE)
        .mockResolvedValueOnce(JSON.stringify({ answer: 'still the wrong field' }));
      const res = makeRes();

      await holoChatController.respond(makeReq({ language: 'ua' }), res);

      expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.ua.serverError);
    });

    it('never retries an answer it can already use', async () => {
      mockCallResponsesAPI.mockResolvedValue(
        JSON.stringify({ title: 'Flour needed', bullets: ['**200 g** of flour'] })
      );
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
      expect(res.payload.data[answerKey]?.bullets).toEqual(['**200 g** of flour']);
    });

    it('never retries an off-topic refusal', async () => {
      mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ off_topic: true }));
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
      expect(res.payload.data.message).toBe(offTopicReply);
      expect(res.payload.data[answerKey]).toBeUndefined();
    });

    it('does not spend a retry on an empty answer, and says its limit is used up', async () => {
      mockCallResponsesAPI.mockResolvedValue('');
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      // Nothing came back, so there is nothing to repair.
      expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
      expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.en.limitReached);
    });

    it('says its limit is used up, in the chat language, when a limit refuses the call', async () => {
      mockCallResponsesAPI.mockRejectedValue(new PaidCallBlockedError('user_cap_reached', 'cap'));
      const res = makeRes();

      await holoChatController.respond(makeReq({ language: 'ua' }), res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.ua.limitReached);
      expect(res.payload.meta).toMatchObject({ limitReached: true, [`${scope}Scoped`]: true });
    });

    it('says the same when the AI service fails', async () => {
      mockCallResponsesAPI.mockRejectedValue(new AiCallError('PROVIDER_UNAVAILABLE', 'chat', 'down'));
      const res = makeRes();

      await holoChatController.respond(makeReq(), res);

      expect(res.statusCode).toBe(200);
      expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.en.limitReached);
    });
  }
);

describe('shopping-scoped chat repair keeps the proposal', () => {
  it('accepts a proposal-only answer without a retry', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        proposed_list: { summary: 'Weekly basics', items: [{ name: 'Flour', quantity: 2 }] },
      })
    );
    const res = makeRes();

    await holoChatController.respond(makeShoppingReq(), res);

    expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
    expect(res.payload.data.message).toBe('Weekly basics');
    expect(res.payload.data.shoppingProposal.items[0].name).toBe('Flour');
  });

  it('keeps the proposal from a repaired answer', async () => {
    mockCallResponsesAPI.mockResolvedValueOnce(WRONG_SHAPE).mockResolvedValueOnce(
      JSON.stringify({
        title: 'Flour to buy',
        proposed_list: { summary: 'Add flour', items: [{ name: 'Flour', quantity: 2 }] },
      })
    );
    const res = makeRes();

    await holoChatController.respond(makeShoppingReq(), res);

    expect(res.payload.data.shoppingProposal).toEqual({
      summary: 'Add flour',
      items: [
        { name: 'Flour', quantity: 2, unit: 'pieces', category: '', action: 'add' },
      ],
    });
  });
});
