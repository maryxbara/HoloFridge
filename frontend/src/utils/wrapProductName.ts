/**
 * wrapProductName
 *
 * Inserts soft-hyphen (U+00AD) break opportunities into long words so product
 * names wrap onto a second line with a visible hyphen instead of being cut
 * mid-word (e.g. "Pomegran-\nate" instead of "Pomegranat\ne"). Soft hyphens are
 * invisible unless the renderer actually breaks the line at that point, so
 * names that fit on one line are unaffected.
 *
 * This is fully language-agnostic (operates on characters, not dictionaries),
 * so it works for every supported app language, including Cyrillic scripts.
 * It does not change font size or truncation behaviour.
 */

const SOFT_HYPHEN = '\u00AD';

// Words at or below this length always fit comfortably, so leave them alone.
const MIN_WORD_LENGTH = 8;

export function wrapProductName(name: string): string {
  if (!name) return name;

  return name
    .split(/(\s+)/)
    .map((token) => {
      if (/\s/.test(token) || token.length <= MIN_WORD_LENGTH) return token;

      const chars = Array.from(token);
      let out = '';
      chars.forEach((ch, i) => {
        // Allow a break before this character while keeping at least 3 chars on
        // the first fragment and at least 2 chars on the trailing fragment.
        if (i >= 3 && i <= chars.length - 2) out += SOFT_HYPHEN;
        out += ch;
      });
      return out;
    })
    .join('');
}
