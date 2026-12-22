/**
 * Whether a recipe is safe for the allergies a member set in their profile.
 *
 * An allergy is not a preference, so unlike a diet it is never overridden by a
 * filter the member picked for one search: every path that recommends a recipe
 * runs its candidates through here.
 *
 * The hard part is that the two sides speak differently. The profile stores a
 * picker key ("dairy", "treeNuts"); a recipe names foods ("Mozzarella", "Skyr",
 * "Chopped walnuts"). No recipe has an ingredient called "dairy", so comparing
 * the two as text — which is what the recommendation paths did — matches
 * essentially nothing and reports every recipe as safe.
 */

import { negatesIngredient } from '../services/holoIngredientMatch.js';

/** Values that mean "no allergy", stored as a word rather than as an absence. */
const ALLERGEN_NONE = new Set(['', 'none', 'no', 'nothing', 'na']);

/** Pasta named by shape rather than as "pasta"; wheat unless the row says otherwise. */
const PASTA_SHAPES = [
  'spaghetti', 'penne', 'fettuccine', 'linguine', 'tagliatelle', 'macaroni', 'lasagna',
  'lasagne', 'ravioli', 'tortellini', 'gnocchi', 'fusilli', 'rigatoni', 'farfalle', 'udon',
  'ramen', 'vermicelli',
];
/** Baked goods and wrappers that are wheat unless the row says otherwise. */
const WHEAT_BAKES = [
  'pita', 'tortilla', 'bagel', 'croissant', 'pretzel', 'crouton', 'bun', 'baguette',
  'ciabatta', 'brioche', 'wonton', 'dough', 'pastry', 'crust',
];

/**
 * Foods that mean an allergen, per allergen.
 *
 * Keyed by the canonical allergen name (see `canonicalAllergen`). The allergen's
 * own name is always implied and is not repeated here.
 *
 * These are the names the base actually uses: an audit of it found 296 recipes
 * per 1000 naming a dairy source, of which 58 named ONLY a specific cheese or
 * derivative ("Skyr", "Ricotta", "Parmesan") with no generic word anywhere, and
 * plain "milk" — the single most obvious dairy source — appeared in 58 and was
 * absent from the knowledge base entirely.
 */
