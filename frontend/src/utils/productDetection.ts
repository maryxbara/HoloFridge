/**
 * Product Detection Engine
 *
 * Auto-builds comprehensive product maps from:
 *   1. All locale files (645 product keys × 15 languages = ~9700 name→key mappings)
 *   2. PRODUCT_SUGGESTIONS catalog (474 entries with categories, locations, synonyms)
 *
 * Replaces manual PRODUCT_TYPE_KEYWORDS with scalable auto-detection that covers
 * every product in every supported language automatically.
 *
 * Detection cascade:
 *   exact match → phrase match → quantity-stripped → word-level → prefix/stem →
 *   category patterns → unknown
 */

import * as en from '../i18n/locales/en.json';
import * as ua from '../i18n/locales/ua.json';
import * as ro from '../i18n/locales/ro.json';
import * as pl from '../i18n/locales/pl.json';
import * as de from '../i18n/locales/de.json';
import * as es from '../i18n/locales/es.json';
import * as it from '../i18n/locales/it.json';
import * as fr from '../i18n/locales/fr.json';
import * as ru from '../i18n/locales/ru.json';
import * as lt from '../i18n/locales/lt.json';
import * as nl from '../i18n/locales/nl.json';
import * as sv from '../i18n/locales/sv.json';
import * as da from '../i18n/locales/da.json';
import * as fi from '../i18n/locales/fi.json';
import * as pt from '../i18n/locales/pt.json';
import { PRODUCT_SUGGESTIONS } from '../data/manualAddSuggestions';
import { PRODUCT_KEYWORD_ALIASES } from '../data/productKeywordAliases';
import { INVENTORY_CATEGORIES } from '../config/constants';

