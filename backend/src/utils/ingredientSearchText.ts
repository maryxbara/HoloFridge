/**
 * Normalization contract for ingredient search.
 *
 * `ingredient_catalog.search_i18n` is built with this function and the client
 * applies it to what the user typed, so the two sides must fold text
 * identically. The frontend keeps a byte-for-byte copy at
 * `frontend/src/utils/ingredientSearchText.ts` (the packages cannot import
 * across their boundary); `ingredientSearchText.test.ts` on both sides pins
 * the same cases so a change to one is caught.
 *
 * Doing the folding here rather than in SQL is deliberate: Postgres has no
 * equivalent of JavaScript's Unicode NFD tables, so a `normalize()` written in
 * plpgsql would drift from the client the first time either side saw a letter
 * the other handled differently.
 */

/**
 * Letters that carry no combining mark to strip, so NFD leaves them intact:
 * Polish ł, Danish/Norwegian ø and æ, German ß, Icelandic þ/ð. Without these a
 * Pole typing "losos" would never reach "Łosoś".
 */
const NON_DECOMPOSING_FOLDS: Array<[RegExp, string]> = [
  [/ł/g, 'l'],
  [/ø/g, 'o'],
  [/æ/g, 'ae'],
  [/œ/g, 'oe'],
  [/ß/g, 'ss'],
  [/đ/g, 'd'],
  [/ð/g, 'd'],
  [/þ/g, 'th'],
  [/ħ/g, 'h'],
  [/ı/g, 'i'],
  [/ŋ/g, 'n'],
];

/**
 * Fold text to its searchable form: lowercase, diacritics stripped, aliases
 * separated by a single delimiter, LIKE wildcards neutralized.
 *
 * Stripping combining marks also folds Cyrillic: NFD decomposes "й" to "и" +
 * combining breve and "ї" to "і" + diaeresis. That is correct here precisely
 * because both the stored text and the query pass through this function, so
 * "Йогурт" and "иогурт" meet in the middle.
 */
export function normalizeIngredientText(value: string): string {
  if (!value) return '';

  let folded = value.toLowerCase();
  for (const [pattern, replacement] of NON_DECOMPOSING_FOLDS) {
    folded = folded.replace(pattern, replacement);
  }

  return folded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // '|' delimits aliases in search_i18n and % _ \ are LIKE metacharacters:
    // neither may survive inside a name or a query.
    .replace(/[|%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The stored searchable value for one language: every alias folded, emptied
 * entries dropped, duplicates removed, joined by the '|' delimiter the search
 * function uses to tell a whole-name match from a substring one.
 */
export function buildSearchAliases(names: string[]): string {
  const seen = new Set<string>();
  for (const name of names) {
    const normalized = normalizeIngredientText(name);
    if (normalized) seen.add(normalized);
  }
  return Array.from(seen).join('|');
}
