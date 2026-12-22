/**
 * Routing tests for the premium main Holo chat.
 *
 * These pin the two failures that made premium worse than free:
 *  - "which products expired?" was routed to recipe_suggest and answered with a
 *    recipe instead of the list, and
 *  - when the model's JSON could not be validated or repaired, the user was told
 *    to rephrase their question.
 *
 * The response builder and the pre-router run for real; only the model calls,
 * the DB snapshot and the pattern router are stubbed, so an accidental GPT call
 * on the deterministic paths is directly observable.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

// Only reached by loadResponseTemplate. With no rows the builder falls back to
// its hardcoded copy; `__rows` lets a test supply a real DB template instead.
jest.mock('../../src/config/supabase', () => {
  const rows: { intent: unknown; response: unknown } = { intent: null, response: null };
  return {
    __rows: rows,
    supabase: {
      from: jest.fn((table: string) => {
        const chain: any = {};
        chain.select = jest.fn(() => chain);
        chain.eq = jest.fn(() => chain);
        chain.limit = jest.fn(() => chain);
        chain.upsert = jest.fn(() => Promise.resolve({ data: null, error: null }));
        chain.single = jest.fn(() => {
          const data = table === 'holo_chat_intents' ? rows.intent : rows.response;
          return Promise.resolve({ data, error: data ? null : { message: 'not found' } });
        });
        return chain;
      }),
    },
  };
});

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

// The typed-meal computation (grounding, preview store) is its own suite; here
// only the hand-off matters: that a described meal takes this path and nothing
// else, with the router's structure passed through untouched.
jest.mock('../../src/services/holoTypedMealService', () => ({
  ...jest.requireActual('../../src/services/holoTypedMealService'),
  respondToTypedMeal: jest.fn(),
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

jest.mock('../../src/services/holoChatHistoryService', () => ({
  persistChatTurn: jest.fn(() => Promise.resolve('conversation-1')),
  getRecentMessages: jest.fn(() => Promise.resolve({ conversationId: null, messages: [] })),
  getRecentTurns: jest.fn(() => Promise.resolve([])),
  getEarlierTurns: jest.fn(() => Promise.resolve([])),
  getThreadMemory: jest.fn(() => Promise.resolve([])),
  getLastMealCard: jest.fn(() => Promise.resolve(null)),
  HISTORY_PAGE_SIZE: 50,
}));

jest.mock('../../src/services/holoMealAdjustService', () => ({
  respondToMealAdjust: jest.fn(),
  cardRows: (card: any) => (Array.isArray(card?.items) && card.items.length ? card.items : null),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { getUserPlan } from '../../src/utils/userTier';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { routeIntent as patternRouteIntent } from '../../src/services/holoChatIntentRouter';
import { executeAction } from '../../src/services/holoChatActionExecutor';
import { routeIntent as routeIntentAI } from '../../src/services/holoIntentRouter';
import { generateHoloResponse } from '../../src/services/holoResponseGenerator';
import { repairOnce } from '../../src/services/holoRepairService';
import { buildFridgeSnapshot, getUserProfile } from '../../src/services/fridgeSnapshotService';
import { matchRecipesFromDB, getFallbackRecipesFromDB } from '../../src/services/holoPremiumRecipeMatcher';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { getLastMealCard, getThreadMemory, persistChatTurn } from '../../src/services/holoChatHistoryService';
import { respondToMealAdjust } from '../../src/services/holoMealAdjustService';
import { HOLO_FALLBACK_COPY } from '../../src/services/holoFallbackCopy';
import { logger } from '../../src/utils/logger';
import { PaidCallBlockedError } from '../../src/utils/paidCallGuard';
import { AiCallError } from '../../src/ai/errors';
import { respondToTypedMeal } from '../../src/services/holoTypedMealService';
import * as supabaseModule from '../../src/config/supabase';

const dbRows = (supabaseModule as any).__rows as { intent: unknown; response: unknown };

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockPatternRouteIntent = patternRouteIntent as jest.Mock;
const mockExecuteAction = executeAction as jest.Mock;
const mockRouteIntentAI = routeIntentAI as jest.Mock;
const mockGenerateHoloResponse = generateHoloResponse as jest.Mock;
const mockRespondToTypedMeal = respondToTypedMeal as jest.Mock;
const mockRepairOnce = repairOnce as jest.Mock;
const mockBuildFridgeSnapshot = buildFridgeSnapshot as jest.Mock;
const mockGetUserProfile = getUserProfile as jest.Mock;
const mockMatchRecipesFromDB = matchRecipesFromDB as jest.Mock;
const mockGetFallbackRecipesFromDB = getFallbackRecipesFromDB as jest.Mock;
const mockCallResponsesAPI = callResponsesAPI as jest.Mock;
const mockGetThreadMemory = getThreadMemory as jest.Mock;

const DAY_MS = 86_400_000;

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
}

function buildContext(inventoryOverrides: Record<string, any> = {}) {
  return {
    user: { id: 'user-1', locale: 'en', unitSystem: 'metric' },
    inventory: {
      counts: { fridge: 3, freezer: 0, pantry: 1, longTerm: 0, total: 4 },
      expiringSoon: [
        { id: 'i1', name: 'Milk', quantity: 1, unit: 'l', daysLeft: 1, location: 'fridge' },
        { id: 'i2', name: 'Spinach', quantity: 200, unit: 'g', daysLeft: 2, location: 'fridge' },
      ],
      expired: [
        { id: 'i3', name: 'Yogurt', quantity: 2, unit: 'pieces', daysOverdue: 6, location: 'fridge' },
        { id: 'i4', name: 'Ham', quantity: 1, unit: 'pack', daysOverdue: 2, location: 'fridge' },
      ],
      itemsIndex: {
        i1: { id: 'i1', name: 'Milk', quantity: 1, unit: 'l', location: 'fridge', expirationDate: isoDaysFromNow(1) },
        i3: { id: 'i3', name: 'Yogurt', quantity: 2, unit: 'pieces', location: 'fridge', expirationDate: isoDaysFromNow(-6) },
      },
      ...inventoryOverrides,
    },
    shoppingList: { count: 0, items: [] },
  } as any;
}

function makeReq(message: string, language?: string) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: { message, clientMessageId: 'msg-1', ...(language ? { language } : {}) },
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

/** Every collaborator that would cost a model call. */
function expectNoGptCalls() {
  expect(mockRouteIntentAI).not.toHaveBeenCalled();
  expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
  expect(mockRepairOnce).not.toHaveBeenCalled();
  expect(mockCallResponsesAPI).not.toHaveBeenCalled();
}

