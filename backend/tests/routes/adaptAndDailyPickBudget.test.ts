/**
 * The recipe-adapt and daily-pick prompts stay inside their token budgets for
 * the longest recipe and the fullest fridge, and map the model's answer back.
 */

jest.mock('../../src/config/env', () => ({ env: { OPENAI_API_KEY: 'test-key' } }));
jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../src/utils/aiBilling', () => ({ installAiBilling: (client: unknown) => client }));
jest.mock('../../src/ai/providers/openai', () => ({ installPrimaryModelRouting: (client: unknown) => client }));
jest.mock('openai', () => ({ __esModule: true, default: jest.fn().mockImplementation(() => ({})) }));
jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

import { ADAPT_PROMPT_TOKEN_BUDGET, buildAdaptPrompt, mergeSteps, stepsToRewrite } from '../../src/routes/swapRoutes';
import { buildRecipePrompt, DAILY_PICK_PROMPT_TOKEN_BUDGET, inventoryIdFromRef } from '../../src/routes/suggestionRoutes';
import { estimateTokens } from '../../src/services/holoScopedContext';

describe('recipe adapt', () => {
  it('rewrites only the steps that name a missing ingredient, inflected or not', () => {
    const steps = ['Boil the pasta.', 'Stir in the сметану and herbs.', 'Serve hot.'];
    expect(stepsToRewrite(steps, ['сметана'])).toEqual([1]);
  });

  it('sends every step when none names the missing ingredient', () => {
    expect(stepsToRewrite(['Mix.', 'Bake.'], ['saffron'])).toEqual([0, 1]);
  });

  it('merges the rewritten steps back, and keeps the originals on a mismatched reply', () => {
    const steps = ['a', 'b', 'c'];
    expect(mergeSteps(steps, [0, 2], ['A', 'C'])).toEqual(['A', 'b', 'C']);
    expect(mergeSteps(steps, [0, 2], ['A'])).toEqual(steps);
    expect(mergeSteps(steps, [], [])).toEqual(steps);
  });

  it('fits the longest recipe inside the budget', () => {
    const recipe = {
      key: 'r',
      title: 'Very long title '.repeat(30),
      servings: 4,
      ingredients: Array.from({ length: 40 }, (_, i) => ({ name: `ingredient number ${i} with a long name`, quantity: 250, unit: 'g' })),
      steps: Array.from({ length: 30 }, (_, i) => `Step ${i}: add the butter, stir slowly for several minutes and season it well. `.repeat(4)),
      per_serving: null,
      fromLibrary: true,
    } as any;
    const candidates = Array.from({ length: 3 }, (_, i) => ({
      missing: 'butter',
      inventory_item_id: `00000000-0000-4000-8000-00000000000${i}`,
      name: `olive oil ${i}`,
      grams: 30,
    }));
    const prompt = buildAdaptPrompt(recipe, candidates, ['pasta', 'tomato'.repeat(40)]);
    expect(estimateTokens(prompt.system) + estimateTokens(prompt.user)).toBeLessThanOrEqual(ADAPT_PROMPT_TOKEN_BUDGET);
    expect(prompt.stepIndexes.length).toBeGreaterThan(0);
    expect(JSON.parse(prompt.user).steps).toEqual(prompt.stepIndexes.map((i) => recipe.steps[i]));
  });
});

describe('daily pick', () => {
  const inventory = Array.from({ length: 200 }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    name: `Product with a fairly long name number ${i}`,
  }));

  it('fits a full fridge and long allergy lists inside the budget', () => {
    const prompt = buildRecipePrompt(inventory, {
      diet_type: 'vegetarian',
      allergies: Array.from({ length: 80 }, (_, i) => `allergen ${i}`),
      disliked: Array.from({ length: 80 }, (_, i) => `disliked ${i}`),
    });
    expect(estimateTokens(prompt.system) + estimateTokens(prompt.user)).toBeLessThanOrEqual(DAILY_PICK_PROMPT_TOKEN_BUDGET);
    expect(prompt.refs.length).toBeGreaterThan(0);
    expect(prompt.refs.length).toBeLessThan(inventory.length);
    expect(prompt.user).not.toContain(inventory[0].id);
  });

  it('maps "#n" back to the inventory id and rejects ids the fridge does not have', () => {
    const refs = ['id-a', 'id-b'];
    const ids = new Set(['id-a', 'id-b', 'id-c']);
    expect(inventoryIdFromRef('#2', refs, ids)).toBe('id-b');
    expect(inventoryIdFromRef('1', refs, ids)).toBe('id-a');
    expect(inventoryIdFromRef('#9', refs, ids)).toBeNull();
    expect(inventoryIdFromRef('id-c', refs, ids)).toBe('id-c');
    expect(inventoryIdFromRef('made-up', refs, ids)).toBeNull();
    expect(inventoryIdFromRef(null, refs, ids)).toBeNull();
  });
});
