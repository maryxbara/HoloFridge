/**
 * Manual Add Suggestions Catalog
 * Curated list of common products for the manual add multi-select flow
 */

import { INVENTORY_CATEGORIES, INVENTORY_LOCATIONS, ESSENTIALS_CATEGORY } from '@/config/constants';
import { getProductSizeOverride } from '@/utils/productSizeOverrides';

export interface ProductSuggestion {
  id: string;
  emoji: string;
  nameKey: string; // i18n key from products namespace
  defaultName: string; // Fallback English name
  /**
   * Display name in the user's language for a product whose translation comes
   * from the database rather than the bundled locale files (an
   * `ingredient_catalog` row). Curated entries leave this unset and resolve
   * through `nameKey` instead. Display only — `defaultName` stays the canonical
   * English name that is written to inventory and matched against recipes.
   */
  localizedName?: string;
  defaultUnit: 'pcs' | 'g' | 'kg' | 'ml' | 'L';
  defaultLocation: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  defaultCategory: string;
  popularityRank: number; // Lower = more popular
  synonyms?: string[]; // For search matching
  defaultQuantity?: number; // Pre-filled quantity when added (defaults to 1)
  /**
   * Average weight (g) of one typical piece, for products people naturally
   * count in pieces (zucchini, carrot, egg…). Used only to show an approximate
   * piece-count hint next to a weight amount — display only, never stored.
   * Left undefined for bulk/loose products (flour, rice, milk, oil…).
   */
  averageUnitWeight?: number;
  /** Average volume (ml) of one typical piece, for countable volume products. */
  averageUnitVolume?: number;
  /**
   * Nutrition per 100 g/ml, present on results from the full `products`
   * database (server-side search). Persisted onto the inventory item so the
   * Item Details screen can show the "Nutrition · 100 g" row.
   */
  kcalPer100g?: number | null;
  proteinPer100g?: number | null;
  fatPer100g?: number | null;
  carbsPer100g?: number | null;
}