function textOf(res: any): string {
  return res.payload?.data?.message_short as string;
}

beforeEach(() => {
  jest.clearAllMocks();

  dbRows.intent = null;
  dbRows.response = null;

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
  mockGetThreadMemory.mockResolvedValue([]);
});

describe('premium inventory-state questions', () => {
  it('answers "Which products expiring soon?" deterministically with zero GPT calls', async () => {
    const req = makeReq('Which products expiring soon?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expectNoGptCalls();
    expect(mockBuildFridgeSnapshot).not.toHaveBeenCalled();
    expect(res.payload.meta).toMatchObject({
      plan: 'premium',
      model: 'deterministic',
      intentKey: 'show_expiring',
      preRouted: 'expiring',
    });

    // The expiring card is grounded in the snapshot, not in generated text.
    const card = res.payload.data.v1Response.messages.find((m: any) => m.type === 'card');
    expect(card).toMatchObject({ cardType: 'expiring' });
    expect(card.data.items.map((i: any) => i.name)).toEqual(['Milk', 'Spinach']);
    expect(card.data.items.map((i: any) => i.daysLeft)).toEqual([1, 2]);
  });

  it('counts only the expiring items, not the whole inventory', async () => {
    // A DB template is present and would win under the old code path, where the
    // generic {count} rule resolved to the inventory total (4) instead of the
    // two expiring items.
    dbRows.intent = { id: 'intent-1' };
    dbRows.response = {
      id: 'resp-1',
      intent_id: 'intent-1',
      locale: 'en',
      variant: 1,
      response_type: 'text',
      text_template: '{count} items expiring soon: {items}',
      payload: null,
    };

    const req = makeReq('Which products expiring soon?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toBe('2 items are expiring soon: Milk (1 d), Spinach (2 d).');
  });

  it('agrees with the noun when exactly one item is expiring', async () => {
    mockBuildContextSnapshot.mockResolvedValue(buildContext({
      expiringSoon: [
        { id: 'i1', name: 'Chicken eggs', quantity: 16, unit: 'pieces', daysLeft: 1, location: 'fridge' },
      ],
    }));

    const req = makeReq('What expires soon?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toBe('1 item is expiring soon: Chicken eggs (1 d).');
  });

  it('says nothing is expiring when the window is empty', async () => {
    mockBuildContextSnapshot.mockResolvedValue(buildContext({ expiringSoon: [] }));

    const req = makeReq('What expires soon?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toBe('Nothing is expiring in the next 3 days. Your fridge is in good shape.');

    // The card still ships so the client can render its "all good" empty state.
    const card = res.payload.data.v1Response.messages.find((m: any) => m.type === 'card');
    expect(card).toMatchObject({ cardType: 'expiring' });
    expect(card.data.items).toEqual([]);
  });

  it('lists the actual expired items for "Which products already expired?"', async () => {
    const req = makeReq('Which products already expired?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expectNoGptCalls();
    expect(res.payload.meta).toMatchObject({
      model: 'deterministic',
      intentKey: 'show_expired',
      preRouted: 'expired',
    });

    // Oldest first, with the overdue age — an answer, not advice.
    const text = textOf(res);
    expect(text).toContain('Yogurt (6 d)');
    expect(text).toContain('Ham (2 d)');
    expect(text.indexOf('Yogurt')).toBeLessThan(text.indexOf('Ham'));

    // Expired items get the same card treatment as expiring ones, with the day
    // count negated so the client labels them "Expired N days ago".
    const card = res.payload.data.v1Response.messages.find((m: any) => m.type === 'card');
    expect(card).toMatchObject({ cardType: 'expiring' });
    expect(card.data.items.map((i: any) => i.name)).toEqual(['Yogurt', 'Ham']);
    expect(card.data.items.map((i: any) => i.daysLeft)).toEqual([-6, -2]);

    // Product names are only translatable client-side, so report the stored names.
    expect(res.payload.data.grounding.used_from_inventory).toEqual(['Yogurt', 'Ham']);
  });

  it('names only the first few expired items, leaving the rest to the card', async () => {
    const expired = ['Pork', 'Strawberries', 'Lemon', 'Cherries', 'Peach', 'Ham', 'Bananas'].map(
      (name, index) => ({
        id: `e${index}`,
        name,
        quantity: 1,
        unit: 'pieces',
        daysOverdue: 18 - index,
        location: 'fridge',
      })
    );
    mockBuildContextSnapshot.mockResolvedValue(buildContext({ expired }));

    const req = makeReq("What's already expired?");
    const res = makeRes();

    await holoChatController.respond(req, res);

    const text = textOf(res);
    expect(text).toContain('7 items have already expired');
    expect(text).toContain('Peach (14 d)…');
    expect(text).not.toContain('Bananas');

    // The card still carries every one of them.
    const card = res.payload.data.v1Response.messages.find((m: any) => m.type === 'card');
    expect(card.data.items).toHaveLength(7);
  });

  it('localizes the short day suffix instead of leaving an English "d"', async () => {
    const req = makeReq('Які продукти вже прострочені?', 'uk');
    const res = makeRes();

    await holoChatController.respond(req, res);

    const text = textOf(res);
    expect(text).toContain('(6 дн)');
    expect(text).not.toContain('(6 d)');
  });

  it('agrees the counted noun with the number instead of writing "продукт(ів)"', async () => {
    const named = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `e${index}`,
        name: `Item ${index}`,
        quantity: 1,
        unit: 'pieces',
        daysOverdue: index + 1,
        location: 'fridge',
      }));

    const forms: Array<[number, string]> = [
      [1, 'Прострочено 1 продукт:'],
      [2, 'Прострочено 2 продукти:'],
      [7, 'Прострочено 7 продуктів:'],
    ];

    for (const [count, expected] of forms) {
      mockBuildContextSnapshot.mockResolvedValue(buildContext({ expired: named(count) }));
      const res = makeRes();
      await holoChatController.respond(makeReq('Які продукти вже прострочені?', 'uk'), res);

      const text = textOf(res);
      expect(text).toContain(expected);
      expect(text).not.toContain('(ів)');
    }
  });

  it('reports the expiring item names it used so the client can translate them', async () => {
    const req = makeReq('Which products expiring soon?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(res.payload.data.grounding.used_from_inventory).toEqual(['Milk', 'Spinach']);
  });

  it('says nothing expired when the fridge is clean', async () => {
    mockBuildContextSnapshot.mockResolvedValue(buildContext({ expired: [] }));

    const req = makeReq('anything expired?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toContain('Nothing has expired');

    // An empty card would render the client's "nothing is expiring soon" all-clear.
    expect(res.payload.data.v1Response.messages.some((m: any) => m.type === 'card')).toBe(false);
  });

  it('forces the pre-routed intent over the pattern router', async () => {
    const req = makeReq('Which products already expired?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    // The pattern router has no `expired` pattern and would answer HELP.
    expect(mockPatternRouteIntent).toHaveBeenCalled();
    expect(res.payload.meta.intentKey).toBe('show_expired');
  });

  it('answers inventory-state questions deterministically for free users too', async () => {
    mockGetUserPlan.mockResolvedValue('free');

    const req = makeReq('Which products already expired?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expectNoGptCalls();
    expect(res.payload.meta).toMatchObject({ plan: 'free', intentKey: 'show_expired' });
    expect(textOf(res)).toContain('Yogurt (6 d)');
  });
});

describe('premium cooking requests', () => {
  it('sends "What can I cook with expiring products?" down the recipe_suggest path', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_USE_EXPIRING_SOON',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'recipe_suggest',
        message_short: 'Use the milk and spinach in a quick frittata.',
        grounding: { used_from_inventory: ['Milk'], expiring_soon_used: ['Milk'], missing_items: [] },
        cards: [],
        actions: [],
      })
    );

    const req = makeReq('What can I cook with expiring products?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    // The pre-router must not intercept a cooking request, and the guard must
    // not override the router's correct recipe_suggest verdict.
    expect(mockRouteIntentAI).toHaveBeenCalledTimes(1);
    expect(res.payload.data.mode).toBe('recipe_suggest');
    expect(res.payload.meta).toMatchObject({ plan: 'premium', intent: 'RECIPE_USE_EXPIRING_SOON' });
    expect(res.payload.meta.preRouted).toBeUndefined();
    expect(res.payload.meta.routerOverride).toBeUndefined();
    expect(mockRepairOnce).not.toHaveBeenCalled();
  });

  it('answers a plain "What can I cook tonight?" without the router call', async () => {
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'recipe_suggest',
        message_short: 'A quick omelette works with what you have.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      })
    );

    const res = makeRes();
    await holoChatController.respond(makeReq('What can I cook tonight?'), res);

    expect(mockRouteIntentAI).not.toHaveBeenCalled();
    expect(res.payload.data.mode).toBe('recipe_suggest');
    expect(res.payload.meta).toMatchObject({ plan: 'premium', intent: 'RECIPE_FROM_INVENTORY' });
  });

  it('keeps answering inventory-state questions with the list even when the router says recipe_suggest', async () => {
    // The pre-router catches these before the router is consulted; this asserts
    // the end result the post-router guard also protects.
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_USE_EXPIRING_SOON',
      mode: 'recipe_suggest',
      confidence: 0.4,
      constraints: {},
      entities: {},
    });

    const req = makeReq('Which products already expired?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(res.payload.meta.intentKey).toBe('show_expired');
    expect(textOf(res)).toContain('Yogurt (6 d)');
  });
});

describe('conversation memory', () => {
  const priorTurns = [
    { role: 'user' as const, content: 'Suggest something for lunch' },
    { role: 'assistant' as const, content: 'Try a Mexican chicken tortilla soup.' },
  ];

  beforeEach(() => {
    mockGetThreadMemory.mockResolvedValue(priorTurns);
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'STORAGE_WASTE_REDUCTION',
      mode: 'storage_advice',
      confidence: 0.8,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'storage_advice',
        message_short: 'Store the spinach dry and wrapped, and shop your fridge before the store.',
        grounding: { used_from_inventory: ['Spinach'], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      })
    );
  });

  it('hands the prior turns to the router and the generator', async () => {
    const req = makeReq('And if I do not want to cook, just advice?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRouteIntentAI).toHaveBeenCalledWith(
      expect.objectContaining({ recent_turns: priorTurns })
    );
    expect(mockGenerateHoloResponse).toHaveBeenCalledWith(
      expect.objectContaining({ recent_turns: priorTurns })
    );
  });

  it('answers an advice follow-up as advice, not as another recipe', async () => {
    const req = makeReq('And if I do not want to cook, just advice?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(res.payload.data.mode).toBe('storage_advice');
    expect(res.payload.data.cards).toEqual([]);
    expect(mockMatchRecipesFromDB).not.toHaveBeenCalled();
  });

  it('still answers when the transcript is empty', async () => {
    mockGetThreadMemory.mockResolvedValue([]);

    const req = makeReq('How should I store spinach?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRouteIntentAI).toHaveBeenCalledWith(
      expect.objectContaining({ recent_turns: [] })
    );
    expect(res.payload.data.mode).toBe('storage_advice');
  });

  it('writes a recipe follow-up with the thread in hand instead of picking a base recipe', async () => {
    // "But I made it with oats and protein powder" after a recipe card: the
    // router reads it as a continuation. The base would answer with a stranger's
    // pancakes; the model gets the thread and the stronger tier.
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_WITH_CONSTRAINTS',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: true,
    });
    mockMatchRecipesFromDB.mockResolvedValue([
      { recipe_id: 'r1', title: 'Pancakes', ingredients: [], steps: [], matched_inventory: [], missing_ingredients: [], uses_expiring: [], match_score: 90 },
    ]);
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'recipe_suggest',
        message_short: 'With oats and protein powder the batter is thicker, so rest it five minutes.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      })
    );

    const req = makeReq('But I made it with 50 g oats, 1 egg and 40 g protein powder');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockGenerateHoloResponse).toHaveBeenCalledWith(
      expect.objectContaining({ recent_turns: priorTurns })
    );
    expect(mockGenerateHoloResponse.mock.calls[0][0]).not.toHaveProperty('model');
    expect(res.payload.meta).toMatchObject({ model: 'gpt-6-luna', followUp: true });
    expect(textOf(res)).toContain('oats and protein powder');
  });

  it('still picks "another one" from the recipe base', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_REGENERATE_ANOTHER',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: true,
    });
    mockMatchRecipesFromDB.mockResolvedValue([
      { recipe_id: 'r2', title: 'Omelette', ingredients: [{ name: 'Eggs', quantity: 3, unit: '' }], steps: ['Beat', 'Fry'], matched_inventory: ['Eggs'], missing_ingredients: [], uses_expiring: [], match_score: 90 },
    ]);
    mockCallResponsesAPI.mockResolvedValue('A quick omelette from your eggs.');

    const req = makeReq('Another one');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
    expect(res.payload.meta.model).toBe('db-direct');
  });

  it('does not let the keyword router answer a follow-up from the database', async () => {
    // "Add it to the list" scores a shopping intent on its keywords, but "it" is
    // the dish two turns up. With a thread, the model router is asked first and
    // a follow-up stays with the model; the action executor never runs.
    mockPatternRouteIntent.mockResolvedValue({ intentKey: 'SHOPPING_LIST_ADD', score: 25, slots: {} });
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'SHOPPING_LIST_FOR_RECIPE',
      mode: 'shopping_list',
      confidence: 0.85,
      constraints: {},
      entities: {},
      follow_up: true,
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'shopping_list',
        message_short: 'Here is what the tortilla soup still needs.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: ['Tortillas'] },
        cards: [{ type: 'shopping_list', title: 'Tortilla soup', groups: [{ group: 'Grains & Bakery', items: [{ name: 'Tortillas', qty: '4 pcs' }] }] }],
        actions: [],
      })
    );

    const req = makeReq('Add it to the list');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockExecuteAction).not.toHaveBeenCalled();
    expect(mockRouteIntentAI).toHaveBeenCalledTimes(1);
    expect(res.payload.data.mode).toBe('shopping_list');
  });

  it('keeps answering plain inventory edits from the database inside a thread', async () => {
    mockPatternRouteIntent.mockResolvedValue({ intentKey: 'SHOPPING_LIST_ADD', score: 25, slots: { item: 'milk' } });
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'INVENTORY_ADD_ITEM',
      mode: 'inventory_help',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: false,
    });
    mockExecuteAction.mockResolvedValue({ success: true, inventoryUpdated: false, shoppingListUpdated: true });

    const req = makeReq('Add milk to my shopping list');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockExecuteAction).toHaveBeenCalledTimes(1);
    expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
    expect(res.payload.meta).toMatchObject({ model: 'deterministic', preRouted: 'deterministic_first' });
  });
});

