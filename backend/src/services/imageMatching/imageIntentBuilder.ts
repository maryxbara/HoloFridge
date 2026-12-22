/**
 * Image Intent Builder
 * 
 * Builds search intents from recipe metadata for image matching.
 * Uses the dish dictionary for canonical dish matching and token extraction.
 */

import {
  DISH_DICTIONARY,
  GLOBAL_NEGATIVES,
  findDishByTitle,
  DishDefinition,
  DishFormat,
  DishCategory,
} from '../../config/dishDictionary.js';
import { ImageIntent, RecipeForMatching } from './types.js';

/**
 * Normalize a string for token matching
 */
function normalizeToken(s: string): string {
  return (s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Tokenize a string into words
 */
function tokenize(s: string): string[] {
  return normalizeToken(s)
    .split(' ')
    .filter(t => t.length > 2);
}

/**
 * Extract ingredient names from recipe ingredients array
 */
function extractIngredientNames(ingredients: RecipeForMatching['ingredients']): string[] {
  if (!Array.isArray(ingredients)) return [];
  
  return ingredients
    .map(ing => {
      const name = ing?.canonical_name || ing?.name || '';
      return normalizeToken(name);
    })
    .filter(name => name.length > 0);
}

/**
 * Get top N most visually significant ingredients
 * Filters out non-visual ingredients like salt, water, oil, etc.
 */
function getTopVisualIngredients(ingredients: string[], limit: number = 5): string[] {
  const nonVisual = new Set([
    'salt', 'pepper', 'black pepper', 'white pepper',
    'water', 'oil', 'vegetable oil', 'olive oil', 'canola oil', 'cooking oil',
    'flour', 'all purpose flour', 'wheat flour', 'bread flour',
    'sugar', 'brown sugar', 'white sugar', 'powdered sugar',
    'baking powder', 'baking soda', 'yeast',
    'vanilla', 'vanilla extract',
    'butter', 'margarine', 'shortening',
    'milk', 'cream', 'heavy cream',
    'egg', 'eggs', 'egg white', 'egg yolk',
    'stock', 'broth', 'chicken stock', 'beef stock',
    'wine', 'white wine', 'red wine',
    'vinegar', 'soy sauce', 'fish sauce',
    'garlic', 'onion', // too common
  ]);
  
  // Visual bias - ingredients that photograph well
  const visualBias = new Set([
    'tomato', 'tomatoes', 'basil', 'mozzarella', 'cheese', 'parmesan',
    'chicken', 'beef', 'pork', 'salmon', 'shrimp', 'fish',
    'avocado', 'lettuce', 'spinach', 'kale',
    'potato', 'potatoes', 'rice', 'pasta', 'noodles',
    'mushroom', 'mushrooms', 'bell pepper', 'peppers',
    'bacon', 'ham', 'sausage',
    'lemon', 'lime', 'orange',
    'strawberry', 'blueberry', 'raspberry', 'berry',
    'chocolate', 'cocoa', 'caramel',
    'cream cheese', 'feta', 'goat cheese',
  ]);
  
  const filtered = ingredients.filter(ing => !nonVisual.has(ing.toLowerCase()));
  
  // Sort by visual bias (prioritize visually distinct ingredients)
  const sorted = filtered.sort((a, b) => {
    const aVisual = visualBias.has(a.toLowerCase()) ? 1 : 0;
    const bVisual = visualBias.has(b.toLowerCase()) ? 1 : 0;
    return bVisual - aVisual;
  });
  
  // De-duplicate
  const seen = new Set<string>();
  const result: string[] = [];
  for (const ing of sorted) {
    const key = ing.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(ing);
    }
    if (result.length >= limit) break;
  }
  
  return result;
}

/**
 * Detect dish format from title and meal type
 */
function detectDishFormat(title: string, mealType?: string | null): DishFormat | null {
  const t = (title || '').toLowerCase();
  const m = (mealType || '').toLowerCase();
  
  const formatRules: Array<[RegExp, DishFormat]> = [
    [/taco|tacos/, 'wrap'],
    [/pizza/, 'pizza_round'],
    [/ramen|pho|noodle soup/, 'soup_bowl'],
    [/soup|stew|chowder|bisque/, 'soup_bowl'],
    [/salad/, 'salad_bowl'],
    [/burger/, 'plate'],
    [/sandwich|panini|toast|sub/, 'sandwich'],
    [/pasta|spaghetti|penne|lasagna|ravioli|gnocchi|fettuccine/, 'plate'],
    [/curry|dal|masala/, 'bowl'],
    [/sushi/, 'sushi_plate'],
    [/cake|brownie|pie|tart|cookie/, 'dessert_plate'],
    [/pancake|pancakes/, 'stack'],
    [/waffle|waffles/, 'plate'],
    [/omelet|omelette/, 'plate'],
    [/wrap|burrito|shawarma|gyro/, 'wrap'],
    [/bowl/, 'bowl'],
    [/casserole|bake|gratin/, 'baking_dish'],
    [/stir fry|fried rice/, 'plate'],
    [/risotto|paella/, 'plate'],
    [/ice cream|sundae/, 'bowl'],
    [/smoothie|shake/, 'glass'],
  ];
  
  for (const [re, fmt] of formatRules) {
    if (re.test(t)) return fmt;
  }
  
  if (m === 'dessert') return 'dessert_plate';
  if (m === 'breakfast') return 'plate';
  if (m === 'soup') return 'soup_bowl';
  if (m === 'salad') return 'salad_bowl';
  
  return 'plate'; // default
}

/**
 * Detect dish category from title and meal type
 */
function detectDishCategory(title: string, mealType?: string | null): DishCategory | null {
  const t = (title || '').toLowerCase();
  const m = (mealType || '').toLowerCase();
  
  const categoryRules: Array<[RegExp, DishCategory]> = [
    [/salad/, 'salad'],
    [/soup|stew|chowder|bisque/, 'soup'],
    [/pasta|spaghetti|penne|lasagna|ravioli|gnocchi|fettuccine|carbonara|alfredo/, 'pasta'],
    [/rice|risotto|paella|biryani|fried rice/, 'rice'],
    [/chicken|turkey|duck/, 'poultry'],
    [/beef|steak|burger|meatball|meatloaf/, 'meat'],
    [/pork|bacon|ham/, 'meat'],
    [/lamb|mutton/, 'meat'],
    [/fish|salmon|tuna|cod|tilapia/, 'seafood'],
    [/shrimp|lobster|crab|clam|mussel|oyster/, 'seafood'],
    [/pizza/, 'pizza'],
    [/burger/, 'burger'],
    [/taco|burrito|enchilada|quesadilla|nachos/, 'taco'],
    [/sandwich|panini|sub|hoagie/, 'sandwich'],
    [/sushi|ramen|pho|pad thai|lo mein/, 'asian'],
    [/curry|masala|dal|biryani|tikka|tandoori/, 'indian'],
    [/hummus|falafel|shawarma|kebab/, 'middle_eastern'],
    [/pancake|waffle|french toast|eggs|omelette|breakfast/, 'breakfast'],
    [/cake|pie|brownie|cookie|ice cream|dessert|chocolate/, 'dessert'],
    [/bread|muffin|scone|croissant/, 'baked'],
    [/fries|mashed|potato|side/, 'side'],
    [/appetizer|dip|wings|spring roll/, 'appetizer'],
    [/vegan|tofu|tempeh/, 'vegan'],
    [/vegetarian|veggie/, 'vegetarian'],
  ];
  
  for (const [re, cat] of categoryRules) {
    if (re.test(t)) return cat;
  }
  
  // Fallback to meal type
  if (m === 'breakfast') return 'breakfast';
  if (m === 'dessert') return 'dessert';
  if (m === 'appetizer' || m === 'starter') return 'appetizer';
  if (m === 'side' || m === 'side dish') return 'side';
  
  return null;
}

/**
 * Build category-based negative tokens
 */
function getCategoryNegatives(category: DishCategory | null): string[] {
  if (!category) return [];
  
  const categoryNegatives: Record<DishCategory, string[]> = {
    salad: ['soup', 'pasta', 'pizza', 'burger', 'sandwich', 'steak', 'dessert'],
    soup: ['salad', 'pasta', 'pizza', 'burger', 'sandwich', 'steak', 'dessert', 'dry dish'],
    pasta: ['soup', 'salad', 'pizza', 'burger', 'rice', 'sandwich'],
    rice: ['pasta', 'noodles', 'soup', 'salad', 'pizza'],
    meat: ['vegetarian', 'vegan', 'tofu', 'fish', 'seafood'],
    poultry: ['beef', 'pork', 'fish', 'seafood', 'vegetarian', 'vegan'],
    seafood: ['chicken', 'beef', 'pork', 'vegetarian', 'vegan'],
    vegetarian: ['meat', 'chicken', 'beef', 'pork', 'fish'],
    vegan: ['meat', 'chicken', 'beef', 'pork', 'fish', 'cheese', 'egg', 'dairy'],
    sandwich: ['soup', 'salad', 'pasta', 'pizza', 'rice'],
    pizza: ['pasta', 'soup', 'salad', 'burger', 'sandwich'],
    burger: ['pizza', 'pasta', 'soup', 'salad', 'sandwich'],
    taco: ['pizza', 'pasta', 'soup', 'burger', 'asian'],
    asian: ['mexican', 'italian', 'indian', 'middle eastern'],
    indian: ['mexican', 'italian', 'asian', 'american'],
    middle_eastern: ['mexican', 'italian', 'asian', 'american'],
    eastern_european: ['mexican', 'italian', 'asian', 'indian', 'middle eastern'],
    breakfast: ['dinner', 'lunch', 'dessert'],
    dessert: ['main course', 'savory', 'meat', 'vegetable'],
    baked: ['fried', 'grilled', 'raw'],
    side: ['main course', 'dessert'],
    appetizer: ['main course', 'dessert', 'breakfast'],
    beverage: ['food', 'dish', 'meal'],
  };
  
  return categoryNegatives[category] || [];
}

/**
 * Build search query from intent components
 * Focus on the dish name - stock photo APIs work best with simple dish names
 */
function buildSearchQuery(
  canonicalDish: string | null,
  title: string,
  topIngredients: string[],
  cuisine: string
): string {
  // Use canonical dish name if available, otherwise clean the title
  let query: string;
  
  if (canonicalDish) {
    query = canonicalDish;
  } else {
    // Clean the title - remove parenthetical notes, roman numerals, extra details
    query = title
      .replace(/\([^)]*\)/g, '') // Remove parentheses content
      .replace(/\[[^\]]*\]/g, '') // Remove brackets content
      .replace(/\s+(I{1,3}|IV|V|VI{0,3}|IX|X)$/i, '') // Remove roman numerals at end
      .replace(/\s+\d+$/, '') // Remove numbers at end
      .replace(/with\s+.*/i, '') // Remove "with ..." suffix
      .replace(/and\s+.*/i, '') // Remove "and ..." suffix (keep first part)
      .replace(/\s+-\s+.*/i, '') // Remove " - ..." suffix
      .replace(/\s+/g, ' ')
      .trim();
  }
  
  // If query is too short or generic, use full cleaned title
  if (query.length < 4) {
    query = title
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+(I{1,3}|IV|V|VI{0,3}|IX|X)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  
  return query;
}

