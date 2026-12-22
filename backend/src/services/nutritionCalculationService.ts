/**
 * Nutrition Calculation Service
 * Calculates nutritional values from ingredient quantities
 */

import {
  containsPhrase,
  ingredientGrams as resolveIngredientGrams,
  lookupIngredient,
  normalizeIngredientName,
  singularize,
} from '../utils/ingredientMatch.js';

// Standard nutrition per 100g for common ingredients
// Based on USDA FoodData Central and common culinary standards
const INGREDIENT_NUTRITION_DB: Record<string, {
  calories: number;
  protein: number; // grams
  carbs: number; // grams
  fats: number; // grams
  density?: number; // g/ml for volume-to-weight conversion
}> = {
  // Proteins
  'chicken breast': { calories: 165, protein: 31, carbs: 0, fats: 3.6 },
  'chicken': { calories: 165, protein: 31, carbs: 0, fats: 3.6 },
  'beef': { calories: 250, protein: 26, carbs: 0, fats: 17 },
  'pork': { calories: 242, protein: 27, carbs: 0, fats: 14 },
  'salmon': { calories: 208, protein: 20, carbs: 0, fats: 12 },
  'fish': { calories: 206, protein: 22, carbs: 0, fats: 12 },
  'eggs': { calories: 155, protein: 13, carbs: 1.1, fats: 11 },
  'egg': { calories: 155, protein: 13, carbs: 1.1, fats: 11 },
  'tofu': { calories: 76, protein: 8, carbs: 1.9, fats: 4.8 },

  // Vegetables
  'tomato': { calories: 18, protein: 0.9, carbs: 3.9, fats: 0.2 },
  'tomatoes': { calories: 18, protein: 0.9, carbs: 3.9, fats: 0.2 },
  'onion': { calories: 40, protein: 1.1, carbs: 9.3, fats: 0.1 },
  'onions': { calories: 40, protein: 1.1, carbs: 9.3, fats: 0.1 },
  'garlic': { calories: 149, protein: 6.4, carbs: 33, fats: 0.5 },
  'carrot': { calories: 41, protein: 0.9, carbs: 10, fats: 0.2 },
  'carrots': { calories: 41, protein: 0.9, carbs: 10, fats: 0.2 },
  'potato': { calories: 77, protein: 2, carbs: 17, fats: 0.1 },
  'potatoes': { calories: 77, protein: 2, carbs: 17, fats: 0.1 },
  'spinach': { calories: 23, protein: 2.9, carbs: 3.6, fats: 0.4 },
  'broccoli': { calories: 34, protein: 2.8, carbs: 7, fats: 0.4 },
  'bell pepper': { calories: 31, protein: 1, carbs: 7, fats: 0.3 },
  'mushrooms': { calories: 22, protein: 3.1, carbs: 3.3, fats: 0.3 },
  'mushroom': { calories: 22, protein: 3.1, carbs: 3.3, fats: 0.3 },
  'zucchini': { calories: 17, protein: 1.2, carbs: 3.4, fats: 0.3 },
  'cucumber': { calories: 16, protein: 0.7, carbs: 4, fats: 0.1 },

  // Grains & Starches
  'rice': { calories: 130, protein: 2.7, carbs: 28, fats: 0.3 },
  'pasta': { calories: 131, protein: 5, carbs: 25, fats: 1.1 },
  'bread': { calories: 265, protein: 9, carbs: 49, fats: 3.2 },
  'flour': { calories: 364, protein: 10, carbs: 76, fats: 1 },
  'quinoa': { calories: 120, protein: 4.4, carbs: 22, fats: 1.9 },

  // Dairy
  'milk': { calories: 42, protein: 3.4, carbs: 5, fats: 1, density: 1.03 },
  'cheese': { calories: 113, protein: 7, carbs: 1, fats: 9 },
  'butter': { calories: 717, protein: 0.9, carbs: 0.1, fats: 81, density: 0.91 },
  'cream': { calories: 345, protein: 2.8, carbs: 2.8, fats: 37, density: 0.99 },
  'yogurt': { calories: 59, protein: 10, carbs: 3.6, fats: 0.4 },

  // Fats & Oils
  'olive oil': { calories: 884, protein: 0, carbs: 0, fats: 100, density: 0.92 },
  'oil': { calories: 884, protein: 0, carbs: 0, fats: 100, density: 0.92 },
  'vegetable oil': { calories: 884, protein: 0, carbs: 0, fats: 100, density: 0.92 },
  'sesame oil': { calories: 884, protein: 0, carbs: 0, fats: 100, density: 0.92 },

  // Fruits
  'lemon': { calories: 29, protein: 1.1, carbs: 9, fats: 0.3 },
  'lime': { calories: 30, protein: 0.7, carbs: 11, fats: 0.2 },
  'apple': { calories: 52, protein: 0.3, carbs: 14, fats: 0.2 },
  'banana': { calories: 89, protein: 1.1, carbs: 23, fats: 0.3 },

  // Legumes. The bare key is the drained/cooked bean people actually cook with;
  // dry beans are three times as dense and have to be asked for by name.
  'beans': { calories: 130, protein: 8, carbs: 23, fats: 0.5 },
  'dry beans': { calories: 347, protein: 21, carbs: 63, fats: 1.2 },
  'green beans': { calories: 31, protein: 1.8, carbs: 7, fats: 0.1 },
  'white beans': { calories: 110, protein: 7.5, carbs: 20, fats: 0.4 },
  'black beans': { calories: 132, protein: 8.9, carbs: 24, fats: 0.5 },
  'kidney beans': { calories: 127, protein: 8.7, carbs: 23, fats: 0.5 },
  'lentils': { calories: 116, protein: 9, carbs: 20, fats: 0.4 },
  'chickpeas': { calories: 164, protein: 8.9, carbs: 27, fats: 2.6 },

  // Nuts & Seeds
  'almonds': { calories: 579, protein: 21, carbs: 22, fats: 50 },
  'walnuts': { calories: 654, protein: 15, carbs: 14, fats: 65 },
  'cashews': { calories: 553, protein: 18, carbs: 30, fats: 44 },
  'peanuts': { calories: 567, protein: 26, carbs: 16, fats: 49 },
  'peanut butter': { calories: 588, protein: 25, carbs: 20, fats: 50 },
  'tahini': { calories: 595, protein: 17, carbs: 21, fats: 54 },
  'chia': { calories: 486, protein: 17, carbs: 42, fats: 31 },
  'chia seeds': { calories: 486, protein: 17, carbs: 42, fats: 31 },
  'sesame seeds': { calories: 573, protein: 18, carbs: 23, fats: 50 },
  'pumpkin seeds': { calories: 559, protein: 30, carbs: 11, fats: 49 },

  // Liquids. Water carries weight and no calories; billing it as food was the
  // single largest error in the old table.
  'water': { calories: 0, protein: 0, carbs: 0, fats: 0, density: 1 },
  'broth': { calories: 4, protein: 0.5, carbs: 0.4, fats: 0.1, density: 1 },
  'stock': { calories: 4, protein: 0.5, carbs: 0.4, fats: 0.1, density: 1 },
  'chicken broth': { calories: 4, protein: 0.5, carbs: 0.4, fats: 0.1, density: 1 },
  'vegetable broth': { calories: 4, protein: 0.5, carbs: 0.4, fats: 0.1, density: 1 },
  'coconut milk': { calories: 230, protein: 2.3, carbs: 6, fats: 24, density: 0.98 },

  // More vegetables
  'celery': { calories: 16, protein: 0.7, carbs: 3, fats: 0.2 },
  'asparagus': { calories: 20, protein: 2.2, carbs: 3.9, fats: 0.1 },
  'green onion': { calories: 32, protein: 1.8, carbs: 7, fats: 0.2 },
  'scallion': { calories: 32, protein: 1.8, carbs: 7, fats: 0.2 },
  'olives': { calories: 115, protein: 0.8, carbs: 6, fats: 11 },
  'cabbage': { calories: 25, protein: 1.3, carbs: 6, fats: 0.1 },
  'napa cabbage': { calories: 12, protein: 1.1, carbs: 2.2, fats: 0.2 },
  'sauerkraut': { calories: 19, protein: 0.9, carbs: 4.3, fats: 0.1 },
  'cauliflower': { calories: 25, protein: 1.9, carbs: 5, fats: 0.3 },
  'kale': { calories: 49, protein: 4.3, carbs: 9, fats: 0.9 },
  'leek': { calories: 61, protein: 1.5, carbs: 14, fats: 0.3 },
  'bok choy': { calories: 13, protein: 1.5, carbs: 2.2, fats: 0.2 },
  'lettuce': { calories: 15, protein: 1.4, carbs: 2.9, fats: 0.2 },
  'arugula': { calories: 25, protein: 2.6, carbs: 3.7, fats: 0.7 },
  'eggplant': { calories: 25, protein: 1, carbs: 6, fats: 0.2 },
  'aubergine': { calories: 25, protein: 1, carbs: 6, fats: 0.2 },
  'pumpkin': { calories: 26, protein: 1, carbs: 7, fats: 0.1 },
  'squash': { calories: 45, protein: 1, carbs: 11, fats: 0.1 },
  'beet': { calories: 43, protein: 1.6, carbs: 10, fats: 0.2 },
  'beetroot': { calories: 43, protein: 1.6, carbs: 10, fats: 0.2 },
  'daikon': { calories: 18, protein: 0.6, carbs: 4.1, fats: 0.1 },
  'radish': { calories: 16, protein: 0.7, carbs: 3.4, fats: 0.1 },
  'peas': { calories: 81, protein: 5.4, carbs: 14, fats: 0.4 },
  'sweet potato': { calories: 86, protein: 1.6, carbs: 20, fats: 0.1 },
  'corn': { calories: 86, protein: 3.3, carbs: 19, fats: 1.2 },
  'red pepper': { calories: 31, protein: 1, carbs: 7, fats: 0.3 },
  'green pepper': { calories: 20, protein: 0.9, carbs: 4.6, fats: 0.2 },
  'ginger': { calories: 80, protein: 1.8, carbs: 18, fats: 0.8 },
  'chili': { calories: 40, protein: 1.9, carbs: 9, fats: 0.4 },
  'chilli': { calories: 40, protein: 1.9, carbs: 9, fats: 0.4 },

  // More proteins
  'turkey': { calories: 150, protein: 22, carbs: 0, fats: 7 },
  'shrimp': { calories: 99, protein: 24, carbs: 0.2, fats: 0.3 },
  'prawns': { calories: 99, protein: 24, carbs: 0.2, fats: 0.3 },
  'cod': { calories: 82, protein: 18, carbs: 0, fats: 0.7 },
  'tuna': { calories: 116, protein: 26, carbs: 0, fats: 0.8 },
  'mackerel': { calories: 205, protein: 19, carbs: 0, fats: 14 },
  'trout': { calories: 148, protein: 21, carbs: 0, fats: 7 },

  // More dairy
  'skyr': { calories: 63, protein: 11, carbs: 4, fats: 0.2 },
  'greek yogurt': { calories: 59, protein: 10, carbs: 3.6, fats: 0.4 },
  'feta': { calories: 264, protein: 14, carbs: 4.1, fats: 21 },
  'parmesan': { calories: 431, protein: 38, carbs: 4.1, fats: 29 },
  'mozzarella': { calories: 280, protein: 28, carbs: 3.1, fats: 17 },
  'halloumi': { calories: 321, protein: 22, carbs: 2.6, fats: 25 },

  // More grains. Bare keys are the cooked grain, which is what a bowl recipe
  // means; the dry grain is three times as dense and must be asked for.
  'buckwheat': { calories: 92, protein: 3.4, carbs: 20, fats: 0.6 },
  'dry buckwheat': { calories: 343, protein: 13, carbs: 72, fats: 3.4 },
  'barley': { calories: 123, protein: 2.3, carbs: 28, fats: 0.4 },
  'millet': { calories: 119, protein: 3.5, carbs: 24, fats: 1 },
  'polenta': { calories: 85, protein: 2, carbs: 18, fats: 0.4 },
  'brown rice': { calories: 123, protein: 2.7, carbs: 26, fats: 1 },
  'couscous': { calories: 112, protein: 3.8, carbs: 23, fats: 0.2 },
  'bulgur': { calories: 83, protein: 3.1, carbs: 19, fats: 0.2 },
  'oats': { calories: 389, protein: 17, carbs: 66, fats: 7 },

  // Condiments
  'tamari': { calories: 60, protein: 10, carbs: 5, fats: 0.1, density: 1.2 },
  'soy sauce': { calories: 53, protein: 8, carbs: 4.9, fats: 0.6, density: 1.2 },
  'vinegar': { calories: 18, protein: 0, carbs: 0.9, fats: 0, density: 1.01 },
  'mustard': { calories: 66, protein: 4.4, carbs: 5, fats: 3.3 },
  'tomato paste': { calories: 82, protein: 4.3, carbs: 19, fats: 0.5 },
  'crushed tomatoes': { calories: 32, protein: 1.6, carbs: 7, fats: 0.3 },
  'honey': { calories: 304, protein: 0.3, carbs: 82, fats: 0, density: 1.42 },

  // More fruits
  'avocado': { calories: 160, protein: 2, carbs: 9, fats: 15 },
  'blueberries': { calories: 57, protein: 0.7, carbs: 14, fats: 0.3 },
  'strawberries': { calories: 32, protein: 0.7, carbs: 8, fats: 0.3 },
  'raspberries': { calories: 52, protein: 1.2, carbs: 12, fats: 0.7 },
  'mixed berries': { calories: 50, protein: 1, carbs: 12, fats: 0.4 },
  'orange': { calories: 47, protein: 0.9, carbs: 12, fats: 0.1 },

  // Spices & Herbs (minimal nutrition). There is deliberately no bare "pepper":
  // it used to catch bell and red peppers and price a vegetable as peppercorns.
  'salt': { calories: 0, protein: 0, carbs: 0, fats: 0 },
  'black pepper': { calories: 251, protein: 10, carbs: 64, fats: 3.3 },
  'peppercorns': { calories: 251, protein: 10, carbs: 64, fats: 3.3 },
  'garlic powder': { calories: 331, protein: 16.8, carbs: 73, fats: 0.7 },
  'paprika': { calories: 282, protein: 14.1, carbs: 54, fats: 12.9 },
  'berbere': { calories: 300, protein: 12, carbs: 50, fats: 10 },
  'cumin': { calories: 375, protein: 17.8, carbs: 44.2, fats: 22.3 },
  'oregano': { calories: 265, protein: 9, carbs: 69, fats: 4.3 },
  'herbs': { calories: 250, protein: 9, carbs: 60, fats: 5 },
  'basil': { calories: 22, protein: 3.2, carbs: 2.6, fats: 0.6 },
  'parsley': { calories: 36, protein: 3, carbs: 6, fats: 0.8 },
  'cilantro': { calories: 23, protein: 2.1, carbs: 3.7, fats: 0.5 },
  'dill': { calories: 43, protein: 3.5, carbs: 7, fats: 1.1 },
  'mint': { calories: 70, protein: 3.8, carbs: 15, fats: 0.9 },
  'cinnamon': { calories: 247, protein: 4, carbs: 81, fats: 1.2 },
  'caraway': { calories: 333, protein: 20, carbs: 50, fats: 15 },
  'curry powder': { calories: 325, protein: 14, carbs: 56, fats: 14 },
  'gochugaru': { calories: 282, protein: 14, carbs: 54, fats: 13 },
  'vanilla': { calories: 288, protein: 0.1, carbs: 13, fats: 0.1 },
  'baking powder': { calories: 53, protein: 0, carbs: 28, fats: 0 },
  'cocoa': { calories: 228, protein: 20, carbs: 58, fats: 14 },
  'cocoa powder': { calories: 228, protein: 20, carbs: 58, fats: 14 },

  // Protein supplements and cultured dairy the library leans on
  'whey protein': { calories: 380, protein: 80, carbs: 8, fats: 4 },
  'protein powder': { calories: 380, protein: 80, carbs: 8, fats: 4 },
  'quark': { calories: 68, protein: 12, carbs: 3.5, fats: 0.3 },
  'cottage cheese': { calories: 98, protein: 11, carbs: 3.4, fats: 4.3 },
  'ricotta': { calories: 174, protein: 11, carbs: 3, fats: 13 },
  'sour cream': { calories: 193, protein: 2.4, carbs: 4.6, fats: 19 },

  // Ferments, tins and remaining greens
  'kimchi': { calories: 15, protein: 1.1, carbs: 2.4, fats: 0.5 },
  'miso': { calories: 199, protein: 12, carbs: 26, fats: 6 },
  'capers': { calories: 23, protein: 2.4, carbs: 4.9, fats: 0.9 },
  'sardines': { calories: 208, protein: 25, carbs: 0, fats: 11 },
  'edamame': { calories: 121, protein: 12, carbs: 9, fats: 5 },
  'greens': { calories: 20, protein: 2, carbs: 3.5, fats: 0.3 },
  'mixed greens': { calories: 20, protein: 2, carbs: 3.5, fats: 0.3 },
  'berries': { calories: 50, protein: 1, carbs: 12, fats: 0.4 },
  'nori': { calories: 35, protein: 6, carbs: 5, fats: 0.3 },
  'romaine': { calories: 17, protein: 1.2, carbs: 3.3, fats: 0.3 },
  'endive': { calories: 17, protein: 1.3, carbs: 3.4, fats: 0.2 },
  'fennel': { calories: 31, protein: 1.2, carbs: 7, fats: 0.2 },
  'steak': { calories: 250, protein: 26, carbs: 0, fats: 15 },
  'salsa': { calories: 36, protein: 1.5, carbs: 7, fats: 0.2 },
  'pistachios': { calories: 560, protein: 20, carbs: 28, fats: 45 },
  'mango': { calories: 60, protein: 0.8, carbs: 15, fats: 0.4 },
  'peaches': { calories: 39, protein: 0.9, carbs: 10, fats: 0.3 },
  'pear': { calories: 57, protein: 0.4, carbs: 15, fats: 0.1 },
  'thyme': { calories: 101, protein: 5.6, carbs: 24, fats: 1.7 },
  'turmeric': { calories: 312, protein: 9.7, carbs: 67, fats: 3.3 },
  'garam masala': { calories: 379, protein: 14, carbs: 45, fats: 15 },
  'jerk spice': { calories: 300, protein: 11, carbs: 50, fats: 8 },
  'peri peri': { calories: 300, protein: 11, carbs: 50, fats: 8 },
  'bay leaf': { calories: 313, protein: 8, carbs: 75, fats: 8 },
};

