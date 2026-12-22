/**
 * Tests for the requested-ingredient invariant on the premium chat.
 *
 * Regression: the Ukrainian message "Порадь мені рецепт з тофу." was answered
 * with the card "Індійська курка в стилі тандурі + салат з огірків" — a silent
 * protein swap. The router's focus items were Ukrainian, so the matcher's focus
 * filter found no latin keyword and stood down, and the DB fast path returned an
 * inventory match without any further check.
 *
 * The invariant now runs on the finished response, whichever path produced it:
 * the first recipe card must contain every ingredient the router extracted, or
 * the user is told plainly that we could not honour the request.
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
  getUserPlan: jest.fn(() => Promise.resolve('premium')),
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
  routeIntent: jest.fn(() => Promise.resolve({ intentKey: 'HELP', score: 0, slots: {} })),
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
  hasEnforceableFocus: jest.fn(() => true),
}));

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

jest.mock('../../src/services/holoBasicChatService', () => ({
  clearCache: jest.fn(),
}));

jest.mock('../../src/controllers/scanLang', () => ({
  resolveLanguage: jest.fn(() => Promise.resolve('uk')),
}));

jest.mock('../../src/services/holoChatHistoryService', () => ({
  persistChatTurn: jest.fn(() => Promise.resolve('conversation-1')),
  getRecentMessages: jest.fn(() => Promise.resolve({ conversationId: null, messages: [] })),
  getRecentTurns: jest.fn(() => Promise.resolve([])),
  getEarlierTurns: jest.fn(() => Promise.resolve([])),
  getThreadMemory: jest.fn(() => Promise.resolve([])),
  HISTORY_PAGE_SIZE: 50,
}));

import { holoChatController } from '../../src/controllers/holoChatController';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { routeIntent as routeIntentAI } from '../../src/services/holoIntentRouter';
import { generateHoloResponse } from '../../src/services/holoResponseGenerator';
import { buildFridgeSnapshot, getUserProfile } from '../../src/services/fridgeSnapshotService';
import { matchRecipesFromDB, getFallbackRecipesFromDB } from '../../src/services/holoPremiumRecipeMatcher';
import {
  collectRequestedIngredients,
  honestMissMessage,
  missingRequestedIngredients,
  requiredIngredientLabels,
  withSelectedProducts,
} from '../../src/services/holoRequestedIngredientGuard';
import { SUPPORTED_LANGUAGES } from '../../src/utils/languageDetection';

const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockRouteIntentAI = routeIntentAI as jest.Mock;
const mockGenerateHoloResponse = generateHoloResponse as jest.Mock;
const mockBuildFridgeSnapshot = buildFridgeSnapshot as jest.Mock;
const mockGetUserProfile = getUserProfile as jest.Mock;
const mockMatchRecipesFromDB = matchRecipesFromDB as jest.Mock;
const mockGetFallbackRecipesFromDB = getFallbackRecipesFromDB as jest.Mock;

const TOFU_REQUEST = 'Порадь мені рецепт з тофу.';

/** The exact card the user was shown, with its Ukrainian translation. */
const TANDOORI_CHICKEN = {
  recipe_id: 'recipe-tandoori',
  title: 'Indian-Style Tandoori Chicken + Cucumber Salad (No Sugar, GF)',
  translated_title: 'Індійська курка в стилі тандурі + салат з огірків (без цукру, GF)',
  image_url: '/api/recipe-photos/tandoori.jpg',
  difficulty: 'medium',
  total_time_minutes: 41,
  servings: 2,
  calories: 520,
  protein: 42,
  carbs: 18,
  fats: 24,
  ingredients: [
    { name: 'Chicken', quantity: 650, unit: 'g' },
    { name: 'Greek yogurt', quantity: 250, unit: 'g' },
    { name: 'Cumin', quantity: 2, unit: 'g' },
  ],
  translated_ingredients: [
    { name: 'Курка', quantity: 650, unit: 'г' },
    { name: 'Грецький йогурт', quantity: 250, unit: 'г' },
    { name: 'Кмин', quantity: 2, unit: 'г' },
  ],
  steps: [
    { number: 1, description: 'Marinate the chicken.' },
    { number: 2, description: 'Roast until charred.' },
  ],
  translated_steps: [
    { number: 1, description: 'Замаринуйте курку.' },
    { number: 2, description: 'Запікайте до карамелізації.' },
  ],
  cuisine: 'indian',
  diet_type: null,
  tags: ['gluten-free'],
  matched_inventory: ['Chicken'],
  missing_ingredients: ['Greek yogurt', 'Cumin'],
  uses_expiring: [],
  match_score: 120,
};

