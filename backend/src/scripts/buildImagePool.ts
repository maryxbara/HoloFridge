/**
 * Build Image Pool & Assign Unique Images
 * 
 * Phase 1: Build a large pool of food photos from Pexels (~3000+ photos)
 *          using ~40 category searches. Saves pool to JSON for reuse.
 * Phase 2: Assign unique photos to all recipes based on category matching.
 * 
 * Rate limit safe: 20-second delay between API calls (~3 req/min).
 * Total time: ~25 minutes for Phase 1, ~2 minutes for Phase 2.
 * 
 * Usage:
 *   npx tsx src/scripts/buildImagePool.ts
 *   npx tsx src/scripts/buildImagePool.ts --assign-only   # Skip Phase 1
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;

const POOL_FILE = path.join(__dirname, '../../image_pool.json');
const ASSIGN_ONLY = process.argv.includes('--assign-only');
const DELAY_MS = 20000; // 20 seconds between API calls (safe for Pexels)

interface PoolPhoto {
  id: string;
  url: string;
  category: string;
  photographer: string;
}

// Search queries — each returns up to 80 unique photos
const SEARCH_QUERIES: Array<{ category: string; query: string }> = [
  // Main proteins
  { category: 'chicken', query: 'chicken dish plated food photography' },
  { category: 'chicken', query: 'grilled chicken meal plate' },
  { category: 'beef', query: 'beef steak dish plated' },
  { category: 'beef', query: 'ground beef meal plate' },
  { category: 'pork', query: 'pork dish plated food' },
  { category: 'pork', query: 'ham bacon meal plate' },
  { category: 'fish', query: 'fish dish plated food' },
  { category: 'fish', query: 'salmon tuna meal plate' },
  { category: 'shrimp', query: 'shrimp seafood dish plate' },
  { category: 'lamb', query: 'lamb dish plated food' },
  { category: 'turkey', query: 'turkey dish plated meal' },
  // Carbs
  { category: 'pasta', query: 'pasta Italian dish plate' },
  { category: 'pasta', query: 'spaghetti noodles meal bowl' },
  { category: 'rice', query: 'rice dish plated meal' },
  { category: 'rice', query: 'fried rice pilaf bowl' },
  // Soups & stews
  { category: 'soup', query: 'soup bowl hot fresh' },
  { category: 'soup', query: 'stew chili bowl meal' },
  // Salads
  { category: 'salad', query: 'salad fresh bowl green' },
  { category: 'salad', query: 'salad bowl meal healthy' },
  // Sandwiches
  { category: 'sandwich', query: 'sandwich burger fresh plate' },
  // Pizza
  { category: 'pizza', query: 'pizza fresh hot plate' },
  // Breakfast
  { category: 'breakfast', query: 'breakfast eggs plate morning' },
  { category: 'breakfast', query: 'pancakes waffles breakfast plate' },
  // Bread
  { category: 'bread', query: 'bread fresh baked loaf' },
  { category: 'bread', query: 'muffins biscuits baked fresh' },
  // Cakes
  { category: 'cake', query: 'cake dessert plated sweet' },
  { category: 'cake', query: 'chocolate cake slice plate' },
  { category: 'cake', query: 'cupcake frosted dessert' },
  // Cookies
  { category: 'cookies', query: 'cookies baked plate fresh' },
  { category: 'cookies', query: 'brownie dessert chocolate plate' },
  // Pie
  { category: 'pie', query: 'pie dessert slice plate' },
  { category: 'pie', query: 'fruit pie tart dessert' },
  // Chocolate
  { category: 'chocolate', query: 'chocolate dessert dark rich' },
  // Ice cream
  { category: 'icecream', query: 'ice cream dessert bowl' },
  // Pudding
  { category: 'pudding', query: 'pudding custard dessert plate' },
  // Candy
  { category: 'candy', query: 'candy sweets homemade treats' },
  // Curry
  { category: 'curry', query: 'curry Indian bowl rice' },
  // Asian
  { category: 'asian', query: 'Asian food dish plate' },
  { category: 'asian', query: 'stir fry noodles bowl' },
  // Mexican
  { category: 'mexican', query: 'Mexican food tacos plate' },
  // Mediterranean
  { category: 'mediterranean', query: 'Mediterranean food dish plate' },
  // Vegetables
  { category: 'vegetables', query: 'vegetable dish roasted plate' },
  { category: 'vegetables', query: 'vegetable casserole baked dish' },
  // Beans
  { category: 'beans', query: 'beans lentils dish bowl' },
  // Drinks
  { category: 'drinks', query: 'drink beverage glass fresh' },
  // Sauce
  { category: 'sauce', query: 'sauce condiment bowl food' },
  // Fruit
  { category: 'fruit', query: 'fruit dessert plate fresh' },
  { category: 'fruit', query: 'fruit bowl berries sweet' },
  // General food (catch-all)
  { category: 'food_general', query: 'delicious food plate meal' },
  { category: 'food_general', query: 'homemade food dish table' },
  { category: 'food_general', query: 'gourmet meal plated restaurant' },
  { category: 'food_general', query: 'comfort food dish plate' },
  { category: 'food_general', query: 'fresh food dish appetizing' },
  { category: 'food_general', query: 'food photography meal beautiful' },
  { category: 'food_general', query: 'dinner plate meal elegant' },
  { category: 'food_general', query: 'cuisine food dish table setting' },
  { category: 'food_general', query: 'brunch food plate beautiful' },
  { category: 'food_general', query: 'healthy food plate colorful' },
  { category: 'food_general', query: 'food plated overhead shot' },
  { category: 'food_general', query: 'homestyle cooking meal plate' },
  { category: 'food_general', query: 'cooking recipe food dish' },
  { category: 'food_general', query: 'snack food appetizer plate' },
  { category: 'food_general', query: 'traditional food dish culture' },
  { category: 'food_general', query: 'hearty meal plate dinner table' },
];

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function buildPool(): Promise<PoolPhoto[]> {
  console.log('═══════════════════════════════════════');
  console.log('  PHASE 1: Building Image Pool');
  console.log(`  ${SEARCH_QUERIES.length} searches × 80 photos = ~${SEARCH_QUERIES.length * 80} photos`);
  console.log(`  Estimated time: ~${Math.ceil(SEARCH_QUERIES.length * DELAY_MS / 60000)} minutes`);
  console.log('═══════════════════════════════════════\n');

  const allPhotos: PoolPhoto[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < SEARCH_QUERIES.length; i++) {
    const sq = SEARCH_QUERIES[i];
    process.stdout.write(`  [${i + 1}/${SEARCH_QUERIES.length}] ${sq.category}: "${sq.query}" ...`);

    try {
      const response = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(sq.query)}&per_page=80&orientation=landscape`,
        {
          headers: { Authorization: PEXELS_API_KEY },
          signal: AbortSignal.timeout(15000),
        }
      );

      if (response.status === 429) {
        console.log(' RATE LIMITED - waiting 65s...');
        await sleep(65000);
        // Retry
        i--;
        continue;
      }

      if (!response.ok) {
        console.log(` ERROR ${response.status}`);
        await sleep(DELAY_MS);
        continue;
      }

      const data = await response.json() as any;
      const photos = data.photos || [];
      let added = 0;

      for (const photo of photos) {
        const id = String(photo.id);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        
        const url = photo.src?.large2x || photo.src?.large || photo.src?.original;
        if (!url) continue;

        allPhotos.push({
          id,
          url,
          category: sq.category,
          photographer: photo.photographer || '',
        });
        added++;
      }

      console.log(` +${added} photos (total: ${allPhotos.length})`);
    } catch (error: any) {
      console.log(` ERROR: ${error.message}`);
    }

    // Rate limit delay
    if (i < SEARCH_QUERIES.length - 1) {
      await sleep(DELAY_MS);
    }
  }

  console.log(`\n✅ Pool built: ${allPhotos.length} unique photos\n`);

  // Save to file
  fs.writeFileSync(POOL_FILE, JSON.stringify(allPhotos, null, 2));
  console.log(`💾 Saved to ${POOL_FILE}\n`);

  return allPhotos;
}

function categorizeRecipe(title: string, mealType: string): string {
  const t = title.toLowerCase();
  
  const rules: Array<{ category: string; keywords: string[] }> = [
    { category: 'chicken', keywords: ['chicken', 'poultry', 'hen', 'wing', 'thigh', 'drumstick'] },
    { category: 'beef', keywords: ['beef', 'steak', 'brisket', 'roast beef', 'meatloaf', 'ground beef', 'meatball'] },
    { category: 'pork', keywords: ['pork', 'ham', 'bacon', 'sausage', 'chorizo', 'rib', 'pulled pork', 'carnitas'] },
    { category: 'lamb', keywords: ['lamb', 'mutton', 'kofta'] },
    { category: 'fish', keywords: ['fish', 'salmon', 'tuna', 'cod', 'trout', 'halibut', 'tilapia', 'bass', 'mackerel', 'sardine', 'anchov'] },
    { category: 'shrimp', keywords: ['shrimp', 'prawn', 'seafood', 'lobster', 'crab', 'scallop', 'clam', 'mussel', 'oyster', 'squid', 'calamari'] },
    { category: 'turkey', keywords: ['turkey'] },
    { category: 'pasta', keywords: ['pasta', 'spaghetti', 'penne', 'linguine', 'fettuccine', 'macaroni', 'lasagna', 'ravioli', 'noodle', 'fusilli', 'carbonara', 'alfredo'] },
    { category: 'rice', keywords: ['rice', 'risotto', 'pilaf', 'biryani', 'fried rice', 'paella', 'jambalaya'] },
    { category: 'soup', keywords: ['soup', 'stew', 'chowder', 'broth', 'bisque', 'chili', 'gumbo'] },
    { category: 'salad', keywords: ['salad', 'coleslaw', 'slaw'] },
    { category: 'sandwich', keywords: ['sandwich', 'burger', 'hamburger', 'wrap', 'panini', 'grilled cheese', 'sub '] },
    { category: 'pizza', keywords: ['pizza', 'flatbread'] },
    { category: 'breakfast', keywords: ['omelet', 'omelette', 'pancake', 'waffle', 'french toast', ' egg', 'benedict', 'scrambl', 'frittata', 'quiche'] },
    { category: 'bread', keywords: ['bread', 'biscuit', 'muffin', 'scone', 'cornbread', 'baguette', 'roll', 'bun'] },
    { category: 'cake', keywords: ['cake', 'cupcake', 'cheesecake'] },
    { category: 'cookies', keywords: ['cookie', 'brownie', 'shortbread', 'macaroon', 'biscotti'] },
    { category: 'pie', keywords: ['pie', 'tart', 'cobbler', 'crumble', 'crisp', 'galette'] },
    { category: 'chocolate', keywords: ['chocolate', 'cocoa', 'fudge', 'truffle', 'ganache'] },
    { category: 'icecream', keywords: ['ice cream', 'sorbet', 'gelato', 'frozen', 'parfait'] },
    { category: 'pudding', keywords: ['pudding', 'custard', 'mousse', 'flan', 'panna cotta', 'tiramisu', 'trifle'] },
    { category: 'candy', keywords: ['candy', 'caramel', 'toffee', 'marshmallow', 'meringue', 'praline'] },
    { category: 'curry', keywords: ['curry', 'masala', 'tikka', 'korma', 'vindaloo', 'tandoori'] },
    { category: 'asian', keywords: ['stir fry', 'wok', 'dumpling', 'spring roll', 'gyoza', 'tempura', 'sushi', 'ramen', 'pho', 'pad thai', 'teriyaki', 'kimchi'] },
    { category: 'mexican', keywords: ['taco', 'burrito', 'enchilada', 'tamale', 'guacamole', 'nachos', 'fajita', 'empanada', 'churro', 'adobo'] },
    { category: 'mediterranean', keywords: ['hummus', 'falafel', 'kebab', 'gyro', 'dolma', 'tzatziki', 'baklava', 'moussaka'] },
    { category: 'vegetables', keywords: ['vegetable', 'roasted veg', 'grilled veg', 'casserole', 'eggplant', 'zucchini', 'squash', 'cauliflower', 'broccoli', 'asparagus', 'potato', 'sweet potato'] },
    { category: 'beans', keywords: ['bean', 'lentil', 'chickpea'] },
    { category: 'drinks', keywords: ['lemonade', 'smoothie', 'juice', 'tea', 'coffee', 'punch', 'shake', 'cocktail', 'cider', 'drink'] },
    { category: 'sauce', keywords: ['sauce', 'gravy', 'salsa', 'chutney', 'relish', 'dip', 'dressing'] },
    { category: 'fruit', keywords: ['apple', 'banana', 'berry', 'strawberry', 'blueberry', 'raspberry', 'peach', 'pear', 'mango', 'orange', 'lemon', 'cherry', 'plum', 'fig'] },
  ];

  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (t.includes(kw)) return rule.category;
    }
  }

  if (mealType?.toLowerCase() === 'breakfast') return 'breakfast';
  if (mealType?.toLowerCase() === 'dessert') return 'cake';
  if (mealType?.toLowerCase() === 'snack') return 'cookies';
  return 'food_general';
}

async function assignImages(pool: PoolPhoto[]) {
  console.log('═══════════════════════════════════════');
  console.log('  PHASE 2: Assigning Unique Images');
  console.log('═══════════════════════════════════════\n');

  // Fetch all active recipes
  const allRecipes: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, meal_type, image_url')
      .eq('core_exclude', false)
      .range(offset, offset + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += 1000;
  }
  console.log(`  Active recipes: ${allRecipes.length}`);

  // Find duplicates
  const urlCounts = new Map<string, number>();
  for (const r of allRecipes) {
    if (r.image_url) urlCounts.set(r.image_url, (urlCounts.get(r.image_url) || 0) + 1);
  }
  const duplicateUrls = new Set<string>();
  for (const [url, count] of urlCounts) {
    if (count > 1) duplicateUrls.add(url);
  }

  const recipesNeedingImages = allRecipes.filter(r => duplicateUrls.has(r.image_url));
  console.log(`  Need unique images: ${recipesNeedingImages.length}`);
  console.log(`  Pool size: ${pool.length}\n`);

  // Index pool by category
  const poolByCategory = new Map<string, PoolPhoto[]>();
  for (const photo of pool) {
    if (!poolByCategory.has(photo.category)) poolByCategory.set(photo.category, []);
    poolByCategory.get(photo.category)!.push(photo);
  }

  // Track used URLs
  const usedUrls = new Set<string>();
  // Mark all non-duplicate URLs as used
  for (const r of allRecipes) {
    if (r.image_url && !duplicateUrls.has(r.image_url)) {
      usedUrls.add(r.image_url);
    }
  }

  // For each duplicate group, keep ONE recipe with its current URL, reassign the rest
  const urlRecipes = new Map<string, any[]>();
  for (const r of recipesNeedingImages) {
    if (!urlRecipes.has(r.image_url)) urlRecipes.set(r.image_url, []);
    urlRecipes.get(r.image_url)!.push(r);
  }

  const toReassign: any[] = [];
  for (const [url, recipes] of urlRecipes) {
    // Keep first recipe with this URL, reassign the rest
    usedUrls.add(url);
    for (let i = 1; i < recipes.length; i++) {
      toReassign.push(recipes[i]);
    }
  }

  console.log(`  Keeping 1 recipe per duplicate URL (${urlRecipes.size} kept)`);
  console.log(`  Reassigning: ${toReassign.length} recipes\n`);

  // Assign from pool
  let assigned = 0;
  let failed = 0;

  // Helper: get next unused photo from category
  const categoryIndex = new Map<string, number>();
  function getNextPhoto(category: string): PoolPhoto | null {
    // Try exact category first
    const catPhotos = poolByCategory.get(category) || [];
    let idx = categoryIndex.get(category) || 0;
    
    while (idx < catPhotos.length) {
      const photo = catPhotos[idx];
      idx++;
      categoryIndex.set(category, idx);
      if (!usedUrls.has(photo.url)) {
        usedUrls.add(photo.url);
        return photo;
      }
    }
    
    // Fall back to food_general
    if (category !== 'food_general') {
      return getNextPhoto('food_general');
    }
    
    // Last resort: try any category
    for (const [cat, photos] of poolByCategory) {
      let catIdx = categoryIndex.get(cat) || 0;
      while (catIdx < photos.length) {
        const photo = photos[catIdx];
        catIdx++;
        categoryIndex.set(cat, catIdx);
        if (!usedUrls.has(photo.url)) {
          usedUrls.add(photo.url);
          return photo;
        }
      }
    }
    
    return null;
  }

  for (let i = 0; i < toReassign.length; i++) {
    const recipe = toReassign[i];
    const category = categorizeRecipe(recipe.title, recipe.meal_type);
    const photo = getNextPhoto(category);

    if (photo) {
      const { error } = await supabase
        .from('recipes_core')
        .update({ image_url: photo.url })
        .eq('id', recipe.id);
      
      if (!error) {
        assigned++;
      } else {
        failed++;
      }
    } else {
      failed++;
    }

    if ((i + 1) % 500 === 0) {
      console.log(`  Progress: ${i + 1}/${toReassign.length} (${assigned} assigned, ${failed} unmatched)`);
    }
  }

  console.log(`\n  ✅ Assigned: ${assigned}`);
  console.log(`  ❌ Unmatched (pool exhausted): ${failed}`);

  // Final check
  const { data: finalRecipes } = await supabase
    .from('recipes_core')
    .select('image_url')
    .eq('core_exclude', false);
  
  const finalUrlCounts = new Map<string, number>();
  for (const r of (finalRecipes || [])) {
    if (r.image_url) finalUrlCounts.set(r.image_url, (finalUrlCounts.get(r.image_url) || 0) + 1);
  }
  let stillDuplicated = 0;
  let uniqueUrls = 0;
  for (const [, count] of finalUrlCounts) {
    if (count > 1) stillDuplicated += count;
    uniqueUrls++;
  }

  console.log(`\n═══════════════════════════════════════`);
  console.log(`  FINAL STATUS`);
  console.log(`═══════════════════════════════════════`);
  console.log(`  Total active recipes: ${finalRecipes?.length}`);
  console.log(`  Unique image URLs: ${uniqueUrls}`);
  console.log(`  Still sharing duplicates: ${stillDuplicated}`);
}

async function main() {
  let pool: PoolPhoto[];

  if (ASSIGN_ONLY && fs.existsSync(POOL_FILE)) {
    console.log('📂 Loading existing pool...');
    pool = JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8'));
    console.log(`  Loaded ${pool.length} photos\n`);
  } else {
    pool = await buildPool();
  }

  await assignImages(pool);
}

main().catch(console.error);
