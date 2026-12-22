/**
 * Main Holo chat: which exchanges get remembered, and what the history endpoint
 * hands back.
 *
 * The rules pinned here: every answered turn is stored on every plan (the
 * deterministic free answers included), the stored assistant turn is the exact
 * envelope the client rendered so its cards survive a restart, a scoped turn
 * records the recipe or list it was about so that panel's history can find it,
 * and the client can name the shopping list the question is about.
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

jest.mock('../../src/services/holoChatHistoryService', () => ({
  persistChatTurn: jest.fn(() => Promise.resolve('conv-1')),
  getRecentMessages: jest.fn(),
  getRecentTurns: jest.fn(() => Promise.resolve([])),
  getEarlierTurns: jest.fn(() => Promise.resolve([])),
  getThreadMemory: jest.fn(() => Promise.resolve([])),
  HISTORY_PAGE_SIZE: 50,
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

jest.mock('../../src/services/holoRepairService', () => ({
  repairOnce: jest.fn(),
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

jest.mock('../../src/services/holoPhotoChatService', () => ({
  respondToPhotoChat: jest.fn(() =>
    Promise.resolve({
      data: { mode: 'inventory_help', message: 'A bowl of oats.', grounding: [], cards: [{ type: 'photo_meal' }], actions: [] },
      model: 'gpt-4o-mini',
    })
  ),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { getUserPlan } from '../../src/utils/userTier';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { routeIntent as patternRouteIntent } from '../../src/services/holoChatIntentRouter';
import { executeAction } from '../../src/services/holoChatActionExecutor';
import { buildFridgeSnapshot, getUserProfile } from '../../src/services/fridgeSnapshotService';
import { matchRecipesFromDB, getFallbackRecipesFromDB } from '../../src/services/holoPremiumRecipeMatcher';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { persistChatTurn, getRecentMessages } from '../../src/services/holoChatHistoryService';
import { respondToPhotoChat } from '../../src/services/holoPhotoChatService';
import { HOLO_FALLBACK_COPY } from '../../src/services/holoFallbackCopy';
import { PaidCallBlockedError } from '../../src/utils/paidCallGuard';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockPatternRouteIntent = patternRouteIntent as jest.Mock;
const mockExecuteAction = executeAction as jest.Mock;
const mockBuildFridgeSnapshot = buildFridgeSnapshot as jest.Mock;
const mockGetUserProfile = getUserProfile as jest.Mock;
const mockMatchRecipesFromDB = matchRecipesFromDB as jest.Mock;
const mockGetFallbackRecipesFromDB = getFallbackRecipesFromDB as jest.Mock;
const mockCallResponsesAPI = callResponsesAPI as jest.Mock;
const mockPersistChatTurn = persistChatTurn as jest.Mock;
const mockGetRecentMessages = getRecentMessages as jest.Mock;

function buildContext() {
  return {
    user: { id: 'user-1', locale: 'en', unitSystem: 'metric' },
    inventory: {
      counts: { fridge: 1, freezer: 0, pantry: 0, longTerm: 0, total: 1 },
      expiringSoon: [
        { id: 'i1', name: 'Milk', quantity: 1, unit: 'l', daysLeft: 1, location: 'fridge' },
      ],
      expired: [],
      itemsIndex: {
        i1: { id: 'i1', name: 'Milk', quantity: 1, unit: 'l', location: 'fridge' },
      },
    },
    shoppingList: { count: 0, items: [] },
  } as any;
}

function makeReq(body: Record<string, unknown>) {
  return {
    user: { id: 'user-1' },
    headers: {},
    query: {},
    body: { clientMessageId: 'msg-1', ...body },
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
  mockGetUserPlan.mockResolvedValue('premium');
  mockBuildContextSnapshot.mockResolvedValue(buildContext());
  mockPatternRouteIntent.mockResolvedValue({ intentKey: 'HELP', score: 0, slots: {} });
  mockExecuteAction.mockResolvedValue({
    success: true,
    inventoryUpdated: false,
    shoppingListUpdated: false,
  });
  mockBuildFridgeSnapshot.mockResolvedValue({ summary: {}, items: [] });
  mockGetUserProfile.mockResolvedValue({});
  mockMatchRecipesFromDB.mockResolvedValue([]);
  mockGetFallbackRecipesFromDB.mockResolvedValue([]);
  mockPersistChatTurn.mockResolvedValue('conv-1');
});

describe('main chat transcript persistence', () => {
  it('stores the question and the whole answer envelope for a premium turn', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'Which products expiring soon?' }), res);

    expect(mockPersistChatTurn).toHaveBeenCalledTimes(1);
    const call = mockPersistChatTurn.mock.calls[0][0];
    expect(call.userId).toBe('user-1');
    expect(call.userMessage).toBe('Which products expiring soon?');
    // Byte-for-byte what the client rendered, cards included.
    expect(call.response).toBe(res.payload.data);
    expect(call.response.cards).toBeDefined();
  });

  it('stores free-plan deterministic answers too', async () => {
    mockGetUserPlan.mockResolvedValue('free');
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'what is in my fridge?' }), res);

    expect(res.payload.meta.plan).toBe('free');
    expect(mockPersistChatTurn).toHaveBeenCalledTimes(1);
    expect(mockPersistChatTurn.mock.calls[0][0].response).toBe(res.payload.data);
  });

  it('files a topic chat turn under its topic', async () => {
    const res = makeRes();

    await holoChatController.respond(
      makeReq({ message: 'Which products expiring soon?', topic: 'fridge' }),
      res
    );

    expect(mockPersistChatTurn).toHaveBeenCalledTimes(1);
    expect(mockPersistChatTurn.mock.calls[0][0]).toEqual(
      expect.objectContaining({ scope: 'topic', scopeId: 'fridge' })
    );
  });

  it('keeps a plain main-chat turn unscoped', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'Which products expiring soon?' }), res);

    expect(mockPersistChatTurn.mock.calls[0][0].scope).toBeUndefined();
  });

  it('files a shopping-scoped turn under the list it was about', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Shopping tips' }));
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        message: 'what should I buy?',
        shoppingContext: { shoppingList: [{ name: 'Chicken' }], listId: 'list-42' },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    // Without the subject the panel's history could not tell this chat from one
    // about a different list.
    expect(mockPersistChatTurn).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'shopping', scopeId: 'list-42' })
    );
    // The panel has no conversation of its own until this comes back.
    expect(res.payload.meta.conversationId).toBe('conv-1');
  });

  it('files a recipe-scoped turn under the recipe it was about', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Swap the butter' }));
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        message: 'can I swap the butter?',
        recipeContext: { recipe: { title: 'Pancakes' }, recipeId: 'recipe-7' },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(mockPersistChatTurn).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'recipe', scopeId: 'recipe-7' })
    );
  });

  // A photo goes through the photo pipeline whichever chat it was sent from,
  // but the turn is filed where the user is, so each panel's history keeps it.
  it('files a photo turn under the recipe chat it was sent from', async () => {
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        message: 'Does this look right?',
        imagePath: 'user-1/photo.jpg',
        recipeContext: { recipe: { title: 'Pancakes' }, recipeId: 'recipe-7' },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.payload.meta.photoScoped).toBe(true);
    expect(mockPersistChatTurn).toHaveBeenCalledWith(expect.objectContaining({ scope: 'recipe', scopeId: 'recipe-7' }));
  });

  it('files a photo turn under the shopping list it was sent from', async () => {
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        message: 'Is this on my list?',
        imagePath: 'user-1/photo.jpg',
        shoppingContext: { shoppingList: [{ name: 'Chicken' }], listId: 'list-42' },
      }),
      res
    );

    expect(mockPersistChatTurn).toHaveBeenCalledWith(expect.objectContaining({ scope: 'shopping', scopeId: 'list-42' }));
  });

  it('files a photo turn from the main chat unscoped', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'How many kcal?', imagePath: 'user-1/photo.jpg' }), res);

    expect(mockPersistChatTurn).toHaveBeenCalledWith(expect.objectContaining({ scope: 'main' }));
  });

  it('says its limit is used up when the photo chat cannot reach the AI, and stores nothing', async () => {
    (respondToPhotoChat as jest.Mock).mockRejectedValueOnce(new PaidCallBlockedError('global_limit_reached', 'busy'));
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'How many kcal?', imagePath: 'user-1/photo.jpg', language: 'fi' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.fi.limitReached);
    expect(res.payload.meta).toMatchObject({ limitReached: true, photoScoped: true });
    expect(mockPersistChatTurn).not.toHaveBeenCalled();
  });

  it('answers a scoped chat even when its transcript cannot be written', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Shopping tips' }));
    mockPersistChatTurn.mockRejectedValue(new Error('database down'));
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        message: 'what should I buy?',
        shoppingContext: { shoppingList: [{ name: 'Chicken' }], listId: 'list-42' },
      }),
      res
    );

    // Same rule as the main chat: a lost transcript is a lost convenience, not
    // a failed answer.
    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
    expect(res.payload.meta.conversationId).toBeNull();
  });

  it('answers even when the transcript cannot be written', async () => {
    mockPersistChatTurn.mockRejectedValue(new Error('database down'));
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'Which products expiring soon?' }), res);

    // The write is best-effort; the controller's own catch must not turn a good
    // answer into the server-error copy.
    expect(res.statusCode).toBe(200);
    expect(res.payload.success).toBe(true);
  });
});

describe('history endpoint', () => {
  it('returns the active conversation as the service ordered it', async () => {
    mockGetRecentMessages.mockResolvedValue({
      conversationId: 'conv-1',
      messages: [
        {
          id: 'm1',
          conversationId: 'conv-1',
          role: 'user',
          content: { message: 'what expired?' },
          createdAt: '2026-07-01T00:00:00.000Z',
        },
        {
          id: 'm2',
          conversationId: 'conv-1',
          role: 'assistant',
          content: { mode: 'inventory_help', cards: [{ type: 'expiring' }] },
          createdAt: '2026-07-01T00:00:01.000Z',
        },
      ],
    });
    const res = makeRes();

    await holoChatController.history({ user: { id: 'user-1' }, headers: {}, query: {} } as any, res);

    expect(mockGetRecentMessages).toHaveBeenCalledWith('user-1', 50);
    expect(res.payload.data.conversationId).toBe('conv-1');
    expect(res.payload.data.messages.map((m: any) => m.role)).toEqual(['user', 'assistant']);
    expect(res.payload.data.messages[1].content.cards).toEqual([{ type: 'expiring' }]);
  });

  it('returns an empty transcript for a guest instead of a 401', async () => {
    const res = makeRes();

    await holoChatController.history({ headers: {}, query: {} } as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.data).toEqual({ conversationId: null, messages: [] });
    expect(mockGetRecentMessages).not.toHaveBeenCalled();
  });
});

describe('shopping list selection', () => {
  it('reads the list the client has open', async () => {
    const res = makeRes();

    await holoChatController.respond(
      makeReq({ message: 'what is in my fridge?', shoppingListId: 'list-42' }),
      res
    );

    expect(mockBuildContextSnapshot).toHaveBeenCalledWith('user-1', 'en', {
      shoppingListId: 'list-42',
    });
  });

  it('falls back to the server default when no list is named', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'what is in my fridge?' }), res);

    expect(mockBuildContextSnapshot).toHaveBeenCalledWith('user-1', 'en', {
      shoppingListId: null,
    });
  });
});
