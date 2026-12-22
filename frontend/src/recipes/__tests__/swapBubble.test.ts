/**
 * Holo's one bubble on a recipe's "To Get" list (8 Oct): every missing item in
 * one sentence, with the real EN / UA strings and plural rules.
 */
import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import { joinNames, swapBubbleText } from '../swapBubble';

const i18n = i18next.createInstance();
void i18n.init({ resources: { en: { translation: en }, uk: { translation: ua } }, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
const tEn = i18n.getFixedT('en');
const tUa = i18n.getFixedT('uk');

const spices = [{ from: 'Spices', to: 'Curry powder' }];

describe('swapBubbleText', () => {
  it('names the swaps and the items for the list in one sentence', () => {
    expect(swapBubbleText(tEn, { swaps: spices, toList: ['Lentils', 'Onion', 'Water', 'Salt'], appliedCount: 0, listedCount: 0 })).toBe(
      'I can swap Spices for Curry powder from your fridge, and put Lentils, Onion, Water and Salt on your shopping list.'
    );
    expect(swapBubbleText(tEn, { swaps: spices, toList: [], appliedCount: 0, listedCount: 0 })).toBe('I can swap Spices for Curry powder from your fridge.');
    expect(swapBubbleText(tEn, { swaps: [], toList: ['Lentils'], appliedCount: 0, listedCount: 0 })).toBe(
      'Nothing in your fridge stands in for Lentils, so I can put them on your shopping list.'
    );
  });

  it('identity ingredients: the dish needs them, never "nothing stands in" (13 Oct)', () => {
    // Kale Chips without kale: the fridge may hold spinach, Holo still does not swap the dish itself.
    expect(swapBubbleText(tEn, { swaps: [], toList: [], mains: ['Kale'], appliedCount: 0, listedCount: 0 })).toBe('This one needs Kale, so I can put it on your shopping list.');
    expect(swapBubbleText(tEn, { swaps: [], toList: ['Tomato sauce'], mains: ['Bell peppers'], appliedCount: 0, listedCount: 0 })).toBe(
      'This one needs Bell peppers and Tomato sauce, so I can put them on your shopping list.'
    );
    // With fridge swaps on offer the combined sentence already makes no "stands in" claim.
    expect(swapBubbleText(tEn, { swaps: spices, toList: [], mains: ['Kale'], appliedCount: 0, listedCount: 0 })).toBe(
      'I can swap Spices for Curry powder from your fridge, and put Kale on your shopping list.'
    );
    expect(swapBubbleText(tUa, { swaps: [], toList: [], mains: ['Капуста кейл'], appliedCount: 0, listedCount: 0 })).toBe(
      'Для цієї страви потрібно: Капуста кейл, тож можу додати це до списку покупок.'
    );
  });

  it('says what is done once both taps happened, and nothing when nothing is missing', () => {
    expect(swapBubbleText(tEn, { swaps: [], toList: [], appliedCount: 1, listedCount: 4 })).toBe('Your swaps are in, and 4 items are on your shopping list.');
    expect(swapBubbleText(tEn, { swaps: [], toList: [], appliedCount: 1, listedCount: 0 })).toBe('Your swaps are in, so the recipe uses what you have.');
    expect(swapBubbleText(tEn, { swaps: [], toList: [], appliedCount: 0, listedCount: 1 })).toBe('1 item is on your shopping list.');
    expect(swapBubbleText(tEn, { swaps: [], toList: [], appliedCount: 0, listedCount: 0 })).toBeNull();
  });

  it('Ukrainian: polite form, and 21 takes the "one" form with the number kept', () => {
    expect(swapBubbleText(tUa, { swaps: [{ from: 'Спеції', to: 'Каррі' }], toList: ['Сочевиця', 'Цибуля'], appliedCount: 0, listedCount: 0 })).toBe(
      'Можу замінити з вашого холодильника: Спеції на Каррі, а до списку покупок додати: Сочевиця та Цибуля.'
    );
    expect(swapBubbleText(tUa, { swaps: [], toList: [], appliedCount: 0, listedCount: 21 })).toBe('21 продукт у вашому списку покупок.');
    expect(tUa('swap.bubble.add', { count: 3 })).toBe('Додати 3 до списку');
  });
});

describe('joinNames', () => {
  it('commas, then the language\'s "and" before the last', () => {
    expect(joinNames(tEn, [])).toBe('');
    expect(joinNames(tEn, ['A'])).toBe('A');
    expect(joinNames(tEn, ['A', 'B', 'C'])).toBe('A, B and C');
  });
});
