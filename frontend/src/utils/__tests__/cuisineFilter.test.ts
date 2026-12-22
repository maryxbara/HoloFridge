/**
 * Tests for the Cuisines filter feature.
 *
 * Covers the pure filtering/derivation helpers and their integration with the
 * EXISTING Recipes ordering pipeline (ingredient-match ranking first, then the
 * diversity re-ranking pass). The filter is applied BEFORE ranking, so these
 * tests reproduce that pipeline to prove ordering is preserved and the
 * diversity pass still runs. No network is touched anywhere in the flow.
 */

import {
  normalizeCuisineKey,
  deriveAvailableCuisines,
  filterRecipesByCuisines,
} from '../cuisineFilter';
import { diversifyRecipeOrder } from '../diversifyRecipeOrder';

interface TestRecipe {
  id: string;
  cuisine?: string;
  matchCount: number;
  quality_score: number;
  signature: string; // "mainIngredient|cuisine" like the real screen builds
}

const recipe = (
  id: string,
  cuisine: string,
  matchCount: number,
  signature: string,
  quality_score = 0,
): TestRecipe => ({ id, cuisine, matchCount, quality_score, signature });

/** Mirrors the existing RecipesScreen pipeline: match-count desc, then quality,
 *  then the diversity re-ranking pass. Not the code under test — used only to
 *  assert the cuisine filter composes with it without altering it. */
function rankLikeScreen(recipes: TestRecipe[]): TestRecipe[] {
  const ranked = [...recipes].sort((a, b) => {
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    return b.quality_score - a.quality_score;
  });
  return diversifyRecipeOrder(
    ranked,
    (r) => r.signature,
    (r) => r.matchCount,
  );
}

describe('normalizeCuisineKey', () => {
  it('lowercases, trims and collapses spaces/hyphens to underscores', () => {
    expect(normalizeCuisineKey('Middle Eastern')).toBe('middle_eastern');
    expect(normalizeCuisineKey('  Latin-American ')).toBe('latin_american');
    expect(normalizeCuisineKey('Italian')).toBe('italian');
  });

  it('returns empty string for missing cuisine', () => {
    expect(normalizeCuisineKey(undefined)).toBe('');
    expect(normalizeCuisineKey(null)).toBe('');
    expect(normalizeCuisineKey('')).toBe('');
  });
});

describe('deriveAvailableCuisines', () => {
  it('derives distinct cuisines with counts, sorted by frequency then key', () => {
    const recipes = [
      { cuisine: 'Italian' },
      { cuisine: 'italian' },
      { cuisine: 'Japanese' },
      { cuisine: 'Mexican' },
      { cuisine: 'Mexican' },
      { cuisine: 'Mexican' },
      { cuisine: '' }, // ignored
      { cuisine: undefined }, // ignored
    ];
    expect(deriveAvailableCuisines(recipes)).toEqual([
      { key: 'mexican', count: 3 },
      { key: 'italian', count: 2 },
      { key: 'japanese', count: 1 },
    ]);
  });

  it('is derived from data only (empty in -> empty out, nothing hardcoded)', () => {
    expect(deriveAvailableCuisines([])).toEqual([]);
  });
});

