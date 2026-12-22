/**
 * Tests for converting a recipe's ingredient amount into the whole-unit count
 * the shopping list stores.
 *
 * The bug these pin down: every item added from a recipe or meal plan arrived as
 * "×1" because weight and volume amounts were flattened to a single piece, so a
 * week of planned meals asked for the same groceries as one portion.
 */

import { toShoppingQuantity } from '../recipeShoppingQuantity';
import { cleanIngredientName } from '../cleanIngredientName';
import { INVENTORY_CATEGORIES } from '@/config/constants';

const qty = (name: string, amount: number | null | undefined, unit?: string | null, category?: string) =>
  toShoppingQuantity(name, amount, unit, category).quantity;

describe('toShoppingQuantity — countable products', () => {
  it('divides a weight by the average weight of one piece', () => {
    // Catalog average for carrots is 70 g.
    expect(qty('Carrots', 280, 'g')).toBe(4);
    expect(qty('Carrots', 140, 'g')).toBe(2);
  });

  it('rounds up, so a part-piece still gets bought', () => {
    expect(qty('Carrots', 100, 'g')).toBe(2); // 1.43 pieces
    expect(qty('Carrots', 10, 'g')).toBe(1); // 0.14 pieces
  });

  it('handles kilograms as well as grams', () => {
    expect(qty('Carrots', 1.4, 'kg')).toBe(20);
  });
});

describe('toShoppingQuantity — packaged products', () => {
  it('divides a weight by the typical package size', () => {
    // Cheese comes in 200 g packs.
    expect(qty('Cheese', 400, 'g')).toBe(2);
    expect(qty('Cheese', 500, 'g')).toBe(3);
  });

  it('finds the package for products whose catalog id is not their key', () => {
    // A catalog row is keyed "strawberries"/"potatoes" by detection but carries
    // the singular id "strawberry"/"potato"; matching only the id lost these.
    expect(qty('Strawberries', 1, 'kg')).toBe(3); // 400 g punnets
    expect(qty('Potatoes', 3, 'kg')).toBe(3); // 1 kg bags
    expect(qty('Mushrooms', 1.2, 'kg')).toBe(3); // 500 g packs
  });

  it('keeps a single pack when the recipe needs less than one', () => {
    // Tea is a 50 g pack; a brew uses a few grams.
    expect(qty('Tea', 10, 'g')).toBe(1);
    expect(qty('Chia Seeds', 30, 'g')).toBe(1);
  });
});

describe('toShoppingQuantity — amounts that cannot become a count', () => {
  it('leaves recipe units alone: they describe a part, not an amount', () => {
    expect(qty('Olive Oil', 2, 'tbsp')).toBe(1);
    expect(qty('Garlic', 3, 'cloves')).toBe(1);
    expect(qty('Bread', 2, 'slices')).toBe(1);
  });

  it('falls back to one for a missing or nonsense amount', () => {
    expect(qty('Cheese', undefined, 'g')).toBe(1);
    expect(qty('Cheese', null, 'g')).toBe(1);
    expect(qty('Cheese', 0, 'g')).toBe(1);
    expect(qty('Cheese', -5, 'g')).toBe(1);
    expect(qty('Cheese', NaN, 'g')).toBe(1);
  });

  it('falls back to one for products the catalog has no size for', () => {
    expect(qty('Something Nobody Sells', 500, 'g')).toBe(1);
  });
});

describe('toShoppingQuantity — counts and units', () => {
  it('keeps an existing piece count, as a whole number', () => {
    expect(qty('Eggs', 6, 'pcs')).toBe(6);
    expect(qty('Eggs', 6, 'pieces')).toBe(6);
    expect(qty('Eggs', 2.5, 'pcs')).toBe(3);
  });

  it('always reports the amount in pieces', () => {
    expect(toShoppingQuantity('Cheese', 400, 'g').unit).toBe('pieces');
    expect(toShoppingQuantity('Olive Oil', 2, 'tbsp').unit).toBe('pieces');
  });

  it('caps a count below the value the store reads as a stray weight', () => {
    // normalizeToShoppingPieces treats anything from 100 up as a leaked weight
    // and flattens it to 1, which would undo the conversion.
    expect(qty('Carrots', 100, 'kg')).toBe(99);
  });
});

describe('toShoppingQuantity — seasonings', () => {
  it('buys one of a seasoning whatever the recipe asks for', () => {
    const spices = INVENTORY_CATEGORIES.SPICES_SEASONINGS;
    expect(qty('Salt', 500, 'g', spices)).toBe(1);
    expect(qty('Salt', 1, 'pinch', spices)).toBe(1);
    expect(qty('Black Pepper', 20, 'g', spices)).toBe(1);
  });
});

describe('cleanIngredientName — leading amount words', () => {
  it('drops an amount noun written before the product', () => {
    expect(cleanIngredientName('Дрібка солі')).toBe('Солі');
    expect(cleanIngredientName('Щіпка солі')).toBe('Солі');
    expect(cleanIngredientName('Щепотка соли')).toBe('Соли');
    expect(cleanIngredientName('Pinch of salt')).toBe('Salt');
    expect(cleanIngredientName('Handful of spinach')).toBe('Spinach');
  });

  it('keeps the amount word when it is the whole name', () => {
    expect(cleanIngredientName('Pinch')).toBe('Pinch');
    expect(cleanIngredientName('Дрібка')).toBe('Дрібка');
  });

  it('leaves ordinary names untouched', () => {
    expect(cleanIngredientName('Olive oil')).toBe('Olive oil');
    expect(cleanIngredientName('Оселедець')).toBe('Оселедець');
    expect(cleanIngredientName('Змішані ягоди')).toBe('Змішані ягоди');
  });

  it('does not mistake a product name for an amount', () => {
    // Romanian for baking powder — "praf" is powder, not a pinch.
    expect(cleanIngredientName('Praf de copt')).toBe('Praf de copt');
    // Plural sprinkles are a baking product.
    expect(cleanIngredientName('Sprinkles')).toBe('Sprinkles');
  });
});
