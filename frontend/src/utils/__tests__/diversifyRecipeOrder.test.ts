/**
 * Tests for the Recipes list diversity re-ranking pass.
 *
 * Match ranking stays the primary principle; this pass only breaks up runs of
 * near-identical recipes (same signature) among comparable match scores, and
 * never promotes a clearly weaker match above a stronger one.
 */

import { diversifyRecipeOrder } from '../diversifyRecipeOrder';

interface TestRecipe {
  id: string;
  signature: string;
  score: number;
}

const order = (recipes: TestRecipe[]): TestRecipe[] =>
  diversifyRecipeOrder(
    recipes,
    (r) => r.signature,
    (r) => r.score,
  );

const ids = (recipes: TestRecipe[]): string[] => recipes.map((r) => r.id);

describe('diversifyRecipeOrder', () => {
  it('breaks up a run of near-identical recipes with comparable scores', () => {
    // 3 tuna recipes (10/9/9) + pasta (9) + salad (8), already match-ranked.
    const ranked: TestRecipe[] = [
      { id: 'tuna-10', signature: 'tuna', score: 10 },
      { id: 'tuna-9a', signature: 'tuna', score: 9 },
      { id: 'tuna-9b', signature: 'tuna', score: 9 },
      { id: 'pasta-9', signature: 'pasta', score: 9 },
      { id: 'salad-8', signature: 'salad', score: 8 },
    ];

    const result = order(ranked);

    // Top of the list is still "cook now", but consecutive items differ.
    expect(ids(result).slice(0, 4)).toEqual([
      'tuna-10',
      'pasta-9',
      'tuna-9a',
      'salad-8',
    ]);
    // Never tuna, tuna, tuna at the top.
    expect(result[0].signature).toBe('tuna');
    expect(result[1].signature).not.toBe('tuna');
  });

  it('keeps a strong match #1 and never demotes it below weak ones', () => {
    const ranked: TestRecipe[] = [
      { id: 'tuna-10', signature: 'tuna', score: 10 },
      { id: 'tuna-5', signature: 'tuna', score: 5 },
      { id: 'pasta-5', signature: 'pasta', score: 5 },
      { id: 'salad-5', signature: 'salad', score: 5 },
    ];

    const result = order(ranked);

    expect(result[0].id).toBe('tuna-10');
  });

  it('is deterministic: same inventory state yields identical order', () => {
    const ranked: TestRecipe[] = [
      { id: 'tuna-10', signature: 'tuna', score: 10 },
      { id: 'tuna-9a', signature: 'tuna', score: 9 },
      { id: 'tuna-9b', signature: 'tuna', score: 9 },
      { id: 'pasta-9', signature: 'pasta', score: 9 },
      { id: 'salad-8', signature: 'salad', score: 8 },
    ];

    const first = ids(order([...ranked]));
    const second = ids(order([...ranked]));

    expect(second).toEqual(first);
  });

  it('does not mutate the input array', () => {
    const ranked: TestRecipe[] = [
      { id: 'a', signature: 'tuna', score: 9 },
      { id: 'b', signature: 'tuna', score: 9 },
      { id: 'c', signature: 'pasta', score: 9 },
    ];
    const snapshot = ids(ranked);

    order(ranked);

    expect(ids(ranked)).toEqual(snapshot);
  });
});
