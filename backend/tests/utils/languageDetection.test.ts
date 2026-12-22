/* eslint-env jest */
import {
  detectLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguageCode,
} from '../../src/utils/languageDetection';

/**
 * `detectLanguage` decides which language the chat guards answer a user in, so a
 * wrong answer here shows up as Holo replying in a language the user does not
 * read. Two defects made that the normal case rather than the edge case:
 *
 * - The word lists were written with `\b`, which is ASCII-only, so none of the
 *   Ukrainian or Russian patterns could match. Both languages scored on their
 *   shared alphabet alone, which meant a Russian message tied with Ukrainian and
 *   lost the tie-break.
 * - `en` carried the character pattern `/^[a-zA-Z0-9\s...]+$/` and the +10 that
 *   goes with a script match, so any message without a diacritic was English —
 *   which is most German, Dutch, Danish and Polish sentences.
 */
describe('detectLanguage', () => {
  const cookingQuestions: Array<[SupportedLanguageCode, string]> = [
    ['en', 'How do I cook chicken breast?'],
    ['ua', 'Що можна приготувати з яєць?'],
    ['ru', 'Что можно приготовить из яиц?'],
    ['lt', 'Ką galiu pagaminti iš kiaušinių?'],
    ['pl', 'Co mogę ugotować z jajek?'],
    ['de', 'Was kann ich kochen?'],
    ['ro', 'Ce pot găti cu ouă?'],
    ['it', 'Cosa posso cucinare con le uova?'],
    ['fr', 'Quoi cuisiner avec ce que j ai ?'],
    ['es', 'Qué puedo cocinar con huevos?'],
    ['nl', 'Wat kan ik koken met eieren?'],
    ['sv', 'Vad kan jag laga med det jag har?'],
    ['da', 'Hvad kan jeg lave til aftensmad?'],
    ['fi', 'Mitä voin tehdä kananmunista?'],
    ['pt', 'O que posso cozinhar com ovos?'],
  ];

  test.each(cookingQuestions)('reads %s from its own words', (expected, message) => {
    expect(detectLanguage(message)).toBe(expected);
  });

  test('every supported language is covered by a case above', () => {
    const covered = new Set(cookingQuestions.map(([code]) => code));
    for (const code of Object.keys(SUPPORTED_LANGUAGES)) {
      expect(covered.has(code as SupportedLanguageCode)).toBe(true);
    }
  });

  test('a diacritic-free sentence is not read as English on that account', () => {
    // Nothing here but ASCII, and every word is German.
    expect(detectLanguage('Wie ist das Wetter morgen?')).toBe('de');
  });

  test('Cyrillic separates Russian from Ukrainian rather than tying', () => {
    expect(detectLanguage('Что это?')).toBe('ru');
    expect(detectLanguage('Що це?')).toBe('ua');
  });

  test('falls back to English when there is nothing to go on', () => {
    expect(detectLanguage('')).toBe('en');
    expect(detectLanguage('   ')).toBe('en');
    expect(detectLanguage('xyzzy')).toBe('en');
  });
});
