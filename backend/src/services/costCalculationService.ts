/**
 * Cost Calculation Service
 * Calculates recipe costs from ingredient prices.
 *
 * Prices are a USD base on the HIGH end of typical Western retail, so an
 * estimate errs upward rather than leaving someone short. Callers scale the
 * result to the user's country price level and apply the upward safety margin
 * (see COUNTRY_PRICE_MULTIPLIER / PRICE_SAFETY_MARGIN, mirrored in the frontend
 * averageProductPrices.ts and the backend priceResolverService.ts) before
 * converting to the user's currency.
 */

import { ingredientGrams, lookupIngredient, normalizeIngredientName, singularize, containsPhrase } from '../utils/ingredientMatch.js';

/**
 * USD per kilogram of the ingredient as it goes into the pot.
 *
 * Everything is priced by mass. Pricing some foods per litre and others per
 * piece meant a litre-priced food bought in grams resolved to no price at all,
 * so a recipe's oil, milk and broth were silently free.
 */
const INGREDIENT_USD_PER_KG: Record<string, number> = {
  // Meat, poultry, fish
  'chicken breast': 13, 'chicken': 9, 'turkey': 12,
  'beef': 18, 'steak': 30, 'pork': 11,
  'salmon': 26, 'fish': 16, 'cod': 20, 'tuna': 18, 'mackerel': 12,
  'trout': 20, 'shrimp': 25, 'prawns': 25, 'sardines': 14,
  'eggs': 6, 'egg': 6, 'tofu': 7, 'edamame': 8,

  // Vegetables
  'tomato': 5, 'tomatoes': 5, 'onion': 3, 'onions': 3, 'garlic': 10,
  'carrot': 3.5, 'carrots': 3.5, 'potato': 3, 'potatoes': 3,
  'spinach': 9, 'broccoli': 6, 'bell pepper': 7, 'red pepper': 7, 'green pepper': 7,
  'mushrooms': 10, 'mushroom': 10, 'zucchini': 5, 'cucumber': 4,
  'celery': 4, 'asparagus': 12, 'green onion': 8, 'scallion': 8, 'olives': 12,
  'cabbage': 2.5, 'napa cabbage': 3, 'sauerkraut': 5, 'cauliflower': 5,
  'kale': 9, 'leek': 5, 'bok choy': 6, 'lettuce': 6, 'arugula': 16,
  'romaine': 6, 'endive': 10, 'fennel': 6, 'greens': 12, 'mixed greens': 14,
  'eggplant': 5, 'aubergine': 5, 'pumpkin': 3, 'squash': 3.5,
  'beet': 3.5, 'beetroot': 3.5, 'daikon': 4, 'radish': 6,
  'peas': 5, 'sweet potato': 4, 'corn': 4, 'ginger': 12, 'chili': 12, 'chilli': 12,

  // Grains and starches
  'rice': 3, 'brown rice': 4, 'pasta': 4, 'bread': 5, 'flour': 2.5,
  'quinoa': 9, 'buckwheat': 5, 'dry buckwheat': 5, 'barley': 4, 'millet': 5,
  'polenta': 4, 'couscous': 5, 'bulgur': 4.5, 'oats': 3.5,

  // Dairy
  'milk': 1.8, 'cheese': 14, 'butter': 12, 'cream': 6, 'sour cream': 6,
  'yogurt': 4.5, 'greek yogurt': 6, 'skyr': 7, 'quark': 6,
  'cottage cheese': 6, 'ricotta': 8, 'feta': 14, 'parmesan': 25,
  'mozzarella': 12, 'halloumi': 18,

  // Fats and oils
  'olive oil': 14, 'oil': 5, 'vegetable oil': 5, 'sesame oil': 20,

  // Fruit
  'lemon': 4, 'lime': 5, 'apple': 4, 'banana': 2.5, 'orange': 3.5,
  'avocado': 8, 'mango': 5, 'peaches': 5, 'pear': 4,
  'blueberries': 16, 'strawberries': 10, 'raspberries': 20,
  'mixed berries': 12, 'berries': 12,

  // Legumes
  'beans': 3.5, 'dry beans': 4, 'green beans': 6, 'white beans': 3.5,
  'black beans': 3.5, 'kidney beans': 3.5, 'lentils': 4, 'chickpeas': 3.5,

  // Nuts and seeds
  'almonds': 18, 'walnuts': 18, 'cashews': 20, 'peanuts': 8, 'pistachios': 26,
  'peanut butter': 12, 'tahini': 14, 'chia': 18, 'chia seeds': 18,
  'sesame seeds': 12, 'pumpkin seeds': 14,

  // Liquids and pantry. Tap water is not a grocery line: charging it at the
  // unknown-food rate put $12.50 of "Water/broth" into a soup.
  'water': 0.002,
  'broth': 3.5, 'stock': 3.5, 'chicken broth': 3.5, 'vegetable broth': 3.5,
  'coconut milk': 5, 'tamari': 12, 'soy sauce': 8, 'vinegar': 4, 'mustard': 8,
  'tomato paste': 6, 'crushed tomatoes': 3.5, 'honey': 12, 'salsa': 8,
  'miso': 14, 'capers': 20, 'kimchi': 12, 'nori': 60,
  'whey protein': 30, 'protein powder': 30,

  // Spices and herbs. Priced per kg like everything else; recipes use grams of
  // them, so the high unit prices contribute little.
  'salt': 1.5, 'black pepper': 30, 'peppercorns': 30, 'garlic powder': 20,
  'paprika': 18, 'berbere': 30, 'cumin': 25, 'oregano': 40, 'herbs': 40,
  'basil': 40, 'parsley': 25, 'cilantro': 25, 'dill': 30, 'mint': 30,
  'cinnamon': 25, 'caraway': 25, 'curry powder': 20, 'gochugaru': 25,
  'vanilla': 200, 'baking powder': 8, 'cocoa': 18, 'cocoa powder': 18,
  'thyme': 40, 'turmeric': 20, 'garam masala': 25, 'jerk spice': 25,
  'peri peri': 25, 'bay leaf': 40,
};