describe('localized machine values', () => {
  it('accepts a storage card whose best_place came back in the user language', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'STORAGE_WASTE_REDUCTION',
      mode: 'storage_advice',
      confidence: 0.9,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'storage_advice',
        message_short: 'Ось кілька порад для оптимізації зберігання.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [
          {
            type: 'storage',
            product: 'Продукти',
            // The generator localizes every word it is given, including the enum
            // the app translates itself. This used to fail validation and repair
            // and reach the user as an apology.
            best_place: 'у холодильнику',
            container: 'контейнери для зберігання',
            do: ['Заморожуйте залишки їжі.'],
            avoid: ['Не зберігайте продукти в теплі.'],
            estimated_life: 'залежить від продукту',
          },
        ],
        actions: [],
      })
    );

    const req = makeReq('А як щодо оптимізування витрат моїх коштів на продукти?', 'uk');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRepairOnce).not.toHaveBeenCalled();
    expect(res.payload.data.mode).toBe('storage_advice');
    expect(res.payload.data.cards[0].best_place).toBe('fridge');
    expect(textOf(res)).not.toBe('Щось пішло не так на моєму боці — спробуйте ще раз.');
  });

  it('clips a storage card whose text overshoots the schema instead of failing the answer', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'STORAGE_WHAT_EXPIRES_NEXT',
      mode: 'storage_advice',
      confidence: 0.82,
      constraints: {},
      entities: {},
    });
    const longLife = 'Yogurt 2 days, cream 3 days, the ice cream keeps for months in the freezer';
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'storage_advice',
        message_short: 'Use the yogurt and cream first; the ice cream can wait.',
        grounding: { used_from_inventory: ['Yogurt', 'Cream'], expiring_soon_used: ['Yogurt'], missing_items: [] },
        cards: [
          {
            type: 'storage',
            product: 'Dairy',
            best_place: 'fridge',
            container: 'Original packaging, lid closed',
            do: ['Keep the yogurt on the middle shelf, not in the door.'],
            avoid: [],
            // 74 characters against a ceiling of 40 — the 10 Oct failure.
            estimated_life: longLife,
          },
        ],
        actions: [],
      })
    );

    const req = makeReq('What should I use first?');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRepairOnce).not.toHaveBeenCalled();
    expect(res.payload.data.mode).toBe('storage_advice');
    expect(res.payload.data.cards[0].estimated_life.length).toBeLessThanOrEqual(40);
    expect(res.payload.data.cards[0].estimated_life.startsWith('Yogurt 2 days, cream 3 days')).toBe(true);
    expect(textOf(res)).toContain('Use the yogurt and cream first');
  });

  it('accepts a recipe card whose difficulty came back in the user language', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_FROM_INVENTORY',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'recipe_suggest',
        message_short: 'Спробуйте салат з винограду та бурати.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [
          {
            type: 'recipe',
            title: 'Салат з винограду та бурати',
            time_min: 15,
            difficulty: 'Початковий',
            servings: 2,
            why_this: 'Легкий та свіжий.',
            ingredients_have: ['Виноград (1 шт)'],
            ingredients_need_to_buy: [],
            steps_short: ['Вимийте виноград.', 'Викладіть на тарілку.'],
          },
        ],
        actions: [],
      })
    );

    const req = makeReq('Запропонуй щось легке', 'uk');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRepairOnce).not.toHaveBeenCalled();
    expect(res.payload.data.cards[0].difficulty).toBe('beginner');
  });
});

