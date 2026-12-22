/**
 * Unicode-aware term matching for the chat guards.
 *
 * The guards used to match vocabulary with `\b(recipe|cook)\b`. JavaScript's `\b`
 * is defined against ASCII `\w`, so a Cyrillic letter is a non-word character to
 * it and `/\bрецепт\b/` never matches — not even against the bare word. Every
 * guard built on `\b` therefore only ever saw English, and adding vocabulary in
 * another script to those patterns would have silently changed nothing.
 *
 * Two things are different here:
 *
 * 1. Boundaries are expressed as lookarounds over `\p{L}\p{N}` with the `u` flag,
 *    so any alphabet counts as letters. This is what makes non-Latin vocabulary
 *    match at all.
 *
 * 2. Terms match as stems by default: `рецепт` matches `рецепти` and `рецептом`,
 *    `cook` matches `cooking`. Holo speaks fifteen languages and most of them
 *    inflect — Ukrainian, Russian, Lithuanian, Polish and Finnish decline the
 *    nouns we care about — so requiring a boundary at the end of a term would
 *    reintroduce the same false-negative bug one case ending at a time.
 *
 * Stem matching is deliberately loose, and a stem that is the prefix of an
 * unrelated word will match it (`tax` would match `taxi`). Where that matters,
 * write the term with a trailing `$` to require a whole word.
 */

/** Characters that count as "inside a word" for boundary purposes, in any script. */
const WORD_CHAR = '[\\p{L}\\p{N}]';

/** Terms ending in this marker match as whole words instead of stems. */
const WHOLE_WORD_MARKER = '$';

function escapeLiteral(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compile a vocabulary list into one case-insensitive Unicode regex.
 *
 * Whitespace inside a term matches any run of spaces or hyphens, so `stock market`
 * also matches `stock-market` and `stock  market`.
 */
export function buildTermPattern(terms: readonly string[]): RegExp {
  const alternatives = terms.map((raw) => {
    const wholeWord = raw.endsWith(WHOLE_WORD_MARKER);
    const term = wholeWord ? raw.slice(0, -WHOLE_WORD_MARKER.length) : raw;
    const literal = escapeLiteral(term.trim()).replace(/\s+/g, '[\\s\\-]+');
    // Leading boundary always; trailing boundary only for whole-word terms.
    return wholeWord ? `${literal}(?!${WORD_CHAR})` : literal;
  });

  return new RegExp(`(?<!${WORD_CHAR})(?:${alternatives.join('|')})`, 'iu');
}

/** True when the text contains any term from the vocabulary. */
export function matchesAnyTerm(text: string, pattern: RegExp): boolean {
  return pattern.test(text);
}
