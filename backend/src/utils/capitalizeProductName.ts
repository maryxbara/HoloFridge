/**
 * Capitalize and Clean Product Name Utility
 * Ensures product names are clean and properly formatted
 */

/**
 * Common store/brand prefixes to remove from product names
 * These are retailer brands that shouldn't appear in the product name
 */
const STORE_PREFIXES = [
  // UK/Ireland stores
  'lidl', 'aldi', 'tesco', 'asda', 'sainsbury', 'sainsburys', "sainsbury's", 'morrisons', 'waitrose',
  'marks & spencer', 'm&s', 'marks and spencer', 'ocado', 'iceland', 'co-op', 'coop', 'spar',
  // US stores  
  'walmart', 'target', 'costco', 'kroger', 'safeway', 'publix', 'whole foods', 'trader joe',
  "trader joe's", 'hy-vee', 'wegmans', 'food lion', 'giant', 'stop & shop', 'albertsons',
  // European stores
  'carrefour', 'auchan', 'leclerc', 'intermarche', 'casino', 'monoprix', 'franprix',
  'rewe', 'edeka', 'penny', 'netto', 'kaufland', 'real', 'dm', 'rossmann',
  'albert heijn', 'ah', 'jumbo', 'plus', 'billa', 'merkur', 'hofer',
  'migros', 'denner', 'volg', 'manor',
  'esselunga', 'conad', 'crai', 'despar', 'eurospin', 'md', 'penny market',
  'mercadona', 'dia', 'eroski', 'alcampo', 'hipercor', 'el corte ingles',
  'pingo doce', 'continente', 'minipreco',
  'maxima', 'rimi', 'iki', 'norfa', 'prisma',
  // Eastern European
  'atb', 'silpo', 'novus', 'fora', 'fozzy', 'metro', 'ашан', 'атб', 'сільпо', 'новус',
  'biedronka', 'żabka', 'zabka', 'lewiatan', 'dino', 'stokrotka',
  // Australian/NZ
  'woolworths', 'coles', 'iga', 'foodworks', 'countdown', 'pak n save', 'new world',
  // Generic store brands
  'store brand', 'own brand', 'private label', 'home brand', 'essential', 'everyday',
  'value', 'smart price', 'basics', 'no name', 'generic',
];

/**
 * Known brand names to remove from product names for simplified display
 */
const BRAND_NAMES = [
  // Water brands
  'morshynska', 'моршинська', 'evian', 'perrier', 'san pellegrino', 'pellegrino', 'volvic', 
  'vittel', 'contrex', 'badoit', 'fiji', 'dasani', 'aquafina', 'smartwater', 'essentia',
  'poland spring', 'deer park', 'arrowhead', 'crystal geyser', 'nestle pure life',
  'buxton', 'highland spring', 'harrogate', 'brecon', 'ty nant', 'hildon',
  'borjomi', 'боржомі', 'боржоми', 'essentuki', 'narzan', 'slavyanovskaya',
  'voss', 'gerolsteiner', 'spa', 'montclair', 'cristaline', 'zywiec zdroj',
  // Soda/Cola brands
  'coca-cola', 'coca cola', 'pepsi', 'sprite', 'fanta', 'dr pepper', '7up', 'seven up',
  'mountain dew', 'schweppes', 'tango', 'irn-bru', 'lucozade', 'red bull', 'monster',
  'rockstar', 'reign', 'celsius', 'bang', 'prime',
  // Dairy brands
  'danone', 'activia', 'actimel', 'yakult', 'muller', 'müller', 'yoplait', 'chobani', 'fage',
  'president', 'président', 'lurpak', 'kerrygold', 'anchor', 'arla', 'philadelphia',
  'oikos', 'siggi', 'skyr', 'valio', 'alpro', 'oatly',
  // Snack brands
  'lays', "lay's", 'pringles', 'doritos', 'cheetos', 'walkers', 'kettle', 'tyrells',
  'oreo', 'chips ahoy', 'digestive', 'mcvities', "mcvitie's", 'cadbury', 'milka',
  'lindt', 'ferrero', 'kinder', 'nutella', 'mars', 'snickers', 'twix', 'kitkat', 'kit kat',
  'haribo', 'ritter sport', 'toblerone', 'bounty', 'm&m', "m&m's",
  // Pasta/Grain brands
  'barilla', 'de cecco', 'buitoni', 'napolina', 'dolmio', 'uncle bens', "uncle ben's",
  'tilda', 'quaker', 'kelloggs', "kellogg's", 'nestle', 'nestlé', 'general mills',
  'rana', 'rummo', 'voiello', 'divella', 'garofalo',
  // Sauce brands
  'heinz', 'hellmanns', "hellmann's", 'kraft', 'knorr', 'maggi', 'tabasco', 'sriracha',
  'kikkoman', 'lee kum kee', 'blue dragon', 'sharwoods', "sharwood's",
  'bertolli', 'ragu', 'ragú', 'classico', 'prego',
  // Coffee/Tea brands
  'nescafe', 'nescafé', 'lavazza', 'illy', 'starbucks', 'costa', 'twinings', 'tetley', 'pg tips',
  'lipton', 'yorkshire tea', 'clipper', 'pukka', 'ahmad', 'jacobs', 'tchibo', 'dallmayr',
  // Juice brands
  'tropicana', 'minute maid', 'innocent', 'naked', 'simply', 'ocean spray', 'welchs',
  // Meat/Fish brands
  'oscar mayer', 'tyson', 'perdue', 'hormel', 'john west', 'princes', 'rio mare',
  'birds eye', "bird's eye", 'iglo', 'findus', 'frosta',
  // Frozen food brands
  'dr. oetker', 'dr oetker', 'ristorante', 'wagner', 'mccain', "mccain's",
  'aunt bessie', "aunt bessie's", 'green giant', 'birdseye',
  // Bakery brands
  'warburtons', 'hovis', 'kingsmill', 'jacquet', 'harrys', "harry's",
  // Eastern European brands
  'roshen', 'рошен', 'наша ряба', 'тм', 'миргородська', 'миргородская',
  'бон буассон', 'олейна', 'чумак',
  // Parent companies (often appear in OFF product names)
  'mondelez', 'mondelēz', 'mondelez international', 'unilever', 'procter & gamble',
  'kraft heinz', 'kraft foods', 'mars inc', 'pepsico', 'the coca-cola company',
  'general mills', 'kellogg company', 'campbell soup', 'conagra',
  // Generic brand indicators
  'brand', 'original', 'classic', 'premium', 'special', 'deluxe', 'extra', 'super',
  'selection', 'finest', 'best', 'choice', 'gold', 'platinum',
];