describe('format-failure fallback', () => {
  beforeEach(() => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_FROM_INVENTORY',
      mode: 'recipe_suggest',
      confidence: 0.8,
      constraints: {},
      entities: {},
    });
    // Both the first response and the repair are unusable.
    mockGenerateHoloResponse.mockResolvedValue('not json at all');
    mockRepairOnce.mockResolvedValue('{"mode":"nonsense"}');
  });

  it('answers from the deterministic pipeline instead of asking the user to rephrase', async () => {
    // Getting here takes some arranging now, and that is the point of
    // deterministic-first: a message the pattern router recognises as
    // `show_inventory` is answered from the database before a model is ever asked,
    // so it cannot reach a format failure. The remaining way in is a probe that
    // failed transiently — the router threw, the request fell through to GPT, GPT
    // came back unusable — and then the same patterns succeed on the second look.
    mockPatternRouteIntent
      .mockRejectedValueOnce(new Error('intent table read timed out'))
      .mockResolvedValue({ intentKey: 'show_inventory', score: 40, slots: {} });

    const req = makeReq('Suggest a recipe for dinner');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRepairOnce).toHaveBeenCalledTimes(1);
    expect(res.payload.meta).toMatchObject({ formatFallback: true, model: 'deterministic' });

    expect(textOf(res)).not.toMatch(/one sentence/i);
    expect(textOf(res)).not.toMatch(/couldn't format/i);
    // Context-aware answer from the deterministic pipeline.
    expect(textOf(res)).toContain('4 items');
  });

  it('apologizes rather than serving a help blurb when the patterns recognize nothing', async () => {
    // HELP means the deterministic pipeline has nothing to say about the
    // question. "I can help you manage your 4 items!" would read as a non-answer.
    mockPatternRouteIntent.mockResolvedValue({ intentKey: 'HELP', score: 0, slots: {} });

    const req = makeReq('Give me tips on how I shop and store food to waste less');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toBe('Something went wrong on my side — try once more.');
    expect(res.payload.meta).toMatchObject({ fallback: true });
    expect(res.payload.meta.formatFallback).toBeUndefined();
  });

  it('apologizes without blaming the user when the deterministic pipeline also fails', async () => {
    mockBuildContextSnapshot
      .mockResolvedValueOnce(buildContext()) // premium family-inventory lookup
      .mockRejectedValue(new Error('db down'));

    const req = makeReq('Suggest a recipe for dinner');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(textOf(res)).toBe('Something went wrong on my side — try once more.');
    expect(textOf(res)).not.toMatch(/one sentence/i);
    expect(res.payload.meta).toMatchObject({ fallback: true });
  });
});