/**
 * Build image intent from recipe metadata
 */
export function buildImageIntent(recipe: RecipeForMatching): ImageIntent {
  // Try to match against dish dictionary
  const dishMatch = findDishByTitle(recipe.title);
  
  // Extract ingredient names
  const allIngredients = extractIngredientNames(recipe.ingredients);
  const topIngredients = getTopVisualIngredients(allIngredients);
  
  // Determine cuisine
  const cuisine = recipe.cuisine || 'international';
  
  // Determine meal type
  const mealType = recipe.mealType || 'main';
  
  let canonicalDish: string | null = null;
  let canonicalDishKey: string | null = null;
  let positiveTokens: string[] = [];
  let negativeTokens: string[] = [];
  let optionalTokens: string[] = [];
  let dishFormat: DishFormat | null = null;
  let dishCategory: DishCategory | null = null;
  
  if (dishMatch) {
    // Use dictionary definition
    const { key, dish } = dishMatch;
    canonicalDish = dish.canonical;
    canonicalDishKey = key;
    positiveTokens = [
      dish.canonical.toLowerCase(),
      ...dish.aliases.map(a => a.toLowerCase()),
      ...dish.requiredVisual.map(v => v.toLowerCase()),
    ];
    negativeTokens = [
      ...dish.negatives.map(n => n.toLowerCase()),
      ...GLOBAL_NEGATIVES,
    ];
    optionalTokens = dish.optionalVisual.map(v => v.toLowerCase());
    dishFormat = dish.format;
    dishCategory = dish.category;
  } else {
    // Fallback: build intent from recipe metadata
    canonicalDish = null;
    canonicalDishKey = null;
    
    // Positive tokens from title and ingredients
    const titleTokens = tokenize(recipe.title);
    positiveTokens = [
      ...titleTokens,
      ...topIngredients.map(i => i.toLowerCase()),
    ];
    
    // Detect format and category
    dishFormat = detectDishFormat(recipe.title, recipe.mealType);
    dishCategory = detectDishCategory(recipe.title, recipe.mealType);
    
    // Build negatives from category
    const categoryNegs = getCategoryNegatives(dishCategory);
    negativeTokens = [
      ...categoryNegs,
      ...GLOBAL_NEGATIVES,
    ];
    
    // Optional tokens from remaining ingredients
    optionalTokens = allIngredients
      .filter(i => !topIngredients.includes(i))
      .slice(0, 5)
      .map(i => i.toLowerCase());
  }
  
  // De-duplicate tokens
  positiveTokens = [...new Set(positiveTokens)];
  negativeTokens = [...new Set(negativeTokens)];
  optionalTokens = [...new Set(optionalTokens)];
  
  // Build search query
  const searchQuery = buildSearchQuery(
    canonicalDish,
    recipe.title,
    topIngredients,
    cuisine
  );
  
  return {
    recipeId: recipe.id,
    recipeTitle: recipe.title,
    canonicalDish,
    canonicalDishKey,
    positiveTokens,
    negativeTokens,
    optionalTokens,
    cuisine,
    mealType,
    dishFormat,
    dishCategory,
    searchQuery,
    topIngredients,
  };
}