const ALLERGEN_SOURCES: Record<string, string[]> = {
  dairy: [
    'milk', 'cheese', 'butter', 'cream', 'creme fraiche', 'yogurt', 'yoghurt',
    'ghee', 'margarine', 'buttermilk', 'casein', 'whey', 'lactose', 'custard',
    'mozzarella', 'parmesan', 'parmigiano', 'feta', 'ricotta', 'mascarpone',
    'halloumi', 'paneer', 'cheddar', 'gouda', 'brie', 'gruyere', 'pecorino',
    'provolone', 'manchego', 'burrata', 'kefir', 'quark', 'skyr', 'labneh',
    'condensed milk', 'evaporated milk', 'ice cream', 'chocolate',
  ],
  eggs: ['egg', 'mayonnaise', 'mayo', 'aioli', 'meringue', 'albumen', 'lecithin'],
  soy: [
    'soy', 'soya', 'soybean', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari',
    'soy sauce', 'hoisin', 'teriyaki', 'natto', 'lecithin',
  ],
  peanuts: ['peanut', 'groundnut', 'arachis'],
  'tree nuts': [
    'almond', 'walnut', 'cashew', 'pistachio', 'hazelnut', 'pecan', 'brazil nut',
    'macadamia', 'pine nut', 'chestnut', 'praline', 'marzipan', 'nutella',
    'frangipane', 'amaretto',
  ],
  gluten: [
    'wheat', 'flour', 'bread', 'breadcrumbs', 'panko', 'pasta', 'noodles',
    'couscous', 'semolina', 'bulgur', 'farro', 'spelt', 'barley', 'rye', 'malt',
    'seitan', 'cracker', 'phyllo', 'filo', 'puff pastry', 'soy sauce', 'orzo',
    ...PASTA_SHAPES, ...WHEAT_BAKES,
  ],
  wheat: [
    'flour', 'bread', 'breadcrumbs', 'panko', 'pasta', 'noodles', 'couscous',
    'semolina', 'bulgur', 'farro', 'spelt', 'seitan', 'cracker', 'orzo',
    ...PASTA_SHAPES, ...WHEAT_BAKES,
  ],
  fish: [
    'anchovy', 'anchovies', 'sardine', 'tuna', 'salmon', 'cod', 'haddock',
    'mackerel', 'herring', 'trout', 'halibut', 'tilapia', 'sea bass', 'pollock',
    'fish sauce', 'worcestershire', 'surimi', 'caviar', 'roe',
  ],
  // EU labelling separates crustaceans from molluscs; "shellfish" stays as
  // the union for the members who picked it before the split existed.
  crustaceans: [
    'shrimp', 'prawn', 'crab', 'lobster', 'crayfish', 'langoustine', 'krill',
    'scampi',
  ],
  molluscs: [
    'mussel', 'clam', 'oyster', 'scallop', 'squid', 'calamari', 'octopus',
    'cuttlefish', 'snail', 'escargot', 'abalone', 'whelk', 'cockle',
  ],
  shellfish: [
    'shrimp', 'prawn', 'crab', 'lobster', 'crayfish', 'langoustine', 'krill',
    'scampi', 'mussel', 'clam', 'oyster', 'scallop', 'squid', 'calamari',
    'octopus', 'cuttlefish', 'snail', 'escargot', 'abalone', 'whelk', 'cockle',
  ],
  sesame: ['sesame', 'tahini', 'halva', 'benne', 'gomashio'],
  mustard: ['mustard', 'dijon'],
  sulfites: ['sulfite', 'sulphite', 'wine', 'vinegar of wine'],
  // The rest of the EU 14
  celery: ['celery', 'celeriac'],
  lupin: ['lupin', 'lupine', 'lupini'],
  // Grains, starches and legumes
  corn: [
    'corn', 'maize', 'cornstarch', 'cornflour', 'cornmeal', 'cornflakes',
    'sweetcorn', 'polenta', 'popcorn', 'corn syrup', 'masa', 'grits', 'hominy',
  ],
  buckwheat: ['buckwheat', 'soba', 'kasha'],
  oats: ['oat', 'oats', 'oatmeal', 'porridge', 'granola', 'muesli'],
  rice: ['rice', 'arborio', 'basmati', 'jasmine rice', 'risotto', 'rice noodles', 'rice paper', 'mochi'],
  legumes: [
    'bean', 'lentil', 'chickpea', 'garbanzo', 'pea', 'hummus', 'falafel',
    'edamame', 'soy', 'soya', 'tofu', 'tempeh', 'peanut', 'lupin', 'dal', 'dhal',
  ],
  // Vegetables
  nightshades: [
    'tomato', 'potato', 'eggplant', 'aubergine', 'bell pepper', 'red pepper',
    'green pepper', 'yellow pepper', 'sweet pepper', 'chili', 'chilli',
    'chile', 'jalapeno', 'jalapeño', 'paprika', 'cayenne', 'capsicum',
    'pimento', 'pimiento', 'goji', 'tomatillo', 'pepper flakes', 'tabasco',
    'sriracha', 'harissa', 'ketchup', 'salsa', 'marinara', 'passata',
  ],
  tomatoes: ['tomato', 'passata', 'marinara', 'ketchup', 'salsa', 'sun-dried tomatoes'],
  alliums: ['onion', 'garlic', 'leek', 'shallot', 'chive', 'scallion', 'spring onion'],
  mushrooms: [
    'mushroom', 'shiitake', 'portobello', 'portabella', 'porcini', 'chanterelle',
    'truffle', 'enoki', 'cremini', 'crimini', 'champignon', 'morel', 'maitake',
  ],
  // Fruit
  citrus: [
    'lemon', 'lime', 'orange', 'grapefruit', 'mandarin', 'clementine', 'tangerine',
    'yuzu', 'bergamot', 'pomelo', 'kumquat', 'citron',
  ],
  strawberries: ['strawberry'],
  kiwi: ['kiwifruit'],
  bananas: ['banana', 'plantain'],
  avocado: ['guacamole'],
  mango: ['amchur'],
  pineapple: [],
  'stone fruit': ['peach', 'nectarine', 'apricot', 'plum', 'cherry', 'cherries', 'prune', 'damson', 'mirabelle'],
  apples: ['apple', 'applesauce', 'cider'],
  melon: ['watermelon', 'cantaloupe', 'honeydew', 'galia'],
  coconut: ['coconut', 'copra'],
  // Other foods
  chocolate: ['cocoa', 'cacao', 'nutella'],
  caffeine: ['coffee', 'espresso', 'matcha', 'green tea', 'black tea', 'cola', 'guarana', 'yerba mate'],
  yeast: ['yeast', 'sourdough', 'bread', 'brioche', 'baguette', 'focaccia', 'pizza dough', 'beer', 'marmite', 'vegemite'],
  gelatin: ['gelatin', 'gelatine', 'jello', 'marshmallow', 'gummy', 'aspic', 'collagen'],
  honey: ['honeycomb', 'mead'],
  seeds: [
    'sunflower seed', 'pumpkin seed', 'pepitas', 'poppy seed', 'flaxseed',
    'flax seed', 'linseed', 'chia', 'hemp seed', 'hemp heart', 'sesame', 'tahini',
    'nigella', 'seed butter', 'mixed seeds',
  ],
  alcohol: [
    'wine', 'beer', 'vodka', 'rum', 'brandy', 'cognac', 'whisky', 'whiskey',
    'bourbon', 'gin', 'tequila', 'liqueur', 'sherry', 'port wine', 'marsala',
    'vermouth', 'sake', 'mirin', 'kirsch', 'amaretto', 'kahlua', 'baileys',
    'champagne', 'prosecco', 'cider', 'shaoxing', 'grand marnier', 'cointreau',
    'triple sec', 'ouzo', 'calvados', 'limoncello',
  ],
  // Meat
  pork: [
    'pork', 'bacon', 'ham', 'prosciutto', 'pancetta', 'guanciale', 'lard',
    'chorizo', 'salami', 'pepperoni', 'sausage', 'mortadella', 'speck',
    'bratwurst', 'hot dog', 'gelatin', 'gelatine',
  ],
  'red meat': [
    'beef', 'steak', 'lamb', 'mutton', 'veal', 'venison', 'bison', 'pork',
    'bacon', 'ham', 'burger', 'meatball', 'sausage', 'brisket', 'spare ribs',
    'short ribs', 'back ribs', 'chorizo', 'salami', 'pepperoni', 'prosciutto', 'pancetta', 'lard',
    'tallow', 'suet', 'gelatin', 'gelatine', 'ground meat', 'minced meat',
  ],
  poultry: ['chicken', 'turkey', 'duck', 'goose', 'quail', 'poussin', 'hen', 'drumstick'],
  // Intolerances with a food list of their own
  histamine: [
    'aged cheese', 'parmesan', 'parmigiano', 'pecorino', 'blue cheese',
    'gorgonzola', 'roquefort', 'cheddar', 'gouda', 'camembert', 'brie',
    'sauerkraut', 'kimchi', 'kombucha', 'soy sauce', 'tamari', 'miso',
    'fish sauce', 'vinegar', 'wine', 'beer', 'champagne', 'salami', 'pepperoni',
    'prosciutto', 'bacon', 'ham', 'smoked', 'cured', 'canned tuna', 'anchovy',
    'anchovies', 'sardine', 'mackerel', 'tomato', 'spinach', 'eggplant',
    'aubergine', 'avocado', 'strawberry', 'strawberries', 'pineapple', 'banana',
    'papaya', 'chocolate', 'cocoa', 'yeast', 'shrimp', 'prawn', 'crab',
    'lobster', 'mussel', 'walnut', 'cashew', 'peanut', 'tempeh', 'natto',
    'yogurt', 'yoghurt', 'kefir', 'buttermilk', 'sour cream', 'pickle',
    'pickled', 'olive', 'dried fruit',
  ],
};

