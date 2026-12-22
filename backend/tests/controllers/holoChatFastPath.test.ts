/**
 * The database fast path: card assembled in code, one sentence from the model.
 *
 * Regression pinned here: the intro sentence used to be requested through the
 * shared generator prompt, which mandates a full recipe card. Under a tight
 * output ceiling the card was cut off mid-JSON, the parse failed, and the
 * already-written sentence was discarded — every locale fell back to showing the
 * bare recipe title. The sentence is now plain text, so there is nothing to
 * truncate, and the envelope this path returns must stay schema-valid.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => {
      const chain: any = {};
      chain.select = jest.fn(() => chain);
      chain.eq = jest.fn(() => chain);
      chain.limit = jest.fn(() => chain);
      // The card's database nutrition (holoRecipeCardNutrition.ts).
      chain.in = jest.fn(() => Promise.resolve({
        data: table === 'recipes_core'
          ? [{ id: 'recipe-chicken-traybake', total_weight_g: 1400, nutrition_source: 'db_computed', kcal_per_serving: 520, protein_g_per_serving: 36, carbs_g_per_serving: 22, fat_g_per_serving: 28 }]
          : [],
        error: null,
      }));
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
  getUserPlan: jest.fn(() => Promise.resolve('premium')),
  isPremiumUser: jest.fn(() => Promise.resolve(true)),
  // The premium chat allowance. These tests are about routing and card shape,
  // so the allowance always says yes; holoChatAllowance.test.ts owns the no.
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
  routeIntent: jest.fn(() => Promise.resolve({ intentKey: 'HELP', score: 0, slots: {} })),
  clearCache: jest.fn(),
}));

jest.mock('../../src/services/holoChatActionExecutor', () => ({
  executeAction: jest.fn(),
}));

jest.mock('../../src/services/holoIntentRouter', () => ({
  routeIntent: jest.fn(),
}));

// Mocked so an accidental use of the shared generator prompt on this path is
// directly observable.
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

jest.mock('../../src/services/holoChatHistoryService', () => ({
  persistChatTurn: jest.fn(() => Promise.resolve('conversation-1')),
  getRecentMessages: jest.fn(() => Promise.resolve({ conversationId: null, messages: [] })),
  getRecentTurns: jest.fn(() => Promise.resolve([])),
  getEarlierTurns: jest.fn(() => Promise.resolve([])),
  getThreadMemory: jest.fn(() => Promise.resolve([])),
  HISTORY_PAGE_SIZE: 50,
}));

let currentLanguage = 'uk';
jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(() => Promise.resolve(currentLanguage)),
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { routeIntent as routeIntentAI } from '../../src/services/holoIntentRouter';
import { generateHoloResponse } from '../../src/services/holoResponseGenerator';
import { buildFridgeSnapshot, getUserProfile } from '../../src/services/fridgeSnapshotService';
import { matchRecipesFromDB, getFallbackRecipesFromDB } from '../../src/services/holoPremiumRecipeMatcher';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { HoloChatResponseSchema } from '../../src/types/holoChatSchemas';

const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockRouteIntentAI = routeIntentAI as jest.Mock;
const mockGenerateHoloResponse = generateHoloResponse as jest.Mock;
const mockBuildFridgeSnapshot = buildFridgeSnapshot as jest.Mock;
const mockGetUserProfile = getUserProfile as jest.Mock;
const mockMatchRecipesFromDB = matchRecipesFromDB as jest.Mock;
const mockGetFallbackRecipesFromDB = getFallbackRecipesFromDB as jest.Mock;
const mockCallResponsesAPI = callResponsesAPI as jest.Mock;

/** A long title, so the "do not repeat it verbatim" instruction has something to bite on. */
const LONG_TITLE_UK =
  'Курячі стегенця повільного запікання з лимоном, часником та вишневими помідорами';

