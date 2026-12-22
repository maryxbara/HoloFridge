/**
 * Rebuilds `src/data/productNameTranslations.ts` from the frontend locale files.
 *
 * The product dictionary is authored in `frontend/src/i18n/locales/*.json`. The
 * server needs the same names to address a user in their own language, but it
 * cannot import across package boundaries, so the `products` object of every
 * locale is flattened into one generated module here.
 *
 * Run `npm run i18n:products` after adding or renaming a product key.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SUPPORTED_LANGUAGES } from '../utils/languageDetection.js';

const LANGUAGES = Object.keys(SUPPORTED_LANGUAGES);

const HERE = dirname(fileURLToPath(import.meta.url));
const LOCALES_DIR = resolve(HERE, '../../../frontend/src/i18n/locales');
const OUTPUT_FILE = resolve(HERE, '../data/productNameTranslations.ts');

function readProducts(language: string): Record<string, string> {
  const raw = readFileSync(resolve(LOCALES_DIR, `${language}.json`), 'utf8');
  const products = (JSON.parse(raw) as { products?: unknown }).products;
  if (!products || typeof products !== 'object') {
    throw new Error(`${language}.json has no "products" object`);
  }
  return products as Record<string, string>;
}

function build(): Record<string, Record<string, string>> {
  const byKey: Record<string, Record<string, string>> = {};

  for (const language of LANGUAGES) {
    for (const [key, name] of Object.entries(readProducts(language))) {
      if (typeof name !== 'string' || !name.trim()) continue;
      (byKey[key] ??= {})[language] = name.trim();
    }
  }

  return byKey;
}

function render(byKey: Record<string, Record<string, string>>): string {
  const entries = Object.entries(byKey)
    .map(([key, names]) => {
      const pairs = Object.entries(names)
        .map(([language, name]) => `${language}: ${JSON.stringify(name)}`)
        .join(', ');
      return `  ${JSON.stringify(key)}: { ${pairs} },`;
    })
    .join('\n');

  return `/**
 * Every product name the app knows, in every supported language.
 *
 * GENERATED FILE — do not edit by hand. Run \`npm run i18n:products\` to rebuild
 * it from frontend/src/i18n/locales/*.json.
 */

export const PRODUCT_NAME_TRANSLATIONS: Record<string, Record<string, string>> = {
${entries}
};
`;
}

const dictionary = build();
mkdirSync(dirname(OUTPUT_FILE), { recursive: true });
writeFileSync(OUTPUT_FILE, render(dictionary), 'utf8');

const keys = Object.keys(dictionary).length;
const missing = Object.entries(dictionary)
  .filter(([, names]) => Object.keys(names).length < LANGUAGES.length)
  .map(([key]) => key);

console.log(`Wrote ${keys} product keys × ${LANGUAGES.length} languages to ${OUTPUT_FILE}`);
if (missing.length > 0) {
  console.warn(`${missing.length} keys are not translated into every language: ${missing.join(', ')}`);
}