describe('when the AI cannot answer', () => {
  it.each([
    ['the message is over the per-action tokens', () => new PaidCallBlockedError('action_token_limit', 'too big')],
    ['the monthly budget is spent', () => new PaidCallBlockedError('user_cap_reached', 'cap')],
    ['the rate limit is hit', () => new PaidCallBlockedError('rate_limited', 'slow down', undefined, 60)],
    ['the AI service is down', () => new AiCallError('PROVIDER_UNAVAILABLE', 'chat', 'down')],
  ])('says its limit is used up when %s, and stores nothing', async (_why, error) => {
    mockGenerateHoloResponse.mockRejectedValue(error());
    const res = makeRes();

    await holoChatController.respond(makeReq('What can I cook tonight?'), res);

    expect(res.statusCode).toBe(200);
    expect(textOf(res)).toBe(HOLO_FALLBACK_COPY.en.limitReached);
    expect(res.payload.data.message).toBe(HOLO_FALLBACK_COPY.en.limitReached);
    expect(res.payload.meta).toMatchObject({ plan: 'premium', limitReached: true });
    expect(mockRepairOnce).not.toHaveBeenCalled();
    expect(persistChatTurn).not.toHaveBeenCalled();
  });

  it('says it in the language of the chat', async () => {
    mockGenerateHoloResponse.mockRejectedValue(new PaidCallBlockedError('action_token_limit', 'too big'));
    const res = makeRes();

    await holoChatController.respond(makeReq('What can I cook tonight?', 'de'), res);

    expect(textOf(res)).toBe(HOLO_FALLBACK_COPY.de.limitReached);
  });

  it('still answers from the app when only the repair of a broken answer is refused', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_FROM_INVENTORY',
      mode: 'recipe_suggest',
      confidence: 0.8,
      constraints: {},
      entities: {},
    });
    mockPatternRouteIntent
      .mockRejectedValueOnce(new Error('intent table read timed out'))
      .mockResolvedValue({ intentKey: 'show_inventory', score: 40, slots: {} });
    mockGenerateHoloResponse.mockResolvedValue('not json at all');
    mockRepairOnce.mockRejectedValue(new PaidCallBlockedError('action_token_limit', 'too big'));
    const res = makeRes();

    await holoChatController.respond(makeReq('Suggest a recipe for dinner'), res);

    expect(res.payload.meta).toMatchObject({ formatFallback: true, model: 'deterministic' });
    expect(textOf(res)).toContain('4 items');
  });

  it('says the same for a failure in our own code, and logs it as an error', async () => {
    mockGenerateHoloResponse.mockRejectedValue(new Error('bug in our code'));
    const res = makeRes();

    await holoChatController.respond(makeReq('What can I cook tonight?'), res);

    expect(res.statusCode).toBe(200);
    expect(textOf(res)).toBe(HOLO_FALLBACK_COPY.en.limitReached);
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ error: 'bug in our code' }), 'Main chat could not answer');
    expect(persistChatTurn).not.toHaveBeenCalled();
  });

  it('says the same, in the chat language, when the request fails before the chat starts', async () => {
    mockGetUserPlan.mockRejectedValue(new Error('plan lookup failed'));
    const res = makeRes();

    await holoChatController.respond(makeReq('What can I cook tonight?', 'pl'), res);

    expect(res.statusCode).toBe(200);
    expect(textOf(res)).toBe(HOLO_FALLBACK_COPY.pl.limitReached);
    expect(res.payload.meta).toMatchObject({ limitReached: true });
  });
});

