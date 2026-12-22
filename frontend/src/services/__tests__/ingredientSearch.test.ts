/**
 * Localized ingredient search and result deduplication.
 *
 * The screen this covers used to show, for a Romanian query, three raw English
 * names, one half-translated one, and the same leek four times. The rules that
 * keep that from coming back: a catalog row displays the name the server
 * resolved for the user's language, and the merged list is deduplicated by the
 * name the user actually reads.
 */

jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: null }) },
}));

import type { ProductSuggestion } from '@/data/manualAddSuggestions';
import {
  ingredientToSuggestion,
  isEssentialIngredient,
  type RemoteIngredient,
} from '@/services/ingredientSearchService';
import {
  mergeProductSearchResults,
  productDisplayName,
} from '@/services/productSearchService';

const ingredient = (overrides: Partial<RemoteIngredient> = {}): RemoteIngredient => ({
  canonical_key: 'leek',
  name: 'Praz',
  name_en: 'Leek',
  category: 'vegetables_fruits',
  kcal_per_100g: 61,
  protein_per_100g: 1.5,
  fat_per_100g: 0.3,
  carbs_per_100g: 14.2,
  ...overrides,
});

const curated = (overrides: Partial<ProductSuggestion> = {}): ProductSuggestion => ({
  id: 'leek',
  emoji: '🥬',
  nameKey: 'products.leek',
  defaultName: 'Leek',
  defaultUnit: 'pcs',
  defaultLocation: 'fridge',
  defaultCategory: 'vegetables_fruits',
  popularityRank: 172,
  ...overrides,
});

/** Stands in for i18next: resolves the curated keys these tests use. */
const translate = (key: string, fallback: string): string =>
  ({ 'products.leek': 'Praz', 'products.milk': 'Lapte' } as Record<string, string>)[key] ?? fallback;

const displayed = (products: ProductSuggestion[]): string[] =>
  products.map((product) => productDisplayName(product, translate));

describe('catalog row → suggestion', () => {
  it('displays the name the server resolved for the user language', () => {
    const suggestion = ingredientToSuggestion(ingredient());
    expect(productDisplayName(suggestion, translate)).toBe('Praz');
  });

  it('keeps the canonical English name for inventory and nutrition', () => {
    // What gets written to inventory and matched against recipes stays English,
    // exactly as it does for curated products.
    expect(ingredientToSuggestion(ingredient()).defaultName).toBe('Leek');
  });

  it('carries the nutrition of the group representative', () => {
    const suggestion = ingredientToSuggestion(ingredient());
    expect(suggestion.kcalPer100g).toBe(61);
    expect(suggestion.carbsPer100g).toBe(14.2);
  });

  it('falls back to English when one item has no translation', () => {
    // The sanctioned per-item safety net: 8 of 1,155 catalog entries are
    // missing a single language.
    const suggestion = ingredientToSuggestion(
      ingredient({ canonical_key: 'cat_grape_soda', name: 'Grape Soda', name_en: 'Grape Soda' }),
    );
    expect(productDisplayName(suggestion, translate)).toBe('Grape Soda');
  });

  it('files an unknown category under "other" rather than dropping the row', () => {
    const suggestion = ingredientToSuggestion(ingredient({ category: 'not_a_category' }));
    expect(suggestion.defaultCategory).toBe('other');
  });
});

describe('household essentials', () => {
  it('recognizes a non-food product so the fridge screen can leave it out', () => {
    // The catalog is seeded from the whole product dictionary, which includes
    // shopping-list-only items. A Romanian "lau" used to reach these.
    const detergent = ingredientToSuggestion(
      ingredient({
        canonical_key: 'laundrydetergent',
        name: 'Detergent de rufe',
        name_en: 'Laundry Detergent',
        category: null,
      }),
    );
    expect(isEssentialIngredient(detergent)).toBe(true);
  });

  it('leaves food alone', () => {
    expect(isEssentialIngredient(ingredientToSuggestion(ingredient()))).toBe(false);
    expect(isEssentialIngredient(curated())).toBe(false);
  });
});

describe('deduplication', () => {
  it('shows a food once when a curated entry and a catalog row agree', () => {
    const results = mergeProductSearchResults(
      [curated()],
      [ingredientToSuggestion(ingredient())],
      'praz',
      (product) => productDisplayName(product, translate),
    );
    expect(displayed(results)).toEqual(['Praz']);
    // The curated entry survives: it has synonyms and tuned defaults.
    expect(results[0].nameKey).toBe('products.leek');
  });

  it('collapses two foods that read identically in the user language', () => {
    // "Eggplant" and "Aubergine" are both "Vânătă"; the catalog has 44 such
    // pairs in Romanian. Two identical tiles is the bug regardless of how
    // distinct the rows are underneath.
    const results = mergeProductSearchResults(
      [],
      [
        ingredientToSuggestion(
          ingredient({ canonical_key: 'eggplant', name: 'Vânătă', name_en: 'Eggplant' }),
        ),
        ingredientToSuggestion(
          ingredient({ canonical_key: 'aubergine', name: 'Vânătă', name_en: 'Aubergine' }),
        ),
      ],
      'vanata',
      (product) => productDisplayName(product, translate),
    );
    expect(displayed(results)).toEqual(['Vânătă']);
  });

  it('shows the four USDA leek variants as one product', () => {
    // Before the catalog these were four rows — raw, freeze-dried, boiled with
    // salt, boiled without salt — rendering as "Praz, (Bulb and Lower Leaf-p…"
    // four times.
    const variants = ['leek', 'leek', 'leek', 'leek'].map((key, index) =>
      ingredientToSuggestion(ingredient({ canonical_key: `${key}_${index}` })),
    );
    const results = mergeProductSearchResults([], variants, 'praz', (product) =>
      productDisplayName(product, translate),
    );
    expect(displayed(results)).toEqual(['Praz']);
  });

  it('keeps genuinely different products', () => {
    const results = mergeProductSearchResults(
      [],
      [
        ingredientToSuggestion(ingredient({ canonical_key: 'milk', name: 'Lapte', name_en: 'Milk' })),
        ingredientToSuggestion(
          ingredient({ canonical_key: 'oatmilk', name: 'Lapte de ovăz', name_en: 'Oat Milk' }),
        ),
      ],
      'lapte',
      (product) => productDisplayName(product, translate),
    );
    expect(displayed(results)).toEqual(['Lapte', 'Lapte de ovăz']);
  });
});

describe('ranking', () => {
  it('puts an exact match on the localized name first', () => {
    const results = mergeProductSearchResults(
      [],
      [
        ingredientToSuggestion(
          ingredient({ canonical_key: 'skimmilk', name: 'Lapte degresat', name_en: 'Skim Milk' }),
        ),
        ingredientToSuggestion(ingredient({ canonical_key: 'milk', name: 'Lapte', name_en: 'Milk' })),
      ],
      'lapte',
      (product) => productDisplayName(product, translate),
    );
    expect(displayed(results)[0]).toBe('Lapte');
  });

  it('ranks by the localized name even when English would not match at all', () => {
    const results = mergeProductSearchResults(
      [curated({ id: 'milk', nameKey: 'products.milk', defaultName: 'Milk' })],
      [],
      'lapte',
      (product) => productDisplayName(product, translate),
    );
    expect(displayed(results)).toEqual(['Lapte']);
  });

  it('returns an empty list rather than throwing on an empty query', () => {
    expect(mergeProductSearchResults([], [], '', (p) => productDisplayName(p, translate))).toEqual([]);
  });
});