const ALL_LOCALES: Record<string, any>[] = [
  en, ua, ro, pl, de, es, it, fr, ru, lt, nl, sv, da, fi, pt,
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DetectionResult {
  productKey: string | null;
  englishName: string | null;
  category: string;
  location: string;
  confidence: 'exact' | 'alias' | 'partial' | 'category' | 'none';
}

/**
 * Dictionary keys that describe how a product is kept, not what it is.
 *
 * They exist as entries ("Frozen", "Canned") so a bare dictated word still lands
 * on a shelf, but inside a longer name they are qualifiers: "Frozen Mango" is
 * mango, and resolving it to `frozen` renamed every frozen product in the list
 * to "Frozen" and put a mango, a spinach and a chicken under one key.
 */
const STORAGE_QUALIFIER_KEYS = new Set(['frozen', 'canned']);

export function isStorageQualifierKey(key: string | null | undefined): boolean {
  return !!key && STORAGE_QUALIFIER_KEYS.has(key);
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

class ProductDetectionEngine {
  private nameToKey: Map<string, string>;
  private keyToCategory: Map<string, string>;
  private keyToLocation: Map<string, string>;
  private enProducts: Record<string, string>;

  // 4-char prefix → list of full (single-word) known names for fast stem matching
  private prefixIndex: Map<string, string[]>;

  // lowercased name → words of its canonical English name (variant matching)
  private wordsCache: Map<string, string[]>;

  // lowercased name → resolved product key
  private keyCache: Map<string, string | null>;

  constructor() {
    this.nameToKey = new Map();
    this.keyToCategory = new Map();
    this.keyToLocation = new Map();
    this.enProducts = {};
    this.prefixIndex = new Map();
    this.wordsCache = new Map();
    this.keyCache = new Map();
    this.build();
  }

  // -----------------------------------------------------------------------
  // Build
  // -----------------------------------------------------------------------

  private build() {
    this.enProducts = (en as any).products || {};

    // 1. Index every locale translation → product key (broad base coverage)
    for (const locale of ALL_LOCALES) {
      const products = (locale as any).products;
      if (!products || typeof products !== 'object') continue;
      for (const [key, value] of Object.entries(products)) {
        if (typeof value === 'string' && value) {
          this.nameToKey.set(value.toLowerCase().trim(), key);
        }
      }
    }

    // 2. Product keys themselves as names ("chicken" → "chicken")
    for (const key of Object.keys(this.enProducts)) {
      if (!this.nameToKey.has(key)) {
        this.nameToKey.set(key, key);
      }
    }

    // 3. PRODUCT_SUGGESTIONS: category, location, synonyms
    //    Process sorted by popularityRank DESC (least popular first) so more
    //    popular products OVERRIDE when two share a translated name (e.g. both
    //    "cheese" and "quark" translate to "Сир" in Ukrainian — cheese wins).
    const sortedSuggestions = [...PRODUCT_SUGGESTIONS].sort(
      (a, b) => b.popularityRank - a.popularityRank,
    );
    for (const product of sortedSuggestions) {
      const key = product.nameKey.replace('products.', '');
      this.keyToCategory.set(key, product.defaultCategory);
      this.keyToLocation.set(key, product.defaultLocation);

      // Re-stamp ALL locale translations for this catalog product so it wins
      // over any non-catalog product that shares the same translated value.
      for (const locale of ALL_LOCALES) {
        const products = (locale as any).products;
        if (!products || typeof products !== 'object') continue;
        const val = products[key];
        if (typeof val === 'string' && val) {
          this.nameToKey.set(val.toLowerCase().trim(), key);
        }
      }

      this.nameToKey.set(product.defaultName.toLowerCase().trim(), key);

      if (product.synonyms) {
        for (const syn of product.synonyms) {
          this.nameToKey.set(syn.toLowerCase().trim(), key);
        }
      }
    }

    // 4. Curated keyword aliases: morphological variants (singular/plural/adjective)
    //    across all languages that the locale files don't cover on their own
    //    (e.g. "груша"→pears while locale stores "груші", "курячі"→chicken while
    //    locale stores "курка"). Only fill gaps so authoritative locale/catalog
    //    mappings always win, and only for keys we can actually resolve.
    for (const [alias, key] of Object.entries(PRODUCT_KEYWORD_ALIASES)) {
      const name = alias.toLowerCase().trim();
      if (this.nameToKey.has(name)) continue;
      if (!this.enProducts[key] && !this.keyToCategory.has(key)) continue;
      this.nameToKey.set(name, key);
    }

    // 5. Infer categories for locale keys not present in catalog
    this.inferMissingCategories();

    // 6. Build prefix index for stem-level matching
    this.buildPrefixIndex();
  }

  /**
   * For en.json keys not in PRODUCT_SUGGESTIONS, infer category from:
   *   a) substring match with a catalog product (e.g. "chickenbreast" → "chicken")
   *   b) English-name pattern matching
   *   c) substring match with a key inferred in this same pass
   */
  private inferMissingCategories() {
    const uncategorized: string[] = [];
    for (const key of Object.keys(this.enProducts)) {
      if (!this.keyToCategory.has(key)) uncategorized.push(key);
    }

    // Only the catalog states where a product belongs; every key filled in below
    // is a guess, so a guess is the last thing consulted rather than the first.
    // Reading one as if the catalog had said it made the answer depend on the
    // order the locale file lists its keys: "bellpepper" was filed off the bare
    // "pepper", which the patterns read as the spice in "salt and pepper", and
    // that put the vegetable on the spice shelf — close enough to ground pepper
    // that a recipe asking for one was answered by a bell pepper from the drawer.
    const declared = new Map(this.keyToCategory);

    for (const key of uncategorized) {
      const fromCatalog = this.longestContainedKey(key, declared);
      if (fromCatalog) {
        this.applyInferredCategory(key, fromCatalog);
        continue;
      }

      const named = inferCategoryFromName(
        (this.enProducts[key] || key).toLowerCase(),
      );
      if (named.category !== INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS) {
        this.keyToCategory.set(key, named.category);
        this.keyToLocation.set(key, named.location);
        continue;
      }

      // Nothing in the name to go on ("Peppers"): a neighbouring guess beats no
      // answer at all, which is what `ready_meals_leftovers` means here.
      const fromGuess = this.longestContainedKey(key, this.keyToCategory);
      if (fromGuess) {
        this.applyInferredCategory(key, fromGuess);
        continue;
      }

      this.keyToCategory.set(key, named.category);
      this.keyToLocation.set(key, named.location);
    }
  }

  /** The longest key in `known` that `key` contains, if any. */
  private longestContainedKey(key: string, known: Map<string, string>): string | null {
    let best: string | null = null;
    for (const other of known.keys()) {
      if (other !== key && key.includes(other) && other.length > (best?.length || 0)) {
        best = other;
      }
    }
    return best;
  }

  private applyInferredCategory(key: string, from: string) {
    this.keyToCategory.set(key, this.keyToCategory.get(from)!);
    this.keyToLocation.set(key, this.keyToLocation.get(from) || 'fridge');
  }

  private buildPrefixIndex() {
    for (const [name, key] of this.nameToKey) {
      if (name.includes(' ') || name.length < 4) continue;
      // An inflected qualifier ("šaldytų", "mrożona", "pakaste-") must not
      // stem-match the bare "frozen" entry: the word-level pass already sets
      // qualifiers aside, and the stem pass has to do the same or every frozen
      // product in LT/PL/NL/SV/FI still comes back as "Frozen".
      if (isStorageQualifierKey(key)) continue;
      const prefix = name.substring(0, 4);
      let bucket = this.prefixIndex.get(prefix);
      if (!bucket) {
        bucket = [];
        this.prefixIndex.set(prefix, bucket);
      }
      bucket.push(name);
    }
  }

  // -----------------------------------------------------------------------
  // Detection
  // -----------------------------------------------------------------------

  detect(input: string): DetectionResult {
    if (!input || !input.trim()) {
      return none();
    }

    const norm = input.toLowerCase().trim();

    // 1. Exact match (covers all locale translations, keys, defaultNames, synonyms)
    const exactKey = this.nameToKey.get(norm);
    if (exactKey) return this.hit(exactKey, 'exact');

    const words = norm.split(/\s+/).filter(w => w.length > 0);

    // 2. Phrase-level: try sub-phrases longest-first
    if (words.length > 1) {
      for (let len = words.length - 1; len >= 2; len--) {
        for (let i = 0; i <= words.length - len; i++) {
          const phrase = words.slice(i, i + len).join(' ');
          const k = this.nameToKey.get(phrase);
          if (k) return this.hit(k, 'partial');
        }
      }
    }

    // 3. Strip quantities / package info and retry full string
    const stripped = stripQuantities(norm);
    if (stripped && stripped !== norm) {
      const k = this.nameToKey.get(stripped);
      if (k) return this.hit(k, 'partial');
    }

    // 4. Word-by-word: each word individually, prefer longest matching word.
    //    A storage qualifier ("frozen") only counts when no product word does.
    const wordHits: Array<{ key: string; len: number }> = [];
    const qualifierHits: Array<{ key: string; len: number }> = [];
    const wordsToTry = stripped ? stripped.split(/\s+/) : words;
    const productWords: string[] = [];
    for (const w of wordsToTry) {
      if (w.length < 2) continue;
      const k = this.nameToKey.get(w);
      if (k && isStorageQualifierKey(k)) {
        qualifierHits.push({ key: k, len: w.length });
        continue;
      }
      productWords.push(w);
      if (k) wordHits.push({ key: k, len: w.length });
    }
    if (wordHits.length > 0) {
      wordHits.sort((a, b) => b.len - a.len);
      return this.hit(wordHits[0].key, 'partial');
    }

    // 5. Prefix / stem matching (catches morphological variations)
    const stemKey = this.tryPrefixMatch(productWords);
    if (stemKey) return this.hit(stemKey, 'partial');

    // Nothing but the qualifier was recognised: it still says which shelf.
    if (qualifierHits.length > 0) return this.hit(qualifierHits[0].key, 'partial');

    // 6. Multilingual category-keyword fallback
    const catResult = classifyByPatterns(norm);
    if (catResult) {
      return {
        productKey: null,
        englishName: null,
        category: catResult.category,
        location: catResult.location,
        confidence: 'category',
      };
    }

    return none();
  }

  private tryPrefixMatch(inputWords: string[]): string | null {
    for (const word of inputWords) {
      if (word.length < 4) continue;
      const prefix = word.substring(0, 4);
      const candidates = this.prefixIndex.get(prefix);
      if (!candidates) continue;

      for (const candidate of candidates) {
        const shorter = word.length <= candidate.length ? word : candidate;
        const longer = word.length <= candidate.length ? candidate : word;

        // Exact prefix: "banana" matches "bananas"
        if (shorter.length >= 4 && longer.startsWith(shorter)) {
          return this.nameToKey.get(candidate)!;
        }

        // Shared-prefix for morphological variants (inflected languages like LT/PL/RO/DE):
        // "jautiena" (nominative) ↔ "jautienos" (genitive) share "jautien" (7 of 8/9 chars)
        const commonLen = commonPrefixLength(word, candidate);
        const lenRatio = shorter.length / longer.length;
        if (commonLen >= 5 && commonLen >= shorter.length * 0.7 && lenRatio >= 0.65) {
          return this.nameToKey.get(candidate)!;
        }
      }
    }
    return null;
  }

  private hit(
    productKey: string,
    confidence: 'exact' | 'alias' | 'partial',
  ): DetectionResult {
    return {
      productKey,
      englishName: this.enProducts[productKey] || null,
      category:
        this.keyToCategory.get(productKey) ||
        INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
      location: this.keyToLocation.get(productKey) || 'fridge',
      confidence,
    };
  }

  // -----------------------------------------------------------------------
  // Enrichment (for recipe search)
  // -----------------------------------------------------------------------

  enrichForRecipeSearch(names: string[]): string[] {
    const result = new Set<string>();

    for (const raw of names) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      result.add(trimmed);

      const det = this.detect(trimmed);
      if (det.productKey) {
        result.add(det.productKey);
        if (det.englishName) result.add(det.englishName);
      }
    }

    return [...result];
  }

  // -----------------------------------------------------------------------
  // Public helpers
  // -----------------------------------------------------------------------

  getProductKey(name: string): string | null {
    // Availability matching resolves the same handful of names thousands of
    // times per render pass, and detection is deterministic — cache it.
    const norm = name.toLowerCase().trim();
    const cached = this.keyCache.get(norm);
    if (cached !== undefined) return cached;
    const key = this.detect(norm).productKey;
    this.keyCache.set(norm, key);
    return key;
  }

  getEnglishName(key: string): string | null {
    return this.enProducts[key] || null;
  }

  getCategory(name: string): { category: string; location: string } {
    const r = this.detect(name);
    return { category: r.category, location: r.location };
  }

  isSameProduct(name1: string, name2: string): boolean {
    if (!name1 || !name2) return false;
    const a = name1.toLowerCase().trim();
    const b = name2.toLowerCase().trim();
    if (a === b) return true;

    // One name may be the other qualified ("salt" → "sea salt") or inflected
    // ("egg" → "eggs"), but a bare substring is not enough — that would pair
    // "ice" with "juice" and "water" with "watermelon". The minimum length
    // ratio additionally keeps a generic name off a specific one:
    // e.g. "сок" (juice) must NOT match "лимонный сок" (lemon juice),
    //      "масло" (butter) must NOT match "оливковое масло" (olive oil).
    // Spelling alone cannot settle it either: "bell pepper" is the bare "pepper"
    // with a word in front of it, and reading that as the qualified form of the
    // spice puts a vegetable where a pinch of ground pepper was asked for.
    const shorter = a.length <= b.length ? a : b;
    const longer  = a.length <= b.length ? b : a;
    if (
      shorter.length / longer.length >= 0.5 &&
      isQualifiedOrInflected(longer, shorter) &&
      this.sharesShelf(name1, name2)
    ) {
      return true;
    }

    const k1 = this.getProductKey(name1);
    const k2 = this.getProductKey(name2);
    return !!(k1 && k2 && k1 === k2);
  }

  /**
   * Same product, or one is a more specific variant of the other
   * ("Chicken" ↔ "Chicken breast", "Oil" ↔ "Olive oil", "Tomatoes" ↔ "Cherry tomatoes").
   *
   * Both names are resolved to their canonical English name first, so this works
   * across languages, and compared word by word rather than as raw substrings so
   * names that merely share letters ("Ice"/"Juice", "Ham"/"Hamburger") stay apart.
   */
  isSameOrVariantProduct(name1: string, name2: string): boolean {
    if (!name1 || !name2) return false;
    if (this.isSameProduct(name1, name2)) return true;

    const w1 = this.canonicalWords(name1);
    const w2 = this.canonicalWords(name2);
    if (w1.length === 0 || w2.length === 0) return false;

    // The very same canonical words are the very same product, even when the two
    // names resolved to different catalog keys. The catalog holds a singular and
    // a plural entry for some products ("bellpepper" / "bellpeppers"), so which
    // key a name lands on depends on the language it was typed in: a member's
    // "Paprikos" and a recipe's "Bell Pepper" both reduce to ["bell", "pepper"]
    // but carry different keys, and the rule below would read them as rivals.
    if (w1.length === w2.length) {
      return [...w1].sort().join(' ') === [...w2].sort().join(' ');
    }

    const [shorter, longer] = w1.length < w2.length ? [w1, w2] : [w2, w1];
    if (!shorter.every((w) => longer.includes(w))) return false;

    return this.sharesShelf(name1, name2);
  }

  /**
   * Sharing a word does not make two products interchangeable: "Olive oil" is
   * pressed from olives but is filed under oils, not under jars, and "Rice
   * vinegar" is not the rice it was brewed from. A recipe calling for one must
   * not read as covered by the other — nor, worse, deduct it when cooking.
   * Products that stay on the same shelf are still variants of each other
   * ("Chicken" / "Chicken breast", "Oil" / "Olive oil"), and a name the catalog
   * cannot place keeps the looser reading it has always had.
   */
  private sharesShelf(name1: string, name2: string): boolean {
    const c1 = this.catalogCategory(name1);
    const c2 = this.catalogCategory(name2);
    return !c1 || !c2 || c1 === c2;
  }

  /**
   * The shelf the catalog files a name on, or null when it cannot place it —
   * `ready_meals_leftovers` is detection's "no idea" answer rather than an
   * actual shelf, so it must never be read as one product differing from another.
   */
  private catalogCategory(name: string): string | null {
    const key = this.getProductKey(name);
    if (!key) return null;
    const category = this.keyToCategory.get(key);
    if (!category || category === INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS) return null;
    return category;
  }

  /**
   * Words of the canonical English name, singularized so that catalog entries
   * which differ only in number still line up ("Tomato" vs "Roma tomatoes").
   * Cached — this runs per ingredient × per stock item.
   */
  private canonicalWords(name: string): string[] {
    const norm = name.toLowerCase().trim();
    const cached = this.wordsCache.get(norm);
    if (cached) return cached;

    const key = this.getProductKey(norm);
    const english = key ? this.enProducts[key] : null;
    const words = (english || norm)
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3)
      .map(singularize);
    this.wordsCache.set(norm, words);
    return words;
  }

  getNameToKeyMap(): Map<string, string> {
    return this.nameToKey;
  }
}

