/**
 * Premium ingredient matching when a recipe is cooked: names that are the same
 * product are matched in code, and only the ingredients left over go to the
 * model — in one call, inside the 1,500-token input limit, with the fridge
 * listed soonest-expiring first. It used to be one call per ingredient, each
 * carrying the whole fridge.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn() } }));

const mockCreate = jest.fn();
jest.mock('../../src/services/aiService', () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  groq: null,
  callGemini: jest.fn(),
  executeWithFallback: jest.fn(async (_task: string, run: (provider: string) => Promise<string>) => run('openai')),
}));

import { matchIngredientsForPremium, sameProductName, type InventoryItem } from '../../src/services/inventoryDeductionService';
import { estimateTokens, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';

function item(id: string, name: string, expiration_date: string | null = null): InventoryItem {
  return { id, name, quantity: 1, unit: 'pieces', category: 'other', location: 'fridge', expiration_date, is_open: false };
}

function answer(matches: Array<{ ingredient: number; item: number | null }>) {
  mockCreate.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ matches }) } }] });
}

beforeEach(() => jest.clearAllMocks());

describe('sameProductName', () => {
  it('ignores case, spacing and a plural ending, and nothing else', () => {
    expect(sameProductName('Tomatoes', ' tomato ')).toBe(true);
    expect(sameProductName('Яйця', 'яйця')).toBe(true);
    expect(sameProductName('chicken stock', 'chicken breast')).toBe(false);
    expect(sameProductName('milk', 'coconut milk')).toBe(false);
  });
});

describe('matchIngredientsForPremium', () => {
  it('makes no call when every name matches in code', async () => {
    const fridge = [item('1', 'Eggs'), item('2', 'Milk')];

    const matches = await matchIngredientsForPremium([{ name: 'egg', quantity: 2, unit: 'pieces' }, { name: 'milk', quantity: 200, unit: 'ml' }], fridge);

    expect(mockCreate).not.toHaveBeenCalled();
    expect(matches.get(0)?.id).toBe('1');
    expect(matches.get(1)?.id).toBe('2');
  });

  it('sends only the leftovers, in one call, fridge soonest-expiring first', async () => {
    const fridge = [item('1', 'Eggs'), item('2', 'Frozen chicken breast', '2026-11-01'), item('3', 'Chicken stock', '2026-10-20')];
    answer([{ ingredient: 1, item: 2 }]);

    const matches = await matchIngredientsForPremium(
      [{ name: 'eggs', quantity: 2, unit: 'pieces' }, { name: 'chicken breast', quantity: 300, unit: 'g' }],
      fridge,
    );

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const user = mockCreate.mock.calls[0][0].messages[1].content;
    expect(user).toContain('1. chicken breast (300 g)');
    expect(user).not.toMatch(/\d\. eggs/);
    expect(user.indexOf('Chicken stock')).toBeLessThan(user.indexOf('Frozen chicken breast'));
    expect(matches.get(0)?.id).toBe('1');
    expect(matches.get(1)?.id).toBe('2');
  });

  it('fits a long recipe and a full fridge into the input budget', async () => {
    const fridge = Array.from({ length: 200 }, (_, i) => item(String(i), `Сир твердий витриманий Пармезан ${i}`));
    const ingredients = Array.from({ length: 40 }, (_, i) => ({ name: `спеції для курки суміш ${i}`, quantity: 1, unit: 'tsp' }));
    answer([]);

    await matchIngredientsForPremium(ingredients, fridge);

    const [system, user] = mockCreate.mock.calls[0][0].messages;
    expect(estimateTokens(system.content) + estimateTokens(user.content)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(mockCreate.mock.calls[0][0].max_tokens).toBeLessThanOrEqual(1500);
  });

  it('ignores numbers outside the lists and survives a broken answer', async () => {
    const fridge = [item('1', 'Rice')];
    answer([{ ingredient: 5, item: 1 }, { ingredient: 1, item: 9 }]);
    expect((await matchIngredientsForPremium([{ name: 'basmati', quantity: 1, unit: 'cup' }], fridge)).size).toBe(0);

    mockCreate.mockResolvedValue({ choices: [{ message: { content: 'not json' } }] });
    expect((await matchIngredientsForPremium([{ name: 'basmati', quantity: 1, unit: 'cup' }], fridge)).size).toBe(0);
  });
});
