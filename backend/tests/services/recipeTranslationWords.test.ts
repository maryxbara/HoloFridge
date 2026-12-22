/**
 * A Holo recipe is translated by the model, words only. A long one goes as two
 * parts, each its own call inside 1,500 input and 1,500 output tokens.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

const mockCall = jest.fn();
jest.mock('../../src/services/aiService', () => ({
  executeWithFallback: (_task: string, run: (provider: string) => Promise<unknown>) => run('openai'),
  callOpenAI: (...args: unknown[]) => mockCall(...args),
  callGemini: (...args: unknown[]) => mockCall(...args),
}));

import { recipeTranslationService, splitRecipeWords, TRANSLATION_PART_TOKEN_BUDGET } from '../../src/services/recipeTranslationService';
import { getAiUsageContext, newActionTokenLedger, runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import type { LocalizableRecipeText } from '../../src/utils/recipeTextLanguage';

function recipe(ingredients: number, steps: number, stepText = 'Cook the chicken (400 g) in olive oil for 6 to 7 minutes until golden, then set it aside on a warm plate.'): LocalizableRecipeText {
  return {
    title: 'Creamy chicken and mushroom pasta',
    description: 'A rich weeknight pasta.',
    ingredients: Array.from({ length: ingredients }, (_, i) => ({ name: `Ingredient ${i} (100 g)`, quantity: 100, unit: 'g' })),
    steps: Array.from({ length: steps }, (_, i) => ({ number: i + 1, description: `${i + 1}. ${stepText}` })),
  };
}

/** The token allowance each call ran under. */
const callLedgers: unknown[] = [];

/** Answers like a translator: every string marked, lists the length they came. */
function translator() {
  mockCall.mockImplementation(async (prompt: string) => {
    callLedgers.push(getAiUsageContext()?.actionTokens);
    const payload = JSON.parse(prompt.slice(prompt.indexOf('\n\n{') + 2));
    const mark = (s: string) => `UA ${s}`;
    return JSON.stringify(
      Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, Array.isArray(v) ? v.map(mark) : mark(v as string)])),
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  callLedgers.length = 0;
  translator();
});

describe('translateRecipeWords', () => {
  it('translates a normal recipe in one call, keeping amounts and step numbers', async () => {
    const source = recipe(14, 8);
    const out = await recipeTranslationService.translateRecipeWords(source, 'ua');

    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(mockCall.mock.calls[0][1]).toMatchObject({ maxTokens: 1500 });
    expect(out?.title).toBe(`UA ${source.title}`);
    expect(out?.ingredients[3]).toEqual({ name: 'UA Ingredient 3 (100 g)', quantity: 100, unit: 'g' });
    expect(out?.steps[7]).toMatchObject({ number: 8, description: `UA ${source.steps[7].description}` });
    expect(source.title).toBe('Creamy chicken and mushroom pasta');
  });

  it('splits a long recipe into two parts, each within its budget and its own allowance', async () => {
    const source = recipe(20, 16);
    const parts = splitRecipeWords(source)!;
    expect(parts).toHaveLength(2);
    for (const part of parts) expect(part.reduce((n, s) => n + s.cost, 0)).toBeLessThanOrEqual(TRANSLATION_PART_TOKEN_BUDGET);

    const parent = newActionTokenLedger();
    const out = await runWithAiUsageContext({ featureKey: 'recipe.localize', origin: 'request', actionTokens: parent }, () =>
      recipeTranslationService.translateRecipeWords(source, 'ua'),
    );

    expect(mockCall).toHaveBeenCalledTimes(2);
    expect(callLedgers).not.toContain(parent);
    expect(callLedgers[0]).not.toBe(callLedgers[1]);
    expect(out?.ingredients.every((i) => i.name.startsWith('UA '))).toBe(true);
    expect(out?.steps.every((s) => s.description.startsWith('UA '))).toBe(true);
    expect(out?.steps.map((s) => s.number)).toEqual(source.steps.map((s) => s.number));
  });

  it('leaves a recipe longer than two parts untranslated without calling the model', async () => {
    const out = await recipeTranslationService.translateRecipeWords(recipe(60, 40), 'ua');
    expect(out).toBeNull();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('does not trust an answer whose lists changed length', async () => {
    mockCall.mockResolvedValueOnce(JSON.stringify({ t: 'UA', d: 'UA', i: ['only one'], s: [] }));
    expect(await recipeTranslationService.translateRecipeWords(recipe(3, 2), 'ua')).toBeNull();
  });

  it('returns null when the call fails', async () => {
    mockCall.mockRejectedValueOnce(new Error('action_token_limit'));
    expect(await recipeTranslationService.translateRecipeWords(recipe(3, 2), 'ua')).toBeNull();
  });
});