const NUTRITION_KEYS = Object.keys(INGREDIENT_NUTRITION_DB);

/**
 * Find nutrition data for ingredient
 */
function findIngredientNutrition(ingredientName: string): {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  density?: number;
} | null {
  const known = lookupIngredient(ingredientName, INGREDIENT_NUTRITION_DB, NUTRITION_KEYS);
  if (known) return known;

  const singular = singularize(normalizeIngredientName(ingredientName));

  // Category-based defaults
  if (containsPhrase(singular, 'meat') || containsPhrase(singular, 'mince')) {
    return INGREDIENT_NUTRITION_DB['beef'];
  }
  if (containsPhrase(singular, 'poultry')) {
    return INGREDIENT_NUTRITION_DB['chicken'];
  }
  if (containsPhrase(singular, 'seafood')) {
    return INGREDIENT_NUTRITION_DB['fish'];
  }
  if (containsPhrase(singular, 'grain') || containsPhrase(singular, 'cereal')) {
    return INGREDIENT_NUTRITION_DB['rice'];
  }

  // No guess. An unnamed ingredient used to be billed at 100 kcal/100g, which
  // charged 2.4 kg of broth as 2,400 calories; the caller is told nothing is
  // known instead, and reports its coverage.
  return null;
}

/**
 * Grams for one ingredient, using the food's own density for volume units.
 */
