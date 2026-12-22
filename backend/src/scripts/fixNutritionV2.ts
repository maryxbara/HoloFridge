/**
 * Fix Nutrition Data V2 — Recalculates ALL nutrition from ingredients
 * 
 * Stores:
 *   - calories, protein, carbs, fats (PER SERVING)
 *   - total_weight_g (total recipe weight in grams)
 *   - calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g (PER 100g)
 * 
 * Validates per-100g values to ensure realistic ranges (max ~500 kcal/100g for mixed dishes).
 * 
 * Run: npx tsx src/scripts/fixNutritionV2.ts
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

interface NutrientsPer100g { cal: number; prot: number; carb: number; fat: number; }

// ── Comprehensive ingredient nutrition database (per 100g, USDA-based) ──
const INGREDIENT_NUTRITION: Record<string, NutrientsPer100g> = {
  // Proteins
  'chicken': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'chicken breast': { cal: 165, prot: 31, carb: 0, fat: 3.6 },
  'chicken thigh': { cal: 209, prot: 26, carb: 0, fat: 10.9 },
  'chicken wing': { cal: 203, prot: 30, carb: 0, fat: 8 },
  'chicken leg': { cal: 184, prot: 26, carb: 0, fat: 8 },
  'turkey': { cal: 135, prot: 30, carb: 0, fat: 1 },
  'beef': { cal: 250, prot: 26, carb: 0, fat: 15 },
  'ground beef': { cal: 250, prot: 26, carb: 0, fat: 15 },
  'steak': { cal: 271, prot: 26, carb: 0, fat: 18 },
  'pork': { cal: 242, prot: 27, carb: 0, fat: 14 },
  'pork chop': { cal: 231, prot: 26, carb: 0, fat: 13 },
  'bacon': { cal: 541, prot: 37, carb: 1.4, fat: 42 },
  'ham': { cal: 145, prot: 21, carb: 1.5, fat: 5.5 },
  'sausage': { cal: 301, prot: 12, carb: 2, fat: 27 },
  'lamb': { cal: 294, prot: 25, carb: 0, fat: 21 },
  'fish': { cal: 136, prot: 20, carb: 0, fat: 6 },
  'salmon': { cal: 208, prot: 20, carb: 0, fat: 13 },
  'tuna': { cal: 130, prot: 29, carb: 0, fat: 0.6 },
  'cod': { cal: 82, prot: 18, carb: 0, fat: 0.7 },
  'shrimp': { cal: 99, prot: 24, carb: 0.2, fat: 0.3 },
  'prawn': { cal: 99, prot: 24, carb: 0.2, fat: 0.3 },
  'crab': { cal: 97, prot: 19, carb: 0, fat: 1.5 },
  'lobster': { cal: 89, prot: 19, carb: 0, fat: 0.9 },
  'tofu': { cal: 76, prot: 8, carb: 1.9, fat: 4.8 },
  'tempeh': { cal: 192, prot: 20, carb: 8, fat: 11 },
  'egg': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'eggs': { cal: 155, prot: 13, carb: 1.1, fat: 11 },
  'duck': { cal: 337, prot: 19, carb: 0, fat: 28 },
  'venison': { cal: 158, prot: 30, carb: 0, fat: 3.2 },
  'anchovy': { cal: 131, prot: 20, carb: 0, fat: 4.8 },

  // Dairy
  'milk': { cal: 61, prot: 3.2, carb: 4.8, fat: 3.3 },
  'whole milk': { cal: 61, prot: 3.2, carb: 4.8, fat: 3.3 },
  'skim milk': { cal: 34, prot: 3.4, carb: 5, fat: 0.1 },
  'cream': { cal: 340, prot: 2, carb: 3, fat: 36 },
  'heavy cream': { cal: 340, prot: 2, carb: 3, fat: 36 },
  'whipping cream': { cal: 340, prot: 2, carb: 3, fat: 36 },
  'half and half': { cal: 130, prot: 3, carb: 4, fat: 12 },
  'butter': { cal: 717, prot: 0.9, carb: 0.1, fat: 81 },
  'cheese': { cal: 402, prot: 25, carb: 1.3, fat: 33 },
  'cheddar': { cal: 402, prot: 25, carb: 1.3, fat: 33 },
  'cream cheese': { cal: 342, prot: 6, carb: 4, fat: 34 },
  'parmesan': { cal: 431, prot: 38, carb: 4, fat: 29 },
  'mozzarella': { cal: 280, prot: 28, carb: 3, fat: 17 },
  'ricotta': { cal: 174, prot: 11, carb: 3, fat: 13 },
  'feta': { cal: 264, prot: 14, carb: 4, fat: 21 },
  'gouda': { cal: 356, prot: 25, carb: 2.2, fat: 27 },
  'brie': { cal: 334, prot: 21, carb: 0.5, fat: 28 },
  'yogurt': { cal: 59, prot: 10, carb: 3.6, fat: 0.4 },
  'greek yogurt': { cal: 59, prot: 10, carb: 3.6, fat: 0.4 },
  'sour cream': { cal: 198, prot: 2.4, carb: 4.6, fat: 20 },
  'condensed milk': { cal: 321, prot: 8, carb: 54, fat: 9 },
  'evaporated milk': { cal: 134, prot: 7, carb: 10, fat: 8 },
  'buttermilk': { cal: 40, prot: 3.3, carb: 4.8, fat: 0.9 },
  'mascarpone': { cal: 429, prot: 5, carb: 3, fat: 44 },

  // Grains & Starches (cooked weights where applicable)
  'rice': { cal: 130, prot: 2.7, carb: 28, fat: 0.3 },
  'arborio rice': { cal: 130, prot: 2.7, carb: 28, fat: 0.3 },
  'brown rice': { cal: 123, prot: 2.7, carb: 26, fat: 1 },
  'pasta': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'spaghetti': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'penne': { cal: 131, prot: 5, carb: 25, fat: 1.1 },
  'noodle': { cal: 138, prot: 4.5, carb: 25, fat: 2 },
  'noodles': { cal: 138, prot: 4.5, carb: 25, fat: 2 },
  'bread': { cal: 265, prot: 9, carb: 49, fat: 3.2 },
  'breadcrumbs': { cal: 395, prot: 13, carb: 72, fat: 5 },
  'flour': { cal: 364, prot: 10, carb: 76, fat: 1 },
  'all-purpose flour': { cal: 364, prot: 10, carb: 76, fat: 1 },
  'whole wheat flour': { cal: 340, prot: 13, carb: 72, fat: 2.5 },
  'oats': { cal: 389, prot: 17, carb: 66, fat: 6.9 },
  'oatmeal': { cal: 68, prot: 2.5, carb: 12, fat: 1.4 },
  'tortilla': { cal: 312, prot: 8, carb: 52, fat: 8 },
  'pita': { cal: 275, prot: 9, carb: 56, fat: 1.2 },
  'couscous': { cal: 112, prot: 3.8, carb: 23, fat: 0.2 },
  'quinoa': { cal: 120, prot: 4.4, carb: 22, fat: 1.9 },
  'polenta': { cal: 70, prot: 1.7, carb: 15, fat: 0.3 },
  'cornmeal': { cal: 362, prot: 8.1, carb: 77, fat: 3.6 },
  'panko': { cal: 395, prot: 13, carb: 72, fat: 5 },

  // Vegetables
  'potato': { cal: 77, prot: 2, carb: 17, fat: 0.1 },
  'potatoes': { cal: 77, prot: 2, carb: 17, fat: 0.1 },
  'sweet potato': { cal: 86, prot: 1.6, carb: 20, fat: 0.1 },
  'tomato': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'tomatoes': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'cherry tomato': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'canned tomatoes': { cal: 18, prot: 0.9, carb: 3.9, fat: 0.2 },
  'tomato paste': { cal: 82, prot: 4.3, carb: 19, fat: 0.5 },
  'tomato sauce': { cal: 29, prot: 1.3, carb: 6, fat: 0.2 },
  'sun-dried tomatoes': { cal: 258, prot: 14, carb: 56, fat: 3 },
  'onion': { cal: 40, prot: 1.1, carb: 9.3, fat: 0.1 },
  'onions': { cal: 40, prot: 1.1, carb: 9.3, fat: 0.1 },
  'red onion': { cal: 40, prot: 1.1, carb: 9.3, fat: 0.1 },
  'shallot': { cal: 72, prot: 2.5, carb: 17, fat: 0.1 },
  'garlic': { cal: 149, prot: 6.4, carb: 33, fat: 0.5 },
  'carrot': { cal: 41, prot: 0.9, carb: 10, fat: 0.2 },
  'carrots': { cal: 41, prot: 0.9, carb: 10, fat: 0.2 },
  'celery': { cal: 16, prot: 0.7, carb: 3, fat: 0.2 },
  'bell pepper': { cal: 31, prot: 1, carb: 6, fat: 0.3 },
  'pepper': { cal: 31, prot: 1, carb: 6, fat: 0.3 },
  'green pepper': { cal: 20, prot: 0.9, carb: 4.6, fat: 0.2 },
  'red pepper': { cal: 31, prot: 1, carb: 6, fat: 0.3 },
  'jalapeno': { cal: 29, prot: 0.9, carb: 6.5, fat: 0.4 },
  'chili pepper': { cal: 40, prot: 1.9, carb: 9, fat: 0.4 },
  'broccoli': { cal: 34, prot: 2.8, carb: 7, fat: 0.4 },
  'cauliflower': { cal: 25, prot: 1.9, carb: 5, fat: 0.3 },
  'spinach': { cal: 23, prot: 2.9, carb: 3.6, fat: 0.4 },
  'kale': { cal: 49, prot: 4.3, carb: 9, fat: 0.9 },
  'lettuce': { cal: 15, prot: 1.4, carb: 2.9, fat: 0.2 },
  'arugula': { cal: 25, prot: 2.6, carb: 3.7, fat: 0.7 },
  'cabbage': { cal: 25, prot: 1.3, carb: 6, fat: 0.1 },
  'mushroom': { cal: 22, prot: 3.1, carb: 3.3, fat: 0.3 },
  'mushrooms': { cal: 22, prot: 3.1, carb: 3.3, fat: 0.3 },
  'porcini': { cal: 22, prot: 3.1, carb: 3.3, fat: 0.3 },
  'shiitake': { cal: 34, prot: 2.2, carb: 7, fat: 0.5 },
  'corn': { cal: 86, prot: 3.2, carb: 19, fat: 1.2 },
  'pea': { cal: 81, prot: 5.4, carb: 14, fat: 0.4 },
  'peas': { cal: 81, prot: 5.4, carb: 14, fat: 0.4 },
  'green beans': { cal: 31, prot: 1.8, carb: 7, fat: 0.2 },
  'zucchini': { cal: 17, prot: 1.2, carb: 3.1, fat: 0.3 },
  'squash': { cal: 16, prot: 1, carb: 3.4, fat: 0.2 },
  'butternut squash': { cal: 45, prot: 1, carb: 12, fat: 0.1 },
  'pumpkin': { cal: 26, prot: 1, carb: 6.5, fat: 0.1 },
  'eggplant': { cal: 25, prot: 1, carb: 6, fat: 0.2 },
  'cucumber': { cal: 16, prot: 0.7, carb: 3.6, fat: 0.1 },
  'asparagus': { cal: 20, prot: 2.2, carb: 3.9, fat: 0.1 },
  'avocado': { cal: 160, prot: 2, carb: 9, fat: 15 },
  'artichoke': { cal: 47, prot: 3.3, carb: 11, fat: 0.2 },
  'beet': { cal: 43, prot: 1.6, carb: 10, fat: 0.2 },
  'leek': { cal: 61, prot: 1.5, carb: 14, fat: 0.3 },
  'radish': { cal: 16, prot: 0.7, carb: 3.4, fat: 0.1 },
  'turnip': { cal: 28, prot: 0.9, carb: 6, fat: 0.1 },
  'parsnip': { cal: 75, prot: 1.2, carb: 18, fat: 0.3 },
  'fennel': { cal: 31, prot: 1.2, carb: 7, fat: 0.2 },

  // Legumes
  'bean': { cal: 127, prot: 8.7, carb: 22, fat: 0.5 },
  'beans': { cal: 127, prot: 8.7, carb: 22, fat: 0.5 },
  'black bean': { cal: 132, prot: 8.9, carb: 24, fat: 0.5 },
  'kidney bean': { cal: 127, prot: 8.7, carb: 22, fat: 0.5 },
  'white bean': { cal: 139, prot: 9.7, carb: 25, fat: 0.4 },
  'cannellini': { cal: 139, prot: 9.7, carb: 25, fat: 0.4 },
  'lentil': { cal: 116, prot: 9, carb: 20, fat: 0.4 },
  'lentils': { cal: 116, prot: 9, carb: 20, fat: 0.4 },
  'chickpea': { cal: 164, prot: 8.9, carb: 27, fat: 2.6 },
  'chickpeas': { cal: 164, prot: 8.9, carb: 27, fat: 2.6 },
  'edamame': { cal: 121, prot: 12, carb: 9, fat: 5 },

  // Fruits
  'apple': { cal: 52, prot: 0.3, carb: 14, fat: 0.2 },
  'banana': { cal: 89, prot: 1.1, carb: 23, fat: 0.3 },
  'orange': { cal: 47, prot: 0.9, carb: 12, fat: 0.1 },
  'lemon': { cal: 29, prot: 1.1, carb: 9.3, fat: 0.3 },
  'lemon juice': { cal: 22, prot: 0.4, carb: 6.9, fat: 0.2 },
  'lime': { cal: 30, prot: 0.7, carb: 11, fat: 0.2 },
  'lime juice': { cal: 25, prot: 0.4, carb: 8.4, fat: 0.1 },
  'strawberry': { cal: 33, prot: 0.7, carb: 8, fat: 0.3 },
  'strawberries': { cal: 33, prot: 0.7, carb: 8, fat: 0.3 },
  'blueberry': { cal: 57, prot: 0.7, carb: 14, fat: 0.3 },
  'blueberries': { cal: 57, prot: 0.7, carb: 14, fat: 0.3 },
  'raspberry': { cal: 52, prot: 1.2, carb: 12, fat: 0.7 },
  'cranberry': { cal: 46, prot: 0.4, carb: 12, fat: 0.1 },
  'grape': { cal: 69, prot: 0.7, carb: 18, fat: 0.2 },
  'mango': { cal: 60, prot: 0.8, carb: 15, fat: 0.4 },
  'pineapple': { cal: 50, prot: 0.5, carb: 13, fat: 0.1 },
  'peach': { cal: 39, prot: 0.9, carb: 10, fat: 0.3 },
  'pear': { cal: 57, prot: 0.4, carb: 15, fat: 0.1 },
  'cherry': { cal: 50, prot: 1, carb: 12, fat: 0.3 },
  'plum': { cal: 46, prot: 0.7, carb: 11, fat: 0.3 },
  'fig': { cal: 74, prot: 0.8, carb: 19, fat: 0.3 },
  'date': { cal: 277, prot: 1.8, carb: 75, fat: 0.2 },
  'coconut': { cal: 354, prot: 3.3, carb: 15, fat: 33 },
  'coconut milk': { cal: 230, prot: 2.3, carb: 6, fat: 24 },
  'coconut cream': { cal: 330, prot: 3, carb: 7, fat: 34 },
  'raisin': { cal: 299, prot: 3.1, carb: 79, fat: 0.5 },
  'raisins': { cal: 299, prot: 3.1, carb: 79, fat: 0.5 },
  'dried fruit': { cal: 240, prot: 2, carb: 60, fat: 0.5 },

  // Nuts & Seeds
  'almond': { cal: 579, prot: 21, carb: 22, fat: 50 },
  'almonds': { cal: 579, prot: 21, carb: 22, fat: 50 },
  'walnut': { cal: 654, prot: 15, carb: 14, fat: 65 },
  'walnuts': { cal: 654, prot: 15, carb: 14, fat: 65 },
  'peanut': { cal: 567, prot: 26, carb: 16, fat: 49 },
  'peanuts': { cal: 567, prot: 26, carb: 16, fat: 49 },
  'peanut butter': { cal: 588, prot: 25, carb: 20, fat: 50 },
  'cashew': { cal: 553, prot: 18, carb: 30, fat: 44 },
  'pistachio': { cal: 560, prot: 20, carb: 28, fat: 45 },
  'pecan': { cal: 691, prot: 9, carb: 14, fat: 72 },
  'hazelnut': { cal: 628, prot: 15, carb: 17, fat: 61 },
  'pine nut': { cal: 673, prot: 14, carb: 13, fat: 68 },
  'pine nuts': { cal: 673, prot: 14, carb: 13, fat: 68 },
  'sunflower seed': { cal: 584, prot: 21, carb: 20, fat: 51 },
  'sesame': { cal: 573, prot: 18, carb: 23, fat: 50 },
  'sesame seeds': { cal: 573, prot: 18, carb: 23, fat: 50 },
  'chia seed': { cal: 486, prot: 17, carb: 42, fat: 31 },
  'flaxseed': { cal: 534, prot: 18, carb: 29, fat: 42 },
  'tahini': { cal: 595, prot: 17, carb: 22, fat: 54 },

  // Fats & Oils
  'olive oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'extra virgin olive oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'vegetable oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'canola oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'coconut oil': { cal: 862, prot: 0, carb: 0, fat: 100 },
  'sesame oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'oil': { cal: 884, prot: 0, carb: 0, fat: 100 },
  'lard': { cal: 902, prot: 0, carb: 0, fat: 100 },
  'ghee': { cal: 900, prot: 0, carb: 0, fat: 100 },

  // Sweeteners & Baking
  'sugar': { cal: 387, prot: 0, carb: 100, fat: 0 },
  'brown sugar': { cal: 380, prot: 0, carb: 98, fat: 0 },
  'powdered sugar': { cal: 389, prot: 0, carb: 100, fat: 0 },
  'icing sugar': { cal: 389, prot: 0, carb: 100, fat: 0 },
  'honey': { cal: 304, prot: 0.3, carb: 82, fat: 0 },
  'maple syrup': { cal: 260, prot: 0, carb: 67, fat: 0 },
  'molasses': { cal: 290, prot: 0, carb: 75, fat: 0 },
  'agave': { cal: 310, prot: 0, carb: 76, fat: 0 },
  'chocolate': { cal: 546, prot: 5, carb: 60, fat: 31 },
  'dark chocolate': { cal: 546, prot: 5, carb: 60, fat: 31 },
  'chocolate chips': { cal: 546, prot: 5, carb: 60, fat: 31 },
  'cocoa': { cal: 228, prot: 20, carb: 58, fat: 14 },
  'cocoa powder': { cal: 228, prot: 20, carb: 58, fat: 14 },
  'cornstarch': { cal: 381, prot: 0.3, carb: 91, fat: 0.1 },
  'baking powder': { cal: 53, prot: 0, carb: 28, fat: 0 },
  'baking soda': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'yeast': { cal: 325, prot: 40, carb: 41, fat: 7 },
  'gelatin': { cal: 335, prot: 86, carb: 0, fat: 0 },
  'vanilla': { cal: 288, prot: 0.1, carb: 13, fat: 0.1 },
  'vanilla extract': { cal: 288, prot: 0.1, carb: 13, fat: 0.1 },

  // Condiments & Sauces
  'soy sauce': { cal: 53, prot: 8, carb: 5, fat: 0 },
  'fish sauce': { cal: 35, prot: 5, carb: 4, fat: 0 },
  'worcestershire': { cal: 78, prot: 0, carb: 19, fat: 0 },
  'vinegar': { cal: 18, prot: 0, carb: 0.6, fat: 0 },
  'balsamic vinegar': { cal: 88, prot: 0.5, carb: 17, fat: 0 },
  'wine vinegar': { cal: 19, prot: 0, carb: 0.3, fat: 0 },
  'mayonnaise': { cal: 680, prot: 1, carb: 0.6, fat: 75 },
  'ketchup': { cal: 112, prot: 1.7, carb: 26, fat: 0.4 },
  'mustard': { cal: 66, prot: 4, carb: 6, fat: 3 },
  'dijon mustard': { cal: 66, prot: 4, carb: 6, fat: 3 },
  'hot sauce': { cal: 11, prot: 0.5, carb: 2, fat: 0.2 },
  'sriracha': { cal: 93, prot: 2, carb: 19, fat: 1 },
  'pesto': { cal: 387, prot: 5, carb: 6, fat: 39 },
  'miso': { cal: 199, prot: 12, carb: 26, fat: 6 },
  'hoisin sauce': { cal: 220, prot: 3.3, carb: 44, fat: 3.4 },
  'oyster sauce': { cal: 51, prot: 1, carb: 11, fat: 0.3 },

  // Canned & Prepared
  'broth': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },
  'stock': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },
  'chicken broth': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },
  'beef broth': { cal: 7, prot: 1, carb: 0.3, fat: 0.1 },
  'vegetable broth': { cal: 7, prot: 0.5, carb: 1.3, fat: 0.1 },
  'wine': { cal: 83, prot: 0.1, carb: 2.6, fat: 0 },
  'white wine': { cal: 82, prot: 0.1, carb: 2.6, fat: 0 },
  'red wine': { cal: 85, prot: 0.1, carb: 2.6, fat: 0 },
  'beer': { cal: 43, prot: 0.5, carb: 3.6, fat: 0 },

  // Spices & Herbs (all per 100g but used in tiny amounts)
  'salt': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'black pepper': { cal: 251, prot: 10, carb: 64, fat: 3.3 },
  'garlic powder': { cal: 331, prot: 16.8, carb: 73, fat: 0.7 },
  'onion powder': { cal: 341, prot: 10.4, carb: 79, fat: 1 },
  'paprika': { cal: 282, prot: 14.1, carb: 54, fat: 12.9 },
  'smoked paprika': { cal: 282, prot: 14.1, carb: 54, fat: 12.9 },
  'cayenne': { cal: 318, prot: 12, carb: 57, fat: 17 },
  'chili powder': { cal: 282, prot: 12, carb: 50, fat: 14 },
  'chili flakes': { cal: 282, prot: 12, carb: 50, fat: 14 },
  'cumin': { cal: 375, prot: 17.8, carb: 44, fat: 22 },
  'coriander': { cal: 298, prot: 12, carb: 55, fat: 18 },
  'turmeric': { cal: 354, prot: 8, carb: 65, fat: 10 },
  'cinnamon': { cal: 247, prot: 4, carb: 81, fat: 1.2 },
  'ginger': { cal: 80, prot: 1.8, carb: 18, fat: 0.8 },
  'fresh ginger': { cal: 80, prot: 1.8, carb: 18, fat: 0.8 },
  'nutmeg': { cal: 525, prot: 6, carb: 49, fat: 36 },
  'clove': { cal: 274, prot: 6, carb: 66, fat: 13 },
  'oregano': { cal: 265, prot: 9, carb: 69, fat: 4.3 },
  'basil': { cal: 22, prot: 3.2, carb: 2.6, fat: 0.6 },
  'fresh basil': { cal: 22, prot: 3.2, carb: 2.6, fat: 0.6 },
  'parsley': { cal: 36, prot: 3, carb: 6, fat: 0.8 },
  'fresh parsley': { cal: 36, prot: 3, carb: 6, fat: 0.8 },
  'cilantro': { cal: 23, prot: 2.1, carb: 3.7, fat: 0.5 },
  'dill': { cal: 43, prot: 3.5, carb: 7, fat: 1.1 },
  'thyme': { cal: 101, prot: 6, carb: 24, fat: 1.7 },
  'rosemary': { cal: 131, prot: 3.3, carb: 21, fat: 5.9 },
  'mint': { cal: 44, prot: 3.3, carb: 8, fat: 0.7 },
  'sage': { cal: 315, prot: 10.6, carb: 61, fat: 12.7 },
  'bay leaf': { cal: 313, prot: 8, carb: 75, fat: 8 },
  'chive': { cal: 30, prot: 3.3, carb: 4.4, fat: 0.7 },
  'chives': { cal: 30, prot: 3.3, carb: 4.4, fat: 0.7 },
  'tarragon': { cal: 295, prot: 23, carb: 50, fat: 7 },
  'saffron': { cal: 310, prot: 11, carb: 65, fat: 6 },
  'cardamom': { cal: 311, prot: 11, carb: 68, fat: 7 },
  'star anise': { cal: 337, prot: 18, carb: 50, fat: 16 },
  'allspice': { cal: 263, prot: 6, carb: 73, fat: 9 },

  // Liquids & Others
  'water': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'ice': { cal: 0, prot: 0, carb: 0, fat: 0 },
  'juice': { cal: 46, prot: 0.7, carb: 11, fat: 0.1 },
  'orange juice': { cal: 46, prot: 0.7, carb: 11, fat: 0.1 },
  'apple juice': { cal: 46, prot: 0.1, carb: 11, fat: 0.1 },
  'cream of mushroom': { cal: 51, prot: 0.8, carb: 4, fat: 3.5 },
  'cream of chicken': { cal: 56, prot: 1.5, carb: 4, fat: 3.8 },
};

// ── Unit to grams conversion ──
function unitToGrams(quantity: number, unit: string, ingredientName: string): number {
  const u = (unit || '').toLowerCase().trim();
  const q = quantity || 0;
  if (q <= 0) return 0;

  // Standard weight units
  if (u === 'g' || u === 'gram' || u === 'grams') return q;
  if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return q * 1000;
  if (u === 'oz' || u === 'ounce' || u === 'ounces') return q * 28.35;
  if (u === 'lb' || u === 'pound' || u === 'pounds') return q * 453.6;

  // Volume units (density ≈ 1 for most cooking liquids)
  if (u === 'ml' || u === 'milliliter' || u === 'milliliters') return q;
  if (u === 'l' || u === 'liter' || u === 'litre' || u === 'liters') return q * 1000;
  if (u === 'cup' || u === 'cups') return q * 240;
  if (u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') return q * 15;
  if (u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') return q * 5;

  // Small measures
  if (u === 'pinch' || u === 'dash') return q * 0.5;
  if (u === 'bunch') return q * 50;
  if (u === 'can' || u === 'cans') return q * 400;
  if (u === 'clove' || u === 'cloves') return q * 5;
  if (u === 'sprig' || u === 'sprigs') return q * 2;
  if (u === 'leaf' || u === 'leaves') return q * 1;
  if (u === 'slice' || u === 'slices') return q * 25;
  if (u === 'fillet' || u === 'fillets') return q * 170;
  if (u === 'stick' || u === 'sticks') return q * 113;
  if (u === 'head') return q * 300; // head of lettuce/cabbage
  if (u === 'stalk' || u === 'stalks') return q * 60;
  if (u === 'strip' || u === 'strips') return q * 15;
  if (u === 'handful') return q * 30;
  if (u === 'splash') return q * 5;
  if (u === 'drizzle') return q * 5;

  // Count-based or no unit — estimate weight by ingredient type
  const name = ingredientName.toLowerCase();
  if (name.includes('egg')) return q * 50;
  if (name.includes('garlic clove') || name.includes('clove of garlic')) return q * 5;
  if (name.includes('garlic')) return q * 5;
  if (name.includes('onion')) return q * 110;
  if (name.includes('shallot')) return q * 30;
  if (name.includes('potato')) return q * 150;
  if (name.includes('tomato')) return q * 100;
  if (name.includes('apple') || name.includes('pear') || name.includes('peach')) return q * 150;
  if (name.includes('banana')) return q * 100;
  if (name.includes('orange') || name.includes('lemon') || name.includes('lime')) return q * 80;
  if (name.includes('carrot')) return q * 70;
  if (name.includes('pepper') || name.includes('bell')) return q * 120;
  if (name.includes('chicken breast')) return q * 170;
  if (name.includes('chicken thigh')) return q * 120;
  if (name.includes('chicken leg')) return q * 200;
  if (name.includes('tortilla')) return q * 40;
  if (name.includes('bread')) return q * 30; // per slice
  if (name.includes('mushroom')) return q * 15;
  if (name.includes('sausage')) return q * 100;
  if (name.includes('zucchini')) return q * 200;
  if (name.includes('cucumber')) return q * 200;
  if (name.includes('avocado')) return q * 150;
  if (name.includes('celery')) return q * 60;

  // If quantity is very large (>10) and ambiguous unit, likely grams
  if (q > 10 && (!u || u === 'piece' || u === 'pieces' || u === 'pcs' || u === 'unit' || u === 'units')) {
    return q; // treat as grams
  }

  // Default: moderate per-piece weight
  return q * 50;
}

// ── Ingredient nutrition lookup ──
function findNutrition(ingredientName: string): NutrientsPer100g {
  const name = ingredientName.toLowerCase().trim();
  if (INGREDIENT_NUTRITION[name]) return INGREDIENT_NUTRITION[name];

  // Try longest-key-first partial match
  const sortedKeys = Object.keys(INGREDIENT_NUTRITION).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (name.includes(key)) return INGREDIENT_NUTRITION[key];
  }

  // Default moderate food
  return { cal: 80, prot: 3, carb: 12, fat: 2 };
}

// ── Core calculation ──
interface RecipeNutritionResult {
  // Per serving
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  // Per 100g
  total_weight_g: number;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fats_per_100g: number;
}

function calculateRecipeNutrition(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  servings: number,
  mealType: string,
): RecipeNutritionResult {
  let totalCal = 0, totalProt = 0, totalCarb = 0, totalFat = 0;
  let totalWeightG = 0;

  for (const ing of ingredients) {
    const grams = unitToGrams(ing.quantity || 0, ing.unit || '', ing.name || '');
    // Cap individual ingredient at 2kg to prevent extreme values from data errors
    const cappedGrams = Math.min(grams, 2000);
    totalWeightG += cappedGrams;

    const nutPer100g = findNutrition(ing.name || '');
    const factor = cappedGrams / 100;
    totalCal += nutPer100g.cal * factor;
    totalProt += nutPer100g.prot * factor;
    totalCarb += nutPer100g.carb * factor;
    totalFat += nutPer100g.fat * factor;
  }

  const s = Math.max(servings || 1, 1);

  // ── Calculate per-100g values ──
  let cal100 = 0, prot100 = 0, carb100 = 0, fat100 = 0;
  if (totalWeightG > 0) {
    cal100 = (totalCal / totalWeightG) * 100;
    prot100 = (totalProt / totalWeightG) * 100;
    carb100 = (totalCarb / totalWeightG) * 100;
    fat100 = (totalFat / totalWeightG) * 100;
  }

  // ── Validate per-100g ── mixed dishes rarely exceed 400 kcal/100g
  // (pure fats/oils can be ~900, but a finished dish? rarely > 400)
  const MAX_KCAL_PER_100G = 500; // generous cap
  if (cal100 > MAX_KCAL_PER_100G) {
    const scale = MAX_KCAL_PER_100G / cal100;
    totalCal *= scale;
    totalProt *= scale;
    totalCarb *= scale;
    totalFat *= scale;
    cal100 = MAX_KCAL_PER_100G;
    prot100 *= scale;
    carb100 *= scale;
    fat100 *= scale;
  }

  // ── Validate macros per 100g (protein + carbs + fats ≤ 100g) ──
  const macroSum = prot100 + carb100 + fat100;
  if (macroSum > 100) {
    const macroScale = 100 / macroSum;
    prot100 *= macroScale;
    carb100 *= macroScale;
    fat100 *= macroScale;
    totalProt *= macroScale;
    totalCarb *= macroScale;
    totalFat *= macroScale;
  }

  // Per serving values
  const perServingCal = totalCal / s;
  const perServingProt = totalProt / s;
  const perServingCarb = totalCarb / s;
  const perServingFat = totalFat / s;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    // Per serving (rounded to integers — DB columns are INTEGER type)
    calories: Math.round(perServingCal),
    protein: Math.round(perServingProt),
    carbs: Math.round(perServingCarb),
    fats: Math.round(perServingFat),
    // Per 100g
    total_weight_g: Math.round(totalWeightG),
    calories_per_100g: round2(cal100),
    protein_per_100g: round2(prot100),
    carbs_per_100g: round2(carb100),
    fats_per_100g: round2(fat100),
  };
}

// ── Main ──
async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  NUTRITION RECALCULATION V2');
  console.log('  Stores per-serving AND per-100g');
  console.log('═══════════════════════════════════════\n');

  const allRecipes: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, ingredients, servings, meal_type, calories, protein, carbs, fats')
      .eq('core_exclude', false)
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += 1000;
  }

  console.log(`  Active recipes: ${allRecipes.length}\n`);

  let updated = 0;
  let failed = 0;
  let skippedNoIngredients = 0;
  const BATCH_SIZE = 50;

  for (let i = 0; i < allRecipes.length; i += BATCH_SIZE) {
    const batch = allRecipes.slice(i, i + BATCH_SIZE);
    const promises = batch.map(recipe => {
      const ingredients = recipe.ingredients || [];
      if (ingredients.length === 0) {
        skippedNoIngredients++;
        return Promise.resolve();
      }

      const normalized = ingredients.map((ing: any) => ({
        name: String(ing.name || ing.item || ing.ingredient || '').trim(),
        quantity: typeof ing.quantity === 'number' ? ing.quantity : parseFloat(String(ing.quantity ?? 1)) || 1,
        unit: String(ing.unit || 'g').trim(),
      })).filter((i: any) => i.name.length > 0);

      if (normalized.length === 0) {
        skippedNoIngredients++;
        return Promise.resolve();
      }

      const nutrition = calculateRecipeNutrition(
        normalized,
        recipe.servings || 4,
        recipe.meal_type || 'dinner',
      );

      return supabase
        .from('recipes_core')
        .update({
          // Per serving
          calories: nutrition.calories,
          protein: nutrition.protein,
          carbs: nutrition.carbs,
          fats: nutrition.fats,
          // Per 100g
          total_weight_g: nutrition.total_weight_g,
          calories_per_100g: nutrition.calories_per_100g,
          protein_per_100g: nutrition.protein_per_100g,
          carbs_per_100g: nutrition.carbs_per_100g,
          fats_per_100g: nutrition.fats_per_100g,
        })
        .eq('id', recipe.id)
        .then(({ error }) => {
          if (!error) {
            updated++;
          } else {
            failed++;
            if (failed <= 5) console.error(`  ⚠️ Update error for "${recipe.title}":`, error.message);
          }
        });
    });
    await Promise.all(promises);

    if ((i + BATCH_SIZE) % 2000 < BATCH_SIZE) {
      console.log(`  Progress: ${Math.min(i + BATCH_SIZE, allRecipes.length)}/${allRecipes.length} (${updated} updated)`);
    }
  }

  console.log(`\n  ✅ Updated: ${updated}`);
  console.log(`  ❌ Failed: ${failed}`);
  console.log(`  ⏭️  Skipped (no ingredients): ${skippedNoIngredients}`);

  // ── Show sample ──
  console.log('\n  📊 Sample recipes (per serving | per 100g):');
  const sampleRecipes = allRecipes.filter((_, idx) => idx % 800 === 0).slice(0, 15);
  const sampleIds = sampleRecipes.map(r => r.id);
  const { data: samples } = await supabase
    .from('recipes_core')
    .select('title, calories, protein, carbs, fats, servings, meal_type, total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g')
    .in('id', sampleIds);

  for (const s of (samples || [])) {
    const srv = s.servings || 4;
    console.log(`    "${s.title}" [${s.meal_type}] ${srv} srv:`);
    console.log(`      Per serving: ${s.calories} kcal, P:${s.protein}g C:${s.carbs}g F:${s.fats}g`);
    console.log(`      Per 100g:    ${s.calories_per_100g} kcal, P:${s.protein_per_100g}g C:${s.carbs_per_100g}g F:${s.fats_per_100g}g (total weight: ${s.total_weight_g}g)`);
  }

  // ── Distribution check (per 100g) ──
  console.log('\n  📊 Calorie distribution (per 100g):');
  const ranges = [
    { label: '< 50 kcal/100g', min: 0, max: 50 },
    { label: '50-100 kcal/100g', min: 50, max: 100 },
    { label: '100-200 kcal/100g', min: 100, max: 200 },
    { label: '200-300 kcal/100g', min: 200, max: 300 },
    { label: '300-400 kcal/100g', min: 300, max: 400 },
    { label: '400-500 kcal/100g', min: 400, max: 500 },
    { label: '> 500 kcal/100g', min: 500, max: Infinity },
  ];

  const { data: all } = await supabase
    .from('recipes_core')
    .select('calories_per_100g')
    .eq('core_exclude', false)
    .not('calories_per_100g', 'is', null);

  for (const range of ranges) {
    const count = (all || []).filter(r => {
      const cal = r.calories_per_100g || 0;
      return cal >= range.min && cal < range.max;
    }).length;
    console.log(`    ${range.label}: ${count} recipes`);
  }

  // Also show per-serving distribution for reference
  console.log('\n  📊 Calorie distribution (per serving):');
  const srvRanges = [
    { label: '< 100 kcal/srv', min: 0, max: 100 },
    { label: '100-250 kcal/srv', min: 100, max: 250 },
    { label: '250-500 kcal/srv', min: 250, max: 500 },
    { label: '500-800 kcal/srv', min: 500, max: 800 },
    { label: '> 800 kcal/srv', min: 800, max: Infinity },
  ];

  const { data: allSrv } = await supabase
    .from('recipes_core')
    .select('calories, servings')
    .eq('core_exclude', false);

  for (const range of srvRanges) {
    const count = (allSrv || []).filter(r => {
      const perServing = (r.calories || 0) / Math.max(r.servings || 4, 1);
      return perServing >= range.min && perServing < range.max;
    }).length;
    console.log(`    ${range.label}: ${count} recipes`);
  }
}

main().catch(console.error);
