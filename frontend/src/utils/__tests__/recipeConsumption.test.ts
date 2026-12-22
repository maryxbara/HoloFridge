/**
 * Regression tests for how much of a stored product a cooked recipe consumes.
 *
 * The bug these pin down: a recipe asking for "120 g" of a product the fridge
 * holds as "3 pcs" consumed the whole row, because the amount was never brought
 * into the stored unit and the code fell back to the full quantity. Every case
 * below asserts the amount taken, and whether the product is left empty.
 */

import { resolveRecipeConsumption } from '../usedIngredientsEdit';

const consume = (
  recipeQuantity: number | null | undefined,
  recipeUnit: string | null | undefined,
  itemName: string,
  itemUnit: string,
  availableQuantity: number,
) =>
  resolveRecipeConsumption({
    recipeQuantity,
    recipeUnit,
    itemName,
    itemUnit,
    availableQuantity,
  });

describe('count items', () => {
  it('leaves 2 when a recipe uses 1 of 3 bananas', () => {
    const r = consume(1, 'pcs', 'Bananas', 'pcs', 3);
    expect(r.usedQuantity).toBe(1);
    expect(r.remaining).toBe(2);
    expect(r.emptiesItem).toBe(false);
  });

  it('leaves 1 when a recipe uses 2 of 3 bananas', () => {
    const r = consume(2, 'pcs', 'Bananas', 'pcs', 3);
    expect(r.remaining).toBe(1);
    expect(r.emptiesItem).toBe(false);
  });

  it('empties the product when a recipe uses all 3 bananas', () => {
    const r = consume(3, 'pcs', 'Bananas', 'pcs', 3);
    expect(r.usedQuantity).toBe(3);
    expect(r.remaining).toBe(0);
    expect(r.emptiesItem).toBe(true);
  });

  // The reported bug: grams asked of a product counted in pieces.
  it('takes one banana for a 120 g recipe against 3 pcs in stock', () => {
    const r = consume(120, 'g', 'Bananas', 'pcs', 3);
    expect(r.converted).toBe(true);
    expect(r.usedQuantity).toBeCloseTo(1, 1);
    expect(r.remaining).toBeCloseTo(2, 1);
    expect(r.emptiesItem).toBe(false);
  });
});

describe('weight', () => {
  it('leaves 300 g of 500 g tomatoes after using 200 g', () => {
    const r = consume(200, 'g', 'Tomatoes', 'g', 500);
    expect(r.usedQuantity).toBe(200);
    expect(r.remaining).toBe(300);
    expect(r.emptiesItem).toBe(false);
  });

  it('converts kg asked of a product stored in g', () => {
    const r = consume(0.2, 'kg', 'Flour', 'g', 500);
    expect(r.usedQuantity).toBeCloseTo(200, 5);
    expect(r.remaining).toBeCloseTo(300, 5);
  });
});

describe('volume', () => {
  it('leaves 750 ml of 1000 ml milk after using 250 ml', () => {
    const r = consume(250, 'ml', 'Milk', 'ml', 1000);
    expect(r.usedQuantity).toBe(250);
    expect(r.remaining).toBe(750);
    expect(r.emptiesItem).toBe(false);
  });

  it('converts litres asked of a product stored in ml', () => {
    const r = consume(0.25, 'l', 'Milk', 'ml', 1000);
    expect(r.usedQuantity).toBeCloseTo(250, 5);
    expect(r.remaining).toBeCloseTo(750, 5);
  });
});

describe('multiple ingredients', () => {
  it('decrements each product by its own amount only', () => {
    expect(consume(1, 'pcs', 'Bananas', 'pcs', 3).remaining).toBe(2);
    expect(consume(2, 'pcs', 'Eggs', 'pcs', 4).remaining).toBe(2);
    expect(consume(100, 'g', 'Flour', 'g', 500).remaining).toBe(400);
  });
});

describe('over-consumption safety', () => {
  it('never returns a negative remainder', () => {
    const r = consume(10, 'pcs', 'Bananas', 'pcs', 3);
    expect(r.usedQuantity).toBe(3);
    expect(r.remaining).toBe(0);
    expect(r.remaining).toBeGreaterThanOrEqual(0);
    expect(r.emptiesItem).toBe(true);
  });

  it('takes only what exists when the recipe asks for more grams', () => {
    const r = consume(900, 'g', 'Tomatoes', 'g', 500);
    expect(r.usedQuantity).toBe(500);
    expect(r.remaining).toBe(0);
  });
});