/**
 * Phrases that contain a source word without being the source, per allergen:
 * a sweet potato is not a nightshade, an oyster mushroom is not a mollusc,
 * wine vinegar is not alcohol. Removed from the text before that allergen's
 * sources are matched. Kept per allergen because the same phrase can be a
 * real source of another one (wine vinegar still carries sulfites).
 */
const FALSE_FRIENDS: Record<string, string[]> = {
  nightshades: ['sweet potato', 'black pepper', 'white pepper', 'peppercorn'],
  'stone fruit': ['cherry tomato'],
  molluscs: ['oyster mushroom'],
  shellfish: ['oyster mushroom'],
  mushrooms: ['chocolate truffle'],
  alcohol: ['wine vinegar', 'cider vinegar', 'non-alcoholic', 'alcohol-free'],
  citrus: ['lemon balm'],
  caffeine: ['decaffeinated coffee', 'decaf coffee', 'decaf espresso', 'decaf tea', 'decaffeinated'],
  legumes: ['vanilla bean', 'coffee bean', 'cocoa bean'],
  poultry: ['chicken of the woods', 'hen of the woods'],
  'red meat': ['beefsteak tomato'],
  histamine: ['olive oil'],
};

/**
 * Plant foods named "<plant> <dairy word>" that are not the dairy word.
 *
 * "Almond butter" and "coconut milk" are not dairy, so the dairy source words
 * are removed from the text when preceded by one of these before matching.
 * Applies to the gluten sources too, where "rice flour" and "chickpea pasta"
 * are the same shape of false positive.
 */
