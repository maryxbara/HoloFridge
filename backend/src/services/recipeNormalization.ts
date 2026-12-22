/**
 * Recipe Normalization Service
 * 
 * Normalizes imported recipes for consistency:
 * - Unit conversion (to metric)
 * - Title standardization
 * - Ingredient canonicalization
 * - Auto-tagging (cuisine, meal type, diet type, allergens, difficulty)
 * - Step formatting
 */

import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { normalizeWithWikidata, detectCuisineFromWikidata } from '../config/wikidataIngredients.js';

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Unit conversion map (to metric)
const UNIT_CONVERSIONS: Record<string, { metric: string; factor: number }> = {
  // Volume
  'cup': { metric: 'ml', factor: 236.588 },
  'cups': { metric: 'ml', factor: 236.588 },
  'tbsp': { metric: 'ml', factor: 14.787 },
  'tablespoon': { metric: 'ml', factor: 14.787 },
  'tablespoons': { metric: 'ml', factor: 14.787 },
  'tsp': { metric: 'ml', factor: 4.929 },
  'teaspoon': { metric: 'ml', factor: 4.929 },
  'teaspoons': { metric: 'ml', factor: 4.929 },
  'fl oz': { metric: 'ml', factor: 29.574 },
  'fluid ounce': { metric: 'ml', factor: 29.574 },
  'pint': { metric: 'ml', factor: 473.176 },
  'pints': { metric: 'ml', factor: 473.176 },
  'quart': { metric: 'ml', factor: 946.353 },
  'quarts': { metric: 'ml', factor: 946.353 },
  'gallon': { metric: 'l', factor: 3.785 },
  'gallons': { metric: 'l', factor: 3.785 },
  // Weight
  'oz': { metric: 'g', factor: 28.35 },
  'ounce': { metric: 'g', factor: 28.35 },
  'ounces': { metric: 'g', factor: 28.35 },
  'lb': { metric: 'g', factor: 453.592 },
  'lbs': { metric: 'g', factor: 453.592 },
  'pound': { metric: 'g', factor: 453.592 },
  'pounds': { metric: 'g', factor: 453.592 },
};

// Ingredient canonicalization map
const INGREDIENT_ALIASES: Record<string, string> = {
  // Vegetables
  'tomatoes': 'tomato',
  'onions': 'onion',
  'garlic cloves': 'garlic',
  'cloves garlic': 'garlic',
  'potatoes': 'potato',
  'carrots': 'carrot',
  'peppers': 'pepper',
  'bell pepper': 'bell pepper',
  'bell peppers': 'bell pepper',
  'green onion': 'scallion',
  'green onions': 'scallion',
  'spring onion': 'scallion',
  'spring onions': 'scallion',
  // Proteins
  'chicken breast': 'chicken breast',
  'chicken breasts': 'chicken breast',
  'chicken thigh': 'chicken thigh',
  'chicken thighs': 'chicken thigh',
  'ground beef': 'ground beef',
  'minced beef': 'ground beef',
  'beef mince': 'ground beef',
  'eggs': 'egg',
  // Dairy
  'butter': 'butter',
  'unsalted butter': 'butter',
  'salted butter': 'butter',
  'milk': 'milk',
  'whole milk': 'milk',
  'heavy cream': 'heavy cream',
  'whipping cream': 'heavy cream',
  'double cream': 'heavy cream',
  'sour cream': 'sour cream',
  'cream cheese': 'cream cheese',
  // Grains
  'all-purpose flour': 'flour',
  'all purpose flour': 'flour',
  'plain flour': 'flour',
  'ap flour': 'flour',
  'white rice': 'rice',
  'long grain rice': 'rice',
  // Seasonings
  'salt': 'salt',
  'sea salt': 'salt',
  'kosher salt': 'salt',
  'table salt': 'salt',
  'black pepper': 'black pepper',
  'ground black pepper': 'black pepper',
  'freshly ground black pepper': 'black pepper',
  'pepper': 'black pepper',
  // Oils
  'olive oil': 'olive oil',
  'extra virgin olive oil': 'olive oil',
  'evoo': 'olive oil',
  'vegetable oil': 'vegetable oil',
  'canola oil': 'vegetable oil',
  'cooking oil': 'vegetable oil',
};