function recipeResponse(options: {
  title: string;
  have: string[];
  buy?: string[];
  message: string;
}) {
  return JSON.stringify({
    mode: 'recipe_suggest',
    message_short: options.message,
    grounding: { used_from_inventory: options.have, expiring_soon_used: [], missing_items: options.buy || [] },
    cards: [
      {
        type: 'recipe',
        title: options.title,
        time_min: 25,
        difficulty: 'beginner',
        servings: 2,
        calories: 400,
        protein: 20,
        carbs: 30,
        fats: 12,
        why_this: 'Швидко і смачно.',
        ingredients_have: options.have,
        ingredients_need_to_buy: options.buy || [],
        steps_short: ['Підготуйте продукти.', 'Готуйте до готовності.'],
        tips: [],
      },
    ],
    actions: [],
  });
}

const TOFU_RECIPE = recipeResponse({
  title: 'Тофу в соєвому соусі з овочами',
  have: ['Тофу (400 г)', 'Часник (2 зубчики)'],
  buy: ['Соєвий соус (30 мл)'],
  message: 'Спробуйте обсмажити тофу з овочами та соєвим соусом.',
});

const ANOTHER_CHICKEN_RECIPE = recipeResponse({
  title: 'Курка з овочами на пательні',
  have: ['Курка (600 г)'],
  buy: ['Паприка (5 г)'],
  message: 'Спробуйте курку з овочами.',
});

const INTRO_SENTENCE = JSON.stringify({
  mode: 'recipe_suggest',
  message_short: 'Спробуйте приготувати індійську курку в стилі тандурі з салатом з огірків без цукру.',
  grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
  cards: [],
  actions: [],
});

