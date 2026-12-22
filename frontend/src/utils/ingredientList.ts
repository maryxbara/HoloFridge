/**
 * Display-only sentence case for ingredient and product lists ("Lime juice,
 * tomatoes, diced…"). Stored names are Title Case ("Lime Juice"), which reads
 * as a row of headings once several share a line, in English as in every other
 * language. Nothing stored is rewritten; screens pass the names through here
 * when they join them.
 *
 * Kept as-is: German (nouns are capitalised there), brand names
 * (`utils/brandNames`), all-caps tokens (UHT), tokens with digits (7Up) and
 * mixed-case words (McCain). Only a word that is exactly "Capitalised" is
 * lowered. Recipe titles keep their own rule (`utils/recipeTitle`).
 */
import i18n from 'i18next';
import { BRAND_NAMES } from './brandNames';

const CAPITALISED_WORD = /^\p{Lu}[\p{Ll}\p{M}'’]*$/u;
const LETTER = /\p{L}/u;
/** In BRAND_NAMES for the scan's cleaner, but ordinary words in a list ("Basmati rice"). */
const FOOD_WORDS = new Set(['basmati', 'digestive', 'kettle', 'sriracha', 'naked', 'simply', 'anchor']);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BRAND_PATTERNS = BRAND_NAMES.filter((b) => !FOOD_WORDS.has(b))
  .sort((a, b) => b.length - a.length)
  .map((b) => new RegExp(`(^|[^\\p{L}])(${escape(b)})(?=[^\\p{L}]|$)`, 'giu'));

function languageOf(language: string | null | undefined): string {
  return (language ?? 'en').toLowerCase().split(/[-_]/)[0];
}

/** Character positions covered by a brand name. */
function brandMask(text: string): boolean[] {
  const keep = new Array<boolean>(text.length).fill(false);
  for (const re of BRAND_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const from = m.index + m[1].length;
      for (let i = from; i < from + m[2].length; i += 1) keep[i] = true;
      if (m[0].length === 0) re.lastIndex += 1;
    }
  }
  return keep;
}

/** One ingredient name as it reads inside a list or a sentence. */
export function ingredientInList(name: string, language: string | null | undefined = i18n.language): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed || languageOf(language) === 'de') return trimmed;
  const keep = brandMask(trimmed);
  return trimmed.replace(/\S+/g, (token, tokenAt: number) => {
    if (/\d/.test(token)) return token;
    return token.replace(/[\p{L}\p{M}'’]+/gu, (word, wordAt: number) =>
      keep[tokenAt + wordAt] || !CAPITALISED_WORD.test(word) ? word : word.toLowerCase(),
    );
  });
}

function raiseFirstLetter(text: string): string {
  const index = text.search(LETTER);
  if (index < 0) return text;
  return text.slice(0, index) + text.charAt(index).toUpperCase() + text.slice(index + 1);
}

export interface IngredientListOptions {
  language?: string | null;
  separator?: string;
  /** The list begins its line, so its first letter is raised. False inside a sentence or after a label. */
  start?: boolean;
}

/** Names joined into one line, in sentence case. */
export function ingredientList(names: readonly string[], options: IngredientListOptions = {}): string {
  const language = options.language === undefined ? i18n.language : options.language;
  const text = names.map((n) => ingredientInList(n, language)).filter(Boolean).join(options.separator ?? ', ');
  return options.start === false || languageOf(language) === 'de' ? text : raiseFirstLetter(text);
}
