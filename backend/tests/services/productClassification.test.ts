/**
 * Acceptance tests for product classification system.
 * Validates: word-boundary matching, priority balance, multilingual coverage,
 * and stable fallback behavior.
 */
import {
  findKeywordMatches,
  classifyByTaxonomy,
  getKeywordIndex,
  type KeywordMatch,
} from '../../src/services/scan/productTaxonomy.js';

// Reset the lazy-loaded keyword index before each test
beforeEach(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('../../src/services/scan/productTaxonomy');
  mod.keywordIndex = null;
});

// Helper: extract which keywords from the index appear as substrings in input
function getSubstringMatchedKeywords(input: string): string[] {
  const normalized = input.toLowerCase().replace(/\s+/g, ' ').trim();
  const index = getKeywordIndex();
  const matched: string[] = [];
  for (const [keyword] of index) {
    if (normalized.includes(keyword)) {
      matched.push(keyword);
    }
  }
  return matched;
}

// ────────────────────────────────────────────────────────────
// 1. FALSE-POSITIVE BOUNDARY TESTS
// ────────────────────────────────────────────────────────────
describe('False-positive boundary tests', () => {
  const cases: [string, string][] = [
    ['foil', 'oil'],
    ['chamomile', 'ham'],
    ['licorice', 'rice'],
    ['barcode', 'cod'],
    ['figure', 'fig'],
    ['stale', 'ale'],
    ['pajama', 'jam'],
  ];

  test.each(cases)(
    '"%s" must NOT match keyword "%s"',
    (input, forbiddenKeyword) => {
      const matches = findKeywordMatches(input);
      const allMatchedCategories = matches.map(m => `${m.location}/${m.category}`);
      // The forbidden keyword should not trigger any match
      const index = getKeywordIndex();
      const forbidden = index.get(forbiddenKeyword);
      if (forbidden) {
        for (const entry of forbidden) {
          expect(allMatchedCategories).not.toContain(`${entry.location}/${entry.category}`);
        }
      }
    },
  );

  test('"peanut" should not trigger "pea" keyword', () => {
    const matches = findKeywordMatches('peanut');
    // peanut should only match peanut-related keywords, not bare "pea"
    const index = getKeywordIndex();
    const peaEntries = index.get('pea') || [];
    for (const entry of peaEntries) {
      const found = matches.some(
        m => m.location === entry.location && m.category === entry.category && m.priority === entry.priority,
      );
      expect(found).toBe(false);
    }
  });
});

// ────────────────────────────────────────────────────────────
// 2. TRUE-POSITIVE BOUNDARY TESTS
// ────────────────────────────────────────────────────────────
describe('True-positive boundary tests', () => {
  test('"olive oil" matches and classifies correctly', () => {
    const matches = findKeywordMatches('olive oil');
    expect(matches.length).toBeGreaterThan(0);
  });

  test('"chicken breast" → Meat, Fish & Protein', () => {
    const result = classifyByTaxonomy('chicken breast');
    expect(result).not.toBeNull();
    expect(result!.category).toBe('Meat, Fish & Protein');
  });

  test('"smoked ham" → Meat, Fish & Protein', () => {
    const result = classifyByTaxonomy('smoked ham');
    expect(result).not.toBeNull();
    expect(result!.category).toBe('Meat, Fish & Protein');
  });

  test('"brown rice" → Grains & Pasta', () => {
    const result = classifyByTaxonomy('brown rice');
    expect(result).not.toBeNull();
    expect(result!.category).toBe('Grains & Pasta');
  });

  test('"козяче молоко" (UA) → Dairy & Eggs', () => {
    const result = classifyByTaxonomy('козяче молоко');
    expect(result).not.toBeNull();
    expect(result!.category).toBe('Dairy & Eggs');
  });
});

