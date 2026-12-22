/**
 * The folding contract shared with the frontend.
 *
 * This module builds `ingredient_catalog.search_i18n`; the client folds the
 * query with a byte-for-byte copy at
 * `frontend/src/utils/ingredientSearchText.ts`, whose test pins the same cases.
 * If one side stops folding a letter the way the other does, a whole language
 * quietly stops matching.
 */

import {
  normalizeIngredientText,
  buildSearchAliases,
} from '../../src/utils/ingredientSearchText';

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
      expect(normalizeIngredientText('Йогурт')).toBe(normalizeIngredientText('иогурт'));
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

describe('stored alias list', () => {
  it('joins folded aliases with the delimiter the search function expects', () => {
    expect(buildSearchAliases(['Praz', 'Leek'])).toBe('praz|leek');
  });

  it('drops duplicates that only differed by case or accent', () => {
    expect(buildSearchAliases(['Roșii', 'rosii', 'ROSII'])).toBe('rosii');
  });

  it('drops entries that fold away to nothing', () => {
    expect(buildSearchAliases(['Praz', '', '  ', '%'])).toBe('praz');
  });
});
