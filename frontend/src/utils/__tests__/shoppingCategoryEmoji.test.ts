/**
 * Tests for the aisle and emoji given to an ingredient added from a recipe or
 * meal plan.
 *
 * The bug these pin down: the category came from a hand-written keyword ladder
 * that defaulted to "Vegetables & Fruits", and the emoji falls back to the
 * category — so any ingredient nobody had added a keyword for showed a lettuce
 * and landed in the produce aisle. Herring, mixed berries and a pinch of salt
 * all did.
 *
 * The names below are the app's Ukrainian product names, since ingredients
 * arrive in whatever language the user is using.
 */

import { getShoppingCategoryFromIngredient, shoppingAisleForProduct } from '../shoppingCategory';
import { getProductIcon } from '../productIcons';
import { cleanIngredientName } from '../cleanIngredientName';
import { INVENTORY_CATEGORIES } from '@/config/constants';

const LETTUCE = '🥬';
const NEUTRAL = '📦';

/** Aisle and emoji exactly as the add flow and then the list row produce them. */
const added = (rawIngredient: string) => {
  const name = cleanIngredientName(rawIngredient);
  const category = getShoppingCategoryFromIngredient(name);
  return { name, category, emoji: getProductIcon(name, category) };
};

describe('categories for localized ingredient names', () => {
  it('files fish as fish, not produce', () => {
    expect(added('Оселедець').category).toBe(INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN);
  });

  it('files salt as a seasoning even in an inflected form', () => {
    expect(added('Дрібка солі').category).toBe(INVENTORY_CATEGORIES.SPICES_SEASONINGS);
  });

  it('keeps the aisles that were already right', () => {
    expect(added('Чай').category).toBe(INVENTORY_CATEGORIES.DRINKS);
    expect(added('Йогурт').category).toBe(INVENTORY_CATEGORIES.DAIRY_EGGS);
    expect(added('Сир').category).toBe(INVENTORY_CATEGORIES.DAIRY_EGGS);
    expect(added('Ваніль').category).toBe(INVENTORY_CATEGORIES.BAKING);
  });

  it('agrees with the catalog for a countable vegetable', () => {
    expect(added('Буряк').category).toBe(INVENTORY_CATEGORIES.VEGETABLES_FRUITS);
  });
});

describe('emoji for localized ingredient names', () => {
  it('never shows a lettuce for something that is not produce', () => {
    expect(added('Оселедець').emoji).not.toBe(LETTUCE);
    expect(added('Дрібка солі').emoji).not.toBe(LETTUCE);
    expect(added('Змішані ягоди').emoji).not.toBe(LETTUCE);
  });

  it('shows the neutral icon when nothing about the product is known', () => {
    expect(getProductIcon('Whatever Nobody Sells', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(NEUTRAL);
    expect(getProductIcon('Дуже дивний товар', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(NEUTRAL);
  });

  it('shows the berry mix for mixed berries written in any language', () => {
    const MIX = 'emoji_0312';
    expect(getProductIcon('Змішані ягоди', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(MIX);
    expect(getProductIcon('Ягоди асорті', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(MIX);
    expect(getProductIcon('Mixed berries', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(MIX);
    expect(getProductIcon('Beerenmischung', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(MIX);
    expect(getProductIcon('Uogų mišinys', INVENTORY_CATEGORIES.VEGETABLES_FRUITS)).toBe(MIX);
  });

  it('still resolves emoji from the name for known products', () => {
    expect(added('Чай').emoji).toBe('🫖');
    expect(added('Помідор').emoji).toBe('🍅');
    expect(added('Буряк').emoji).not.toBe(NEUTRAL);
  });
});

describe('chocolate and cocoa', () => {
  it('chocolate is a sweet and cocoa a baking item in every spelling, whatever aisle the row was stored with', () => {
    for (const name of ['шоколад', 'Чорний шоколад', 'chocolate', 'czekolada', 'chocolat', 'schokolade', 'šokoladas']) {
      expect(shoppingAisleForProduct(name.toLowerCase())).toBe(INVENTORY_CATEGORIES.SWEETS_SNACKS);
    }
    for (const name of ['какао', 'cocoa powder', 'kakao', 'cacao', 'kakava']) {
      expect(shoppingAisleForProduct(name)).toBe(INVENTORY_CATEGORIES.BAKING);
    }
  });

  it('cocoa has its own picture, not the chocolate bar', () => {
    expect(added('Какао').emoji).toBe('emoji_0343');
    expect(getProductIcon('Cocoa powder', INVENTORY_CATEGORIES.BAKING)).toBe('emoji_0343');
    expect(added('Шоколад').emoji).toBe('🍫');
  });
});