const PLANT_QUALIFIERS = [
  'coconut', 'almond', 'soy', 'soya', 'oat', 'rice', 'cashew', 'hemp', 'pea',
  'plant', 'peanut', 'hazelnut', 'macadamia', 'flax', 'sunflower', 'cocoa',
  'shea', 'nut', 'vegan', 'chickpea', 'lentil', 'corn', 'buckwheat', 'quinoa',
  'cassava', 'tapioca', 'walnut', 'sesame',
];

/** Source words that have plant-based namesakes and so need the qualifier check. */
const QUALIFIABLE_SOURCES = [
  'milk', 'cream', 'butter', 'cheese', 'yogurt', 'yoghurt', 'ghee', 'margarine',
  'mozzarella', 'parmesan', 'feta', 'ricotta', 'flour', 'pasta', 'noodles',
  'bread', 'breadcrumbs', 'cracker', 'tortilla', 'vermicelli', 'crust', 'dough',
];

/** The spellings of one allergen that all mean the same allergen. */
const ALLERGEN_ALIASES: Record<string, string> = {
  'tree nut': 'tree nuts',
  treenuts: 'tree nuts',
  nuts: 'tree nuts',
  nut: 'tree nuts',
  peanut: 'peanuts',
  groundnuts: 'peanuts',
  milk: 'dairy',
  lactose: 'dairy',
  casein: 'dairy',
  egg: 'eggs',
  soya: 'soy',
  soybeans: 'soy',
  crustacean: 'crustaceans',
  mollusc: 'molluscs',
  mollusk: 'molluscs',
  mollusks: 'molluscs',
  'shell fish': 'shellfish',
  sulphites: 'sulfites',
  sulphur: 'sulfites',
  seafood: 'fish',
  celeriac: 'celery',
  lupine: 'lupin',
  lupins: 'lupin',
  maize: 'corn',
  oat: 'oats',
  legume: 'legumes',
  pulses: 'legumes',
  nightshade: 'nightshades',
  tomato: 'tomatoes',
  allium: 'alliums',
  onion: 'alliums',
  garlic: 'alliums',
  mushroom: 'mushrooms',
  strawberry: 'strawberries',
  banana: 'bananas',
  kiwifruit: 'kiwi',
  avocados: 'avocado',
  mangoes: 'mango',
  mangos: 'mango',
  'stone fruits': 'stone fruit',
  apple: 'apples',
  melons: 'melon',
  coconuts: 'coconut',
  cocoa: 'chocolate',
  coffee: 'caffeine',
  seed: 'seeds',
  beef: 'red meat',
  'alpha gal': 'red meat',
  chicken: 'poultry',
  ethanol: 'alcohol',
  'high histamine': 'histamine',
  gelatine: 'gelatin',
};

/**
 * The allergen name this module reasons about, or '' when the value means none.
 *
 * Folds the three spellings the same allergen arrives in: the profile picker's
 * camelCase key ("treeNuts"), the base's snake_case tag ("tree_nuts") and the
 * display strings older profile rows still hold ("Tree Nuts").
 */
export function canonicalAllergen(value: string | null | undefined): string {
  const spaced = String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (ALLERGEN_NONE.has(spaced)) return '';
  return ALLERGEN_ALIASES[spaced] || spaced;
}

/** The member's allergies, canonicalized and de-duplicated. */
export function profileAllergens(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const out = new Set<string>();
  for (const value of values) {
    const canonical = canonicalAllergen(typeof value === 'string' ? value : '');
    if (canonical) out.add(canonical);
  }
  return [...out];
}

/** True if `term` appears as a whole word in `text`, tolerating a plural "s" / "es" ("tomatoes", "peaches"). */
function containsWord(text: string, term: string): boolean {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return false;
  return new RegExp(`(?:^|[^a-z])${escaped}(?:es|s)?(?:[^a-z]|$)`, 'i').test(text);
}

