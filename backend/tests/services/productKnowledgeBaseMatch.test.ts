/**
 * findProductMatch drives category, storage, expiry, emoji and fallback
 * nutrition for receipt, voice and photo items. It used to delete every
 * accented letter and match raw substrings in both directions, so "Æg"
 * became "g" (Frozen Berries), "Voi" (Finnish butter) sat inside "avoine"
 * (Oats) and "Smør" became "Apple".
 */

import { findProductMatch } from '../../src/services/scan/productKnowledgeBase';

const matchName = (name: string) => findProductMatch(name)?.name ?? null;

describe('findProductMatch', () => {
  it.each([
    ['Voi', 'Oats'],
    ['Æg', 'Frozen Berries'],
    ['Smør', 'Apple'],
    ['Smör', 'Apple'],
    ['Ost', 'Mustard'],
    ['Gouda', 'Eggs'],
    ['Kaas', 'Eggplant'],
    ['Pão', 'Canned Tomatoes'],
    ['Beer', 'Frozen Berries'],
    ['Lait demi-écrémé', 'Cream'],
  ])('does not match %s to %s', (name, wrong) => {
    expect(matchName(name)).not.toBe(wrong);
  });

  it.each([
    ['Milk', 'Milk'],
    ['Organic Milk 2%', 'Milk'],
    ['Apples', 'Apple'],
    ['Pineapple', 'Pineapple'],
    ['Cherry tomatoes', 'Tomato'],
    ['Boneless chicken breast', 'Chicken Breast'],
    ['Peanut butter', 'Peanut Butter'],
    ['Milk chocolate', 'Chocolate'],
    ['Молоко 2,5%', 'Milk'],
    ['Яйця', 'Eggs'],
    ['Сметана 20%', 'Cream'],
    ['Sūris', 'Cheese'],
    ['Bulvės', 'Potato'],
    ['Ser żółty', 'Cheese'],
    ['Ziemniaki', 'Potato'],
    ['Vollmilch 3,5%', 'Milk'],
    ['Vollkornbrot', 'Bread'],
    ['Milchschokolade', 'Chocolate'],
    ['Erdbeerjoghurt', 'Yogurt'],
    ['Äpfel', 'Apple'],
    ['Œufs', 'Eggs'],
    ['Avoine', 'Oats'],
    ['Pommes de terre', 'Potato'],
    ['Pechuga de pollo', 'Chicken Breast'],
    ['Mozzarella di bufala', 'Cheese'],
    ['Brânză', 'Cheese'],
    ['Smântână 20%', 'Cream'],
    ['Cartofi', 'Potato'],
    ['Äpplen', 'Apple'],
  ])('matches %s to %s', (name, expected) => {
    expect(matchName(name)).toBe(expected);
  });

  it.each(['', '   ', '500', '2%'])('returns null for %p', (name) => {
    expect(findProductMatch(name)).toBeNull();
  });
});
