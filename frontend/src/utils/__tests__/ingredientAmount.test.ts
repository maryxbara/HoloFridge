/**
 * Ingredient amount parsing.
 *
 * Recipe cards carry the amount inside the ingredient string, so this parser
 * stands between the card and every feature that needs a number — adding to the
 * shopping list, scaling servings, showing "400 g" next to a name. The backend
 * emits the trailing parenthetical form and models still produce the older
 * leading form, so both have to keep working.
 *
 * The two forms deliberately differ on units, which is the subtlety worth
 * pinning: a trailing amount takes whatever unit it is given, a leading one only
 * recognizes a fixed list and folds anything else into the name.
 */

import {
  parseIngredientAmount,
  ingredientName,
  ingredientAmountLabel,
} from '../ingredientAmount';

describe('parseIngredientAmount: trailing amount, the form the backend emits', () => {
  it('splits a name from its amount and unit', () => {
    expect(parseIngredientAmount('Chickpeas (400 g)')).toEqual({
      name: 'Chickpeas',
      quantity: 400,
      unit: 'g',
    });
  });

  it('reads a bare count as a quantity with no unit', () => {
    expect(parseIngredientAmount('Eggs (3)')).toEqual({ name: 'Eggs', quantity: 3, unit: '' });
  });

  it('accepts a unit it has never heard of', () => {
    expect(parseIngredientAmount('Yeast (2 sachets)')).toEqual({
      name: 'Yeast',
      quantity: 2,
      unit: 'sachets',
    });
    expect(parseIngredientAmount('Olive oil (2 tbsp)')).toEqual({
      name: 'Olive oil',
      quantity: 2,
      unit: 'tbsp',
    });
  });

  it('reads a fraction', () => {
    expect(parseIngredientAmount('Lemon (1/2)')).toEqual({
      name: 'Lemon',
      quantity: 0.5,
      unit: '',
    });
  });

  it('keeps a parenthetical that is a note rather than an amount', () => {
    // Losing this text would silently turn "optional" into a required ingredient.
    expect(parseIngredientAmount('Parmesan (optional)')).toEqual({
      name: 'Parmesan (optional)',
      quantity: 0,
      unit: '',
    });
  });

  it('needs a name in front of the amount', () => {
    expect(parseIngredientAmount('(400 g)')).toEqual({
      name: '(400 g)',
      quantity: 0,
      unit: '',
    });
  });
});

describe('parseIngredientAmount: leading amount, the older model form', () => {
  it('splits an amount off the front', () => {
    expect(parseIngredientAmount('400 g chickpeas')).toEqual({
      name: 'chickpeas',
      quantity: 400,
      unit: 'g',
    });
  });

  it('recognizes a countable unit as a unit, not as part of the name', () => {
    expect(parseIngredientAmount('3 cloves garlic')).toEqual({
      name: 'garlic',
      quantity: 3,
      unit: 'cloves',
    });
    expect(parseIngredientAmount('2 cups flour')).toEqual({
      name: 'flour',
      quantity: 2,
      unit: 'cups',
    });
  });

  it('folds an unrecognized unit into the name instead of guessing', () => {
    // The unit list is closed here, unlike the trailing form: "sachets" is not on
    // it, so it stays with the name rather than being invented as a unit.
    expect(parseIngredientAmount('2 sachets yeast')).toEqual({
      name: 'sachets yeast',
      quantity: 2,
      unit: '',
    });
  });

  it('reads a fraction as a number', () => {
    expect(parseIngredientAmount('1/2 cup sugar')).toEqual({
      name: 'sugar',
      quantity: 0.5,
      unit: 'cup',
    });
  });

  it('reads a comma as a decimal separator', () => {
    expect(parseIngredientAmount('1,5 kg flour')).toEqual({
      name: 'flour',
      quantity: 1.5,
      unit: 'kg',
    });
  });

  it('does not care about the case of the unit', () => {
    expect(parseIngredientAmount('2 L Milk')).toEqual({ name: 'Milk', quantity: 2, unit: 'L' });
    expect(parseIngredientAmount('400 G Chickpeas')).toEqual({
      name: 'Chickpeas',
      quantity: 400,
      unit: 'G',
    });
  });
});