function makeReq(message: string, language = 'uk') {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: { message, clientMessageId: 'msg-1', language },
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

/** The regeneration attempt is the call that carries requiredIngredients. */
function regenerationCalls() {
  return mockGenerateHoloResponse.mock.calls.filter(
    ([params]) => (params?.requiredIngredients?.length ?? 0) > 0
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockBuildContextSnapshot.mockResolvedValue({
    user: { id: 'user-1', locale: 'uk', unitSystem: 'metric' },
    inventory: { counts: { fridge: 1, freezer: 0, pantry: 0, longTerm: 0, total: 1 }, expiringSoon: [], expired: [], itemsIndex: {} },
    shoppingList: { count: 0, items: [] },
  });
  // A chicken-only fridge: nothing here can satisfy a tofu request.
  mockBuildFridgeSnapshot.mockResolvedValue({
    items: [{ id: 'i1', name: 'Курка', qty: 1, unit: 'kg', category: 'meat', location: 'fridge', opened: false, expires_on: null, days_left: 4 }],
    summary: { expiring_soon: [], low_stock: [], staples: [] },
  });
  mockGetUserProfile.mockResolvedValue({});
  mockMatchRecipesFromDB.mockResolvedValue([]);
  mockGetFallbackRecipesFromDB.mockResolvedValue([]);
  mockRouteIntentAI.mockResolvedValue({
    intent_label: 'RECIPE_FOCUS_SINGLE_ITEM',
    mode: 'recipe_suggest',
    confidence: 0.9,
    constraints: {},
    entities: { focus_items: ['тофу'], focus_items_en: ['tofu'] },
  });
});

describe('DB fast path', () => {
  beforeEach(() => {
    mockMatchRecipesFromDB.mockResolvedValue([TANDOORI_CHICKEN]);
  });

  it('regenerates with tofu instead of serving the chicken card', async () => {
    mockGenerateHoloResponse.mockImplementation((params: any) =>
      Promise.resolve(params.requiredIngredients?.length ? TOFU_RECIPE : INTRO_SENTENCE)
    );

    const res = makeRes();
    await holoChatController.respond(makeReq(TOFU_REQUEST), res);

    const card = res.payload.data.cards[0];
    expect(card.type).toBe('recipe');
    expect(JSON.stringify(card).toLowerCase()).toContain('тофу');
    expect(JSON.stringify(card).toLowerCase()).not.toContain('курк');
    expect(res.payload.meta.ingredientGuard).toBe('regenerated');

    // The missing ingredient is named to the generator, in both spellings.
    expect(regenerationCalls()).toHaveLength(1);
    expect(regenerationCalls()[0][0].requiredIngredients).toEqual(['тофу (tofu)']);
  });

  it('admits the miss instead of passing chicken off as the answer', async () => {
    mockGenerateHoloResponse.mockImplementation((params: any) =>
      Promise.resolve(params.requiredIngredients?.length ? ANOTHER_CHICKEN_RECIPE : INTRO_SENTENCE)
    );

    const res = makeRes();
    await holoChatController.respond(makeReq(TOFU_REQUEST), res);

    const data = res.payload.data;
    expect(res.payload.meta.ingredientGuard).toBe('honest_miss');
    // Ukrainian honest-miss copy, naming what we could not honour.
    expect(data.message_short).toBe(honestMissMessage('uk', ['тофу']));
    expect(data.message_short).toContain('тофу');
    // Never the sentence that introduced the chicken dish as the answer.
    expect(data.message_short).not.toContain('тандурі');
    expect(data.grounding.missing_items).toContain('тофу');
    // Exactly one regeneration attempt, never a loop.
    expect(regenerationCalls()).toHaveLength(1);
  });

  it('leaves a card that does contain the requested ingredient alone', async () => {
    mockMatchRecipesFromDB.mockResolvedValue([
      {
        ...TANDOORI_CHICKEN,
        recipe_id: 'recipe-tofu-stirfry',
        title: 'Tofu Stir-Fry',
        translated_title: 'Тофу стір-фрай',
        ingredients: [{ name: 'Tofu', quantity: 400, unit: 'g' }],
        translated_ingredients: [{ name: 'Тофу', quantity: 400, unit: 'г' }],
        matched_inventory: [],
        missing_ingredients: ['Tofu'],
      },
    ]);
    mockGenerateHoloResponse.mockResolvedValue(INTRO_SENTENCE);

    const res = makeRes();
    await holoChatController.respond(makeReq(TOFU_REQUEST), res);

    expect(res.payload.meta.ingredientGuard).toBeUndefined();
    expect(regenerationCalls()).toHaveLength(0);
    expect(res.payload.data.cards[0].ingredients_need_to_buy[0].toLowerCase()).toContain('тофу');
  });
});

describe('generateHoloResponse path', () => {
  it('catches a swapped protein in a generated answer too', async () => {
    // No DB candidates: the answer comes straight from the generator.
    mockGenerateHoloResponse
      .mockResolvedValueOnce(ANOTHER_CHICKEN_RECIPE)
      .mockResolvedValueOnce(TOFU_RECIPE);

    const res = makeRes();
    await holoChatController.respond(makeReq(TOFU_REQUEST), res);

    expect(res.payload.meta.ingredientGuard).toBe('regenerated');
    expect(JSON.stringify(res.payload.data.cards[0]).toLowerCase()).toContain('тофу');
    expect(regenerationCalls()).toHaveLength(1);
  });

  it('admits the miss when the generator keeps swapping the protein', async () => {
    mockGenerateHoloResponse.mockResolvedValue(ANOTHER_CHICKEN_RECIPE);

    const res = makeRes();
    await holoChatController.respond(makeReq(TOFU_REQUEST), res);

    expect(res.payload.meta.ingredientGuard).toBe('honest_miss');
    expect(res.payload.data.message_short).toBe(honestMissMessage('uk', ['тофу']));
    expect(res.payload.data.grounding.missing_items).toContain('тофу');
  });

  it('does nothing when the router extracted no ingredients', async () => {
    mockRouteIntentAI.mockResolvedValue({
      intent_label: 'RECIPE_FROM_INVENTORY',
      mode: 'recipe_suggest',
      confidence: 0.9,
      constraints: {},
      entities: {},
    });
    mockGenerateHoloResponse.mockResolvedValue(ANOTHER_CHICKEN_RECIPE);

    const res = makeRes();
    await holoChatController.respond(makeReq('Порадь мені щось на вечерю.'), res);

    expect(res.payload.meta.ingredientGuard).toBeUndefined();
    expect(regenerationCalls()).toHaveLength(0);
    expect(res.payload.data.cards[0].title).toBe('Курка з овочами на пательні');
  });
});

describe('collectRequestedIngredients', () => {
  it('pairs the user wording with the English name the router supplied', () => {
    expect(
      collectRequestedIngredients({ focus_items: ['тофу', 'шпинат'], focus_items_en: ['tofu', 'spinach'] })
    ).toEqual([
      { display: 'тофу', english: 'tofu' },
      { display: 'шпинат', english: 'spinach' },
    ]);
  });

  it('works without English names and drops duplicates and blanks', () => {
    expect(collectRequestedIngredients({ focus_items: ['Tofu', 'tofu', ' ', 'Rice'] })).toEqual([
      { display: 'Tofu', english: null },
      { display: 'Rice', english: null },
    ]);
  });

  it('is empty when the router extracted nothing', () => {
    expect(collectRequestedIngredients({})).toEqual([]);
    expect(collectRequestedIngredients(null)).toEqual([]);
  });
});

describe('withSelectedProducts', () => {
  it('enforces a hand-picked product the router did not extract', () => {
    // "Sukurk receptą naudodamas tik šiuos produktus: Sūris" — the tap is the
    // request, and it used to go unenforced whenever the router read nothing.
    expect(withSelectedProducts(collectRequestedIngredients({}), ['Sūris'])).toEqual([
      { display: 'Sūris', english: null },
    ]);
  });

  it('keeps the router entry, which carries the English name too', () => {
    const requested = collectRequestedIngredients({ focus_items: ['тофу'], focus_items_en: ['tofu'] });
    expect(withSelectedProducts(requested, ['тофу'])).toEqual([{ display: 'тофу', english: 'tofu' }]);
  });

  it('requires every selected product, not just the first', () => {
    expect(withSelectedProducts([], ['Sūris', 'Kiaušiniai', 'Pomidorai'])).toHaveLength(3);
  });

  it('drops blanks and leaves the requested set alone when nothing was picked', () => {
    const requested = collectRequestedIngredients({ focus_items: ['tofu'] });
    expect(withSelectedProducts(requested, [])).toEqual(requested);
    expect(withSelectedProducts(requested, ['  '])).toEqual(requested);
  });
});

describe('missingRequestedIngredients', () => {
  const requested = collectRequestedIngredients({ focus_items: ['тофу'], focus_items_en: ['tofu'] });

  const card = (have: string[], title = 'Страва') => ({
    type: 'recipe',
    title,
    ingredients_have: have,
    ingredients_need_to_buy: [],
  });

  it('reports the ingredient the localized card does not contain', () => {
    expect(missingRequestedIngredients(card(['Курка (650 г)', 'Кмин (2 г)']), requested)).toEqual([
      { display: 'тофу', english: 'tofu' },
    ]);
  });

  it('accepts the localized spelling with its amount', () => {
    expect(missingRequestedIngredients(card(['Тофу (400 г)']), requested)).toEqual([]);
  });

  it('accepts the English spelling on an English card', () => {
    expect(missingRequestedIngredients(card(['Firm tofu (400 g)']), requested)).toEqual([]);
  });

  it('rejects a card that advertises leaving the ingredient out', () => {
    expect(
      missingRequestedIngredients(card(['Tofu (400 g)'], 'Buddha Bowl (No Tofu)'), requested)
    ).toHaveLength(1);
  });

  it('rejects a recipe card with no ingredients at all', () => {
    expect(missingRequestedIngredients(card([]), requested)).toHaveLength(1);
  });

  it('stands down when no spelling can be checked against the card script', () => {
    // "tofu" can be neither confirmed nor denied against a Cyrillic card; calling
    // it a miss would deny recipes that do contain it.
    const latinOnly = collectRequestedIngredients({ focus_items: ['tofu'], focus_items_en: ['tofu'] });
    expect(missingRequestedIngredients(card(['Курка (650 г)', 'Кмин (2 г)']), latinOnly)).toEqual([]);
  });
});

describe('missingRequestedIngredients with declared omissions', () => {
  // Regression it exists for: an energy drink the user happened to select was
  // reduced into a glaze, because the guard treated leaving it out as a miss and
  // regenerated until the recipe cooked with it.
  const selected = withSelectedProducts([], ['Energy Drink', 'Avocado', 'Bread']);

  const card = (have: string[], omitted: string[]) => ({
    type: 'recipe',
    title: 'Avocado Toast',
    ingredients_have: have,
    ingredients_need_to_buy: [],
    ingredients_omitted: omitted,
  });

  it('does not enforce a product the card declared it left out', () => {
    expect(
      missingRequestedIngredients(
        card(['Avocado (1)', 'Bread (2 slices)'], ['Energy Drink']),
        selected
      )
    ).toEqual([]);
  });

  it('still enforces the products the card did not declare', () => {
    expect(
      missingRequestedIngredients(card(['Bread (2 slices)'], ['Energy Drink']), selected)
    ).toEqual([{ display: 'Avocado', english: null }]);
  });

  it('accepts a declaration that carries an amount along with the name', () => {
    expect(
      missingRequestedIngredients(
        card(['Avocado (1)', 'Bread (2 slices)'], ['Energy Drink (500 ml)']),
        selected
      )
    ).toEqual([]);
  });

  it('reports nothing when every selected product was declared as left out', () => {
    // The recipe itself is refused upstream; the guard must not force one here.
    expect(
      missingRequestedIngredients(card([], ['Energy Drink', 'Avocado', 'Bread']), selected)
    ).toEqual([]);
  });

  it('leaves an undeclared miss a miss when the field is absent', () => {
    const noField = {
      type: 'recipe',
      title: 'Avocado Toast',
      ingredients_have: ['Bread (2 slices)'],
      ingredients_need_to_buy: [],
    };
    expect(missingRequestedIngredients(noField, selected)).toEqual([
      { display: 'Energy Drink', english: null },
      { display: 'Avocado', english: null },
    ]);
  });
});

describe('honest-miss copy', () => {
  it('exists for every app language and names the ingredient', () => {
    const english = honestMissMessage('en', ['tofu']);
    for (const code of Object.keys(SUPPORTED_LANGUAGES)) {
      const message = honestMissMessage(code, ['tofu']);
      expect(message).toContain('tofu');
      expect(message.length).toBeLessThanOrEqual(280);
      if (code !== 'en') expect(message).not.toBe(english);
    }
  });

  it('falls back to English for an unknown code', () => {
    expect(honestMissMessage('xx', ['tofu'])).toBe(honestMissMessage('en', ['tofu']));
  });
});

describe('requiredIngredientLabels', () => {
  it('states both spellings so the generator cannot mistake the ingredient', () => {
    expect(requiredIngredientLabels(collectRequestedIngredients({
      focus_items: ['тофу'],
      focus_items_en: ['tofu'],
    }))).toEqual(['тофу (tofu)']);
  });

  it('uses the single spelling when that is all there is', () => {
    expect(requiredIngredientLabels(collectRequestedIngredients({ focus_items: ['tofu'] }))).toEqual([
      'tofu',
    ]);
  });
});