// Product catalog with ~250 common items
export const PRODUCT_SUGGESTIONS: ProductSuggestion[] = [
  // === VEGETABLES & FRUITS (Fridge) ===
  { id: 'tomato', emoji: '🍅', nameKey: 'products.tomatoes', defaultName: 'Tomatoes', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 1, synonyms: ['tomato'] },
  { id: 'cucumber', emoji: '🥒', nameKey: 'products.cucumber', defaultName: 'Cucumber', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 2, synonyms: ['cucumbers'] },
  { id: 'carrot', emoji: '🥕', nameKey: 'products.carrots', defaultName: 'Carrots', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 3, synonyms: ['carrot'] },
  { id: 'lettuce', emoji: '🥬', nameKey: 'products.lettuce', defaultName: 'Lettuce', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 4, synonyms: ['salad', 'greens'] },
  { id: 'spinach', emoji: '🥬', nameKey: 'products.spinach', defaultName: 'Spinach', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 5 },
  { id: 'broccoli', emoji: '🥦', nameKey: 'products.broccoli', defaultName: 'Broccoli', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 6 },
  // "Pepper" on its own is the spice, as in "salt and pepper", so it is not a
  // synonym here: a recipe asking for pepper must not be answered — nor have a
  // whole vegetable deducted for it — by a bell pepper.
  { id: 'pepper', emoji: '🫑', nameKey: 'products.bellpeppers', defaultName: 'Bell Peppers', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 7, synonyms: ['capsicum'] },
  { id: 'onion', emoji: '🧅', nameKey: 'products.onions', defaultName: 'Onions', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 8, synonyms: ['onion'] },
  { id: 'garlic', emoji: '🧄', nameKey: 'products.garlic', defaultName: 'Garlic', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 9 },
  { id: 'potato', emoji: '🥔', nameKey: 'products.potatoes', defaultName: 'Potatoes', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 10, synonyms: ['potato'] },
  { id: 'mushroom', emoji: '🍄', nameKey: 'products.mushrooms', defaultName: 'Mushrooms', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 11, synonyms: ['mushroom'] },
  { id: 'corn', emoji: '🌽', nameKey: 'products.corn', defaultName: 'Corn', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 12 },
  { id: 'avocado', emoji: '🥑', nameKey: 'products.avocado', defaultName: 'Avocado', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 13, synonyms: ['avocados'] },
  { id: 'eggplant', emoji: '🍆', nameKey: 'products.eggplant', defaultName: 'Eggplant', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 14, synonyms: ['aubergine'] },
  { id: 'zucchini', emoji: '🥒', nameKey: 'products.zucchini', defaultName: 'Zucchini', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 15, synonyms: ['courgette'] },
  { id: 'cabbage', emoji: '🥬', nameKey: 'products.cabbage', defaultName: 'Cabbage', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 16 },
  { id: 'celery', emoji: '🥬', nameKey: 'products.celery', defaultName: 'Celery', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 17 },
  { id: 'beetroot', emoji: 'emoji_0232', nameKey: 'products.beetroot', defaultName: 'Beetroot', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 18, synonyms: ['beet', 'beets'] },
  { id: 'peas', emoji: '🫛', nameKey: 'products.peas', defaultName: 'Peas', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 19 },
  { id: 'greenbeans', emoji: 'emoji_0324', nameKey: 'products.greenbeans', defaultName: 'Green Beans', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 20 },
  
  // Fruits
  { id: 'apple', emoji: '🍎', nameKey: 'products.apples', defaultName: 'Apples', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 21, synonyms: ['apple'] },
  { id: 'banana', emoji: '🍌', nameKey: 'products.bananas', defaultName: 'Bananas', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 22, synonyms: ['banana'] },
  { id: 'orange', emoji: '🍊', nameKey: 'products.oranges', defaultName: 'Oranges', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 23, synonyms: ['orange'] },
  { id: 'lemon', emoji: '🍋', nameKey: 'products.lemon', defaultName: 'Lemon', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 24, synonyms: ['lemons'] },
  { id: 'lime', emoji: 'emoji_0360', nameKey: 'products.lime', defaultName: 'Lime', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 25, synonyms: ['limes'] },
  { id: 'strawberry', emoji: '🍓', nameKey: 'products.strawberries', defaultName: 'Strawberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 26, synonyms: ['strawberry'] },
  { id: 'grapes', emoji: '🍇', nameKey: 'products.grapes', defaultName: 'Grapes', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 27, synonyms: ['grape'] },
  { id: 'watermelon', emoji: '🍉', nameKey: 'products.watermelon', defaultName: 'Watermelon', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 28 },
  { id: 'pineapple', emoji: '🍍', nameKey: 'products.pineapple', defaultName: 'Pineapple', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 29 },
  { id: 'mango', emoji: '🥭', nameKey: 'products.mango', defaultName: 'Mango', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 30, synonyms: ['mangos', 'mangoes'] },
  { id: 'peach', emoji: '🍑', nameKey: 'products.peach', defaultName: 'Peach', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 31, synonyms: ['peaches'] },
  { id: 'cherry', emoji: '🍒', nameKey: 'products.cherries', defaultName: 'Cherries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 32, synonyms: ['cherry'] },
  { id: 'kiwi', emoji: '🥝', nameKey: 'products.kiwi', defaultName: 'Kiwi', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 33, synonyms: ['kiwis'] },
  { id: 'coconut', emoji: '🥥', nameKey: 'products.coconut', defaultName: 'Coconut', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 34 },
  
  // === DAIRY & EGGS ===
  { id: 'milk', emoji: '🥛', nameKey: 'products.milk', defaultName: 'Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 35 },
  { id: 'eggs', emoji: '🥚', nameKey: 'products.eggs', defaultName: 'Eggs', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36, synonyms: ['egg'] },
  { id: 'eggspack6', emoji: '🥚', nameKey: 'products.eggspack6', defaultName: 'Eggs (pack of 6)', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36.1, synonyms: ['egg', 'eggs', 'pack of eggs', '6 eggs', 'egg pack'], defaultQuantity: 6 },
  { id: 'eggspack10', emoji: '🥚', nameKey: 'products.eggspack10', defaultName: 'Eggs (pack of 10)', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36.2, synonyms: ['egg', 'eggs', 'pack of eggs', '10 eggs', 'egg pack'], defaultQuantity: 10 },
  { id: 'eggspack12', emoji: '🥚', nameKey: 'products.eggspack12', defaultName: 'Eggs (pack of 12)', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36.3, synonyms: ['egg', 'eggs', 'pack of eggs', '12 eggs', 'egg pack', 'dozen eggs'], defaultQuantity: 12 },
  { id: 'eggspack18', emoji: '🥚', nameKey: 'products.eggspack18', defaultName: 'Eggs (pack of 18)', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36.4, synonyms: ['egg', 'eggs', 'pack of eggs', '18 eggs', 'egg pack'], defaultQuantity: 18 },
  { id: 'eggspack30', emoji: '🥚', nameKey: 'products.eggspack30', defaultName: 'Eggs (pack of 30)', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 36.5, synonyms: ['egg', 'eggs', 'pack of eggs', '30 eggs', 'egg pack', 'egg tray'], defaultQuantity: 30 },
  { id: 'cheese', emoji: '🧀', nameKey: 'products.cheese', defaultName: 'Cheese', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 37 },
  { id: 'butter', emoji: '🧈', nameKey: 'products.butter', defaultName: 'Butter', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 38 },
  { id: 'yogurt', emoji: '🥛', nameKey: 'products.yogurt', defaultName: 'Yogurt', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 39, synonyms: ['yoghurt'] },
  { id: 'cream', emoji: 'emoji_0288', nameKey: 'products.cream', defaultName: 'Cream', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 40 },
  { id: 'sourcream', emoji: 'emoji_0442', nameKey: 'products.sourcream', defaultName: 'Sour Cream', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 41 },
  { id: 'cottagecheese', emoji: 'emoji_0281', nameKey: 'products.cottagecheese', defaultName: 'Cottage Cheese', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 42 },
  { id: 'mozzarella', emoji: '🧀', nameKey: 'products.mozzarella', defaultName: 'Mozzarella', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 43 },
  { id: 'cheddar', emoji: '🧀', nameKey: 'products.cheddar', defaultName: 'Cheddar', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 44 },
  { id: 'parmesan', emoji: '🧀', nameKey: 'products.parmesan', defaultName: 'Parmesan', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 45 },
  { id: 'feta', emoji: '🧀', nameKey: 'products.feta', defaultName: 'Feta', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 46 },
  { id: 'greekyogurt', emoji: '🥛', nameKey: 'products.greekyogurt', defaultName: 'Greek Yogurt', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 47 },
  { id: 'ricotta', emoji: 'emoji_0419', nameKey: 'products.ricotta', defaultName: 'Ricotta', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 48 },
  { id: 'mascarpone', emoji: 'emoji_0365', nameKey: 'products.mascarpone', defaultName: 'Mascarpone', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 49 },
  { id: 'brie', emoji: '🧀', nameKey: 'products.brie', defaultName: 'Brie', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 50 },
  
  // === MEAT, FISH & PROTEIN ===
  { id: 'chicken', emoji: '🍗', nameKey: 'products.chicken', defaultName: 'Chicken', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 51 },
  { id: 'chickenbreast', emoji: '🍗', nameKey: 'products.chickenbreast', defaultName: 'Chicken Breast', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 52 },
  { id: 'beef', emoji: '🥩', nameKey: 'products.beef', defaultName: 'Beef', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 53 },
  { id: 'groundbeef', emoji: '🥩', nameKey: 'products.groundbeef', defaultName: 'Ground Beef', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 54, synonyms: ['minced beef', 'mince'] },
  { id: 'pork', emoji: '🥩', nameKey: 'products.pork', defaultName: 'Pork', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 55 },
  { id: 'bacon', emoji: '🥓', nameKey: 'products.bacon', defaultName: 'Bacon', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 56 },
  { id: 'sausage', emoji: 'emoji_0427', nameKey: 'products.sausages', defaultName: 'Sausages', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 57, synonyms: ['sausage'] },
  { id: 'ham', emoji: 'emoji_0337', nameKey: 'products.ham', defaultName: 'Ham', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 58 },
  { id: 'turkey', emoji: '🦃', nameKey: 'products.turkey', defaultName: 'Turkey', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 59 },
  { id: 'lamb', emoji: '🥩', nameKey: 'products.lamb', defaultName: 'Lamb', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 60 },
  { id: 'steak', emoji: '🥩', nameKey: 'products.steak', defaultName: 'Steak', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 61 },
  { id: 'salmon', emoji: '🐟', nameKey: 'products.salmon', defaultName: 'Salmon', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 62 },
  { id: 'tuna', emoji: '🐟', nameKey: 'products.tuna', defaultName: 'Tuna', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 63 },
  { id: 'cod', emoji: '🐟', nameKey: 'products.cod', defaultName: 'Cod', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 64 },
  { id: 'shrimp', emoji: '🦐', nameKey: 'products.shrimp', defaultName: 'Shrimp', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 65, synonyms: ['prawns'] },
  { id: 'tofu', emoji: '🧈', nameKey: 'products.tofu', defaultName: 'Tofu', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 66 },
  { id: 'tempeh', emoji: 'emoji_0453', nameKey: 'products.tempeh', defaultName: 'Tempeh', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 67 },
  { id: 'chickpeas', emoji: 'emoji_0273', nameKey: 'products.chickpeas', defaultName: 'Chickpeas', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.LEGUMES_BEANS, popularityRank: 68 },
  { id: 'lentils', emoji: 'emoji_0358', nameKey: 'products.lentils', defaultName: 'Lentils', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.LEGUMES_BEANS, popularityRank: 69 },
  { id: 'beans', emoji: '🫘', nameKey: 'products.beans', defaultName: 'Beans', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.LEGUMES_BEANS, popularityRank: 70 },
  { id: 'blackbeans', emoji: 'emoji_0248', nameKey: 'products.blackbeans', defaultName: 'Black Beans', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.LEGUMES_BEANS, popularityRank: 71 },
  { id: 'kidneybeans', emoji: 'emoji_0351', nameKey: 'products.kidneybeans', defaultName: 'Kidney Beans', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.LEGUMES_BEANS, popularityRank: 72 },
  
  // === GRAINS & BAKERY ===
  { id: 'bread', emoji: 'emoji_0256', nameKey: 'products.bread', defaultName: 'Bread', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 73 },
  { id: 'rice', emoji: '🍚', nameKey: 'products.rice', defaultName: 'Rice', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 74 },
  { id: 'pasta', emoji: '🍝', nameKey: 'products.pasta', defaultName: 'Pasta', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 75 },
  { id: 'spaghetti', emoji: '🍝', nameKey: 'products.spaghetti', defaultName: 'Spaghetti', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 76 },
  { id: 'noodles', emoji: '🍜', nameKey: 'products.noodles', defaultName: 'Noodles', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 77 },
  { id: 'quinoa', emoji: 'emoji_0405', nameKey: 'products.quinoa', defaultName: 'Quinoa', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 78 },
  { id: 'oats', emoji: '🥣', nameKey: 'products.oats', defaultName: 'Oats', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 79, synonyms: ['oatmeal'] },
  { id: 'cereal', emoji: 'emoji_0268', nameKey: 'products.cereal', defaultName: 'Cereal', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 80 },
  { id: 'flour', emoji: '🌾', nameKey: 'products.flour', defaultName: 'Flour', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 81 },
  { id: 'croissant', emoji: 'emoji_0291', nameKey: 'products.croissants', defaultName: 'Croissants', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 82, synonyms: ['croissant'] },
  { id: 'bagel', emoji: '🥯', nameKey: 'products.bagels', defaultName: 'Bagels', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 83, synonyms: ['bagel'] },
  { id: 'baguette', emoji: '🍞', nameKey: 'products.baguette', defaultName: 'Baguette', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 84 },
  { id: 'tortilla', emoji: '🫓', nameKey: 'products.tortilla', defaultName: 'Tortilla', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 85, synonyms: ['tortillas', 'wraps'] },
  
  // === FATS & OILS ===
  { id: 'oliveoil', emoji: '🫒', nameKey: 'products.oliveoil', defaultName: 'Olive Oil', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 86 },
  { id: 'coconutoil', emoji: 'emoji_0278', nameKey: 'products.coconutoil', defaultName: 'Coconut Oil', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 87 },
  { id: 'sunfloweroil', emoji: 'emoji_0449', nameKey: 'products.sunfloweroil', defaultName: 'Sunflower Oil', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 88, synonyms: ['vegetable oil'] },
  { id: 'sesameoil', emoji: 'emoji_0432', nameKey: 'products.sesameoil', defaultName: 'Sesame Oil', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 89 },
  
  // === READY MEALS & LEFTOVERS ===
  { id: 'pizza', emoji: '🍕', nameKey: 'products.pizza', defaultName: 'Pizza', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 90 },
  { id: 'soup', emoji: '🍲', nameKey: 'products.soup', defaultName: 'Soup', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 91 },
  { id: 'leftovers', emoji: '🍱', nameKey: 'products.leftovers', defaultName: 'Leftovers', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 92 },
  { id: 'sandwich', emoji: '🥪', nameKey: 'products.sandwich', defaultName: 'Sandwich', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 93, synonyms: ['sandwiches'] },
  { id: 'salad', emoji: '🥗', nameKey: 'products.salad', defaultName: 'Salad', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 94 },
  { id: 'sushi', emoji: '🍣', nameKey: 'products.sushi', defaultName: 'Sushi', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 95 },
  
  // === SWEETS & SNACKS ===
  { id: 'chocolate', emoji: '🍫', nameKey: 'products.chocolate', defaultName: 'Chocolate', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 96 },
  { id: 'cookies', emoji: '🍪', nameKey: 'products.cookies', defaultName: 'Cookies', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 97, synonyms: ['cookie', 'biscuits'] },
  { id: 'chips', emoji: '🍟', nameKey: 'products.chips', defaultName: 'Chips', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 98, synonyms: ['crisps'] },
  { id: 'popcorn', emoji: '🍿', nameKey: 'products.popcorn', defaultName: 'Popcorn', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 99 },
  { id: 'nuts', emoji: 'emoji_0373', nameKey: 'products.nuts', defaultName: 'Nuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 100 },
  { id: 'almonds', emoji: '🥜', nameKey: 'products.almonds', defaultName: 'Almonds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 101 },
  { id: 'peanuts', emoji: 'emoji_0384', nameKey: 'products.peanuts', defaultName: 'Peanuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 102 },
  { id: 'icecream', emoji: '🍨', nameKey: 'products.icecream', defaultName: 'Ice Cream', defaultUnit: 'ml', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 103 },
  { id: 'candy', emoji: '🍬', nameKey: 'products.candy', defaultName: 'Candy', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 104, synonyms: ['sweets'] },
  { id: 'cake', emoji: '🎂', nameKey: 'products.cake', defaultName: 'Cake', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 105 },
  { id: 'donut', emoji: '🍩', nameKey: 'products.donuts', defaultName: 'Donuts', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 106, synonyms: ['donut', 'doughnut'] },
  { id: 'muffin', emoji: '🧁', nameKey: 'products.muffins', defaultName: 'Muffins', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 107, synonyms: ['muffin'] },
  
  // === PANTRY STAPLES ===
  { id: 'salt', emoji: '🧂', nameKey: 'products.salt', defaultName: 'Salt', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 108 },
  { id: 'pepper', emoji: '🌶️', nameKey: 'products.blackpepper', defaultName: 'Black Pepper', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 109 },
  { id: 'sugar', emoji: '🍬', nameKey: 'products.sugar', defaultName: 'Sugar', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 110 },
  { id: 'honey', emoji: '🍯', nameKey: 'products.honey', defaultName: 'Honey', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 111 },
  { id: 'jam', emoji: '🍯', nameKey: 'products.jam', defaultName: 'Jam', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 112, synonyms: ['jelly', 'marmalade'] },
  { id: 'peanutbutter', emoji: '🥜', nameKey: 'products.peanutbutter', defaultName: 'Peanut Butter', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 113 },
  { id: 'nutella', emoji: '🍫', nameKey: 'products.nutella', defaultName: 'Nutella', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 114 },
  { id: 'syrup', emoji: '🍯', nameKey: 'products.syrup', defaultName: 'Syrup', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 115, synonyms: ['maple syrup'] },
  
  // === SAUCES & CONDIMENTS ===
  { id: 'ketchup', emoji: '🍅', nameKey: 'products.ketchup', defaultName: 'Ketchup', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 116 },
  { id: 'mustard', emoji: '🫙', nameKey: 'products.mustard', defaultName: 'Mustard', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 117 },
  { id: 'mayonnaise', emoji: '🫙', nameKey: 'products.mayonnaise', defaultName: 'Mayonnaise', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 118, synonyms: ['mayo'] },
  { id: 'soysauce', emoji: '🫙', nameKey: 'products.soyasauce', defaultName: 'Soy Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 119 },
  { id: 'tamari', emoji: '🫙', nameKey: 'products.tamari', defaultName: 'Tamari', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 119.5, synonyms: ['tamari sauce'] },
  { id: 'vinegar', emoji: '🫙', nameKey: 'products.vinegar', defaultName: 'Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 120 },
  { id: 'balsamic', emoji: '🫙', nameKey: 'products.balsamic', defaultName: 'Balsamic Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 121 },
  { id: 'salsa', emoji: '🫙', nameKey: 'products.salsa', defaultName: 'Salsa', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 122 },
  { id: 'hotsauce', emoji: '🌶️', nameKey: 'products.hotsauce', defaultName: 'Hot Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 123 },
  
  // === CANNED GOODS ===
  { id: 'cannedtomatoes', emoji: '🥫', nameKey: 'products.cannedtomatoes', defaultName: 'Canned Tomatoes', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 124 },
  { id: 'cannedtuna', emoji: '🥫', nameKey: 'products.cannedtuna', defaultName: 'Canned Tuna', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 125 },
  { id: 'cannedcorn', emoji: '🥫', nameKey: 'products.cannedcorn', defaultName: 'Canned Corn', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 126 },
  { id: 'cannedbeans', emoji: '🥫', nameKey: 'products.cannedbeans', defaultName: 'Canned Beans', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 127 },
  { id: 'coconutmilk', emoji: '🥥', nameKey: 'products.coconutmilk', defaultName: 'Coconut Milk', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 128 },
  { id: 'olives', emoji: 'emoji_0376', nameKey: 'products.olives', defaultName: 'Olives', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 129 },
  { id: 'pickles', emoji: '🥒', nameKey: 'products.pickles', defaultName: 'Pickles', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 130 },
  
  // === DRINKS ===
  { id: 'water', emoji: 'emoji_0467', nameKey: 'products.water', defaultName: 'Water', defaultUnit: 'L', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 131 },
  { id: 'juice', emoji: '🧃', nameKey: 'products.juice', defaultName: 'Juice', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 132 },
  { id: 'orangejuice', emoji: 'emoji_0377', nameKey: 'products.orangejuice', defaultName: 'Orange Juice', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 133 },
  { id: 'applejuice', emoji: 'emoji_0238', nameKey: 'products.applejuice', defaultName: 'Apple Juice', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 134 },
  { id: 'soda', emoji: 'emoji_0441', nameKey: 'products.soda', defaultName: 'Soda', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 135, synonyms: ['cola', 'soft drink'] },
  { id: 'coffee', emoji: '☕', nameKey: 'products.coffee', defaultName: 'Coffee', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 136 },
  { id: 'tea', emoji: '🫖', nameKey: 'products.tea', defaultName: 'Tea', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 137 },
  { id: 'almondmilk', emoji: 'emoji_0235', nameKey: 'products.almondmilk', defaultName: 'Almond Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 140 },
  { id: 'oatmilk', emoji: 'emoji_0374', nameKey: 'products.oatmilk', defaultName: 'Oat Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 141 },
  { id: 'soymilk', emoji: '🥛', nameKey: 'products.soymilk', defaultName: 'Soy Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 142 },
  { id: 'wine', emoji: 'emoji_0474', nameKey: 'products.wine', defaultName: 'Wine', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 143 },
  { id: 'whitewine', emoji: 'emoji_0471', nameKey: 'products.whitewine', defaultName: 'White Wine', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 144 },
  { id: 'redwine', emoji: 'emoji_0416', nameKey: 'products.redwine', defaultName: 'Red Wine', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 145 },
  { id: 'rum', emoji: 'emoji_0423', nameKey: 'products.rum', defaultName: 'Rum', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 146, synonyms: ['dark rum', 'white rum'] },
  
  // === HERBS & SPICES ===
  { id: 'basil', emoji: '🌿', nameKey: 'products.basil', defaultName: 'Basil', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 143 },
  { id: 'parsley', emoji: '🌿', nameKey: 'products.parsley', defaultName: 'Parsley', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 144 },
  { id: 'cilantro', emoji: '🌿', nameKey: 'products.cilantro', defaultName: 'Cilantro', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 145, synonyms: ['coriander'] },
  { id: 'mint', emoji: '🌿', nameKey: 'products.mint', defaultName: 'Mint', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 146 },
  { id: 'rosemary', emoji: '🌿', nameKey: 'products.rosemary', defaultName: 'Rosemary', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 147 },
  { id: 'thyme', emoji: '🌿', nameKey: 'products.thyme', defaultName: 'Thyme', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 148 },
  { id: 'oregano', emoji: '🌿', nameKey: 'products.oregano', defaultName: 'Oregano', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 149 },
  { id: 'ginger', emoji: '🫚', nameKey: 'products.ginger', defaultName: 'Ginger', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 150 },
  { id: 'cinnamon', emoji: '🌿', nameKey: 'products.cinnamon', defaultName: 'Cinnamon', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 151 },
  { id: 'paprika', emoji: '🌶️', nameKey: 'products.paprika', defaultName: 'Paprika', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 152 },
  { id: 'cumin', emoji: '🧂', nameKey: 'products.cumin', defaultName: 'Cumin', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 153 },
  { id: 'turmeric', emoji: '🧂', nameKey: 'products.turmeric', defaultName: 'Turmeric', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 154 },
  { id: 'chili', emoji: '🌶️', nameKey: 'products.chili', defaultName: 'Chili', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 155 },
  { id: 'vanilla', emoji: '🌿', nameKey: 'products.vanilla', defaultName: 'Vanilla', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 156 },
  
  // === BAKING ===
  { id: 'bakingpowder', emoji: '🥄', nameKey: 'products.bakingpowder', defaultName: 'Baking Powder', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 157 },
  { id: 'bakingsoda', emoji: '🥄', nameKey: 'products.bakingsoda', defaultName: 'Baking Soda', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 158 },
  { id: 'yeast', emoji: '🥄', nameKey: 'products.yeast', defaultName: 'Yeast', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 159 },
  { id: 'cocoa', emoji: 'emoji_0343', nameKey: 'products.cocoa', defaultName: 'Cocoa Powder', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 160 },
  { id: 'chocolatechips', emoji: '🍫', nameKey: 'products.chocolatechips', defaultName: 'Chocolate Chips', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 161 },
  
  // === FROZEN ===
  { id: 'frozenvegetables', emoji: 'emoji_0316', nameKey: 'products.frozenvegetables', defaultName: 'Frozen Vegetables', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 162 },
  { id: 'frozenfruit', emoji: 'emoji_0315', nameKey: 'products.frozenfruit', defaultName: 'Frozen Fruit', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 163 },
  { id: 'frozenberries', emoji: 'emoji_0312', nameKey: 'products.frozenberries', defaultName: 'Frozen Berries', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 164 },
  { id: 'frozenpizza', emoji: '🍕', nameKey: 'products.frozenpizza', defaultName: 'Frozen Pizza', defaultUnit: 'pcs', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 165 },
  { id: 'frozenchicken', emoji: 'emoji_0313', nameKey: 'products.frozenchicken', defaultName: 'Frozen Chicken', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 166 },
  { id: 'frozenfish', emoji: 'emoji_0314', nameKey: 'products.frozenfish', defaultName: 'Frozen Fish', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 167 },
  { id: 'frozenshrimp', emoji: '🦐', nameKey: 'products.frozenshrimp', defaultName: 'Frozen Shrimp', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 168 },
  // Frozen bags and mixes. Each name is a whole product so a Lithuanian
  // "Šaldytų daržovių mišinys" (or its PL/NL/SV/FI/DA/DE counterpart) resolves
  // to this entry instead of collapsing to the bare "Frozen" qualifier.
  { id: 'frozenvegetablemix', emoji: 'emoji_0316', nameKey: 'products.frozenvegetablemix', defaultName: 'Frozen Vegetable Mix', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 633, synonyms: ['frozen vegetables mix', 'frozen mixed vegetables', 'mixed frozen vegetables', 'frozen veggie mix', 'frozen vegetable mix bag', 'vegetable mix', 'daržovių mišinys', 'šaldytos daržovės mišinys', 'mrożonka warzywna', 'mieszanka warzywna mrożona', 'diepvries groentemix', 'gefrorene gemüsemischung', 'tiefkühl gemüsemischung', 'pakastettu vihannessekoitus', 'frosne grøntsager blanding', 'frysta grönsaker blandning', 'заморожені овочі суміш', 'замороженные овощи смесь'] },
  { id: 'frozenmix', emoji: '🧊', nameKey: 'products.frozenmix', defaultName: 'Frozen Mix', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 634, synonyms: ['frozen mix bag', 'frozen bag', 'mixed frozen bag', 'frozen blend', 'šaldytas mišinys maišelyje', 'mrożonka', 'tiefkühl mischung', 'gefrorene mischung', 'diepvries mix'] },
  { id: 'frozenpasta', emoji: '🍝', nameKey: 'products.frozenpasta', defaultName: 'Frozen Pasta', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 635, synonyms: ['frozen pasta bag', 'frozen pasta mix', 'frozen noodles', 'tiefkühl nudeln', 'gefrorene nudeln', 'tiefkühlpasta', 'diepvries pasta', 'mrożony makaron', 'mrożone pasta'] },
  { id: 'frozenchickenmix', emoji: 'emoji_0313', nameKey: 'products.frozenchickenmix', defaultName: 'Frozen Chicken Mix', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 636, synonyms: ['frozen chicken mix bag', 'frozen chicken bag', 'frozen chicken blend', 'tiefkühl hähnchenmischung', 'gefrorene hähnchenmischung', 'diepvries kipmix', 'mrożonka z kurczakiem', 'mrożona mieszanka kurczak'] },
  { id: 'frozencheesemix', emoji: '🧀', nameKey: 'products.frozencheesemix', defaultName: 'Frozen Cheese Mix', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 637, synonyms: ['frozen cheese mix bag', 'frozen cheese bag', 'frozen cheese blend', 'frozen grated cheese', 'tiefkühl käsemischung', 'gefrorene käsemischung', 'diepvries kaasmix', 'mrożonka serowa', 'mrożona mieszanka ser'] },
  { id: 'icecubes', emoji: 'emoji_0344', nameKey: 'products.icecubes', defaultName: 'Ice Cubes', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 169 },
  
  // === MORE PRODUCE ===
  { id: 'asparagus', emoji: 'emoji_0242', nameKey: 'products.asparagus', defaultName: 'Asparagus', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 170 },
  { id: 'artichoke', emoji: 'emoji_0240', nameKey: 'products.artichoke', defaultName: 'Artichoke', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 171 },
  { id: 'leek', emoji: 'emoji_0357', nameKey: 'products.leek', defaultName: 'Leek', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 172, synonyms: ['leeks'] },
  { id: 'springonion', emoji: 'emoji_0446', nameKey: 'products.springonion', defaultName: 'Spring Onion', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 173, synonyms: ['green onion', 'scallion'] },
  { id: 'cauliflower', emoji: 'emoji_0266', nameKey: 'products.cauliflower', defaultName: 'Cauliflower', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 174 },
  { id: 'brusselssprouts', emoji: 'emoji_0261', nameKey: 'products.brusselssprouts', defaultName: 'Brussels Sprouts', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 175 },
  { id: 'sweetpotato', emoji: '🍠', nameKey: 'products.sweetpotato', defaultName: 'Sweet Potato', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 176, synonyms: ['sweet potatoes', 'yam'] },
  { id: 'radish', emoji: 'emoji_0407', nameKey: 'products.radish', defaultName: 'Radish', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 177, synonyms: ['radishes'] },
  { id: 'turnip', emoji: 'emoji_0462', nameKey: 'products.turnip', defaultName: 'Turnip', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 178 },
  { id: 'pumpkin', emoji: '🎃', nameKey: 'products.pumpkin', defaultName: 'Pumpkin', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 179 },
  { id: 'squash', emoji: 'emoji_0447', nameKey: 'products.squash', defaultName: 'Squash', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 180 },
  
  // === MORE FRUITS ===
  { id: 'blueberry', emoji: 'emoji_0253', nameKey: 'products.blueberries', defaultName: 'Blueberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 181, synonyms: ['blueberry'] },
  { id: 'bogblueberry', emoji: '🫐', nameKey: 'products.bogblueberry', defaultName: 'Bog Blueberry', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 181, synonyms: ['bog blueberry', 'bog bilberry', 'голубика', 'лохина'] },
  { id: 'raspberry', emoji: 'emoji_0411', nameKey: 'products.raspberries', defaultName: 'Raspberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 182, synonyms: ['raspberry'] },
  { id: 'blackberry', emoji: 'emoji_0250', nameKey: 'products.blackberries', defaultName: 'Blackberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 183, synonyms: ['blackberry'] },
  { id: 'pomegranate', emoji: 'emoji_0394', nameKey: 'products.pomegranate', defaultName: 'Pomegranate', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 184 },
  { id: 'fig', emoji: 'emoji_0309', nameKey: 'products.figs', defaultName: 'Figs', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 185, synonyms: ['fig'] },
  { id: 'plum', emoji: '🍑', nameKey: 'products.plums', defaultName: 'Plums', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 186, synonyms: ['plum'] },
  { id: 'apricot', emoji: 'emoji_0239', nameKey: 'products.apricots', defaultName: 'Apricots', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 187, synonyms: ['apricot'] },
  { id: 'nectarine', emoji: 'emoji_0372', nameKey: 'products.nectarines', defaultName: 'Nectarines', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 188, synonyms: ['nectarine'] },
  { id: 'pear', emoji: '🍐', nameKey: 'products.pears', defaultName: 'Pears', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 189, synonyms: ['pear'] },
  { id: 'melon', emoji: '🍈', nameKey: 'products.melon', defaultName: 'Melon', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 190, synonyms: ['cantaloupe', 'honeydew'] },
  { id: 'papaya', emoji: 'emoji_0380', nameKey: 'products.papaya', defaultName: 'Papaya', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 191 },
  { id: 'passionfruit', emoji: 'emoji_0383', nameKey: 'products.passionfruit', defaultName: 'Passion Fruit', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 192 },
  { id: 'dragonfruit', emoji: 'emoji_0298', nameKey: 'products.dragonfruit', defaultName: 'Dragon Fruit', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 193 },
  
  // === MORE MEAT & SEAFOOD ===
  { id: 'porkchop', emoji: 'emoji_0395', nameKey: 'products.porkchop', defaultName: 'Pork Chop', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 194, synonyms: ['pork chops'] },
  { id: 'ribs', emoji: 'emoji_0417', nameKey: 'products.ribs', defaultName: 'Ribs', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 195 },
  { id: 'salami', emoji: 'emoji_0425', nameKey: 'products.salami', defaultName: 'Salami', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 196 },
  { id: 'pepperoni', emoji: 'emoji_0388', nameKey: 'products.pepperoni', defaultName: 'Pepperoni', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 197 },
  { id: 'prosciutto', emoji: 'emoji_0398', nameKey: 'products.prosciutto', defaultName: 'Prosciutto', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 198 },
  { id: 'chorizo', emoji: 'emoji_0274', nameKey: 'products.chorizo', defaultName: 'Chorizo', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 199 },
  { id: 'scallops', emoji: 'emoji_0428', nameKey: 'products.scallops', defaultName: 'Scallops', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 200 },
  { id: 'mussels', emoji: 'emoji_0369', nameKey: 'products.mussels', defaultName: 'Mussels', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 201 },
  { id: 'crab', emoji: '🦀', nameKey: 'products.crab', defaultName: 'Crab', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 202 },
  { id: 'lobster', emoji: '🦞', nameKey: 'products.lobster', defaultName: 'Lobster', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 203 },
  { id: 'squid', emoji: '🦑', nameKey: 'products.squid', defaultName: 'Squid', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 204, synonyms: ['calamari'] },
  { id: 'trout', emoji: '🐟', nameKey: 'products.trout', defaultName: 'Trout', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 205 },
  { id: 'mackerel', emoji: '🐟', nameKey: 'products.mackerel', defaultName: 'Mackerel', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 206 },
  { id: 'sardines', emoji: '🐟', nameKey: 'products.sardines', defaultName: 'Sardines', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 207 },
  { id: 'anchovies', emoji: '🐟', nameKey: 'products.anchovies', defaultName: 'Anchovies', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 208 },
  
  // === MORE CHEESE ===
  { id: 'gouda', emoji: '🧀', nameKey: 'products.gouda', defaultName: 'Gouda', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 209 },
  { id: 'camembert', emoji: 'emoji_0264', nameKey: 'products.camembert', defaultName: 'Camembert', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 210 },
  { id: 'bluecheese', emoji: 'emoji_0252', nameKey: 'products.bluecheese', defaultName: 'Blue Cheese', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 211, synonyms: ['gorgonzola'] },
  { id: 'halloumi', emoji: 'emoji_0336', nameKey: 'products.halloumi', defaultName: 'Halloumi', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 212 },
  { id: 'paneer', emoji: 'emoji_0379', nameKey: 'products.paneer', defaultName: 'Paneer', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 213 },
  { id: 'creamcheese', emoji: 'emoji_0287', nameKey: 'products.creamcheese', defaultName: 'Cream Cheese', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 214 },
  
  // === INTERNATIONAL ===
  { id: 'hummus', emoji: '🫘', nameKey: 'products.hummus', defaultName: 'Hummus', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 215 },
  { id: 'tahini', emoji: 'emoji_0452', nameKey: 'products.tahini', defaultName: 'Tahini', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 216 },
  { id: 'miso', emoji: '🫙', nameKey: 'products.miso', defaultName: 'Miso Paste', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 217 },
  { id: 'kimchi', emoji: '🥬', nameKey: 'products.kimchi', defaultName: 'Kimchi', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 218 },
  { id: 'sauerkraut', emoji: '🥬', nameKey: 'products.sauerkraut', defaultName: 'Sauerkraut', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, popularityRank: 219 },
  { id: 'currysauce', emoji: '🍛', nameKey: 'products.currysauce', defaultName: 'Curry Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 220 },
  { id: 'pestosauce', emoji: '🫙', nameKey: 'products.pesto', defaultName: 'Pesto', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 221 },
  { id: 'tomatosauce', emoji: '🍅', nameKey: 'products.tomatosauce', defaultName: 'Tomato Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 222, synonyms: ['marinara', 'pasta sauce'] },
  
  // === ADDITIONAL PRODUCTS ===
  // More Vegetables
  { id: 'kale', emoji: 'emoji_0350', nameKey: 'products.kale', defaultName: 'Kale', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 223 },
  { id: 'bokchoy', emoji: 'emoji_0254', nameKey: 'products.bokchoy', defaultName: 'Bok Choy', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 224 },
  { id: 'arugula', emoji: 'emoji_0241', nameKey: 'products.arugula', defaultName: 'Arugula', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 225, synonyms: ['rocket'] },
  { id: 'watercress', emoji: 'emoji_0468', nameKey: 'products.watercress', defaultName: 'Watercress', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 226 },
  { id: 'endive', emoji: 'emoji_0303', nameKey: 'products.endive', defaultName: 'Endive', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 227 },
  { id: 'fennel', emoji: 'emoji_0308', nameKey: 'products.fennel', defaultName: 'Fennel', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 228 },
  { id: 'kohlrabi', emoji: 'emoji_0352', nameKey: 'products.kohlrabi', defaultName: 'Kohlrabi', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 229 },
  { id: 'parsnip', emoji: 'emoji_0382', nameKey: 'products.parsnip', defaultName: 'Parsnip', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 230 },
  { id: 'rutabaga', emoji: '🥔', nameKey: 'products.rutabaga', defaultName: 'Rutabaga', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 231, synonyms: ['swede'] },
  { id: 'shallot', emoji: '🧅', nameKey: 'products.shallot', defaultName: 'Shallot', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 232, synonyms: ['shallots'] },
  { id: 'chives', emoji: '🌿', nameKey: 'products.chives', defaultName: 'Chives', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 233 },
  { id: 'dill', emoji: '🌿', nameKey: 'products.dill', defaultName: 'Dill', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 234 },
  { id: 'tarragon', emoji: '🌿', nameKey: 'products.tarragon', defaultName: 'Tarragon', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 235 },
  { id: 'sage', emoji: '🌿', nameKey: 'products.sage', defaultName: 'Sage', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 236 },
  { id: 'lemongrass', emoji: '🌿', nameKey: 'products.lemongrass', defaultName: 'Lemongrass', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SPICES_SEASONINGS, popularityRank: 237 },
  { id: 'jalapeno', emoji: '🌶️', nameKey: 'products.jalapeno', defaultName: 'Jalapeño', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 238 },
  { id: 'habanero', emoji: '🌶️', nameKey: 'products.habanero', defaultName: 'Habanero', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 239 },
  { id: 'serrano', emoji: 'emoji_0431', nameKey: 'products.serrano', defaultName: 'Serrano Pepper', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 240 },
  
  // More Fruits
  { id: 'grapefruit', emoji: 'emoji_0322', nameKey: 'products.grapefruit', defaultName: 'Grapefruit', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 241 },
  { id: 'tangerine', emoji: '🍊', nameKey: 'products.tangerine', defaultName: 'Tangerine', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 242, synonyms: ['mandarin', 'clementine'] },
  { id: 'cranberry', emoji: 'emoji_0285', nameKey: 'products.cranberries', defaultName: 'Cranberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 243, synonyms: ['cranberry'] },
  { id: 'gooseberry', emoji: 'emoji_0320', nameKey: 'products.gooseberries', defaultName: 'Gooseberries', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 244 },
  { id: 'currant', emoji: 'emoji_0292', nameKey: 'products.currants', defaultName: 'Currants', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 245, synonyms: ['redcurrant', 'blackcurrant'] },
  { id: 'lychee', emoji: 'emoji_0362', nameKey: 'products.lychee', defaultName: 'Lychee', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 246 },
  { id: 'rambutan', emoji: 'emoji_0409', nameKey: 'products.rambutan', defaultName: 'Rambutan', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 247 },
  { id: 'starfruit', emoji: 'emoji_0448', nameKey: 'products.starfruit', defaultName: 'Star Fruit', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 248, synonyms: ['carambola'] },
  { id: 'guava', emoji: 'emoji_0332', nameKey: 'products.guava', defaultName: 'Guava', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 249 },
  { id: 'persimmon', emoji: 'emoji_0389', nameKey: 'products.persimmon', defaultName: 'Persimmon', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 250 },
  { id: 'quince', emoji: 'emoji_0404', nameKey: 'products.quince', defaultName: 'Quince', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 251 },
  { id: 'dates', emoji: 'emoji_0293', nameKey: 'products.dates', defaultName: 'Dates', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 252 },
  { id: 'prunes', emoji: 'emoji_0400', nameKey: 'products.prunes', defaultName: 'Prunes', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 253 },
  { id: 'raisins', emoji: 'emoji_0408', nameKey: 'products.raisins', defaultName: 'Raisins', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 254 },
  { id: 'driedapricots', emoji: 'emoji_0299', nameKey: 'products.driedapricots', defaultName: 'Dried Apricots', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 255 },
  
  // More Dairy
  { id: 'kefir', emoji: '🥛', nameKey: 'products.kefir', defaultName: 'Kefir', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 256 },
  { id: 'buttermilk', emoji: 'emoji_0263', nameKey: 'products.buttermilk', defaultName: 'Buttermilk', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 257 },
  { id: 'halfandhalf', emoji: 'emoji_0334', nameKey: 'products.halfandhalf', defaultName: 'Half and Half', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 258 },
  { id: 'heavycream', emoji: 'emoji_0340', nameKey: 'products.heavycream', defaultName: 'Heavy Cream', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 259, synonyms: ['whipping cream'] },
  { id: 'cremefraiche', emoji: 'emoji_0289', nameKey: 'products.cremefraiche', defaultName: 'Crème Fraîche', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 260 },
  { id: 'quark', emoji: 'emoji_0403', nameKey: 'products.quark', defaultName: 'Quark', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 261 },
  { id: 'skyr', emoji: 'emoji_0437', nameKey: 'products.skyr', defaultName: 'Skyr', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 262 },
  { id: 'gruyere', emoji: 'emoji_0330', nameKey: 'products.gruyere', defaultName: 'Gruyère', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 263 },
  { id: 'emmental', emoji: 'emoji_0302', nameKey: 'products.emmental', defaultName: 'Emmental', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 264, synonyms: ['swiss cheese'] },
  { id: 'manchego', emoji: 'emoji_0364', nameKey: 'products.manchego', defaultName: 'Manchego', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 265 },
  { id: 'pecorino', emoji: 'emoji_0386', nameKey: 'products.pecorino', defaultName: 'Pecorino', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 266 },
  { id: 'provolone', emoji: 'emoji_0399', nameKey: 'products.provolone', defaultName: 'Provolone', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 267 },
  { id: 'burrata', emoji: '🧀', nameKey: 'products.burrata', defaultName: 'Burrata', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 268 },
  { id: 'quaileggs', emoji: 'emoji_0402', nameKey: 'products.quaileggs', defaultName: 'Quail Eggs', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 269 },
  
  // More Meat & Seafood
  { id: 'duck', emoji: 'emoji_0300', nameKey: 'products.duck', defaultName: 'Duck', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 270 },
  { id: 'goose', emoji: 'emoji_0319', nameKey: 'products.goose', defaultName: 'Goose', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 271 },
  { id: 'rabbit', emoji: 'emoji_0406', nameKey: 'products.rabbit', defaultName: 'Rabbit', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 272 },
  { id: 'venison', emoji: 'emoji_0465', nameKey: 'products.venison', defaultName: 'Venison', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 273, synonyms: ['deer'] },
  { id: 'veal', emoji: 'emoji_0464', nameKey: 'products.veal', defaultName: 'Veal', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 274 },
  { id: 'liverpate', emoji: 'emoji_0361', nameKey: 'products.liverpate', defaultName: 'Liver Pâté', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 275, synonyms: ['pate'] },
  { id: 'mortadella', emoji: 'emoji_0368', nameKey: 'products.mortadella', defaultName: 'Mortadella', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 276 },
  { id: 'bresaola', emoji: 'emoji_0258', nameKey: 'products.bresaola', defaultName: 'Bresaola', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 277 },
  { id: 'pancetta', emoji: 'emoji_0378', nameKey: 'products.pancetta', defaultName: 'Pancetta', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 278 },
  { id: 'guanciale', emoji: 'emoji_0331', nameKey: 'products.guanciale', defaultName: 'Guanciale', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 279 },
  { id: 'haddock', emoji: 'emoji_0333', nameKey: 'products.haddock', defaultName: 'Haddock', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 280 },
  { id: 'halibut', emoji: 'emoji_0335', nameKey: 'products.halibut', defaultName: 'Halibut', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 281 },
  { id: 'seabass', emoji: 'emoji_0429', nameKey: 'products.seabass', defaultName: 'Sea Bass', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 282 },
  { id: 'tilapia', emoji: 'emoji_0454', nameKey: 'products.tilapia', defaultName: 'Tilapia', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 283 },
  { id: 'swordfish', emoji: 'emoji_0451', nameKey: 'products.swordfish', defaultName: 'Swordfish', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 284 },
  { id: 'octopus', emoji: 'emoji_0375', nameKey: 'products.octopus', defaultName: 'Octopus', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 285 },
  { id: 'clams', emoji: 'emoji_0276', nameKey: 'products.clams', defaultName: 'Clams', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 286 },
  { id: 'oysters', emoji: '🦪', nameKey: 'products.oysters', defaultName: 'Oysters', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 287 },
  { id: 'caviar', emoji: 'emoji_0267', nameKey: 'products.caviar', defaultName: 'Caviar', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 288 },
  { id: 'smokedsalmon', emoji: '🐟', nameKey: 'products.smokedsalmon', defaultName: 'Smoked Salmon', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 289, synonyms: ['lox'] },
  
  // More Grains & Bakery
  { id: 'couscous', emoji: 'emoji_0283', nameKey: 'products.couscous', defaultName: 'Couscous', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 290 },
  { id: 'bulgur', emoji: 'emoji_0262', nameKey: 'products.bulgur', defaultName: 'Bulgur', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 291 },
  { id: 'barley', emoji: 'emoji_0245', nameKey: 'products.barley', defaultName: 'Barley', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 292 },
  { id: 'buckwheat', emoji: '🌾', nameKey: 'products.buckwheat', defaultName: 'Buckwheat', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 293 },
  { id: 'millet', emoji: 'emoji_0367', nameKey: 'products.millet', defaultName: 'Millet', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 294 },
  { id: 'polenta', emoji: 'emoji_0393', nameKey: 'products.polenta', defaultName: 'Polenta', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 295, synonyms: ['cornmeal'] },
  { id: 'farro', emoji: 'emoji_0307', nameKey: 'products.farro', defaultName: 'Farro', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 296 },
  { id: 'amaranth', emoji: 'emoji_0237', nameKey: 'products.amaranth', defaultName: 'Amaranth', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 297 },
  { id: 'wholewheatbread', emoji: 'emoji_0472', nameKey: 'products.wholewheatbread', defaultName: 'Whole Wheat Bread', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 298 },
  { id: 'ryebread', emoji: 'emoji_0424', nameKey: 'products.ryebread', defaultName: 'Rye Bread', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 299 },
  { id: 'sourdough', emoji: 'emoji_0443', nameKey: 'products.sourdough', defaultName: 'Sourdough', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 300 },
  { id: 'ciabatta', emoji: 'emoji_0275', nameKey: 'products.ciabatta', defaultName: 'Ciabatta', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 301 },
  { id: 'focaccia', emoji: 'emoji_0311', nameKey: 'products.focaccia', defaultName: 'Focaccia', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 302 },
  { id: 'pita', emoji: '🫓', nameKey: 'products.pita', defaultName: 'Pita Bread', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 303 },
  { id: 'naan', emoji: 'emoji_0370', nameKey: 'products.naan', defaultName: 'Naan', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 304 },
  { id: 'brioche', emoji: 'emoji_0259', nameKey: 'products.brioche', defaultName: 'Brioche', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 305 },
  { id: 'pretzel', emoji: 'emoji_0397', nameKey: 'products.pretzel', defaultName: 'Pretzel', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 306, synonyms: ['pretzels'] },
  { id: 'crackers', emoji: 'emoji_0284', nameKey: 'products.crackers', defaultName: 'Crackers', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 307 },
  { id: 'breadcrumbs', emoji: 'emoji_0257', nameKey: 'products.breadcrumbs', defaultName: 'Breadcrumbs', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 308, synonyms: ['panko'] },
  { id: 'lasagnasheets', emoji: 'emoji_0354', nameKey: 'products.lasagnasheets', defaultName: 'Lasagna Sheets', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 309 },
  { id: 'penne', emoji: 'emoji_0387', nameKey: 'products.penne', defaultName: 'Penne', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 310 },
  { id: 'fusilli', emoji: 'emoji_0317', nameKey: 'products.fusilli', defaultName: 'Fusilli', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 311 },
  { id: 'rigatoni', emoji: 'emoji_0420', nameKey: 'products.rigatoni', defaultName: 'Rigatoni', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 312 },
  { id: 'farfalle', emoji: 'emoji_0306', nameKey: 'products.farfalle', defaultName: 'Farfalle', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 313, synonyms: ['bow tie pasta'] },
  { id: 'orzo', emoji: '🍝', nameKey: 'products.orzo', defaultName: 'Orzo', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 314 },
  { id: 'gnocchi', emoji: 'emoji_0318', nameKey: 'products.gnocchi', defaultName: 'Gnocchi', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 315 },
  { id: 'ravioli', emoji: 'emoji_0412', nameKey: 'products.ravioli', defaultName: 'Ravioli', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 316 },
  { id: 'tortellini', emoji: 'emoji_0460', nameKey: 'products.tortellini', defaultName: 'Tortellini', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 317 },
  { id: 'ricenoodles', emoji: 'emoji_0418', nameKey: 'products.ricenoodles', defaultName: 'Rice Noodles', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 318 },
  { id: 'udon', emoji: 'emoji_0463', nameKey: 'products.udon', defaultName: 'Udon', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 319 },
  { id: 'soba', emoji: 'emoji_0440', nameKey: 'products.soba', defaultName: 'Soba', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 320 },
  { id: 'ramen', emoji: 'emoji_0410', nameKey: 'products.ramen', defaultName: 'Ramen', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 321 },
  
  // More Nuts & Seeds
  { id: 'cashews', emoji: 'emoji_0265', nameKey: 'products.cashews', defaultName: 'Cashews', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 322 },
  { id: 'walnuts', emoji: 'emoji_0466', nameKey: 'products.walnuts', defaultName: 'Walnuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 323 },
  { id: 'pecans', emoji: 'emoji_0385', nameKey: 'products.pecans', defaultName: 'Pecans', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 324 },
  { id: 'hazelnuts', emoji: 'emoji_0339', nameKey: 'products.hazelnuts', defaultName: 'Hazelnuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 325, synonyms: ['filberts'] },
  { id: 'macadamia', emoji: 'emoji_0363', nameKey: 'products.macadamia', defaultName: 'Macadamia Nuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 326 },
  { id: 'pistachios', emoji: 'emoji_0392', nameKey: 'products.pistachios', defaultName: 'Pistachios', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 327 },
  { id: 'brazilnuts', emoji: 'emoji_0255', nameKey: 'products.brazilnuts', defaultName: 'Brazil Nuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 328 },
  { id: 'pinenuts', emoji: 'emoji_0390', nameKey: 'products.pinenuts', defaultName: 'Pine Nuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 329 },
  { id: 'chestnuts', emoji: '🌰', nameKey: 'products.chestnuts', defaultName: 'Chestnuts', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 330 },
  { id: 'sunflowerseeds', emoji: 'emoji_0450', nameKey: 'products.sunflowerseeds', defaultName: 'Sunflower Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 331 },
  { id: 'pumpkinseeds', emoji: 'emoji_0401', nameKey: 'products.pumpkinseeds', defaultName: 'Pumpkin Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 332, synonyms: ['pepitas'] },
  { id: 'chiaseeds', emoji: 'emoji_0271', nameKey: 'products.chiaseeds', defaultName: 'Chia Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 333 },
  { id: 'flaxseeds', emoji: 'emoji_0310', nameKey: 'products.flaxseeds', defaultName: 'Flax Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 334, synonyms: ['linseed'] },
  { id: 'sesameseeds', emoji: 'emoji_0433', nameKey: 'products.sesameseeds', defaultName: 'Sesame Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 335 },
  { id: 'hempseeds', emoji: 'emoji_0341', nameKey: 'products.hempseeds', defaultName: 'Hemp Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 336 },
  { id: 'poppyseeds', emoji: '🌱', nameKey: 'products.poppyseeds', defaultName: 'Poppy Seeds', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 337 },
  
  // More Sauces & Condiments
  { id: 'bbqsauce', emoji: '🫙', nameKey: 'products.bbqsauce', defaultName: 'BBQ Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 338 },
  { id: 'teriyaki', emoji: '🫙', nameKey: 'products.teriyaki', defaultName: 'Teriyaki Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 339 },
  { id: 'hoisin', emoji: '🫙', nameKey: 'products.hoisin', defaultName: 'Hoisin Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 340 },
  { id: 'oystersauce', emoji: '🫙', nameKey: 'products.oystersauce', defaultName: 'Oyster Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 341 },
  { id: 'fishsauce', emoji: '🫙', nameKey: 'products.fishsauce', defaultName: 'Fish Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 342 },
  { id: 'worcestershire', emoji: '🫙', nameKey: 'products.worcestershire', defaultName: 'Worcestershire Sauce', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 343 },
  { id: 'sriracha', emoji: '🌶️', nameKey: 'products.sriracha', defaultName: 'Sriracha', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 344 },
  { id: 'tabasco', emoji: '🌶️', nameKey: 'products.tabasco', defaultName: 'Tabasco', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 345 },
  { id: 'sambal', emoji: '🌶️', nameKey: 'products.sambal', defaultName: 'Sambal', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 346 },
  { id: 'harissa', emoji: '🌶️', nameKey: 'products.harissa', defaultName: 'Harissa', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 347 },
  { id: 'gochujang', emoji: '🌶️', nameKey: 'products.gochujang', defaultName: 'Gochujang', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 348 },
  { id: 'aioli', emoji: '🫙', nameKey: 'products.aioli', defaultName: 'Aioli', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 349 },
  { id: 'tzatziki', emoji: '🥛', nameKey: 'products.tzatziki', defaultName: 'Tzatziki', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 350 },
  { id: 'guacamole', emoji: '🥑', nameKey: 'products.guacamole', defaultName: 'Guacamole', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 351 },
  { id: 'ricevinegar', emoji: '🫙', nameKey: 'products.ricevinegar', defaultName: 'Rice Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 352 },
  { id: 'applecidervinegar', emoji: '🫙', nameKey: 'products.applecidervinegar', defaultName: 'Apple Cider Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 353 },
  { id: 'redwinevinegar', emoji: '🫙', nameKey: 'products.redwinevinegar', defaultName: 'Red Wine Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 354 },
  { id: 'whitewinevinegar', emoji: '🫙', nameKey: 'products.whitewinevinegar', defaultName: 'White Wine Vinegar', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, popularityRank: 355 },
  
  // More Drinks
  { id: 'sparklingwater', emoji: 'emoji_0444', nameKey: 'products.sparklingwater', defaultName: 'Sparkling Water', defaultUnit: 'L', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 356 },
  { id: 'coconutwater', emoji: 'emoji_0279', nameKey: 'products.coconutwater', defaultName: 'Coconut Water', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 357 },
  { id: 'tomatojuice', emoji: 'emoji_0457', nameKey: 'products.tomatojuice', defaultName: 'Tomato Juice', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 358 },
  { id: 'grapejuice', emoji: 'emoji_0321', nameKey: 'products.grapejuice', defaultName: 'Grape Juice', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 359 },
  { id: 'cranberryjuice', emoji: 'emoji_0286', nameKey: 'products.cranberryjuice', defaultName: 'Cranberry Juice', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 360 },
  { id: 'pineapplejuice', emoji: 'emoji_0391', nameKey: 'products.pineapplejuice', defaultName: 'Pineapple Juice', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 361 },
  { id: 'smoothie', emoji: 'emoji_0438', nameKey: 'products.smoothie', defaultName: 'Smoothie', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 362 },
  { id: 'energydrink', emoji: 'emoji_0304', nameKey: 'products.energydrink', defaultName: 'Energy Drink', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 363 },
  { id: 'icedtea', emoji: 'emoji_0347', nameKey: 'products.icedtea', defaultName: 'Iced Tea', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 364 },
  { id: 'icedcoffee', emoji: 'emoji_0346', nameKey: 'products.icedcoffee', defaultName: 'Iced Coffee', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 365 },
  { id: 'espresso', emoji: '☕', nameKey: 'products.espresso', defaultName: 'Espresso', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 366 },
  { id: 'instantcoffee', emoji: 'emoji_0348', nameKey: 'products.instantcoffee', defaultName: 'Instant Coffee', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 367 },
  { id: 'greentea', emoji: '🍵', nameKey: 'products.greentea', defaultName: 'Green Tea', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 368 },
  { id: 'blacktea', emoji: 'emoji_0249', nameKey: 'products.blacktea', defaultName: 'Black Tea', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 369 },
  { id: 'herbaltea', emoji: 'emoji_0342', nameKey: 'products.herbaltea', defaultName: 'Herbal Tea', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 370 },
  { id: 'chamomile', emoji: 'emoji_0269', nameKey: 'products.chamomile', defaultName: 'Chamomile Tea', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 371 },
  { id: 'matcha', emoji: 'emoji_0366', nameKey: 'products.matcha', defaultName: 'Matcha', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 372 },
  { id: 'hotchocolate', emoji: 'emoji_0343', nameKey: 'products.hotchocolate', defaultName: 'Hot Chocolate', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.DRINKS, popularityRank: 373 },
  
  // More Sweets & Desserts
  { id: 'brownie', emoji: '🍫', nameKey: 'products.brownie', defaultName: 'Brownie', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 386, synonyms: ['brownies'] },
  { id: 'cheesecake', emoji: '🍰', nameKey: 'products.cheesecake', defaultName: 'Cheesecake', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 387 },
  { id: 'tiramisu', emoji: '🍰', nameKey: 'products.tiramisu', defaultName: 'Tiramisu', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 388 },
  { id: 'pudding', emoji: '🍮', nameKey: 'products.pudding', defaultName: 'Pudding', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 389 },
  { id: 'custard', emoji: '🍮', nameKey: 'products.custard', defaultName: 'Custard', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 390 },
  { id: 'mousse', emoji: '🍫', nameKey: 'products.mousse', defaultName: 'Mousse', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 391 },
  { id: 'pannacotta', emoji: '🍮', nameKey: 'products.pannacotta', defaultName: 'Panna Cotta', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 392 },
  { id: 'crepe', emoji: '🥞', nameKey: 'products.crepe', defaultName: 'Crêpe', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 393, synonyms: ['crepes'] },
  { id: 'waffle', emoji: '🧇', nameKey: 'products.waffle', defaultName: 'Waffle', defaultUnit: 'pcs', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 394, synonyms: ['waffles'] },
  { id: 'pancake', emoji: '🥞', nameKey: 'products.pancake', defaultName: 'Pancake', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 395, synonyms: ['pancakes'] },
  { id: 'pie', emoji: '🥧', nameKey: 'products.pie', defaultName: 'Pie', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 396 },
  { id: 'tart', emoji: '🥧', nameKey: 'products.tart', defaultName: 'Tart', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 397 },
  { id: 'eclair', emoji: '🥖', nameKey: 'products.eclair', defaultName: 'Éclair', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 398, synonyms: ['eclairs'] },
  { id: 'macaron', emoji: '🍪', nameKey: 'products.macaron', defaultName: 'Macaron', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 399, synonyms: ['macarons'] },
  { id: 'cannoli', emoji: '🥖', nameKey: 'products.cannoli', defaultName: 'Cannoli', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 400 },
  { id: 'baklava', emoji: '🍯', nameKey: 'products.baklava', defaultName: 'Baklava', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 401 },
  { id: 'gelato', emoji: '🍨', nameKey: 'products.gelato', defaultName: 'Gelato', defaultUnit: 'ml', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 402 },
  { id: 'sorbet', emoji: '🍧', nameKey: 'products.sorbet', defaultName: 'Sorbet', defaultUnit: 'ml', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 403 },
  { id: 'frozenyogurt', emoji: '🍦', nameKey: 'products.frozenyogurt', defaultName: 'Frozen Yogurt', defaultUnit: 'ml', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 404 },
  { id: 'darkchocolate', emoji: '🍫', nameKey: 'products.darkchocolate', defaultName: 'Dark Chocolate', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 405 },
  { id: 'whitechocolate', emoji: '🍫', nameKey: 'products.whitechocolate', defaultName: 'White Chocolate', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 406 },
  { id: 'milkchocolate', emoji: '🍫', nameKey: 'products.milkchocolate', defaultName: 'Milk Chocolate', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 407 },
  { id: 'gummybears', emoji: '🍬', nameKey: 'products.gummybears', defaultName: 'Gummy Bears', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 408 },
  { id: 'marshmallows', emoji: '🍬', nameKey: 'products.marshmallows', defaultName: 'Marshmallows', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 409 },
  { id: 'licorice', emoji: '🍬', nameKey: 'products.licorice', defaultName: 'Licorice', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 410 },
  { id: 'caramel', emoji: '🍬', nameKey: 'products.caramel', defaultName: 'Caramel', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 411 },
  { id: 'toffee', emoji: '🍬', nameKey: 'products.toffee', defaultName: 'Toffee', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 412 },
  { id: 'fudge', emoji: '🍫', nameKey: 'products.fudge', defaultName: 'Fudge', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 413 },
  { id: 'granola', emoji: '🥣', nameKey: 'products.granola', defaultName: 'Granola', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 414 },
  { id: 'granolabar', emoji: '🍫', nameKey: 'products.granolabar', defaultName: 'Granola Bar', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 415 },
  { id: 'proteinbar', emoji: '🍫', nameKey: 'products.proteinbar', defaultName: 'Protein Bar', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 416 },
  { id: 'trailmix', emoji: '🥜', nameKey: 'products.trailmix', defaultName: 'Trail Mix', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 417 },
  
  // More Ready Meals & International
  { id: 'tacos', emoji: '🌮', nameKey: 'products.tacos', defaultName: 'Tacos', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 418 },
  { id: 'burrito', emoji: '🌯', nameKey: 'products.burrito', defaultName: 'Burrito', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 419, synonyms: ['burritos'] },
  { id: 'quesadilla', emoji: '🫓', nameKey: 'products.quesadilla', defaultName: 'Quesadilla', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 420 },
  { id: 'nachos', emoji: '🌮', nameKey: 'products.nachos', defaultName: 'Nachos', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.SWEETS_SNACKS, popularityRank: 421 },
  { id: 'enchiladas', emoji: '🌯', nameKey: 'products.enchiladas', defaultName: 'Enchiladas', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 422 },
  { id: 'falafel', emoji: '🧆', nameKey: 'products.falafel', defaultName: 'Falafel', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 423 },
  { id: 'shawarma', emoji: '🥙', nameKey: 'products.shawarma', defaultName: 'Shawarma', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 424, synonyms: ['gyro', 'doner'] },
  { id: 'kebab', emoji: '🍢', nameKey: 'products.kebab', defaultName: 'Kebab', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 425 },
  { id: 'springrolls', emoji: '🥟', nameKey: 'products.springrolls', defaultName: 'Spring Rolls', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 426, synonyms: ['egg rolls'] },
  { id: 'dumplings', emoji: '🥟', nameKey: 'products.dumplings', defaultName: 'Dumplings', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 427, synonyms: ['gyoza', 'potstickers'] },
  { id: 'dimsum', emoji: '🥟', nameKey: 'products.dimsum', defaultName: 'Dim Sum', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 428 },
  { id: 'friedrice', emoji: '🍚', nameKey: 'products.friedrice', defaultName: 'Fried Rice', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 429 },
  { id: 'stirfry', emoji: '🍳', nameKey: 'products.stirfry', defaultName: 'Stir Fry', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 430 },
  { id: 'padthai', emoji: '🍜', nameKey: 'products.padthai', defaultName: 'Pad Thai', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 431 },
  { id: 'pho', emoji: '🍜', nameKey: 'products.pho', defaultName: 'Pho', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 432 },
  { id: 'currychicken', emoji: '🍛', nameKey: 'products.currychicken', defaultName: 'Chicken Curry', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 433 },
  { id: 'tikkamasala', emoji: '🍛', nameKey: 'products.tikkamasala', defaultName: 'Tikka Masala', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 434 },
  { id: 'biryani', emoji: '🍚', nameKey: 'products.biryani', defaultName: 'Biryani', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 435 },
  { id: 'samosa', emoji: '🥟', nameKey: 'products.samosa', defaultName: 'Samosa', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 436, synonyms: ['samosas'] },
  { id: 'paella', emoji: '🥘', nameKey: 'products.paella', defaultName: 'Paella', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 437 },
  { id: 'risotto', emoji: '🍚', nameKey: 'products.risotto', defaultName: 'Risotto', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 438 },
  { id: 'lasagna', emoji: 'emoji_0355', nameKey: 'products.lasagna', defaultName: 'Lasagna', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 439 },
  { id: 'bolognese', emoji: '🍝', nameKey: 'products.bolognese', defaultName: 'Bolognese', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 440 },
  { id: 'carbonara', emoji: '🍝', nameKey: 'products.carbonara', defaultName: 'Carbonara', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 441 },
  { id: 'alfredo', emoji: '🍝', nameKey: 'products.alfredo', defaultName: 'Alfredo', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 442 },
  { id: 'meatloaf', emoji: '🥩', nameKey: 'products.meatloaf', defaultName: 'Meatloaf', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 443 },
  { id: 'meatballs', emoji: '🧆', nameKey: 'products.meatballs', defaultName: 'Meatballs', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 444 },
  { id: 'roastchicken', emoji: '🍗', nameKey: 'products.roastchicken', defaultName: 'Roast Chicken', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 445 },
  { id: 'rotisserie', emoji: '🍗', nameKey: 'products.rotisserie', defaultName: 'Rotisserie Chicken', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 446 },
  { id: 'friedchicken', emoji: '🍗', nameKey: 'products.friedchicken', defaultName: 'Fried Chicken', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 447 },
  { id: 'chickennuggets', emoji: '🍗', nameKey: 'products.chickennuggets', defaultName: 'Chicken Nuggets', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 448 },
  { id: 'fishsticks', emoji: '🐟', nameKey: 'products.fishsticks', defaultName: 'Fish Sticks', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 449, synonyms: ['fish fingers'] },
  { id: 'burger', emoji: '🍔', nameKey: 'products.burger', defaultName: 'Burger', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 450 },
  { id: 'hotdog', emoji: '🌭', nameKey: 'products.hotdog', defaultName: 'Hot Dog', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 451, synonyms: ['hotdogs'] },
  { id: 'frenchfries', emoji: '🍟', nameKey: 'products.frenchfries', defaultName: 'French Fries', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 452, synonyms: ['fries', 'chips'] },
  { id: 'onionrings', emoji: '🧅', nameKey: 'products.onionrings', defaultName: 'Onion Rings', defaultUnit: 'g', defaultLocation: 'freezer', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 453 },
  { id: 'mashedpotatoes', emoji: '🥔', nameKey: 'products.mashedpotatoes', defaultName: 'Mashed Potatoes', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 454 },
  { id: 'bakedpotato', emoji: '🥔', nameKey: 'products.bakedpotato', defaultName: 'Baked Potato', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 455 },
  { id: 'coleslaw', emoji: '🥗', nameKey: 'products.coleslaw', defaultName: 'Coleslaw', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 456 },
  { id: 'potatosalad', emoji: '🥗', nameKey: 'products.potatosalad', defaultName: 'Potato Salad', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 457 },
  { id: 'caesarsalad', emoji: '🥗', nameKey: 'products.caesarsalad', defaultName: 'Caesar Salad', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 458 },
  { id: 'greeksalad', emoji: '🥗', nameKey: 'products.greeksalad', defaultName: 'Greek Salad', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 459 },
  { id: 'tabbouleh', emoji: '🥗', nameKey: 'products.tabbouleh', defaultName: 'Tabbouleh', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 460 },
  { id: 'babaganoush', emoji: '🍆', nameKey: 'products.babaganoush', defaultName: 'Baba Ganoush', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, popularityRank: 461 },
  
  // More Baking Supplies
  { id: 'almondfour', emoji: '🌾', nameKey: 'products.almondflour', defaultName: 'Almond Flour', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 462 },
  { id: 'coconutflour', emoji: '🥥', nameKey: 'products.coconutflour', defaultName: 'Coconut Flour', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 463 },
  { id: 'wholewheatflour', emoji: '🌾', nameKey: 'products.wholewheatflour', defaultName: 'Whole Wheat Flour', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 464 },
  { id: 'ryeflour', emoji: '🌾', nameKey: 'products.ryeflour', defaultName: 'Rye Flour', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 465 },
  { id: 'cornstarch', emoji: '🌽', nameKey: 'products.cornstarch', defaultName: 'Cornstarch', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 466 },
  { id: 'powderedsugar', emoji: '🍬', nameKey: 'products.powderedsugar', defaultName: 'Powdered Sugar', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 467, synonyms: ['icing sugar', 'confectioners sugar'] },
  { id: 'brownsugar', emoji: '🍬', nameKey: 'products.brownsugar', defaultName: 'Brown Sugar', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 468 },
  { id: 'molasses', emoji: '🍯', nameKey: 'products.molasses', defaultName: 'Molasses', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 469 },
  { id: 'agave', emoji: '🍯', nameKey: 'products.agave', defaultName: 'Agave Syrup', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 470 },
  { id: 'stevia', emoji: '🌿', nameKey: 'products.stevia', defaultName: 'Stevia', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 471 },
  { id: 'gelatine', emoji: '🥄', nameKey: 'products.gelatine', defaultName: 'Gelatine', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 472 },
  { id: 'agar', emoji: '🥄', nameKey: 'products.agar', defaultName: 'Agar Agar', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 473 },
  { id: 'foodcoloring', emoji: '🎨', nameKey: 'products.foodcoloring', defaultName: 'Food Coloring', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 474 },
  { id: 'vanillaextract', emoji: '🌿', nameKey: 'products.vanillaextract', defaultName: 'Vanilla Extract', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 475 },
  { id: 'almondextract', emoji: '🥜', nameKey: 'products.almondextract', defaultName: 'Almond Extract', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 476 },
  { id: 'lemonzest', emoji: '🍋', nameKey: 'products.lemonzest', defaultName: 'Lemon Zest', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 477 },
  { id: 'orangezest', emoji: '🍊', nameKey: 'products.orangezest', defaultName: 'Orange Zest', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 478 },
  { id: 'driedcoconut', emoji: '🥥', nameKey: 'products.driedcoconut', defaultName: 'Dried Coconut', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 479, synonyms: ['shredded coconut', 'desiccated coconut'] },
  { id: 'sprinkles', emoji: '🎉', nameKey: 'products.sprinkles', defaultName: 'Sprinkles', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.BAKING, popularityRank: 480 },
  
  // Baby Food & Special
  { id: 'babyfood', emoji: '👶', nameKey: 'products.babyfood', defaultName: 'Baby Food', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 481 },
  { id: 'babyformula', emoji: '🍼', nameKey: 'products.babyformula', defaultName: 'Baby Formula', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 482 },
  { id: 'proteinpowder', emoji: '💪', nameKey: 'products.proteinpowder', defaultName: 'Protein Powder', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 483 },
  { id: 'vitamins', emoji: '💊', nameKey: 'products.vitamins', defaultName: 'Vitamins', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 484 },
  { id: 'supplements', emoji: '💊', nameKey: 'products.supplements', defaultName: 'Supplements', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 485 },
  
  // Pet Food
  { id: 'dogfood', emoji: '🐕', nameKey: 'products.dogfood', defaultName: 'Dog Food', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 486 },
  { id: 'catfood', emoji: '🐈', nameKey: 'products.catfood', defaultName: 'Cat Food', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 487 },
  { id: 'pettreats', emoji: '🦴', nameKey: 'products.pettreats', defaultName: 'Pet Treats', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.OTHER, popularityRank: 488 },

  // === HOUSEHOLD ESSENTIALS (non-food, shopping list only — never added to the fridge) ===
  { id: 'diapers', emoji: 'emoji_0295', nameKey: 'products.diapers', defaultName: 'Diapers', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 601, synonyms: ['pampers', 'nappies', 'nappy', 'diaper'] },
  { id: 'babywipes', emoji: 'emoji_0243', nameKey: 'products.babywipes', defaultName: 'Baby Wipes', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 602, synonyms: ['wet wipes', 'wipes'] },
  { id: 'toiletpaper', emoji: 'emoji_0456', nameKey: 'products.toiletpaper', defaultName: 'Toilet Paper', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 603, synonyms: ['toilet roll', 'loo roll', 'tissue roll'] },
  { id: 'papertowels', emoji: 'emoji_0381', nameKey: 'products.papertowels', defaultName: 'Paper Towels', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 604, synonyms: ['kitchen roll', 'kitchen towel'] },
  { id: 'napkins', emoji: 'emoji_0371', nameKey: 'products.napkins', defaultName: 'Napkins', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 605, synonyms: ['serviettes'] },
  { id: 'tissues', emoji: 'emoji_0455', nameKey: 'products.tissues', defaultName: 'Tissues', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 606, synonyms: ['facial tissues', 'kleenex'] },
  { id: 'trashbags', emoji: 'emoji_0461', nameKey: 'products.trashbags', defaultName: 'Trash Bags', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 607, synonyms: ['garbage bags', 'bin bags', 'bin liners'] },
  { id: 'dishsoap', emoji: 'emoji_0296', nameKey: 'products.dishsoap', defaultName: 'Dish Soap', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 608, synonyms: ['washing up liquid', 'dishwashing liquid'] },
  { id: 'dishwashertabs', emoji: 'emoji_0297', nameKey: 'products.dishwashertabs', defaultName: 'Dishwasher Tablets', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 609, synonyms: ['dishwasher pods', 'dishwasher tabs'] },
  { id: 'spongescleaning', emoji: 'emoji_0445', nameKey: 'products.sponges', defaultName: 'Sponges', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 610, synonyms: ['scrub sponge', 'scourer'] },
  { id: 'laundrydetergent', emoji: 'emoji_0356', nameKey: 'products.laundrydetergent', defaultName: 'Laundry Detergent', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 611, synonyms: ['washing powder', 'laundry liquid', 'detergent'] },
  { id: 'fabricsoftener', emoji: 'emoji_0305', nameKey: 'products.fabricsoftener', defaultName: 'Fabric Softener', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 612, synonyms: ['fabric conditioner'] },
  { id: 'allpurposecleaner', emoji: 'emoji_0234', nameKey: 'products.allpurposecleaner', defaultName: 'All-Purpose Cleaner', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 613, synonyms: ['surface cleaner', 'cleaning spray'] },
  { id: 'bleach', emoji: 'emoji_0251', nameKey: 'products.bleach', defaultName: 'Bleach', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 614 },
  { id: 'handsoap', emoji: 'emoji_0338', nameKey: 'products.handsoap', defaultName: 'Hand Soap', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 615, synonyms: ['liquid soap'] },
  { id: 'shampoo', emoji: 'emoji_0434', nameKey: 'products.shampoo', defaultName: 'Shampoo', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 616 },
  { id: 'conditioner', emoji: 'emoji_0280', nameKey: 'products.conditioner', defaultName: 'Conditioner', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 617, synonyms: ['hair conditioner'] },
  { id: 'showergel', emoji: 'emoji_0435', nameKey: 'products.showergel', defaultName: 'Shower Gel', defaultUnit: 'ml', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 618, synonyms: ['body wash'] },
  { id: 'soapbar', emoji: 'emoji_0439', nameKey: 'products.soapbar', defaultName: 'Soap', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 619, synonyms: ['bar soap'] },
  { id: 'toothpaste', emoji: 'emoji_0459', nameKey: 'products.toothpaste', defaultName: 'Toothpaste', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 620 },
  { id: 'toothbrush', emoji: 'emoji_0458', nameKey: 'products.toothbrush', defaultName: 'Toothbrush', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 621 },
  { id: 'deodorant', emoji: 'emoji_0294', nameKey: 'products.deodorant', defaultName: 'Deodorant', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 622 },
  { id: 'razors', emoji: 'emoji_0413', nameKey: 'products.razors', defaultName: 'Razors', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 623, synonyms: ['razor', 'shaving razor'] },
  { id: 'cottonpads', emoji: 'emoji_0282', nameKey: 'products.cottonpads', defaultName: 'Cotton Pads', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 624, synonyms: ['cotton wool'] },
  { id: 'sanitarypads', emoji: 'emoji_0426', nameKey: 'products.sanitarypads', defaultName: 'Sanitary Pads', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 625, synonyms: ['pads', 'tampons', 'feminine hygiene'] },
  { id: 'aluminumfoil', emoji: 'emoji_0236', nameKey: 'products.aluminumfoil', defaultName: 'Aluminum Foil', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 626, synonyms: ['tin foil', 'aluminium foil'] },
  { id: 'clingfilm', emoji: 'emoji_0277', nameKey: 'products.clingfilm', defaultName: 'Cling Film', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 627, synonyms: ['plastic wrap', 'cling wrap'] },
  { id: 'bakingpaper', emoji: 'emoji_0244', nameKey: 'products.bakingpaper', defaultName: 'Baking Paper', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 628, synonyms: ['parchment paper'] },
  { id: 'ziplockbags', emoji: 'emoji_0476', nameKey: 'products.ziplockbags', defaultName: 'Ziplock Bags', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 629, synonyms: ['freezer bags', 'sandwich bags'] },
  { id: 'batteries', emoji: 'emoji_0247', nameKey: 'products.batteries', defaultName: 'Batteries', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 630, synonyms: ['battery'] },
  { id: 'lightbulbs', emoji: 'emoji_0359', nameKey: 'products.lightbulbs', defaultName: 'Light Bulbs', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 631, synonyms: ['light bulb', 'bulb'] },
  { id: 'airfreshener', emoji: 'emoji_0233', nameKey: 'products.airfreshener', defaultName: 'Air Freshener', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: ESSENTIALS_CATEGORY, popularityRank: 632 },

  // === PRODUCT VARIANTS (different types within the same category) ===
  // Tomatoes
  { id: 'cherrytomatoes', emoji: 'emoji_0270', nameKey: 'products.cherrytomatoes', defaultName: 'Cherry Tomatoes', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 489, synonyms: ['cherry tomato', 'grape tomatoes'] },
  { id: 'romatomatoes', emoji: 'emoji_0421', nameKey: 'products.romatomatoes', defaultName: 'Roma Tomatoes', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 490, synonyms: ['roma tomato', 'plum tomatoes'] },
  // Onions
  { id: 'redonion', emoji: 'emoji_0415', nameKey: 'products.redonion', defaultName: 'Red Onion', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 491, synonyms: ['red onions'] },
  { id: 'whiteonion', emoji: 'emoji_0470', nameKey: 'products.whiteonion', defaultName: 'White Onion', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 492, synonyms: ['white onions'] },
  // Bell peppers
  { id: 'redbellpepper', emoji: '🫑', nameKey: 'products.redbellpepper', defaultName: 'Red Bell Pepper', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 493, synonyms: ['red pepper', 'red capsicum'] },
  { id: 'greenbellpepper', emoji: 'emoji_0325', nameKey: 'products.greenbellpepper', defaultName: 'Green Bell Pepper', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 494, synonyms: ['green pepper', 'green capsicum'] },
  { id: 'yellowbellpepper', emoji: 'emoji_0475', nameKey: 'products.yellowbellpepper', defaultName: 'Yellow Bell Pepper', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 495, synonyms: ['yellow pepper'] },
  // Leafy greens
  { id: 'babyspinach', emoji: '🥬', nameKey: 'products.babyspinach', defaultName: 'Baby Spinach', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 496 },
  { id: 'romainelettuce', emoji: 'emoji_0422', nameKey: 'products.romainelettuce', defaultName: 'Romaine Lettuce', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 497, synonyms: ['cos lettuce'] },
  { id: 'iceberglettuce', emoji: 'emoji_0345', nameKey: 'products.iceberglettuce', defaultName: 'Iceberg Lettuce', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 498 },
  // Roots & mushrooms
  { id: 'babycarrots', emoji: '🥕', nameKey: 'products.babycarrots', defaultName: 'Baby Carrots', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 499 },
  { id: 'babypotatoes', emoji: '🥔', nameKey: 'products.babypotatoes', defaultName: 'Baby Potatoes', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 500, synonyms: ['new potatoes'] },
  { id: 'creminimushrooms', emoji: 'emoji_0290', nameKey: 'products.creminimushrooms', defaultName: 'Cremini Mushrooms', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 501, synonyms: ['chestnut mushrooms', 'baby bella'] },
  { id: 'portobello', emoji: 'emoji_0396', nameKey: 'products.portobello', defaultName: 'Portobello Mushroom', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 502, synonyms: ['portobello mushrooms'] },
  // Apples & grapes
  { id: 'greenapple', emoji: 'emoji_0323', nameKey: 'products.greenapple', defaultName: 'Green Apple', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 503, synonyms: ['green apples', 'granny smith'] },
  { id: 'redapple', emoji: '🍎', nameKey: 'products.redapple', defaultName: 'Red Apple', defaultUnit: 'pcs', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 504, synonyms: ['red apples'] },
  { id: 'greengrapes', emoji: 'emoji_0326', nameKey: 'products.greengrapes', defaultName: 'Green Grapes', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 505 },
  { id: 'redgrapes', emoji: 'emoji_0414', nameKey: 'products.redgrapes', defaultName: 'Red Grapes', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, popularityRank: 506 },
  // Milk types
  { id: 'wholemilk', emoji: '🥛', nameKey: 'products.wholemilk', defaultName: 'Whole Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 507, synonyms: ['full fat milk', 'full-fat milk'] },
  { id: 'semiskimmedmilk', emoji: 'emoji_0430', nameKey: 'products.semiskimmedmilk', defaultName: 'Semi-Skimmed Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 508, synonyms: ['2% milk', 'low fat milk'] },
  { id: 'skimmilk', emoji: 'emoji_0436', nameKey: 'products.skimmilk', defaultName: 'Skim Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 509, synonyms: ['skimmed milk', 'nonfat milk', 'fat free milk'] },
  { id: 'lactosefreemilk', emoji: 'emoji_0353', nameKey: 'products.lactosefreemilk', defaultName: 'Lactose-Free Milk', defaultUnit: 'L', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 510, synonyms: ['lactose free milk'] },
  { id: 'eggwhites', emoji: 'emoji_0301', nameKey: 'products.eggwhite', defaultName: 'Egg Whites', defaultUnit: 'ml', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.DAIRY_EGGS, popularityRank: 511, synonyms: ['egg white'] },
  // Poultry & ground meat cuts
  { id: 'chickenthigh', emoji: 'emoji_0272', nameKey: 'products.chickenthigh', defaultName: 'Chicken Thighs', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 512, synonyms: ['chicken thigh'] },
  { id: 'chickenwings', emoji: '🍗', nameKey: 'products.chickenwing', defaultName: 'Chicken Wings', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 513, synonyms: ['chicken wing'] },
  { id: 'groundpork', emoji: 'emoji_0328', nameKey: 'products.groundpork', defaultName: 'Ground Pork', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 514, synonyms: ['minced pork'] },
  { id: 'groundchicken', emoji: 'emoji_0327', nameKey: 'products.groundchicken', defaultName: 'Ground Chicken', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 515, synonyms: ['minced chicken'] },
  { id: 'groundturkey', emoji: 'emoji_0329', nameKey: 'products.groundturkey', defaultName: 'Ground Turkey', defaultUnit: 'g', defaultLocation: 'fridge', defaultCategory: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, popularityRank: 516, synonyms: ['minced turkey'] },
  // Rice & pasta types
  { id: 'whiterice', emoji: '🍚', nameKey: 'products.whiterice', defaultName: 'White Rice', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 517 },
  { id: 'brownrice', emoji: 'emoji_0260', nameKey: 'products.brownrice', defaultName: 'Brown Rice', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 518 },
  { id: 'basmatirice', emoji: 'emoji_0246', nameKey: 'products.basmatirice', defaultName: 'Basmati Rice', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 519, synonyms: ['basmati'] },
  { id: 'jasminerice', emoji: 'emoji_0349', nameKey: 'products.jasminerice', defaultName: 'Jasmine Rice', defaultUnit: 'kg', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 520, synonyms: ['jasmine'] },
  { id: 'wholewheatpasta', emoji: 'emoji_0473', nameKey: 'products.wholewheatpasta', defaultName: 'Whole Wheat Pasta', defaultUnit: 'g', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_PASTA, popularityRank: 521, synonyms: ['wholemeal pasta'] },
  // Bread types
  { id: 'whitebread', emoji: 'emoji_0469', nameKey: 'products.whitebread', defaultName: 'White Bread', defaultUnit: 'pcs', defaultLocation: 'pantry', defaultCategory: INVENTORY_CATEGORIES.GRAINS_BAKERY, popularityRank: 522 },
];

// ---------------------------------------------------------------------------
// Average per-piece weights (grams) for countable products
// ---------------------------------------------------------------------------
//
// Realistic average weight of a single typical piece, keyed by the canonical
// product key (the `nameKey` without the `products.` prefix — the same key
// returned by getCanonicalProductKey). Used ONLY to show an approximate
// piece-count hint next to weight/volume amounts (display only — never affects
// stored amounts, deduction, or the saved payload).
//
// Bulk/loose products (flour, rice, sugar, milk, oil, mince, grated cheese…)
// are intentionally omitted so no piece hint is shown for them.
const AVERAGE_UNIT_WEIGHT_G_BY_KEY: Record<string, number> = {
  // Vegetables
  tomatoes: 120,
  cucumber: 200,
  carrots: 70,
  lettuce: 300,
  broccoli: 300,
  bellpeppers: 120,
  onions: 110,
  garlic: 5, // per clove
  potatoes: 170,
  corn: 150,
  avocado: 200,
  eggplant: 250,
  zucchini: 200,
  cabbage: 900,
  celery: 400,
  beetroot: 150,
  artichoke: 150,
  leek: 150,
  springonion: 15,
  cauliflower: 600,
  sweetpotato: 150,
  radish: 20,
  turnip: 150,
  pumpkin: 3000,
  squash: 800,
  bokchoy: 150,
  endive: 150,
  fennel: 250,
  kohlrabi: 150,
  parsnip: 130,
  rutabaga: 400,
  shallot: 30,
  jalapeno: 15,
  habanero: 8,
  serrano: 10,
  // Fruits
  apples: 180,
  bananas: 120,
  oranges: 140,
  lemon: 100,
  lime: 70,
  watermelon: 5000,
  pineapple: 1000,
  mango: 200,
  peach: 150,
  kiwi: 75,
  coconut: 400,
  pomegranate: 250,
  figs: 50,
  plums: 60,
  apricots: 40,
  nectarines: 140,
  pears: 180,
  melon: 1500,
  papaya: 500,
  passionfruit: 40,
  dragonfruit: 350,
  grapefruit: 250,
  tangerine: 80,
  starfruit: 120,
  guava: 150,
  persimmon: 200,
  quince: 200,
  // Dairy & eggs
  eggs: 60,
  quaileggs: 10,
  // Meat, fish & protein
  sausages: 75,
  oysters: 50,
  // Bakery
  bread: 500,
  whitebread: 500,
  wholewheatbread: 500,
  ryebread: 500,
  sourdough: 500,
  ciabatta: 250,
  focaccia: 300,
  baguette: 250,
  brioche: 400,
  croissants: 60,
  bagels: 100,
  pita: 60,
  naan: 90,
  tortilla: 50,
  pretzel: 100,
  // Sweets & snacks
  cookies: 15,
  cake: 1000,
  cheesecake: 1000,
  donuts: 60,
  muffins: 110,
  brownie: 60,
  tiramisu: 150,
  pannacotta: 120,
  crepe: 60,
  waffle: 80,
  pancake: 60,
  pie: 800,
  tart: 120,
  eclair: 80,
  macaron: 15,
  cannoli: 90,
  baklava: 60,
  granolabar: 40,
  proteinbar: 60,
  // Ready meals & leftovers
  pizza: 400,
  frozenpizza: 400,
  sandwich: 200,
  sushi: 30,
  tacos: 100,
  burrito: 300,
  quesadilla: 200,
  enchiladas: 200,
  falafel: 25,
  shawarma: 300,
  kebab: 200,
  springrolls: 40,
  dumplings: 25,
  dimsum: 30,
  samosa: 60,
  burger: 220,
  hotdog: 100,
  bakedpotato: 200,
  friedchicken: 120,
  rotisserie: 1200,
};

// Average per-piece volumes (ml) for countable volume-based products.
// (None currently — countable products are weight-based — but kept for parity
// with the ProductSuggestion field.)
const AVERAGE_UNIT_VOLUME_ML_BY_KEY: Record<string, number> = {};

// Attach the average unit weight/volume onto each catalog entry so the value is
// available directly on the product data, keyed by canonical product key.
for (const suggestion of PRODUCT_SUGGESTIONS) {
  const key = suggestion.nameKey.replace('products.', '');
  const weight = AVERAGE_UNIT_WEIGHT_G_BY_KEY[key];
  if (weight != null) suggestion.averageUnitWeight = weight;
  const volume = AVERAGE_UNIT_VOLUME_ML_BY_KEY[key];
  if (volume != null) suggestion.averageUnitVolume = volume;
}

export interface AverageUnitInfo {
  weightG?: number;
  volumeMl?: number;
}

/**
 * Convert a user-entered size into the base unit the average tables use.
 * Kept local (rather than reusing amountSystem) so this data module stays free
 * of imports that could loop back through productDetection.
 */
function overrideToAverageUnitInfo(amount: number, unit: string): AverageUnitInfo | null {
  switch (unit.toLowerCase()) {
    case 'g':
      return { weightG: amount };
    case 'kg':
      return { weightG: amount * 1000 };
    case 'ml':
      return { volumeMl: amount };
    case 'l':
      return { volumeMl: amount * 1000 };
    default:
      return null;
  }
}

/**
 * Look up the average per-piece weight/volume for a canonical product key (the
 * value returned by getCanonicalProductKey). Returns null when the product is
 * not a countable product with a defined average.
 *
 * A user's own size wins over the table, and applies even to products the table
 * has no entry for.
 */
export function getAverageUnitInfoForKey(key: string | null | undefined): AverageUnitInfo | null {
  if (!key) return null;

  const override = getProductSizeOverride(key);
  if (override) {
    const fromOverride = overrideToAverageUnitInfo(override.amount, override.unit);
    if (fromOverride) return fromOverride;
  }

  return getCatalogAverageUnitInfoForKey(key);
}

/** Catalog default, ignoring any user override — used to show "we normally use X". */
export function getCatalogAverageUnitInfoForKey(key: string | null | undefined): AverageUnitInfo | null {
  if (!key) return null;
  const weightG = AVERAGE_UNIT_WEIGHT_G_BY_KEY[key];
  const volumeMl = AVERAGE_UNIT_VOLUME_ML_BY_KEY[key];
  if (weightG == null && volumeMl == null) return null;
  return { weightG, volumeMl };
}

// Get popular products (top N by popularity rank)
export function getPopularProducts(count: number = 20): ProductSuggestion[] {
  return [...PRODUCT_SUGGESTIONS]
    .sort((a, b) => a.popularityRank - b.popularityRank)
    .slice(0, count);
}

// === PACKAGE SIZE ESTIMATES =================================================
// Products are added as "1 pcs" by default (a whole pack/bottle/jar). For items
// that are bought as a package rather than counted individually, we surface a
// rough "what's usually in one pack" amount, e.g. "≈ 500 g". The amount is
// expressed in the product's own `defaultUnit` (g, kg, ml or L). Countable
// items (defaultUnit 'pcs') have no package estimate.
export interface PackageEstimate {
  amount: number;
  unit: 'g' | 'kg' | 'ml' | 'L';
}

const PACKAGE_UNITS: PackageEstimate['unit'][] = ['g', 'kg', 'ml', 'L'];

// Per-product overrides keyed by catalog id. Amount is in the product's
// defaultUnit. Only listed where the generic fallback below would be off.
const PACKAGE_AMOUNT_BY_ID: Record<string, number> = {
  // Dairy (g / ml)
  cheese: 200, cheddar: 200, parmesan: 200, feta: 200, gouda: 200, camembert: 200,
  bluecheese: 150, halloumi: 225, paneer: 200, creamcheese: 200, mozzarella: 125,
  ricotta: 250, mascarpone: 250, brie: 200, gruyere: 200, emmental: 200,
  manchego: 150, pecorino: 200, provolone: 200, burrata: 125,
  butter: 250, yogurt: 450, greekyogurt: 450, sourcream: 300, cottagecheese: 300,
  cremefraiche: 200, quark: 250, skyr: 450, cream: 200, heavycream: 250,
  halfandhalf: 250, buttermilk: 500, eggwhites: 200,
  // Meat, fish & protein (g)
  bacon: 200, ham: 150, salami: 150, pepperoni: 150, prosciutto: 100, chorizo: 200,
  smokedsalmon: 100, salmon: 300, tuna: 250, cod: 300, shrimp: 300, scallops: 250,
  mussels: 500, crab: 250, lobster: 400, squid: 300, trout: 300, mackerel: 300,
  sardines: 120, anchovies: 50, caviar: 50, tofu: 350, tempeh: 200, hummus: 200,
  // Legumes (g)
  chickpeas: 400, lentils: 500, beans: 400, blackbeans: 400, kidneybeans: 400,
  // Canned goods & jars (g / ml)
  cannedtomatoes: 400, cannedtuna: 150, cannedcorn: 340, cannedbeans: 400,
  olives: 300, pickles: 500, coconutmilk: 400, kimchi: 400, sauerkraut: 500,
  liverpate: 100,
  // Pantry staples & baking (g)
  honey: 350, jam: 350, peanutbutter: 350, nutella: 400, cocoa: 250,
  chocolatechips: 200, bakingpowder: 100, bakingsoda: 200, yeast: 50,
  poppyseeds: 100, breadcrumbs: 200,
  // Snacks & nuts (g)
  chocolate: 100, chips: 150, popcorn: 100, candy: 200, nuts: 200, almonds: 200,
  peanuts: 200, cashews: 200, walnuts: 200, pecans: 200, hazelnuts: 200,
  macadamia: 150, pistachios: 200, brazilnuts: 200, pinenuts: 100, chestnuts: 200,
  sunflowerseeds: 200, pumpkinseeds: 200, chiaseeds: 200, flaxseeds: 200,
  sesameseeds: 100, hempseeds: 200,
  // Coffee & tea (g)
  coffee: 250, instantcoffee: 200, espresso: 250, tea: 50, greentea: 50,
  blacktea: 50, herbaltea: 50, chamomile: 30, matcha: 30, hotchocolate: 250,
  // Produce sold by weight (g)
  spinach: 200, babyspinach: 200, arugula: 100, kale: 200, mushrooms: 250,
  creminimushrooms: 250, strawberry: 400, grapes: 500, greengrapes: 500,
  redgrapes: 500, cherry: 300, blueberry: 250, bogblueberry: 250, raspberry: 150, blackberry: 150,
  cranberry: 300, peas: 400, greenbeans: 300, babycarrots: 300, asparagus: 250,
  brusselssprouts: 400, cherrytomatoes: 250, dates: 200, prunes: 250,
  raisins: 250, driedapricots: 200,
  // Oils, sauces & condiments (ml)
  oliveoil: 500, coconutoil: 500, sunfloweroil: 1000, sesameoil: 250, ketchup: 500,
  mustard: 250, mayonnaise: 400, soysauce: 250, vinegar: 500, balsamic: 250,
  salsa: 350, hotsauce: 150, syrup: 350, vanilla: 50,
  // Drinks (ml)
  coconutwater: 330, energydrink: 250, smoothie: 250,
};

function fallbackPackageAmount(
  unit: ProductSuggestion['defaultUnit'],
  category: string,
): number {
  switch (unit) {
    case 'kg':
      return 1;
    case 'L':
      return 1;
    case 'ml':
      if (category === INVENTORY_CATEGORIES.SPICES_SEASONINGS) return 50;
      if (category === INVENTORY_CATEGORIES.BAKING) return 50;
      return 500;
    case 'g':
      if (category === INVENTORY_CATEGORIES.SPICES_SEASONINGS) return 30;
      if (category === INVENTORY_CATEGORIES.BAKING) return 200;
      return 500;
    default:
      return 0;
  }
}

// Returns the estimated amount that usually comes in one package of a product,
// or null for countable items (defaultUnit 'pcs') that don't need an estimate.
export function getPackageEstimate(
  product: Pick<ProductSuggestion, 'id' | 'defaultUnit' | 'defaultCategory'>,
): PackageEstimate | null {
  if (!product || product.defaultUnit === 'pcs') return null;

  // The user's own pack size wins over the catalog. Countable products are
  // excluded above: for those, "one of it" is a piece weight, resolved through
  // getPieceWeightG instead.
  const override = getProductSizeOverride(product.id);
  if (override && PACKAGE_UNITS.includes(override.unit as PackageEstimate['unit'])) {
    return { amount: override.amount, unit: override.unit as PackageEstimate['unit'] };
  }

  const amount =
    PACKAGE_AMOUNT_BY_ID[product.id] ??
    fallbackPackageAmount(product.defaultUnit, product.defaultCategory);
  if (!amount || amount <= 0) return null;
  return { amount, unit: product.defaultUnit };
}

/** Catalog default, ignoring any user override — used to show "we normally use X". */
export function getCatalogPackageEstimate(
  product: Pick<ProductSuggestion, 'id' | 'defaultUnit' | 'defaultCategory'>,
): PackageEstimate | null {
  if (!product || product.defaultUnit === 'pcs') return null;
  const amount =
    PACKAGE_AMOUNT_BY_ID[product.id] ??
    fallbackPackageAmount(product.defaultUnit, product.defaultCategory);
  if (!amount || amount <= 0) return null;
  return { amount, unit: product.defaultUnit };
}

// Resolve a package estimate from a catalog product id (e.g. a canonical key
// derived from a free-form inventory item name). Returns null when the id is
// unknown or the product is counted in pieces.
export function getPackageEstimateById(id?: string | null): PackageEstimate | null {
  if (!id) return null;
  const product = PRODUCT_SUGGESTIONS.find((p) => p.id === id);
  return product ? getPackageEstimate(product) : null;
}

// === BROWSE SECTIONS =========================================================
// High-level macro sections used by the product picker so users can browse by
// fruits, vegetables, proteins, carbs, fats and drinks instead of one flat list.
export type ProductSectionKey =
  | 'fruits'
  | 'vegetables'
  | 'proteins'
  | 'carbs'
  | 'fats'
  | 'drinks'
  | 'essentials';

// Order the sections appear in the picker.
export const PRODUCT_SECTION_ORDER: ProductSectionKey[] = [
  'fruits',
  'vegetables',
  'proteins',
  'carbs',
  'fats',
  'drinks',
  'essentials',
];

// Fruits live mixed inside the VEGETABLES_FRUITS category, so they are matched
// explicitly by id.
const FRUIT_IDS = new Set<string>([
  'apple', 'banana', 'orange', 'lemon', 'lime', 'strawberry', 'grapes',
  'watermelon', 'pineapple', 'mango', 'peach', 'cherry', 'kiwi', 'coconut',
  'frozenfruit', 'frozenberries', 'blueberry', 'bogblueberry', 'raspberry', 'blackberry',
  'pomegranate', 'fig', 'plum', 'apricot', 'nectarine', 'pear', 'melon',
  'papaya', 'passionfruit', 'dragonfruit', 'grapefruit', 'tangerine',
  'cranberry', 'gooseberry', 'currant', 'lychee', 'rambutan', 'starfruit',
  'guava', 'persimmon', 'quince', 'dates', 'prunes', 'raisins', 'driedapricots',
  'greenapple', 'redapple', 'greengrapes', 'redgrapes',
]);

// Fats span several categories (oils, nuts, seeds, butter, avocado), so they
// are matched explicitly by id and take priority over their raw category.
const FAT_IDS = new Set<string>([
  'oliveoil', 'coconutoil', 'sunfloweroil', 'sesameoil', 'avocado', 'olives',
  'butter', 'nuts', 'almonds', 'peanuts', 'cashews', 'walnuts', 'pecans',
  'hazelnuts', 'macadamia', 'pistachios', 'brazilnuts', 'pinenuts',
  'peanutbutter', 'tahini', 'sunflowerseeds', 'pumpkinseeds', 'chiaseeds',
  'flaxseeds', 'sesameseeds', 'hempseeds',
]);

const PROTEIN_CATEGORIES = new Set<string>([
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.LEGUMES_BEANS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
]);

const CARB_CATEGORIES = new Set<string>([
  INVENTORY_CATEGORIES.GRAINS_BAKERY,
  INVENTORY_CATEGORIES.GRAINS_PASTA,
]);

// Classify a product into one of the macro browse sections (or null if it does
// not belong to any of them, e.g. sweets, sauces, spices — still searchable).
export function getProductSection(product: ProductSuggestion): ProductSectionKey | null {
  if (product.defaultCategory === ESSENTIALS_CATEGORY) return 'essentials';
  if (FRUIT_IDS.has(product.id)) return 'fruits';
  if (FAT_IDS.has(product.id)) return 'fats';
  if (product.defaultCategory === INVENTORY_CATEGORIES.DRINKS) return 'drinks';
  if (PROTEIN_CATEGORIES.has(product.defaultCategory)) return 'proteins';
  if (CARB_CATEGORIES.has(product.defaultCategory)) return 'carbs';
  if (product.defaultCategory === INVENTORY_CATEGORIES.VEGETABLES_FRUITS) return 'vegetables';
  return null;
}

// Catalog products that the catalog files file under SPICES_SEASONINGS but which
// are really fresh produce / herbs / aromatics — they belong in "vegetables".
const VEGETABLE_HERB_IDS = new Set<string>([
  'basil', 'parsley', 'cilantro', 'coriander', 'mint', 'rosemary', 'thyme',
  'oregano', 'dill', 'ginger', 'garlic', 'pepper', 'bellpeppers', 'paprika',
  'chili', 'chilipepper', 'jalapeno', 'scallion', 'springonion', 'greenonion',
  'leek', 'chive', 'chives', 'sage', 'herbs', 'greens',
]);

// Catalog products that should browse as drinks even though the catalog files
// them elsewhere (e.g. plant-based milks stored as canned goods).
const DRINK_IDS = new Set<string>([
  'coconutmilk', 'almondmilk', 'oatmilk', 'soymilk', 'ricemilk', 'water',
  'juice', 'orangejuice', 'applejuice', 'soda', 'coffee', 'tea',
]);

// Fallback mapping from an inventory category to a macro browse section. Used
// when a product cannot be resolved to a catalog entry or by name keyword.
function getSectionFromCategory(category?: string): ProductSectionKey | null {
  switch (category) {
    case INVENTORY_CATEGORIES.DRINKS:
      return 'drinks';
    case INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN:
    case INVENTORY_CATEGORIES.DAIRY_EGGS:
    case INVENTORY_CATEGORIES.LEGUMES_BEANS:
      return 'proteins';
    case INVENTORY_CATEGORIES.GRAINS_BAKERY:
    case INVENTORY_CATEGORIES.GRAINS_PASTA:
      return 'carbs';
    case INVENTORY_CATEGORIES.FATS_OILS:
      return 'fats';
    case INVENTORY_CATEGORIES.VEGETABLES_FRUITS:
      return 'vegetables';
    default:
      return null;
  }
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Multilingual keyword classifier for free-form inventory names that could not
// be resolved to a catalog product (custom items, morphological variants the
// detection engine misses, generic terms like "herbs"). Ordered by priority so
// ambiguous names resolve correctly (plant milks before dairy, fruits/fats
// before proteins/carbs, etc). Covers the app languages: en, uk, ru, ro, pl,
// de, es, it, fr, lt. Stems are used so word declensions still match.
function getSectionFromName(rawName: string): ProductSectionKey | null {
  const n = normalizeName(rawName);
  if (!n) return null;
  const tokens = new Set(n.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  // Substring match (good for declined / compound Cyrillic stems).
  const has = (...keys: string[]) => keys.some((k) => n.includes(k));
  // Whole-word match (avoids false hits from short/ambiguous tokens such as
  // "vin" inside "vinegar" or "вино" inside "виноград").
  const word = (...keys: string[]) => keys.some((k) => tokens.has(k));

  // 1. Plant-based milks → drinks (must beat the dairy "milk" keyword below).
  if (has(
    'coconut milk', 'almond milk', 'soy milk', 'oat milk', 'rice milk', 'plant milk',
    'кокосове молоко', 'мигдальне молоко', 'соєве молоко', 'вівсяне молоко', 'рослинне молоко',
    'кокосовое молоко', 'миндальное молоко', 'соевое молоко', 'овсяное молоко',
  )) return 'drinks';

  // 2. Drinks.
  if (
    has(
      'water', 'juice', 'soda', 'lemonade', 'smoothie', 'kombucha', 'champagne',
      'espresso', 'cappuccino', 'latte', 'soft drink', 'milkshake', 'cocktail',
      'сік', 'соку', 'соком', 'лимонад', 'компот', 'смузі', 'газован', 'газировк',
      'шампан', 'коктейл', 'напій', 'напо', 'напит',
      'сок ', 'газиров', 'напиток',
      'limonad', 'lemoniad', 'gaseosa', 'limonata', 'limonadas',
    )
    || word(
      'tea', 'coffee', 'cocoa', 'wine', 'beer', 'ale', 'kvass', 'cola', 'tonic', 'cider', 'soda',
      'чай', 'чаю', 'чаєм', 'кава', 'кави', 'каву', 'кавою', 'кофе', 'какао', 'пиво', 'пива',
      'кола', 'сода', 'тонік', 'вино', 'вина', 'вином', 'квас', 'морс',
      'ceai', 'cafea', 'vin', 'bere', 'herbata', 'kawa', 'piwo', 'tee', 'kaffee', 'wein', 'bier',
      'cafe', 'vino', 'cerveza', 'caffe', 'birra', 'biere', 'arbata', 'vanduo', 'sultys', 'woda',
      'wasser', 'saft', 'agua', 'zumo', 'acqua', 'succo', 'jus', 'apa', 'suc',
    )
  ) return 'drinks';

  // 3. Fruits.
  if (
    has(
      'fruit', 'apple', 'banana', 'orange', 'lemon', 'lime', 'strawberr', 'grape', 'raisin',
      'watermelon', 'melon', 'pineapple', 'mango', 'peach', 'cherry', 'cherries', 'kiwi', 'berry', 'berries',
      'pear', 'plum', 'apricot', 'nectarine', 'pomegranate', 'raspberr', 'blueberr', 'blackberr',
      'cranberr', 'currant', 'coconut', 'papaya', 'persimmon', 'prune', 'gooseberr',
      'фрукт', 'яблук', 'банан', 'апельсин', 'лимон', 'лайм', 'полуниц', 'виноград', 'родзинк',
      'кавун', 'диня', 'диню', 'ананас', 'манго', 'персик', 'вишн', 'черешн', 'ківі', 'ягод', 'груш', 'слив',
      'абрикос', 'нектарин', 'гранат', 'інжир', 'малин', 'чорниц', 'ожин', 'журавлин', 'смородин',
      'кокос', 'хурма', 'фінік', 'аґрус', 'агрус',
      'клубник', 'арбуз', 'дыня', 'киви', 'черник', 'ежевик', 'клюкв', 'изюм', 'финик', 'крыжовник',
      'jabłk', 'jablk', 'truskawk', 'winogron', 'apfel', 'erdbeer', 'trauben',
      'manzana', 'platano', 'fresa', 'frutta', 'fragola', 'fraise', 'pomme', 'obuolys', 'vaisi',
    )
    || word('fig', 'date', 'dates', 'mar', 'mere', 'mela', 'uva')
  ) return 'fruits';

  // 4. Vegetables, herbs & fresh aromatics.
  // Bell/sweet pepper → vegetables, but black/ground pepper is a seasoning (Other).
  const isSeasoningPepper = has('чорн', 'black', 'мелен', 'ground', 'душист', 'pimienta negra', 'pepe nero');
  if (
    has(
      'vegetable', 'tomato', 'cucumber', 'carrot', 'lettuce', 'spinach', 'broccoli', 'onion', 'garlic',
      'potato', 'mushroom', 'cabbage', 'celery', 'beet', 'zucchini', 'courgette', 'eggplant', 'aubergine',
      'cauliflower', 'asparagus', 'leek', 'radish', 'turnip', 'pumpkin', 'squash', 'kale', 'arugula',
      'herb', 'basil', 'parsley', 'cilantro', 'coriander', 'mint', 'rosemary', 'thyme', 'oregano', 'dill',
      'ginger', 'chive', 'scallion', 'greens', 'sprout', 'paprika', 'chili', 'chilli', 'jalapeno',
      'овоч', 'помідор', 'томат', 'огірок', 'огірк', 'морк', 'цибул', 'часник', 'картопл', 'гриб',
      'капуст', 'селер', 'буряк', 'кабач', 'баклажан', 'цвітн', 'спарж', 'редис', 'ріп', 'гарбуз',
      'горош', 'зелен', 'трав', 'базилік', 'петрушк', 'кінз', "м'ят", 'мят', 'розмарин', 'чебрец',
      'материнк', 'орегано', 'кріп', 'імбир', 'паприк', 'броколі', 'шпинат', 'салат', 'кабачок',
      'овощ', 'помидор', 'огурец', 'огурц', 'морков', 'чеснок', 'картоф', 'картош', 'сельдер', 'свекл',
      'цветн', 'тыкв', 'имбир', 'базилик', 'кинз', 'укроп', 'тимьян', 'брокколи', 'зелень',
      'warzyw', 'cebul', 'czosnek', 'ziemniak', 'zwiebel', 'knoblauch', 'kartoffel',
      'verdura', 'cebolla', 'zanahoria', 'verdure', 'cipolla', 'oignon', 'darzov',
    )
    || word('legume', 'gemuse', 'aglio')
    || (has('перц', 'перец', 'перч', 'перець', 'pepper') && !isSeasoningPepper)
  ) return 'vegetables';

  // 5. Fats & oils (oil, butter/ghee, nuts, seeds, olives, avocado).
  if (
    has(
      'olive oil', 'vegetable oil', 'sunflower oil', 'sesame oil', 'coconut oil', 'margarine', 'ghee', 'lard',
      'almond', 'peanut', 'cashew', 'walnut', 'pecan', 'hazelnut', 'pistachio', 'macadamia', 'tahini',
      'sesame', 'sunflower seed', 'pumpkin seed', 'flaxseed', 'flax seed', 'olives', 'avocado', 'mixed nuts',
      'олі', 'олія', 'олії', 'олією', 'маргарин', 'смалець', 'горіх', 'мигдал', 'арахіс', 'кешю', 'волоськ',
      'фундук', 'фісташк', 'насінн', 'кунжут', 'тахін', 'авокадо', 'оливков', 'маслин', 'льон',
      'орех', 'миндал', 'арахис', 'кешью', 'грецк', 'фисташк', 'семечк', 'олифа',
      'olej', 'oliwa', 'masło', 'maslo', 'orzech', 'migdał', 'migdal', 'mandel',
      'aceite', 'mantequilla', 'almendra', 'olio', 'burro', 'mandorl', 'huile', 'beurre', 'amande',
      'aliejus', 'sviestas', 'riesut',
    )
    || word('oil', 'butter', 'nuts', 'nut', 'seeds', 'seed', 'ghee', 'chia', 'nuss')
    || (has('масл') && !has('крем')) // масло = butter/oil (uk/ru)
    || (has('сало') && !has('салат'))
  ) return 'fats';

  // 6. Proteins (meat, poultry, fish, seafood, eggs, dairy, soy, legumes).
  if (
    has(
      'meat', 'beef', 'steak', 'pork', 'chicken', 'poultry', 'turkey', 'lamb', 'veal', 'bacon',
      'sausage', 'salami', 'mince', 'fillet', 'salmon', 'tuna', 'trout', 'herring',
      'mackerel', 'sardine', 'shrimp', 'prawn', 'seafood', 'lobster', 'mussel',
      'cheese', 'yogurt', 'yoghurt', 'kefir', 'cottage', 'mozzarella', 'cheddar',
      'parmesan', 'ricotta', 'tofu', 'tempeh', 'seitan', 'lentil', 'chickpea',
      "м'яс", 'мясо', 'яловичин', 'свинин', 'куриц', 'куряч', 'курк', 'індич', 'індик', 'качк',
      'баранин', 'теляти', 'бекон', 'шинк', 'ковбас', 'сосиск', 'салямі', 'фарш', 'філе', 'риб',
      'лосос', 'сьомг', 'тунец', 'форел', 'оселедец', 'скумбрі', 'сардин', 'креветк', 'кревет',
      'морепродукт', 'мідії', 'яйц', 'молок', 'йогурт', 'кефір', 'ряжанк', 'кисляк', 'творог',
      'кисломолоч', 'тофу', 'темпе', 'сочевиц', 'квасол',
      'говядин', 'свинин', 'индейк', 'баранин', 'телятин', 'ветчин', 'колбас', 'фрикадел',
      'рыб', 'семг', 'селедк', 'скумбри', 'мидии', 'молоко', 'кефир', 'ряженк', 'чечевиц', 'фасол',
      'mięso', 'mieso', 'kurczak', 'wołowin', 'wolowin', 'wieprzow', 'fleisch',
      'huhn', 'hahnchen', 'hähnchen', 'schwein', 'lachs', 'kase', 'käse',
      'pollo', 'cerdo', 'pescado', 'huevo', 'queso', 'pesce', 'manzo', 'maiale',
      'formaggio', 'viande', 'poulet', 'boeuf', 'poisson', 'fromage',
      'vistien', 'kiausin',
    )
    || word(
      'ham', 'duck', 'cod', 'crab', 'egg', 'eggs', 'milk', 'curd', 'feta', 'bean', 'beans',
      'нут', 'боби', 'бобы', 'горох', 'fish', 'ryba', 'rind', 'fisch', 'eier', 'milch', 'carne',
      'leche', 'uova', 'oeuf', 'lait', 'zuvis', 'suris', 'pienas', 'jajk', 'ser',
    )
    || (has('сир', 'сыр') && !has('сироп', 'сыроп'))
  ) return 'proteins';

  // 7. Carbs (bread, rice, pasta, noodles, oats, cereal, other grains).
  if (
    has(
      'bread', 'toast', 'baguette', 'bagel', 'croissant', 'tortilla', 'pita',
      'pasta', 'spaghetti', 'noodle', 'macaroni', 'penne', 'lasagna', 'quinoa', 'oatmeal', 'oats',
      'cereal', 'granola', 'muesli', 'couscous', 'bulgur', 'barley', 'buckwheat', 'millet', 'cracker',
      'хліб', 'хлібц', 'тост', 'булк', 'багет', 'бейгл', 'круасан', 'тортиль', 'лаваш',
      'макарон', 'спагет', 'локшин', 'вермішел', 'лазан', 'кіноа', 'вівсян', 'вівсянк',
      'пластівц', 'мюслі', 'гранол', 'кускус', 'булгур', 'ячмінь', 'ячн', 'гречк', 'гречан', 'пшон',
      'пшениц', 'крупа', 'крупи', 'висівк', 'сухар',
      'хлеб', 'булочк', 'круассан', 'лапш', 'вермишел', 'киноа', 'овсян', 'хлопь',
      'мюсли', 'ячмен', 'гречнев', 'пшен', 'отруб',
      'chleb', 'makaron', 'kasza', 'haferflock', 'arroz', 'fideo', 'avena', 'duona', 'ryziai',
    )
    || word('rice', 'wrap', 'bun', 'roll', 'grain', 'rye', 'ris', 'reis', 'riso', 'riz', 'pane', 'pain',
            'brot', 'nudel', 'ryz', 'pan', 'рис', 'овес')
  ) return 'carbs';

  return null;
}

// Classify a real inventory item (which carries a free-form, possibly localized
// name and a stored category) into one of the macro browse sections.
//
// Detection priority:
//   1. Resolve the name to a catalog product via its canonical key (this covers
//      all app languages + synonyms). Fresh herbs/aromatics and plant milks are
//      re-homed into vegetables/drinks so they don't fall through as "Other".
//   2. Multilingual keyword detection for names the catalog could not resolve.
//   3. Fall back to mapping the stored inventory category to a section.
//
// `canonicalKey` should be produced by the caller using the shared product
// detection engine (`getCanonicalKey`) to avoid a circular import here.
export function getInventoryItemSection(
  category?: string,
  canonicalKey?: string | null,
  name?: string,
): ProductSectionKey | null {
  if (canonicalKey) {
    if (FRUIT_IDS.has(canonicalKey)) return 'fruits';
    if (FAT_IDS.has(canonicalKey)) return 'fats';
    if (VEGETABLE_HERB_IDS.has(canonicalKey)) return 'vegetables';
    if (DRINK_IDS.has(canonicalKey)) return 'drinks';
    const suggestion = PRODUCT_SUGGESTIONS.find((p) => p.id === canonicalKey);
    if (suggestion) {
      const section = getProductSection(suggestion);
      if (section) return section;
    }
  }
  if (name) {
    const byName = getSectionFromName(name);
    if (byName) return byName;
  }
  return getSectionFromCategory(category);
}

export interface ProductSectionGroup {
  key: ProductSectionKey;
  titleKey: string; // i18n key from the manualAdd.sections namespace
  products: ProductSuggestion[];
}

// Group all products into the macro browse sections, each sorted by popularity.
// Optionally cap the number of products shown per section.
export function getProductsBySection(perSectionLimit?: number): ProductSectionGroup[] {
  const buckets = new Map<ProductSectionKey, ProductSuggestion[]>();
  PRODUCT_SECTION_ORDER.forEach((key) => buckets.set(key, []));

  for (const product of PRODUCT_SUGGESTIONS) {
    const section = getProductSection(product);
    if (section) {
      buckets.get(section)!.push(product);
    }
  }

  return PRODUCT_SECTION_ORDER.map((key) => {
    const products = buckets
      .get(key)!
      .sort((a, b) => a.popularityRank - b.popularityRank);
    return {
      key,
      titleKey: `manualAdd.sections.${key}`,
      products: perSectionLimit ? products.slice(0, perSectionLimit) : products,
    };
  }).filter((group) => group.products.length > 0);
}

// Normalize text for search: lowercase + strip diacritics so searches work
// across languages regardless of accents (e.g. "vistiena" matches "Vištiena").
function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Search products by name (case-insensitive, includes synonyms).
// Pass `translateName` to also match against the user's current language so
// search detects product names in all app languages, not just English.
export function searchProducts(
  query: string,
  limit: number = 50,
  translateName?: (product: ProductSuggestion) => string,
): ProductSuggestion[] {
  if (!query.trim()) {
    return [];
  }
  
  const lowerQuery = normalizeForSearch(query);
  
  // Score each product based on match quality
  const scored = PRODUCT_SUGGESTIONS.map(product => {
    const lowerName = normalizeForSearch(product.defaultName);
    const lowerSynonyms = product.synonyms?.map(s => normalizeForSearch(s)) || [];
    // Localized name in the user's current language (falls back to English).
    const localizedName = translateName ? normalizeForSearch(translateName(product)) : '';
    
    let score = 0;
    
    // Exact match on name (English or localized)
    if (lowerName === lowerQuery || (localizedName && localizedName === lowerQuery)) {
      score = 100;
    }
    // Name starts with query (English or localized)
    else if (lowerName.startsWith(lowerQuery) || (localizedName && localizedName.startsWith(lowerQuery))) {
      score = 80;
    }
    // Synonym exact match
    else if (lowerSynonyms.includes(lowerQuery)) {
      score = 70;
    }
    // Name contains query (English or localized)
    else if (lowerName.includes(lowerQuery) || (localizedName && localizedName.includes(lowerQuery))) {
      score = 60;
    }
    // Synonym starts with query
    else if (lowerSynonyms.some(s => s.startsWith(lowerQuery))) {
      score = 50;
    }
    // Synonym contains query
    else if (lowerSynonyms.some(s => s.includes(lowerQuery))) {
      score = 40;
    }
    // Query contains product name (partial match, English or localized)
    else if (lowerQuery.includes(lowerName) || (localizedName && lowerQuery.includes(localizedName))) {
      score = 30;
    }
    
    return { product, score };
  });
  
  // Filter and sort by score, then by popularity
  return scored
    .filter(item => item.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.product.popularityRank - b.product.popularityRank;
    })
    .slice(0, limit)
    .map(item => item.product);
}

// Get product by ID
export function getProductById(id: string): ProductSuggestion | undefined {
  return PRODUCT_SUGGESTIONS.find(p => p.id === id);
}

// Get emoji for a product name (returns first match or default emoji)
export function getEmojiForProductName(name: string): string {
  if (!name.trim()) {
    return '📦'; // Default emoji for empty name
  }
  
  const lowerName = name.toLowerCase().trim();
  
  // Try exact match first
  const exactMatch = PRODUCT_SUGGESTIONS.find(p => 
    p.defaultName.toLowerCase() === lowerName
  );
  if (exactMatch) {
    return exactMatch.emoji;
  }
  
  // Try partial match (product name found inside search term, word-boundary safe)
  const partialMatch = PRODUCT_SUGGESTIONS.find(p => {
    const productLower = p.defaultName.toLowerCase();
    if (productLower.length < 3) return false;
    const escaped = productLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`).test(lowerName);
  });
  if (partialMatch) {
    return partialMatch.emoji;
  }
  
  // Try synonym match (word-boundary safe to prevent e.g. "milk" matching in "milka")
  const synonymMatch = PRODUCT_SUGGESTIONS.find(p => 
    p.synonyms?.some(s => {
      const sl = s.toLowerCase();
      if (sl === lowerName) return true;
      if (sl.length < 3) return false;
      const escaped = sl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`).test(lowerName);
    })
  );
  if (synonymMatch) {
    return synonymMatch.emoji;
  }
  
  return '📦'; // Default emoji
}

// Get product name suggestion for an emoji (returns first match or null)
export function getProductNameForEmoji(emoji: string): string | null {
  const match = PRODUCT_SUGGESTIONS.find(p => p.emoji === emoji);
  return match ? match.defaultName : null;
}

// Get all unique emojis from product suggestions
export function getAllProductEmojis(): string[] {
  const emojis = new Set<string>();
  PRODUCT_SUGGESTIONS.forEach(p => emojis.add(p.emoji));
  return Array.from(emojis);
}

// Common food emojis for the emoji picker (curated list)
export const COMMON_FOOD_EMOJIS = [
  // Fruits
  '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝',
  // Vegetables
  '🍅', '🥒', '🥕', '🥬', '🥦', '🫑', '🧅', '🧄', '🥔', '🍄', '🌽', '🥑', '🍆', '🫛', '🍠',
  // Dairy & Eggs
  '🥛', '🧀', '🧈', '🥚',
  // Meat & Fish
  '🍗', '🥩', '🥓', '🌭', '🦃', '🐟', '🦐', '🦞', '🦀', '🦑',
  // Bread & Grains
  '🍞', '🥖', '🥐', '🥯', '🥨', '🧇', '🥞', '🍚', '🍝',
  // Sweets & Snacks
  '🍰', '🎂', '🧁', '🍩', '🍪', '🍫', '🍬', '🍭', '🍿', '🥜',
  // Drinks
  '☕', '🍵', '🧃', '🥤', '🍺', '🍷', '🧊',
  // Other
  '🥫', '🫙', '🧂', '🫒', '🥜', '🌰', '🍯', '📦',
];
