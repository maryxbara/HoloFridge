/**
 * A tapped suggested question through the chat endpoint's service: the key
 * decides the answer, the user's data is read, no model is called, and the
 * turn is remembered. Then the model's own shopping cards: a line already open
 * on the list is never proposed again.
 */
jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

let mockDb: { from: (table: string) => unknown; rpc?: (...a: unknown[]) => unknown } = { from: () => { throw new Error('no db'); } };
jest.mock('../../src/config/supabase', () => ({
  supabase: { from: (table: string) => mockDb.from(table), rpc: (...a: unknown[]) => mockDb.rpc?.(...a) },
}));

const mockPersist = jest.fn(async () => 'conv-1');
jest.mock('../../src/services/holoChatHistoryService', () => ({
  persistChatTurn: (...a: unknown[]) => mockPersist(...(a as [])),
  getThreadMemory: jest.fn(async () => []),
  getLastMealCard: jest.fn(async () => null),
}));
jest.mock('../../src/utils/llmUsageLog', () => ({ logDeterministicAnswer: jest.fn(), logLlmUsage: jest.fn() }));
const mockGenerate = jest.fn();
jest.mock('../../src/services/holoResponseGenerator', () => ({ generateHoloResponse: (...a: unknown[]) => mockGenerate(...a) }));
const mockRouteAI = jest.fn();
jest.mock('../../src/services/holoIntentRouter', () => ({ routeIntent: (...a: unknown[]) => mockRouteAI(...a) }));

import { respondToMainChat, withoutListedItems } from '../../src/services/holoMainChatService';
import { fakeSupabase } from '../helpers/fakeSupabase';

const U = 'user-1';
const line = (name: string, quantity: number, unit: string, aisle_category: string, is_checked = false) => ({
  id: name, shopping_list_id: 'l1', name, quantity, unit, aisle_category, is_checked, created_at: '2026-10-19T08:00:00Z',
});

function params(overrides: Partial<Parameters<typeof respondToMainChat>[0]> = {}): Parameters<typeof respondToMainChat>[0] {
  return {
    userId: U,
    userMessage: 'Group my list by store section.',
    language: 'en',
    languageName: 'English',
    userPlan: 'free',
    isPremium: false,
    focusIngredients: [],
    clientMessageId: 'm1',
    requestId: 'r1',
    shoppingListId: 'l1',
    topic: 'shopping',
    suggestion: 'shopping.sections',
    startTime: Date.now(),
    ...overrides,
  } as Parameters<typeof respondToMainChat>[0];
}

beforeEach(() => {
  mockDb = fakeSupabase({
    shopping_lists: [{ id: 'l1', user_id: U, created_at: '2026-10-19T00:00:00Z' }],
    shopping_list_items: [line('Milk', 1, 'l', 'dairy_eggs'), line('Bread', 1, 'pcs', 'grains_bakery'), line('Apples', 6, 'pcs', 'vegetables_fruits')],
  });
  mockPersist.mockClear();
  mockGenerate.mockClear();
  mockRouteAI.mockClear();
});

