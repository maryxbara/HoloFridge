/**
 * A shared cooking plan reads in one language or it reads in two, and these two
 * functions are what decides which. The cases below are the ones that were
 * getting it wrong: a family member's Ukrainian recipe, translated correctly
 * into English, was rejected as "not English" and handed back to the English
 * reader in Ukrainian — while its ingredient names came through the product
 * catalog in English, which is what made the screen read as two languages.
 */

import {
  recipeTextBlob,
  recipeTextIsInLanguage,
  recipeTranslationFailed,
  type LocalizableRecipeText,
} from '../../src/utils/recipeTextLanguage';

const recipe = (
  title: string,
  ingredients: string[],
  steps: string[],
): LocalizableRecipeText => ({
  title,
  description: null,
  ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: 'pcs' })),
  steps: steps.map((description, i) => ({ number: i + 1, description })),
});

/** The plan entry from the report, as a family member stored it. */
const ukrainian = recipe(
  'Паста з овочами',
  ['Оливкова олія', 'Паста', 'Болгарський перець', 'Кабачок', 'Часник'],
  [
    'Варіть пасту до готовності.',
    'Обсмажте часник та овочі на олії.',
    'Додайте пасту до овочів.',
    'Перемішайте і подавайте.',
  ],
);

/** What the translator actually answered with, verbatim, for `en`. */
const english = recipe(
  'Pasta with Vegetables',
  ['Olive oil', 'Pasta', 'Bell pepper', 'Zucchini', 'Garlic'],
  [
    'Cook the pasta until ready.',
    'Sauté the garlic and vegetables in oil.',
    'Add the pasta to the vegetables.',
    'Mix and serve.',
  ],
);

/** And for `de`, from the same call. */
const german = recipe(
  'Pasta mit Gemüse',
  ['Olivenöl', 'Pasta', 'Paprika', 'Zucchini', 'Knoblauch'],
  [
    'Kochen Sie die Pasta bis sie gar ist.',
    'Braten Sie den Knoblauch und das Gemüse in Öl an.',
    'Fügen Sie die Pasta zu dem Gemüse hinzu.',
    'Vermengen Sie alles und servieren Sie.',
  ],
);

describe('recipeTranslationFailed', () => {
  it('keeps a translation that carries an accented English word', () => {
    // "Sauté" is what a language detector scores as Italian, and rejecting the
    // recipe over it is what left the reader with Ukrainian.
    expect(recipeTextBlob(english)).toContain('Sauté');
    expect(recipeTranslationFailed(ukrainian, english, 'en')).toBe(false);
  });

  it('keeps a translation into a language the detector cannot pin down', () => {
    expect(recipeTranslationFailed(ukrainian, german, 'de')).toBe(false);
  });

  it('reports the failure the translator signals by answering unchanged', () => {
    expect(recipeTranslationFailed(ukrainian, ukrainian, 'en')).toBe(true);
  });

  it('reports text that came back in the wrong script', () => {
    const russian = recipe('Паста с овощами', ['Оливковое масло'], ['Варите пасту.']);
    expect(recipeTranslationFailed(english, russian, 'en')).toBe(true);
    expect(recipeTranslationFailed(ukrainian, english, 'ua')).toBe(true);
  });
});

describe('recipeTextIsInLanguage', () => {
  it('leaves a recipe that is already in the reader language alone', () => {
    expect(recipeTextIsInLanguage(recipeTextBlob(english), 'en')).toBe(true);
    expect(recipeTextIsInLanguage(recipeTextBlob(german), 'de')).toBe(true);
    expect(recipeTextIsInLanguage(recipeTextBlob(ukrainian), 'ua')).toBe(true);
  });

  it('sends a recipe in somebody else language to be translated', () => {
    expect(recipeTextIsInLanguage(recipeTextBlob(ukrainian), 'en')).toBe(false);
    expect(recipeTextIsInLanguage(recipeTextBlob(english), 'ua')).toBe(false);
    expect(recipeTextIsInLanguage(recipeTextBlob(ukrainian), 'ru')).toBe(false);
  });

  it('does not read a Latin-script recipe as English for want of a better guess', () => {
    // Nothing in these scores for any language, and a detector that answers
    // "English" by default would leave them untranslated for an English reader.
    expect(recipeTextIsInLanguage(recipeTextBlob(german), 'en')).toBe(false);
    const polish = recipe('Naleśniki gryczane', ['Mąka gryczana'], ['Usmaż naleśniki.']);
    expect(recipeTextIsInLanguage(recipeTextBlob(polish), 'en')).toBe(false);
    const danish = recipe('Pasta med grøntsager', ['Olivenolie'], ['Kog pastaen.']);
    expect(recipeTextIsInLanguage(recipeTextBlob(danish), 'en')).toBe(false);
  });

  it('treats an empty recipe as nothing to translate', () => {
    expect(recipeTextIsInLanguage('   ', 'en')).toBe(true);
  });
});
