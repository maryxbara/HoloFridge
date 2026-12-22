/**
 * The folding contract shared with the backend.
 *
 * `ingredient_catalog.search_i18n` is built by
 * `backend/src/utils/ingredientSearchText.ts` and queried with this copy, so
 * these cases are duplicated there. If one side stops folding a letter the way
 * the other does, a whole language quietly stops matching — hence pinning the
 * behaviour rather than trusting the two files to stay identical by eye.
 */

import { normalizeIngredientText } from '@/utils/ingredientSearchText';

describe('ingredient search text folding', () => {
  it('is case insensitive', () => {
    expect(normalizeIngredientText('PRAZ')).toBe('praz');
    expect(normalizeIngredientText('Praz')).toBe('praz');
    expect(normalizeIngredientText('pRaZ')).toBe('praz');
  });

  describe('diacritics', () => {
    it('folds Romanian marks so an unaccented query still matches', () => {
      expect(normalizeIngredientText('Roșii')).toBe('rosii');
      expect(normalizeIngredientText('Brânză')).toBe('branza');
      expect(normalizeIngredientText('Ceapă')).toBe('ceapa');
    });

    it('folds Nordic and Baltic marks', () => {
      expect(normalizeIngredientText('Mjölk')).toBe('mjolk');
      expect(normalizeIngredientText('Bulvės')).toBe('bulves');
      expect(normalizeIngredientText('Sūris')).toBe('suris');
      expect(normalizeIngredientText('Purjolök')).toBe('purjolok');
    });

    it('folds letters that carry no combining mark to strip', () => {
      // NFD leaves these intact, so they need an explicit fold or a Pole
      // typing "losos" would never reach "Łosoś".
      expect(normalizeIngredientText('Łosoś')).toBe('losos');
      expect(normalizeIngredientText('Mælk')).toBe('maelk');
      expect(normalizeIngredientText('Rødbede')).toBe('rodbede');
      expect(normalizeIngredientText('Weißkohl')).toBe('weisskohl');
    });
  });

  describe('Cyrillic', () => {
    it('lowercases without turning the text into Latin', () => {
      expect(normalizeIngredientText('МОЛОКО')).toBe('молоко');
      expect(normalizeIngredientText('Лук-порей')).toBe('лук-пореи');
    });

    it('folds the combining marks NFD finds inside Cyrillic letters', () => {
      // "й" decomposes to "и" + combining breve and "ї" to "і" + diaeresis.
      // Both sides of the comparison pass through here, so the query and the
      // stored name meet in the middle.
      expect(normalizeIngredientText('Йогурт')).toBe(normalizeIngredientText('иогурт'));
      // "ї" (U+0457) folds to "і" (U+0456); "і" itself has nothing to strip.
      expect(normalizeIngredientText('Кріп')).toBe('кріп');
      expect(normalizeIngredientText('їжа')).toBe('іжа');
      expect(normalizeIngredientText('Полуниця')).toBe('полуниця');
    });

    it('keeps Russian and Ukrainian spellings of the same food distinct', () => {
      expect(normalizeIngredientText('Картофель')).not.toBe(normalizeIngredientText('Картопля'));
    });
  });

  describe('hostile input', () => {
    it('neutralizes the alias delimiter and LIKE wildcards', () => {
      // A stray '|' would forge a whole-name match and '%' would match every
      // row in the table.
      expect(normalizeIngredientText('praz|leek')).toBe('praz leek');
      expect(normalizeIngredientText('%')).toBe('');
      expect(normalizeIngredientText('a%b_c\\d')).toBe('a b c d');
    });

    it('collapses whitespace and trims', () => {
      expect(normalizeIngredientText('  lapte   de   soia ')).toBe('lapte de soia');
    });

    it('survives empty and whitespace-only input', () => {
      expect(normalizeIngredientText('')).toBe('');
      expect(normalizeIngredientText('   ')).toBe('');
    });
  });
});
