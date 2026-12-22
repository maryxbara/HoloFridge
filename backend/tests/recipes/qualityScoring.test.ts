import { describe, expect, test } from '@jest/globals';
import { scoreRecipeQuality } from '../../src/utils/qualityScorer.js';
import type { NormalizedIngredient } from '../../src/utils/ingredientParser.js';

describe('qualityScorer', () => {
  test('publishing-threshold recipe scores >= 60', () => {
    const ingredients: NormalizedIngredient[] = [
      { raw: '200g flour', qty: 200, unit: 'g', item: 'flour', notes: null },
      { raw: '2 eggs', qty: 2, unit: 'piece', item: 'eggs', notes: null },
      { raw: '100ml milk', qty: 100, unit: 'ml', item: 'milk', notes: null },
      { raw: '1 tbsp sugar', qty: 1, unit: 'tbsp', item: 'sugar', notes: null },
      { raw: '1 tsp salt', qty: 1, unit: 'tsp', item: 'salt', notes: null },
    ];
    const steps = [
      'Whisk eggs with milk until smooth.',
      'Add flour, sugar, and salt; whisk to a batter.',
      'Let the batter rest for 10 minutes.',
      'Cook on a hot pan until golden on both sides.',
    ];

    const r = scoreRecipeQuality({
      title: 'Pancakes',
      rawTextForArtifacts: 'Plain text',
      ingredientsNormalized: ingredients,
      stepsNormalized: steps,
    });

    expect(r.score).toBeGreaterThanOrEqual(60);
  });

  test('wiki artifacts are penalized', () => {
    const ingredients: NormalizedIngredient[] = [
      { raw: 'salt', qty: null, unit: null, item: 'salt', notes: null },
      { raw: 'water', qty: null, unit: null, item: 'water', notes: null },
      { raw: 'flour', qty: null, unit: null, item: 'flour', notes: null },
      { raw: 'yeast', qty: null, unit: null, item: 'yeast', notes: null },
    ];
    const steps = ['Mix ingredients thoroughly and bake until done.'];

    const r = scoreRecipeQuality({
      title: 'Bread',
      rawTextForArtifacts: '== Heading == {{Template}} [[Link]]',
      ingredientsNormalized: ingredients,
      stepsNormalized: steps,
    });

    expect(r.reasons.join('|')).toMatch(/wiki_artifacts/);
    expect(r.score).toBeLessThanOrEqual(70);
  });
});


