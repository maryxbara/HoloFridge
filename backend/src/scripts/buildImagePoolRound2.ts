/**
 * Build Image Pool Round 2 — Additional Pexels pages
 * 
 * Extends the existing pool with:
 * 1. Pexels pages 2 & 3 of all original queries (~5000 more photos)
 * 2. Additional creative queries for common categories
 * 
 * Then assigns unique images to remaining recipes with duplicates.
 * 
 * Usage:
 *   npx tsx src/scripts/buildImagePoolRound2.ts
 *   npx tsx src/scripts/buildImagePoolRound2.ts --assign-only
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
const POOL_FILE_R2 = path.join(__dirname, '../../image_pool_r2.json');
const ASSIGN_ONLY = process.argv.includes('--assign-only');
const DELAY_MS = 20000;

interface PoolPhoto {
  id: string;
  url: string;
  category: string;
  photographer: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Pexels search ───────────────────────────────────────────────
async function searchPexels(query: string, page: number = 1): Promise<any[]> {
  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=80&page=${page}&orientation=landscape`,
      { headers: { Authorization: PEXELS_API_KEY }, signal: AbortSignal.timeout(15000) }
    );
    if (response.status === 429) {
      console.log('  ⚠️  Pexels rate limit — waiting 65s');
      await sleep(65000);
      return searchPexels(query, page);
    }
    if (!response.ok) return [];
    const data = await response.json() as any;
    return data.photos || [];
  } catch { return []; }
}

// Additional queries for Round 2
const PEXELS_QUERIES_PAGE2: Array<{ category: string; query: string }> = [
  // Repeat the same base queries but for page 2 (different results)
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
  { category: 'pasta', query: 'pasta Italian dish plate' },
  { category: 'pasta', query: 'spaghetti noodles meal bowl' },
  { category: 'rice', query: 'rice dish plated meal' },
  { category: 'rice', query: 'fried rice pilaf bowl' },
  { category: 'soup', query: 'soup bowl hot fresh' },
  { category: 'soup', query: 'stew chili bowl meal' },
  { category: 'salad', query: 'salad fresh bowl green' },
  { category: 'salad', query: 'salad bowl meal healthy' },
  { category: 'sandwich', query: 'sandwich burger fresh plate' },
  { category: 'pizza', query: 'pizza fresh hot plate' },
  { category: 'breakfast', query: 'breakfast eggs plate morning' },
  { category: 'breakfast', query: 'pancakes waffles breakfast plate' },
  { category: 'bread', query: 'bread fresh baked loaf' },
  { category: 'bread', query: 'muffins biscuits baked fresh' },
  { category: 'cake', query: 'cake dessert plated sweet' },
  { category: 'cake', query: 'chocolate cake slice plate' },
  { category: 'cake', query: 'cupcake frosted dessert' },
  { category: 'cookies', query: 'cookies baked plate fresh' },
  { category: 'cookies', query: 'brownie dessert chocolate plate' },
  { category: 'pie', query: 'pie dessert slice plate' },
  { category: 'pie', query: 'fruit pie tart dessert' },
  { category: 'chocolate', query: 'chocolate dessert dark rich' },
  { category: 'icecream', query: 'ice cream dessert bowl' },
  { category: 'pudding', query: 'pudding custard dessert plate' },
  { category: 'candy', query: 'candy sweets homemade treats' },
  { category: 'curry', query: 'curry Indian bowl rice' },
  { category: 'asian', query: 'Asian food dish plate' },
  { category: 'asian', query: 'stir fry noodles bowl' },
  { category: 'mexican', query: 'Mexican food tacos plate' },
  { category: 'mediterranean', query: 'Mediterranean food dish plate' },
  { category: 'vegetables', query: 'vegetable dish roasted plate' },
  { category: 'vegetables', query: 'vegetable casserole baked dish' },
  { category: 'beans', query: 'beans lentils dish bowl' },
  { category: 'drinks', query: 'drink beverage glass fresh' },
  { category: 'sauce', query: 'sauce condiment bowl food' },
  { category: 'fruit', query: 'fruit dessert plate fresh' },
  { category: 'fruit', query: 'fruit bowl berries sweet' },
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

// Extra creative queries to increase variety
const EXTRA_QUERIES: Array<{ category: string; query: string }> = [
  { category: 'food_general', query: 'rustic food plated wooden table' },
  { category: 'food_general', query: 'meal prep food containers' },
  { category: 'food_general', query: 'family dinner table food' },
  { category: 'food_general', query: 'food plate closeup delicious' },
  { category: 'food_general', query: 'restaurant meal dish closeup' },
  { category: 'food_general', query: 'plated dish top view food' },
  { category: 'food_general', query: 'home cooked meal dish' },
  { category: 'food_general', query: 'appetizing food plate side' },
  { category: 'food_general', query: 'warm food plate steaming' },
  { category: 'food_general', query: 'simple food dish clean' },
  { category: 'food_general', query: 'colorful food plate art' },
  { category: 'food_general', query: 'plate of food kitchen' },
  { category: 'food_general', query: 'delectable meal served plate' },
  { category: 'food_general', query: 'savory dish plated garnish' },
  { category: 'food_general', query: 'fresh ingredients cooking meal' },
  { category: 'cake', query: 'birthday cake decorated frosting' },
  { category: 'cake', query: 'layer cake dessert beautiful' },
  { category: 'cake', query: 'pastry bakery sweet dessert' },
  { category: 'cake', query: 'cream dessert sweet plate' },
  { category: 'bread', query: 'artisan bread slice butter' },
  { category: 'bread', query: 'baked goods pastry croissant' },
  { category: 'cookies', query: 'biscuits tea plate sweet' },
  { category: 'cookies', query: 'sweet treats baked goods plate' },
  { category: 'soup', query: 'creamy soup bowl spoon' },
  { category: 'soup', query: 'hot soup winter comfort food' },
  { category: 'chicken', query: 'roast chicken whole platter' },
  { category: 'chicken', query: 'chicken wings crispy fried' },
  { category: 'beef', query: 'steak dinner plated vegetables' },
  { category: 'beef', query: 'beef roast oven cooked' },
  { category: 'vegetables', query: 'grilled vegetables colorful plate' },
  { category: 'vegetables', query: 'steamed vegetables dinner plate' },
  { category: 'salad', query: 'caesar salad plate restaurant' },
  { category: 'salad', query: 'garden salad fresh herbs' },
  { category: 'pasta', query: 'creamy pasta bowl garnish' },
  { category: 'pasta', query: 'Italian food pasta sauce cheese' },
  { category: 'breakfast', query: 'brunch food avocado toast' },
  { category: 'breakfast', query: 'morning breakfast bowl granola' },
  { category: 'pie', query: 'apple pie homemade fresh' },
  { category: 'pie', query: 'savory pie quiche slice' },
  { category: 'drinks', query: 'smoothie glass colorful healthy' },
  { category: 'drinks', query: 'hot beverage cup warm' },
  { category: 'fish', query: 'grilled fish plate lemon' },
  { category: 'fish', query: 'baked fish dinner plate' },
  { category: 'shrimp', query: 'grilled shrimp plate lemon' },
  { category: 'rice', query: 'curry rice bowl Asian' },
  { category: 'rice', query: 'sushi rice Japanese food' },
  { category: 'curry', query: 'Thai curry bowl coconut' },
  { category: 'curry', query: 'spicy curry plate naan' },
  { category: 'asian', query: 'Chinese food plate dish' },
  { category: 'asian', query: 'Japanese food plate sushi sashimi' },
  { category: 'mexican', query: 'burrito bowl Mexican fresh' },
  { category: 'mexican', query: 'enchiladas plate Mexican food' },
  { category: 'mediterranean', query: 'Greek food plate salad' },
  { category: 'mediterranean', query: 'Middle Eastern food plate' },
  { category: 'pork', query: 'grilled pork chops plate' },
  { category: 'pork', query: 'pulled pork sandwich plate' },
  { category: 'sandwich', query: 'club sandwich plate fries' },
  { category: 'sandwich', query: 'gourmet burger plate restaurant' },
  { category: 'chocolate', query: 'chocolate truffle plate dessert' },
  { category: 'chocolate', query: 'hot chocolate cup warm' },
  { category: 'icecream', query: 'frozen yogurt bowl toppings' },
  { category: 'icecream', query: 'scoop ice cream cone' },
  { category: 'pudding', query: 'creme brulee dessert plate' },
  { category: 'pudding', query: 'chocolate mousse glass dessert' },
  { category: 'fruit', query: 'fruit salad bowl colorful' },
  { category: 'fruit', query: 'baked fruit dessert warm' },
  { category: 'sauce', query: 'homemade sauce jar fresh' },
  { category: 'beans', query: 'bean soup bowl warm' },
  { category: 'candy', query: 'homemade fudge plate sweet' },
];

async function buildPool(): Promise<PoolPhoto[]> {
  // Load existing pool
  let existingPool: PoolPhoto[] = [];
  if (fs.existsSync(POOL_FILE)) {
    existingPool = JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8'));
  }
  if (fs.existsSync(POOL_FILE_R2)) {
    const r2 = JSON.parse(fs.readFileSync(POOL_FILE_R2, 'utf-8'));
    existingPool.push(...r2);
  }

  const seenIds = new Set<string>(existingPool.map(p => p.id));
  const allNewPhotos: PoolPhoto[] = [];

  // Pexels page 2 of original queries
  const pexelsSearches = [
    ...PEXELS_QUERIES_PAGE2.map(q => ({ ...q, page: 2, source: 'pexels' })),
    ...PEXELS_QUERIES_PAGE2.map(q => ({ ...q, page: 3, source: 'pexels' })),
    ...EXTRA_QUERIES.map(q => ({ ...q, page: 1, source: 'pexels' })),
  ];

  const totalSearches = pexelsSearches.length;
  console.log('═══════════════════════════════════════');
  console.log('  ROUND 2: Expanding Image Pool');
  console.log(`  Existing pool: ${existingPool.length} photos`);
  console.log(`  Pexels searches: ${pexelsSearches.length}`);
  console.log(`  Total: ${totalSearches} searches`);
  console.log(`  Estimated time: ~${Math.ceil(totalSearches * DELAY_MS / 60000)} minutes`);
  console.log('═══════════════════════════════════════\n');

  let searchIdx = 0;

  // Pexels searches
  for (const sq of pexelsSearches) {
    searchIdx++;
    process.stdout.write(`  [${searchIdx}/${totalSearches}] Pexels p${sq.page} ${sq.category}: "${sq.query}" ...`);
    
    const photos = await searchPexels(sq.query, sq.page);
    let added = 0;
    for (const photo of photos) {
      const id = `pexels_${photo.id}`;
      if (seenIds.has(id) || seenIds.has(String(photo.id))) continue;
      seenIds.add(id);
      const url = photo.src?.large2x || photo.src?.large || photo.src?.original;
      if (!url) continue;
      allNewPhotos.push({ id, url, category: sq.category, photographer: photo.photographer || '' });
      added++;
    }
    console.log(` +${added} (new total: ${existingPool.length + allNewPhotos.length})`);
    await sleep(DELAY_MS);
  }

  console.log(`\n✅ Round 2 added: ${allNewPhotos.length} new photos`);
  console.log(`  Combined pool: ${existingPool.length + allNewPhotos.length}\n`);

  // Save round 2 pool
  fs.writeFileSync(POOL_FILE_R2, JSON.stringify(allNewPhotos, null, 2));
  console.log(`💾 Saved to ${POOL_FILE_R2}\n`);

  return [...existingPool, ...allNewPhotos];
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
  console.log('  PHASE 2: Assigning Remaining Images');
  console.log('═══════════════════════════════════════\n');

  // Fetch ALL active recipes with pagination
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

  // Group by URL
  const urlRecipes = new Map<string, any[]>();
  for (const r of allRecipes) {
    if (duplicateUrls.has(r.image_url)) {
      if (!urlRecipes.has(r.image_url)) urlRecipes.set(r.image_url, []);
      urlRecipes.get(r.image_url)!.push(r);
    }
  }

  // Keep first recipe per duplicate, reassign rest
  const usedUrls = new Set<string>();
  for (const r of allRecipes) {
    if (r.image_url && !duplicateUrls.has(r.image_url)) {
      usedUrls.add(r.image_url);
    }
  }

  const toReassign: any[] = [];
  for (const [url, recipes] of urlRecipes) {
    usedUrls.add(url);
    for (let i = 1; i < recipes.length; i++) {
      toReassign.push(recipes[i]);
    }
  }

  console.log(`  Duplicate URLs: ${duplicateUrls.size}`);
  console.log(`  Recipes to reassign: ${toReassign.length}`);
  console.log(`  Pool size: ${pool.length}`);
  console.log(`  Already used URLs: ${usedUrls.size}\n`);

  // Index pool by category
  const poolByCategory = new Map<string, PoolPhoto[]>();
  for (const photo of pool) {
    if (!poolByCategory.has(photo.category)) poolByCategory.set(photo.category, []);
    poolByCategory.get(photo.category)!.push(photo);
  }

  const categoryIndex = new Map<string, number>();
  function getNextPhoto(category: string): PoolPhoto | null {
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
    if (category !== 'food_general') return getNextPhoto('food_general');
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

  let assigned = 0;
  let failed = 0;

  for (let i = 0; i < toReassign.length; i++) {
    const recipe = toReassign[i];
    const category = categorizeRecipe(recipe.title, recipe.meal_type);
    const photo = getNextPhoto(category);

    if (photo) {
      const { error } = await supabase
        .from('recipes_core')
        .update({ image_url: photo.url })
        .eq('id', recipe.id);
      if (!error) assigned++;
      else failed++;
    } else {
      failed++;
    }

    if ((i + 1) % 500 === 0 || i === toReassign.length - 1) {
      console.log(`  Progress: ${i + 1}/${toReassign.length} (${assigned} assigned, ${failed} unmatched)`);
    }
  }

  console.log(`\n  ✅ Assigned: ${assigned}`);
  console.log(`  ❌ Unmatched: ${failed}`);

  // Final duplicate check (with full pagination)
  const finalRecipes: any[] = [];
  let fOffset = 0;
  while (true) {
    const { data } = await supabase
      .from('recipes_core')
      .select('id, image_url')
      .eq('core_exclude', false)
      .range(fOffset, fOffset + 999);
    if (!data || data.length === 0) break;
    finalRecipes.push(...data);
    fOffset += 1000;
  }

  const finalUrlCounts = new Map<string, number>();
  for (const r of finalRecipes) {
    if (r.image_url) finalUrlCounts.set(r.image_url, (finalUrlCounts.get(r.image_url) || 0) + 1);
  }
  let stillDuplicated = 0;
  for (const [, count] of finalUrlCounts) {
    if (count > 1) stillDuplicated += count;
  }

  console.log(`\n═══════════════════════════════════════`);
  console.log(`  FINAL STATUS`);
  console.log(`═══════════════════════════════════════`);
  console.log(`  Total active recipes: ${finalRecipes.length}`);
  console.log(`  Unique image URLs: ${finalUrlCounts.size}`);
  console.log(`  Recipes still sharing duplicates: ${stillDuplicated}`);
}

async function main() {
  let pool: PoolPhoto[];

  if (ASSIGN_ONLY) {
    pool = [];
    if (fs.existsSync(POOL_FILE)) {
      pool.push(...JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8')));
    }
    if (fs.existsSync(POOL_FILE_R2)) {
      pool.push(...JSON.parse(fs.readFileSync(POOL_FILE_R2, 'utf-8')));
    }
    console.log(`📂 Loaded pool: ${pool.length} photos\n`);
  } else {
    pool = await buildPool();
  }

  await assignImages(pool);
}

main().catch(console.error);