/**
 * Build multiple search queries for better coverage
 * Returns primary query and alternative queries
 */
export function buildSearchQueries(intent: ImageIntent): string[] {
  const queries: string[] = [intent.searchQuery];
  
  // Alternative 1: Just the dish name
  if (intent.canonicalDish) {
    queries.push(`${intent.canonicalDish} food`);
  }
  
  // Alternative 2: Dish + cuisine
  if (intent.canonicalDish && intent.cuisine !== 'international') {
    queries.push(`${intent.cuisine} ${intent.canonicalDish}`);
  }
  
  // Alternative 3: Title + main ingredient
  if (intent.topIngredients.length > 0) {
    queries.push(`${intent.recipeTitle} ${intent.topIngredients[0]}`);
  }
  
  // De-duplicate
  return [...new Set(queries)];
}

/**
 * Check if a candidate should be hard-rejected based on negatives
 */
export function checkHardReject(
  candidateTags: string[],
  candidateAlt: string,
  candidateDesc: string,
  negativeTokens: string[]
): { reject: boolean; reason?: string } {
  const allText = [
    ...candidateTags,
    candidateAlt,
    candidateDesc,
  ].join(' ').toLowerCase();
  
  // Critical negatives that should always reject
  const criticalNegatives = [
    'raw meat', 'dog food', 'cat food', 'pet food',
    'watermark', 'logo', 'text overlay',
    'collage', 'infographic', 'recipe card',
    'step by step', 'process', 'ingredients on table',
    'hands', 'person', 'chef', 'kitchen interior',
  ];
  
  for (const neg of criticalNegatives) {
    if (allText.includes(neg)) {
      return { reject: true, reason: `Critical negative: ${neg}` };
    }
  }
  
  // Check dish-specific negatives
  for (const neg of negativeTokens) {
    // Only hard reject if the negative is a dish name (not a generic term)
    const dishNegatives = Object.values(DISH_DICTIONARY)
      .flatMap(d => [d.canonical.toLowerCase(), ...d.aliases.map(a => a.toLowerCase())]);
    
    if (dishNegatives.includes(neg) && allText.includes(neg)) {
      return { reject: true, reason: `Wrong dish type: ${neg}` };
    }
  }
  
  return { reject: false };
}
