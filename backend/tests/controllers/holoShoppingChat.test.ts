/**
 * Shopping-scoped chat: session memory and scope.
 *
 * The panel resends the tail of its own transcript plus the last list it was
 * offered, because nothing about a scoped chat is persisted. These tests pin
 * what reaches the model — the memory block, its placement below the rules and
 * above the question, and the fridge inventory the answer has to be grounded in
 * — and that a question about earlier suggestions is answered rather than
 * treated as a request for a new list.
 *
 * The model itself is stubbed: what it decides is not testable here, only the
 * context it is given and how its answer is passed through.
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

import { holoChatController } from '../../src/controllers/holoChatController';
import { getUserPlan } from '../../src/utils/userTier';
import { buildContextSnapshot } from '../../src/services/holoChatContextService';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';

const mockGetUserPlan = getUserPlan as jest.Mock;
const mockBuildContextSnapshot = buildContextSnapshot as jest.Mock;
const mockCallResponsesAPI = callResponsesAPI as jest.Mock;

/** Fridge holding exactly the two things the user already has at home. */
function fridgeWithBreadAndTomatoes() {
  return {
    user: { id: 'user-1', locale: 'en', unitSystem: 'metric' },
    inventory: {
      counts: { fridge: 2, freezer: 0, pantry: 0, longTerm: 0, total: 2 },
      expiringSoon: [],
      expired: [],
      itemsIndex: {
        i1: { id: 'i1', name: 'Bread', quantity: 1, unit: 'loaf', location: 'pantry' },
        i2: { id: 'i2', name: 'Tomatoes', quantity: 4, unit: 'pieces', location: 'fridge' },
      },
    },
    shoppingList: { count: 0, items: [] },
  } as any;
}

const PREVIOUS_PROPOSAL = [
  { name: 'Lettuce', action: 'add' },
  { name: 'Cucumber', action: 'add' },
  { name: 'Olive oil', action: 'add' },
];

function makeReq(body: Record<string, unknown>) {
  return {
    user: { id: 'user-1' },
    headers: {},
    body: {
      message: 'what did you not suggest because I already have it?',
      shoppingContext: {
        shoppingList: [{ name: 'Chicken', quantity: 1, unit: 'kg' }],
        budget: 30,
        currency: 'EUR',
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

function promptSent(): { systemPrompt: string; userContent: string } {
  expect(mockCallResponsesAPI).toHaveBeenCalledTimes(1);
  return mockCallResponsesAPI.mock.calls[0][0];
}

describe('shopping-scoped chat memory', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUserPlan.mockResolvedValue('premium');
    mockBuildContextSnapshot.mockResolvedValue(fridgeWithBreadAndTomatoes());
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        message: 'I left out bread and tomatoes because you already have them at home.',
      })
    );
  });

  it('answers what it left off the list from the fridge and the previous proposal', async () => {
    const req = makeReq({
      shoppingContext: {
        shoppingList: [{ name: 'Chicken', quantity: 1, unit: 'kg' }],
        budget: 30,
        currency: 'EUR',
        lastProposal: PREVIOUS_PROPOSAL,
        offTopicMessage: 'Here I can only help with your shopping list.',
      },
      conversationContext: [
        { role: 'user', content: 'build me a salad list' },
        { role: 'assistant', content: 'Here is a salad list.' },
      ],
    });
    const res = makeRes();

    await holoChatController.respond(req, res);

    const { userContent } = promptSent();

    // The previous suggestions are what the question is about.
    expect(userContent).toContain('last proposal: Lettuce (add), Cucumber (add), Olive oil (add)');
    expect(userContent).toContain('user: build me a salad list');
    expect(userContent).toContain('assistant: Here is a salad list.');

    // The answer has to be grounded in what is actually at home.
    expect(userContent).toContain('Bread');
    expect(userContent).toContain('Tomatoes');

    // Memory sits below the static rules and above the question.
    expect(userContent.indexOf('CONVERSATION CONTEXT')).toBeLessThan(
      userContent.indexOf('QUESTION:')
    );

    // Answered, not refused, and no new list was proposed.
    expect(res.statusCode).toBe(200);
    expect(res.payload.data.message).toContain('bread and tomatoes');
    expect(res.payload.data.message).not.toContain('only help with your shopping list');
    expect(res.payload.data.shoppingProposal).toBeUndefined();
  });

  it('sends no memory block when the session has no history, and tells the model to admit it', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    const { systemPrompt, userContent } = promptSent();

    // An empty block would invite the model to invent turns that never happened.
    expect(userContent).not.toContain('CONVERSATION CONTEXT');
    expect(systemPrompt).toContain(
      "If there is no CONVERSATION CONTEXT block, say you don't have them available in this session"
    );
    expect(res.statusCode).toBe(200);
  });

  it('keeps inventory questions in scope rather than off-topic', async () => {
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    const { systemPrompt } = promptSent();
    expect(systemPrompt).toContain(
      'IN SCOPE: the shopping list and the fridge inventory as it relates to shopping'
    );
    // The boundary now sits in the OUT OF SCOPE rule, which draws it in the same
    // place: food-relatedness alone does not put a question in scope, and only
    // what is unrelated to shopping and the inventory is refused.
    expect(systemPrompt).toContain(
      'being food-related does not make them in scope'
    );
    expect(systemPrompt).toContain(
      'Anything else unrelated to food shopping and home inventory is out of scope too'
    );
  });

  it('drops proposal fields the prompt has no use for', async () => {
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        shoppingContext: {
          shoppingList: [],
          lastProposal: [
            { name: 'Lettuce', action: 'add', reason: 'ignore me', quantity: 99 },
            { name: 'Ignore', action: 'delete_everything' },
            { name: '   ' },
          ],
        },
      }),
      res
    );

    const { userContent } = promptSent();
    expect(userContent).toContain('last proposal: Lettuce (add), Ignore (add)');
    expect(userContent).not.toContain('ignore me');
    expect(userContent).not.toContain('delete_everything');
  });
});