// ────────────────────────────────────────────────────────────
// 3. MULTILINGUAL CLASSIFICATION TESTS
// ────────────────────────────────────────────────────────────
describe('Multilingual classification tests', () => {
  const multilingualCases: [string, string, string, string][] = [
    ['PL', 'mleko', 'Fridge', 'Dairy & Eggs'],
    ['DE', 'kartoffel', 'Fridge', 'Vegetables & Fruits'],
    ['ES', 'pollo', 'Fridge', 'Meat, Fish & Protein'],
    ['IT', 'formaggio', 'Fridge', 'Dairy & Eggs'],
    ['FR', 'beurre', 'Fridge', 'Dairy & Eggs'],
    ['RU', 'молоко', 'Fridge', 'Dairy & Eggs'],
    ['LT', 'pienas', 'Fridge', 'Dairy & Eggs'],
    ['RO', 'branza', 'Fridge', 'Dairy & Eggs'],
  ];

  test.each(multilingualCases)(
    '%s: "%s" → %s / %s',
    (_lang, product, expectedLocation, expectedCategory) => {
      const result = classifyByTaxonomy(product);
      expect(result).not.toBeNull();
      expect(result!.location).toBe(expectedLocation);
      expect(result!.category).toBe(expectedCategory);
    },
  );
});

// ────────────────────────────────────────────────────────────
// 4. PRIORITY / REGRESSION TESTS
// ────────────────────────────────────────────────────────────
describe('Priority regression tests', () => {
  const regressionCases: [string, string, string][] = [
    ['chocolate', 'Fridge', 'Sweets & Snacks'],
    ['chocolate bar', 'Fridge', 'Sweets & Snacks'],
    ['cake', 'Fridge', 'Sweets & Snacks'],
    ['milk', 'Fridge', 'Dairy & Eggs'],
    ['chicken breast', 'Fridge', 'Meat, Fish & Protein'],
    ['bread', 'Fridge', 'Grains & Bakery'],
    ['brown rice', 'Pantry', 'Grains & Pasta'],
    ['pasta', 'Pantry', 'Grains & Pasta'],
    ['apple', 'Fridge', 'Vegetables & Fruits'],
    ['frozen pizza', 'Freezer', 'Ready Meals'],
    ['olive oil', 'Pantry', 'Oils & Sauces'],
    ['tea', 'Pantry', 'Drinks'],
    ['coffee', 'Pantry', 'Drinks'],
    ['yogurt', 'Fridge', 'Dairy & Eggs'],
    ['butter', 'Fridge', 'Dairy & Eggs'],
    ['salmon', 'Fridge', 'Meat, Fish & Protein'],
    ['orange juice', 'Fridge', 'Drinks'],
    ['sugar', 'Pantry', 'Baking Essentials'],
    ['flour', 'Pantry', 'Baking Essentials'],
    ['spaghetti', 'Pantry', 'Grains & Pasta'],
    ['ketchup', 'Pantry', 'Oils & Sauces'],
    ['cinnamon', 'Pantry', 'Spices & Seasonings'],
    ['sauerkraut', 'Long-term', 'Ferments & Pickles'],
    ['pickle', 'Long-term', 'Ferments & Pickles'],
  ];

  test.each(regressionCases)(
    '"%s" → %s / %s',
    (product, expectedLocation, expectedCategory) => {
      const result = classifyByTaxonomy(product);
      expect(result).not.toBeNull();
      expect(result!.location).toBe(expectedLocation);
      expect(result!.category).toBe(expectedCategory);
    },
  );
});

// ────────────────────────────────────────────────────────────
// 5. STABLE FALLBACK TESTS
// ────────────────────────────────────────────────────────────
describe('Stable fallback tests', () => {
  test('completely unknown product returns null', () => {
    const result = classifyByTaxonomy('xyzzy1234abc');
    expect(result).toBeNull();
  });

  test('ambiguous short input does not create false classification', () => {
    const result = classifyByTaxonomy('aa');
    expect(result).toBeNull();
  });
});
