/**
 * The selected-products invariant.
 *
 * This check is what stands between "I picked cheese" and a recipe with no
 * cheese in it, so the cases that matter are the ones where a naive string
 * comparison gets it wrong: the recipe is written in the user's language while
 * the product came from the catalog in another, and nouns arrive inflected.
 *
 * The failure mode to protect against in the other direction is a check so
 * generous that it waves through a recipe that genuinely lacks the product —
 * words sharing a few leading letters must not count as a match.
 */

import {
  declaredUnusedProducts,
  missingSelectedProducts,
  recipeUsesAllSelectedProducts,
} from '../requiredProducts';

const recipe = (ingredients: string[]) => ({
  ingredients: ingredients.map((name) => ({ name })),
});

describe('one selected product', () => {
  it('accepts a recipe that lists the product', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Sūris', 'Kiaušiniai']), ['Sūris'])).toBe(true);
  });

  it('rejects the recipe that started this: cheese picked, egg muffins served', () => {
    const eggMuffins = recipe(['Kiaušiniai', 'Paprika', 'Špinatai', 'Svogūnas']);
    expect(missingSelectedProducts(eggMuffins, ['Sūris'])).toEqual(['Sūris']);
  });

  it('matches across languages, since the recipe is not written in the catalog language', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Cheese', 'Eggs']), ['Sūris'])).toBe(true);
    expect(recipeUsesAllSelectedProducts(recipe(['Сыр', 'Яйца']), ['Cheese'])).toBe(true);
  });

  it('matches an inflected form the catalog does not list', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Tarkuoto sūrio']), ['Sūris'])).toBe(true);
  });

  it('matches a more specific variant of the product', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Chicken breast']), ['Chicken'])).toBe(true);
  });

  it('ignores the amount the recipe states alongside the name', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Cheese (100 g)']), ['Cheese'])).toBe(true);
    expect(recipeUsesAllSelectedProducts({ ingredients: ['200 g cheese'] }, ['Cheese'])).toBe(true);
  });

  it('does not pair two products that merely share leading letters', () => {
    expect(missingSelectedProducts(recipe(['Kiauliena']), ['Kiaušiniai'])).toEqual(['Kiaušiniai']);
    expect(missingSelectedProducts(recipe(['Juice']), ['Ice'])).toEqual(['Ice']);
  });
});

describe('several selected products', () => {
  const picked = ['Sūris', 'Kiaušiniai', 'Pomidorai'];

  it('accepts only a recipe that uses every one of them', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Sūris', 'Kiaušiniai', 'Pomidorai', 'Druska']), picked)).toBe(true);
  });

  it('names the ones a partial recipe leaves out', () => {
    expect(missingSelectedProducts(recipe(['Sūris', 'Druska', 'Aliejus']), picked)).toEqual([
      'Kiaušiniai',
      'Pomidorai',
    ]);
  });
});

describe('declared unused products', () => {
  // A recipe may leave out a selected product that nobody cooks with. The note
  // the user reads names it in the wording they picked, whatever the recipe
  // called it.
  const picked = ['Energy Drink', 'Avocado', 'Bread'];

  it('names the declared product in the wording the user selected', () => {
    expect(declaredUnusedProducts(['Energy Drink (500 ml)'], picked)).toEqual(['Energy Drink']);
  });

  it('matches a declaration written in another language', () => {
    expect(declaredUnusedProducts(['Сыр'], ['Cheese', 'Bread'])).toEqual(['Cheese']);
  });

  it('reports nothing when the recipe declared no omissions', () => {
    expect(declaredUnusedProducts([], picked)).toEqual([]);
    expect(declaredUnusedProducts(['  '], picked)).toEqual([]);
  });

  it('ignores a declaration for something the user never selected', () => {
    expect(declaredUnusedProducts(['Dish Soap'], picked)).toEqual([]);
  });

  it('keeps the selection order when several were left out', () => {
    expect(declaredUnusedProducts(['Bread', 'Energy Drink'], picked)).toEqual([
      'Energy Drink',
      'Bread',
    ]);
  });
});

describe('edge cases', () => {
  it('treats a recipe with no ingredients as missing everything', () => {
    expect(missingSelectedProducts(recipe([]), ['Sūris'])).toEqual(['Sūris']);
    expect(missingSelectedProducts(null, ['Sūris'])).toEqual(['Sūris']);
  });

  it('has nothing to enforce when the user selected nothing', () => {
    expect(recipeUsesAllSelectedProducts(recipe(['Kiaušiniai']), [])).toBe(true);
    expect(recipeUsesAllSelectedProducts(recipe(['Kiaušiniai']), ['  '])).toBe(true);
  });
});