function ingredientGrams(ingredient: { name: string; quantity: number; unit: string }): number {
  const density = findIngredientNutrition(ingredient.name)?.density || 1;
  return resolveIngredientGrams(ingredient, density);
}

/**
 * Calculate nutrition from ingredients
 */
export async function calculateNutritionFromIngredients(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  servings: number
): Promise<{
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}> {
  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFats = 0;

  for (const ingredient of ingredients) {
    const nutrition = findIngredientNutrition(ingredient.name);
    if (!nutrition) continue;

    // Convert quantity to grams
    const quantityGrams = ingredientGrams(ingredient);

    // Calculate nutrition for this ingredient
    const factor = quantityGrams / 100; // Per 100g
    totalCalories += nutrition.calories * factor;
    totalProtein += nutrition.protein * factor;
    totalCarbs += nutrition.carbs * factor;
    totalFats += nutrition.fats * factor;
  }

  // Return per serving
  return {
    calories: Math.round(totalCalories / servings),
    protein: Math.round(totalProtein / servings * 10) / 10, // 1 decimal
    carbs: Math.round(totalCarbs / servings * 10) / 10,
    fats: Math.round(totalFats / servings * 10) / 10,
  };
}

export interface NutritionAndWeightResult {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFats: number;
  totalWeightG: number;
  calories_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fats_per_100g: number | null;
  /** Ingredients whose nutrition was known, and the names of those that were not. */
  resolvedCount: number;
  unresolvedNames: string[];
}

