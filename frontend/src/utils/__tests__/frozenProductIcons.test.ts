/**
 * B1.3 frozen-product emoji (S0): a frozen product shows the product, not ice.
 * State / storage words are stripped before matching in every locale; a name
 * that is only such a word falls back to the category emoji, never to ice;
 * "ice" and "ice cream" keep their own emoji. The location icons are not
 * changed here (the Freezer snowflake badge is a visual change pending a mockup).
 */

import { getLocationIcon, getProductIcon, stripStorageModifiers } from '../productIcons';
import { INVENTORY_CATEGORIES } from '@/config/constants';

const ICE = '🧊';

describe('stripStorageModifiers', () => {
  it.each([
    ['frozen shrimps', 'shrimps'],
    ['Freezed peas', 'peas'],
    ['заморожені креветки', 'креветки'],
    ['мороженая рыба', 'рыба'],
    ['šaldytos krevetės', 'krevetės'],
    ['užšaldytas lašiša', 'lašiša'],
    ['mrożony groszek', 'groszek'],
    ['zamrożone truskawki', 'truskawki'],
    ['tiefkühl-pizza', 'pizza'],
    ['TK Spinat', 'spinat'],
    ['gefrorene beeren', 'beeren'],
    ['gambas congeladas', 'gambas'],
    ['piselli surgelati', 'piselli'],
    ['crevettes surgelées', 'crevettes'],
    ['diepvries spinazie', 'spinazie'],
    ['fryst lax', 'lax'],
    ['frosne ærter', 'ærter'],
    ['pakastettu lohi', 'lohi'],
    ['pakastepizza', 'pizza'],
    ['mazăre congelată', 'mazăre'],
    ['freezer chicken', 'chicken'],
    ['fridge pantry', ''],
    ['frozen', ''],
  ])('%s → "%s"', (input, expected) => {
    expect(stripStorageModifiers(input.toLowerCase())).toBe(expected);
  });

  it('keeps the words that are the product itself', () => {
    expect(stripStorageModifiers('ice')).toBe('ice');
    expect(stripStorageModifiers('ice cream')).toBe('ice cream');
    expect(stripStorageModifiers('лід')).toBe('лід');
    expect(stripStorageModifiers('морозиво')).toBe('морозиво');
    expect(stripStorageModifiers('ledai')).toBe('ledai');
    expect(stripStorageModifiers('freesia')).toBe('freesia'); // "frees…" is not "freezer"
  });
});

describe('B1.3 acceptance table', () => {
  const shrimp = getProductIcon('shrimp');
  const peas = getProductIcon('peas');
  const pizza = getProductIcon('pizza');
  const iceCream = getProductIcon('ice cream');

  it('resolves the product the way the plan expects', () => {
    expect(shrimp).not.toBe(ICE);
    expect(getProductIcon('Frozen shrimps')).toBe(shrimp);
    expect(getProductIcon('Заморожені креветки')).toBe(shrimp);
    expect(getProductIcon('Šaldytos krevetės')).toBe(shrimp);
    expect(getProductIcon('Mrożony groszek')).toBe(peas);
    expect(getProductIcon('Frozen peas')).toBe(peas);
    expect(getProductIcon('Tiefkühl-Pizza')).toBe(pizza);
    expect(getProductIcon('Ice')).toBe(ICE);
    expect(getProductIcon('Ice cream')).toBe(iceCream);
    expect(getProductIcon('Морозиво')).toBe(iceCream);
    expect(iceCream).not.toBe(ICE);
  });

  it('"Frozen" alone is the category emoji, never ice', () => {
    expect(getProductIcon('Frozen', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN)).toBe('🥩');
    expect(getProductIcon('Frozen', 'frozen_veggies')).toBe('🥦');
    expect(getProductIcon('Frozen')).not.toBe(ICE);
    expect(getProductIcon('Заморожене')).not.toBe(ICE);
  });

  it('a frozen product whose name is unknown still never shows ice', () => {
    expect(getProductIcon('Frozen zxqv', INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN)).toBe('🥩');
  });

  it('Freezer carries the snowflake and Fridge the cube (B1.3, mockup approved 7 Oct)', () => {
    expect(getLocationIcon('fridge')).toBe('🧊');
    expect(getLocationIcon('freezer')).toBe('❄️');
  });
});