// Allergen detection keywords
const ALLERGEN_KEYWORDS: Record<string, string[]> = {
  'gluten': ['flour', 'wheat', 'bread', 'pasta', 'noodle', 'barley', 'rye', 'oat'],
  'dairy': ['milk', 'cream', 'butter', 'cheese', 'yogurt', 'whey', 'casein'],
  'eggs': ['egg', 'mayonnaise', 'meringue'],
  'nuts': ['almond', 'walnut', 'pecan', 'cashew', 'pistachio', 'hazelnut', 'macadamia'],
  'peanuts': ['peanut', 'peanut butter'],
  'soy': ['soy', 'tofu', 'tempeh', 'edamame', 'miso'],
  'fish': ['salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'anchovy'],
  'shellfish': ['shrimp', 'crab', 'lobster', 'clam', 'mussel', 'oyster', 'scallop'],
  'sesame': ['sesame', 'tahini'],
};

// Cuisine detection patterns
const CUISINE_PATTERNS: Record<string, { keywords: string[]; ingredients: string[] }> = {
  'italian': {
    keywords: ['italian', 'pasta', 'risotto', 'pizza', 'lasagna', 'spaghetti', 'penne', 'ravioli', 'gnocchi', 'bruschetta'],
    ingredients: ['parmesan', 'mozzarella', 'basil', 'oregano', 'marinara', 'pesto'],
  },
  'mexican': {
    keywords: ['mexican', 'taco', 'burrito', 'enchilada', 'quesadilla', 'fajita', 'tamale', 'tostada'],
    ingredients: ['cumin', 'cilantro', 'jalapeño', 'chipotle', 'salsa', 'tortilla', 'avocado'],
  },
  'chinese': {
    keywords: ['chinese', 'stir-fry', 'wok', 'dim sum', 'fried rice', 'chow mein', 'kung pao', 'sweet and sour'],
    ingredients: ['soy sauce', 'ginger', 'sesame oil', 'rice wine', 'hoisin', 'oyster sauce'],
  },
  'japanese': {
    keywords: ['japanese', 'sushi', 'ramen', 'teriyaki', 'tempura', 'udon', 'miso', 'katsu'],
    ingredients: ['miso', 'sake', 'mirin', 'dashi', 'nori', 'wasabi', 'tofu'],
  },
  'indian': {
    keywords: ['indian', 'curry', 'masala', 'tandoori', 'biryani', 'tikka', 'korma', 'vindaloo'],
    ingredients: ['turmeric', 'cumin', 'coriander', 'garam masala', 'cardamom', 'ghee', 'paneer'],
  },
  'thai': {
    keywords: ['thai', 'pad thai', 'green curry', 'red curry', 'tom yum', 'satay', 'larb'],
    ingredients: ['fish sauce', 'lemongrass', 'galangal', 'thai basil', 'coconut milk', 'lime'],
  },
  'french': {
    keywords: ['french', 'croissant', 'souffle', 'crepe', 'quiche', 'ratatouille', 'bouillabaisse'],
    ingredients: ['butter', 'cream', 'wine', 'shallot', 'tarragon', 'dijon'],
  },
  'mediterranean': {
    keywords: ['mediterranean', 'greek', 'hummus', 'falafel', 'tzatziki', 'shawarma', 'gyro'],
    ingredients: ['olive oil', 'feta', 'olives', 'lemon', 'chickpea', 'tahini', 'za\'atar'],
  },
  'korean': {
    keywords: ['korean', 'kimchi', 'bibimbap', 'bulgogi', 'japchae', 'tteokbokki'],
    ingredients: ['gochujang', 'gochugaru', 'doenjang', 'sesame', 'kimchi'],
  },
  'american': {
    keywords: ['american', 'burger', 'bbq', 'barbecue', 'mac and cheese', 'fried chicken', 'cornbread'],
    ingredients: ['ketchup', 'mustard', 'cheddar', 'bacon'],
  },
};

// Meal type detection
const MEAL_TYPE_PATTERNS: Record<string, string[]> = {
  'breakfast': ['breakfast', 'pancake', 'waffle', 'omelet', 'omelette', 'eggs benedict', 'french toast', 'cereal', 'muffin', 'bagel', 'smoothie'],
  'lunch': ['lunch', 'sandwich', 'wrap', 'salad', 'soup'],
  'dinner': ['dinner', 'roast', 'steak', 'casserole', 'main course', 'entree', 'grilled'],
  'dessert': ['dessert', 'cake', 'cookie', 'pie', 'pudding', 'ice cream', 'chocolate', 'sweet', 'brownie', 'tart', 'cheesecake'],
  'snack': ['snack', 'appetizer', 'dip', 'chips', 'nuts', 'popcorn', 'finger food'],
};

// Difficulty estimation based on steps and time
function estimateDifficulty(steps: any[], totalTime: number | null, ingredients: any[]): string {
  const stepCount = steps.length;
  const ingredientCount = ingredients.length;
  const time = totalTime || 0;
  
  // Complex techniques
  const complexTechniques = ['fold', 'temper', 'deglaze', 'braise', 'poach', 'julienne', 'blanch', 'reduce'];
  const hasComplexTechniques = steps.some(s => 
    complexTechniques.some(t => s.description?.toLowerCase().includes(t))
  );
  
  if (stepCount > 12 || time > 120 || ingredientCount > 15 || hasComplexTechniques) {
    return 'hard';
  }
  if (stepCount > 6 || time > 60 || ingredientCount > 10) {
    return 'medium';
  }
  return 'easy';
}

/**
 * Normalize a single ingredient
 * Uses both local aliases and Wikidata synonyms for canonicalization
 */
function normalizeIngredient(ingredient: any): any {
  const name = ingredient.name?.toLowerCase().trim() || '';
  
  // Try local aliases first, then Wikidata synonyms
  let canonicalName = INGREDIENT_ALIASES[name];
  if (!canonicalName) {
    canonicalName = normalizeWithWikidata(name);
  }
  
  let metricQuantity = ingredient.quantity;
  let metricUnit = ingredient.unit?.toLowerCase();
  let originalQuantity = ingredient.quantity;
  let originalUnit = ingredient.unit;
  
  // Convert to metric if needed
  if (metricUnit && UNIT_CONVERSIONS[metricUnit]) {
    const conversion = UNIT_CONVERSIONS[metricUnit];
    metricQuantity = ingredient.quantity ? Math.round(ingredient.quantity * conversion.factor * 10) / 10 : null;
    metricUnit = conversion.metric;
  }
  
  return {
    name: ingredient.name,
    canonical_name: canonicalName,
    quantity: metricQuantity,
    unit: metricUnit,
    original_quantity: originalQuantity,
    original_unit: originalUnit,
    notes: ingredient.notes,
  };
}

/**
 * Normalize recipe title
 */
function normalizeTitle(title: string): string {
  return title
    // Remove common spam prefixes
    .replace(/^(the\s+)?(best\s+)?(ever\s+)?(easy\s+)?(quick\s+)?(simple\s+)?(homemade\s+)?(delicious\s+)?/i, '')
    // Remove trailing numbers or versions
    .replace(/\s*[#\d]+$/, '')
    // Remove special characters
    .replace(/[^\w\s'-]/g, '')
    // Normalize whitespace
    .replace(/\s+/g, ' ')
    // Title case
    .trim()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Detect allergens from ingredients
 */
function detectAllergens(ingredients: any[]): string[] {
  const allergens = new Set<string>();
  const ingredientText = ingredients.map(i => i.canonical_name || i.name || '').join(' ').toLowerCase();
  
  for (const [allergen, keywords] of Object.entries(ALLERGEN_KEYWORDS)) {
    if (keywords.some(kw => ingredientText.includes(kw))) {
      allergens.add(allergen);
    }
  }
  
  return Array.from(allergens);
}

/**
 * Detect cuisine from title and ingredients
 * Uses both local patterns and Wikidata mappings
 */
function detectCuisine(title: string, ingredients: any[]): string {
  const titleLower = title.toLowerCase();
  const ingredientNames = ingredients.map(i => i.canonical_name || i.name || '');
  const ingredientText = ingredientNames.join(' ').toLowerCase();
  const searchText = titleLower + ' ' + ingredientText;
  
  // Try Wikidata cuisine detection first
  const wikidataCuisine = detectCuisineFromWikidata(title, ingredientNames);
  if (wikidataCuisine) {
    return wikidataCuisine;
  }
  
  // Fall back to local patterns
  let bestMatch = { cuisine: 'international', score: 0 };
  
  for (const [cuisine, patterns] of Object.entries(CUISINE_PATTERNS)) {
    let score = 0;
    
    // Check keywords (higher weight)
    for (const keyword of patterns.keywords) {
      if (searchText.includes(keyword)) {
        score += 3;
      }
    }
    
    // Check ingredients
    for (const ingredient of patterns.ingredients) {
      if (ingredientText.includes(ingredient)) {
        score += 1;
      }
    }
    
    if (score > bestMatch.score) {
      bestMatch = { cuisine, score };
    }
  }
  
  return bestMatch.score >= 2 ? bestMatch.cuisine : 'international';
}

/**
 * Detect meal type from title
 */
function detectMealType(title: string, ingredients: any[]): string {
  const titleLower = title.toLowerCase();
  
  for (const [mealType, keywords] of Object.entries(MEAL_TYPE_PATTERNS)) {
    if (keywords.some(kw => titleLower.includes(kw))) {
      return mealType;
    }
  }
  
  // Default based on ingredients
  const ingredientText = ingredients.map(i => i.canonical_name || i.name || '').join(' ').toLowerCase();
  
  if (/sugar|chocolate|vanilla|cream cheese/.test(ingredientText) && !/chicken|beef|pork/.test(ingredientText)) {
    return 'dessert';
  }
  
  return 'dinner';
}

/**
 * Diet detection rules using canonical ingredient tokens
 * Uses word boundary matching to avoid substring traps (e.g., "eggplant" matching "egg")
 */
const DIET_RULES = {
  // Ingredients that make a recipe NOT vegan
  VEGAN_EXCLUDE: [
    'meat', 'chicken', 'beef', 'pork', 'lamb', 'veal', 'venison', 'bison',
    'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'mackerel', 'sardine', 'anchovy',
    'shrimp', 'prawn', 'crab', 'lobster', 'clam', 'mussel', 'oyster', 'scallop', 'squid', 'octopus',
    'egg', 'eggs', 'egg white', 'egg yolk',
    'milk', 'cream', 'butter', 'ghee', 'cheese', 'yogurt', 'sour cream', 'cream cheese',
    'whey', 'casein', 'lactose',
    'honey', 'gelatin', 'lard', 'tallow', 'suet',
    'bacon', 'ham', 'prosciutto', 'pancetta', 'sausage', 'salami', 'pepperoni',
    'duck', 'goose', 'turkey', 'quail', 'pheasant',
    'bone broth', 'chicken stock', 'beef stock', 'fish stock',
  ],
  // Ingredients that make a recipe NOT vegetarian (meat/fish only, dairy/eggs OK)
  VEGETARIAN_EXCLUDE: [
    'meat', 'chicken', 'beef', 'pork', 'lamb', 'veal', 'venison', 'bison',
    'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'mackerel', 'sardine', 'anchovy',
    'shrimp', 'prawn', 'crab', 'lobster', 'clam', 'mussel', 'oyster', 'scallop', 'squid', 'octopus',
    'gelatin', 'lard', 'tallow', 'suet',
    'bacon', 'ham', 'prosciutto', 'pancetta', 'sausage', 'salami', 'pepperoni',
    'duck', 'goose', 'turkey', 'quail', 'pheasant',
    'bone broth', 'chicken stock', 'beef stock', 'fish stock', 'fish sauce', 'oyster sauce',
    'worcestershire', // contains anchovies
  ],
  // Ingredients that indicate GLUTEN (recipe is NOT gluten-free if contains these)
  GLUTEN_INCLUDE: [
    'wheat', 'flour', 'bread', 'breadcrumb', 'panko',
    'pasta', 'spaghetti', 'penne', 'linguine', 'fettuccine', 'macaroni', 'noodle',
    'barley', 'rye', 'triticale',
    'couscous', 'semolina', 'bulgur', 'farro', 'spelt', 'kamut', 'durum',
    'seitan', 'vital wheat gluten',
    'beer', 'malt', 'malt vinegar',
    'soy sauce', // most contain wheat unless tamari
    'cracker', 'pretzel', 'croissant', 'bagel', 'pita', 'tortilla', // flour tortillas
    'cake', 'cookie', 'brownie', 'muffin', 'scone', 'biscuit', 'pastry', 'pie crust',
  ],
  // Ingredients that indicate SUGAR (recipe is NOT sugar-free if contains these)
  SUGAR_INCLUDE: [
    'sugar', 'white sugar', 'brown sugar', 'powdered sugar', 'confectioners sugar',
    'caster sugar', 'granulated sugar', 'raw sugar', 'turbinado', 'demerara', 'muscovado',
    'honey', 'maple syrup', 'agave', 'agave nectar',
    'molasses', 'treacle', 'golden syrup',
    'corn syrup', 'high fructose corn syrup',
    'simple syrup', 'caramel',
    'condensed milk', // sweetened
    'chocolate', 'chocolate chips', // unless unsweetened
    'jam', 'jelly', 'preserves', 'marmalade',
    'marshmallow', 'candy', 'caramel',
  ],
};

/**
 * Check if ingredient text contains a diet-excluded term using word boundaries
 * Avoids substring traps like "eggplant" matching "egg"
 */
function containsDietTerm(ingredientText: string, terms: string[]): boolean {
  const text = ` ${ingredientText.toLowerCase()} `; // Add spaces for word boundary matching
  
  for (const term of terms) {
    // Create a pattern that matches whole words
    // Handle multi-word terms and single words
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`\\b${escapedTerm}\\b`, 'i');
    
    if (pattern.test(text)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Detect diet boolean flags from ingredients
 * Returns explicit boolean values for is_vegan, is_vegetarian, is_gluten_free, is_sugar_free
 */
export function detectDietBooleans(ingredients: any[]): {
  is_vegan: boolean;
  is_vegetarian: boolean;
  is_gluten_free: boolean;
  is_sugar_free: boolean;
} {
  // Build ingredient text from canonical names for accurate matching
  const ingredientNames = ingredients
    .map(i => (i.canonical_name || i.name || '').toLowerCase())
    .filter(n => n.length > 0);
  
  const ingredientText = ingredientNames.join(' ');
  
  // Check each diet type
  const hasVeganExclude = containsDietTerm(ingredientText, DIET_RULES.VEGAN_EXCLUDE);
  const hasVegetarianExclude = containsDietTerm(ingredientText, DIET_RULES.VEGETARIAN_EXCLUDE);
  const hasGluten = containsDietTerm(ingredientText, DIET_RULES.GLUTEN_INCLUDE);
  const hasSugar = containsDietTerm(ingredientText, DIET_RULES.SUGAR_INCLUDE);
  
  return {
    is_vegan: !hasVeganExclude,
    is_vegetarian: !hasVegetarianExclude,
    is_gluten_free: !hasGluten,
    is_sugar_free: !hasSugar,
  };
}

/**
 * Detect diet type from ingredients (legacy string-based detection)
 */
function detectDietType(ingredients: any[]): string | null {
  const dietBooleans = detectDietBooleans(ingredients);
  
  if (dietBooleans.is_vegan) {
    return 'vegan';
  }
  if (dietBooleans.is_vegetarian) {
    return 'vegetarian';
  }
  
  // Check for high protein
  const ingredientText = ingredients.map(i => i.canonical_name || i.name || '').join(' ').toLowerCase();
  const proteinKeywords = ['chicken', 'beef', 'pork', 'fish', 'egg', 'tofu', 'beans', 'lentils'];
  const proteinCount = proteinKeywords.filter(kw => {
    const pattern = new RegExp(`\\b${kw}\\b`, 'i');
    return pattern.test(ingredientText);
  }).length;
  
  if (proteinCount >= 2) {
    return 'high-protein';
  }
  
  return null;
}

/**
 * Generate normalized title hash
 */
function generateTitleHash(title: string): string {
  const normalized = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  return crypto.createHash('md5').update(normalized).digest('hex');
}

/**
 * Generate ingredients hash
 */
function generateIngredientsHash(ingredients: any[]): string {
  const sorted = ingredients
    .map(i => (i.canonical_name || i.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(n => n.length > 0)
    .sort()
    .join('|');
  return crypto.createHash('md5').update(sorted).digest('hex');
}

/**
 * Generate steps hash
 */
function generateStepsHash(steps: any[]): string {
  const normalized = steps
    .map(s => (s.description || '').toLowerCase().substring(0, 50).replace(/[^a-z0-9]/g, ''))
    .join('|');
  return crypto.createHash('md5').update(normalized).digest('hex');
}

/**
 * Normalize a single recipe
 * Includes diet boolean detection (is_vegan, is_vegetarian, is_gluten_free, is_sugar_free)
 */
export async function normalizeRecipe(recipeId: string): Promise<boolean> {
  // Fetch recipe
  const { data: recipe, error: fetchError } = await supabase
    .from('recipes_raw')
    .select('*')
    .eq('id', recipeId)
    .single();
  
  if (fetchError || !recipe) {
    console.error(`[NORMALIZE] Failed to fetch recipe ${recipeId}:`, fetchError);
    return false;
  }
  
  try {
    // Normalize ingredients
    const normalizedIngredients = (recipe.ingredients || []).map(normalizeIngredient);
    
    // Normalize title
    const normalizedTitle = normalizeTitle(recipe.title);
    
    // Detect attributes
    const cuisine = recipe.cuisine || detectCuisine(normalizedTitle, normalizedIngredients);
    const mealType = recipe.meal_type || detectMealType(normalizedTitle, normalizedIngredients);
    const dietType = recipe.diet_type || detectDietType(normalizedIngredients);
    const allergens = detectAllergens(normalizedIngredients);
    const difficulty = estimateDifficulty(recipe.steps || [], recipe.total_time_minutes, normalizedIngredients);
    
    // Detect diet booleans (new explicit flags)
    const dietBooleans = detectDietBooleans(normalizedIngredients);
    
    // Generate hashes
    const normalizedTitleHash = generateTitleHash(normalizedTitle);
    const ingredientsHash = generateIngredientsHash(normalizedIngredients);
    const stepsHash = generateStepsHash(recipe.steps || []);
    
    // Generate ingredient tokens for search
    const ingredientTokens = normalizedIngredients
      .map((i: any) => `${i.name || ''} ${i.canonical_name || ''}`)
      .join(' ');
    
    // Update recipe with all fields including diet booleans
    const { error: updateError } = await supabase
      .from('recipes_raw')
      .update({
        title: normalizedTitle,
        ingredients: normalizedIngredients,
        cuisine,
        meal_type: mealType,
        diet_type: dietType,
        difficulty,
        allergens,
        normalized_title_hash: normalizedTitleHash,
        ingredients_hash: ingredientsHash,
        steps_hash: stepsHash,
        ingredient_tokens: ingredientTokens,
        // Diet boolean flags
        is_vegan: dietBooleans.is_vegan,
        is_vegetarian: dietBooleans.is_vegetarian,
        is_gluten_free: dietBooleans.is_gluten_free,
        is_sugar_free: dietBooleans.is_sugar_free,
        import_status: 'normalized',
        normalized_at: new Date().toISOString(),
      })
      .eq('id', recipeId);
    
    if (updateError) {
      console.error(`[NORMALIZE] Failed to update recipe ${recipeId}:`, updateError);
      return false;
    }
    
    console.log(`[NORMALIZE] Normalized: ${normalizedTitle} (vegan=${dietBooleans.is_vegan}, vegetarian=${dietBooleans.is_vegetarian}, gf=${dietBooleans.is_gluten_free}, sf=${dietBooleans.is_sugar_free})`);
    return true;
  } catch (error) {
    console.error(`[NORMALIZE] Error normalizing recipe ${recipeId}:`, error);
    return false;
  }
}

/**
 * Re-tag diet booleans for all normalized recipes
 * Useful for updating existing recipes with new diet rules
 */
export async function retagDietBooleans(options: { batchSize?: number } = {}): Promise<{ updated: number; errors: number }> {
  const { batchSize = 100 } = options;
  
  console.log(`[DIET-TAG] Starting diet boolean re-tagging (batchSize: ${batchSize})`);
  
  const stats = { updated: 0, errors: 0 };
  let offset = 0;
  
  while (true) {
    // Fetch batch of normalized recipes
    const { data: recipes, error } = await supabase
      .from('recipes_raw')
      .select('id, ingredients')
      .in('import_status', ['normalized', 'validated'])
      .range(offset, offset + batchSize - 1);
    
    if (error) {
      console.error('[DIET-TAG] Error fetching recipes:', error);
      break;
    }
    
    if (!recipes || recipes.length === 0) {
      break;
    }
    
    // Update diet booleans for each recipe
    for (const recipe of recipes) {
      try {
        const dietBooleans = detectDietBooleans(recipe.ingredients || []);
        
        const { error: updateError } = await supabase
          .from('recipes_raw')
          .update({
            is_vegan: dietBooleans.is_vegan,
            is_vegetarian: dietBooleans.is_vegetarian,
            is_gluten_free: dietBooleans.is_gluten_free,
            is_sugar_free: dietBooleans.is_sugar_free,
          })
          .eq('id', recipe.id);
        
        if (updateError) {
          console.error(`[DIET-TAG] Error updating ${recipe.id}:`, updateError);
          stats.errors++;
        } else {
          stats.updated++;
        }
      } catch (error) {
        console.error(`[DIET-TAG] Error processing ${recipe.id}:`, error);
        stats.errors++;
      }
    }
    
    offset += batchSize;
    console.log(`[DIET-TAG] Progress: ${stats.updated} updated, ${stats.errors} errors`);
  }
  
  console.log(`[DIET-TAG] Complete: ${stats.updated} updated, ${stats.errors} errors`);
  return stats;
}

/**
 * Normalize all imported recipes
 */
export async function normalizeAllRecipes(options: { batchSize?: number; status?: string } = {}): Promise<{ normalized: number; errors: number }> {
  const { batchSize = 100, status = 'imported' } = options;
  
  console.log(`[NORMALIZE] Starting normalization (batchSize: ${batchSize}, status: ${status})`);
  
  const stats = { normalized: 0, errors: 0 };
  let offset = 0;
  
  while (true) {
    // Fetch batch of recipes
    const { data: recipes, error } = await supabase
      .from('recipes_raw')
      .select('id')
      .eq('import_status', status)
      .range(offset, offset + batchSize - 1);
    
    if (error) {
      console.error('[NORMALIZE] Error fetching recipes:', error);
      break;
    }
    
    if (!recipes || recipes.length === 0) {
      break;
    }
    
    // Normalize each recipe
    for (const recipe of recipes) {
      const success = await normalizeRecipe(recipe.id);
      if (success) {
        stats.normalized++;
      } else {
        stats.errors++;
      }
    }
    
    offset += batchSize;
    console.log(`[NORMALIZE] Progress: ${stats.normalized} normalized, ${stats.errors} errors`);
  }
  
  console.log(`[NORMALIZE] Complete: ${stats.normalized} normalized, ${stats.errors} errors`);
  return stats;
}

// CLI entry point (ESM-safe)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const batchSize = parseInt(args.find(a => a.startsWith('--batch='))?.split('=')[1] || '100');
  const status = args.find(a => a.startsWith('--status='))?.split('=')[1] || 'imported';
  
  normalizeAllRecipes({ batchSize, status })
    .then(stats => {
      console.log('Final stats:', stats);
      process.exit(0);
    })
    .catch(error => {
      console.error('Normalization failed:', error);
      process.exit(1);
    });
}
