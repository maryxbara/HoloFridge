/**
 * Recipe Data Constants
 * Comprehensive recipe templates, nutrition database, and ingredient data
 */

import type { Recipe } from '@/store/useRecipeStore';

// Recipe template structure
export interface RecipeTemplate {
  name: string;
  description: string;
  baseTime: { prep: number; cook: number };
  difficulty: 'easy' | 'medium' | 'hard';
  tags: string[];
  mealType?: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Dessert';
  ingredients: string[]; // Template ingredient names
  cookingMethod?: 'grilling' | 'baking' | 'sauteing' | 'frying' | 'boiling' | 'steaming';
}

// Expanded recipe templates by cuisine
export const RECIPE_TEMPLATES: Record<string, RecipeTemplate[]> = {
  italian: [
    {
      name: 'Pasta {sauce} with {protein}',
      description: 'A classic Italian dish featuring perfectly cooked pasta with {sauce} sauce and tender {protein}',
      baseTime: { prep: 10, cook: 20 },
      difficulty: 'easy',
      tags: ['italian', 'pasta', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['pasta', '{protein}', '{sauce}', 'parmesan', 'olive oil', 'garlic', 'herbs'],
      cookingMethod: 'boiling',
    },
    {
      name: 'Risotto {flavor}',
      description: 'Creamy, luxurious risotto infused with {flavor}, finished with parmesan and butter',
      baseTime: { prep: 5, cook: 30 },
      difficulty: 'medium',
      tags: ['italian', 'risotto', 'elegant'],
      mealType: 'Dinner',
      ingredients: ['arborio rice', '{flavor}', 'parmesan', 'butter', 'white wine', 'stock'],
      cookingMethod: 'sauteing',
    },
    {
      name: 'Classic Lasagna',
      description: 'Layers of pasta, rich meat sauce, creamy béchamel, and melted cheese',
      baseTime: { prep: 30, cook: 45 },
      difficulty: 'medium',
      tags: ['italian', 'pasta', 'baked', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['lasagna noodles', 'ground beef', 'tomato sauce', 'ricotta', 'mozzarella', 'parmesan'],
      cookingMethod: 'baking',
    },
    {
      name: 'Caprese Salad',
      description: 'Fresh mozzarella, ripe tomatoes, and basil drizzled with balsamic glaze',
      baseTime: { prep: 10, cook: 0 },
      difficulty: 'easy',
      tags: ['italian', 'salad', 'fresh', 'quick'],
      mealType: 'Lunch',
      ingredients: ['mozzarella', 'tomatoes', 'basil', 'balsamic vinegar', 'olive oil'],
    },
    {
      name: 'Minestrone Soup',
      description: 'Hearty Italian vegetable soup with beans and pasta',
      baseTime: { prep: 15, cook: 30 },
      difficulty: 'easy',
      tags: ['italian', 'soup', 'vegetarian', 'healthy'],
      mealType: 'Dinner',
      ingredients: ['vegetables', 'beans', 'pasta', 'tomatoes', 'stock', 'herbs'],
      cookingMethod: 'boiling',
    },
  ],
  asian: [
    {
      name: '{protein} Stir-Fry with {vegetables}',
      description: 'Quick and flavorful stir-fry featuring {protein} and fresh {vegetables} in a savory sauce',
      baseTime: { prep: 15, cook: 10 },
      difficulty: 'easy',
      tags: ['asian', 'stir-fry', 'quick'],
      mealType: 'Dinner',
      ingredients: ['{protein}', '{vegetables}', 'soy sauce', 'ginger', 'garlic', 'rice'],
      cookingMethod: 'frying',
    },
    {
      name: 'Teriyaki {protein} Bowl',
      description: 'Restaurant-quality teriyaki {protein} served over rice with crisp vegetables',
      baseTime: { prep: 10, cook: 15 },
      difficulty: 'easy',
      tags: ['asian', 'bowl', 'healthy'],
      mealType: 'Dinner',
      ingredients: ['{protein}', 'rice', 'vegetables', 'teriyaki sauce', 'sesame seeds'],
      cookingMethod: 'grilling',
    },
    {
      name: 'Pad Thai',
      description: 'Classic Thai stir-fried noodles with shrimp, peanuts, and tamarind sauce',
      baseTime: { prep: 20, cook: 15 },
      difficulty: 'medium',
      tags: ['asian', 'thai', 'noodles', 'popular'],
      mealType: 'Dinner',
      ingredients: ['rice noodles', 'shrimp', 'eggs', 'peanuts', 'bean sprouts', 'tamarind'],
      cookingMethod: 'frying',
    },
    {
      name: 'Chicken Fried Rice',
      description: 'Savory fried rice with chicken, vegetables, and scrambled eggs',
      baseTime: { prep: 10, cook: 12 },
      difficulty: 'easy',
      tags: ['asian', 'rice', 'quick', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['rice', 'chicken', 'eggs', 'vegetables', 'soy sauce', 'sesame oil'],
      cookingMethod: 'frying',
    },
    {
      name: 'Ramen Bowl',
      description: 'Rich broth with noodles, soft-boiled egg, and tender pork',
      baseTime: { prep: 15, cook: 25 },
      difficulty: 'medium',
      tags: ['asian', 'japanese', 'noodles', 'soup'],
      mealType: 'Dinner',
      ingredients: ['ramen noodles', 'pork', 'eggs', 'broth', 'green onions', 'nori'],
      cookingMethod: 'boiling',
    },
  ],
  american: [
    {
      name: 'Grilled {protein} with {side}',
      description: 'Perfectly grilled {protein} served alongside delicious {side}',
      baseTime: { prep: 10, cook: 20 },
      difficulty: 'easy',
      tags: ['american', 'grilled', 'classic'],
      mealType: 'Dinner',
      ingredients: ['{protein}', '{side}', 'seasonings', 'butter'],
      cookingMethod: 'grilling',
    },
    {
      name: '{protein} Burger Deluxe',
      description: 'Gourmet burger featuring {protein}, fresh toppings, and special sauce',
      baseTime: { prep: 15, cook: 15 },
      difficulty: 'easy',
      tags: ['american', 'burger', 'comfort-food'],
      mealType: 'Lunch',
      ingredients: ['{protein}', 'burger buns', 'lettuce', 'tomato', 'cheese', 'sauce'],
      cookingMethod: 'grilling',
    },
    {
      name: 'BBQ Ribs',
      description: 'Fall-off-the-bone tender ribs with smoky BBQ sauce',
      baseTime: { prep: 15, cook: 120 },
      difficulty: 'medium',
      tags: ['american', 'bbq', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['pork ribs', 'bbq sauce', 'spices', 'coleslaw'],
      cookingMethod: 'baking',
    },
    {
      name: 'Classic Meatloaf',
      description: 'Homestyle meatloaf with ketchup glaze and mashed potatoes',
      baseTime: { prep: 20, cook: 60 },
      difficulty: 'easy',
      tags: ['american', 'comfort-food', 'classic'],
      mealType: 'Dinner',
      ingredients: ['ground beef', 'breadcrumbs', 'eggs', 'ketchup', 'onions'],
      cookingMethod: 'baking',
    },
    {
      name: 'Buttermilk Pancakes',
      description: 'Fluffy pancakes served with maple syrup and butter',
      baseTime: { prep: 10, cook: 15 },
      difficulty: 'easy',
      tags: ['american', 'breakfast', 'sweet'],
      mealType: 'Breakfast',
      ingredients: ['flour', 'buttermilk', 'eggs', 'butter', 'maple syrup'],
      cookingMethod: 'frying',
    },
  ],
  mexican: [
    {
      name: '{protein} Tacos',
      description: 'Authentic tacos with seasoned {protein}, fresh toppings, and homemade salsa',
      baseTime: { prep: 15, cook: 15 },
      difficulty: 'easy',
      tags: ['mexican', 'tacos', 'popular'],
      mealType: 'Dinner',
      ingredients: ['{protein}', 'tortillas', 'salsa', 'cilantro', 'lime', 'onions'],
      cookingMethod: 'frying',
    },
    {
      name: '{protein} Burrito Bowl',
      description: 'Hearty burrito bowl with {protein}, rice, beans, and all your favorite toppings',
      baseTime: { prep: 10, cook: 20 },
      difficulty: 'easy',
      tags: ['mexican', 'bowl', 'filling'],
      mealType: 'Dinner',
      ingredients: ['{protein}', 'rice', 'beans', 'salsa', 'guacamole', 'cheese'],
    },
    {
      name: 'Chicken Enchiladas',
      description: 'Rolled tortillas filled with chicken and cheese, topped with enchilada sauce',
      baseTime: { prep: 20, cook: 25 },
      difficulty: 'medium',
      tags: ['mexican', 'baked', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['chicken', 'tortillas', 'enchilada sauce', 'cheese', 'sour cream'],
      cookingMethod: 'baking',
    },
    {
      name: 'Cheese Quesadillas',
      description: 'Crispy tortillas filled with melted cheese and optional additions',
      baseTime: { prep: 5, cook: 10 },
      difficulty: 'easy',
      tags: ['mexican', 'quick', 'cheese'],
      mealType: 'Snack',
      ingredients: ['tortillas', 'cheese', 'salsa', 'sour cream'],
      cookingMethod: 'frying',
    },
    {
      name: 'Beef Fajitas',
      description: 'Sizzling beef and peppers served with warm tortillas',
      baseTime: { prep: 15, cook: 15 },
      difficulty: 'easy',
      tags: ['mexican', 'beef', 'peppers'],
      mealType: 'Dinner',
      ingredients: ['beef', 'bell peppers', 'onions', 'tortillas', 'fajita seasoning'],
      cookingMethod: 'frying',
    },
  ],
  mediterranean: [
    {
      name: 'Mediterranean {protein} Bowl',
      description: 'Fresh and healthy bowl with {protein}, quinoa, vegetables, and tahini dressing',
      baseTime: { prep: 15, cook: 20 },
      difficulty: 'easy',
      tags: ['mediterranean', 'healthy', 'bowl'],
      mealType: 'Lunch',
      ingredients: ['{protein}', 'quinoa', 'vegetables', 'tahini', 'lemon', 'herbs'],
    },
    {
      name: 'Greek-Style {protein}',
      description: 'Marinated {protein} with lemon, herbs, and Mediterranean spices',
      baseTime: { prep: 20, cook: 25 },
      difficulty: 'medium',
      tags: ['mediterranean', 'greek', 'flavorful'],
      mealType: 'Dinner',
      ingredients: ['{protein}', 'lemon', 'olive oil', 'oregano', 'garlic', 'feta'],
      cookingMethod: 'grilling',
    },
    {
      name: 'Classic Hummus',
      description: 'Creamy chickpea dip with tahini, lemon, and garlic',
      baseTime: { prep: 10, cook: 0 },
      difficulty: 'easy',
      tags: ['mediterranean', 'dip', 'vegetarian', 'healthy'],
      mealType: 'Snack',
      ingredients: ['chickpeas', 'tahini', 'lemon', 'garlic', 'olive oil'],
    },
    {
      name: 'Falafel Wraps',
      description: 'Crispy falafel balls wrapped in pita with fresh vegetables and tahini',
      baseTime: { prep: 20, cook: 15 },
      difficulty: 'medium',
      tags: ['mediterranean', 'vegetarian', 'fried'],
      mealType: 'Lunch',
      ingredients: ['chickpeas', 'herbs', 'pita bread', 'vegetables', 'tahini'],
      cookingMethod: 'frying',
    },
    {
      name: 'Shakshuka',
      description: 'Eggs poached in spicy tomato sauce with peppers and herbs',
      baseTime: { prep: 10, cook: 20 },
      difficulty: 'easy',
      tags: ['mediterranean', 'eggs', 'breakfast'],
      mealType: 'Breakfast',
      ingredients: ['eggs', 'tomatoes', 'bell peppers', 'onions', 'spices', 'feta'],
      cookingMethod: 'sauteing',
    },
  ],
  indian: [
    {
      name: 'Butter Chicken',
      description: 'Tender chicken in a rich, creamy tomato-based curry sauce',
      baseTime: { prep: 20, cook: 30 },
      difficulty: 'medium',
      tags: ['indian', 'curry', 'popular', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['chicken', 'tomatoes', 'cream', 'butter', 'spices', 'rice'],
      cookingMethod: 'sauteing',
    },
    {
      name: 'Chicken Biryani',
      description: 'Fragrant rice dish layered with spiced chicken and aromatic herbs',
      baseTime: { prep: 30, cook: 45 },
      difficulty: 'hard',
      tags: ['indian', 'rice', 'festive'],
      mealType: 'Dinner',
      ingredients: ['chicken', 'basmati rice', 'yogurt', 'spices', 'saffron', 'herbs'],
      cookingMethod: 'baking',
    },
    {
      name: 'Dal Tadka',
      description: 'Comforting lentil curry tempered with aromatic spices',
      baseTime: { prep: 10, cook: 30 },
      difficulty: 'easy',
      tags: ['indian', 'vegetarian', 'lentils', 'healthy'],
      mealType: 'Dinner',
      ingredients: ['lentils', 'tomatoes', 'onions', 'spices', 'ghee', 'cilantro'],
      cookingMethod: 'boiling',
    },
    {
      name: 'Vegetable Samosas',
      description: 'Crispy pastry triangles filled with spiced potatoes and peas',
      baseTime: { prep: 30, cook: 20 },
      difficulty: 'medium',
      tags: ['indian', 'snack', 'vegetarian', 'fried'],
      mealType: 'Snack',
      ingredients: ['potatoes', 'peas', 'pastry', 'spices', 'cilantro'],
      cookingMethod: 'frying',
    },
    {
      name: 'Paneer Tikka',
      description: 'Grilled Indian cheese marinated in spiced yogurt',
      baseTime: { prep: 20, cook: 15 },
      difficulty: 'medium',
      tags: ['indian', 'vegetarian', 'grilled'],
      mealType: 'Dinner',
      ingredients: ['paneer', 'yogurt', 'spices', 'bell peppers', 'onions'],
      cookingMethod: 'grilling',
    },
  ],
  thai: [
    {
      name: 'Green Curry with {protein}',
      description: 'Aromatic Thai green curry with {protein}, vegetables, and coconut milk',
      baseTime: { prep: 15, cook: 20 },
      difficulty: 'medium',
      tags: ['thai', 'curry', 'spicy'],
      mealType: 'Dinner',
      ingredients: ['{protein}', 'green curry paste', 'coconut milk', 'vegetables', 'rice'],
      cookingMethod: 'sauteing',
    },
    {
      name: 'Tom Yum Soup',
      description: 'Hot and sour Thai soup with shrimp, mushrooms, and lemongrass',
      baseTime: { prep: 15, cook: 20 },
      difficulty: 'medium',
      tags: ['thai', 'soup', 'spicy', 'sour'],
      mealType: 'Dinner',
      ingredients: ['shrimp', 'mushrooms', 'lemongrass', 'lime', 'chili', 'stock'],
      cookingMethod: 'boiling',
    },
    {
      name: 'Pad See Ew',
      description: 'Stir-fried wide rice noodles with soy sauce and Chinese broccoli',
      baseTime: { prep: 10, cook: 10 },
      difficulty: 'easy',
      tags: ['thai', 'noodles', 'quick'],
      mealType: 'Dinner',
      ingredients: ['rice noodles', 'chicken', 'broccoli', 'soy sauce', 'eggs'],
      cookingMethod: 'frying',
    },
    {
      name: 'Mango Sticky Rice',
      description: 'Sweet coconut sticky rice served with fresh mango',
      baseTime: { prep: 10, cook: 30 },
      difficulty: 'easy',
      tags: ['thai', 'dessert', 'sweet'],
      mealType: 'Dessert',
      ingredients: ['sticky rice', 'coconut milk', 'mango', 'sugar'],
      cookingMethod: 'steaming',
    },
    {
      name: 'Thai Basil Chicken',
      description: 'Spicy stir-fried chicken with holy basil and chilies',
      baseTime: { prep: 10, cook: 10 },
      difficulty: 'easy',
      tags: ['thai', 'spicy', 'quick'],
      mealType: 'Dinner',
      ingredients: ['chicken', 'basil', 'chilies', 'garlic', 'soy sauce', 'rice'],
      cookingMethod: 'frying',
    },
  ],
  french: [
    {
      name: 'Coq au Vin',
      description: 'Classic French chicken braised in red wine with mushrooms and bacon',
      baseTime: { prep: 20, cook: 60 },
      difficulty: 'hard',
      tags: ['french', 'elegant', 'wine'],
      mealType: 'Dinner',
      ingredients: ['chicken', 'red wine', 'mushrooms', 'bacon', 'onions', 'herbs'],
      cookingMethod: 'baking',
    },
    {
      name: 'Ratatouille',
      description: 'Provençal vegetable stew with eggplant, zucchini, and tomatoes',
      baseTime: { prep: 20, cook: 40 },
      difficulty: 'medium',
      tags: ['french', 'vegetarian', 'healthy'],
      mealType: 'Dinner',
      ingredients: ['eggplant', 'zucchini', 'tomatoes', 'bell peppers', 'herbs', 'olive oil'],
      cookingMethod: 'baking',
    },
    {
      name: 'Quiche Lorraine',
      description: 'Savory custard tart with bacon and Gruyère cheese',
      baseTime: { prep: 20, cook: 40 },
      difficulty: 'medium',
      tags: ['french', 'brunch', 'eggs'],
      mealType: 'Breakfast',
      ingredients: ['eggs', 'cream', 'bacon', 'cheese', 'pastry'],
      cookingMethod: 'baking',
    },
    {
      name: 'French Onion Soup',
      description: 'Rich beef broth with caramelized onions and melted Gruyère',
      baseTime: { prep: 15, cook: 60 },
      difficulty: 'medium',
      tags: ['french', 'soup', 'comfort-food'],
      mealType: 'Dinner',
      ingredients: ['onions', 'beef stock', 'bread', 'gruyere cheese', 'wine'],
      cookingMethod: 'sauteing',
    },
    {
      name: 'Crème Brûlée',
      description: 'Silky vanilla custard with caramelized sugar crust',
      baseTime: { prep: 15, cook: 45 },
      difficulty: 'medium',
      tags: ['french', 'dessert', 'elegant'],
      mealType: 'Dessert',
      ingredients: ['cream', 'eggs', 'sugar', 'vanilla'],
      cookingMethod: 'baking',
    },
  ],
};

// Ingredient variations for template substitution
export const INGREDIENT_VARIATIONS: Record<string, string[]> = {
  protein: ['chicken', 'beef', 'pork', 'tofu', 'shrimp', 'salmon', 'turkey', 'lamb', 'tuna', 'cod'],
  sauce: ['marinara', 'alfredo', 'pesto', 'carbonara', 'arrabbiata', 'bolognese', 'vodka', 'aglio e olio'],
  vegetables: ['broccoli', 'bell peppers', 'snap peas', 'carrots', 'mushrooms', 'zucchini', 'asparagus', 'green beans'],
  side: ['roasted potatoes', 'green beans', 'coleslaw', 'corn on the cob', 'mac and cheese', 'rice pilaf', 'mashed potatoes'],
  flavor: ['mushroom', 'lemon herb', 'butternut squash', 'asparagus', 'seafood', 'truffle', 'saffron'],
};

// Comprehensive nutrition database (per 100g)
export const NUTRITION_DATABASE: Record<string, { calories: number; protein: number; carbs: number; fats: number }> = {
  // Proteins
  chicken: { calories: 165, protein: 31, carbs: 0, fats: 3.6 },
  'chicken breast': { calories: 165, protein: 31, carbs: 0, fats: 3.6 },
  beef: { calories: 250, protein: 26, carbs: 0, fats: 15 },
  'ground beef': { calories: 250, protein: 26, carbs: 0, fats: 15 },
  pork: { calories: 242, protein: 27, carbs: 0, fats: 14 },
  'pork ribs': { calories: 280, protein: 25, carbs: 0, fats: 20 },
  tofu: { calories: 76, protein: 8, carbs: 2, fats: 4.8 },
  shrimp: { calories: 99, protein: 24, carbs: 0, fats: 0.3 },
  salmon: { calories: 208, protein: 20, carbs: 0, fats: 13 },
  tuna: { calories: 132, protein: 28, carbs: 0, fats: 1.3 },
  turkey: { calories: 135, protein: 30, carbs: 0, fats: 0.7 },
  lamb: { calories: 294, protein: 25, carbs: 0, fats: 21 },
  cod: { calories: 82, protein: 18, carbs: 0, fats: 0.7 },
  eggs: { calories: 155, protein: 13, carbs: 1.1, fats: 11 },
  
  // Carbs
  pasta: { calories: 200, protein: 7, carbs: 42, fats: 1.3 },
  rice: { calories: 130, protein: 2.7, carbs: 28, fats: 0.3 },
  'basmati rice': { calories: 130, protein: 2.7, carbs: 28, fats: 0.3 },
  quinoa: { calories: 120, protein: 4.4, carbs: 21, fats: 1.9 },
  bread: { calories: 265, protein: 9, carbs: 49, fats: 3.2 },
  'burger buns': { calories: 265, protein: 9, carbs: 49, fats: 3.2 },
  tortillas: { calories: 218, protein: 6, carbs: 36, fats: 5.7 },
  noodles: { calories: 138, protein: 4.5, carbs: 25, fats: 2.1 },
  'rice noodles': { calories: 109, protein: 1.8, carbs: 24, fats: 0.2 },
  potatoes: { calories: 77, protein: 2, carbs: 17, fats: 0.1 },
  
  // Vegetables
  broccoli: { calories: 34, protein: 2.8, carbs: 7, fats: 0.4 },
  'bell peppers': { calories: 31, protein: 1, carbs: 6, fats: 0.3 },
  carrots: { calories: 41, protein: 0.9, carbs: 10, fats: 0.2 },
  mushrooms: { calories: 22, protein: 3.1, carbs: 3.3, fats: 0.3 },
  zucchini: { calories: 17, protein: 1.2, carbs: 3.1, fats: 0.3 },
  tomatoes: { calories: 18, protein: 0.9, carbs: 3.9, fats: 0.2 },
  onions: { calories: 40, protein: 1.1, carbs: 9, fats: 0.1 },
  garlic: { calories: 149, protein: 6.4, carbs: 33, fats: 0.5 },
  spinach: { calories: 23, protein: 2.9, carbs: 3.6, fats: 0.4 },
  lettuce: { calories: 15, protein: 1.4, carbs: 2.9, fats: 0.2 },
  asparagus: { calories: 20, protein: 2.2, carbs: 3.9, fats: 0.1 },
  'green beans': { calories: 31, protein: 1.8, carbs: 7, fats: 0.2 },
  eggplant: { calories: 25, protein: 1, carbs: 6, fats: 0.2 },
  
  // Dairy
  cheese: { calories: 402, protein: 25, carbs: 1.3, fats: 33 },
  mozzarella: { calories: 280, protein: 28, carbs: 3.1, fats: 17 },
  parmesan: { calories: 431, protein: 38, carbs: 4.1, fats: 29 },
  feta: { calories: 264, protein: 14, carbs: 4.1, fats: 21 },
  'gruyere cheese': { calories: 413, protein: 30, carbs: 0.4, fats: 32 },
  cream: { calories: 340, protein: 2.1, carbs: 2.8, fats: 36 },
  'sour cream': { calories: 198, protein: 2.4, carbs: 4.6, fats: 19 },
  butter: { calories: 717, protein: 0.9, carbs: 0.1, fats: 81 },
  milk: { calories: 61, protein: 3.2, carbs: 4.8, fats: 3.3 },
  yogurt: { calories: 59, protein: 3.5, carbs: 4.7, fats: 3.3 },
  
  // Legumes & Nuts
  beans: { calories: 127, protein: 8.7, carbs: 23, fats: 0.5 },
  chickpeas: { calories: 164, protein: 8.9, carbs: 27, fats: 2.6 },
  lentils: { calories: 116, protein: 9, carbs: 20, fats: 0.4 },
  peanuts: { calories: 567, protein: 26, carbs: 16, fats: 49 },
  
  // Fats & Oils
  'olive oil': { calories: 884, protein: 0, carbs: 0, fats: 100 },
  'sesame oil': { calories: 884, protein: 0, carbs: 0, fats: 100 },
  
  // Sauces & Condiments
  'soy sauce': { calories: 53, protein: 5.6, carbs: 4.9, fats: 0.1 },
  'tomato sauce': { calories: 24, protein: 1.3, carbs: 4.9, fats: 0.2 },
  'bbq sauce': { calories: 172, protein: 0.9, carbs: 41, fats: 0.5 },
  salsa: { calories: 36, protein: 1.5, carbs: 7.9, fats: 0.2 },
  
  // Generic
  vegetables: { calories: 50, protein: 2, carbs: 10, fats: 0.5 },
  stock: { calories: 15, protein: 1, carbs: 2, fats: 0.5 },
};

// Cost database (USD per serving)
export const COST_DATABASE: Record<string, number> = {
  // Proteins
  chicken: 2.5,
  'chicken breast': 3.0,
  beef: 4.5,
  'ground beef': 3.5,
  pork: 3.0,
  'pork ribs': 4.0,
  tofu: 1.5,
  shrimp: 5.5,
  salmon: 6.5,
  tuna: 4.0,
  turkey: 3.5,
  lamb: 5.0,
  cod: 5.0,
  eggs: 0.5,
  
  // Carbs
  pasta: 0.5,
  rice: 0.3,
  quinoa: 1.2,
  bread: 0.4,
  tortillas: 0.6,
  noodles: 0.7,
  potatoes: 0.4,
  
  // Vegetables
  vegetables: 1.0,
  broccoli: 1.2,
  'bell peppers': 1.5,
  carrots: 0.6,
  mushrooms: 2.0,
  tomatoes: 1.0,
  onions: 0.5,
  lettuce: 0.8,
  
  // Dairy
  cheese: 2.0,
  mozzarella: 2.5,
  parmesan: 3.0,
  cream: 1.5,
  butter: 0.8,
  milk: 0.5,
  
  // Other
  beans: 0.8,
  chickpeas: 0.9,
  lentils: 0.7,
  'olive oil': 0.5,
  sauce: 1.0,
  seasoning: 0.5,
  stock: 0.8,
  herbs: 0.5,
  spices: 0.6,
};

// Ingredient synonyms for better matching
export const INGREDIENT_SYNONYMS: Record<string, string[]> = {
  chicken: ['chicken breast', 'chicken fillet', 'chicken file', 'poultry', 'chicken thighs', 'chicken legs'],
  beef: ['ground beef', 'steak', 'beef steak', 'sirloin', 'ribeye'],
  pork: ['pork chops', 'pork loin', 'pork ribs', 'bacon'],
  fish: ['salmon', 'tuna', 'cod', 'tilapia', 'halibut'],
  vegetables: ['veggies', 'broccoli', 'carrots', 'peppers', 'zucchini', 'mushrooms'],
  pasta: ['spaghetti', 'penne', 'fettuccine', 'linguine', 'macaroni'],
  rice: ['basmati', 'jasmine', 'brown rice', 'white rice'],
  cheese: ['cheddar', 'mozzarella', 'parmesan', 'feta', 'gouda'],
  herbs: ['basil', 'parsley', 'cilantro', 'thyme', 'rosemary', 'oregano'],
  spices: ['cumin', 'paprika', 'turmeric', 'coriander', 'chili powder'],
};

// Cooking method multipliers for nutrition
export const COOKING_METHOD_MULTIPLIERS: Record<string, { calories: number; fats: number }> = {
  grilling: { calories: 0.95, fats: 0.90 }, // -5% calories, -10% fats
  baking: { calories: 1.0, fats: 1.0 }, // No change
  sauteing: { calories: 1.1, fats: 1.2 }, // +10% calories, +20% fats (oil)
  frying: { calories: 1.3, fats: 1.5 }, // +30% calories, +50% fats
  boiling: { calories: 0.98, fats: 1.0 }, // -2% calories
  steaming: { calories: 0.95, fats: 1.0 }, // -5% calories
};