// Spoons and cups are how recipes state small amounts of the things people keep
// a whole bottle or bag of. Without them the amount fell through to the
// counted-unit rule, where "2 tbsp" of a product sold in 500 ml bottles read as
// two whole bottles and the one in the fridge was emptied for it.
describe('spoon and cup measures', () => {
  it('pours two spoons of oil, not the bottle', () => {
    const r = consume(2, 'tbsp', 'Olive Oil', 'ml', 500);
    expect(r.usedQuantity).toBeCloseTo(30, 5);
    expect(r.remaining).toBeCloseTo(470, 5);
    expect(r.emptiesItem).toBe(false);
  });

  it('takes a cup of flour, not the bag', () => {
    const r = consume(1, 'cup', 'Flour', 'g', 1000);
    expect(r.usedQuantity).toBeCloseTo(236.588, 3);
    expect(r.remaining).toBeCloseTo(763.412, 3);
    expect(r.emptiesItem).toBe(false);
  });

  // A cup is one figure whether the product is stored by weight or by volume.
  it('agrees on a cup across stored units', () => {
    expect(consume(1, 'cup', 'Flour', 'g', 1000).usedQuantity).toBeCloseTo(
      consume(1, 'cup', 'Milk', 'ml', 1000).usedQuantity,
      3,
    );
  });

  it('takes a pinch of pepper, not the jar', () => {
    const r = consume(1, 'pinch', 'Black Pepper', 'g', 50);
    expect(r.usedQuantity).toBeLessThan(1);
    expect(r.remaining).toBeGreaterThan(49);
    expect(r.emptiesItem).toBe(false);
  });

  it('takes a teaspoon of salt, not the packet', () => {
    const r = consume(1, 'tsp', 'Salt', 'g', 500);
    expect(r.usedQuantity).toBeLessThan(50);
    expect(r.emptiesItem).toBe(false);
  });

  it('reads the long spellings and the plurals too', () => {
    expect(consume(1, 'tablespoon', 'Olive Oil', 'ml', 500).usedQuantity).toBeCloseTo(15, 5);
    expect(consume(2, 'teaspoons', 'Olive Oil', 'ml', 500).usedQuantity).toBeCloseTo(10, 5);
    expect(consume(2, 'cups', 'Milk', 'ml', 1000).usedQuantity).toBeCloseTo(473.176, 3);
  });

  it('still cannot take more than there is', () => {
    const r = consume(100, 'cup', 'Olive Oil', 'ml', 500);
    expect(r.usedQuantity).toBe(500);
    expect(r.remaining).toBe(0);
    expect(r.emptiesItem).toBe(true);
  });
});

describe('unknown unit safety', () => {
  // A product with no piece weight and no package size cannot be related to a
  // spoon, so there is no number to subtract and nothing is taken.
  it('takes nothing rather than inventing an amount', () => {
    const r = consume(1, 'handful', 'Unicorn Dust', 'pcs', 3);
    expect(r.converted).toBe(false);
    expect(r.usedQuantity).toBe(0);
    expect(r.remaining).toBe(3);
    expect(r.emptiesItem).toBe(false);
  });

  // "Salt, to taste" carries no amount. Reading that as the whole packet is
  // what emptied products a recipe barely touched.
  it('leaves an ingredient with no amount completely alone', () => {
    for (const r of [
      consume(null, 'g', 'Vanilla', 'g', 100),
      consume(undefined, undefined, 'Vanilla', 'g', 100),
      consume(0, 'g', 'Vanilla', 'g', 100),
    ]) {
      expect(r.converted).toBe(false);
      expect(r.usedQuantity).toBe(0);
      expect(r.remaining).toBe(100);
      expect(r.emptiesItem).toBe(false);
    }
  });
});

describe('nothing in stock', () => {
  it('cannot consume from an empty product', () => {
    const r = consume(1, 'pcs', 'Bananas', 'pcs', 0);
    expect(r.usedQuantity).toBe(0);
    expect(r.remaining).toBe(0);
  });
});