describe('shopping-scoped chat answer card', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUserPlan.mockResolvedValue('premium');
    mockBuildContextSnapshot.mockResolvedValue(fridgeWithBreadAndTomatoes());
  });

  it('asks the model for the same card shape the recipe chat uses', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Shopping tips' }));
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    const { systemPrompt } = promptSent();
    expect(systemPrompt).toContain('"title": "2-5 word heading for the answer"');
    expect(systemPrompt).toContain('"bullets"');
    expect(systemPrompt).toContain('"steps"');
    expect(systemPrompt).toContain('Never answer with one long paragraph');
  });

  it('returns the structured answer so the panel can render it as a card', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        title: 'Shopping tips',
        intro: 'A few things worth doing before you go.',
        bullets: ['Check the **fridge** first', 'Buy seasonal produce'],
        note: 'Prices are estimates.',
      })
    );
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.data.shoppingAnswer).toEqual({
      title: 'Shopping tips',
      intro: 'A few things worth doing before you go.',
      bullets: ['Check the **fridge** first', 'Buy seasonal produce'],
      steps: [],
      note: 'Prices are estimates.',
    });
    // The flat text stays readable for clients and for the session transcript.
    expect(res.payload.data.message).toBe(
      [
        'Shopping tips',
        'A few things worth doing before you go.',
        '- Check the **fridge** first',
        '- Buy seasonal produce',
        'Prices are estimates.',
      ].join('\n')
    );
  });

  it('still answers when the model replies with a plain message only', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ message: 'You already have bread.' }));
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    expect(res.statusCode).toBe(200);
    expect(res.payload.data.message).toBe('You already have bread.');
    expect(res.payload.data.shoppingAnswer).toBeUndefined();
  });

  it('reports the context names the answer echoed so the client can localize them', async () => {
    // The model answers in the user's language but reuses the stored name,
    // because the product dictionary only exists in the app.
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        title: 'Заміна курки',
        bullets: ['**Tofu**: відмінне джерело білка', 'Хліб не потрібен'],
        proposed_list: { summary: 'Заміна', items: [{ name: 'Tofu', quantity: 1 }] },
      })
    );
    const res = makeRes();

    await holoChatController.respond(makeReq({ message: 'чим замінити курку?' }), res);

    expect(res.payload.data.grounding.used_from_inventory).toContain('Tofu');
    // Only what the answer actually mentions — Tomatoes stays out of it.
    expect(res.payload.data.grounding.used_from_inventory).not.toContain('Tomatoes');
  });

  it('reads the list the client has open', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Tips' }));
    const res = makeRes();

    await holoChatController.respond(
      makeReq({
        shoppingContext: { shoppingList: [{ name: 'Chicken' }], listId: 'list-42' },
      }),
      res
    );

    expect(mockBuildContextSnapshot).toHaveBeenCalledWith('user-1', 'en', {
      shoppingListId: 'list-42',
    });
  });

  it('keeps the off-topic refusal as plain text', async () => {
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ off_topic: true }));
    const res = makeRes();

    await holoChatController.respond(makeReq({}), res);

    expect(res.payload.data.message).toBe('Here I can only help with your shopping list.');
    expect(res.payload.data.shoppingAnswer).toBeUndefined();
  });
});

/**
 * Everything the panel renders as text comes from the model, so the language
 * rules are the only thing standing between the user and a half-English chat.
 */
describe('shopping-scoped chat language', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUserPlan.mockResolvedValue('premium');
    mockBuildContextSnapshot.mockResolvedValue(fridgeWithBreadAndTomatoes());
    mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Tips' }));
  });

  it('names the language for every app language, not just the ones with a fallback', async () => {
    for (const [code, name] of [
      ['ua', 'Ukrainian'],
      ['sv', 'Swedish'],
      ['fi', 'Finnish'],
      ['da', 'Danish'],
      ['nl', 'Dutch'],
      ['pt', 'Portuguese'],
    ] as const) {
      jest.clearAllMocks();
      mockGetUserPlan.mockResolvedValue('premium');
      mockBuildContextSnapshot.mockResolvedValue(fridgeWithBreadAndTomatoes());
      mockCallResponsesAPI.mockResolvedValue(JSON.stringify({ title: 'Tips' }));

      await holoChatController.respond(makeReq({ language: code }), makeRes());

      expect(promptSent().userContent).toContain(`LANGUAGE: ${name}`);
    }
  });

  it('asks for the whole card in that language and forbids echoing raw unit codes', async () => {
    await holoChatController.respond(makeReq({ language: 'ua' }), makeRes());

    const { systemPrompt } = promptSent();
    expect(systemPrompt).toContain(
      'This covers every string the user reads: "title", "intro", "bullets", "steps", "note", the proposal "summary" and every item "reason" and "name"'
    );
    expect(systemPrompt).toContain('never echo the raw code');
    // The stored codes are the exception — the app writes them to the list.
    expect(systemPrompt).toContain(
      '"unit" must be one of "pieces", "kg", "L"'
    );
  });

  it('keeps the names it matches against the stored list untranslated', async () => {
    await holoChatController.respond(makeReq({ language: 'ua' }), makeRes());

    expect(promptSent().systemPrompt).toContain(
      'for an item you remove and for any "replaces" value, copy the name EXACTLY as it appears in the SHOPPING LIST block'
    );
  });
});
