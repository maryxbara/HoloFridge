import { describe, expect, test } from '@jest/globals';
import { computeContentFingerprint } from '../../src/utils/contentFingerprint.js';
import type { NormalizedIngredient } from '../../src/utils/ingredientParser.js';

describe('contentFingerprint', () => {
  test('is stable across ingredient order', () => {
    const ingredientsA: NormalizedIngredient[] = [
      { raw: '1 cup sugar', qty: 1, unit: 'cup', item: 'sugar', notes: null },
      { raw: '2 eggs', qty: 2, unit: 'piece', item: 'eggs', notes: null },
    ];
    const ingredientsB: NormalizedIngredient[] = [ingredientsA[1], ingredientsA[0]];

    const steps = ['Mix well.', 'Bake 10 minutes.'];

    const a = computeContentFingerprint({ servings: 2, ingredientsNormalized: ingredientsA, stepsNormalized: steps });
    const b = computeContentFingerprint({ servings: 2, ingredientsNormalized: ingredientsB, stepsNormalized: steps });

    expect(a).toEqual(b);
  });
});


