/**
 * Assign Unique Images to All Recipes — Category-Based Batch Approach
 * 
 * Instead of searching Pexels per-recipe (too slow, rate limited),
 * this script:
 * 1. Groups recipes into food categories based on title/meal_type keywords
 * 2. Searches Pexels ONCE per category (max 80 results per search)
 * 3. Distributes unique photos across recipes in each category
 * 4. Falls back to broader searches for remaining recipes
 * 
 * This uses ~50-100 API calls instead of ~9000, finishing in minutes.
 * 
 * Usage:
 *   npx tsx src/scripts/assignUniqueImagesBatch.ts
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;

// Food categories with search queries and keywords that match recipe titles
const FOOD_CATEGORIES: Array<{ name: string; query: string; keywords: string[] }> = [
  // Main proteins
  { name: 'chicken', query: 'chicken dish plated', keywords: ['chicken', 'poultry', 'hen'] },
  { name: 'beef', query: 'beef steak dish', keywords: ['beef', 'steak', 'brisket', 'roast beef', 'meatloaf', 'ground beef'] },
  { name: 'pork', query: 'pork dish plated', keywords: ['pork', 'ham', 'bacon', 'sausage', 'chorizo', 'ribs'] },
  { name: 'lamb', query: 'lamb dish plated', keywords: ['lamb', 'mutton'] },
  { name: 'fish', query: 'fish dish plated', keywords: ['fish', 'salmon', 'tuna', 'cod', 'trout', 'halibut', 'tilapia', 'bass'] },
  { name: 'shrimp', query: 'shrimp prawns dish', keywords: ['shrimp', 'prawn', 'seafood', 'lobster', 'crab', 'scallop'] },
  { name: 'turkey', query: 'turkey dish plated', keywords: ['turkey'] },
  { name: 'duck', query: 'duck dish plated', keywords: ['duck'] },
  
  // Pasta & noodles
  { name: 'pasta', query: 'pasta dish Italian', keywords: ['pasta', 'spaghetti', 'penne', 'linguine', 'fettuccine', 'macaroni', 'lasagna', 'ravioli', 'noodle', 'fusilli', 'carbonara', 'alfredo'] },
  
  // Rice & grains
  { name: 'rice', query: 'rice dish plated', keywords: ['rice', 'risotto', 'pilaf', 'biryani', 'fried rice', 'paella'] },
  
  // Soups
  { name: 'soup', query: 'soup bowl hot', keywords: ['soup', 'stew', 'chowder', 'broth', 'bisque', 'chili', 'gumbo', 'consomme'] },
  
  // Salad
  { name: 'salad', query: 'salad fresh bowl', keywords: ['salad', 'coleslaw', 'slaw'] },
  
  // Sandwich & burger
  { name: 'sandwich', query: 'sandwich fresh plated', keywords: ['sandwich', 'burger', 'hamburger', 'wrap', 'sub', 'panini', 'quesadilla', 'grilled cheese'] },
  
  // Pizza & flatbread
  { name: 'pizza', query: 'pizza fresh hot', keywords: ['pizza', 'flatbread', 'focaccia'] },
  
  // Eggs & breakfast
  { name: 'breakfast', query: 'breakfast eggs plate', keywords: ['omelet', 'omelette', 'pancake', 'waffle', 'french toast', 'eggs', 'benedict', 'scrambled', 'frittata', 'quiche', 'hash brown'] },
  
  // Bread & baking
  { name: 'bread', query: 'fresh baked bread', keywords: ['bread', 'roll', 'biscuit', 'muffin', 'scone', 'cornbread', 'baguette', 'loaf', 'bun', 'toast'] },
  
  // Cakes
  { name: 'cake', query: 'cake dessert plated', keywords: ['cake', 'cupcake', 'cheesecake', 'pound cake', 'angel cake', 'bundt'] },
  
  // Cookies
  { name: 'cookies', query: 'cookies baked plate', keywords: ['cookie', 'cookies', 'biscotti', 'macaroon', 'shortbread', 'brownie', 'bar cookies'] },
  
  // Pie
  { name: 'pie', query: 'pie dessert slice', keywords: ['pie', 'tart', 'galette', 'cobbler', 'crumble', 'crisp'] },
  
  // Chocolate
  { name: 'chocolate', query: 'chocolate dessert', keywords: ['chocolate', 'cocoa', 'fudge', 'truffle', 'ganache'] },
  
  // Ice cream & frozen
  { name: 'icecream', query: 'ice cream dessert', keywords: ['ice cream', 'sorbet', 'gelato', 'frozen', 'popsicle', 'parfait'] },
  
  // Pudding & custard
  { name: 'pudding', query: 'pudding dessert plate', keywords: ['pudding', 'custard', 'mousse', 'flan', 'creme', 'panna cotta', 'tiramisu'] },
  
  // Candy & sweets
  { name: 'candy', query: 'candy sweets homemade', keywords: ['candy', 'caramel', 'toffee', 'praline', 'nougat', 'marshmallow', 'meringue'] },
  
  // Curry
  { name: 'curry', query: 'curry dish rice bowl', keywords: ['curry', 'masala', 'tikka', 'korma', 'vindaloo', 'tandoori'] },
  
  // Asian
  { name: 'asian', query: 'asian food dish', keywords: ['stir fry', 'wok', 'dim sum', 'dumpling', 'spring roll', 'egg roll', 'gyoza', 'tempura', 'sushi', 'ramen', 'pho', 'pad thai', 'teriyaki', 'kimchi', 'bibimbap'] },
  
  // Mexican
  { name: 'mexican', query: 'mexican food dish', keywords: ['taco', 'burrito', 'enchilada', 'tamale', 'guacamole', 'nachos', 'fajita', 'empanada', 'churro', 'adobo'] },
  
  // Mediterranean
  { name: 'mediterranean', query: 'mediterranean dish plated', keywords: ['hummus', 'falafel', 'pita', 'kebab', 'gyro', 'dolma', 'tzatziki', 'baklava', 'moussaka'] },
  
  // Vegetables
  { name: 'vegetables', query: 'vegetable dish plated', keywords: ['vegetable', 'roasted vegetables', 'grilled vegetables', 'casserole', 'stuffed pepper', 'eggplant', 'zucchini', 'squash', 'cauliflower', 'broccoli', 'asparagus', 'carrot', 'potato', 'sweet potato'] },
  
  // Beans & legumes
  { name: 'beans', query: 'beans legumes dish', keywords: ['bean', 'lentil', 'chickpea', 'hummus', 'chili'] },
  
  // Drinks
  { name: 'drinks', query: 'drink beverage glass', keywords: ['lemonade', 'smoothie', 'juice', 'tea', 'coffee', 'punch', 'shake', 'cocktail', 'milkshake', 'cider'] },
  
  // Sauce & condiment (still valid recipes)
  { name: 'sauce', query: 'sauce condiment food', keywords: ['sauce', 'gravy', 'salsa', 'chutney', 'relish', 'dip', 'dressing'] },
  
  // Fruits
  { name: 'fruit', query: 'fruit dessert plate', keywords: ['apple', 'banana', 'berry', 'strawberry', 'blueberry', 'raspberry', 'peach', 'pear', 'mango', 'citrus', 'orange', 'lemon', 'cherry', 'plum', 'fig'] },
  
  // Catch-all food
  { name: 'food_general', query: 'delicious food plate', keywords: [] },
];

async function searchPexels(query: string, perPage: number = 80, page: number = 1): Promise<any[]> {
  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${Math.min(perPage, 80)}&page=${page}&orientation=landscape`,
      {
        headers: { Authorization: PEXELS_API_KEY },
        signal: AbortSignal.timeout(15000),
      }
    );
    
    if (!response.ok) {
      if (response.status === 429) {
        console.log('  ⚠️  Rate limited. Waiting 65 seconds...');
        await sleep(65000);
        return searchPexels(query, perPage, page);
      }
      console.error(`  Pexels error: ${response.status}`);
      return [];
    }
    
    const data = await response.json() as any;
    return data.photos || [];
  } catch (error: any) {
    console.error(`  Pexels error for "${query}": ${error.message}`);
    return [];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function categorizeRecipe(title: string, mealType: string): string {
  const titleLower = title.toLowerCase();
  
  for (const cat of FOOD_CATEGORIES) {
    if (cat.keywords.length === 0) continue; // Skip catch-all
    for (const kw of cat.keywords) {
      if (titleLower.includes(kw)) return cat.name;
    }
  }
  
  // Fall back to meal type
  if (mealType) {
    const mt = mealType.toLowerCase();
    if (mt === 'breakfast') return 'breakfast';
    if (mt === 'dessert') return 'cake'; // Default dessert to cake images
    if (mt === 'snack') return 'cookies';
  }
  
  return 'food_general';
}

async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log('  BATCH UNIQUE IMAGE ASSIGNMENT (Category-Based)');
  console.log('═══════════════════════════════════════════════════\n');

  // 1. Fetch all active recipes
  console.log('📊 Fetching active recipes...');
  const allRecipes: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, meal_type, cuisine, image_url')
      .eq('core_exclude', false)
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += 1000;
  }
  console.log(`  Total active: ${allRecipes.length}\n`);

  // 2. Find duplicate image URLs
  const urlCounts = new Map<string, number>();
  for (const r of allRecipes) {
    if (r.image_url) urlCounts.set(r.image_url, (urlCounts.get(r.image_url) || 0) + 1);
  }
  const duplicateUrls = new Set<string>();
  for (const [url, count] of urlCounts) {
    if (count > 1) duplicateUrls.add(url);
  }

  // Recipes that need unique images (have duplicate URLs)
  const recipesNeedingImages = allRecipes.filter(r => duplicateUrls.has(r.image_url));
  console.log(`  Recipes with duplicate images: ${recipesNeedingImages.length}`);
  console.log(`  Unique duplicate URLs: ${duplicateUrls.size}\n`);

  if (recipesNeedingImages.length === 0) {
    console.log('✅ All recipes already have unique images!');
    return;
  }

  // 3. Group recipes by food category
  const categoryGroups = new Map<string, any[]>();
  for (const recipe of recipesNeedingImages) {
    const cat = categorizeRecipe(recipe.title, recipe.meal_type);
    if (!categoryGroups.has(cat)) categoryGroups.set(cat, []);
    categoryGroups.get(cat)!.push(recipe);
  }

  console.log('📂 Category distribution:');
  const sortedCats = [...categoryGroups.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [cat, recipes] of sortedCats) {
    console.log(`  ${cat}: ${recipes.length} recipes`);
  }

  // 4. For each category, fetch images and assign
  const usedPhotoUrls = new Set<string>(); // Track globally to ensure uniqueness
  let totalAssigned = 0;
  let totalFailed = 0;
  let apiCalls = 0;

  console.log('\n🔄 Assigning images by category...\n');

  for (const [catName, recipes] of sortedCats) {
    const catConfig = FOOD_CATEGORIES.find(c => c.name === catName) || FOOD_CATEGORIES[FOOD_CATEGORIES.length - 1];
    console.log(`📷 ${catName} (${recipes.length} recipes)`);

    // Fetch enough images for all recipes in this category
    // Pexels returns max 80 per page, so we may need multiple pages
    const allPhotos: any[] = [];
    const pagesNeeded = Math.ceil(recipes.length / 70); // Leave buffer
    
    for (let page = 1; page <= Math.min(pagesNeeded, 10); page++) { // Max 10 pages per category
      const photos = await searchPexels(catConfig.query, 80, page);
      apiCalls++;
      allPhotos.push(...photos);
      
      // Small delay between page requests
      await sleep(3000);
      
      if (allPhotos.length >= recipes.length) break;
    }

    // Also try variation queries if we need more photos
    if (allPhotos.length < recipes.length) {
      const variationQueries = [
        `${catConfig.query} homemade`,
        `${catConfig.query} fresh`,
        `${catConfig.query} gourmet`,
        `${catConfig.query} delicious`,
      ];
      for (const vq of variationQueries) {
        if (allPhotos.length >= recipes.length) break;
        const photos = await searchPexels(vq, 80);
        apiCalls++;
        allPhotos.push(...photos);
        await sleep(3000);
      }
    }

    console.log(`  Found ${allPhotos.length} photos for ${recipes.length} recipes`);

    // Filter to unique photos not yet used
    const availablePhotos = allPhotos.filter(p => {
      const url = p.src?.large2x || p.src?.large;
      return url && !usedPhotoUrls.has(url);
    });

    // Assign photos to recipes
    let assigned = 0;
    const updates: Array<{ id: string; url: string }> = [];
    
    for (let i = 0; i < recipes.length; i++) {
      if (i < availablePhotos.length) {
        const photo = availablePhotos[i];
        const url = photo.src?.large2x || photo.src?.large || photo.src?.original;
        if (url) {
          usedPhotoUrls.add(url);
          updates.push({ id: recipes[i].id, url });
          assigned++;
        }
      }
    }

    // Batch update database
    let dbUpdated = 0;
    for (const update of updates) {
      const { error } = await supabase
        .from('recipes_core')
        .update({ image_url: update.url })
        .eq('id', update.id);
      if (!error) dbUpdated++;
    }

    totalAssigned += dbUpdated;
    const notCovered = recipes.length - assigned;
    if (notCovered > 0) totalFailed += notCovered;

    console.log(`  ✅ Assigned: ${dbUpdated}, remaining unmatched: ${notCovered}`);
  }

  // 5. Handle remaining recipes that couldn't be matched
  // Re-check for duplicates after assignment
  console.log('\n📊 Re-checking for remaining duplicates...');
  
  const { data: postRecipes } = await supabase
    .from('recipes_core')
    .select('id, image_url')
    .eq('core_exclude', false);
  
  const postUrlCounts = new Map<string, string[]>();
  for (const r of (postRecipes || [])) {
    if (r.image_url) {
      if (!postUrlCounts.has(r.image_url)) postUrlCounts.set(r.image_url, []);
      postUrlCounts.get(r.image_url)!.push(r.id);
    }
  }
  
  let stillDuplicated = 0;
  for (const [, ids] of postUrlCounts) {
    if (ids.length > 1) stillDuplicated += ids.length;
  }

  console.log(`\n═══════════════════════════════════════════════════`);
  console.log(`  COMPLETE`);
  console.log(`═══════════════════════════════════════════════════`);
  console.log(`  API calls used: ${apiCalls}`);
  console.log(`  Recipes assigned unique images: ${totalAssigned}`);
  console.log(`  Recipes still with duplicate URLs: ${stillDuplicated}`);
  console.log(`  Total unique photos used: ${usedPhotoUrls.size}`);
}

main().catch(console.error);