const DB_RECIPE = {
  recipe_id: 'recipe-chicken-traybake',
  title: 'Slow-Roasted Chicken Thighs with Lemon, Garlic and Cherry Tomatoes',
  translated_title: LONG_TITLE_UK,
  image_url: '/api/recipe-photos/traybake.jpg',
  difficulty: 'medium',
  total_time_minutes: 55,
  servings: 4,
  calories: 520,
  protein: 36,
  carbs: 22,
  fats: 28,
  ingredients: [
    { name: 'Chicken', quantity: 600, unit: 'g' },
    { name: 'Cherry tomatoes', quantity: 250, unit: 'g' },
    { name: 'Garlic', quantity: 4, unit: 'cloves' },
  ],
  translated_ingredients: [
    { name: 'Курка', quantity: 600, unit: 'г' },
    { name: 'Вишневі помідори', quantity: 250, unit: 'г' },
    { name: 'Часник', quantity: 4, unit: 'зубчики' },
  ],
  steps: [
    { number: 1, description: 'Heat the oven to 190C.' },
    { number: 2, description: 'Roast for 45 minutes.' },
  ],
  translated_steps: [
    { number: 1, description: 'Розігрійте духовку до 190C.' },
    { number: 2, description: 'Запікайте 45 хвилин.' },
  ],
  cuisine: 'mediterranean',
  diet_type: null,
  tags: [],
  matched_inventory: ['Chicken', 'Garlic'],
  missing_ingredients: ['Cherry tomatoes'],
  uses_expiring: ['Garlic'],
  match_score: 120,
};

/** 24 words of Cyrillic — the shape that used to blow the output ceiling. */
const UK_SENTENCE =
  'Ароматні курячі стегенця повільного запікання — соковита страва з лимоном і ' +
  'часником, яка чудово підійде для сімейної вечері у вихідний день.';

const LT_SENTENCE =
  'Lėtai skrudinti vištos kulšeliai su citrina ir česnakais — sultingas ' +
  'patiekalas jaukiai šeimos vakarienei savaitgalį.';

function makeReq(message: string) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: { message, clientMessageId: 'msg-1' },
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
  currentLanguage = 'uk';

  mockBuildContextSnapshot.mockResolvedValue({
    user: { id: 'user-1', locale: 'uk', unitSystem: 'metric' },
    inventory: {
      counts: { fridge: 2, freezer: 0, pantry: 0, longTerm: 0, total: 2 },
      expiringSoon: [],
      expired: [],
      itemsIndex: {},
    },
    shoppingList: { count: 0, items: [] },
  });
  mockBuildFridgeSnapshot.mockResolvedValue({
    now_iso: '2026-07-29',
    items: [],
    summary: { expiring_soon: [], low_stock: [], staples: [] },
  });
  mockGetUserProfile.mockResolvedValue({ language: 'uk' });
  mockGetFallbackRecipesFromDB.mockResolvedValue([]);
  mockMatchRecipesFromDB.mockResolvedValue([DB_RECIPE]);
  mockRouteIntentAI.mockResolvedValue({
    intent_label: 'RECIPE_FROM_INVENTORY',
    mode: 'recipe_suggest',
    confidence: 0.9,
    constraints: {},
    entities: {},
  });
  mockCallResponsesAPI.mockResolvedValue(UK_SENTENCE);
});