describe('parseIngredientAmount: an imperial amount becomes the metric one we store', () => {
  // The parsed object is what gets written into the plan's recipe snapshot, so a
  // model that drifted to ounces on one line is stopped here rather than showing
  // a metric reader "Chicken (23 oz)" next to ten metric ingredients.
  it('converts ounces to grams', () => {
    expect(parseIngredientAmount('Chicken (23 oz)')).toEqual({
      name: 'Chicken',
      quantity: 652.04,
      unit: 'g',
    });
    expect(parseIngredientAmount('Malta kalakutiena (16 oz)')).toEqual({
      name: 'Malta kalakutiena',
      quantity: 453.59,
      unit: 'g',
    });
  });

  it('converts pounds to grams and fluid ounces to millilitres', () => {
    expect(parseIngredientAmount('Beef (2 lb)')).toEqual({
      name: 'Beef',
      quantity: 907.18,
      unit: 'g',
    });
    expect(parseIngredientAmount('Milk (8 fl oz)')).toEqual({
      name: 'Milk',
      quantity: 236.59,
      unit: 'ml',
    });
  });

  it('recognizes the spelled-out unit as well as the abbreviation', () => {
    expect(parseIngredientAmount('Chicken (23 ounces)')).toEqual({
      name: 'Chicken',
      quantity: 652.04,
      unit: 'g',
    });
  });

  it('converts an imperial amount written in front of the name too', () => {
    expect(parseIngredientAmount('23 oz chicken')).toEqual({
      name: 'chicken',
      quantity: 652.04,
      unit: 'g',
    });
  });

  it('leaves spoon and cup measures exactly as the recipe wrote them', () => {
    // These are things you do with a spoon, not weights, so converting them
    // would turn a readable instruction into an unusable one.
    expect(parseIngredientAmount('Rice (1 cup)')).toEqual({
      name: 'Rice',
      quantity: 1,
      unit: 'cup',
    });
    expect(parseIngredientAmount('Olive oil (2 tbsp)')).toEqual({
      name: 'Olive oil',
      quantity: 2,
      unit: 'tbsp',
    });
  });

  it('leaves an amount that is already metric untouched', () => {
    // Guards the two normalization layers against converting twice: whatever
    // reaches this parser a second time has to come back out unchanged.
    expect(parseIngredientAmount('Chicken (652.04 g)')).toEqual({
      name: 'Chicken',
      quantity: 652.04,
      unit: 'g',
    });
    expect(parseIngredientAmount('Cabbage (1.5 kg)')).toEqual({
      name: 'Cabbage',
      quantity: 1.5,
      unit: 'kg',
    });
  });
});

describe('parseIngredientAmount: no amount to find', () => {
  it('reports a missing amount as zero rather than inventing one', () => {
    // A fabricated 1 would put one gram of flour on a shopping list. Callers that
    // need a number apply their own default.
    expect(parseIngredientAmount('Salt')).toEqual({ name: 'Salt', quantity: 0, unit: '' });
  });

  it('handles an empty string', () => {
    expect(parseIngredientAmount('')).toEqual({ name: '', quantity: 0, unit: '' });
    expect(parseIngredientAmount('   ')).toEqual({ name: '', quantity: 0, unit: '' });
  });

  it('treats a zero amount as no amount', () => {
    expect(parseIngredientAmount('Flour (0 g)')).toEqual({
      name: 'Flour',
      quantity: 0,
      unit: 'g',
    });
  });
});

describe('the helpers built on the parser', () => {
  it('strips the amount off a name for the product translator', () => {
    // The translator has no entry for "Chickpeas (400 g)".
    expect(ingredientName('Chickpeas (400 g)')).toBe('Chickpeas');
    expect(ingredientName('3 cloves garlic')).toBe('garlic');
    expect(ingredientName('Salt')).toBe('Salt');
  });

  it('round-trips the shape backend/src/utils/ingredientAmount.ts produces', () => {
    // Mirrors formatIngredientWithAmount: `Name (quantity unit)`. This is the
    // contract between the two sides, so it is asserted on real emitted shapes.
    expect(['Milk (200 ml)', 'Onions (2)', 'Flour (0.33 kg)'].map(parseIngredientAmount)).toEqual([
      { name: 'Milk', quantity: 200, unit: 'ml' },
      { name: 'Onions', quantity: 2, unit: '' },
      { name: 'Flour', quantity: 0.33, unit: 'kg' },
    ]);
  });

  it('formats the amount for display and says nothing when there is none', () => {
    expect(ingredientAmountLabel('Chickpeas (400 g)')).toBe('400 g');
    expect(ingredientAmountLabel('Eggs (3)')).toBe('3');
    expect(ingredientAmountLabel('Salt')).toBe('');
  });

  it('rounds a repeating fraction instead of printing it in full', () => {
    expect(ingredientAmountLabel('1/3 cup sugar')).toBe('0.33 cup');
  });
});
