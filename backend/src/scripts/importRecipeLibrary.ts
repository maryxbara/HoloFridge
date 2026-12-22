/**
 * Recipe Library Import Script
 * Imports open-licensed recipes from curated sources into the recipe_library tables
 * 
 * Sources:
 * - Wikibooks Cookbook (CC-BY-SA)
 * - Public domain recipes
 * - Creative Commons licensed recipes
 * 
 * Usage: npx ts-node src/scripts/importRecipeLibrary.ts
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Recipe interface for import
interface RecipeImport {
  default_language: string;
  cuisine: string;
  meal_type: string;
  diet_type?: string | null;
  prep_time_minutes: number;
  cook_time_minutes: number;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  image_url?: string;
  license_type: string;
  attribution_text?: string;
  source_url?: string | null;
  popularity_score: number;
  translations: {
    language_code: string;
    title: string;
    description?: string;
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
    steps: Array<{ number: number; description: string }>;
    tags: string[];
  }[];
}

// Curated recipe database - open-licensed recipes
const RECIPE_DATABASE: RecipeImport[] = [
  // ============================================================================
  // ITALIAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'italian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 15,
    cook_time_minutes: 20,
    servings: 4,
    calories: 450,
    protein: 18,
    carbs: 55,
    fats: 16,
    image_url: 'https://images.unsplash.com/photo-1612874742237-6526221588e3?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Spaghetti_Carbonara',
    popularity_score: 95,
    translations: [
      {
        language_code: 'en',
        title: 'Classic Spaghetti Carbonara',
        description: 'Authentic Roman pasta dish with eggs, cheese, pancetta, and black pepper. Creamy without cream.',
        ingredients: [
          { name: 'Spaghetti', quantity: 400, unit: 'g' },
          { name: 'Pancetta or Guanciale', quantity: 200, unit: 'g' },
          { name: 'Eggs', quantity: 4, unit: 'large' },
          { name: 'Pecorino Romano', quantity: 100, unit: 'g' },
          { name: 'Parmesan', quantity: 50, unit: 'g' },
          { name: 'Black Pepper', quantity: 2, unit: 'tsp' },
          { name: 'Salt', quantity: 1, unit: 'tsp' },
        ],
        steps: [
          { number: 1, description: 'Bring a large pot of salted water to boil. Cook spaghetti according to package directions until al dente.' },
          { number: 2, description: 'While pasta cooks, cut pancetta into small cubes. Cook in a large skillet over medium heat until crispy, about 8 minutes.' },
          { number: 3, description: 'In a bowl, whisk together eggs, grated Pecorino, Parmesan, and generous black pepper.' },
          { number: 4, description: 'Reserve 1 cup pasta water, then drain spaghetti. Remove skillet from heat.' },
          { number: 5, description: 'Add hot pasta to the skillet with pancetta. Toss to coat with rendered fat.' },
          { number: 6, description: 'Pour egg mixture over pasta, tossing quickly. The residual heat will cook the eggs into a creamy sauce.' },
          { number: 7, description: 'Add pasta water as needed to achieve silky consistency. Serve immediately with extra cheese and pepper.' },
        ],
        tags: ['pasta', 'italian', 'quick', 'classic', 'eggs', 'cheese'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'italian',
    meal_type: 'dinner',
    diet_type: 'vegetarian',
    prep_time_minutes: 20,
    cook_time_minutes: 25,
    servings: 4,
    calories: 380,
    protein: 12,
    carbs: 48,
    fats: 14,
    image_url: 'https://images.unsplash.com/photo-1633964913295-ceb43826e7c9?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Risotto',
    popularity_score: 88,
    translations: [
      {
        language_code: 'en',
        title: 'Mushroom Risotto',
        description: 'Creamy Italian rice dish with mixed mushrooms, white wine, and Parmesan cheese.',
        ingredients: [
          { name: 'Arborio Rice', quantity: 300, unit: 'g' },
          { name: 'Mixed Mushrooms', quantity: 400, unit: 'g' },
          { name: 'Vegetable Broth', quantity: 1, unit: 'L' },
          { name: 'White Wine', quantity: 150, unit: 'ml' },
          { name: 'Onion', quantity: 1, unit: 'medium' },
          { name: 'Garlic', quantity: 3, unit: 'cloves' },
          { name: 'Parmesan', quantity: 80, unit: 'g' },
          { name: 'Butter', quantity: 50, unit: 'g' },
          { name: 'Olive Oil', quantity: 3, unit: 'tbsp' },
          { name: 'Fresh Thyme', quantity: 4, unit: 'sprigs' },
        ],
        steps: [
          { number: 1, description: 'Heat broth in a saucepan and keep warm over low heat.' },
          { number: 2, description: 'Clean and slice mushrooms. Sauté in olive oil until golden, about 5 minutes. Set aside.' },
          { number: 3, description: 'In a large pan, sauté diced onion in butter until soft. Add minced garlic.' },
          { number: 4, description: 'Add rice and toast for 2 minutes, stirring constantly until edges are translucent.' },
          { number: 5, description: 'Pour in wine and stir until absorbed. Add warm broth one ladle at a time, stirring frequently.' },
          { number: 6, description: 'Continue adding broth for 18-20 minutes until rice is creamy but al dente.' },
          { number: 7, description: 'Fold in mushrooms, Parmesan, and remaining butter. Season and serve with fresh thyme.' },
        ],
        tags: ['risotto', 'italian', 'vegetarian', 'mushrooms', 'comfort-food'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'italian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 30,
    cook_time_minutes: 90,
    servings: 6,
    calories: 520,
    protein: 28,
    carbs: 45,
    fats: 22,
    image_url: 'https://images.unsplash.com/photo-1619895092538-128341789043?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Lasagna',
    popularity_score: 92,
    translations: [
      {
        language_code: 'en',
        title: 'Classic Beef Lasagna',
        description: 'Layered pasta with rich meat sauce, creamy béchamel, and melted mozzarella.',
        ingredients: [
          { name: 'Lasagna Sheets', quantity: 12, unit: 'sheets' },
          { name: 'Ground Beef', quantity: 500, unit: 'g' },
          { name: 'Crushed Tomatoes', quantity: 800, unit: 'g' },
          { name: 'Onion', quantity: 1, unit: 'large' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Mozzarella', quantity: 300, unit: 'g' },
          { name: 'Parmesan', quantity: 100, unit: 'g' },
          { name: 'Milk', quantity: 500, unit: 'ml' },
          { name: 'Butter', quantity: 50, unit: 'g' },
          { name: 'Flour', quantity: 50, unit: 'g' },
          { name: 'Italian Herbs', quantity: 2, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Brown ground beef with diced onion and garlic. Add tomatoes and herbs, simmer 30 minutes.' },
          { number: 2, description: 'Make béchamel: melt butter, whisk in flour, gradually add milk. Cook until thick.' },
          { number: 3, description: 'Cook lasagna sheets according to package directions. Drain and lay flat.' },
          { number: 4, description: 'Preheat oven to 180°C (350°F). Grease a large baking dish.' },
          { number: 5, description: 'Layer: meat sauce, pasta, béchamel, mozzarella. Repeat 3 times.' },
          { number: 6, description: 'Top with remaining cheese and Parmesan. Cover with foil.' },
          { number: 7, description: 'Bake 45 minutes covered, then 15 minutes uncovered until golden. Rest 10 minutes before serving.' },
        ],
        tags: ['lasagna', 'italian', 'beef', 'pasta', 'baked', 'comfort-food'],
      },
    ],
  },
  // ============================================================================
  // ASIAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'asian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 20,
    cook_time_minutes: 15,
    servings: 4,
    calories: 380,
    protein: 25,
    carbs: 35,
    fats: 14,
    image_url: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Stir-fry',
    popularity_score: 90,
    translations: [
      {
        language_code: 'en',
        title: 'Chicken Stir-Fry with Vegetables',
        description: 'Quick and healthy stir-fry with tender chicken, crisp vegetables, and savory sauce.',
        ingredients: [
          { name: 'Chicken Breast', quantity: 500, unit: 'g' },
          { name: 'Broccoli', quantity: 200, unit: 'g' },
          { name: 'Bell Peppers', quantity: 2, unit: 'medium' },
          { name: 'Carrots', quantity: 2, unit: 'medium' },
          { name: 'Soy Sauce', quantity: 4, unit: 'tbsp' },
          { name: 'Sesame Oil', quantity: 2, unit: 'tbsp' },
          { name: 'Ginger', quantity: 2, unit: 'tbsp' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Cornstarch', quantity: 2, unit: 'tbsp' },
          { name: 'Vegetable Oil', quantity: 3, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Slice chicken into thin strips. Toss with 1 tbsp soy sauce and cornstarch.' },
          { number: 2, description: 'Cut broccoli into florets, slice peppers and carrots into strips.' },
          { number: 3, description: 'Heat wok or large pan over high heat. Add oil and swirl to coat.' },
          { number: 4, description: 'Stir-fry chicken until golden, about 4 minutes. Remove and set aside.' },
          { number: 5, description: 'Add more oil, stir-fry vegetables with ginger and garlic for 3 minutes.' },
          { number: 6, description: 'Return chicken to wok. Add remaining soy sauce and sesame oil.' },
          { number: 7, description: 'Toss everything together for 1 minute. Serve immediately over rice.' },
        ],
        tags: ['stir-fry', 'asian', 'chicken', 'quick', 'healthy', 'vegetables'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'asian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 30,
    cook_time_minutes: 180,
    servings: 4,
    calories: 420,
    protein: 28,
    carbs: 45,
    fats: 12,
    image_url: 'https://images.unsplash.com/photo-1617093727343-374698b1b08d?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Ramen',
    popularity_score: 94,
    translations: [
      {
        language_code: 'en',
        title: 'Homemade Tonkotsu Ramen',
        description: 'Rich and creamy pork bone broth ramen with chashu pork, soft-boiled eggs, and fresh toppings.',
        ingredients: [
          { name: 'Pork Bones', quantity: 1, unit: 'kg' },
          { name: 'Pork Belly', quantity: 400, unit: 'g' },
          { name: 'Ramen Noodles', quantity: 400, unit: 'g' },
          { name: 'Eggs', quantity: 4, unit: 'large' },
          { name: 'Green Onions', quantity: 4, unit: 'stalks' },
          { name: 'Garlic', quantity: 8, unit: 'cloves' },
          { name: 'Ginger', quantity: 50, unit: 'g' },
          { name: 'Soy Sauce', quantity: 100, unit: 'ml' },
          { name: 'Mirin', quantity: 50, unit: 'ml' },
          { name: 'Nori Sheets', quantity: 4, unit: 'sheets' },
        ],
        steps: [
          { number: 1, description: 'Blanch pork bones in boiling water for 10 minutes. Drain and rinse clean.' },
          { number: 2, description: 'Cover bones with fresh water, add ginger and garlic. Simmer for 3 hours, skimming foam.' },
          { number: 3, description: 'Braise pork belly in soy sauce, mirin, and water for 2 hours until tender. Slice for chashu.' },
          { number: 4, description: 'Soft-boil eggs for 6.5 minutes. Cool in ice water, peel, and marinate in chashu braising liquid.' },
          { number: 5, description: 'Strain broth and season with soy sauce and salt to taste.' },
          { number: 6, description: 'Cook ramen noodles according to package directions. Drain well.' },
          { number: 7, description: 'Assemble: noodles in bowl, ladle hot broth, top with chashu, egg, nori, and green onions.' },
        ],
        tags: ['ramen', 'japanese', 'soup', 'pork', 'noodles', 'comfort-food'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'asian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 25,
    cook_time_minutes: 10,
    servings: 4,
    calories: 350,
    protein: 22,
    carbs: 42,
    fats: 10,
    image_url: 'https://images.unsplash.com/photo-1559314809-0d155014e29e?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Pad_Thai',
    popularity_score: 91,
    translations: [
      {
        language_code: 'en',
        title: 'Authentic Pad Thai',
        description: 'Classic Thai stir-fried rice noodles with shrimp, tofu, peanuts, and tamarind sauce.',
        ingredients: [
          { name: 'Rice Noodles', quantity: 250, unit: 'g' },
          { name: 'Shrimp', quantity: 200, unit: 'g' },
          { name: 'Firm Tofu', quantity: 150, unit: 'g' },
          { name: 'Eggs', quantity: 2, unit: 'large' },
          { name: 'Bean Sprouts', quantity: 150, unit: 'g' },
          { name: 'Tamarind Paste', quantity: 3, unit: 'tbsp' },
          { name: 'Fish Sauce', quantity: 3, unit: 'tbsp' },
          { name: 'Palm Sugar', quantity: 2, unit: 'tbsp' },
          { name: 'Peanuts', quantity: 50, unit: 'g' },
          { name: 'Lime', quantity: 2, unit: 'whole' },
          { name: 'Green Onions', quantity: 3, unit: 'stalks' },
        ],
        steps: [
          { number: 1, description: 'Soak rice noodles in warm water for 30 minutes until pliable. Drain well.' },
          { number: 2, description: 'Mix tamarind paste, fish sauce, and palm sugar for the sauce.' },
          { number: 3, description: 'Heat wok over high heat. Fry cubed tofu until golden, set aside.' },
          { number: 4, description: 'Stir-fry shrimp until pink, about 2 minutes. Push to side of wok.' },
          { number: 5, description: 'Scramble eggs in the wok, then add drained noodles and sauce.' },
          { number: 6, description: 'Toss everything together, add tofu and half the bean sprouts.' },
          { number: 7, description: 'Serve topped with peanuts, remaining sprouts, green onions, and lime wedges.' },
        ],
        tags: ['pad-thai', 'thai', 'noodles', 'shrimp', 'quick', 'street-food'],
      },
    ],
  },
  // ============================================================================
  // MEXICAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'mexican',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 20,
    cook_time_minutes: 15,
    servings: 4,
    calories: 420,
    protein: 24,
    carbs: 38,
    fats: 18,
    image_url: 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Tacos',
    popularity_score: 93,
    translations: [
      {
        language_code: 'en',
        title: 'Authentic Carne Asada Tacos',
        description: 'Grilled marinated steak tacos with fresh salsa, guacamole, and cilantro-onion topping.',
        ingredients: [
          { name: 'Flank Steak', quantity: 600, unit: 'g' },
          { name: 'Corn Tortillas', quantity: 12, unit: 'small' },
          { name: 'Lime', quantity: 4, unit: 'whole' },
          { name: 'Cilantro', quantity: 1, unit: 'bunch' },
          { name: 'White Onion', quantity: 1, unit: 'large' },
          { name: 'Jalapeño', quantity: 2, unit: 'medium' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Cumin', quantity: 1, unit: 'tbsp' },
          { name: 'Avocado', quantity: 2, unit: 'ripe' },
          { name: 'Tomatoes', quantity: 3, unit: 'medium' },
        ],
        steps: [
          { number: 1, description: 'Marinate steak with lime juice, minced garlic, cumin, and salt for at least 1 hour.' },
          { number: 2, description: 'Make salsa: dice tomatoes, onion, jalapeño, and cilantro. Mix with lime juice and salt.' },
          { number: 3, description: 'Prepare guacamole: mash avocados with lime, salt, and diced onion.' },
          { number: 4, description: 'Grill steak over high heat, 4-5 minutes per side for medium-rare. Rest 5 minutes.' },
          { number: 5, description: 'Warm tortillas on the grill or in a dry skillet until pliable.' },
          { number: 6, description: 'Slice steak against the grain into thin strips.' },
          { number: 7, description: 'Assemble tacos with steak, salsa, guacamole, and fresh cilantro-onion mix.' },
        ],
        tags: ['tacos', 'mexican', 'beef', 'grilled', 'street-food', 'quick'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'mexican',
    meal_type: 'dinner',
    diet_type: 'vegetarian',
    prep_time_minutes: 15,
    cook_time_minutes: 25,
    servings: 4,
    calories: 380,
    protein: 14,
    carbs: 52,
    fats: 14,
    image_url: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Burrito',
    popularity_score: 86,
    translations: [
      {
        language_code: 'en',
        title: 'Black Bean and Rice Burrito',
        description: 'Hearty vegetarian burrito filled with seasoned black beans, cilantro lime rice, and fresh toppings.',
        ingredients: [
          { name: 'Large Flour Tortillas', quantity: 4, unit: 'large' },
          { name: 'Black Beans', quantity: 400, unit: 'g' },
          { name: 'Long Grain Rice', quantity: 200, unit: 'g' },
          { name: 'Lime', quantity: 2, unit: 'whole' },
          { name: 'Cilantro', quantity: 1, unit: 'bunch' },
          { name: 'Cheddar Cheese', quantity: 150, unit: 'g' },
          { name: 'Sour Cream', quantity: 100, unit: 'g' },
          { name: 'Cumin', quantity: 1, unit: 'tsp' },
          { name: 'Chili Powder', quantity: 1, unit: 'tsp' },
          { name: 'Salsa', quantity: 200, unit: 'g' },
        ],
        steps: [
          { number: 1, description: 'Cook rice according to package directions. Fluff and mix with lime juice and chopped cilantro.' },
          { number: 2, description: 'Heat black beans with cumin, chili powder, and a splash of water. Mash slightly.' },
          { number: 3, description: 'Warm tortillas in a dry skillet or microwave until pliable.' },
          { number: 4, description: 'Layer rice, beans, cheese, sour cream, and salsa in center of each tortilla.' },
          { number: 5, description: 'Fold bottom up, then sides in, and roll tightly into a burrito.' },
          { number: 6, description: 'Optional: grill seam-side down in a pan for a crispy exterior.' },
          { number: 7, description: 'Serve with extra salsa and sour cream on the side.' },
        ],
        tags: ['burrito', 'mexican', 'vegetarian', 'beans', 'rice', 'quick'],
      },
    ],
  },
  // ============================================================================
  // AMERICAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'american',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 20,
    cook_time_minutes: 15,
    servings: 4,
    calories: 650,
    protein: 35,
    carbs: 45,
    fats: 38,
    image_url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Hamburger',
    popularity_score: 96,
    translations: [
      {
        language_code: 'en',
        title: 'Classic American Cheeseburger',
        description: 'Juicy beef patty with melted cheese, fresh vegetables, and special sauce on a toasted bun.',
        ingredients: [
          { name: 'Ground Beef (80/20)', quantity: 600, unit: 'g' },
          { name: 'Burger Buns', quantity: 4, unit: 'whole' },
          { name: 'Cheddar Cheese', quantity: 4, unit: 'slices' },
          { name: 'Lettuce', quantity: 4, unit: 'leaves' },
          { name: 'Tomato', quantity: 1, unit: 'large' },
          { name: 'Red Onion', quantity: 1, unit: 'medium' },
          { name: 'Pickles', quantity: 8, unit: 'slices' },
          { name: 'Mayonnaise', quantity: 4, unit: 'tbsp' },
          { name: 'Ketchup', quantity: 4, unit: 'tbsp' },
          { name: 'Mustard', quantity: 2, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Divide beef into 4 portions. Form into patties slightly larger than buns, make a dimple in center.' },
          { number: 2, description: 'Season patties generously with salt and pepper on both sides.' },
          { number: 3, description: 'Heat grill or cast iron pan over high heat until smoking hot.' },
          { number: 4, description: 'Cook patties 3-4 minutes per side for medium. Add cheese in last minute to melt.' },
          { number: 5, description: 'Toast buns on the grill or in a pan until golden.' },
          { number: 6, description: 'Mix mayo, ketchup, and mustard for special sauce. Spread on both bun halves.' },
          { number: 7, description: 'Assemble: bottom bun, lettuce, patty with cheese, tomato, onion, pickles, top bun.' },
        ],
        tags: ['burger', 'american', 'beef', 'grilled', 'classic', 'comfort-food'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'american',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 15,
    cook_time_minutes: 45,
    servings: 6,
    calories: 480,
    protein: 32,
    carbs: 28,
    fats: 26,
    image_url: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:BBQ_Ribs',
    popularity_score: 89,
    translations: [
      {
        language_code: 'en',
        title: 'BBQ Baby Back Ribs',
        description: 'Fall-off-the-bone tender ribs with homemade smoky barbecue sauce.',
        ingredients: [
          { name: 'Baby Back Ribs', quantity: 2, unit: 'racks' },
          { name: 'Brown Sugar', quantity: 100, unit: 'g' },
          { name: 'Paprika', quantity: 2, unit: 'tbsp' },
          { name: 'Garlic Powder', quantity: 1, unit: 'tbsp' },
          { name: 'Onion Powder', quantity: 1, unit: 'tbsp' },
          { name: 'Cayenne', quantity: 1, unit: 'tsp' },
          { name: 'BBQ Sauce', quantity: 300, unit: 'ml' },
          { name: 'Apple Cider Vinegar', quantity: 60, unit: 'ml' },
          { name: 'Worcestershire Sauce', quantity: 2, unit: 'tbsp' },
          { name: 'Salt', quantity: 2, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Remove membrane from back of ribs. Mix dry rub ingredients and coat ribs generously.' },
          { number: 2, description: 'Wrap ribs tightly in foil. Refrigerate at least 2 hours or overnight.' },
          { number: 3, description: 'Preheat oven to 135°C (275°F). Place wrapped ribs on baking sheet.' },
          { number: 4, description: 'Bake for 3 hours until meat is tender and pulling from bones.' },
          { number: 5, description: 'Mix BBQ sauce with vinegar and Worcestershire for glaze.' },
          { number: 6, description: 'Unwrap ribs, brush with glaze. Broil 5 minutes until caramelized.' },
          { number: 7, description: 'Rest 5 minutes, cut between bones, and serve with extra sauce.' },
        ],
        tags: ['ribs', 'bbq', 'american', 'pork', 'slow-cooked', 'comfort-food'],
      },
    ],
  },
  // ============================================================================
  // MEDITERRANEAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'mediterranean',
    meal_type: 'lunch',
    diet_type: 'vegetarian',
    prep_time_minutes: 20,
    cook_time_minutes: 0,
    servings: 4,
    calories: 320,
    protein: 8,
    carbs: 25,
    fats: 22,
    image_url: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Greek_Salad',
    popularity_score: 85,
    translations: [
      {
        language_code: 'en',
        title: 'Classic Greek Salad',
        description: 'Fresh Mediterranean salad with tomatoes, cucumbers, olives, and feta cheese in olive oil dressing.',
        ingredients: [
          { name: 'Tomatoes', quantity: 4, unit: 'large' },
          { name: 'Cucumber', quantity: 1, unit: 'large' },
          { name: 'Red Onion', quantity: 1, unit: 'medium' },
          { name: 'Feta Cheese', quantity: 200, unit: 'g' },
          { name: 'Kalamata Olives', quantity: 100, unit: 'g' },
          { name: 'Extra Virgin Olive Oil', quantity: 80, unit: 'ml' },
          { name: 'Red Wine Vinegar', quantity: 2, unit: 'tbsp' },
          { name: 'Dried Oregano', quantity: 1, unit: 'tsp' },
          { name: 'Salt', quantity: 0.5, unit: 'tsp' },
          { name: 'Black Pepper', quantity: 0.25, unit: 'tsp' },
        ],
        steps: [
          { number: 1, description: 'Cut tomatoes into wedges. Slice cucumber into half-moons.' },
          { number: 2, description: 'Thinly slice red onion into rings.' },
          { number: 3, description: 'Arrange vegetables on a large platter or in a bowl.' },
          { number: 4, description: 'Scatter olives over the vegetables.' },
          { number: 5, description: 'Place feta cheese block on top or crumble over salad.' },
          { number: 6, description: 'Whisk olive oil, vinegar, oregano, salt, and pepper for dressing.' },
          { number: 7, description: 'Drizzle dressing over salad just before serving. Do not toss.' },
        ],
        tags: ['salad', 'greek', 'mediterranean', 'vegetarian', 'healthy', 'no-cook'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'mediterranean',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 15,
    cook_time_minutes: 20,
    servings: 4,
    calories: 380,
    protein: 35,
    carbs: 8,
    fats: 22,
    image_url: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Grilled_Salmon',
    popularity_score: 87,
    translations: [
      {
        language_code: 'en',
        title: 'Lemon Herb Grilled Salmon',
        description: 'Perfectly grilled salmon with Mediterranean herbs, lemon, and garlic.',
        ingredients: [
          { name: 'Salmon Fillets', quantity: 4, unit: 'pieces' },
          { name: 'Lemon', quantity: 2, unit: 'whole' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Fresh Dill', quantity: 4, unit: 'tbsp' },
          { name: 'Fresh Parsley', quantity: 4, unit: 'tbsp' },
          { name: 'Olive Oil', quantity: 4, unit: 'tbsp' },
          { name: 'Capers', quantity: 2, unit: 'tbsp' },
          { name: 'Salt', quantity: 1, unit: 'tsp' },
          { name: 'Black Pepper', quantity: 0.5, unit: 'tsp' },
        ],
        steps: [
          { number: 1, description: 'Pat salmon dry and season with salt and pepper.' },
          { number: 2, description: 'Mix olive oil, minced garlic, lemon zest, and chopped herbs.' },
          { number: 3, description: 'Brush salmon generously with herb mixture.' },
          { number: 4, description: 'Preheat grill to medium-high heat. Oil the grates.' },
          { number: 5, description: 'Grill salmon skin-side down for 4-5 minutes. Flip carefully.' },
          { number: 6, description: 'Cook another 3-4 minutes until fish flakes easily.' },
          { number: 7, description: 'Serve with lemon wedges, capers, and remaining herb oil.' },
        ],
        tags: ['salmon', 'fish', 'mediterranean', 'grilled', 'healthy', 'quick'],
      },
    ],
  },
  // ============================================================================
  // INDIAN CUISINE
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'indian',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 20,
    cook_time_minutes: 35,
    servings: 4,
    calories: 420,
    protein: 28,
    carbs: 18,
    fats: 26,
    image_url: 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Butter_Chicken',
    popularity_score: 94,
    translations: [
      {
        language_code: 'en',
        title: 'Butter Chicken (Murgh Makhani)',
        description: 'Tender chicken in a rich, creamy tomato-based sauce with aromatic Indian spices.',
        ingredients: [
          { name: 'Chicken Thighs', quantity: 600, unit: 'g' },
          { name: 'Yogurt', quantity: 150, unit: 'g' },
          { name: 'Tomato Puree', quantity: 400, unit: 'g' },
          { name: 'Heavy Cream', quantity: 200, unit: 'ml' },
          { name: 'Butter', quantity: 80, unit: 'g' },
          { name: 'Garam Masala', quantity: 2, unit: 'tbsp' },
          { name: 'Turmeric', quantity: 1, unit: 'tsp' },
          { name: 'Cumin', quantity: 1, unit: 'tsp' },
          { name: 'Ginger', quantity: 2, unit: 'tbsp' },
          { name: 'Garlic', quantity: 6, unit: 'cloves' },
          { name: 'Kashmiri Chili', quantity: 1, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Marinate chicken in yogurt, turmeric, and half the garam masala for 2 hours.' },
          { number: 2, description: 'Grill or pan-fry marinated chicken until charred. Set aside.' },
          { number: 3, description: 'Melt butter in a pan. Sauté ginger and garlic until fragrant.' },
          { number: 4, description: 'Add tomato puree, remaining spices, and simmer for 15 minutes.' },
          { number: 5, description: 'Blend sauce until smooth if desired. Return to pan.' },
          { number: 6, description: 'Add cream and cooked chicken. Simmer 10 minutes until sauce thickens.' },
          { number: 7, description: 'Finish with extra butter and cream. Serve with naan or rice.' },
        ],
        tags: ['curry', 'indian', 'chicken', 'creamy', 'spicy', 'comfort-food'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'indian',
    meal_type: 'dinner',
    diet_type: 'vegetarian',
    prep_time_minutes: 15,
    cook_time_minutes: 30,
    servings: 4,
    calories: 280,
    protein: 12,
    carbs: 35,
    fats: 10,
    image_url: 'https://images.unsplash.com/photo-1588166524941-3bf61a9c41db?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Chana_Masala',
    popularity_score: 82,
    translations: [
      {
        language_code: 'en',
        title: 'Chana Masala',
        description: 'Spiced chickpea curry with tomatoes, onions, and aromatic Indian spices.',
        ingredients: [
          { name: 'Chickpeas', quantity: 400, unit: 'g' },
          { name: 'Onion', quantity: 2, unit: 'large' },
          { name: 'Tomatoes', quantity: 400, unit: 'g' },
          { name: 'Ginger', quantity: 2, unit: 'tbsp' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Garam Masala', quantity: 2, unit: 'tsp' },
          { name: 'Cumin Seeds', quantity: 1, unit: 'tsp' },
          { name: 'Coriander Powder', quantity: 2, unit: 'tsp' },
          { name: 'Turmeric', quantity: 0.5, unit: 'tsp' },
          { name: 'Fresh Cilantro', quantity: 4, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Heat oil in a pan. Add cumin seeds and let them splutter.' },
          { number: 2, description: 'Add diced onions and cook until golden brown, about 8 minutes.' },
          { number: 3, description: 'Add ginger-garlic paste and cook for 2 minutes until fragrant.' },
          { number: 4, description: 'Add all spices and stir for 1 minute to toast.' },
          { number: 5, description: 'Add crushed tomatoes and cook until oil separates, about 10 minutes.' },
          { number: 6, description: 'Add drained chickpeas and 1 cup water. Simmer 15 minutes.' },
          { number: 7, description: 'Garnish with fresh cilantro. Serve with rice or naan.' },
        ],
        tags: ['curry', 'indian', 'vegetarian', 'chickpeas', 'vegan', 'healthy'],
      },
    ],
  },
  // ============================================================================
  // BREAKFAST
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'american',
    meal_type: 'breakfast',
    diet_type: 'vegetarian',
    prep_time_minutes: 10,
    cook_time_minutes: 15,
    servings: 4,
    calories: 380,
    protein: 10,
    carbs: 52,
    fats: 14,
    image_url: 'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Pancakes',
    popularity_score: 91,
    translations: [
      {
        language_code: 'en',
        title: 'Fluffy American Pancakes',
        description: 'Light and fluffy buttermilk pancakes served with maple syrup and fresh berries.',
        ingredients: [
          { name: 'All-Purpose Flour', quantity: 250, unit: 'g' },
          { name: 'Buttermilk', quantity: 350, unit: 'ml' },
          { name: 'Eggs', quantity: 2, unit: 'large' },
          { name: 'Butter', quantity: 50, unit: 'g' },
          { name: 'Sugar', quantity: 2, unit: 'tbsp' },
          { name: 'Baking Powder', quantity: 2, unit: 'tsp' },
          { name: 'Baking Soda', quantity: 0.5, unit: 'tsp' },
          { name: 'Salt', quantity: 0.5, unit: 'tsp' },
          { name: 'Vanilla Extract', quantity: 1, unit: 'tsp' },
          { name: 'Maple Syrup', quantity: 120, unit: 'ml' },
        ],
        steps: [
          { number: 1, description: 'Whisk flour, sugar, baking powder, baking soda, and salt in a large bowl.' },
          { number: 2, description: 'In another bowl, whisk buttermilk, eggs, melted butter, and vanilla.' },
          { number: 3, description: 'Pour wet ingredients into dry. Mix until just combined - lumps are okay.' },
          { number: 4, description: 'Heat a non-stick pan or griddle over medium heat. Lightly butter.' },
          { number: 5, description: 'Pour 1/4 cup batter per pancake. Cook until bubbles form on surface.' },
          { number: 6, description: 'Flip when edges look set. Cook another 1-2 minutes until golden.' },
          { number: 7, description: 'Stack pancakes and serve warm with maple syrup and fresh berries.' },
        ],
        tags: ['pancakes', 'breakfast', 'american', 'vegetarian', 'sweet', 'classic'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'french',
    meal_type: 'breakfast',
    diet_type: 'vegetarian',
    prep_time_minutes: 15,
    cook_time_minutes: 10,
    servings: 4,
    calories: 420,
    protein: 14,
    carbs: 45,
    fats: 20,
    image_url: 'https://images.unsplash.com/photo-1484723091739-30a097e8f929?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:French_Toast',
    popularity_score: 88,
    translations: [
      {
        language_code: 'en',
        title: 'Classic French Toast',
        description: 'Golden, custardy French toast made with brioche and served with powdered sugar and fresh fruit.',
        ingredients: [
          { name: 'Brioche Bread', quantity: 8, unit: 'slices' },
          { name: 'Eggs', quantity: 4, unit: 'large' },
          { name: 'Milk', quantity: 200, unit: 'ml' },
          { name: 'Heavy Cream', quantity: 100, unit: 'ml' },
          { name: 'Vanilla Extract', quantity: 2, unit: 'tsp' },
          { name: 'Cinnamon', quantity: 1, unit: 'tsp' },
          { name: 'Butter', quantity: 40, unit: 'g' },
          { name: 'Powdered Sugar', quantity: 30, unit: 'g' },
          { name: 'Fresh Berries', quantity: 200, unit: 'g' },
        ],
        steps: [
          { number: 1, description: 'Whisk eggs, milk, cream, vanilla, and cinnamon in a shallow dish.' },
          { number: 2, description: 'Let brioche slices sit out to dry slightly, or use day-old bread.' },
          { number: 3, description: 'Heat butter in a large skillet over medium heat.' },
          { number: 4, description: 'Dip bread slices in egg mixture, letting them soak for 20 seconds per side.' },
          { number: 5, description: 'Cook in batches until golden brown, about 3 minutes per side.' },
          { number: 6, description: 'Keep cooked slices warm in a 90°C (200°F) oven.' },
          { number: 7, description: 'Dust with powdered sugar and serve with fresh berries and maple syrup.' },
        ],
        tags: ['french-toast', 'breakfast', 'french', 'vegetarian', 'sweet', 'brunch'],
      },
    ],
  },
  // ============================================================================
  // DESSERTS
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'italian',
    meal_type: 'dessert',
    diet_type: 'vegetarian',
    prep_time_minutes: 30,
    cook_time_minutes: 0,
    servings: 8,
    calories: 380,
    protein: 6,
    carbs: 42,
    fats: 20,
    image_url: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Tiramisu',
    popularity_score: 93,
    translations: [
      {
        language_code: 'en',
        title: 'Classic Tiramisu',
        description: 'Elegant Italian dessert with espresso-soaked ladyfingers and mascarpone cream.',
        ingredients: [
          { name: 'Mascarpone', quantity: 500, unit: 'g' },
          { name: 'Ladyfinger Biscuits', quantity: 300, unit: 'g' },
          { name: 'Espresso', quantity: 300, unit: 'ml' },
          { name: 'Eggs', quantity: 4, unit: 'large' },
          { name: 'Sugar', quantity: 100, unit: 'g' },
          { name: 'Cocoa Powder', quantity: 30, unit: 'g' },
          { name: 'Marsala Wine', quantity: 60, unit: 'ml' },
          { name: 'Vanilla Extract', quantity: 1, unit: 'tsp' },
        ],
        steps: [
          { number: 1, description: 'Brew espresso and let cool. Add Marsala wine.' },
          { number: 2, description: 'Separate eggs. Beat yolks with sugar until pale and thick.' },
          { number: 3, description: 'Fold mascarpone into yolk mixture until smooth.' },
          { number: 4, description: 'Beat egg whites to stiff peaks. Gently fold into mascarpone mixture.' },
          { number: 5, description: 'Quickly dip ladyfingers in espresso mixture - do not soak.' },
          { number: 6, description: 'Layer dipped ladyfingers in dish, spread mascarpone cream. Repeat layers.' },
          { number: 7, description: 'Refrigerate at least 4 hours. Dust with cocoa powder before serving.' },
        ],
        tags: ['tiramisu', 'dessert', 'italian', 'coffee', 'no-bake', 'elegant'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'american',
    meal_type: 'dessert',
    diet_type: 'vegetarian',
    prep_time_minutes: 20,
    cook_time_minutes: 35,
    servings: 12,
    calories: 320,
    protein: 4,
    carbs: 45,
    fats: 14,
    image_url: 'https://images.unsplash.com/photo-1564355808539-22fda35bed7e?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Brownies',
    popularity_score: 90,
    translations: [
      {
        language_code: 'en',
        title: 'Fudgy Chocolate Brownies',
        description: 'Rich, dense chocolate brownies with a crackly top and gooey center.',
        ingredients: [
          { name: 'Dark Chocolate', quantity: 200, unit: 'g' },
          { name: 'Butter', quantity: 150, unit: 'g' },
          { name: 'Sugar', quantity: 250, unit: 'g' },
          { name: 'Eggs', quantity: 3, unit: 'large' },
          { name: 'All-Purpose Flour', quantity: 100, unit: 'g' },
          { name: 'Cocoa Powder', quantity: 30, unit: 'g' },
          { name: 'Vanilla Extract', quantity: 1, unit: 'tsp' },
          { name: 'Salt', quantity: 0.5, unit: 'tsp' },
          { name: 'Chocolate Chips', quantity: 100, unit: 'g' },
        ],
        steps: [
          { number: 1, description: 'Preheat oven to 175°C (350°F). Line a 9x13 inch pan with parchment.' },
          { number: 2, description: 'Melt chocolate and butter together over low heat. Cool slightly.' },
          { number: 3, description: 'Whisk sugar and eggs until thick and pale, about 3 minutes.' },
          { number: 4, description: 'Fold chocolate mixture into eggs. Add vanilla.' },
          { number: 5, description: 'Sift flour, cocoa, and salt over batter. Fold gently until just combined.' },
          { number: 6, description: 'Fold in chocolate chips. Pour into prepared pan and spread evenly.' },
          { number: 7, description: 'Bake 30-35 minutes until top is set but center is still slightly soft. Cool completely before cutting.' },
        ],
        tags: ['brownies', 'dessert', 'chocolate', 'american', 'baked', 'sweet'],
      },
    ],
  },
  // ============================================================================
  // SOUPS
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'italian',
    meal_type: 'lunch',
    diet_type: 'vegetarian',
    prep_time_minutes: 15,
    cook_time_minutes: 30,
    servings: 6,
    calories: 220,
    protein: 8,
    carbs: 32,
    fats: 8,
    image_url: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Adapted from Wikibooks Cookbook',
    source_url: 'https://en.wikibooks.org/wiki/Cookbook:Minestrone',
    popularity_score: 84,
    translations: [
      {
        language_code: 'en',
        title: 'Classic Minestrone Soup',
        description: 'Hearty Italian vegetable soup with beans, pasta, and fresh herbs.',
        ingredients: [
          { name: 'Cannellini Beans', quantity: 400, unit: 'g' },
          { name: 'Ditalini Pasta', quantity: 150, unit: 'g' },
          { name: 'Vegetable Broth', quantity: 1.5, unit: 'L' },
          { name: 'Zucchini', quantity: 2, unit: 'medium' },
          { name: 'Carrots', quantity: 2, unit: 'medium' },
          { name: 'Celery', quantity: 3, unit: 'stalks' },
          { name: 'Crushed Tomatoes', quantity: 400, unit: 'g' },
          { name: 'Onion', quantity: 1, unit: 'large' },
          { name: 'Garlic', quantity: 4, unit: 'cloves' },
          { name: 'Fresh Basil', quantity: 1, unit: 'bunch' },
          { name: 'Parmesan Rind', quantity: 1, unit: 'piece' },
        ],
        steps: [
          { number: 1, description: 'Dice all vegetables into similar-sized pieces for even cooking.' },
          { number: 2, description: 'Sauté onion, carrots, and celery in olive oil until softened, about 5 minutes.' },
          { number: 3, description: 'Add garlic and cook 1 minute until fragrant.' },
          { number: 4, description: 'Add tomatoes, broth, and Parmesan rind. Bring to a boil.' },
          { number: 5, description: 'Add zucchini and beans. Simmer 15 minutes.' },
          { number: 6, description: 'Add pasta and cook until al dente, about 10 minutes.' },
          { number: 7, description: 'Remove Parmesan rind. Serve topped with fresh basil and grated Parmesan.' },
        ],
        tags: ['soup', 'italian', 'vegetarian', 'vegetables', 'healthy', 'comfort-food'],
      },
    ],
  },
  // ============================================================================
  // QUICK MEALS
  // ============================================================================
  {
    default_language: 'en',
    cuisine: 'international',
    meal_type: 'dinner',
    diet_type: null,
    prep_time_minutes: 10,
    cook_time_minutes: 15,
    servings: 2,
    calories: 450,
    protein: 35,
    carbs: 42,
    fats: 16,
    image_url: 'https://images.unsplash.com/photo-1546549032-9571cd6b27df?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Original recipe',
    source_url: null,
    popularity_score: 88,
    translations: [
      {
        language_code: 'en',
        title: 'Quick Garlic Shrimp Pasta',
        description: 'Fast and flavorful pasta with garlic butter shrimp, cherry tomatoes, and fresh herbs.',
        ingredients: [
          { name: 'Linguine', quantity: 200, unit: 'g' },
          { name: 'Large Shrimp', quantity: 300, unit: 'g' },
          { name: 'Garlic', quantity: 6, unit: 'cloves' },
          { name: 'Cherry Tomatoes', quantity: 200, unit: 'g' },
          { name: 'Butter', quantity: 60, unit: 'g' },
          { name: 'White Wine', quantity: 100, unit: 'ml' },
          { name: 'Fresh Parsley', quantity: 4, unit: 'tbsp' },
          { name: 'Red Pepper Flakes', quantity: 0.5, unit: 'tsp' },
          { name: 'Lemon', quantity: 1, unit: 'whole' },
        ],
        steps: [
          { number: 1, description: 'Cook pasta in salted water until al dente. Reserve 1 cup pasta water.' },
          { number: 2, description: 'Season shrimp with salt and pepper.' },
          { number: 3, description: 'Melt butter in a large pan. Add garlic and red pepper flakes, cook 1 minute.' },
          { number: 4, description: 'Add shrimp and cook 2 minutes per side until pink.' },
          { number: 5, description: 'Add wine and halved tomatoes. Cook 2 minutes.' },
          { number: 6, description: 'Toss in pasta with some pasta water. Add lemon juice.' },
          { number: 7, description: 'Garnish with fresh parsley and serve immediately.' },
        ],
        tags: ['pasta', 'shrimp', 'quick', 'garlic', 'seafood', 'weeknight'],
      },
    ],
  },
  {
    default_language: 'en',
    cuisine: 'asian',
    meal_type: 'dinner',
    diet_type: 'vegetarian',
    prep_time_minutes: 10,
    cook_time_minutes: 10,
    servings: 2,
    calories: 380,
    protein: 14,
    carbs: 58,
    fats: 12,
    image_url: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=1200&h=800&fit=crop&q=95',
    license_type: 'CC-BY-SA',
    attribution_text: 'Original recipe',
    source_url: null,
    popularity_score: 86,
    translations: [
      {
        language_code: 'en',
        title: 'Vegetable Fried Rice',
        description: 'Quick and easy fried rice loaded with colorful vegetables and savory seasonings.',
        ingredients: [
          { name: 'Cooked Rice', quantity: 400, unit: 'g' },
          { name: 'Eggs', quantity: 2, unit: 'large' },
          { name: 'Frozen Peas', quantity: 100, unit: 'g' },
          { name: 'Carrots', quantity: 1, unit: 'medium' },
          { name: 'Green Onions', quantity: 4, unit: 'stalks' },
          { name: 'Soy Sauce', quantity: 3, unit: 'tbsp' },
          { name: 'Sesame Oil', quantity: 1, unit: 'tbsp' },
          { name: 'Garlic', quantity: 3, unit: 'cloves' },
          { name: 'Vegetable Oil', quantity: 3, unit: 'tbsp' },
        ],
        steps: [
          { number: 1, description: 'Use day-old rice or spread fresh rice on a tray to dry for 30 minutes.' },
          { number: 2, description: 'Dice carrots small. Slice green onions, separating white and green parts.' },
          { number: 3, description: 'Heat wok over high heat. Scramble eggs, break into pieces, set aside.' },
          { number: 4, description: 'Add oil to wok. Stir-fry carrots and white parts of onions for 2 minutes.' },
          { number: 5, description: 'Add rice and stir-fry, breaking up clumps, for 3 minutes.' },
          { number: 6, description: 'Add peas, garlic, soy sauce. Toss well for 2 minutes.' },
          { number: 7, description: 'Return eggs to wok. Finish with sesame oil and green onion tops.' },
        ],
        tags: ['fried-rice', 'asian', 'vegetarian', 'quick', 'rice', 'weeknight'],
      },
    ],
  },
];

/**
 * Import a single recipe into the database
 */
