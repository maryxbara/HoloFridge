/**
 * The basic chat's answer for a recipe the library has not computed: one
 * sentence, never an empty "kcal, g protein" template.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

import { _internal } from '../../src/services/holoBasicChatService';

describe('nutritionNotCalculated', () => {
  it('says so in one sentence, in English and Ukrainian', () => {
    expect(_internal.nutritionNotCalculated('en', 'Lentil soup')).toBe(
      'Nutrition for Lentil soup has not been calculated yet.'
    );
    expect(_internal.nutritionNotCalculated('ua', 'Суп')).toBe('Харчову цінність для «Суп» ще не розраховано.');
    expect(_internal.nutritionNotCalculated('uk-UA', 'Суп')).toContain('ще не розраховано');
  });

  it('falls back to English for the other locales', () => {
    expect(_internal.nutritionNotCalculated('de', 'Linsensuppe')).toBe(
      'Nutrition for Linsensuppe has not been calculated yet.'
    );
  });
});
