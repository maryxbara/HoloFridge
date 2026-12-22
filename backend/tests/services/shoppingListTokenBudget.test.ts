/**
 * Shopping AI calls inside the 1,500-token input limit (and the 1,200-token
 * completion roof). Suggestions send the list and the fridge as short lines,
 * trimmed to fit, and the model answers with its changes only — the server
 * puts every untouched item back as "keep", because the app applies an answer
 * with any "keep" as the whole list. List cleanup rewrites at most 20 new
 * items; the rest are normalised without the model.
 */

const mockOrder = jest.fn();
const mockInventoryRows: Array<{ name: string; quantity: number | null; unit: string | null }> = [];

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: (...args: unknown[]) => {
          mockOrder(...args);
          return chain;
        },
        limit: async () => ({ data: mockInventoryRows }),
      };
      return chain;
    }),
  },
}));

jest.mock('../../src/utils/aiConsent', () => ({ hasAiConsent: jest.fn(async () => true) }));

const mockCreate = jest.fn();
jest.mock('../../src/services/aiService', () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  callGemini: jest.fn(),
}));

import {
  generateAISuggestions,
  normalizeShoppingItems,
  withUntouchedKept,
  NORMALIZE_MAX_ITEMS,
  SUGGESTION_MAX_CHANGES,
} from '../../src/services/shoppingListService';
import { estimateTokens, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';

function sentTokens(): number {
  const [system, user] = mockCreate.mock.calls[0][0].messages;
  return estimateTokens(system.content) + estimateTokens(user.content);
}

const longList = Array.from({ length: 80 }, (_, i) => ({
  name: `Йогурт грецький натуральний без цукру ${i}`,
  quantity: 2,
  unit: 'pieces',
  category: 'dairy_eggs',
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockInventoryRows.length = 0;
  for (let i = 0; i < 150; i++) mockInventoryRows.push({ name: `Сир твердий витриманий Пармезан ${i}`, quantity: 1, unit: 'kg' });
});

describe('AI suggestions', () => {
  beforeEach(() => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ summary: 'Дешевше', items: [] }) } }] });
  });

  it('fits a long list and a full fridge into the input budget', async () => {
    await generateAISuggestions({ mode: 'weekly', currentItems: longList, currency: 'EUR', language: 'ua' }, 'user-1');

    expect(sentTokens()).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    const user = mockCreate.mock.calls[0][0].messages[1].content;
    expect(user).toContain('1. Йогурт грецький натуральний без цукру 0 — 2 pieces, dairy_eggs');
    expect(user).toMatch(/\(\d+ more items stay as they are\)/);
    expect(user).toContain(`List ONLY what changes, at most ${SUGGESTION_MAX_CHANGES} items`);
  });

  it('reads the fridge soonest-expiring first, then newest', async () => {
    await generateAISuggestions({ mode: 'cheaper', currentItems: longList.slice(0, 3), currency: 'EUR', language: 'en' }, 'user-1');

    expect(mockOrder.mock.calls).toEqual([
      ['expiration_date', { ascending: true, nullsFirst: false }],
      ['created_at', { ascending: false }],
    ]);
  });

  it('returns the whole list: changes in place, every other item kept, the items the prompt had no room for too', async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({
        summary: 's',
        items: [
          { name: 'Greek yogurt 1', action: 'remove', ref: 2, reason: 'r' },
          { name: 'Кефір', quantity: 1, unit: 'pieces', category: 'dairy_eggs', action: 'replace', ref: 3, replaces: 'yogurt', reason: 'r' },
          { name: 'Банани', quantity: 6, unit: 'pieces', category: 'vegetables_fruits', action: 'add', reason: 'r' },
        ],
      }) } }],
    });

    const result = await generateAISuggestions({ mode: 'cheaper', currentItems: longList, currency: 'EUR', language: 'ua' }, 'user-1');

    expect(result.items).toHaveLength(80 + 1);
    expect(result.items[0]).toMatchObject({ name: longList[0].name, action: 'keep', quantity: 2 });
    expect(result.items[1]).toMatchObject({ name: longList[1].name, action: 'remove' });
    expect(result.items[2]).toMatchObject({ name: 'Кефір', action: 'replace', replaces: longList[2].name });
    expect(result.items[79]).toMatchObject({ name: longList[79].name, action: 'keep' });
    expect(result.items[80]).toMatchObject({ name: 'Банани', action: 'add' });
    expect(result.items.some((item: any) => 'ref' in item)).toBe(false);
  });
});

describe('withUntouchedKept', () => {
  const list = [
    { name: 'Milk', quantity: 1, unit: 'L', category: 'dairy_eggs' },
    { name: 'Bread', quantity: 1, unit: 'pieces', category: 'grains_bakery' },
  ];

  it('finds a removal by name when the ref is missing, and keeps an unmatched change at the end', () => {
    const out = withUntouchedKept(list, 2, [
      { name: 'bread', quantity: 1, unit: 'pieces', category: 'grains_bakery', action: 'remove' },
      { name: 'Хліб', quantity: 1, unit: 'pieces', category: 'grains_bakery', action: 'remove' },
    ]);

    expect(out.map((i) => [i.name, i.action])).toEqual([['Milk', 'keep'], ['Bread', 'remove'], ['Хліб', 'remove']]);
  });

  it('ignores a ref outside the list the model was shown', () => {
    const out = withUntouchedKept(list, 1, [{ name: 'x', quantity: 1, unit: 'pieces', category: 'drinks', action: 'remove', ref: 2 }]);

    expect(out.map((i) => i.action)).toEqual(['keep', 'keep', 'remove']);
  });
});

describe('list cleanup (Premium normalise)', () => {
  it('rewrites at most 20 new items with the model, inside the budget, and the rest without it', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ items: [{ name: 'Нут', quantity: 1, unit: 'pieces', category: 'legumes_beans', source: 'recipe' }] }) } }] });
    const items = Array.from({ length: 35 }, (_, i) => ({ name: `нут зціджений консервований ${i}`, quantity: 1, unit: 'pieces', source: 'recipe' as const }));
    const existing = longList.map((item) => ({ ...item, source: 'manual' }));

    const result = await normalizeShoppingItems(items, 'premium', 'user-1', existing);

    expect(sentTokens()).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    const user = mockCreate.mock.calls[0][0].messages[1].content;
    const sent = user.split('\n').filter((line: string) => line.startsWith('- нут'));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.length).toBeLessThanOrEqual(NORMALIZE_MAX_ITEMS);
    expect(result.items).toHaveLength(1 + items.length - sent.length);
    expect(result.items[result.items.length - 1].name).toBe('Нут зціджений консервований 34');
  });
});
