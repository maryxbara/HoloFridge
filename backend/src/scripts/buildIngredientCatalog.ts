/**
 * ONE-TIME build of the canonical ingredient catalog artifact.
 *
 * ⚠️ Never run automatically. It calls a paid model and rewrites a committed
 * data file. The artifact it produces —
 * `backend/src/data/ingredientCatalog.json` — is the reviewable record of
 * what will be written to the database; `loadIngredientCatalog.ts` is the only
 * thing that writes it to Supabase.
 *
 *   cd backend
 *   npm run ingredients:build -- --dry-run   # group + report, no model calls
 *   npm run ingredients:build                # full build (translates gaps)
 *   npm run ingredients:build -- --limit=80  # translate only the first N gaps
 *
 * Where the names come from:
 *
 *   1. The app's own product dictionary — 645 keys already translated into all
 *      15 languages in frontend/src/i18n/locales/*.json, mirrored into
 *      src/data/productNameTranslations.ts. Clean, human, and free.
 *   2. public.products, USDA rows only, grouped into canonical foods. The raw
 *      names are food-science descriptors ("Leeks, (bulb and lower
 *      leaf-portion), cooked, boiled, drained, with salt"), so a group whose
 *      food the dictionary already knows folds into (1), and only the
 *      remainder is sent to the model — which returns a short label-style name
 *      in all 15 languages, English included.
 *
 * Open Food Facts rows are excluded: they are branded and not consistently
 * English ("PET 1.75L COCA", "Poulain"), which is a brand list rather than an
 * ingredient list. They stay in public.products for nutrition lookup.
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SUPPORTED_LANGUAGES } from '../utils/languageDetection.js';
import { PRODUCT_NAME_TRANSLATIONS } from '../data/productNameTranslations.js';
import { normalizeIngredientText, buildSearchAliases } from '../utils/ingredientSearchText.js';

dotenv.config();

const LANGUAGES = Object.keys(SUPPORTED_LANGUAGES) as Array<keyof typeof SUPPORTED_LANGUAGES>;

const HERE = dirname(fileURLToPath(import.meta.url));
const ARTIFACT_FILE = resolve(HERE, '../data/ingredientCatalog.json');

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// --------------- CLI ---------------

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

const DRY_RUN = process.argv.includes('--dry-run');
const TRANSLATE_LIMIT = parseInt(getArg('limit') ?? '0', 10) || Infinity;
const MODEL = getArg('model') ?? 'gpt-4.1-mini';
const BATCH_SIZE = parseInt(getArg('batch') ?? '40', 10);

/** USD per million tokens, for the cost line at the end of the run. */
const PRICING: Record<string, { in: number; out: number }> = {
  'gpt-4.1-mini': { in: 0.4, out: 1.6 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
};

// --------------- Types ---------------

export interface CatalogEntry {
  canonical_key: string;
  name_en: string;
  name_i18n: Record<string, string>;
  search_i18n: Record<string, string>;
  category: string | null;
  popularity_rank: number;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  source: 'dictionary' | 'catalog';
}

interface ProductRow {
  id: string;
  name: string;
  category: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
}

/** Rank tiers: everyday dictionary foods outrank catalog-derived ones on ties. */
const DICTIONARY_RANK = 1_000;
const CATALOG_RANK = 100_000;

// --------------- USDA name grouping ---------------

/**
 * Heads that name a shelf in a food-science catalog rather than a food, so the
 * segment after them is the actual product ("Beverages, tea, black" is tea,
 * "Snacks, potato chips, plain" is potato chips).
 */
const CONTAINER_HEADS = new Set([
  'beverages', 'beverage', 'snacks', 'snack', 'candies', 'candy', 'sweets',
  'soup', 'soups', 'cereals ready-to-eat', 'cereals', 'cereal grains and pasta',
  'toppings', 'topping', 'desserts', 'dessert', 'puddings', 'pudding',
  'formulated bar', 'spices', 'leavening agents', 'gelatins', 'gelatin desserts',
  'syrups', 'sugars', 'oil', 'oils', 'salad dressing', 'sauce', 'sauces',
  'gravy', 'vegetables', 'vegetable', 'fruit', 'fruits', 'nuts', 'seeds',
  'fish', 'crustaceans', 'mollusks', 'cheese', 'milk', 'yogurt', 'cream',
  'egg', 'eggs', 'beans', 'peas', 'lentils', 'pasta', 'rice', 'bread',
  'cookies', 'crackers', 'cake', 'pie', 'ice creams', 'frozen novelties',
  'meat', 'meats', 'game meat', 'luncheon meat', 'sausage', 'sausages',
  'frankfurter', 'frankfurters', 'bologna', 'salami', 'ham', 'pork skins',
  'alcoholic beverage', 'alcoholic beverages', 'wine', 'beer',
]);

/**
 * Whole groups that are not household ingredients. Baby food, clinical
 * formula and restaurant/fast-food menu items are catalogued by USDA in bulk
 * (over 700 rows) and belong in nobody's fridge inventory.
 */
const EXCLUDED_HEADS = [
  'babyfood', 'baby food', 'infant formula', 'formula, ', 'fast foods',
  'fast food', 'restaurant', "mcdonald's", 'burger king', 'wendy',
  'kfc', 'taco bell', 'subway', "denny's", "applebee's", 'popeyes',
  't.g.i. friday', "carl's jr", 'on the border', "chick-fil-a",
  'school lunch', 'usda commodity', 'meal replacement', 'nutritional supplement',
  'entrees, ', 'toddler',
];

/**
 * Segments that describe how a specimen was prepared, graded or trimmed
 * rather than which food it is. Everything from the first of these onward is
 * dropped, because in a USDA descriptor the identity always precedes the
 * qualifiers.
 */
const QUALIFIER_PATTERNS: RegExp[] = [
  /^raw$/, /^cooked/, /^boiled/, /^braised/, /^roasted/, /^broiled/,
  /^grilled/, /^baked/, /^fried/, /^pan-?fried/, /^pan-?broiled/, /^stewed/,
  /^steamed/, /^microwaved/, /^heated/, /^reheated/, /^toasted/,
  /^unprepared$/, /^prepared/, /^dry$/, /^dried$/, /^freeze-?dried$/,
  /^dehydrated/, /^frozen/, /^canned/, /^bottled/, /^packaged/,
  /^separable lean/, /^trimmed to/, /^all grades$/, /^choice$/, /^select$/,
  /^prime$/, /^boneless$/, /^bone-?in$/, /^lean only$/, /^lean and fat$/,
  /^with salt/, /^without salt/, /^no salt added/, /^salted$/, /^unsalted$/,
  /^drained/, /^solids and liquids$/, /^undrained$/,
  /^sweetened/, /^unsweetened/, /^with added/, /^without added/,
  /^enriched$/, /^unenriched$/, /^fortified/, /^unfortified$/,
  /^nfs$/, /^ns as to form$/, /^ns$/, /^year round average$/,
  /^includes foods for/, /^all styles$/, /^all varieties$/,
  /^\d+% lean/, /^\d+% fat/, /^\d+%/, /^regular$/, /^light$/, /^lite$/,
  /^reduced (fat|sodium|calorie)/, /^low ?(fat|sodium|calorie)/,
  /^nonfat$/, /^fat-?free$/, /^whole$/, /^part skim/, /^skim$/,
  /^new zealand$/, /^australian$/, /^imported$/, /^domestic$/,
  /^grass-?fed$/, /^grain-?fed$/, /^commercially prepared/,
  /^home-?prepared/, /^from recipe/, /^prepared from recipe/,
  /^variety meats and by-products$/, /^composite of trimmed retail cuts$/,
  /^retail cuts$/, /^edible portion$/, /^flesh only$/, /^meat only$/,
  /^without skin$/, /^with skin$/, /^skin only$/, /^peeled$/, /^unpeeled$/,
  /^ground$/, /^chopped$/, /^sliced$/, /^shredded$/, /^cubed$/, /^diced$/,
  /^pieces$/, /^chunks$/, /^sections$/, /^segments$/, /^halves$/,
  /^wedges$/, /^strips$/, /^slices$/, /^cuts$/, /^whole grain$/,
];

const isQualifier = (segment: string): boolean =>
  QUALIFIER_PATTERNS.some((pattern) => pattern.test(segment.trim().toLowerCase()));

/**
 * Shelves that are also foods, so they stay in the group label. Dropping the
 * shelf is right for "Beverages, tea" (the food is tea) and wrong for "Cake,
 * yellow" (the food is cake, not "yellow").
 */
const FOOD_SHELVES = new Set([
  'fish', 'cheese', 'milk', 'yogurt', 'cream', 'egg', 'eggs', 'beans', 'peas',
  'lentils', 'nuts', 'seeds', 'pasta', 'rice', 'bread', 'oil', 'oils', 'meat',
  'meats', 'game meat', 'sausage', 'sausages', 'crustaceans', 'mollusks',
  'spices', 'sugars', 'syrups', 'vegetables', 'fruit', 'fruits', 'sauce',
  'sauces', 'soup', 'soups', 'cereals', 'ice creams', 'salami', 'ham',
  'cake', 'pie', 'cookies', 'crackers', 'frostings', 'desserts', 'puddings',
  'gravy', 'salad dressing', 'toppings', 'candies', 'wine', 'beer',
]);

/**
 * USDA writes brand names in block capitals ("Candies, MARS SNACKFOOD US,
 * TWIX Caramel Cookie Bars"). A branded prepared product is not an ingredient
 * someone stocks, and it is the same reason the Open Food Facts rows are out,
 * so a group carrying one is dropped rather than translated.
 */
const BRAND_SEGMENT = /(?:^|[\s,])[A-Z][A-Z'&.]{2,}(?:[\s,]|$)/;

/**
 * The identity segments of a USDA descriptor: the head, plus at most one more
 * segment while it still names the food. "Beef, chuck, arm pot roast,
 * separable lean and fat, trimmed to 0" fat, all grades, cooked, braised"
 * groups as "Beef, chuck"; that is the grain at which a fridge cares about
 * beef, and the model turns it into "Beef Chuck".
 */
function groupLabel(rawName: string): string | null {
  const lower = rawName.toLowerCase();
  if (EXCLUDED_HEADS.some((head) => lower.startsWith(head))) return null;
  if (BRAND_SEGMENT.test(rawName)) return null;

  // Parenthesised asides are always descriptor noise here — "(bulb and lower
  // leaf-portion)", "(Alaska Native)", "(corn and limas)" — and their inner
  // commas would otherwise split into segments of their own.
  const withoutAsides = rawName.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();

  let segments = withoutAsides
    .split(/\s*,\s*/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (segments.length === 0) return null;

  // A catalog shelf name is not the food; the segment after it is.
  if (CONTAINER_HEADS.has(segments[0].toLowerCase()) && segments.length > 1) {
    const [shelf, ...rest] = segments;
    // "Fish, salmon" and "Cheese, cheddar" read better keeping the shelf as
    // context; a bare "Salmon"/"Cheddar" would lose nothing but a bare "Tea"
    // (from "Beverages, tea") gains everything. Keep the shelf only when it is
    // itself a food word.
    segments = FOOD_SHELVES.has(shelf.toLowerCase()) ? [shelf, ...rest] : rest;
  }

  const identity: string[] = [];
  for (const segment of segments) {
    if (identity.length > 0 && isQualifier(segment)) break;
    if (isQualifier(segment) && identity.length === 0) return null;
    identity.push(segment);
    if (identity.length === 2) break;
  }

  return identity.length > 0 ? identity.join(', ') : null;
}

/** Prefer the plainest specimen of a group for its nutrition. */
function pickRepresentative(rows: ProductRow[]): ProductRow {
  return [...rows].sort((a, b) => {
    const aRaw = /\braw\b/.test(a.name.toLowerCase()) ? 0 : 1;
    const bRaw = /\braw\b/.test(b.name.toLowerCase()) ? 0 : 1;
    if (aRaw !== bRaw) return aRaw - bRaw;
    const aKcal = a.kcal_per_100g == null ? 1 : 0;
    const bKcal = b.kcal_per_100g == null ? 1 : 0;
    if (aKcal !== bKcal) return aKcal - bKcal;
    if (a.name.length !== b.name.length) return a.name.length - b.name.length;
    return a.name.localeCompare(b.name);
  })[0];
}

// --------------- Supabase read ---------------

async function fetchUsdaProducts(): Promise<ProductRow[]> {
  const rows: ProductRow[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('products')
      .select('id,name,category,kcal_per_100g,protein_per_100g,fat_per_100g,carbs_per_100g')
      .eq('source', 'usda')
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`products read failed: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as ProductRow[]));
    if (data.length < pageSize) break;
  }
  return rows;
}

// --------------- Model pass ---------------

const LANGUAGE_LIST = LANGUAGES.map((code) => `${code} (${SUPPORTED_LANGUAGES[code]})`).join(', ');

const SYSTEM_PROMPT = `You clean up entries from the USDA food database so they can be shown to people adding food to their fridge inventory, in their own language.

For each input you receive a food-science descriptor. Return the name a supermarket or a home cook would use.

Rules:
- Short and natural, the way a product label reads: "Leek", "Beef Chuck", "Black Tea". Never a translated descriptor: never "Leek (bulb and lower leaf-portion)", never "Milk, filled, fluid".
- Drop every preparation, grading and trimming qualifier: raw, cooked, boiled, drained, with/without salt, separable lean, trimmed to 0" fat, all grades, choice, NFS.
- Capitalize like a product label (first letter of each significant word).
- Translate into every one of these languages: ${LANGUAGE_LIST}. Use the word a native speaker actually says in a shop, not a literal translation of the English.
- Every language must be filled in, and each name must be entirely in that ONE language. Never mix languages inside a name: no English word inside a Romanian name, no Polish word inside a Ukrainian name. Russian and Ukrainian must be written in Cyrillic only; every other language in Latin letters only.
- No commas, no parentheses, no semicolons — a product label has none.
- Set "drop": true instead of translating when the input is not a household ingredient: a restaurant or fast-food menu item, baby food, infant formula, a clinical supplement, or a brand-name prepared dish.

Answer with JSON only: {"items":[{"id":<input id>,"drop":false,"names":{"en":"…","ua":"…", … all languages …}}]}`;

interface TranslationRequestItem {
  id: number;
  label: string;
  example: string;
}

interface TranslatedItem {
  id: number;
  drop?: boolean;
  names?: Record<string, string>;
}

async function translateBatch(items: TranslationRequestItem[]): Promise<TranslatedItem[]> {
  const userPayload = items
    .map((item) => `${item.id}. ${item.label}   [example row: ${item.example}]`)
    .join('\n');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPayload },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }

  const body: any = await response.json();
  const usage = body.usage ?? {};
  tokensIn += usage.prompt_tokens ?? 0;
  tokensOut += usage.completion_tokens ?? 0;

  const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? '{}');
  return Array.isArray(parsed.items) ? parsed.items : [];
}

let tokensIn = 0;
let tokensOut = 0;

// --------------- Name validation ---------------

/** Languages written in Cyrillic; everything else in the app is Latin. */
const CYRILLIC_LANGUAGES = new Set(['ru', 'ua']);

const CYRILLIC_LETTER = /[\u0400-\u04ff]/;
const LATIN_LETTER = /[a-z]/i;

/**
 * English catalog vocabulary that must never survive into a translated name.
 * A single one of these is the signature of the bug this whole change exists
 * to remove: "Praz, (Bulb and Lower Leaf-portion)", "Lapte, Filled, Fluid".
 */
const ENGLISH_DESCRIPTORS = [
  'raw', 'cooked', 'boiled', 'dried', 'fluid', 'filled', 'portion', 'grades',
  'trimmed', 'separable', 'drained', 'unprepared', 'prepared', 'freeze',
  'without', 'with salt', 'lean', 'solids', 'liquids', 'canned', 'frozen',
];

/**
 * Why a generated name is unusable, or null when it is fine.
 *
 * The script drops the offending language rather than storing a bad name: a
 * missing language falls back to English for that one item, which is the
 * sanctioned safety net, whereas a half-translated name is the reported bug.
 */
function nameProblem(language: string, name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'empty';
  if (trimmed.length > 40) return 'too long';
  // A clean product label has neither a descriptor tail nor an aside.
  if (/[(),;:]/.test(trimmed)) return 'contains a descriptor tail or aside';

  const hasCyrillic = CYRILLIC_LETTER.test(trimmed);
  const hasLatin = LATIN_LETTER.test(trimmed);

  if (CYRILLIC_LANGUAGES.has(language)) {
    if (!hasCyrillic) return 'not written in Cyrillic';
    if (hasLatin) return 'mixes Latin letters into a Cyrillic name';
  } else {
    if (hasCyrillic) return 'mixes Cyrillic letters into a Latin name';
    if (!hasLatin) return 'has no letters';
  }

  if (language !== 'en') {
    const lower = ` ${trimmed.toLowerCase()} `;
    for (const descriptor of ENGLISH_DESCRIPTORS) {
      if (lower.includes(` ${descriptor} `)) return `keeps the English descriptor "${descriptor}"`;
    }
  }

  return null;
}

/** The languages of one item that came back usable. */
function usableNames(raw: Record<string, string> | undefined): {
  names: Record<string, string>;
  problems: Array<[string, string]>;
} {
  const names: Record<string, string> = {};
  const problems: Array<[string, string]> = [];
  for (const language of LANGUAGES) {
    const value = raw?.[language]?.trim();
    if (!value) {
      problems.push([language, 'missing']);
      continue;
    }
    const problem = nameProblem(language, value);
    if (problem) problems.push([language, problem]);
    else names[language] = value;
  }
  return { names, problems };
}

// --------------- Build ---------------

/**
 * English grammatical number differs between the dictionary and the catalog
 * ("Peach" vs "Peaches, dried"), and letting that through would put a second
 * "Peaches" entry next to the dictionary's "Peach" — exactly the duplicate the
 * catalog exists to prevent. Both forms are tried on lookup.
 */
function numberVariants(normalized: string): string[] {
  const variants = [normalized];
  if (/(ch|sh|ss|x|z)es$/.test(normalized)) variants.push(normalized.slice(0, -2));
  else if (/ies$/.test(normalized)) variants.push(`${normalized.slice(0, -3)}y`);
  else if (/s$/.test(normalized) && normalized.length > 3) variants.push(normalized.slice(0, -1));
  else variants.push(`${normalized}s`, `${normalized}es`);
  return variants;
}

/** Every name the dictionary knows, normalized, mapped to its key. */
function buildDictionaryIndex(): Map<string, string> {
  const index = new Map<string, string>();
  for (const [key, names] of Object.entries(PRODUCT_NAME_TRANSLATIONS)) {
    for (const name of Object.values(names)) {
      const normalized = normalizeIngredientText(name);
      if (normalized && !index.has(normalized)) index.set(normalized, key);
    }
    const normalizedKey = normalizeIngredientText(key);
    if (normalizedKey && !index.has(normalizedKey)) index.set(normalizedKey, key);
  }
  return index;
}

/** The dictionary key for a catalog group label, allowing for plural drift. */
function resolveDictionaryKey(index: Map<string, string>, label: string): string | undefined {
  const candidates = [label, label.split(',')[0]];
  for (const candidate of candidates) {
    const normalized = normalizeIngredientText(candidate);
    if (!normalized) continue;
    for (const variant of numberVariants(normalized)) {
      const key = index.get(variant);
      if (key) return key;
    }
  }
  return undefined;
}

/** A stable, readable key for a catalog-derived food. */
function catalogKey(englishName: string): string {
  const slug = normalizeIngredientText(englishName).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `cat_${slug || 'unnamed'}`;
}

/**
 * Fold entries that turned out to name the same food.
 *
 * A group's raw label often hides a food the dictionary already has ("Seeds,
 * chia seeds" only becomes recognisable as `chiaseeds` once the model has
 * cleaned it to "Chia Seeds"), so the collision can only be seen after
 * translation. The dictionary entry wins — its names are human-authored — and
 * the catalog entry contributes its nutrition and its raw-label aliases.
 */
function mergeDuplicateEntries(
  entries: CatalogEntry[],
  dictionaryIndex: Map<string, string>,
): CatalogEntry[] {
  const byIdentity = new Map<string, CatalogEntry>();

  // Dictionary entries first, so they are always the surviving row.
  const ordered = [...entries].sort((a, b) => {
    if (a.source !== b.source) return a.source === 'dictionary' ? -1 : 1;
    return a.canonical_key.localeCompare(b.canonical_key);
  });

  for (const entry of ordered) {
    const dictionaryKey =
      entry.source === 'dictionary'
        ? entry.canonical_key
        : resolveDictionaryKey(dictionaryIndex, entry.name_en);
    const identity = dictionaryKey ?? normalizeIngredientText(entry.name_en);

    const existing = byIdentity.get(identity);
    if (!existing) {
      byIdentity.set(identity, entry);
      continue;
    }

    existing.kcal_per_100g ??= entry.kcal_per_100g;
    existing.protein_per_100g ??= entry.protein_per_100g;
    existing.fat_per_100g ??= entry.fat_per_100g;
    existing.carbs_per_100g ??= entry.carbs_per_100g;
    existing.category ??= entry.category;
    existing.popularity_rank = Math.min(existing.popularity_rank, entry.popularity_rank);

    // The absorbed entry's names stay searchable, so nothing becomes unfindable.
    for (const [language, aliases] of Object.entries(entry.search_i18n)) {
      existing.search_i18n[language] = buildSearchAliases([
        ...(existing.search_i18n[language]?.split('|') ?? []),
        ...aliases.split('|'),
      ]);
    }
    // Fill a language the surviving entry lacks rather than leave it English.
    for (const [language, name] of Object.entries(entry.name_i18n)) {
      existing.name_i18n[language] ??= name;
    }
  }

  return Array.from(byIdentity.values());
}

function searchIndexFor(names: Record<string, string>, extraEnglishAliases: string[]): Record<string, string> {
  const search: Record<string, string> = {};
  for (const [language, name] of Object.entries(names)) {
    const aliases = language === 'en' ? [name, ...extraEnglishAliases] : [name];
    const value = buildSearchAliases(aliases);
    if (value) search[language] = value;
  }
  return search;
}

/**
 * Translate only the languages a committed entry still lacks.
 *
 * A full rebuild would re-translate all ~1150 entries to repair a handful of
 * languages the model skipped, so the residue left by the build's own repair
 * round is closed with this pass instead. The entry's own clean English name is
 * the input — inclusion was already decided during the build, so this prompt
 * only translates and offers no way to drop the item, and names already in the
 * artifact are never overwritten. Safe to repeat.
 */
const FILL_PROMPT = `You translate clean food product names for a fridge inventory app.

Each input line is a product name in English followed by the language codes to translate it into.

Rules:
- Give the word a native speaker says in a shop, not a literal translation.
- Short and natural, capitalized like a product label.
- Each name entirely in its own ONE language: never an English word inside it. Russian and Ukrainian in Cyrillic only, every other language in Latin letters only.
- No commas, no parentheses, no semicolons.
- Translate every requested language. Never refuse an item.

Answer with JSON only: {"items":[{"id":<input id>,"names":{"<language code>":"…"}}]}`;

async function translateGapBatch(
  items: Array<{ id: number; name: string; languages: string[] }>,
): Promise<TranslatedItem[]> {
  const userPayload = items
    .map((item) => `${item.id}. ${item.name}   [languages: ${item.languages.join(', ')}]`)
    .join('\n');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: FILL_PROMPT },
        { role: 'user', content: userPayload },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }

  const body: any = await response.json();
  const usage = body.usage ?? {};
  tokensIn += usage.prompt_tokens ?? 0;
  tokensOut += usage.completion_tokens ?? 0;

  const parsed = JSON.parse(body.choices?.[0]?.message?.content ?? '{}');
  return Array.isArray(parsed.items) ? parsed.items : [];
}

async function fillGaps() {
  const artifact = JSON.parse(readFileSync(ARTIFACT_FILE, 'utf8')) as {
    languages: string[];
    generated_with: string;
    entries: CatalogEntry[];
  };

  const incomplete = artifact.entries.filter((entry) =>
    LANGUAGES.some((language) => !entry.name_i18n[language]?.trim()),
  );

  if (incomplete.length === 0) {
    console.log('Every entry already has all 15 languages. Nothing to do.');
    return;
  }

  console.log(`${incomplete.length} entries are missing a language:`);
  for (const entry of incomplete) {
    const missing = LANGUAGES.filter((language) => !entry.name_i18n[language]?.trim());
    console.log(`   ${entry.name_en.padEnd(34)} missing ${missing.join(', ')}`);
  }

  if (DRY_RUN) {
    console.log(`\nDry run: ${Math.ceil(incomplete.length / BATCH_SIZE)} ${MODEL} call(s). Nothing written.`);
    return;
  }

  let filled = 0;

  for (let i = 0; i < incomplete.length; i += BATCH_SIZE) {
    const batch = incomplete.slice(i, i + BATCH_SIZE);

    // Up to three rounds: a name the validator rejects is asked for again, and
    // anything still rejected keeps falling back to English for that language.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const requestItems = batch
        .map((entry, index) => ({
          id: index,
          name: entry.name_en,
          languages: LANGUAGES.filter((language) => !entry.name_i18n[language]?.trim()),
        }))
        .filter((item) => item.languages.length > 0);

      if (requestItems.length === 0) break;

      try {
        const translated = await translateGapBatch(requestItems);
        for (const item of translated) {
          const entry = batch[item.id];
          if (!entry) continue;
          for (const language of LANGUAGES) {
            if (entry.name_i18n[language]?.trim()) continue;
            const candidate = item.names?.[language]?.trim();
            if (!candidate) continue;
            const problem = nameProblem(language, candidate);
            if (problem) {
              console.warn(`   ${entry.name_en} [${language}] rejected: ${problem}`);
              continue;
            }
            entry.name_i18n[language] = candidate;
            const aliases = buildSearchAliases([candidate]);
            if (aliases) entry.search_i18n[language] = aliases;
            filled++;
          }
        }
      } catch (error: any) {
        console.warn(`   attempt ${attempt} failed: ${error.message}`);
        if (attempt === 3) throw error;
        await new Promise((r) => setTimeout(r, 3_000 * attempt));
      }
    }
  }

  writeFileSync(ARTIFACT_FILE, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');

  const stillMissing = artifact.entries.filter((entry) =>
    LANGUAGES.some((language) => !entry.name_i18n[language]?.trim()),
  );
  const pricing = PRICING[MODEL] ?? { in: 0.4, out: 1.6 };
  const cost = (tokensIn / 1e6) * pricing.in + (tokensOut / 1e6) * pricing.out;

  console.log(`\nFilled ${filled} missing names. ${stillMissing.length} entries still incomplete.`);
  for (const entry of stillMissing) {
    const missing = LANGUAGES.filter((language) => !entry.name_i18n[language]?.trim());
    console.log(`   ${entry.name_en.padEnd(34)} missing ${missing.join(', ')}`);
  }
  console.log(`   ${MODEL}: ${tokensIn} in / ${tokensOut} out ≈ $${cost.toFixed(3)}.`);
  console.log('\nReview the artifact, then load it with: npm run ingredients:load');
}

async function main() {
  if (process.argv.includes('--fill-gaps')) return fillGaps();

  console.log(`Building ingredient catalog${DRY_RUN ? ' (DRY RUN — no model calls)' : ''}…\n`);

  // ---- 1. Dictionary foods: already translated into all 15 languages ----
  const dictionaryIndex = buildDictionaryIndex();
  const entries = new Map<string, CatalogEntry>();

  for (const [key, names] of Object.entries(PRODUCT_NAME_TRANSLATIONS)) {
    const nameEn = names.en?.trim();
    if (!nameEn) continue;
    entries.set(key, {
      canonical_key: key,
      name_en: nameEn,
      name_i18n: { ...names },
      search_i18n: searchIndexFor(names, []),
      category: null,
      popularity_rank: DICTIONARY_RANK,
      kcal_per_100g: null,
      protein_per_100g: null,
      fat_per_100g: null,
      carbs_per_100g: null,
      source: 'dictionary',
    });
  }
  console.log(`1. Dictionary: ${entries.size} foods, 15/15 languages, no model cost.`);

  // ---- 2. Group the USDA rows ----
  const products = await fetchUsdaProducts();
  const groups = new Map<string, { label: string; rows: ProductRow[] }>();
  let ungrouped = 0;

  for (const row of products) {
    const label = groupLabel(row.name);
    if (!label) {
      ungrouped++;
      continue;
    }
    const key = normalizeIngredientText(label);
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { label, rows: [row] });
  }
  console.log(
    `2. Products: ${products.length} USDA rows → ${groups.size} canonical groups ` +
      `(${ungrouped} rows excluded as non-ingredients).`,
  );

  // ---- 3. Fold groups the dictionary already covers; collect the rest ----
  const gaps: Array<{ key: string; label: string; example: string; rows: ProductRow[] }> = [];
  let folded = 0;

  for (const [normalizedLabel, group] of groups) {
    const representative = pickRepresentative(group.rows);
    const dictionaryKey = resolveDictionaryKey(dictionaryIndex, group.label);

    if (dictionaryKey && entries.has(dictionaryKey)) {
      const entry = entries.get(dictionaryKey)!;
      if (entry.kcal_per_100g == null) {
        entry.kcal_per_100g = representative.kcal_per_100g;
        entry.protein_per_100g = representative.protein_per_100g;
        entry.fat_per_100g = representative.fat_per_100g;
        entry.carbs_per_100g = representative.carbs_per_100g;
      }
      entry.category ??= representative.category;
      folded++;
      continue;
    }

    gaps.push({
      key: normalizedLabel,
      label: group.label,
      example: representative.name,
      rows: group.rows,
    });
  }
  console.log(
    `3. ${folded} groups fold into dictionary foods; ${gaps.length} need names generated.`,
  );

  if (DRY_RUN) {
    console.log('\nSample of groups that would be sent to the model:');
    for (const gap of gaps.slice(0, 40)) {
      console.log(`   ${gap.label.padEnd(38)} ← ${gap.example.slice(0, 70)}`);
    }
    const batches = Math.ceil(Math.min(gaps.length, TRANSLATE_LIMIT) / BATCH_SIZE);
    console.log(
      `\nDry run: ${gaps.length} groups × 15 languages, ${batches} ${MODEL} calls of ${BATCH_SIZE}. ` +
        'Nothing written.',
    );
    return;
  }

  // ---- 4. Generate clean names for the gaps ----
  const todo = gaps.slice(0, TRANSLATE_LIMIT === Infinity ? gaps.length : TRANSLATE_LIMIT);
  let dropped = 0;
  const gapReport: Array<{ name: string; missing: string[] }> = [];

  /** One model round over a set of gaps, returning the usable names per gap. */
  const runRound = async (
    round: Array<{ label: string; example: string }>,
  ): Promise<Map<number, TranslatedItem>> => {
    const requestItems = round.map((gap, index) => ({
      id: index,
      label: gap.label,
      example: gap.example,
    }));

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const translated = await translateBatch(requestItems);
        return new Map(translated.filter((item) => round[item.id]).map((item) => [item.id, item]));
      } catch (error: any) {
        console.warn(`   attempt ${attempt} failed: ${error.message}`);
        if (attempt === 3) throw error;
        await new Promise((r) => setTimeout(r, 3_000 * attempt));
      }
    }
    return new Map();
  };

  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const batch = todo.slice(i, i + BATCH_SIZE);
    const translated = await runRound(batch);

    // Anything that came back mixed-language or descriptor-laden is asked for
    // again; only after a second refusal is that language left to fall back to
    // English, and it is reported item by item at the end.
    const resolved = new Map<number, { names: Record<string, string>; problems: Array<[string, string]> }>();
    const retryIndexes: number[] = [];

    for (const [index, item] of translated) {
      if (item.drop) {
        dropped++;
        continue;
      }
      const result = usableNames(item.names);
      resolved.set(index, result);
      if (result.problems.length > 0) retryIndexes.push(index);
    }

    if (retryIndexes.length > 0) {
      const retryBatch = retryIndexes.map((index) => batch[index]);
      const retried = await runRound(retryBatch);
      retryIndexes.forEach((originalIndex, retryIndex) => {
        const item = retried.get(retryIndex);
        if (!item || item.drop) return;
        const second = usableNames(item.names);
        const first = resolved.get(originalIndex)!;
        // Keep whichever attempt produced a usable name for each language.
        resolved.set(originalIndex, {
          names: { ...second.names, ...first.names },
          problems: second.problems.filter(([language]) => !first.names[language]),
        });
      });
    }

    for (const [index, result] of resolved) {
      const gap = batch[index];
      if (!result.names.en) continue;

      const representative = pickRepresentative(gap.rows);
      const key = catalogKey(result.names.en);
      if (entries.has(key)) continue;

      const missing = LANGUAGES.filter((language) => !result.names[language]);
      if (missing.length > 0) gapReport.push({ name: result.names.en, missing });

      entries.set(key, {
        canonical_key: key,
        name_en: result.names.en,
        name_i18n: result.names,
        // The raw group label stays searchable in English so someone who knows
        // the catalog wording still lands on the clean entry.
        search_i18n: searchIndexFor(result.names, [gap.label]),
        category: representative.category,
        popularity_rank: CATALOG_RANK,
        kcal_per_100g: representative.kcal_per_100g,
        protein_per_100g: representative.protein_per_100g,
        fat_per_100g: representative.fat_per_100g,
        carbs_per_100g: representative.carbs_per_100g,
        source: 'catalog',
      });
    }

    console.log(
      `   ${Math.min(i + BATCH_SIZE, todo.length)}/${todo.length} groups translated ` +
        `(${entries.size} entries, ${retryIndexes.length} needed a repair round)`,
    );
  }

  // ---- 5. Write the artifact ----
  const beforeMerge = entries.size;
  const list = mergeDuplicateEntries(Array.from(entries.values()), dictionaryIndex).sort((a, b) =>
    a.canonical_key.localeCompare(b.canonical_key),
  );
  console.log(`\n   ${beforeMerge - list.length} entries folded into a food already present.`);

  mkdirSync(dirname(ARTIFACT_FILE), { recursive: true });
  writeFileSync(
    ARTIFACT_FILE,
    `${JSON.stringify({ languages: LANGUAGES, generated_with: MODEL, entries: list }, null, 2)}\n`,
    'utf8',
  );

  const complete = list.filter(
    (entry) => LANGUAGES.every((language) => entry.name_i18n[language]),
  ).length;
  const pricing = PRICING[MODEL] ?? { in: 0.4, out: 1.6 };
  const cost = (tokensIn / 1e6) * pricing.in + (tokensOut / 1e6) * pricing.out;

  console.log(`\n4. Wrote ${list.length} entries to ${ARTIFACT_FILE}`);
  console.log(`   ${complete}/${list.length} have names in all 15 languages.`);
  console.log(`   ${dropped} groups dropped as non-ingredients.`);
  console.log(`   ${MODEL}: ${tokensIn} in / ${tokensOut} out ≈ $${cost.toFixed(3)}.`);

  if (gapReport.length > 0) {
    console.log(`\n   ${gapReport.length} entries fall back to English for some language:`);
    for (const gap of gapReport) {
      console.log(`     ${gap.name} — missing ${gap.missing.join(', ')}`);
    }
  }

  console.log('\nReview the artifact, then load it with: npm run ingredients:load');
}

main().catch((error) => {
  console.error('Build failed:', error);
  process.exit(1);
});
