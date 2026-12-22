/**
 * Reading a stored recipe's language off its own text.
 *
 * A recipe travels with the text it was written in — a cooking-plan entry keeps
 * the whole recipe — and any language code stored beside it records the app
 * language of whoever saved it, which is a different question. So the two
 * decisions the localize endpoint has to make are made from the words: may this
 * recipe be left alone, and did the translator give back a translation.
 *
 * Both used to be one question asked of `detectLanguage`, and that is what made
 * a family's shared plan read as two languages. `detectLanguage` scores common
 * words per language and adds ten for any letter only one language spells with,
 * which is enough to route a chat message and not enough to judge a recipe: a
 * clean English translation of a Ukrainian recipe scores as Italian on the
 * strength of "Sauté", and a recipe declared not-English was handed back to the
 * reader in Ukrainian. Hence the split below — a translation is checked for
 * being a translation, not for reading as the target language.
 */

import { detectLanguage } from './languageDetection.js';
import { isInLanguage } from './multilingualTestHelpers.js';

/** A recipe as a caller holds it, with only the parts that carry language. */
export type LocalizableRecipeText = {
  title: string;
  description: string | null;
  ingredients: Array<{ name: string; quantity: number; unit: string }>;
  steps: Array<{ number: number; description: string }>;
};

function targetUsesCyrillic(target: string): boolean {
  return target === 'ua' || target === 'uk' || target === 'ru';
}

/** Whether the text is written in the script the language is written in. */
function scriptMatchesLanguage(text: string, target: string): boolean {
  return /[\u0400-\u04FF]/.test(text) === targetUsesCyrillic(target);
}

/**
 * Words a recipe written in English has and a recipe written in any of the other
 * fourteen languages does not. Deliberately without the ones that look English
 * but are also somebody else's — "in", "for", "of", "salt", "minutes", "butter"
 * — because a Danish or Dutch recipe matching two of those would be read as
 * English and left in Danish for an English reader.
 */
const ENGLISH_RECIPE_WORDS =
  /\b(the|and|with|until|then|into|from|add|stir|whisk|simmer|drain|chop|slice|sprinkle|season|heat|cook|bake|boil|fry|mix|serve|about|your|oil|water|sugar|cheese|chicken|onion|garlic|pepper)\b/gi;

/** How many different English recipe words the text uses. */
function englishWordVariety(text: string): number {
  const hits = text.match(ENGLISH_RECIPE_WORDS) ?? [];
  return new Set(hits.map((word) => word.toLowerCase())).size;
}

/** Everything in the recipe a reader reads, as one blob to read a language off. */
export function recipeTextBlob(content: LocalizableRecipeText): string {
  return [
    content.title,
    content.description || '',
    ...content.ingredients.map((i) => i.name),
    ...content.steps.map((s) => s.description),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Whether the recipe is already written in the language it is being read in.
 *
 * Only ever asked to decide whether a recipe can be left alone, so it answers
 * `true` only on evidence. Script settles it whenever the two languages do not
 * share one. Within Cyrillic, `isInLanguage` separates Ukrainian from Russian by
 * the letters only one of them has. In Latin script the decision falls to
 * `detectLanguage` over the whole recipe, which has the function words it needs.
 *
 * English is asked differently, because `detectLanguage` answers 'en' whenever
 * nothing else scores: a Polish recipe with no marker word in it would be read
 * as English and left in Polish for an English reader. English is also the
 * language this is asked for most, so it is the one that has to be read off
 * words English actually uses.
 */
export function recipeTextIsInLanguage(text: string, target: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (!scriptMatchesLanguage(trimmed, target)) return false;

  if (targetUsesCyrillic(target)) return isInLanguage(trimmed, target);
  if (target === 'en') return englishWordVariety(trimmed) >= 2;
  return detectLanguage(trimmed) === target;
}

/**
 * Whether the translator gave back a translation at all.
 *
 * `recipeTranslationService.generateTranslation` answers with the recipe it was
 * given whenever the model call fails or is refused, so the returned text is the
 * only evidence of what happened, and text that came back unchanged is exactly
 * that failure.
 *
 * Deliberately not "does this read as the target language". That question has no
 * reliable answer for one Latin language against another — `isInLanguage` says
 * so in its own comment — and asking it anyway is what threw away good
 * translations and left readers with the language they cannot read. The two
 * things that are answerable are asked instead: the text changed, and it changed
 * into the right script.
 */
export function recipeTranslationFailed(
  original: LocalizableRecipeText,
  translated: LocalizableRecipeText,
  target: string,
): boolean {
  const translatedBlob = recipeTextBlob(translated);
  if (translatedBlob === recipeTextBlob(original)) return true;
  return !scriptMatchesLanguage(translatedBlob, target);
}
