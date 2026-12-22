/**
 * Shopping-list amounts have to follow the servings the user actually cooks at.
 *
 * The bug this covers: a day planned for 6 portions produced a shopping list
 * sized for the recipe's own 4, because the amounts were read straight off the
 * recipe and never scaled. The cases that matter are the ones where scaling
 * interacts with something else — two recipes sharing a product at different
 * servings, and amounts that live inside the ingredient string rather than in a
 * quantity field — plus the malformed servings values that a jsonb recipe
 * snapshot can carry, which must never turn an amount into NaN.
 */

// Product identity and cross-language matching have their own suites; stub them
// to plain name comparison so this one is only about amounts. Both real modules
// also drag in the Supabase client, which refuses to load without credentials.
jest.mock('@/store/useInventoryStore', () => ({
  getProductMergeKey: (name: string) => (name || '').toLowerCase().trim(),
}));
jest.mock('@/hooks/useProductTranslation', () => ({
  matchesAcrossLanguages: (a: string, b: string) =>
    (a || '').toLowerCase().trim() === (b || '').toLowerCase().trim(),
}));

import { collectMissingPlanIngredients } from '../planShoppingIngredients';
import {
  resolveEffectiveServings,
  servingsMultiplier,
  scaleIngredientQuantity,
} from '../recipeServings';

const recipe = (
  id: string,
  servings: number | undefined,
  ingredients: Array<{ name: string; quantity?: number; unit?: string } | string>
) => ({ id, title: id, servings, ingredients } as any);

const amountOf = (
  items: Array<{ name: string; quantity?: number; unit?: string }>,
  name: string
) => items.find((i) => i.name.toLowerCase() === name.toLowerCase());

describe('scaling a planned recipe to the chosen servings', () => {
  it('doubles a 4-serving recipe planned for 8', () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, [{ name: 'Chickpeas', quantity: 400, unit: 'g' }]), servings: 8 }],
      []
    );
    expect(amountOf(missing, 'Chickpeas')).toMatchObject({ quantity: 800, unit: 'g' });
  });

  it('falls back to Default Servings when the entry carries none', () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, [{ name: 'Chickpeas', quantity: 400, unit: 'g' }]) }],
      [],
      [],
      2
    );
    expect(amountOf(missing, 'Chickpeas')).toMatchObject({ quantity: 200 });
  });

  it("leaves amounts alone when nothing overrides the recipe's own servings", () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, [{ name: 'Chickpeas', quantity: 400, unit: 'g' }]) }],
      []
    );
    expect(amountOf(missing, 'Chickpeas')).toMatchObject({ quantity: 400 });
  });

  it('prefers the entry servings over Default Servings', () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, [{ name: 'Chickpeas', quantity: 400, unit: 'g' }]), servings: 8 }],
      [],
      [],
      2
    );
    expect(amountOf(missing, 'Chickpeas')).toMatchObject({ quantity: 800 });
  });
});

describe('aggregating across the recipes planned for one day', () => {
  it('scales each recipe by its own servings before summing a shared product', () => {
    const missing = collectMissingPlanIngredients(
      [
        { recipe: recipe('r1', 4, [{ name: 'Onion', quantity: 100, unit: 'g' }]), servings: 8 },
        { recipe: recipe('r2', 2, [{ name: 'Onion', quantity: 100, unit: 'g' }]), servings: 1 },
      ],
      []
    );
    // 100 g doubled + 100 g halved.
    expect(amountOf(missing, 'Onion')).toMatchObject({ quantity: 250, unit: 'g' });
  });

  it('sums scaled amounts across compatible units', () => {
    const missing = collectMissingPlanIngredients(
      [
        { recipe: recipe('r1', 2, [{ name: 'Milk', quantity: 0.5, unit: 'L' }]), servings: 4 },
        { recipe: recipe('r2', 2, [{ name: 'Milk', quantity: 200, unit: 'ml' }]), servings: 2 },
      ],
      []
    );
    // 1 L scaled up, plus 200 ml unchanged.
    expect(amountOf(missing, 'Milk')).toMatchObject({ quantity: 1200, unit: 'ml' });
  });
});

describe('amounts stored inside the ingredient string', () => {
  it('scales a cloud plan snapshot whose ingredients are still plain strings', () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, ['Chickpeas (400 g)']), servings: 8 }],
      []
    );
    expect(amountOf(missing, 'Chickpeas')).toMatchObject({ quantity: 800, unit: 'g' });
  });

  it('leaves an ingredient with no amount without one, rather than inventing 1', () => {
    const missing = collectMissingPlanIngredients(
      [{ recipe: recipe('r1', 4, ['Salt']), servings: 8 }],
      []
    );
    expect(amountOf(missing, 'Salt')?.quantity).toBeUndefined();
  });
});

describe('servings values a recipe snapshot can actually carry', () => {
  it.each([
    ['zero', 0],
    ['negative', -4],
    ['missing', undefined],
    ['not a number', NaN],
  ])('keeps the amount finite when the recipe servings are %s', (_label, servings) => {
    const missing = collectMissingPlanIngredients(
      [
        {
          recipe: recipe('r1', servings as number | undefined, [
            { name: 'Chickpeas', quantity: 400, unit: 'g' },
          ]),
          servings: 8,
        },
      ],
      []
    );
    const chickpeas = amountOf(missing, 'Chickpeas');
    expect(Number.isFinite(chickpeas?.quantity)).toBe(true);
    expect(chickpeas?.quantity).toBeGreaterThan(0);
  });

  it('resolves servings most-specific-first, ignoring unusable values', () => {
    expect(resolveEffectiveServings(6, 2, 4)).toBe(6);
    expect(resolveEffectiveServings(null, 2, 4)).toBe(2);
    expect(resolveEffectiveServings(null, null, 4)).toBe(4);
    expect(resolveEffectiveServings(0, 0, 0)).toBe(4);
  });

  it('degrades to a neutral multiplier instead of dividing by zero', () => {
    expect(servingsMultiplier(8, 0)).toBe(1);
    expect(servingsMultiplier(8, undefined)).toBe(1);
    expect(scaleIngredientQuantity(400, Number.POSITIVE_INFINITY)).toBe(400);
  });
});