describe('fast-path intro sentence', () => {
  it('asks for plain text and never touches the shared generator prompt', async () => {
    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    expect(mockGenerateHoloResponse).not.toHaveBeenCalled();
    expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
    expect(mockCallResponsesAPI.mock.calls[0][0]).toMatchObject({
      responseFormat: 'text',
      maxOutputTokens: 200,
      chatType: 'main',
    });
  });

  it('serves the complete Ukrainian sentence, not the recipe title', async () => {
    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    const data = res.payload.data;
    expect(data.message_short).toBe(UK_SENTENCE);
    expect(data.message_short).not.toBe(LONG_TITLE_UK);
    expect(data.message_short.endsWith('.')).toBe(true);
    expect(res.payload.meta.model).toBe('db-direct');
  });

  it('serves the complete Lithuanian sentence too', async () => {
    currentLanguage = 'lt';
    mockCallResponsesAPI.mockResolvedValue(LT_SENTENCE);

    const res = makeRes();
    await holoChatController.respond(makeReq('Ką gaminti vakarienei?'), res);

    expect(res.payload.data.message_short).toBe(LT_SENTENCE);
    expect(mockCallResponsesAPI.mock.calls[0][0].userContent).toContain('LANGUAGE: Lithuanian');
  });

  it('keeps the title as the intro when the model gives nothing back', async () => {
    mockCallResponsesAPI.mockResolvedValue('');

    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    expect(res.payload.data.message_short).toBe(LONG_TITLE_UK);
  });

  it('still answers when the sentence call fails outright', async () => {
    mockCallResponsesAPI.mockRejectedValue(new Error('429 rate limited'));

    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    expect(res.payload.success).toBe(true);
    expect(res.payload.data.cards[0].recipe_id).toBe(DB_RECIPE.recipe_id);
  });
});

describe('fast-path saved profile', () => {
  // A vegetarian member was served "Korean Chicken Gochujang Cauliflower Bowl":
  // the router found no diet in "what should I cook?", and the saved one never
  // reached the base picks.
  it('passes the diet, allergies and dislikes saved in Profile to both base lookups', async () => {
    mockGetUserProfile.mockResolvedValue({
      language: 'uk',
      diet: 'vegetarian',
      allergies: ['peanuts'],
      dislikes: ['mushrooms'],
    });
    mockMatchRecipesFromDB.mockResolvedValue([]);

    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    const profile = { diet: 'vegetarian', allergies: ['peanuts'], dislikes: ['mushrooms'] };
    expect(mockMatchRecipesFromDB.mock.calls[0][2]).toMatchObject({ diet: null, profile });
    expect(mockGetFallbackRecipesFromDB.mock.calls[0][2]).toMatchObject({ diet: null, profile });
  });
});

describe('fast-path response envelope', () => {
  it('validates against HoloChatResponseSchema', async () => {
    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    const parsed = HoloChatResponseSchema.safeParse(res.payload.data);
    if (!parsed.success) {
      throw new Error(`fast-path envelope is not schema-valid: ${JSON.stringify(parsed.error.errors)}`);
    }
    expect(parsed.success).toBe(true);
  });

  it('validates even when the sentence is long enough to overflow why_this', async () => {
    // message_short allows 280 characters, why_this only 180.
    mockCallResponsesAPI.mockResolvedValue('Дуже смачна страва '.repeat(14));

    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    const card = res.payload.data.cards[0];
    expect(card.why_this.length).toBeLessThanOrEqual(180);
    expect(HoloChatResponseSchema.safeParse(res.payload.data).success).toBe(true);
  });

  it('keeps the card assembled from the database rows, shape unchanged', async () => {
    const res = makeRes();
    await holoChatController.respond(makeReq('Що приготувати на вечерю?'), res);

    const data = res.payload.data;
    expect(data.mode).toBe('recipe_suggest');
    expect(Object.keys(data).sort()).toEqual(['actions', 'cards', 'grounding', 'message_short', 'mode']);

    // Photo, identity and database nutrition come from the database row, translated content included.
    expect(data.cards[0]).toMatchObject({
      type: 'recipe',
      recipe_id: DB_RECIPE.recipe_id,
      image_url: DB_RECIPE.image_url,
      title: LONG_TITLE_UK,
      servings: 4,
      calories: 520,
      protein: 36,
      total_weight_g: 1400,
    });
    expect(data.cards[0].steps_short).toEqual(['Розігрійте духовку до 190C.', 'Запікайте 45 хвилин.']);
    expect(data.grounding).toEqual({
      used_from_inventory: ['Chicken', 'Garlic'],
      expiring_soon_used: ['Garlic'],
      missing_items: ['Cherry tomatoes'],
    });
  });
});
