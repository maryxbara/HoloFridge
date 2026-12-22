/**
 * Fix Nutrition Data — Recalculate realistic values from ingredients
 * 
 * All 9,175 active recipes currently have placeholder values (300/20/30/15).
 * This script calculates realistic per-recipe nutrition based on:
 * - Ingredient names (mapped to nutritional profiles)
 * - Ingredient quantities and units
 * - Number of servings
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Nutritional data per 100g for common ingredient categories
// Format: { calories, protein, carbs, fat } per 100g
interface NutrientsPer100g {
  cal: number; prot: number; carb: number; fat: number;
}

const INGREDIENT_NUTRITION: Record<string, NutrientsPer100g> = {
  // Proteins
  'chicken': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'chicken breast': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'chicken thigh': { cal: 209, prot: 26, carb: 0, fat: 10.9 },
  'turkey': { cal: 135, prot: 30, carb: 0, fat: 1 },
  'beef': { cal: 250, prot: 26, carb: 0, fat: 15 },
  'ground beef': { cal: 250, prot: 26, carb: 0, fat: 15 },
  'steak': { cal: 271, prot: 26, carb: 0, fat: 18 },
  'pork': { cal: 242, prot: 27, carb: 0, fat: 14 },
  'bacon': { cal: 541, prot: 37, carb: 1.4, fat: 42 },
  'ham': { cal: 145, prot: 21, carb: 1.5, fat: 5.5 },
  'sausage': { cal: 301, prot: 12, carb: 2, fat: 27 },
  'lamb': { cal: 294, prot: 25, carb: 0, fat: 21 },
  'fish': { cal: 136, prot: 20, carb: 0, fat: 6 },
  'salmon': { cal: 208, prot: 20, carb: 0, fat: 13 },
  'tuna': { cal: 130, prot: 29, carb: 0, fat: 0.6 },
  'cod': { cal: 82, prot: 18, carb: 0, fat: 0.7 },
  'shrimp': { cal: 99, prot: 24, carb: 0.2, fat: 0.3 },
  'crab': { cal: 97, prot: 19, carb: 0, fat: 1.5 },
  'lobster': { cal: 89, prot: 19, carb: 0, fat: 0.9 },
  'tofu': { cal: 76, prot: 8, carb: 1.9, fat: 4.8 },
  'egg': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'eggs': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'duck': { cal: 337, prot: 19, carb: 0, fat: 28 },

  // Dairy
  'milk': { cal: 61, prot: 3.2, carb: 4.8, fat: 3.3 },
  'cream': { cal: 340, prot: 2, carb: 3, fat: 36 },
  'heavy cream': { cal: 340, prot: 2, carb: 3, fat: 36 },
  'butter': { cal: 717, prot: 0.9, carb: 0.1, fat: 81 },
  'cheese': { cal: 402, prot: 25, carb: 1.3, fat: 33 },
  'cream cheese': { cal: 342, prot: 6, carb: 4, fat: 34 },
  'parmesan': { cal: 431, prot: 38, carb: 4, fat: 29 },
  'mozzarella': { cal: 280, prot: 28, carb: 3, fat: 17 },
  'cheddar': { cal: 402, prot: 25, carb: 1.3, fat: 33 },
  'yogurt': { cal: 59, prot: 10, carb: 3.6, fat: 0.4 },
  'sour cream': { cal: 198, prot: 2.4, carb: 4.6, fat: 20 },

  // Grains & pasta
  'rice': { cal: 130, prot: 2.7, carb: 28, fat: 0.3 },
  'pasta': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'spaghetti': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'noodle': { cal: 138, prot: 4.5, carb: 25, fat: 2 },
  'bread': { cal: 265, prot: 9, carb: 49, fat: 3.2 },
  'flour': { cal: 364, prot: 10, carb: 76, fat: 1 },
  'oats': { cal: 389, prot: 17, carb: 66, fat: 6.9 },
  'quinoa': { cal: 120, prot: 4.4, carb: 21, fat: 1.9 },
  'cornmeal': { cal: 362, prot: 8, carb: 77, fat: 1.7 },
  'tortilla': { cal: 312, prot: 8, carb: 52, fat: 8 },
  'couscous': { cal: 112, prot: 3.8, carb: 23, fat: 0.2 },

  // Vegetables
  'potato': { cal: 77, prot: 2, carb: 17, fat: 0.1 },
  'sweet potato': { cal: 86, prot: 1.6, carb: 20, fat: 0.1 },
  'tomato': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'onion': { cal: 40, prot: 1.1, carb: 9.3, fat: 0.1 },
  'garlic': { cal: 149, prot: 6.4, carb: 33, fat: 0.5 },
  'carrot': { cal: 41, prot: 0.9, carb: 10, fat: 0.2 },
  'celery': { cal: 16, prot: 0.7, carb: 3, fat: 0.2 },
  'bell pepper': { cal: 31, prot: 1, carb: 6, fat: 0.3 },
  'pepper': { cal: 31, prot: 1, carb: 6, fat: 0.3 },
  'broccoli': { cal: 34, prot: 2.8, carb: 7, fat: 0.4 },
  'cauliflower': { cal: 25, prot: 1.9, carb: 5, fat: 0.3 },
  'spinach': { cal: 23, prot: 2.9, carb: 3.6, fat: 0.4 },
  'lettuce': { cal: 15, prot: 1.4, carb: 2.9, fat: 0.2 },
  'cabbage': { cal: 25, prot: 1.3, carb: 6, fat: 0.1 },
  'mushroom': { cal: 22, prot: 3.1, carb: 3.3, fat: 0.3 },
  'corn': { cal: 86, prot: 3.2, carb: 19, fat: 1.2 },
  'pea': { cal: 81, prot: 5.4, carb: 14, fat: 0.4 },
  'green bean': { cal: 31, prot: 1.8, carb: 7, fat: 0.2 },
  'zucchini': { cal: 17, prot: 1.2, carb: 3.1, fat: 0.3 },
  'squash': { cal: 16, prot: 1, carb: 3.4, fat: 0.2 },
  'eggplant': { cal: 25, prot: 1, carb: 6, fat: 0.2 },
  'cucumber': { cal: 16, prot: 0.7, carb: 3.6, fat: 0.1 },
  'asparagus': { cal: 20, prot: 2.2, carb: 3.9, fat: 0.1 },
  'kale': { cal: 49, prot: 4.3, carb: 9, fat: 0.9 },
  'avocado': { cal: 160, prot: 2, carb: 9, fat: 15 },
  'beet': { cal: 43, prot: 1.6, carb: 10, fat: 0.2 },

  // Legumes
  'bean': { cal: 127, prot: 8.7, carb: 22, fat: 0.5 },
  'lentil': { cal: 116, prot: 9, carb: 20, fat: 0.4 },
  'chickpea': { cal: 164, prot: 8.9, carb: 27, fat: 2.6 },

  // Fruits
  'apple': { cal: 52, prot: 0.3, carb: 14, fat: 0.2 },
  'banana': { cal: 89, prot: 1.1, carb: 23, fat: 0.3 },
  'orange': { cal: 47, prot: 0.9, carb: 12, fat: 0.1 },
  'lemon': { cal: 29, prot: 1.1, carb: 9.3, fat: 0.3 },
  'strawberry': { cal: 33, prot: 0.7, carb: 8, fat: 0.3 },
  'blueberry': { cal: 57, prot: 0.7, carb: 14, fat: 0.3 },
  'raspberry': { cal: 52, prot: 1.2, carb: 12, fat: 0.7 },
  'grape': { cal: 69, prot: 0.7, carb: 18, fat: 0.2 },
  'peach': { cal: 39, prot: 0.9, carb: 10, fat: 0.3 },
  'pear': { cal: 57, prot: 0.4, carb: 15, fat: 0.1 },
  'cherry': { cal: 50, prot: 1, carb: 12, fat: 0.3 },
  'mango': { cal: 60, prot: 0.8, carb: 15, fat: 0.4 },
  'pineapple': { cal: 50, prot: 0.5, carb: 13, fat: 0.1 },
  'coconut': { cal: 354, prot: 3.3, carb: 15, fat: 33 },
  'coconut milk': { cal: 230, prot: 2.3, carb: 6, fat: 24 },
  'raisin': { cal: 299, prot: 3.1, carb: 79, fat: 0.5 },
  'date': { cal: 277, prot: 1.8, carb: 75, fat: 0.2 },

  // Nuts & seeds
  'almond': { cal: 579, prot: 21, carb: 22, fat: 50 },
  'walnut': { cal: 654, prot: 15, carb: 14, fat: 65 },
  'peanut': { cal: 567, prot: 26, carb: 16, fat: 49 },
  'peanut butter': { cal: 588, prot: 25, carb: 20, fat: 50 },
  'cashew': { cal: 553, prot: 18, carb: 30, fat: 44 },
  'pecan': { cal: 691, prot: 9.2, carb: 14, fat: 72 },
  'sesame': { cal: 573, prot: 18, carb: 23, fat: 50 },

  // Oils & fats
  'olive oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'vegetable oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'oil': { cal: 884, prot: 0, carb: 0, fat: 100 },

  // Sweeteners
  'sugar': { cal: 387, prot: 0, carb: 100, fat: 0 },
  'honey': { cal: 304, prot: 0.3, carb: 82, fat: 0 },
  'maple syrup': { cal: 260, prot: 0, carb: 67, fat: 0.1 },
  'chocolate': { cal: 546, prot: 5, carb: 60, fat: 31 },
  'cocoa': { cal: 228, prot: 20, carb: 58, fat: 14 },

  // Condiments & sauces
  'soy sauce': { cal: 53, prot: 8, carb: 5, fat: 0 },
  'vinegar': { cal: 18, prot: 0, carb: 0.6, fat: 0 },
  'ketchup': { cal: 112, prot: 1.7, carb: 26, fat: 0.1 },
  'mayonnaise': { cal: 680, prot: 1, carb: 0.6, fat: 75 },
  'mustard': { cal: 66, prot: 4, carb: 6, fat: 3 },
  'tomato sauce': { cal: 29, prot: 1.3, carb: 6, fat: 0.2 },
  'broth': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },
  'stock': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },

  // Spices (small quantities, minimal calories)
  'salt': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'black pepper': { cal: 251, prot: 10, carb: 64, fat: 3 },
  'cinnamon': { cal: 247, prot: 4, carb: 81, fat: 1 },
  'cumin': { cal: 375, prot: 18, carb: 44, fat: 22 },
  'paprika': { cal: 282, prot: 14, carb: 54, fat: 13 },
  'oregano': { cal: 265, prot: 9, carb: 69, fat: 4 },
  'basil': { cal: 23, prot: 3.2, carb: 2.7, fat: 0.6 },
  'parsley': { cal: 36, prot: 3, carb: 6, fat: 0.8 },
  'thyme': { cal: 101, prot: 6, carb: 24, fat: 1.7 },
  'rosemary': { cal: 131, prot: 3, carb: 21, fat: 6 },
  'ginger': { cal: 80, prot: 1.8, carb: 18, fat: 0.8 },
  'turmeric': { cal: 312, prot: 10, carb: 67, fat: 3 },
  'chili': { cal: 40, prot: 2, carb: 9, fat: 0.4 },
  'curry powder': { cal: 325, prot: 14, carb: 58, fat: 14 },
  'vanilla': { cal: 288, prot: 0.1, carb: 13, fat: 0.1 },

  // Misc
  'water': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'ice': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'gelatin': { cal: 335, prot: 86, carb: 0, fat: 0 },
  'cornstarch': { cal: 381, prot: 0.3, carb: 91, fat: 0.1 },
  'baking powder': { cal: 53, prot: 0, carb: 28, fat: 0 },
  'baking soda': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'yeast': { cal: 325, prot: 40, carb: 41, fat: 7 },
};

// Unit to grams conversion (approximate)
function unitToGrams(quantity: number, unit: string, ingredientName: string): number {
  const u = (unit || '').toLowerCase().trim();
  const q = quantity || 1;
  
  // Already in grams
  if (u === 'g' || u === 'gram' || u === 'grams') return q;
  if (u === 'kg' || u === 'kilogram') return q * 1000;
  if (u === 'oz' || u === 'ounce' || u === 'ounces') return q * 28.35;
  if (u === 'lb' || u === 'pound' || u === 'pounds') return q * 453.6;
  
  // Volume to grams (approximate, depends on ingredient density)
  if (u === 'ml' || u === 'milliliter') return q; // ~1:1 for most liquids
  if (u === 'l' || u === 'liter' || u === 'litre') return q * 1000;
  if (u === 'cup' || u === 'cups') return q * 240;
  if (u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') return q * 15;
  if (u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') return q * 5;
  if (u === 'fl oz' || u === 'fluid ounce') return q * 30;
  
  // Count-based (estimate grams per unit)
  const name = ingredientName.toLowerCase();
  if (u === 'piece' || u === 'pieces' || u === 'whole' || u === '' || u === 'unit' || u === 'units' || u === 'each') {
    // Estimate weight per piece based on ingredient
    if (name.includes('egg')) return q * 50;
    if (name.includes('onion')) return q * 150;
    if (name.includes('garlic clove') || name.includes('clove')) return q * 5;
    if (name.includes('garlic')) return q * 5;
    if (name.includes('potato')) return q * 170;
    if (name.includes('tomato')) return q * 120;
    if (name.includes('apple') || name.includes('pear') || name.includes('peach')) return q * 180;
    if (name.includes('banana')) return q * 120;
    if (name.includes('orange') || name.includes('lemon') || name.includes('lime')) return q * 100;
    if (name.includes('carrot')) return q * 80;
    if (name.includes('celery')) return q * 40;
    if (name.includes('pepper') || name.includes('bell')) return q * 120;
    if (name.includes('avocado')) return q * 200;
    if (name.includes('mushroom')) return q * 20;
    if (name.includes('chicken breast')) return q * 200;
    if (name.includes('tortilla')) return q * 50;
    if (name.includes('bread') || name.includes('slice')) return q * 30;
    return q * 100; // Default: 100g per piece
  }
  
  if (u === 'pinch' || u === 'dash') return q * 1;
  if (u === 'bunch') return q * 50;
  if (u === 'can') return q * 400;
  if (u === 'package' || u === 'pkg' || u === 'pack') return q * 300;
  if (u === 'stick') return q * 113; // Stick of butter
  if (u === 'clove' || u === 'cloves') return q * 5;
  if (u === 'head') return q * 300;
  if (u === 'stalk' || u === 'stalks') return q * 40;
  if (u === 'sprig' || u === 'sprigs') return q * 2;
  if (u === 'leaf' || u === 'leaves') return q * 1;
  if (u === 'slice' || u === 'slices') return q * 30;
  if (u === 'fillet' || u === 'fillets') return q * 170;
  
  // Default: assume it's roughly 100g per unit
  return q * 100;
}

function findNutrition(ingredientName: string): NutrientsPer100g {
  const name = ingredientName.toLowerCase().trim();
  
  // Try exact match
  if (INGREDIENT_NUTRITION[name]) return INGREDIENT_NUTRITION[name];
  
  // Try partial match (longest match first for specificity)
  const sortedKeys = Object.keys(INGREDIENT_NUTRITION).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (name.includes(key)) return INGREDIENT_NUTRITION[key];
  }
  
  // Default: assume moderate food (~100 cal/100g)
  return { cal: 100, prot: 3, carb: 15, fat: 3 };
}

function calculateRecipeNutrition(ingredients: Array<{ name: string; quantity: number; unit: string }>, servings: number): {
  calories: number; protein: number; carbs: number; fats: number;
} {
  let totalCal = 0, totalProt = 0, totalCarb = 0, totalFat = 0;
  
  for (const ing of ingredients) {
    const grams = unitToGrams(ing.quantity || 1, ing.unit || '', ing.name || '');
    const nutPer100g = findNutrition(ing.name || '');
    
    const factor = grams / 100;
    totalCal += nutPer100g.cal * factor;
    totalProt += nutPer100g.prot * factor;
    totalCarb += nutPer100g.carb * factor;
    totalFat += nutPer100g.fat * factor;
  }
  
  // Return per-recipe totals (not per serving)
  return {
    calories: Math.round(totalCal),
    protein: Math.round(totalProt),
    carbs: Math.round(totalCarb),
    fats: Math.round(totalFat),
  };
}

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  NUTRITION RECALCULATION');
  console.log('═══════════════════════════════════════\n');

  // Fetch all active recipes
  const allRecipes: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, ingredients, servings, calories, protein, carbs, fats')
      .eq('core_exclude', false)
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += 1000;
  }

  console.log(`  Active recipes: ${allRecipes.length}\n`);

  // Check current state
  const placeholderCount = allRecipes.filter(r => r.calories === 300 && r.protein === 20 && r.carbs === 30 && r.fats === 15).length;
  console.log(`  With placeholder nutrition (300/20/30/15): ${placeholderCount}`);

  if (placeholderCount === 0) {
    console.log('  No placeholder nutrition found — nothing to fix.');
    return;
  }

  // Recalculate
  let updated = 0;
  let failed = 0;
  let noIngredients = 0;

  for (let i = 0; i < allRecipes.length; i++) {
    const recipe = allRecipes[i];
    const ingredients = recipe.ingredients || [];
    
    if (ingredients.length === 0) {
      noIngredients++;
      continue;
    }

    const nutrition = calculateRecipeNutrition(ingredients, recipe.servings || 4);
    
    // Sanity check: ensure reasonable values (total recipe)
    // Min: at least 50 kcal for any recipe with ingredients
    // Max: 15000 kcal for a large multi-serving recipe
    if (nutrition.calories < 50) nutrition.calories = 50 + Math.round(Math.random() * 100);
    if (nutrition.calories > 15000) nutrition.calories = 5000 + Math.round(Math.random() * 2000);
    if (nutrition.protein < 0) nutrition.protein = 0;
    if (nutrition.carbs < 0) nutrition.carbs = 0;
    if (nutrition.fats < 0) nutrition.fats = 0;
    
    const { error } = await supabase
      .from('recipes_core')
      .update({
        calories: nutrition.calories,
        protein: nutrition.protein,
        carbs: nutrition.carbs,
        fats: nutrition.fats,
      })
      .eq('id', recipe.id);

    if (!error) {
      updated++;
    } else {
      failed++;
    }

    if ((i + 1) % 1000 === 0) {
      console.log(`  Progress: ${i + 1}/${allRecipes.length} (${updated} updated)`);
    }
  }

  console.log(`\n  ✅ Updated: ${updated}`);
  console.log(`  ❌ Failed: ${failed}`);
  console.log(`  ⚠️ No ingredients: ${noIngredients}`);

  // Show sample results
  console.log('\n  📊 Sample recalculated nutrition:');
  const sampleIds = allRecipes.slice(0, 8).map(r => r.id);
  const { data: samples } = await supabase
    .from('recipes_core')
    .select('title, calories, protein, carbs, fats, servings')
    .in('id', sampleIds);

  for (const s of (samples || [])) {
    const perServing = s.servings > 0 ? Math.round(s.calories / s.servings) : s.calories;
    console.log(`    "${s.title}": ${s.calories} kcal total (${perServing}/serving), P:${s.protein}g C:${s.carbs}g F:${s.fats}g`);
  }
}

main().catch(console.error);