const PRICE_KEYS = Object.keys(INGREDIENT_USD_PER_KG);

/**
 * An unknown ingredient is still charged for, at the high end of everyday food,
 * because an estimate that silently drops a line is worse than one that is a
 * little too high. Coverage is reported so the table can be extended.
 */
const UNKNOWN_USD_PER_KG = 6;

/**
 * Pantry allowance for the salt, pepper and oil a recipe uses without listing.
 * Per recipe, not per serving.
 */
const PANTRY_ALLOWANCE_USD = 0.5;

function findIngredientUsdPerKg(ingredientName: string): number | null {
  const known = lookupIngredient(ingredientName, INGREDIENT_USD_PER_KG, PRICE_KEYS);
  if (known != null) return known;

  const singular = singularize(normalizeIngredientName(ingredientName));
  if (containsPhrase(singular, 'meat') || containsPhrase(singular, 'mince')) return INGREDIENT_USD_PER_KG['beef'];
  if (containsPhrase(singular, 'poultry')) return INGREDIENT_USD_PER_KG['chicken'];
  if (containsPhrase(singular, 'seafood')) return INGREDIENT_USD_PER_KG['fish'];
  if (containsPhrase(singular, 'grain') || containsPhrase(singular, 'cereal')) return INGREDIENT_USD_PER_KG['rice'];

  return null;
}

export interface CostFromIngredientsResult {
  totalCost: number;
  costPerServing: number;
  /** Ingredients whose price was known, and the names of those that were not. */
  resolvedCount: number;
  unresolvedNames: string[];
}

/**
 * Calculate cost from ingredients, as a USD base before country scaling.
 */
export async function calculateCostFromIngredients(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  servings: number
): Promise<CostFromIngredientsResult> {
  let totalCost = 0;
  let resolvedCount = 0;
  const unresolvedNames: string[] = [];

  for (const ingredient of ingredients) {
    // Reads an amount buried in the name when quantity is null, which is how a
    // recipe's main ingredient ("Chickpeas, drained - 1200 g") used to cost
    // nothing at all.
    const grams = ingredientGrams(ingredient);
    if (!(grams > 0)) continue;

    const usdPerKg = findIngredientUsdPerKg(ingredient.name);
    if (usdPerKg == null) {
      unresolvedNames.push(ingredient.name);
      totalCost += (grams / 1000) * UNKNOWN_USD_PER_KG;
      continue;
    }
    resolvedCount++;
    totalCost += (grams / 1000) * usdPerKg;
  }

  const withAllowance = totalCost + PANTRY_ALLOWANCE_USD;
  const safeServings = Number.isFinite(servings) && servings > 0 ? servings : 1;

  return {
    totalCost: Math.round(withAllowance * 100) / 100,
    costPerServing: Math.round((withAllowance / safeServings) * 100) / 100,
    resolvedCount,
    unresolvedNames,
  };
}