/**
 * Calculate total recipe nutrition and weight from ingredients; derive per-100g values.
 * Used for backfilling recipes_core.total_weight_g and *_per_100g columns.
 */
export async function calculateNutritionAndWeightFromIngredients(
  ingredients: Array<{ name: string; quantity: number; unit: string }>
): Promise<NutritionAndWeightResult> {
  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFats = 0;
  let totalWeightG = 0;
  let resolvedCount = 0;
  const unresolvedNames: string[] = [];

  for (const ingredient of ingredients) {
    const nutrition = findIngredientNutrition(ingredient.name);
    if (!nutrition) {
      // Counted in neither weight nor calories: leaving the weight in would
      // dilute the per-100g density of the part that IS known, which is a worse
      // estimate than leaving the unknown out and saying so.
      unresolvedNames.push(ingredient.name);
      continue;
    }
    resolvedCount++;
    const quantityGrams = ingredientGrams(ingredient);
    totalWeightG += quantityGrams;
    const factor = quantityGrams / 100;
    totalCalories += nutrition.calories * factor;
    totalProtein += nutrition.protein * factor;
    totalCarbs += nutrition.carbs * factor;
    totalFats += nutrition.fats * factor;
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;

  let per100: {
    calories_per_100g: number | null;
    protein_per_100g: number | null;
    carbs_per_100g: number | null;
    fats_per_100g: number | null;
  };

  if (totalWeightG > 0) {
    let cal100 = (totalCalories / totalWeightG) * 100;
    let prot100 = (totalProtein / totalWeightG) * 100;
    let carb100 = (totalCarbs / totalWeightG) * 100;
    let fat100 = (totalFats / totalWeightG) * 100;

    // Validate: mixed dishes rarely exceed 500 kcal/100g
    const MAX_KCAL_PER_100G = 500;
    if (cal100 > MAX_KCAL_PER_100G) {
      const scale = MAX_KCAL_PER_100G / cal100;
      cal100 = MAX_KCAL_PER_100G;
      prot100 *= scale;
      carb100 *= scale;
      fat100 *= scale;
    }

    // Validate: macros per 100g cannot exceed 100g total
    const macroSum = prot100 + carb100 + fat100;
    if (macroSum > 100) {
      const macroScale = 100 / macroSum;
      prot100 *= macroScale;
      carb100 *= macroScale;
      fat100 *= macroScale;
    }

    per100 = {
      calories_per_100g: round2(cal100),
      protein_per_100g: round2(prot100),
      carbs_per_100g: round2(carb100),
      fats_per_100g: round2(fat100),
    };
  } else {
    per100 = {
      calories_per_100g: null,
      protein_per_100g: null,
      carbs_per_100g: null,
      fats_per_100g: null,
    };
  }

  return {
    totalCalories: Math.round(totalCalories),
    totalProtein: round2(totalProtein),
    totalCarbs: round2(totalCarbs),
    totalFats: round2(totalFats),
    totalWeightG: Math.round(totalWeightG),
    ...per100,
    resolvedCount,
    unresolvedNames,
  };
}