describe('a meal typed out with amounts', () => {
  const mealLog = {
    items: [
      { name: 'oats', name_en: 'rolled oats', amount: 50, unit: 'g' },
      { name: 'egg', name_en: 'egg', amount: 1, unit: 'pcs' },
    ],
    servings: 2,
  };
  const card = {
    type: 'photo_meal',
    preview_id: '11111111-1111-4111-8111-111111111111',
    photo_path: null,
    items: [],
    totals: { kcal: 134, protein_g: 7, carbs_g: 17, fat_g: 4.5 },
    kcal_low: null,
    kcal_high: null,
    is_estimate: true,
    expires_in: 900,
  };

  beforeEach(() => {
    mockGetThreadMemory.mockResolvedValue([
      { role: 'user', content: 'How many kcal?' },
      { role: 'assistant', content: 'About 310 kcal. [photo meal card: pancakes ~120 g 310 kcal]' },
    ]);
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'MEAL_DESCRIBED',
      mode: 'inventory_help',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: true,
      meal_log: mealLog,
    });
    mockRespondToTypedMeal.mockResolvedValue({
      data: {
        mode: 'inventory_help',
        message: 'Per portion that is 134 kcal.',
        message_short: 'Per portion that is 134 kcal.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [card],
        actions: [],
      },
      model: 'gpt-4o-mini',
      unresolved: [],
    });
  });

  it('is computed by the app and answered with a confirmable meal card — the generator never sees it', async () => {
    const req = makeReq('But I cook pancake with 50 g oats and 1 egg, for me and my husband');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockRespondToTypedMeal).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        typed: { items: mealLog.items, servings: 2 },
        conversationTurns: expect.arrayContaining([expect.objectContaining({ role: 'assistant' })]),
      })
    );
    expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
    expect(mockMatchRecipesFromDB).not.toHaveBeenCalled();
    expect(res.payload.data.cards[0]).toMatchObject({ type: 'photo_meal', photo_path: null });
    expect(res.payload.meta).toMatchObject({ typedMeal: true, followUp: true, model: 'gpt-4o-mini' });
  });

  it('falls back to the ordinary answer when the computation fails', async () => {
    mockRespondToTypedMeal.mockRejectedValue(new Error('provider down'));
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'inventory_help',
        message_short: 'I could not work that out just now; the amounts on the card can be edited.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      })
    );

    const req = makeReq('But I cook pancake with 50 g oats and 1 egg');
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockGenerateHoloResponse).toHaveBeenCalled();
    expect(res.payload.meta.typedMeal).toBeUndefined();
    expect(textOf(res)).toContain('amounts on the card');
  });
});

