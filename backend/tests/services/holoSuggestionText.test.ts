/**
 * A suggested question typed instead of tapped is recognized, in every app
 * language, and requests that only share a word with one are not.
 *
 * The questions are read from the real frontend locale files, so rewording a
 * question without teaching the matcher fails here.
 */

import fs from 'fs';
import path from 'path';

import { suggestionFromText } from '../../src/services/holoSuggestionText';

const LOCALES_DIR = path.resolve(process.cwd(), '../frontend/src/i18n/locales');
const LOCALES = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', '')).sort();

/** Question label → the key its typed form must resolve to. */
const EXPECTED: Array<[topic: string, question: string, key: string]> = [
  ['shopping', 'usual', 'shopping.usual'],
  ['shopping', 'sections', 'shopping.sections'],
  ['shopping', 'missing', 'shopping.missing'],
  ['shopping', 'tonight', 'shopping.tonight'],
  ['meal_plan', 'shop', 'shopping.missing'],
  ['meal_plan', 'week', 'meal_plan.week'],
  ['dieting', 'left', 'dieting.left'],
];

function label(locale: string, topic: string, question: string): string {
  const raw = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8'));
  return raw.holoTopics.questions[topic][question];
}

describe('suggestionFromText', () => {
  it('covers all 15 app languages', () => {
    expect(LOCALES).toHaveLength(15);
  });

  describe.each(LOCALES)('%s', (locale) => {
    it.each(EXPECTED)('%s.%s typed resolves to its key', (topic, question, key) => {
      expect(suggestionFromText(label(locale, topic, question))).toBe(key);
    });
  });

  it('reads the question however it is typed', () => {
    expect(suggestionFromText('what do i usually buy')).toBe('shopping.usual');
    expect(suggestionFromText('  WHAT DO I USUALLY BUY?? ')).toBe('shopping.usual');
    expect(suggestionFromText('Що я зазвичай купую')).toBe('shopping.usual');
    expect(suggestionFromText('can you sort my shopping list by aisle')).toBe('shopping.sections');
    expect(suggestionFromText('скільки ккал залишилось')).toBe('dieting.left');
  });

  it.each([
    'Add milk to my shopping list',
    'What can I cook tonight?',
    'Plan my meals for this week.',
    'I had 2 eggs and toast, how many calories left?',
    'Give me a recipe for the calories I have left',
    'What should I use first?',
    'What am I low on?',
    "What's in my fridge?",
    'What expires soon?',
    'Порадь мені рецепт з тофу.',
    '__qr=show_expiring',
  ])('leaves "%s" to the router', (message) => {
    expect(suggestionFromText(message)).toBeNull();
  });

  it('leaves long, detailed requests to the router', () => {
    expect(suggestionFromText('What do I usually buy, and could you also tell me which of those go well together for a picnic on Saturday?')).toBeNull();
  });
});