async function importRecipe(recipe: RecipeImport): Promise<string | null> {
  try {
    // Insert into recipe_library
    const { data: recipeData, error: recipeError } = await supabase
      .from('recipe_library')
      .insert({
        default_language: recipe.default_language,
        cuisine: recipe.cuisine,
        meal_type: recipe.meal_type,
        diet_type: recipe.diet_type,
        prep_time_minutes: recipe.prep_time_minutes,
        cook_time_minutes: recipe.cook_time_minutes,
        servings: recipe.servings,
        calories: recipe.calories,
        protein: recipe.protein,
        carbs: recipe.carbs,
        fats: recipe.fats,
        image_url: recipe.image_url,
        license_type: recipe.license_type,
        attribution_text: recipe.attribution_text,
        source_url: recipe.source_url,
        popularity_score: recipe.popularity_score,
      })
      .select('id')
      .single();

    if (recipeError) {
      console.error(`Failed to insert recipe: ${recipeError.message}`);
      return null;
    }

    const recipeId = recipeData.id;

    // Insert translations
    for (const translation of recipe.translations) {
      const { error: translationError } = await supabase
        .from('recipe_library_translations')
        .insert({
          recipe_id: recipeId,
          language_code: translation.language_code,
          title: translation.title,
          description: translation.description,
          ingredients: translation.ingredients,
          steps: translation.steps,
          tags: translation.tags,
        });

      if (translationError) {
        console.error(`Failed to insert translation for ${translation.title}: ${translationError.message}`);
      }
    }

    return recipeId;
  } catch (error) {
    console.error(`Error importing recipe: ${error}`);
    return null;
  }
}

/**
 * Main import function
 */
async function main() {
  console.log('Starting recipe library import...');
  console.log(`Total recipes to import: ${RECIPE_DATABASE.length}`);

  let successCount = 0;
  let failCount = 0;

  for (const recipe of RECIPE_DATABASE) {
    const title = recipe.translations[0]?.title || 'Unknown';
    const recipeId = await importRecipe(recipe);
    
    if (recipeId) {
      console.log(`✅ Imported: ${title} (${recipeId})`);
      successCount++;
    } else {
      console.log(`❌ Failed: ${title}`);
      failCount++;
    }
  }

  console.log('\n========================================');
  console.log(`Import complete!`);
  console.log(`Success: ${successCount}`);
  console.log(`Failed: ${failCount}`);
  console.log('========================================');
}

// Run the import
main().catch(console.error);
