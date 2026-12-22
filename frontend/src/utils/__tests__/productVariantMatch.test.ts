/**
 * A recipe ingredient is answered by what is actually on the shelf, and the same
 * answer decides two things the user reads side by side: whether the ingredient
 * sits under "In Your Kitchen", and which row the cook flow offers to deduct.
 *
 * Sharing a word was enough to pair two products, so a recipe asking for olive
 * oil was reported as covered by a jar of olives, and the Used Ingredients sheet
 * then offered to take 10 g out of the olives. Same for rice vinegar and a bag
 * of rice. The words overlap because one product is made from the other, which
 * is exactly what makes them not interchangeable.
 */

import { INVENTORY_CATEGORIES } from '../../config/constants';
import { detectProduct, isSameOrVariantProduct } from '../productDetection';

describe('a product that merely shares a word with the ingredient', () => {
  it('does not cover it', () => {
    expect(isSameOrVariantProduct('Olives', 'Olive Oil')).toBe(false);
    expect(isSameOrVariantProduct('Rice', 'Rice Vinegar')).toBe(false);
    expect(isSameOrVariantProduct('Lemon', 'Lemon Juice')).toBe(false);
    expect(isSameOrVariantProduct('Peanut', 'Peanut Butter')).toBe(false);
  });

  it('does not cover it whichever way the two names are compared', () => {
    expect(isSameOrVariantProduct('Olive Oil', 'Olives')).toBe(false);
    expect(isSameOrVariantProduct('Rice Vinegar', 'Rice')).toBe(false);
  });

  it('does not cover it when the two names differ by that one word alone', () => {
    expect(isSameOrVariantProduct('Olive Oil', 'Olive')).toBe(false);
    expect(isSameOrVariantProduct('Cream', 'Ice Cream')).toBe(false);
    expect(isSameOrVariantProduct('Coconut', 'Coconut Milk')).toBe(false);
    expect(isSameOrVariantProduct('Tomato', 'Tomato Sauce')).toBe(false);
  });
});

/**
 * Ground pepper and a bell pepper share a word in most languages, and in some
 * they share the whole name, but one is a pinch out of a jar and the other is a
 * vegetable the cook flow would take out of the drawer whole.
 */
describe('the pepper spice and the pepper vegetable', () => {
  it('do not stand in for each other', () => {
    expect(isSameOrVariantProduct('Bell Pepper', 'Black Pepper')).toBe(false);
    expect(isSameOrVariantProduct('Bell Peppers', 'Black Pepper')).toBe(false);
    expect(isSameOrVariantProduct('Red Bell Pepper', 'Black Pepper')).toBe(false);
    expect(isSameOrVariantProduct('Болгарський перець', 'Чорний перець')).toBe(false);
    expect(isSameOrVariantProduct('Болгарські перці', 'Чорний перець')).toBe(false);
    expect(isSameOrVariantProduct('Болгарский перец', 'Чёрный перец')).toBe(false);
    expect(isSameOrVariantProduct('Poivron', 'Poivre noir')).toBe(false);
  });

  /** Unqualified, it is the spice: "salt and pepper", not a vegetable. */
  it('do not stand in for each other through the unqualified word either', () => {
    expect(isSameOrVariantProduct('Bell Pepper', 'Pepper')).toBe(false);
    expect(isSameOrVariantProduct('Bell Peppers', 'Pepper')).toBe(false);
    expect(isSameOrVariantProduct('Болгарський перець', 'Перець')).toBe(false);
    expect(isSameOrVariantProduct('Болгарські перці', 'Перець')).toBe(false);
    expect(isSameOrVariantProduct('Black Pepper', 'Pepper')).toBe(true);
    expect(isSameOrVariantProduct('Чорний перець', 'Перець')).toBe(true);
  });

  it('keeps the vegetable off the spice shelf', () => {
    expect(detectProduct('Bell Pepper').category).toBe(
      INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    );
    expect(detectProduct('Болгарський перець').category).toBe(
      INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    );
    expect(detectProduct('Black Pepper').category).toBe(
      INVENTORY_CATEGORIES.SPICES_SEASONINGS,
    );
    expect(detectProduct('Перець').category).toBe(
      INVENTORY_CATEGORIES.SPICES_SEASONINGS,
    );
  });

  /** Named as the vegetable, in any language, it is still the same vegetable. */
  it('still recognise the vegetable across languages', () => {
    expect(isSameOrVariantProduct('Bell Peppers', 'Bell Pepper')).toBe(true);
    expect(isSameOrVariantProduct('Bell Peppers', 'Capsicum')).toBe(true);
    expect(isSameOrVariantProduct('Paprikos', 'Bell Pepper')).toBe(true);
    expect(isSameOrVariantProduct('Болгарські перці', 'Bell Pepper')).toBe(true);
  });
});

/**
 * The looser reading is still what makes a kitchen usable: nobody writes
 * "chicken breast" on a shopping list when they mean chicken, and a bottle
 * labelled "oil" is the oil a recipe asks for.
 */
describe('a more specific form of the same product', () => {
  it('still covers the ingredient', () => {
    expect(isSameOrVariantProduct('Oil', 'Olive Oil')).toBe(true);
    expect(isSameOrVariantProduct('Chicken', 'Chicken Breast')).toBe(true);
    expect(isSameOrVariantProduct('Flour', 'Almond Flour')).toBe(true);
    expect(isSameOrVariantProduct('Beef', 'Ground Beef')).toBe(true);
    expect(isSameOrVariantProduct('Bread', 'White Bread')).toBe(true);
    expect(isSameOrVariantProduct('Sugar', 'Brown Sugar')).toBe(true);
  });
});
