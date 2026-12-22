/**
 * Display-only sentence case for recipe titles. Library titles are stored in
 * English-style Title Case ("Турецька Яєчня з Перцем в Стилі Менемен (Без
 * Цукру, GF)"), which reads wrong in every other language. The stored title is
 * never rewritten; screens pass it through `recipeTitle` when they render it.
 *
 * Kept as-is: English titles, German titles (nouns are capitalised there),
 * all-caps tokens (GF, BBQ, XL), tokens with digits and mixed-case words
 * (McFlurry). Only a word that is exactly "Capitalised" is lowered, then the
 * first letter of the title and the first letter after "(" are raised.
 */
import i18n from 'i18next';

const KEEP_CASE_LANGUAGES = new Set(['en', 'de']);

const CAPITALISED_WORD = /^\p{Lu}[\p{Ll}\p{M}'’]*$/u;
const LETTER = /\p{L}/u;

function lowerWord(word: string): string {
  if (/\d/.test(word)) return word;
  return word
    .split(/([^\p{L}\p{M}'’]+)/u)
    .map((part) => (CAPITALISED_WORD.test(part) ? part.toLowerCase() : part))
    .join('');
}

function raiseFirstLetter(text: string): string {
  const index = text.search(LETTER);
  if (index < 0) return text;
  return text.slice(0, index) + text.charAt(index).toUpperCase() + text.slice(index + 1);
}

export function sentenceCaseTitle(title: string, language: string | null | undefined): string {
  const lang = (language ?? 'en').toLowerCase().split(/[-_]/)[0];
  if (!title || KEEP_CASE_LANGUAGES.has(lang)) return title;
  const lowered = title
    .split(/(\s+)/)
    .map((token) => (/^\s+$/.test(token) ? token : lowerWord(token)))
    .join('');
  return raiseFirstLetter(lowered).replace(
    /\(([^\p{L})]*)(\p{L})/gu,
    (_match, gap: string, letter: string) => `(${gap}${letter.toUpperCase()}`,
  );
}

/** `title` as it should be shown in the current UI language. */
export function recipeTitle(title: string | null | undefined): string {
  if (!title) return '';
  return sentenceCaseTitle(title, i18n.language);
}

/**
 * The name as a card shows it (boards M1/M2, 17 Nov 2026): "Salmon, lentils,
 * asparagus", without the trailing note in brackets ("(No Added Sugar)"),
 * which stays on the recipe page.
 */
export function cardTitle(title: string | null | undefined): string {
  const full = recipeTitle(title ?? '');
  const short = full.replace(/\s*[([][^()[\]]*[)\]]\s*$/u, '').trim();
  return short.length >= 4 ? short : full;
}