// Common receipt garbage patterns to remove
const GARBAGE_PATTERNS = [
  // Weight/measure suffixes often attached to names
  /\s*\b(lb|lbs|oz|kg|g|ml|l|lt)\s*$/i,
  // Random letter suffixes like "b", "lnb", "jhkgjg".
  // Only vowel-less consonant clusters count as garbage; a plain `[a-z]{4,}`
  // match here used to chop the last word off every real two-word name
  // ("Frozen fruits" -> "Frozen", "Ice cream" -> "Ice").
  /\s+[a-z]{1,2}\s*$/i,
  /\s+(?!bbq\b)[b-df-hj-np-tv-xz]{3,}\s*$/i,
  // Store codes and SKUs
  /\s*#\d+\s*$/,
  /\s*\d{5,}\s*$/,
  /\s*[A-Z]{2,}\d{2,}\s*$/i,
  // Price patterns left in names
  /\s*\$[\d.]+\s*$/,
  /\s*[\d.]+\s*$/,
  // Common receipt abbreviations
  /\s*\bORG\b\s*/i,
  /\s*\bWHL\b\s*/i,
  /\s*\bREG\b\s*/i,
  /\s*\bSM\b\s*/i,
  /\s*\bMD\b\s*/i,
  /\s*\bLG\b\s*/i,
  /\s*\bXL\b\s*/i,
  // Common endings that are garbage
  /\s+ea\s*$/i,
  /\s+ct\s*$/i,
  /\s+pk\s*$/i,
];

// Packaging/promotional noise to strip from OFF and OCR product names
const PACKAGING_NOISE_PATTERNS = [
  /\bnew[!.]?\b/gi,
  /\blimited\s*edition\b/gi,
  /\bspecial\s*edition\b/gi,
  /\bfamily\s*(?:pack|size)\b/gi,
  /\bmulti\s*pack\b/gi,
  /\bvalue\s*pack\b/gi,
  /\beco\s*pack\b/gi,
  /\bbonus\s*pack\b/gi,
  /\btwin\s*pack\b/gi,
  /\b\d+\s*(?:pack|pcs?|pieces?|sachets?|bags?|bars?|units?|cans?|bottles?|pouches?|portions?|servings?|slices?|sheets?|rolls?|sticks?|pods?|capsules?|tablets?|count)\b/gi,
  /\b(?:pack|box|bag|bottle|carton|tub|pot|can|tin|pouch|sachet|jar|container)\s*of\s*\d+\b/gi,
  /\bformat\s*\w+\b/gi,
  /\bpromo(?:tion(?:al)?)?\b/gi,
  /\bsale\b/gi,
  /\bbogof\b/gi,
  /\b(?:save|saving)\s*\d+%?\b/gi,
  /\bfree\s*\d+\b/gi,
  /\bbuy\s*\d+\s*get\s*\d+\b/gi,
  /\bno\.?\s*\d+\b/gi, // "No. 5", "No.3"
  /\bstyle\s*\d+\b/gi,
  /\btype\s*\d+\b/gi,
  /\bgrade\s*[a-z]?\b/gi,
  /\bclass\s*[a-z]?\b/gi,
  /\bcategory\s*[a-z]?\b/gi,
  /\b(?:best\s*before|use\s*by|sell\s*by|exp(?:iry)?\.?)\s*[:.]?\s*[\d\/.-]+\b/gi,
  /\bingredients?\s*[:.].*$/gi,
  /\bmade\s*in\s*\w+\b/gi,
  /\bproduct\s*of\s*\w+\b/gi,
  /\bimported\s*(?:by|from)\b.*/gi,
  /\bdistributed\s*by\b.*/gi,
  /\bmanufactured\s*(?:by|in)\b.*/gi,
  /[®™©]/g,
  /\bnet\s*(?:wt|weight|содержание|вес|masa|poids|peso|gewicht)\.?\b/gi,
  /\be\s*\d+\s*(?:g|kg|ml|l)\b/gi, // EU net weight "e 500g"
  /\bserving\s*(?:size|suggestion)\b.*/gi,
  /\bnutri[- ]?score\s*[a-e]\b/gi,
  /\b(?:vegan|vegetarian|gluten[- ]?free|lactose[- ]?free|sugar[- ]?free|fat[- ]?free|dairy[- ]?free|nut[- ]?free|gmo[- ]?free)\b/gi,
  /\b(?:bio|organic|éco|öko|ecológico|biologico|biologique)\b/gi,
  /\b(?:halal|kosher|casher)\b/gi,
  /\bfortified\b/gi,
  /\benriched\b/gi,
  /\blight\b(?!\s*(?:beer|lager|ale|rum|mayo|mayonnaise|cheese|cream|milk|yogurt))/gi,
  /\b(?:no\s*added|zero|0%)\s*(?:sugar|salt|preservatives|additives|artificial)\b/gi,
  /\b(?:high|rich)\s*(?:in\s*)?(?:protein|fibre|fiber|vitamin|calcium|iron)\b/gi,
  /\bsource\s*of\s*\w+\b/gi,
  /\bwith\s*(?:added\s*)?(?:vitamins?|minerals?|calcium|iron|omega)\b/gi,
];

// Trailing incomplete/garbage words to remove from product names
// These are prepositions, conjunctions, or descriptors that shouldn't end a product name
const TRAILING_GARBAGE_WORDS = [
  'from', 'with', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'by', 'of',
  'made', 'containing', 'contains', 'includes', 'using', 'without',
  'bio', 'eco', 'the', 'a', 'an', '-', '–', '—', ':', ';', ',', '.',
  'flavor', 'flavour', 'flavored', 'flavoured', 'taste', 'style',
];

// Abbreviation expansions
const ABBREVIATIONS: Record<string, string> = {
  'org': 'Organic',
  'whl': 'Whole',
  'chkn': 'Chicken',
  'bflo': 'Buffalo',
  'veg': 'Vegetable',
  'vegs': 'Vegetables',
  'broc': 'Broccoli',
  'tom': 'Tomato',
  'toms': 'Tomatoes',
  'pot': 'Potato',
  'pots': 'Potatoes',
  'chz': 'Cheese',
  'ched': 'Cheddar',
  'mozz': 'Mozzarella',
  'parm': 'Parmesan',
  'strw': 'Strawberry',
  'strwb': 'Strawberry',
  'blueb': 'Blueberry',
  'raspb': 'Raspberry',
  'yog': 'Yogurt',
  'nat': 'Natural',
  'ff': 'Fat Free',
  'lf': 'Low Fat',
  'rf': 'Reduced Fat',
  'oj': 'Orange Juice',
  'pnut': 'Peanut',
  'almnd': 'Almond',
  'grn': 'Green',
  'frsh': 'Fresh',
  'frzn': 'Frozen',
  'bnls': 'Boneless',
  'sknls': 'Skinless',
};

/**
 * Remove trailing garbage words from product name
 * E.g., "Apple Juice From" -> "Apple Juice"
 */
const removeTrailingGarbage = (name: string): string => {
  if (!name) return name;
  
  let cleaned = name.trim();
  let changed = true;
  
  // Keep removing trailing garbage words until no more changes
  while (changed) {
    changed = false;
    const words = cleaned.split(/\s+/);
    
    if (words.length > 1) {
      const lastWord = words[words.length - 1].toLowerCase().replace(/[.,;:!?-]+$/, '');
      
      // Check if last word is in garbage list
      if (TRAILING_GARBAGE_WORDS.includes(lastWord)) {
        words.pop();
        cleaned = words.join(' ').trim();
        changed = true;
      }
    }
  }
  
  return cleaned;
};

/**
 * Clean product name by removing receipt artifacts, store prefixes, packaging noise, and garbage
 */
