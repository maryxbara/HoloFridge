/**
 * Product name translation on the server.
 *
 * Inventory and shopping list rows store whatever name the member typed or
 * picked, in whatever language they were using — a catalog pick saves the
 * English "Eggplant", a scan saves "Баклажан". Any text the server addresses to
 * a *different* user (family notifications above all) therefore has to resolve
 * that stored name back to a product and re-render it in the recipient's own
 * language, or a Ukrainian sentence ends up quoting an English product.
 *
 * Mirrors `frontend/src/utils/productNameTranslation.ts`: the stored name is
 * matched against every language's spelling of every known product, and unknown
 * names (free text, brands) are passed through untouched.
 */

import { PRODUCT_NAME_TRANSLATIONS } from '../data/productNameTranslations.js';

const DEFAULT_LANGUAGE = 'en';

/** Whitespace/case-insensitive form used to compare two spellings of a name. */
function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Product keys are lowercase alphanumeric: "Chicken Breast" → "chickenbreast". */
function normalizeToKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Every known spelling, in every language, mapped to its product key. English
 * names and the keys themselves are indexed first so they win the occasional
 * collision between two products that share a translation (Ukrainian "Сир" is
 * both cheese and quark).
 */
let nameToKey: Map<string, string> | null = null;

function getNameToKey(): Map<string, string> {
  if (nameToKey) return nameToKey;

  const map = new Map<string, string>();
  const add = (name: string, key: string) => {
    const normalized = normalizeName(name);
    if (normalized && !map.has(normalized)) map.set(normalized, key);
  };

  for (const [key, names] of Object.entries(PRODUCT_NAME_TRANSLATIONS)) {
    add(key, key);
    if (names[DEFAULT_LANGUAGE]) add(names[DEFAULT_LANGUAGE], key);
  }
  for (const [key, names] of Object.entries(PRODUCT_NAME_TRANSLATIONS)) {
    for (const [language, name] of Object.entries(names)) {
      if (language !== DEFAULT_LANGUAGE) add(name, key);
    }
  }

  nameToKey = map;
  return map;
}

/** The canonical product key for a name written in any supported language. */
export function getProductKey(name: string): string | null {
  if (!name) return null;

  const byName = getNameToKey().get(normalizeName(name));
  if (byName) return byName;

  const key = normalizeToKey(name);
  return key && PRODUCT_NAME_TRANSLATIONS[key] ? key : null;
}

/**
 * A user's stored language preference as a dictionary language code. Ukrainian
 * is `ua` in the app but reaches us as `uk` from some clients, and a preference
 * may carry a region ("pt-BR").
 */
function resolveLanguage(language: string | null | undefined): string {
  const code = (language || '').toLowerCase().split(/[-_]/)[0];
  if (code === 'uk') return 'ua';
  return code || DEFAULT_LANGUAGE;
}

/** The product's name in `language`, or null when the name is not a product. */
function translateExact(name: string, language: string): string | null {
  const key = getProductKey(name);
  if (!key) return null;

  const names = PRODUCT_NAME_TRANSLATIONS[key];
  return names[language] || names[DEFAULT_LANGUAGE] || null;
}

/**
 * The product's name in `language`, or the name unchanged when unrecognised.
 *
 * A name the dictionary does not hold as a whole is retried segment by segment,
 * the way the product search localizes a catalog title: a row saved from the
 * catalog carries a qualifier that is no product of its own ("Energy Drink,
 * Rockstar"), and naming the part that *is* a product beats quoting the entire
 * string in the language someone else stored it in. Segments that match nothing
 * are kept exactly as written.
 */
export function translateProductName(name: string, language: string | null | undefined): string {
  if (!name) return name;

  const resolved = resolveLanguage(language);

  const whole = translateExact(name, resolved);
  if (whole) return whole;

  const segments = name.split(/\s*,\s*/).filter(Boolean);
  if (segments.length === 0) return name;

  let changed = false;
  const localized = segments.map((segment) => {
    const translated = translateExact(segment, resolved);
    if (!translated || translated === segment) return segment;
    changed = true;
    return translated;
  });

  return changed ? localized.join(', ') : name;
}

/**
 * {@link translateProductName} over a list, preserving order and duplicates.
 *
 * A name that cannot be resolved is worth sending in the language it was stored
 * in. It is never worth losing the notification over, so a lookup that throws
 * falls back to the stored name rather than to the caller.
 */
export function translateProductNames(
  names: string[],
  language: string | null | undefined,
): string[] {
  return names.map((name) => {
    try {
      return translateProductName(name, language);
    } catch {
      return name;
    }
  });
}