describe('filterRecipesByCuisines', () => {
  const recipes = [
    recipe('r1', 'italian', 3, 'pasta|italian'),
    recipe('r2', 'italian', 3, 'pasta|italian'),
    recipe('r3', 'japanese', 2, 'sushi|japanese'),
    recipe('r4', 'mexican', 5, 'taco|mexican'),
    recipe('r5', 'italian', 1, 'pasta|italian'),
  ];

  it('selecting 2 cuisines shows ONLY those cuisines, mixed together', () => {
    const filtered = filterRecipesByCuisines(recipes, ['italian', 'japanese']);
    const cuisines = new Set(filtered.map((r) => r.cuisine));
    expect(cuisines).toEqual(new Set(['italian', 'japanese']));
    expect(filtered.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r5']);
    // The mexican recipe (highest match) is excluded despite ranking highest.
    expect(filtered.find((r) => r.id === 'r4')).toBeUndefined();
  });

  it('preserves input order (so downstream match ranking still governs)', () => {
    const filtered = filterRecipesByCuisines(recipes, ['italian', 'japanese']);
    expect(filtered).toEqual([recipes[0], recipes[1], recipes[2], recipes[4]]);
  });

  it('empty selection returns the full list (clearing restores everything)', () => {
    expect(filterRecipesByCuisines(recipes, [])).toEqual(recipes);
    expect(filterRecipesByCuisines(recipes, []).map((r) => r.id)).toEqual([
      'r1', 'r2', 'r3', 'r4', 'r5',
    ]);
  });

  it('normalizes selected keys (accepts raw labels)', () => {
    const filtered = filterRecipesByCuisines(
      [recipe('a', 'Middle Eastern', 1, 'x|middle_eastern')],
      ['middle eastern'],
    );
    expect(filtered.map((r) => r.id)).toEqual(['a']);
  });

  it('returns an empty list when no recipe matches (empty result state)', () => {
    const filtered = filterRecipesByCuisines(recipes, ['thai']);
    expect(filtered).toEqual([]);
  });
});

describe('integration with the existing ordering pipeline', () => {
  const recipes = [
    recipe('r1', 'italian', 3, 'pasta|italian'),
    recipe('r2', 'italian', 3, 'pasta|italian'),
    recipe('r3', 'japanese', 2, 'sushi|japanese'),
    recipe('r4', 'mexican', 5, 'taco|mexican'),
    recipe('r5', 'italian', 1, 'pasta|italian'),
  ];

  it('ingredient-match order is preserved after filtering (best match on top)', () => {
    const filtered = filterRecipesByCuisines(recipes, ['italian', 'japanese']);
    const ordered = rankLikeScreen(filtered);
    // Highest match count within the selected cuisines lands on top.
    expect(ordered[0].id).toBe('r1');
    expect(ordered[0].matchCount).toBe(3);
    // The lowest match (r5, count 1) stays last.
    expect(ordered[ordered.length - 1].id).toBe('r5');
  });

  it('the diversity pass still applies after filtering', () => {
    const filtered = filterRecipesByCuisines(recipes, ['italian', 'japanese']);
    const ordered = rankLikeScreen(filtered);

    // Without diversity, a plain match-count sort keeps the two top italian
    // recipes (r1, r2, same signature) back-to-back.
    const plainSort = [...filtered].sort((a, b) => b.matchCount - a.matchCount);
    expect(plainSort.slice(0, 2).map((r) => r.id)).toEqual(['r1', 'r2']);

    // The diversity pass breaks that run: r1 and r2 are no longer adjacent,
    // proving the re-ranking still runs on the cuisine-filtered list.
    const i1 = ordered.findIndex((r) => r.id === 'r1');
    const i2 = ordered.findIndex((r) => r.id === 'r2');
    expect(Math.abs(i1 - i2)).toBeGreaterThan(1);
    expect(ordered.map((r) => r.id)).not.toEqual(plainSort.map((r) => r.id));
  });

  it('combines with an existing search subset via AND composition', () => {
    // Simulate a text search that already narrowed the list to r2, r3, r4.
    const searchSubset = recipes.filter((r) => ['r2', 'r3', 'r4'].includes(r.id));
    const combined = filterRecipesByCuisines(searchSubset, ['italian']);
    // AND: only recipes in BOTH the search subset AND the italian cuisine.
    expect(combined.map((r) => r.id)).toEqual(['r2']);
  });
});

describe('no network requests in the cuisine flow', () => {
  it('does not call fetch when deriving or filtering cuisines', () => {
    const originalFetch = (global as any).fetch;
    const fetchSpy = jest.fn();
    (global as any).fetch = fetchSpy;
    try {
      const recipes = [
        { cuisine: 'Italian' },
        { cuisine: 'Thai' },
      ];
      deriveAvailableCuisines(recipes);
      filterRecipesByCuisines(recipes as any, ['italian']);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      (global as any).fetch = originalFetch;
    }
  });
});
