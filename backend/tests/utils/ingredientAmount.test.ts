import { formatIngredientWithAmount } from '../../src/utils/ingredientAmount';

describe('formatIngredientWithAmount', () => {
  it('puts the amount in a trailing parenthetical', () => {
    expect(formatIngredientWithAmount('Chickpeas', 400, 'g')).toBe('Chickpeas (400 g)');
    expect(formatIngredientWithAmount('Milk', 200, 'ml')).toBe('Milk (200 ml)');
    expect(formatIngredientWithAmount('Olive oil', 2, 'tbsp')).toBe('Olive oil (2 tbsp)');
  });

  it('drops units that add nothing to the number', () => {
    expect(formatIngredientWithAmount('Eggs', 3, 'pcs')).toBe('Eggs (3)');
    expect(formatIngredientWithAmount('Onions', 2, '')).toBe('Onions (2)');
    expect(formatIngredientWithAmount('Lemons', 1, 'pieces')).toBe('Lemons (1)');
  });

  it('never invents an amount when the recipe has none', () => {
    expect(formatIngredientWithAmount('Salt', null, 'g')).toBe('Salt');
    expect(formatIngredientWithAmount('Pepper', undefined, undefined)).toBe('Pepper');
    expect(formatIngredientWithAmount('Parsley', 0, 'g')).toBe('Parsley');
  });

  it('rounds fractional amounts instead of printing full float noise', () => {
    expect(formatIngredientWithAmount('Flour', 0.3333333, 'kg')).toBe('Flour (0.33 kg)');
    expect(formatIngredientWithAmount('Butter', 20.0, 'g')).toBe('Butter (20 g)');
  });
});