describe('a change to the meal Holo just showed', () => {
  const mockGetLastMealCard = getLastMealCard as jest.Mock;
  const mockRespondToMealAdjust = respondToMealAdjust as jest.Mock;
  const shown = {
    type: 'photo_meal',
    preview_id: '22222222-2222-4222-8222-222222222222',
    photo_path: 'user-1/p.jpg',
    items: [{ idx: 0, name: 'avocado', name_en: 'avocado', grams: 70, confidence: 'med', db_source: 'fatsecret', db_ref: 'fs-a', food_name: 'Avocado', inventory_item_id: null, kcal: 112, protein_g: 1.4, carbs_g: 6, fat_g: 10.3, presets: [53, 70, 88] }],
    totals: { kcal: 112, protein_g: 1.4, carbs_g: 6, fat_g: 10.3 },
  };
  const adjustedCard = { ...shown, preview_id: '33333333-3333-4333-8333-333333333333', items: [], totals: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } };

  beforeEach(() => {
    mockGetThreadMemory.mockResolvedValue([
      { role: 'user', content: 'What is on this plate?' },
      { role: 'assistant', content: 'Avocado, 112 kcal. [photo meal card: avocado ~70 g 112 kcal; total 112 kcal, computed by the app]' },
    ]);
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'MEAL_DESCRIBED',
      mode: 'inventory_help',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: true,
      meal_log: null,
      meal_adjust: { items: [{ name: 'avocado', share: 0, grams: null, replace_en: null, replace_name: null }] },
    });
    mockGetLastMealCard.mockResolvedValue(shown);
    mockRespondToMealAdjust.mockResolvedValue({
      data: {
        mode: 'inventory_help',
        message: 'Without the avocado nothing is left to count.',
        message_short: 'Without the avocado nothing is left to count.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [adjustedCard],
        actions: [],
      },
      model: 'gpt-4o-mini',
      unresolved: [],
    });
  });

  it("edits the last card's own rows and answers with the new card — no typed meal, no generator", async () => {
    const res = makeRes();
    await holoChatController.respond(makeReq('Actually without avocado'), res);

    expect(mockRespondToMealAdjust).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        card: shown,
        ops: [{ name: 'avocado', share: 0, grams: null, replace_en: null, replace_name: null }],
      })
    );
    expect(mockRespondToTypedMeal).not.toHaveBeenCalled();
    expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
    expect(res.payload.data.cards[0].preview_id).toBe(adjustedCard.preview_id);
    expect(res.payload.meta).toMatchObject({ mealAdjust: true, followUp: true });
  });

  it('reads "3 spoons" as an amount of the whole dish even when the router took it for a new typed meal', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'MEAL_DESCRIBED',
      mode: 'inventory_help',
      confidence: 0.9,
      constraints: {},
      entities: {},
      follow_up: true,
      meal_log: { items: [{ name: 'spoons of dish', name_en: 'dish', quantity: 3, unit: 'tbsp' }], servings: 1 },
      meal_adjust: null,
    });
    const res = makeRes();
    await holoChatController.respond(makeReq('If 3 spoons only I ate'), res);

    expect(mockRespondToMealAdjust).toHaveBeenCalledWith(
      expect.objectContaining({
        card: shown,
        ops: [{ name: '*', share: null, grams: 60 }],
        notes: [expect.stringContaining('3 spoons ≈ 60 g')],
      })
    );
    expect(mockRespondToTypedMeal).not.toHaveBeenCalled();
    expect(res.payload.meta).toMatchObject({ mealAdjust: true });
  });

  it('answers the ordinary way when there is no card to change', async () => {
    mockGetLastMealCard.mockResolvedValue(null);
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({ mode: 'inventory_help', message_short: 'Which meal do you mean?', grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] }, cards: [], actions: [] })
    );
    const res = makeRes();
    await holoChatController.respond(makeReq('Actually without avocado'), res);

    expect(mockRespondToMealAdjust).not.toHaveBeenCalled();
    expect(res.payload.meta.mealAdjust).toBeUndefined();
    expect(mockGenerateHoloResponse).toHaveBeenCalled();
  });
});

describe('Activity topic: health data stays on the phone', () => {
  beforeEach(() => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'GENERAL',
      mode: 'inventory_help',
      confidence: 0.8,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(
      JSON.stringify({
        mode: 'inventory_help',
        message_short: 'A short walk after dinner is a calm way to add movement.',
        grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
        cards: [],
        actions: [],
      })
    );
  });

  it('never puts activity into a prompt, even when an old app sends it', async () => {
    const req = makeReq('How long should I walk today?');
    req.body = {
      ...req.body,
      topic: 'activity',
      activity: { steps_rounded: 6500, active_kcal_rounded: 350 },
      steps_rounded: 6500,
      active_kcal_rounded: 350,
    };
    const res = makeRes();

    await holoChatController.respond(req, res);

    expect(mockGenerateHoloResponse).toHaveBeenCalled();
    const prompts = JSON.stringify([...mockRouteIntentAI.mock.calls, ...mockGenerateHoloResponse.mock.calls, ...mockCallResponsesAPI.mock.calls]);
    expect(prompts).toContain('TOPIC: Activity');
    expect(prompts).not.toMatch(/6500|steps_rounded|active_kcal|Today so far|kcal active/);
  });
});