/** Remove the phrases that only look like a source of this allergen (see FALSE_FRIENDS). */
function stripFalseFriends(text: string, canonical: string): string {
  const phrases = FALSE_FRIENDS[canonical];
  if (!phrases || !text) return text;
  let out = text;
  for (const phrase of phrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?:^|(?<=[^a-z]))${escaped}(?:es|s)?(?=[^a-z]|$)`, 'gi'), ' ');
  }
  return out;
}

/** Remove "<plant> <source>" phrases, so "almond butter" stops reading as butter. */
function stripPlantQualified(text: string): string {
  const qualifier = `(?:${PLANT_QUALIFIERS.join('|')})`;
  const source = `(?:${QUALIFIABLE_SOURCES.join('|')})`;
  return text.replace(new RegExp(`\\b${qualifier}[\\s-]+${source}s?\\b`, 'gi'), ' ');
}

/**
 * Whether one ingredient means one allergen.
 *
 * The allergen's own name counts, and so does any food that is a source of it —
 * that second half is what makes a "dairy" allergy see "Mozzarella".
 */
export function ingredientImpliesAllergen(ingredient: string, allergen: string): boolean {
  const canonical = canonicalAllergen(allergen);
  const text = stripFalseFriends(String(ingredient || '').toLowerCase(), canonical);
  if (!text.trim() || !canonical) return false;

  const stripped = stripPlantQualified(text);
  if (containsWord(stripped, canonical)) return true;

  for (const source of ALLERGEN_SOURCES[canonical] || []) {
    const haystack = QUALIFIABLE_SOURCES.includes(source) ? stripped : text;
    if (containsWord(haystack, source)) return true;
  }
  return false;
}

/**
 * The first allergen an ingredient list breaks, or null when it breaks none.
 *
 * Returns the pair rather than a boolean so the caller can say which ingredient
 * of which recipe was the problem — a filter that silently drops recipes is
 * impossible to tell apart from an empty base.
 *
 * A name that advertises the absence of the allergen ("Gluten-free flour",
 * "dairy-free cheese") is not a source of it, or the members who most need
 * those recipes would be the ones denied them.
 */
export function firstAllergenConflict(
  ingredientNames: string[],
  allergens: string[]
): { allergen: string; ingredient: string } | null {
  if (allergens.length === 0) return null;
  for (const ingredient of ingredientNames) {
    if (!ingredient) continue;
    for (const allergen of allergens) {
      if (!ingredientImpliesAllergen(ingredient, allergen)) continue;
      if (negatesIngredient(ingredient, allergen)) continue;
      return { allergen, ingredient };
    }
  }
  return null;
}

/**
 * The first ingredient that names one of `words`, or null.
 *
 * Same rules as the allergen check — whole words, plural tolerant, a plant
 * qualifier ("coconut cream") does not count, and neither does a negation
 * ("sugar-free jam"). Used by the diet rules in `recipes/diets.ts`, which
 * exclude foods that are not allergens (sugar, starches, cured meat).
 */
export function firstWordConflict(
  ingredientNames: string[],
  words: readonly string[]
): { word: string; ingredient: string } | null {
  if (words.length === 0) return null;
  for (const ingredient of ingredientNames) {
    const text = String(ingredient || '').toLowerCase();
    if (!text.trim()) continue;
    // "sugar-free jam" is the substitute the rule asks for, not a hit on "jam".
    if (/\b(?:no|without|free)\b/.test(text) && words.some((word) => negatesIngredient(text, word))) continue;
    const stripped = stripPlantQualified(text);
    for (const word of words) {
      const haystack = QUALIFIABLE_SOURCES.includes(word) ? stripped : text;
      if (containsWord(haystack, word)) return { word, ingredient };
    }
  }
  return null;
}

/** The English names to test a recipe by, preferring base names over translated ones. */
export function recipeIngredientNames(recipe: {
  base_ingredients?: unknown;
  ingredients?: unknown;
}): string[] {
  const rows = (Array.isArray(recipe.base_ingredients) && recipe.base_ingredients.length > 0
    ? recipe.base_ingredients
    : recipe.ingredients) as unknown;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row: any) =>
      typeof row === 'string' ? row : String(row?.name || row?.ingredient || row?.item || '')
    )
    .map((name) => name.toLowerCase().trim())
    .filter(Boolean);
}