// ---------------------------------------------------------------------------
// Helpers (stateless)
// ---------------------------------------------------------------------------

const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

/** True when `word` appears in `text` on its own, not buried inside another word. */
function containsWord(text: string, word: string): boolean {
  for (let from = 0; ; ) {
    const idx = text.indexOf(word, from);
    if (idx < 0) return false;
    const before = idx > 0 ? text[idx - 1] : '';
    const afterIdx = idx + word.length;
    const after = afterIdx < text.length ? text[afterIdx] : '';
    if (!WORD_CHAR_RE.test(before) && !WORD_CHAR_RE.test(after)) return true;
    from = idx + 1;
  }
}

/**
 * True when `longer` is `shorter` qualified by another word ("sea salt" for
 * "salt") or a grammatical form of it ("eggs" for "egg"). Names that merely
 * share letters ("juice"/"ice", "watermelon"/"water") are not related.
 */
function isQualifiedOrInflected(longer: string, shorter: string): boolean {
  if (containsWord(longer, shorter)) return true;
  return longer.startsWith(shorter) && longer.length - shorter.length <= 2;
}

/** English plural → singular. Only ever applied to canonical English names. */
function singularize(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && /(?:s|x|z|ch|sh|o)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i++;
  return i;
}

const QTY_RE =
  /\d+\s*(%|г|кг|мл|л|шт|g|kg|ml|l|oz|lb|pcs|szt|vnt|buc)\b|\d+[.,]\d+|\b(no\.|nr\.|#)\s*\d+/gi;

function stripQuantities(s: string): string {
  return s.replace(QTY_RE, '').replace(/\s{2,}/g, ' ').trim();
}

function none(): DetectionResult {
  return {
    productKey: null,
    englishName: null,
    category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
    location: 'fridge',
    confidence: 'none',
  };
}

// ---------------------------------------------------------------------------
// Category inference from English product name
// ---------------------------------------------------------------------------

function inferCategoryFromName(name: string): {
  category: string;
  location: string;
} {
  if (
    /milk|cheese|yogurt|yoghurt|butter|cream|egg|curd|kefir|ricotta|mozzarella|cheddar|parmesan|brie|feta|camembert|gouda|mascarpone|burrata|halloumi|paneer|quark|skyr|gruyere|emmental|pecorino|provolone|manchego|gorgonzola|buttermilk/.test(
      name,
    )
  )
    return { category: INVENTORY_CATEGORIES.DAIRY_EGGS, location: 'fridge' };

  if (
    /chicken|beef|pork|lamb|fish|salmon|tuna|shrimp|prawn|meat|steak|bacon|sausage|ham|turkey|duck|veal|rabbit|venison|goose|crab|lobster|mussels|oyster|squid|calamari|octopus|scallop|clam|herring|mackerel|sardine|trout|tilapia|halibut|haddock|swordfish|cod\b|anchov|salami|pepperoni|prosciutto|chorizo|pastrami|pancetta|guanciale|bresaola|mortadella|filet|fillet|tenderloin|sirloin|ribeye|rib\s*eye|drumstick|brisket|cutlet|meatball|ground\s*beef|minced/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
      location: 'fridge',
    };

  if (/tofu|tempeh|chickpea|lentil|\bbeans?\b|hummus|tahini/.test(name))
    return {
      category: INVENTORY_CATEGORIES.LEGUMES_BEANS,
      location: 'pantry',
    };

  if (
    /tomato|onion|potato|carrot|lettuce|spinach|broccoli|bell.?pepper|sweet.?pepper|capsicum|cucumber|celery|cabbage|corn\b|mushroom|eggplant|aubergine|zucchini|courgette|kale|radish|beet|peas?\b|asparagus|artichoke|leek|cauliflower|brussels|pumpkin|squash|bok.?choy|arugula|watercress|endive|kohlrabi|parsnip|rutabaga|shallot|turnip|sweet.?potato/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
      location: 'fridge',
    };

  if (
    /apple|banana|orange|lemon|lime|grape|berry|strawberr|blueberr|raspberr|blackberr|mango|avocado|peach|cherry|watermelon|pineapple|kiwi|pear\b|plum|fig\b|apricot|nectarine|melon|papaya|passion|dragon|pomegranate|grapefruit|tangerine|cranberr|gooseberr|currant|lychee|rambutan|star.?fruit|guava|persimmon|quince|date\b|prune|raisin|coconut/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
      location: 'fridge',
    };

  if (
    /bread|baguette|croissant|bagel|pita|naan|brioche|pretzel|tortilla|ciabatta|focaccia|sourdough|cracker|breadcrumb/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.GRAINS_BAKERY,
      location: 'fridge',
    };

  if (
    /pasta|spaghetti|macaroni|penne|rice\b|quinoa|oat|cereal|couscous|bulgur|barley|buckwheat|millet|polenta|farro|amaranth|noodle|udon|soba|fusilli|rigatoni|farfalle|orzo|gnocchi|ravioli|tortellini|lasagna.?sheet|granola/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.GRAINS_PASTA,
      location: 'pantry',
    };

  if (
    /flour|sugar|baking|yeast|cornstarch|gelatine|gelatin|cocoa\b|vanilla.?extract|almond.?extract|food.?color|sprinkles|agar|molasses|agave|stevia|powdered.?sugar|brown.?sugar/.test(
      name,
    )
  )
    return { category: INVENTORY_CATEGORIES.BAKING, location: 'pantry' };

  if (
    /\boil\b|olive|sunflower|canola|sesame|vinegar|balsamic|sauce|ketchup|mustard|mayo|salsa|soy\b|teriyaki|hoisin|oyster.?sauce|fish.?sauce|worcestershire|sriracha|tabasco|sambal|harissa|gochujang|aioli|tzatziki|guacamole|pesto|bbq|dressing/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
      location: 'pantry',
    };

  if (
    /salt\b|pepper\b|spice|seasoning|herb|basil|parsley|oregano|thyme|rosemary|cinnamon|ginger|turmeric|paprika|cumin|coriander|cilantro|dill\b|mint\b|chili|jalape|nutmeg|clove|cardamom|fennel|anise|chive|tarragon|sage\b|lemongrass|cayenne/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.SPICES_SEASONINGS,
      location: 'pantry',
    };

  if (/canned|pickle|olive\b|caper|kimchi|sauerkraut|miso/.test(name))
    return {
      category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
      location: 'pantry',
    };

  if (
    /chocolate|candy|sweet|chip|crisp|cookie|biscuit|cake\b|donut|doughnut|muffin|brownie|cheesecake|tiramisu|pudding|custard|mousse|panna.?cotta|crepe|waffle|pancake|pie\b|tart\b|eclair|macaron|cannoli|baklava|gelato|marshmallow|caramel|toffee|fudge|gummy|licorice|popcorn|ice.?cream|popsicle|lollipop|trail.?mix|protein.?bar/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.SWEETS_SNACKS,
      location: 'fridge',
    };

  if (
    /nut\b|nuts\b|almond|peanut|cashew|walnut|pecan|hazelnut|macadamia|pistachio|brazil.?nut|pine.?nut|seed|sunflower.?seed|pumpkin.?seed|chia|flax|sesame.?seed|hemp|poppy.?seed/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.SWEETS_SNACKS,
      location: 'pantry',
    };

  if (
    /coffee|tea\b|water\b|juice|soda|cola\b|lemonade|smoothie|energy|espresso|matcha|hot.?chocolate|chamomile/.test(
      name,
    )
  )
    return { category: INVENTORY_CATEGORIES.DRINKS, location: 'pantry' };

  if (/frozen/.test(name))
    return {
      category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
      location: 'freezer',
    };

  if (
    /pizza|burger|sandwich|hot.?dog|fries|soup|stew|curry|sushi|ramen|lasagna|casserole|leftover|meal|taco|burrito|quesadilla|nacho|enchilada|falafel|shawarma|kebab|spring.?roll|dumpling|dim.?sum|fried.?rice|stir.?fry|pad.?thai|pho\b|biryani|samosa|paella|risotto|bolognese|carbonara|alfredo|meatloaf|roast\b|rotisserie|fried.?chicken|nugget|fish.?stick|onion.?ring|mashed|baked.?potato|coleslaw|salad/.test(
      name,
    )
  )
    return {
      category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
      location: 'fridge',
    };

  if (/dried|prune|raisin|date\b/.test(name))
    return {
      category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
      location: 'pantry',
    };

  return {
    category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
    location: 'fridge',
  };
}

// ---------------------------------------------------------------------------
// Multilingual category pattern fallback
// ---------------------------------------------------------------------------

interface CategoryPattern {
  pattern: RegExp;
  category: string;
  location: string;
}

const CATEGORY_PATTERNS: CategoryPattern[] = [
  // ── Meat & Fish — checked FIRST: highly specific terms, prevents meat→vegetable errors ──
  {
    pattern:
      /chicken|beef|pork|lamb|fish|salmon|tuna|shrimp|prawn|\bmeat\b|steak|bacon|sausage|\bham\b|turkey|duck|veal|rabbit|venison|crab|lobster|mussel|oyster|squid|calamari|octopus|scallop|herring|mackerel|sardine|trout|tilapia|halibut|haddock|swordfish|\bcod\b|anchov|salami|pepperoni|prosciutto|chorizo|pastrami|pancetta|bresaola|mortadella|filet|fillet|tenderloin|sirloin|ribeye|drumstick|brisket|cutlet|meatball|ground\s*beef|minced|курка|курятин|яловичин|свинин|баранин|риба|лосось|тунець|креветк|м'ясо|стейк|бекон|ковбас|шинка|індичк|мясо|говядин|курица|рыба|колбас|ветчина|фарш|сосиск|морепродукт|mięso|wołowin|wieprzow|kurczak|ryba|kiełbas|szynka|łosoś|fleisch|rindfleisch|schweinefleisch|hähnchen|hühnchen|fisch|lachs|wurst|schinken|carne|pollo|cerdo|cordero|pescado|salmón|atún|jamón|manzo|maiale|agnello|pesce|salmone|tonno|prosciutto|viande|boeuf|porc|agneau|poulet|poisson|saumon|thon|jambon|pui\b|pește|somon|șuncă|cârnați|vištiena|jautiena|kiauliena|žuvis|lašiša|kumpis|dešra|stek\b|friptură|bistecca|filete\b|kepsnys/,
    category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
    location: 'fridge',
  },
  // ── Chocolate/Candy brands — MUST be before Dairy ("milka" contains "milk") ──
  {
    pattern:
      /\b(?:milka|cadbury|lindt|ferrero|kinder|ritter\s*sport|toblerone|hershey|ghirardelli|godiva|côte\s*d'or|suchard|roshen|рошен|haribo|m&m|skittles|snickers|twix|kitkat|bounty|mars\b|oreo|nutella|nestle|nestlé)\b/,
    category: INVENTORY_CATEGORIES.SWEETS_SNACKS,
    location: 'fridge',
  },
  // ── Dairy & Eggs — checked early: very specific terms ──
  {
    pattern:
      /\bmilk\b|cheese|yogurt|yoghurt|butter|\bcream\b|\beggs?\b|\bcurd\b|kefir|ricotta|mozzarella|cheddar|parmesan|brie\b|feta\b|camembert|gouda|mascarpone|burrata|halloumi|paneer|quark|skyr|gruyere|emmental|whey|havarti|stilton|roquefort|cottage\s*cheese|молоко|сир\b|йогурт|вершки|яйц|кефір|сметана|творог|кефир|сыр|сливки|ряженка|mleko|jogurt|ser\b|masło|jajk|śmietana|twaróg|milch|joghurt|käse|sahne|quark|eier\b|leche|yogur|queso|mantequilla|huevo|nata\b|\blatte\b|formaggio|burro|uovo|panna\b|lait\b|yaourt|fromage|beurre|oeuf|crème|lapte|iaurt|brânză|branza|unt\b|smântână|smantana|pienas|jogurtas|sūris|suris|sviestas|kiaušin|grietinė|grietine|varškė|varške|kefyras/,
    category: INVENTORY_CATEGORIES.DAIRY_EGGS,
    location: 'fridge',
  },
  // ── Drinks (cold) ──
  {
    pattern:
      /juice|soda|cola\b|sprite|fanta|pepsi|smoothie|lemonade|energy\s*drink|\bсік\b|\bсок\b|газован|лимонад|смузі|напій|энергетик|компот|sok\b|napój|saft\b|zumo|jugo|refresco|succo|bibita|jus\b|boisson|suc\b|sultys|gėrimas/,
    category: INVENTORY_CATEGORIES.DRINKS,
    location: 'fridge',
  },
  // ── Drinks (hot) ──
  {
    pattern:
      /coffee|\btea\b|cocoa\b|matcha|espresso|cappuccino|\bкава\b|\bкофе\b|\bчай\b|кавов|herbata|kawa\b|tee\b|kaffee|café|caffè|thé\b|ceai\b|cafea|arbata\b|kakao/,
    category: INVENTORY_CATEGORIES.DRINKS,
    location: 'pantry',
  },
  // ── Frozen ──
  {
    pattern:
      /frozen|ice\s*cream|морозиво|заморож|мороженое|замороженн|lody|mrożon|tiefkühl|eiscreme|helado|congelad|surgelat|glace|surgelé|înghețată|inghetata|congelat|ledai|šaldyt|gelato|sorbet|popsicle/,
    category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
    location: 'freezer',
  },
  // ── Legumes ──
  {
    pattern:
      /\bbeans?\b|lentil|chickpea|hummus|tofu|tempeh|edamame|квасоля|сочевиц|нут\b|горох|хумус|тофу|фасоль|чечевица|бобы|fasola|soczewica|ciecierzyca|groch|bohne|linse|kichererbse|judía|frijol|lenteja|garbanzo|fagioli|lenticchi|ceci|haricot|lentille|pois\s*chiche|fasole|linte|năut|pupelė|lęšiai|avinžirniai|žirniai/,
    category: INVENTORY_CATEGORIES.LEGUMES_BEANS,
    location: 'pantry',
  },
  // ── Spices & Seasonings ──
  {
    pattern:
      /\bspice|seasoning|\bherbs?\b|\bsalt\b|\bpepper\b|paprika|cinnamon|oregano|basil|thyme|cumin|turmeric|rosemary|parsley|dill\b|cayenne|nutmeg|clove|cardamom|saffron|curry\s*powder|garlic\s*powder|onion\s*powder|bay\s*leaf|allspice|fenugreek|sumac|za'?atar|спеці|сіль\b|приправ|паприка|кориця|орегано|куркума|кмин|соль\b|перец\b|корица|специи|sól|pieprz|przyprawa|cynamon|salz|pfeffer|gewürz|zimt|sal\b|pimienta|especias|canela|sale\b|pepe\b|spezie|cannella|sel\b|poivre|épice|cannelle|sare\b|piper\b|condiment|scorțișoară|druska|pipirai|prieskon|cinamonas/,
    category: INVENTORY_CATEGORIES.SPICES_SEASONINGS,
    location: 'pantry',
  },
  // ── Baking ──
  {
    pattern:
      /\bflour\b|\bsugar\b|baking\s*powder|baking\s*soda|\byeast\b|vanilla\s*extract|cornstarch|борошно|мука\b|цукор|розпушувач|дріжджі|ваніль|сахар|дрожжи|mąka|cukier|drożdże|mehl|zucker|hefe|harina|azúcar|levadura|farina|zucchero|lievito|farine|sucre|levure|făină|faina|zahăr|zahar|drojdie|miltai|cukrus|mielės/,
    category: INVENTORY_CATEGORIES.BAKING,
    location: 'pantry',
  },
  // ── Pasta & Grains ──
  {
    pattern:
      /pasta|spaghetti|penne|macaroni|\brice\b|noodle|quinoa|couscous|\boats?\b|oatmeal|cereal|barley|buckwheat|bulgur|millet|granola|макарон|паста\b|спагеті|рис\b|вівсянк|гречк|крупа|кіноа|пластівці|овсянк|хлопья|ryż|kasza|makaron|reis\b|haferflock|nudeln|arroz|avena|riso\b|riz\b|avoine|pâtes|orez|paste\b|ryžiai|grikiai|avižos|makaronai|dribsniai/,
    category: INVENTORY_CATEGORIES.GRAINS_PASTA,
    location: 'pantry',
  },
  // ── Bread & Bakery ──
  {
    pattern:
      /\bbread\b|baguette|croissant|bagel|\bpita\b|brioche|ciabatta|focaccia|sourdough|tortilla|хліб|булка|круасан|багет|лаваш|хлеб|батон\b|тортилья|chleb|bułka|rogalik|brot|brötchen|pan\b|bollo|pane\b|panino|pain\b|pâine|paine|duona|bandelė|batonas/,
    category: INVENTORY_CATEGORIES.GRAINS_BAKERY,
    location: 'fridge',
  },
  // ── Sweets & Snacks ──
  {
    pattern:
      /chocolate|candy|cookie|biscuit|chips?\b|crisps|\bcake\b|donut|doughnut|muffin|brownie|popcorn|шоколад|цукерк|печиво|чіпси|торт\b|пончик|конфет|czekolada|cukierk|ciastko|chipsy|wafel|pączek|schokolade|bonbon|kuchen|keks|tarta|pastel|galleta|cioccolato|biscott|patatine|chocolat|gâteau|biscuit|ciocolată|ciocolata|bomboană|prajitura|šokoladas|saldain|sausaini|traškuč|spragės/,
    category: INVENTORY_CATEGORIES.SWEETS_SNACKS,
    location: 'fridge',
  },
  // ── Canned Goods & Jars ──
  {
    pattern:
      /\bcanned\b|\btin\b|pickle|preserved|sauerkraut|kimchi|консерв|банка\b|соління|тушёнк|шпроты|konserw|puszka|konserve|dose\b|conserva|lata\b|conserve|scatola|boîte|conservă|cutie|konservai|skardinė/,
    category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
    location: 'pantry',
  },
  // ── Oils, Vinegar & Sauces ──
  {
    pattern:
      /sauce|ketchup|mayo|mustard|vinegar|dressing|\boil\b|soy\s*sauce|teriyaki|bbq|sriracha|pesto|соус|кетчуп|майонез|гірчиц|оцет|олія|горчица|уксус|sos\b|keczup|majonez|musztarda|ocet|olej|soße|senf|essig|öl\b|mostaza|vinagre|aceite|maionese|senape|aceto|olio\b|moutarde|vinaigre|huile|muștar|oțet|ulei|padažas|kečupas|majonezas|garstyčios|actas|aliejus/,
    category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
    location: 'pantry',
  },
  // ── Vegetables & Fruits — checked LAST: broadest category, avoids false positives ──
  {
    pattern:
      /tomato|onion|potato|carrot|lettuce|spinach|broccoli|cucumber|celery|cabbage|mushroom|eggplant|aubergine|zucchini|courgette|kale|radish|beet|asparagus|artichoke|leek|cauliflower|brussels|pumpkin|squash|arugula|turnip|parsnip|\bcorn\b|apple|banana|orange|lemon|lime\b|grape|strawberr|blueberr|raspberr|mango|avocado|peach|cherry|watermelon|pineapple|kiwi|pear\b|plum\b|apricot|nectarine|melon|papaya|pomegranate|grapefruit|tangerine|coconut|vegetable|fruit|помідор|цибул|картопл|моркв|салат\b|шпинат|броколі|перець|огірок|огірки|селера|капуст|банан|яблук|яблоко|апельсин|лимон|виноград|полуниц|авокадо|овоч|фрукт|помидор|огурец|морковь|свекла|грибы|warzywa|owoce|pomidor|ogórek|marchew|ziemniak|jabłko|truskawk|gemüse|obst|tomate|gurke|karotte|kartoffel|zwiebel|apfel|erdbeere|verdura|fruta|pepino|zanahoria|patata|manzana|fresa|pomodor|cetriolo|carota|mela|fragola|légume|fruit|concombre|carotte|pomme|fraise|legume|fructe|roșie|castravete|morcov|cartof|măr|căpșună|daržovės|vaisiai|pomidoras|agurkas|morka|bulvė|obuolys|braškė/,
    category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    location: 'fridge',
  },
];

function classifyByPatterns(
  name: string,
): { category: string; location: string } | null {
  for (const { pattern, category, location } of CATEGORY_PATTERNS) {
    if (pattern.test(name)) return { category, location };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

let _engine: ProductDetectionEngine | null = null;

function getEngine(): ProductDetectionEngine {
  if (!_engine) _engine = new ProductDetectionEngine();
  return _engine;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function detectProduct(name: string): DetectionResult {
  return getEngine().detect(name);
}

export function getCanonicalProductKey(name: string): string | null {
  return getEngine().getProductKey(name);
}

export function getProductEnglishName(key: string): string | null {
  return getEngine().getEnglishName(key);
}

export function getProductCategory(name: string): {
  category: string;
  location: string;
} {
  return getEngine().getCategory(name);
}

/**
 * The category a product is actually filed under, which is not always the one
 * stored on the row.
 *
 * Home re-runs detection over stored items so products saved before a detection
 * improvement still land on the right shelf, and writes the correction back. Any
 * code that needs to know where a product will appear — most importantly the
 * "just added" highlight, which is recorded at add time — has to ask this rather
 * than read `item.category`, or it will point at the category the add flow
 * guessed while the product shows up under the corrected one.
 *
 * A detection result of `ready_meals_leftovers` is the engine's "no idea"
 * answer, so the stored category wins over it.
 */
export function resolveDisplayCategory(
  name: string,
  storedCategory: string | undefined,
): string {
  const stored = storedCategory || INVENTORY_CATEGORIES.OTHER;
  if (stored === INVENTORY_CATEGORIES.JUST_USED) return stored;
  const detected = getProductCategory(name).category;
  if (detected === INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS) return stored;
  return detected;
}

export function enrichForRecipeSearch(names: string[]): string[] {
  return getEngine().enrichForRecipeSearch(names);
}

export function isSameProduct(name1: string, name2: string): boolean {
  return getEngine().isSameProduct(name1, name2);
}

/**
 * Availability check shared by the recipe list badge and the recipe detail
 * "In your kitchen" / "To get" split, so the two can never disagree.
 */
export function isSameOrVariantProduct(name1: string, name2: string): boolean {
  return getEngine().isSameOrVariantProduct(name1, name2);
}

export function getProductNameToKeyMap(): Map<string, string> {
  return getEngine().getNameToKeyMap();
}

// ---------------------------------------------------------------------------
// Shelf-life / expiry estimation
// ---------------------------------------------------------------------------

/**
 * Typical shelf life in DAYS for an unopened item. A plain number applies to the
 * product's natural storage spot; an object captures how the same product keeps
 * differently depending on where it is stored (important for pantry staples that
 * effectively last for years, and perishables that last far longer when frozen).
 *
 * Keyed by canonical product key, so a product written in ANY of the 15
 * supported languages resolves to the same realistic estimate.
 */
type ShelfLife = number | { fridge?: number; pantry?: number; freezer?: number };

const PRODUCT_SHELF_LIFE: Record<string, ShelfLife> = {
  // --- Vegetables ---
  tomatoes: { fridge: 7, pantry: 5, freezer: 240 },
  cucumber: { fridge: 7 },
  carrots: { fridge: 30, pantry: 14, freezer: 300 },
  lettuce: { fridge: 7 },
  spinach: { fridge: 5, freezer: 300 },
  broccoli: { fridge: 7, freezer: 300 },
  cauliflower: { fridge: 7, freezer: 300 },
  bellpeppers: { fridge: 10, freezer: 300 },
  pepper: { fridge: 10, freezer: 300 },
  onions: { pantry: 60, fridge: 60 },
  garlic: { pantry: 120 },
  ginger: { fridge: 21, pantry: 14, freezer: 180 },
  potatoes: { pantry: 60 },
  sweetpotato: { pantry: 30 },
  mushrooms: { fridge: 5, freezer: 270 },
  corn: { fridge: 5, freezer: 300 },
  avocado: { fridge: 5, pantry: 4 },
  eggplant: { fridge: 7 },
  zucchini: { fridge: 7, freezer: 300 },
  cabbage: { fridge: 40 },
  celery: { fridge: 14 },
  beetroot: { fridge: 21, pantry: 14 },
  peas: { fridge: 5, freezer: 300 },
  greenbeans: { fridge: 7, freezer: 300 },
  asparagus: { fridge: 4, freezer: 300 },
  // --- Fruits ---
  apples: { fridge: 40, pantry: 14 },
  bananas: { pantry: 6, fridge: 9 },
  oranges: { fridge: 21, pantry: 10 },
  lemon: { fridge: 30, pantry: 14 },
  lime: { fridge: 30, pantry: 14 },
  strawberries: { fridge: 4, freezer: 300 },
  blueberries: { fridge: 10, freezer: 300 },
  raspberries: { fridge: 3, freezer: 300 },
  grapes: { fridge: 7 },
  watermelon: { fridge: 7, pantry: 10 },
  melon: { fridge: 7, pantry: 10 },
  pineapple: { fridge: 5, pantry: 4 },
  mango: { fridge: 7, pantry: 5 },
  peach: { fridge: 5, pantry: 4 },
  pear: { fridge: 14, pantry: 5 },
  plum: { fridge: 7, pantry: 4 },
  cherries: { fridge: 5 },
  kiwi: { fridge: 14, pantry: 5 },
  coconut: { pantry: 60 },
  // --- Dairy & eggs ---
  milk: { fridge: 7, freezer: 90 },
  eggs: { fridge: 28 },
  cheese: { fridge: 21, freezer: 180 },
  butter: { fridge: 60, freezer: 270 },
  yogurt: { fridge: 14 },
  greekyogurt: { fridge: 14 },
  cream: { fridge: 10 },
  sourcream: { fridge: 14 },
  cottagecheese: { fridge: 10 },
  kefir: { fridge: 14 },
  feta: { fridge: 30 },
  mozzarella: { fridge: 14 },
  parmesan: { fridge: 180 },
  mascarpone: { fridge: 7 },
  // --- Meat, fish & protein (fresh) ---
  chicken: { fridge: 2, freezer: 270 },
  beef: { fridge: 4, freezer: 300 },
  pork: { fridge: 4, freezer: 180 },
  fish: { fridge: 2, freezer: 180 },
  salmon: { fridge: 2, freezer: 180 },
  shrimp: { fridge: 2, freezer: 180 },
  bacon: { fridge: 7, freezer: 30 },
  sausage: { fridge: 5, freezer: 60 },
  ham: { fridge: 7, freezer: 60 },
  turkey: { fridge: 2, freezer: 270 },
  tofu: { fridge: 7, freezer: 150 },
  // --- Bakery ---
  bread: { pantry: 5, fridge: 14, freezer: 90 },
  bagel: { pantry: 5, freezer: 90 },
  croissant: { pantry: 3, freezer: 60 },
  tortilla: { pantry: 7, fridge: 30 },
  muffin: { pantry: 4, freezer: 90 },
  breadcrumbs: { pantry: 180 },
  // --- Pantry staples (dry goods last for years) ---
  rice: { pantry: 730 },
  pasta: { pantry: 730 },
  noodles: { pantry: 730 },
  quinoa: { pantry: 730 },
  oats: { pantry: 365 },
  cereal: { pantry: 180 },
  flour: { pantry: 365 },
  sugar: { pantry: 1825 },
  salt: { pantry: 3650 },
  honey: { pantry: 1825 },
  lentils: { pantry: 730 },
  beans: { pantry: 730 },
  chickpeas: { pantry: 730 },
  cornstarch: { pantry: 730 },
  bakingsoda: { pantry: 730 },
  bakingpowder: { pantry: 365 },
  yeast: { pantry: 365 },
  vanilla: { pantry: 1460 },
  cocoa: { pantry: 730 },
  poppyseeds: { pantry: 365 },
  // --- Oils, vinegars & sauces ---
  oil: { pantry: 365 },
  oliveoil: { pantry: 540 },
  vinegar: { pantry: 1825 },
  balsamic: { pantry: 1095 },
  soyasauce: { pantry: 1095 },
  fishsauce: { pantry: 1095 },
  tamari: { pantry: 1095 },
  ketchup: { pantry: 365, fridge: 180 },
  mustard: { pantry: 365, fridge: 365 },
  mayonnaise: { fridge: 60, pantry: 90 },
  mayo: { fridge: 60, pantry: 90 },
  sriracha: { pantry: 540 },
  peanutbutter: { pantry: 180 },
  nutella: { pantry: 365 },
  jam: { pantry: 365, fridge: 180 },
  redwinevinegar: { pantry: 1825 },
  whitewinevinegar: { pantry: 1825 },
  // --- Canned & jarred ---
  cannedtomatoes: { pantry: 1095 },
  cannedbeans: { pantry: 1095 },
  cannedcorn: { pantry: 1095 },
  cannedtuna: { pantry: 1460 },
  tomatopaste: { pantry: 545 },
  // --- Spices ---
  spices: { pantry: 1095 },
  cinnamon: { pantry: 1095 },
  paprika: { pantry: 1095 },
  // --- Drinks ---
  water: { pantry: 730 },
  juice: { fridge: 7, pantry: 180 },
  coffee: { pantry: 180 },
  tea: { pantry: 730 },
  // --- Alcohol (pantry, long-lived) ---
  wine: { pantry: 1095 },
  whitewine: { pantry: 1095 },
  redwine: { pantry: 1095 },
  beer: { pantry: 180 },
  champagne: { pantry: 1095 },
  rum: { pantry: 3650 },
  vodka: { pantry: 3650 },
  whisky: { pantry: 3650 },
  gin: { pantry: 3650 },
  // --- Snacks ---
  chocolate: { pantry: 365 },
  cookies: { pantry: 60 },
  crackers: { pantry: 120 },
  chips: { pantry: 60 },
  nuts: { pantry: 180 },
  almonds: { pantry: 270 },
  walnuts: { pantry: 180 },
  raisins: { pantry: 365 },
};

const CATEGORY_SHELF_LIFE: Record<string, number> = {
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 7,
  [INVENTORY_CATEGORIES.DAIRY_EGGS]: 10,
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 3,
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 5,
  [INVENTORY_CATEGORIES.FATS_OILS]: 365,
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 3,
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 90,
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 730,
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 730,
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 1095,
  [INVENTORY_CATEGORIES.BAKING]: 365,
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 1095,
  [INVENTORY_CATEGORIES.DRINKS]: 180,
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 365,
};

function normalizeStorageLocation(location?: string): 'fridge' | 'pantry' | 'freezer' | undefined {
  if (location === 'freezer') return 'freezer';
  if (location === 'pantry' || location === 'longTerm') return 'pantry';
  if (location === 'fridge') return 'fridge';
  return undefined;
}

function resolveShelfLifeDays(entry: ShelfLife | undefined, location?: string): number | null {
  if (entry == null) return null;
  if (typeof entry === 'number') return entry;
  const loc = normalizeStorageLocation(location);
  if (loc && entry[loc] != null) return entry[loc] as number;
  // No exact location match: prefer the spot where the product naturally lives.
  return entry.pantry ?? entry.fridge ?? entry.freezer ?? null;
}

/**
 * Typical shelf life in days of a canonical product key at exactly `location`.
 * Product table only: null when the product has no figure for that place (no
 * fallback to another place) and never a category guess. A single-number entry
 * holds for every place.
 */
export function shelfLifeDays(key: string, location: string): number | null {
  const entry = PRODUCT_SHELF_LIFE[key];
  if (entry == null) return null;
  if (typeof entry === 'number') return entry;
  const loc = normalizeStorageLocation(location);
  return loc ? entry[loc] ?? null : null;
}

/**
 * Estimate a realistic expiry date (ISO `YYYY-MM-DD`) for a product, working for
 * product names in any supported language and for the place it is stored.
 *
 * Resolution order:
 *   1. Canonical product key → product-specific shelf life (location aware)
 *   2. English keyword substring fallback (for products outside the catalog)
 *   3. Category-based default (freezer extends perishable categories)
 *
 * `adjustmentDays` shifts the automatic estimate by whole days, mirroring the
 * user's "expiry estimate adjustment" setting where Auto = 0, +1 keeps items a
 * day longer, and -1 a day shorter. The shift is applied to the ideal shelf-life
 * days (never below a 1-day floor) so short-lived and long-life products stay
 * realistic.
 */
export function estimateExpiryDate(
  name: string,
  category: string,
  location?: string,
  adjustmentDays: number = 0,
): string | null {
  const today = new Date();
  const adjustment = Number.isFinite(adjustmentDays) ? Math.round(adjustmentDays) : 0;
  const toIso = (days: number): string => {
    const idealDays = Math.max(1, Math.round(days) + adjustment);
    const d = new Date(today);
    d.setDate(today.getDate() + idealDays);
    return d.toISOString().split('T')[0];
  };

  // 1. Multilingual: resolve canonical key, then product-specific shelf life.
  const canonicalKey = name ? getCanonicalProductKey(name) : null;
  if (canonicalKey) {
    const days = resolveShelfLifeDays(PRODUCT_SHELF_LIFE[canonicalKey], location);
    if (days != null) return toIso(days);
  }

  // 2. English keyword fallback for products not in the catalog.
  const lowerName = (name || '').toLowerCase();
  if (lowerName) {
    for (const [key, entry] of Object.entries(PRODUCT_SHELF_LIFE)) {
      if (key.length >= 4 && lowerName.includes(key)) {
        const days = resolveShelfLifeDays(entry, location);
        if (days != null) return toIso(days);
      }
    }
  }

  // 3. Category default, with freezing extending short-lived categories.
  let days = CATEGORY_SHELF_LIFE[category] ?? 14;
  if (normalizeStorageLocation(location) === 'freezer' && days < 180) days = 180;
  return toIso(days);
}