export const cleanProductName = (name: string): string => {
  if (!name || typeof name !== 'string') {
    return name || '';
  }

  let cleaned = name.trim();
  
  // Remove common codes and markers
  cleaned = cleaned
    .replace(/\(NO VAT\)/gi, '')
    .replace(/\(VAT\)/gi, '')
    .replace(/\(REDUCED\)/gi, '')
    .replace(/\bNO VAT\b/gi, '');
  
  // Remove packaging/promotional noise (OFF product names often include these)
  for (const noisePattern of PACKAGING_NOISE_PATTERNS) {
    cleaned = cleaned.replace(noisePattern, ' ');
  }
  
  // Remove garbage patterns
  for (const pattern of GARBAGE_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  
  // Remove store prefixes (case-insensitive)
  const lowerCleaned = cleaned.toLowerCase().trim();
  for (const prefix of STORE_PREFIXES) {
    if (lowerCleaned.startsWith(prefix + ' ') || lowerCleaned.startsWith(prefix + "'s ")) {
      cleaned = cleaned.substring(prefix.length).trim();
      if (cleaned.toLowerCase().startsWith("'s ")) {
        cleaned = cleaned.substring(3).trim();
      } else if (cleaned.toLowerCase().startsWith("s ")) {
        cleaned = cleaned.substring(2).trim();
      }
      break;
    }
  }
  
  // Remove multiple spaces
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  // Expand common abbreviations (only if word matches exactly)
  const words = cleaned.split(' ');
  const expandedWords = words.map(word => {
    const lower = word.toLowerCase();
    if (ABBREVIATIONS[lower]) {
      return ABBREVIATIONS[lower];
    }
    return word;
  });
  cleaned = expandedWords.join(' ');
  
  // Remove any remaining garbage (single letters except 'a', 'I')
  cleaned = cleaned.replace(/\s+\b[b-hj-z]\b\s*/gi, ' ');
  
  // Remove trailing garbage words like "From", "With", "And", etc.
  cleaned = removeTrailingGarbage(cleaned);
  
  // Remove duplicate consecutive words ("chicken chicken" → "chicken")
  cleaned = cleaned.replace(/\b(\w+)\s+\1\b/gi, '$1');
  
  // Final cleanup
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  
  return cleaned;
};

/**
 * Capitalizes and cleans a product name
 * Handles edge cases like empty strings, already capitalized, etc.
 * 
 * @param name - The product name to capitalize
 * @returns The product name cleaned and properly capitalized
 * 
 * @example
 * capitalizeProductName('chocolate bar') // 'Chocolate Bar'
 * capitalizeProductName('CHOCOLATE BAR') // 'Chocolate Bar'
 * capitalizeProductName('bananas b') // 'Bananas'
 * capitalizeProductName('cherry tomatoes lb') // 'Cherry Tomatoes'
 * capitalizeProductName('cottage cheese 5% lnb') // 'Cottage Cheese 5%'
 */
export const capitalizeProductName = (name: string): string => {
  if (!name || typeof name !== 'string') {
    return name || '';
  }

  // First clean the name
  let cleaned = cleanProductName(name);
  
  if (cleaned.length === 0) {
    return cleaned;
  }

  // Title case each word (capitalize first letter of each word)
  const words = cleaned.toLowerCase().split(' ');
  const capitalizedWords = words.map(word => {
    // Keep percentages and numbers as-is
    if (/^\d+%?$/.test(word)) {
      return word;
    }
    // Don't capitalize short prepositions/articles unless first word
    const skipWords = ['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with'];
    if (skipWords.includes(word) && words.indexOf(word) !== 0) {
      return word;
    }
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
  
  return capitalizedWords.join(' ');
};

/**
 * Tidies a name a model has already cleaned and written in the user's
 * language. Unlike `capitalizeProductName` it applies no English word lists:
 * those read "Smör" as "sm" + "ör" and "med" (Swedish "with") as "medium".
 * Only whitespace, shouting capitals and the first letter are touched.
 *
 * @example
 * tidyModelProductName('  mleko  3,2% ') // 'Mleko 3,2%'
 * tidyModelProductName('SMÖR NORMALSALTAT') // 'Smör normalsaltat'
 */
export const tidyModelProductName = (name: string): string => {
  if (!name || typeof name !== 'string') return '';
  let tidy = name.replace(/\s+/g, ' ').replace(/^[\s,;:.\-–—]+|[\s,;:\-–—]+$/g, '');
  if (tidy === tidy.toUpperCase() && tidy !== tidy.toLowerCase()) {
    tidy = tidy.toLowerCase();
  }
  return tidy.charAt(0).toUpperCase() + tidy.slice(1);
};

/**
 * Product type mappings for simplification
 * Maps common product patterns to their simplified names
 * ORDER MATTERS - more specific patterns must come before generic ones
 */
type SimpleNameFn = (match: RegExpMatchArray) => string;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const PRODUCT_TYPE_MAPPINGS: Array<{ pattern: RegExp; simpleName: string | SimpleNameFn }> = [
  // ──── Frozen (check BEFORE fresh equivalents) ────
  { pattern: /\bfrozen\s*(pizza)\b/i, simpleName: 'Frozen Pizza' },
  { pattern: /\bfrozen\s*(vegetables?|veggies|veg)\b/i, simpleName: 'Frozen Vegetables' },
  { pattern: /\bfrozen\s*(berries|fruit|fruits)\b/i, simpleName: 'Frozen Berries' },
  { pattern: /\bfrozen\s*(fries|chips|potatoes?)\b/i, simpleName: 'Frozen Fries' },
  { pattern: /\bfrozen\s*(fish|salmon|cod|shrimp|prawns?)\b/i, simpleName: (m) => 'Frozen ' + titleCase(m[1]) },
  { pattern: /\bfrozen\s*(chicken|meat|beef|pork)\b/i, simpleName: (m) => 'Frozen ' + titleCase(m[1]) },
  { pattern: /\bfrozen\s*(meal|dinner|entre)\b/i, simpleName: 'Frozen Meal' },
  { pattern: /\bice\s*cream\b/i, simpleName: 'Ice Cream' },
  { pattern: /\bgelato\b/i, simpleName: 'Gelato' },
  { pattern: /\bsorbet\b/i, simpleName: 'Sorbet' },
  { pattern: /\bpopsicle\b/i, simpleName: 'Popsicle' },

  // ──── Water ────
  { pattern: /\b(?:mineral|sparkling|still|spring|natural|pure|drinking|carbonated)\s*water\b/i, simpleName: 'Water' },
  { pattern: /\bwater\b(?!\s*(?:melon|cress|chestnut))/i, simpleName: 'Water' },

  // ──── Juice / Drinks (BEFORE fruits) ────
  { pattern: /\b(orange|apple|grape|cranberry|pineapple|mango|tomato|carrot|mixed\s*fruit|pomegranate|grapefruit|peach|pear|cherry|berry|tropical|multifruit|multivitamin)\s*juice\b/i, simpleName: (m) => titleCase(m[1]) + ' Juice' },
  { pattern: /\bjuice\b/i, simpleName: 'Juice' },
  { pattern: /\bnectar\b/i, simpleName: 'Nectar' },
  { pattern: /\bsmoothie\b/i, simpleName: 'Smoothie' },
  { pattern: /\blemonade\b/i, simpleName: 'Lemonade' },
  { pattern: /\bcola\b/i, simpleName: 'Cola' },
  { pattern: /\b(lemon|orange|grape|ginger|cream|root)\s*(soda|ale)\b/i, simpleName: (m) => titleCase(m[1]) + ' ' + titleCase(m[2]) },
  { pattern: /\b(energy|sports)\s*drink\b/i, simpleName: (m) => titleCase(m[1]) + ' Drink' },
  { pattern: /\bsoda\b/i, simpleName: 'Soda' },
  { pattern: /\btonic\s*water\b/i, simpleName: 'Tonic Water' },
  { pattern: /\bkombucha\b/i, simpleName: 'Kombucha' },

  // ──── Coffee / Tea / Cocoa ────
  { pattern: /\b(?:instant|ground|whole\s*bean|espresso|decaf|filter)\s*coffee\b/i, simpleName: 'Coffee' },
  { pattern: /\bcoffee\s*(?:beans?|grounds?|capsules?|pods?)\b/i, simpleName: 'Coffee' },
  { pattern: /\bcoffee\b/i, simpleName: 'Coffee' },
  { pattern: /\b(green|black|herbal|chamomile|earl\s*grey|english\s*breakfast|rooibos|peppermint|ginger|fruit|oolong|jasmine|matcha|white)\s*tea\b/i, simpleName: (m) => titleCase(m[1]) + ' Tea' },
  { pattern: /\btea\s*(?:bags?|leaves?)\b/i, simpleName: 'Tea' },
  { pattern: /\btea\b/i, simpleName: 'Tea' },
  { pattern: /\bcocoa\s*(?:powder)?\b/i, simpleName: 'Cocoa' },
  { pattern: /\bhot\s*chocolate\b/i, simpleName: 'Hot Chocolate' },

  // ──── Beer / Wine / Spirits ────
  { pattern: /\b(lager|ale|stout|pilsner|wheat|craft|ipa)\s*beer\b/i, simpleName: 'Beer' },
  { pattern: /\bbeer\b/i, simpleName: 'Beer' },
  { pattern: /\b(red|white|rosé|rose|sparkling)\s*wine\b/i, simpleName: (m) => titleCase(m[1]) + ' Wine' },
  { pattern: /\bwine\b/i, simpleName: 'Wine' },
  { pattern: /\bchampagne\b/i, simpleName: 'Champagne' },
  { pattern: /\bprosecco\b/i, simpleName: 'Prosecco' },

  // ──── Dairy & Eggs ────
  { pattern: /\b(?:whole|semi[- ]?skimmed|skimmed|full[- ]?fat|low[- ]?fat|fat[- ]?free|organic)\s*milk\b/i, simpleName: 'Milk' },
  { pattern: /\b(almond|oat|soy|coconut|rice|cashew|hazelnut|hemp|flax)\s*milk\b/i, simpleName: (m) => titleCase(m[1]) + ' Milk' },
  { pattern: /\bmilk\b/i, simpleName: 'Milk' },
  { pattern: /\b(greek|natural|plain|fruit|strawberry|blueberry|vanilla|cherry|peach|mango|raspberry|coconut|honey)\s*yogh?urt\b/i, simpleName: (m) => titleCase(m[1]) + ' Yogurt' },
  { pattern: /\byogh?urt\b/i, simpleName: 'Yogurt' },
  { pattern: /\bkefir\b/i, simpleName: 'Kefir' },
  { pattern: /\b(cheddar|mozzarella|parmesan|feta|brie|gouda|swiss|cream|cottage|ricotta|mascarpone|camembert|emmental|edam|gruyere|provolone|manchego|halloumi|haloumi|blue|roquefort|stilton|gorgonzola|pecorino|colby|monterey\s*jack|pepper\s*jack)\s*cheese\b/i, simpleName: (m) => titleCase(m[1]) + ' Cheese' },
  { pattern: /\bcream\s*cheese\b/i, simpleName: 'Cream Cheese' },
  { pattern: /\bcottage\s*cheese\b/i, simpleName: 'Cottage Cheese' },
  { pattern: /\bcheese\s*(slices?|spread|strings?|sticks?|block|wheels?|wedges?)\b/i, simpleName: 'Cheese' },
  { pattern: /\bcheese\b/i, simpleName: 'Cheese' },
  { pattern: /\b(?:salted|unsalted|organic|cultured)\s*butter\b/i, simpleName: 'Butter' },
  { pattern: /\bbutter\b/i, simpleName: 'Butter' },
  { pattern: /\bsour\s*cream\b/i, simpleName: 'Sour Cream' },
  { pattern: /\bwhipped\s*cream\b/i, simpleName: 'Whipped Cream' },
  { pattern: /\bcream\b/i, simpleName: 'Cream' },
  { pattern: /\b(?:free[- ]?range|organic|cage[- ]?free|barn|large|medium|small)\s*eggs?\b/i, simpleName: 'Eggs' },
  { pattern: /\beggs?\b/i, simpleName: 'Eggs' },

  // ──── Meat ────
  { pattern: /\bchicken\s*(breast|thigh|wing|drumstick|leg|tender|fillet|nugget|strip)s?\b/i, simpleName: (m) => 'Chicken ' + titleCase(m[1].replace(/s$/, '')) },
  { pattern: /\b(?:whole|roast|rotisserie|grilled)\s*chicken\b/i, simpleName: 'Chicken' },
  { pattern: /\bchicken\b/i, simpleName: 'Chicken' },
  { pattern: /\b(?:ground|minced)\s*(beef|pork|turkey|chicken|meat|lamb)\b/i, simpleName: (m) => 'Ground ' + titleCase(m[1]) },
  { pattern: /\b(beef|pork|lamb|veal)\s*(steak|chop|roast|fillet|ribs?|loin|shoulder|tenderloin|sirloin|ribeye|rump)s?\b/i, simpleName: (m) => titleCase(m[1]) + ' ' + titleCase(m[2]) },
  { pattern: /\bsteak\b/i, simpleName: 'Steak' },
  { pattern: /\bbeef\b/i, simpleName: 'Beef' },
  { pattern: /\bpork\b/i, simpleName: 'Pork' },
  { pattern: /\blamb\b/i, simpleName: 'Lamb' },
  { pattern: /\bveal\b/i, simpleName: 'Veal' },
  { pattern: /\bturkey\s*(breast|mince|slices?|deli)?\b/i, simpleName: 'Turkey' },
  { pattern: /\bduck\b/i, simpleName: 'Duck' },
  { pattern: /\b(smoked|cooked|cured|dry[- ]?cured|honey[- ]?roast(?:ed)?)\s*ham\b/i, simpleName: 'Ham' },
  { pattern: /\bham\b/i, simpleName: 'Ham' },
  { pattern: /\b(streaky|back|smoked|unsmoked|turkey)\s*bacon\b/i, simpleName: 'Bacon' },
  { pattern: /\bbacon\b/i, simpleName: 'Bacon' },
  { pattern: /\b(pork|beef|chicken|turkey|italian|bratwurst|chorizo|breakfast)\s*sausages?\b/i, simpleName: (m) => titleCase(m[1]) + ' Sausage' },
  { pattern: /\bsausages?\b/i, simpleName: 'Sausage' },
  { pattern: /\bchorizo\b/i, simpleName: 'Chorizo' },
  { pattern: /\bsalami\b/i, simpleName: 'Salami' },
  { pattern: /\bprosciutto\b/i, simpleName: 'Prosciutto' },
  { pattern: /\bpepperoni\b/i, simpleName: 'Pepperoni' },

  // ──── Fish & Seafood ────
  { pattern: /\bsalmon\s*(fillet|steak|smoked|slice)s?\b/i, simpleName: 'Salmon' },
  { pattern: /\bsalmon\b/i, simpleName: 'Salmon' },
  { pattern: /\btuna\s*(steak|fillet|chunk|flake)s?\b/i, simpleName: 'Tuna' },
  { pattern: /\btuna\b/i, simpleName: 'Tuna' },
  { pattern: /\bcod\s*(fillet|loin)s?\b/i, simpleName: 'Cod' },
  { pattern: /\bcod\b/i, simpleName: 'Cod' },
  { pattern: /\bshrimp\b/i, simpleName: 'Shrimp' },
  { pattern: /\bprawns?\b/i, simpleName: 'Prawns' },
  { pattern: /\b(sea\s*bass|tilapia|trout|mackerel|sardines?|anchovies?|haddock|halibut|swordfish|pollock|catfish|herring|sole|plaice)\b/i, simpleName: (m) => titleCase(m[1]) },
  { pattern: /\bfish\s*(fillet|finger|stick|cake)s?\b/i, simpleName: (m) => 'Fish ' + titleCase(m[1]) + 's' },
  { pattern: /\bfish\b/i, simpleName: 'Fish' },
  { pattern: /\bseafood\b/i, simpleName: 'Seafood' },

  // ──── Vegetables ────
  { pattern: /\b(?:cherry|roma|plum|vine|beefsteak|sun[- ]?dried|diced|crushed|chopped)\s*tomato(?:es)?\b/i, simpleName: 'Tomatoes' },
  { pattern: /\btomato(?:es)?\b/i, simpleName: 'Tomatoes' },
  { pattern: /\b(?:russet|yukon|fingerling|sweet|baking|new|baby|mashed)\s*potato(?:es)?\b/i, simpleName: 'Potatoes' },
  { pattern: /\bpotato(?:es)?\b/i, simpleName: 'Potatoes' },
  { pattern: /\b(?:baby|english|mini|persian)\s*cucumber\b/i, simpleName: 'Cucumber' },
  { pattern: /\bcucumber\b/i, simpleName: 'Cucumber' },
  { pattern: /\bcarrots?\b/i, simpleName: 'Carrots' },
  { pattern: /\b(?:red|white|yellow|green|spring|sweet)\s*onions?\b/i, simpleName: 'Onion' },
  { pattern: /\bonions?\b/i, simpleName: 'Onion' },
  { pattern: /\b(?:bell|sweet|hot|chili|jalapeño|jalapeno|serrano|cayenne|habanero)\s*pepper\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Pepper' },
  { pattern: /\bgarlic\b/i, simpleName: 'Garlic' },
  { pattern: /\b(?:baby|leaf|romaine|iceberg|butterhead|cos)\s*(?:lettuce|spinach)\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/).pop()!) },
  { pattern: /\blettuce\b/i, simpleName: 'Lettuce' },
  { pattern: /\bspinach\b/i, simpleName: 'Spinach' },
  { pattern: /\bbroccoli\b/i, simpleName: 'Broccoli' },
  { pattern: /\bcauliflower\b/i, simpleName: 'Cauliflower' },
  { pattern: /\bcabbage\b/i, simpleName: 'Cabbage' },
  { pattern: /\bkale\b/i, simpleName: 'Kale' },
  { pattern: /\bcorn\b(?!\s*(?:starch|flour|syrup|oil))/i, simpleName: 'Corn' },
  { pattern: /\bcelery\b/i, simpleName: 'Celery' },
  { pattern: /\bzucchini\b/i, simpleName: 'Zucchini' },
  { pattern: /\bcourgette\b/i, simpleName: 'Courgette' },
  { pattern: /\baubergine\b/i, simpleName: 'Aubergine' },
  { pattern: /\beggplant\b/i, simpleName: 'Eggplant' },
  { pattern: /\bmushrooms?\b/i, simpleName: 'Mushrooms' },
  { pattern: /\basparagus\b/i, simpleName: 'Asparagus' },
  { pattern: /\bartichoke\b/i, simpleName: 'Artichoke' },
  { pattern: /\bpumpkin\b/i, simpleName: 'Pumpkin' },
  { pattern: /\bsweet\s*potato\b/i, simpleName: 'Sweet Potato' },
  { pattern: /\bbeet(?:root)?\b/i, simpleName: 'Beetroot' },
  { pattern: /\bginger\b/i, simpleName: 'Ginger' },
  { pattern: /\bgreen\s*beans?\b/i, simpleName: 'Green Beans' },
  { pattern: /\bpeas\b/i, simpleName: 'Peas' },
  { pattern: /\bradish(?:es)?\b/i, simpleName: 'Radish' },
  { pattern: /\bturnip\b/i, simpleName: 'Turnip' },
  { pattern: /\bparsnip\b/i, simpleName: 'Parsnip' },
  { pattern: /\bleek\b/i, simpleName: 'Leek' },

  // ──── Fruits ────
  { pattern: /\b(?:red|green|gala|fuji|granny\s*smith|golden|braeburn|honeycrisp|pink\s*lady)\s*apples?\b/i, simpleName: 'Apples' },
  { pattern: /\bapples?\b/i, simpleName: 'Apples' },
  { pattern: /\bbananas?\b/i, simpleName: 'Bananas' },
  { pattern: /\b(?:navel|blood|mandarin|clementine|tangerine|satsuma)\s*oranges?\b/i, simpleName: 'Oranges' },
  { pattern: /\boranges?\b/i, simpleName: 'Oranges' },
  { pattern: /\bstrawberr(?:y|ies)\b/i, simpleName: 'Strawberries' },
  { pattern: /\bblueberr(?:y|ies)\b/i, simpleName: 'Blueberries' },
  { pattern: /\braspberr(?:y|ies)\b/i, simpleName: 'Raspberries' },
  { pattern: /\bblackberr(?:y|ies)\b/i, simpleName: 'Blackberries' },
  { pattern: /\bgrapes?\b/i, simpleName: 'Grapes' },
  { pattern: /\blemons?\b/i, simpleName: 'Lemons' },
  { pattern: /\blimes?\b/i, simpleName: 'Limes' },
  { pattern: /\bpears?\b/i, simpleName: 'Pears' },
  { pattern: /\bpeach(?:es)?\b/i, simpleName: 'Peaches' },
  { pattern: /\bplums?\b/i, simpleName: 'Plums' },
  { pattern: /\bcherr(?:y|ies)\b/i, simpleName: 'Cherries' },
  { pattern: /\bmango(?:es|s)?\b/i, simpleName: 'Mango' },
  { pattern: /\bkiwi(?:s|fruit)?\b/i, simpleName: 'Kiwi' },
  { pattern: /\bavocado(?:s|es)?\b/i, simpleName: 'Avocado' },
  { pattern: /\bwatermelon\b/i, simpleName: 'Watermelon' },
  { pattern: /\bmelon\b/i, simpleName: 'Melon' },
  { pattern: /\bpineapple\b/i, simpleName: 'Pineapple' },
  { pattern: /\bcoconut\b/i, simpleName: 'Coconut' },
  { pattern: /\bpomegranate\b/i, simpleName: 'Pomegranate' },
  { pattern: /\bfig\b/i, simpleName: 'Figs' },
  { pattern: /\bapricots?\b/i, simpleName: 'Apricots' },
  { pattern: /\bnectarine\b/i, simpleName: 'Nectarine' },
  { pattern: /\bgrapefruit\b/i, simpleName: 'Grapefruit' },
  { pattern: /\bpapaya\b/i, simpleName: 'Papaya' },
  { pattern: /\bpassion\s*fruit\b/i, simpleName: 'Passion Fruit' },
  { pattern: /\blychee\b/i, simpleName: 'Lychee' },

  // ──── Bakery & Bread ────
  { pattern: /\b(?:white|brown|whole\s*wheat|whole\s*grain|rye|sourdough|multigrain|seeded|gluten[- ]?free)\s*bread\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Bread' },
  { pattern: /\bbread\b/i, simpleName: 'Bread' },
  { pattern: /\bbaguette\b/i, simpleName: 'Baguette' },
  { pattern: /\bcroissants?\b/i, simpleName: 'Croissant' },
  { pattern: /\bbagels?\b/i, simpleName: 'Bagel' },
  { pattern: /\bpita\s*(?:bread)?\b/i, simpleName: 'Pita' },
  { pattern: /\btortilla\b/i, simpleName: 'Tortilla' },
  { pattern: /\bwraps?\b/i, simpleName: 'Wraps' },
  { pattern: /\bflatbread\b/i, simpleName: 'Flatbread' },
  { pattern: /\bnaan\b/i, simpleName: 'Naan' },
  { pattern: /\bciabatta\b/i, simpleName: 'Ciabatta' },
  { pattern: /\bfocaccia\b/i, simpleName: 'Focaccia' },
  { pattern: /\bbrioche\b/i, simpleName: 'Brioche' },

  // ──── Pasta & Grains ────
  { pattern: /\b(spaghetti|penne|fusilli|rigatoni|linguine|fettuccine|macaroni|farfalle|tagliatelle|pappardelle|orzo|ravioli|tortellini|gnocchi|lasagne?|vermicelli|bucatini|conchiglie|orecchiette)\b/i, simpleName: (m) => titleCase(m[1]) },
  { pattern: /\bpasta\b/i, simpleName: 'Pasta' },
  { pattern: /\b(basmati|jasmine|long[- ]?grain|short[- ]?grain|brown|white|wild|arborio|sushi)\s*rice\b/i, simpleName: (m) => titleCase(m[1]) + ' Rice' },
  { pattern: /\brice\b/i, simpleName: 'Rice' },
  { pattern: /\bnoodles?\b/i, simpleName: 'Noodles' },
  { pattern: /\bquinoa\b/i, simpleName: 'Quinoa' },
  { pattern: /\bcouscous\b/i, simpleName: 'Couscous' },
  { pattern: /\bbulgur\b/i, simpleName: 'Bulgur' },
  { pattern: /\boats?\b/i, simpleName: 'Oats' },
  { pattern: /\boatmeal\b/i, simpleName: 'Oatmeal' },
  { pattern: /\bgranola\b/i, simpleName: 'Granola' },
  { pattern: /\bmuesli\b/i, simpleName: 'Muesli' },
  { pattern: /\bcereal\b/i, simpleName: 'Cereal' },
  { pattern: /\bcornflakes?\b/i, simpleName: 'Cornflakes' },
  { pattern: /\bporridge\b/i, simpleName: 'Porridge' },

  // ──── Condiments & Sauces ────
  { pattern: /\btomato\s*(?:ketchup|catsup)\b/i, simpleName: 'Ketchup' },
  { pattern: /\bketchup\b/i, simpleName: 'Ketchup' },
  { pattern: /\bmayonnaise\b/i, simpleName: 'Mayonnaise' },
  { pattern: /\bmayo\b/i, simpleName: 'Mayonnaise' },
  { pattern: /\b(?:dijon|english|french|yellow|wholegrain|whole\s*grain|honey)\s*mustard\b/i, simpleName: 'Mustard' },
  { pattern: /\bmustard\b/i, simpleName: 'Mustard' },
  { pattern: /\bsoy\s*sauce\b/i, simpleName: 'Soy Sauce' },
  { pattern: /\b(?:hot|chili|pepper|tabasco|sriracha)\s*sauce\b/i, simpleName: 'Hot Sauce' },
  { pattern: /\bbbq\s*sauce\b/i, simpleName: 'BBQ Sauce' },
  { pattern: /\b(?:tomato|pasta|bolognese|marinara|alfredo|pesto|arrabiata)\s*sauce\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Sauce' },
  { pattern: /\bpesto\b/i, simpleName: 'Pesto' },
  { pattern: /\bsalsa\b/i, simpleName: 'Salsa' },
  { pattern: /\bhummus\b/i, simpleName: 'Hummus' },
  { pattern: /\bguacamole\b/i, simpleName: 'Guacamole' },
  { pattern: /\b(?:balsamic|apple\s*cider|white\s*wine|red\s*wine|rice)\s*vinegar\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Vinegar' },
  { pattern: /\bvinegar\b/i, simpleName: 'Vinegar' },
  { pattern: /\b(?:salad|caesar|ranch|italian|french|thousand\s*island)\s*dressing\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Dressing' },
  { pattern: /\bdressing\b/i, simpleName: 'Dressing' },
  { pattern: /\bteriyaki\b/i, simpleName: 'Teriyaki Sauce' },
  { pattern: /\bworcester(?:shire)?\s*sauce\b/i, simpleName: 'Worcestershire Sauce' },

  // ──── Oils ────
  { pattern: /\b(?:extra\s*virgin\s*)?olive\s*oil\b/i, simpleName: 'Olive Oil' },
  { pattern: /\b(sunflower|vegetable|coconut|sesame|canola|rapeseed|avocado|peanut|corn|walnut|flaxseed|linseed|grape\s*seed)\s*oil\b/i, simpleName: (m) => titleCase(m[1]) + ' Oil' },
  { pattern: /\bcooking\s*(?:oil|spray)\b/i, simpleName: 'Cooking Oil' },
  { pattern: /\boil\b/i, simpleName: 'Oil' },

  // ──── Chocolate / Sweets ────
  { pattern: /\b(milk|dark|white|ruby)\s*chocolate\b/i, simpleName: (m) => titleCase(m[1]) + ' Chocolate' },
  { pattern: /\bchocolate\s*(?:bar|spread|chips?|drops?)\b/i, simpleName: 'Chocolate' },
  { pattern: /\bchocolate\b/i, simpleName: 'Chocolate' },
  { pattern: /\bcandy\s*(?:bar)?\b/i, simpleName: 'Candy' },
  { pattern: /\bgummy\s*(?:bears?|worms?|candy)?\b/i, simpleName: 'Gummy Candy' },
  { pattern: /\bcookies?\b/i, simpleName: 'Cookies' },
  { pattern: /\bbiscuits?\b/i, simpleName: 'Biscuits' },
  { pattern: /\bcrackers?\b/i, simpleName: 'Crackers' },

  // ──── Snacks ────
  { pattern: /\bpotato\s*(?:chips?|crisps?)\b/i, simpleName: 'Chips' },
  { pattern: /\btortilla\s*chips?\b/i, simpleName: 'Tortilla Chips' },
  { pattern: /\bnachos?\b/i, simpleName: 'Nachos' },
  { pattern: /\bchips\b/i, simpleName: 'Chips' },
  { pattern: /\bcrisps\b/i, simpleName: 'Crisps' },
  { pattern: /\bpopcorn\b/i, simpleName: 'Popcorn' },
  { pattern: /\bpretzels?\b/i, simpleName: 'Pretzels' },
  { pattern: /\b(?:protein|energy|granola|cereal|snack|muesli)\s*bar\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Bar' },
  { pattern: /\btrail\s*mix\b/i, simpleName: 'Trail Mix' },
  { pattern: /\bnuts?\b/i, simpleName: 'Nuts' },
  { pattern: /\b(?:peanut|almond|cashew|pistachio|walnut|hazel|macadamia)s?\b/i, simpleName: (m) => titleCase(m[0].replace(/s$/, '')) + 's' },

  // ──── Canned & Preserved ────
  { pattern: /\bcanned\s*(tomato(?:es)?|beans?|corn|tuna|sardines?|chickpeas?|peas?|fruit|peach(?:es)?|pineapple|soup|salmon)\b/i, simpleName: (m) => 'Canned ' + titleCase(m[1]) },
  { pattern: /\btomato\s*(?:passata|paste|puree|purée|pulp)\b/i, simpleName: 'Tomato Paste' },
  { pattern: /\bcoconut\s*(?:milk|cream)\b/i, simpleName: (m) => 'Coconut ' + titleCase(m[0].split(/\s+/).pop()!) },
  { pattern: /\bolives?\b/i, simpleName: 'Olives' },
  { pattern: /\bpickles?\b/i, simpleName: 'Pickles' },
  { pattern: /\bcapers?\b/i, simpleName: 'Capers' },
  { pattern: /\bsauerkraut\b/i, simpleName: 'Sauerkraut' },

  // ──── Spreads & Jams ────
  { pattern: /\bpeanut\s*butter\b/i, simpleName: 'Peanut Butter' },
  { pattern: /\b(?:almond|cashew|hazelnut|sunflower\s*seed)\s*butter\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Butter' },
  { pattern: /\b(?:strawberry|raspberry|apricot|blueberry|cherry|orange|mixed\s*fruit)\s*(?:jam|jelly|preserves?|marmalade)\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Jam' },
  { pattern: /\bjam\b/i, simpleName: 'Jam' },
  { pattern: /\bjelly\b/i, simpleName: 'Jelly' },
  { pattern: /\bmarmalade\b/i, simpleName: 'Marmalade' },
  { pattern: /\bhoney\b/i, simpleName: 'Honey' },

  // ──── Baking ────
  { pattern: /\b(?:plain|self[- ]?raising|all[- ]?purpose|bread|whole\s*wheat|cake|pastry)\s*flour\b/i, simpleName: 'Flour' },
  { pattern: /\bflour\b/i, simpleName: 'Flour' },
  { pattern: /\b(?:white|brown|caster|icing|powdered|demerara|muscovado|coconut)\s*sugar\b/i, simpleName: 'Sugar' },
  { pattern: /\bsugar\b/i, simpleName: 'Sugar' },
  { pattern: /\bbaking\s*powder\b/i, simpleName: 'Baking Powder' },
  { pattern: /\bbaking\s*soda\b/i, simpleName: 'Baking Soda' },
  { pattern: /\byeast\b/i, simpleName: 'Yeast' },
  { pattern: /\bvanilla\s*(?:extract|essence|sugar|paste|bean)?\b/i, simpleName: 'Vanilla' },
  { pattern: /\bcocoa\s*powder\b/i, simpleName: 'Cocoa Powder' },
  { pattern: /\bcornstarch\b/i, simpleName: 'Cornstarch' },
  { pattern: /\bcorn\s*flour\b/i, simpleName: 'Corn Flour' },

  // ──── Legumes ────
  { pattern: /\b(?:kidney|black|white|pinto|cannellini|lima|broad|navy|butter|haricot|runner|baked)\s*beans?\b/i, simpleName: (m) => titleCase(m[0].split(/\s+/)[0]) + ' Beans' },
  { pattern: /\bbeans?\b/i, simpleName: 'Beans' },
  { pattern: /\b(?:red|green|brown|puy|beluga|yellow)\s*lentils?\b/i, simpleName: 'Lentils' },
  { pattern: /\blentils?\b/i, simpleName: 'Lentils' },
  { pattern: /\bchickpeas?\b/i, simpleName: 'Chickpeas' },
  { pattern: /\bsplit\s*peas?\b/i, simpleName: 'Split Peas' },

  // ──── Spices ────
  { pattern: /\b(?:ground|smoked|sweet|hot)\s*paprika\b/i, simpleName: 'Paprika' },
  { pattern: /\bpaprika\b/i, simpleName: 'Paprika' },
  { pattern: /\bcinnamon\b/i, simpleName: 'Cinnamon' },
  { pattern: /\bturmeric\b/i, simpleName: 'Turmeric' },
  { pattern: /\bcumin\b/i, simpleName: 'Cumin' },
  { pattern: /\boregano\b/i, simpleName: 'Oregano' },
  { pattern: /\bthyme\b/i, simpleName: 'Thyme' },
  { pattern: /\brosemary\b/i, simpleName: 'Rosemary' },
  { pattern: /\bbasil\b/i, simpleName: 'Basil' },
  { pattern: /\bparsley\b/i, simpleName: 'Parsley' },
  { pattern: /\bdill\b/i, simpleName: 'Dill' },
  { pattern: /\bcoriander\b/i, simpleName: 'Coriander' },
  { pattern: /\bcurry\s*(?:powder|paste)?\b/i, simpleName: 'Curry' },
  { pattern: /\bblack\s*pepper\b/i, simpleName: 'Black Pepper' },
  { pattern: /\b(?:sea|table|rock|himalayan|kosher)\s*salt\b/i, simpleName: 'Salt' },
  { pattern: /\bsalt\b/i, simpleName: 'Salt' },
  { pattern: /\bnutmeg\b/i, simpleName: 'Nutmeg' },
  { pattern: /\bchili\s*(?:flakes?|powder|paste)?\b/i, simpleName: 'Chili' },

  // ──── Ready Meals & Prepared ────
  { pattern: /\bpizza\b/i, simpleName: 'Pizza' },
  { pattern: /\bsoup\b/i, simpleName: 'Soup' },
  { pattern: /\bsalad\b/i, simpleName: 'Salad' },
  { pattern: /\bsandwich(?:es)?\b/i, simpleName: 'Sandwich' },
  { pattern: /\bburger\b/i, simpleName: 'Burger' },
  { pattern: /\bsushi\b/i, simpleName: 'Sushi' },
  { pattern: /\bcurry\b/i, simpleName: 'Curry' },
  { pattern: /\blasagne?\b/i, simpleName: 'Lasagna' },
  { pattern: /\bdumplings?\b/i, simpleName: 'Dumplings' },
  { pattern: /\bstir\s*fry\b/i, simpleName: 'Stir Fry' },

  // ──── Desserts & Cakes ────
  { pattern: /\bcake\b/i, simpleName: 'Cake' },
  { pattern: /\bmuffins?\b/i, simpleName: 'Muffin' },
  { pattern: /\bdonuts?\b/i, simpleName: 'Donut' },
  { pattern: /\bdoughnut\b/i, simpleName: 'Doughnut' },
  { pattern: /\bpancakes?\b/i, simpleName: 'Pancakes' },
  { pattern: /\bwaffles?\b/i, simpleName: 'Waffles' },
  { pattern: /\bpie\b/i, simpleName: 'Pie' },
  { pattern: /\btart\b/i, simpleName: 'Tart' },
  { pattern: /\bcheesecake\b/i, simpleName: 'Cheesecake' },
  { pattern: /\bbrownie\b/i, simpleName: 'Brownie' },
  { pattern: /\bpudding\b/i, simpleName: 'Pudding' },
];

/**
 * Simplify product name by removing brand names and extracting core product type
 * e.g., "Morshynska Mineral Water 1.5L" -> "Water"
 * e.g., "Coca-Cola Classic 500ml" -> "Cola"
 * e.g., "Dr. Oetker Ristorante Pizza Mozzarella 355g" -> "Pizza"
 * e.g., "Heinz Tomato Ketchup 342g" -> "Ketchup"
 * 
 * @param name - The product name to simplify
 * @returns The simplified product name
 */
export const simplifyProductName = (name: string): string => {
  if (!name) return 'Unknown Product';
  
  let simplified = name;
  
  // Normalize comma/semicolon-separated segments (common in OFF: "Milka,Mondelez")
  simplified = simplified.replace(/\s*[,;]\s*/g, ' ').trim();
  
  // Remove brand names (case-insensitive) — try longest brands first
  const sortedBrands = [...BRAND_NAMES].sort((a, b) => b.length - a.length);
  for (const brand of sortedBrands) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const brandRegex = new RegExp(`(?:^|[\\s,;.\\-])${escaped}(?=[\\s,;.\\-]|$)`, 'gi');
    simplified = simplified.replace(brandRegex, ' ').trim();
  }
  
  // Remove quantity/size info (e.g., "1.5L", "500ml", "250g", "6x330ml")
  simplified = simplified
    .replace(/\s*\d+\s*[xX×]\s*\d+(?:[.,]\d+)?\s*(?:l|L|ml|ML|g|G|kg|KG|oz|fl\.?\s*oz)\b/gi, '')
    .replace(/\s*\d+(?:[.,]\d+)?\s*(?:l|L|ml|ML|g|G|kg|KG|oz|lb|fl\.?\s*oz|cl)\b/gi, '')
    .replace(/\s*\d+(?:[.,]\d+)?\s*%\s*/g, ' ') // "3.5%"
    .trim();
  
  // Remove packaging/promo noise that cleanProductName might have missed
  for (const noisePattern of PACKAGING_NOISE_PATTERNS) {
    simplified = simplified.replace(noisePattern, ' ');
  }
  
  // Normalize whitespace before matching
  simplified = simplified.replace(/\s+/g, ' ').trim();
  
  // Brand-to-product-type inference: if the original name contains a well-known
  // brand but the simplified (brand-stripped) text has no recognisable food word,
  // infer the product type from the brand itself.
  const BRAND_PRODUCT_TYPE: Array<{ brands: RegExp; productType: string }> = [
    { brands: /\b(?:milka|cadbury|lindt|ferrero|kinder|ritter\s*sport|toblerone|hershey|ghirardelli|godiva|leonidas|côte\s*d'or|suchard)\b/i, productType: 'Chocolate' },
    { brands: /\b(?:haribo|trolli|sour\s*patch)\b/i, productType: 'Candy' },
    { brands: /\b(?:oreo|chips\s*ahoy|mcviti|digestive|leibniz)\b/i, productType: 'Cookies' },
    { brands: /\b(?:lay(?:'?s)?|pringles|doritos|cheetos|walkers|ruffles|kettle|tyrrell)\b/i, productType: 'Chips' },
    { brands: /\b(?:coca[- ]?cola|pepsi|fanta|sprite|dr\.?\s*pepper|7\s*up|mountain\s*dew|schweppes)\b/i, productType: 'Soda' },
    { brands: /\b(?:danone|activia|actimel|yakult|müller|muller|yoplait|chobani|fage|oikos|siggi)\b/i, productType: 'Yogurt' },
    { brands: /\b(?:nescafé?|lavazza|illy|starbucks|jacobs|tchibo|dallmayr)\b/i, productType: 'Coffee' },
    { brands: /\b(?:twinings|tetley|lipton|yorkshire|ahmad|pukka|pg\s*tips|clipper)\b/i, productType: 'Tea' },
    { brands: /\b(?:barilla|de\s*cecco|buitoni|rummo|voiello|divella|garofalo|rana)\b/i, productType: 'Pasta' },
  ];
  const originalLower = name.toLowerCase();
  const simplifiedHasFood = PRODUCT_TYPE_MAPPINGS.some(m => m.pattern.test(simplified));
  if (!simplifiedHasFood || simplified.length < 2) {
    for (const { brands, productType } of BRAND_PRODUCT_TYPE) {
      if (brands.test(originalLower)) {
        simplified = productType;
        break;
      }
    }
  }
  
  // Try to match known product types and simplify
  let matched = false;
  for (const mapping of PRODUCT_TYPE_MAPPINGS) {
    const match = simplified.match(mapping.pattern);
    if (match) {
      if (typeof mapping.simpleName === 'function') {
        simplified = mapping.simpleName(match);
      } else {
        simplified = mapping.simpleName;
      }
      matched = true;
      break;
    }
  }
  
  // If no mapping matched, try more aggressive cleanup:
  // strip remaining brand-looking prefixes (capitalized words before a known food word)
  if (!matched && simplified.split(/\s+/).length > 3) {
    const words = simplified.split(/\s+/);
    // Find the first word that looks like a food product (lowercase in our maps)
    const foodIdx = words.findIndex(w => {
      const lower = w.toLowerCase();
      return PRODUCT_TYPE_MAPPINGS.some(m => m.pattern.test(lower));
    });
    if (foodIdx > 0) {
      simplified = words.slice(foodIdx).join(' ');
      // Re-run mapping on the trimmed name
      for (const mapping of PRODUCT_TYPE_MAPPINGS) {
        const match = simplified.match(mapping.pattern);
        if (match) {
          simplified = typeof mapping.simpleName === 'function' ? mapping.simpleName(match) : mapping.simpleName;
          matched = true;
          break;
        }
      }
    }
  }
  
  // Clean up any remaining artifacts
  simplified = simplified
    .replace(/\s+/g, ' ')
    .replace(/^[-–—\s.,;:]+|[-–—\s.,;:]+$/g, '')
    .trim();
  
  // Remove duplicate consecutive words ("chicken chicken" → "chicken")
  simplified = simplified.replace(/\b(\w+)\s+\1\b/gi, '$1');
  
  // Capitalize properly
  if (simplified) {
    const words = simplified.split(/\s+/);
    simplified = words
      .map((word, index) => {
        const smallWords = ['a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
        if (index > 0 && smallWords.includes(word.toLowerCase())) {
          return word.toLowerCase();
        }
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }
  
  // Final safety: if simplification left us with something too short or empty, use original cleaned
  if (!simplified || simplified.length < 2) {
    return name;
  }
  
  return simplified;
};
