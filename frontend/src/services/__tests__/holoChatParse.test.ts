/**
 * How a Holo chat answer becomes a message: a shopping answer with nothing to
 * list is text (it used to fall through to "Your inventory is empty"), and a
 * data answer is written in the app language.
 */
jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/services/supabase', () => ({ supabase: {} }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({}) } }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => ({ language: 'en' }) } }));
jest.mock('@/services/aiConsentGate', () => ({ handleAiConsentRefusal: jest.fn(), isAiConsentRefusal: () => false }));
jest.mock('@/services/limitNotices', () => ({ LIMIT_NOTICE_HEADER: 'x-limit-notice', surfaceLimitNotices: jest.fn() }));
jest.mock('@/utils/productNameTranslation', () => ({
  translateProductName: (name: string) => name,
  translateProductNamesIn: (text: string) => text,
}));
jest.mock('@/i18n', () => ({
  __esModule: true,
  default: {
    language: 'en',
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key),
  },
}));

import { chatFailedMessage, parseHoloChatResponse } from '../chatService';

describe('a chat request that never reaches the server', () => {
  it('says it could not reach the kitchen, in the app language, never answers around the question', () => {
    expect(chatFailedMessage()).toBe('holoTopics.chat.failed');
  });
});

describe('parseHoloChatResponse', () => {
  it('a shopping answer with no list is plain text, never the empty inventory card', () => {
    const { metadata } = parseHoloChatResponse({ mode: 'shopping_list', message_short: 'Here is your list.', cards: [], actions: [] }, 'c1');
    expect(metadata.type).toBe('inventory_help');
  });

  it('a shopping answer with a list card keeps its card', () => {
    const card = { type: 'shopping_list', title: '', groups: [{ group: '', items: [{ name: 'Rice', qty: '400 g' }] }] };
    const { metadata } = parseHoloChatResponse({ mode: 'shopping_list', message_short: 'You need rice.', cards: [card], actions: [] }, 'c1');
    expect(metadata.type).toBe('shopping_list');
    expect(metadata.data.shoppingList).toEqual(card);
  });

  it('the v1 "your list" card ({ count, items }, no groups) is text, never a shopping card', () => {
    const v1Response = {
      messages: [
        { type: 'text', text: 'You have 2 items on your list.' },
        { type: 'card', cardType: 'shopping', cardVersion: 1, data: { count: 2, items: [{ id: 'a', name: 'Milk' }, { id: 'b', name: 'Eggs' }] } },
      ],
    };
    const { metadata } = parseHoloChatResponse({ mode: 'inventory_help', message_short: 'You have 2 items on your list.', cards: [], actions: [], v1Response }, 'c1');
    expect(metadata.type).not.toBe('shopping_list');
    expect(metadata.data.shoppingList).toBeUndefined();
  });

  it('a shopping_list card without groups is text', () => {
    const { metadata } = parseHoloChatResponse({ mode: 'shopping_list', message_short: 'Here.', cards: [{ type: 'shopping_list', title: 'List' }], actions: [] }, 'c1');
    expect(metadata.type).toBe('inventory_help');
    expect(metadata.data.shoppingList).toBeUndefined();
  });

  it('Shopping, 3 items: the grouped list is written from holo_answer, not the English fallback', () => {
    const holo_answer = {
      kind: 'list_sections',
      status: 'ok',
      total: 3,
      items: [
        { name: 'Milk', quantity: 1, unit: 'l', section: 'dairy_eggs' },
        { name: 'Bread', quantity: 1, unit: 'pcs', section: 'grains_bakery' },
        { name: 'Apples', quantity: 6, unit: 'pcs', section: 'vegetables_fruits' },
      ],
    };
    const { content, metadata } = parseHoloChatResponse(
      {
        mode: 'inventory_help',
        message_short: 'Your 3 items by section.',
        cards: [],
        actions: [{ type: 'open_screen', label: 'Review list', params: { screen: 'shopping' } }],
        holo_answer,
      },
      'c1'
    );
    expect(content).toContain('holoAnswers.list_sections.ok:{"count":3}');
    expect(content).toContain('**home.categories.dairyEggs**');
    expect(content).toContain('Milk');
    expect(content).not.toContain('Your 3 items by section.');
    expect(metadata.type).toBe('inventory_help');
    expect(metadata.data.holoAnswer).toEqual(holo_answer);
    expect(metadata.data.actions).toEqual([{ type: 'open_screen', label: '', params: { screen: 'shopping' } }]);
  });

  it('an answer kind this build does not know shows the server sentence', () => {
    const { content } = parseHoloChatResponse({ mode: 'inventory_help', message_short: 'Server says.', holo_answer: { kind: 'later', status: 'ok' } }, 'c1');
    expect(content).toBe('Server says.');
  });
});