describe('respondToMainChat with a suggested question', () => {
  it.each(['free', 'standard', 'premium'] as const)('Shopping chat, 3 items, %s: the list grouped from the database, no model call', async (plan) => {
    const result = await respondToMainChat(params({ userPlan: plan, isPremium: plan === 'premium' }));
    const data = result.data as any;

    expect(result.meta).toMatchObject({ model: 'deterministic', intentKey: 'SUGGESTION:shopping.sections', preRouted: 'suggestion', conversationId: 'conv-1' });
    expect(data.holo_answer).toMatchObject({ kind: 'list_sections', status: 'ok', total: 3 });
    expect(data.holo_answer.items.map((i: any) => i.name)).toEqual(['Milk', 'Bread', 'Apples']);
    expect(data.message_short).toContain('**Dairy & eggs**\n- Milk · 1 l');
    expect(data.message_short).not.toMatch(/paste|don't see|inventory is empty/i);
    expect(data.cards).toEqual([]);
    expect(mockGenerate).not.toHaveBeenCalled();
    expect(mockRouteAI).not.toHaveBeenCalled();
    expect(mockPersist).toHaveBeenCalledWith(expect.objectContaining({ userId: U, scope: 'topic', scopeId: 'shopping' }));
  });

  it.each([
    ['What do I usually buy?', 'SUGGESTION:shopping.usual'],
    ['Group my list by store section.', 'SUGGESTION:shopping.sections'],
  ])('Premium main chat, "%s" typed with no key: answered from data, the model router is never asked', async (message, intentKey) => {
    const result = await respondToMainChat(params({ userMessage: message, suggestion: undefined, topic: undefined, userPlan: 'premium', isPremium: true }));
    expect(result.meta).toMatchObject({ model: 'deterministic', intentKey, preRouted: 'suggestion' });
    expect((result.data as any).cards).toEqual([]);
    expect(mockRouteAI).not.toHaveBeenCalled();
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('"What should I use first?" on free reaches the expiring list, not HELP', async () => {
    mockDb = fakeSupabase({
      inventory_items: [{ id: 'i1', user_id: U, name: 'Milk', quantity: 1, unit: 'l', location: 'fridge', category: 'dairy_eggs', expiration_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) }],
    });
    const result = await respondToMainChat(params({ userMessage: 'What should I use first?', topic: 'fridge', suggestion: 'fridge.use_first' }));
    expect(result.meta).toMatchObject({ intentKey: 'show_expiring' });
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('a fridge that cannot be read is answered as a failure, never as "your inventory is empty"', async () => {
    mockDb = fakeSupabase({}, { inventory_items: { message: 'timeout' } });
    const result = await respondToMainChat(params({ userMessage: 'What should I use first?', topic: 'fridge', suggestion: 'fridge.use_first' }));
    const data = result.data as any;
    expect(result.meta).toMatchObject({ intentKey: 'SOURCE_UNAVAILABLE' });
    expect(data.holo_answer).toEqual({ kind: 'source', status: 'inventory_unavailable' });
    expect(data.message_short).toBe('I could not open your fridge just now, so try again in a moment.');
    expect(data.cards).toEqual([]);
  });

  it('a list that cannot be read is answered as a failure, never as empty', async () => {
    mockDb = fakeSupabase({ shopping_lists: [{ id: 'l1', user_id: U, created_at: '2026-10-19T00:00:00Z' }] }, { shopping_list_items: { message: 'timeout' } });
    const data = (await respondToMainChat(params())).data as any;
    expect(data.holo_answer).toEqual({ kind: 'list_sections', status: 'unavailable' });
    expect(data.message_short).not.toMatch(/empty/i);
  });
});

describe('withoutListedItems', () => {
  const open = [{ id: '1', name: 'Milk', quantity: 1, unit: 'l', section: 'dairy_eggs', checked: false }];
  const card = (names: string[]) => ({ type: 'shopping_list', title: '', groups: [{ group: '', items: names.map((name) => ({ name })) }] });

  it('drops proposals already open on the list, keeps different products', () => {
    const out = withoutListedItems({ mode: 'shopping_list', cards: [card(['milk', 'Oat milk', 'Rice'])], grounding: { missing_items: ['Milk', 'Rice'] } }, open);
    expect(out.cards[0].groups[0].items.map((i: any) => i.name)).toEqual(['Oat milk', 'Rice']);
    expect(out.grounding.missing_items).toEqual(['Rice']);
    expect(out.mode).toBe('shopping_list');
  });

  it('a shopping answer left with nothing to add is text, not an empty card', () => {
    const out = withoutListedItems({ mode: 'shopping_list', cards: [card(['Milk'])] }, open);
    expect(out.cards).toEqual([]);
    expect(out.mode).toBe('inventory_help');
  });

  it('leaves other cards and an unknown list alone', () => {
    const recipe = { type: 'recipe', title: 'Pancakes' };
    expect(withoutListedItems({ mode: 'recipe_suggest', cards: [recipe] }, open).cards).toEqual([recipe]);
    expect(withoutListedItems({ mode: 'shopping_list', cards: [card(['Milk'])] }, null).cards).toHaveLength(1);
  });
});
