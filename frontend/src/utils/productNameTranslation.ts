/**
 * Product name translation outside of React.
 *
 * The product dictionary is frontend-only (auto-built from the locale files and
 * the product catalog), so the server can only ever send the name the user
 * stored — "Яйця курячі" where the rest of the app shows "Chicken". Chat
 * responses are parsed outside a component, hence this non-hook entry point.
 *
 * `useProductTranslation` delegates here so both paths resolve names identically.
 */

import i18n from '@/i18n';
import { getCanonicalProductKey, isStorageQualifierKey } from '@/utils/productDetection';
import { cachedProductName } from '@/utils/productNameCache';

function normalizeToKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, '');
}

/** Lowercased letters and digits only, in any script, for same-language comparison. */
function lettersOnly(value: string): string {
  let out = '';
  for (const ch of value.toLowerCase()) {
    if (ch.toLowerCase() !== ch.toUpperCase() || (ch >= '0' && ch <= '9')) out += ch;
  }
  return out;
}

/**
 * Whether `translated` is already a part of `name`, which means the name is
 * written in the UI language and the engine only recognised one word of it.
 * Swapping the whole name for that word drops what the user actually said:
 * "Frozen Mango" is not "Frozen", and "Chicken Thighs" is not "Chicken".
 */
function isAlreadyInName(name: string, translated: string): boolean {
  const needle = lettersOnly(translated);
  return needle.length > 0 && lettersOnly(name).includes(needle);
}

function lookup(key: string): string | null {
  if (!key) return null;
  const translationKey = `products.${key}`;
  const translated = i18n.t(translationKey, { defaultValue: '' });
  if (translated && translated !== translationKey) return translated;
  return null;
}


/**
 * The product's name in the current UI language, or the input when unknown.
 * Past the dictionary, the server's answer for a stored name (a family
 * member's, in their language) is used when one is cached.
 */
export function translateProductName(name: string): string {
  if (!name) return name;

  const direct = lookup(normalizeToKey(name));
  if (direct) return direct;

  // Compound names like "Chicken Breast".
  const compoundKey = normalizeToKey(name.replace(/\s+/g, ''));
  const compound = lookup(compoundKey);
  if (compound) return compound;

  // The detection engine covers every locale's translations, catalog synonyms,
  // phrase/word/prefix matching and branded product extraction. Its answer is
  // a product, never a bare storage qualifier, and it is only used when the
  // name is in another language — a partial hit on a name already in the UI
  // language would just shorten it.
  const canonicalKey = getCanonicalProductKey(name);
  if (canonicalKey && !isStorageQualifierKey(canonicalKey)) {
    const viaEngine = lookup(canonicalKey);
    if (viaEngine && !isAlreadyInName(name, viaEngine)) return viaEngine;
  }

  return cachedProductName(name, i18n.language) ?? name;
}

/**
 * {@link translateProductName}, retried segment by segment when the dictionary
 * does not hold the whole name.
 *
 * Mirrors how the product search localizes a catalog title: a row saved from the
 * catalog carries a qualifier that is no product of its own ("Energy Drink,
 * Rockstar"), and naming the part that *is* a product beats showing the entire
 * string in the language it was stored in. Segments that match nothing are kept
 * exactly as written.
 *
 * Kept separate from `translateProductName` so the screens that render a single
 * stored name keep resolving it exactly as they do today.
 */
export function translateProductNameSegments(name: string): string {
  if (!name) return name;

  const whole = translateProductName(name);
  if (whole !== name) return whole;

  const segments = name.split(/\s*,\s*/).filter(Boolean);
  if (segments.length === 0) return name;

  let changed = false;
  const localized = segments.map((segment) => {
    const translated = translateProductName(segment);
    if (translated === segment) return segment;
    changed = true;
    return translated;
  });

  return changed ? localized.join(', ') : name;
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replace each of `names` with its translation wherever it appears in `text`.
 *
 * Used on server-generated sentences that list inventory items ("1 item is
 * expiring soon: Яйця курячі (1d)."). The caller supplies the exact stored names
 * the sentence was built from, so this is a targeted substitution rather than an
 * attempt to translate arbitrary prose. Longer names go first so that a name
 * containing another one is not half-replaced.
 */
export function translateProductNamesIn(text: string, names: string[]): string {
  if (!text || !names?.length) return text;

  const unique = Array.from(new Set(names.filter(Boolean)));
  unique.sort((a, b) => b.length - a.length);

  let result = text;
  for (const name of unique) {
    const translated = translateProductName(name);
    if (translated === name) continue;
    result = result.replace(new RegExp(escapeForRegExp(name), 'g'), translated);
  }
  return result;
}
