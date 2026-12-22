/**
 * Pool-Based Pexels Photo Matcher for Holo Fridge Recipes
 *
 * Strategy: Instead of querying per recipe (hits rate limits hard),
 * we build a large photo pool from ~300 diverse food queries,
 * then locally assign the best photo to each recipe.
 *
 * Phase 1: Build photo pool (data/photo_pool.json)  – ~300 API calls
 * Phase 2: Assign photos to recipes from pool       – zero API calls
 * Phase 3: Update DB with assigned photos            – Supabase REST
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/pexels-matcher/poolBasedMatcher.ts --phase pool
 *   npx tsx src/scripts/pexels-matcher/poolBasedMatcher.ts --phase assign
 *   npx tsx src/scripts/pexels-matcher/poolBasedMatcher.ts --phase update
 *   npx tsx src/scripts/pexels-matcher/poolBasedMatcher.ts --phase all
 */

import * as dotenv from 'dotenv';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../../.env') });

const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;
const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!PEXELS_API_KEY) { console.error('Missing PEXELS_API_KEY'); process.exit(1); }
if (!SUPABASE_URL)   { console.error('Missing SUPABASE_URL');   process.exit(1); }
if (!SUPABASE_KEY)   { console.error('Missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const DATA_DIR = join(__dirname, 'data');
const POOL_FILE = join(DATA_DIR, 'photo_pool.json');
const POOL_PROGRESS_FILE = join(DATA_DIR, 'pool_progress.json');
const ASSIGNMENTS_FILE = join(DATA_DIR, 'assignments.json');
const MAPPINGS_PATH = join(DATA_DIR, 'pexels_mappings.csv');
const LOG_PATH = join(DATA_DIR, 'matcher_log.jsonl');
const USED_IDS_PATH = join(DATA_DIR, 'pexels_used_ids.json');

function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// ══════════════════════════ TYPES ════════════════════════════

interface PexelsPhoto {
  id: number; url: string; alt: string; photographer: string;
  src: { original: string; large: string; large2x: string; medium: string; small: string; tiny: string };
  width: number; height: number;
}

interface PoolPhoto {
  id: number;
  url: string;
  alt: string;
  photographer: string;
  src_original: string;
  src_large: string;
  src_large2x: string;
  width: number;
  height: number;
  text: string; // precomputed searchable text (alt + slug)
  query: string; // which query found this photo
}

interface RecipeRow {
  id: string;
  title: string;
  cuisine: string;
  meal_type: string;
  image_url?: string | null;
}

interface Assignment {
  recipe_id: string;
  recipe_title: string;
  photo_id: number;
  photo_url: string;
  image_url: string;
  photographer: string;
  score: number;
}

// ══════════════════════════ QUERY GENERATION ═════════════════

function generatePoolQueries(): string[] {
  const proteins = [
    'chicken', 'turkey', 'beef', 'pork', 'lamb', 'salmon', 'tuna', 'cod',
    'shrimp', 'fish', 'tofu', 'lentil', 'chickpea', 'egg',
    'duck', 'steak', 'sausage', 'meatball', 'sardine', 'trout', 'scallop',
  ];

  const dishes = [
    'salad', 'soup', 'stew', 'curry', 'bowl', 'pasta', 'noodles', 'rice',
    'tacos', 'wrap', 'burger', 'pizza', 'casserole', 'frittata', 'omelette',
    'pancakes', 'oatmeal', 'porridge', 'toast', 'risotto', 'ramen', 'chili',
    'kebab', 'sushi', 'poke bowl', 'stir fry', 'skillet',
  ];

  const cuisines = [
    'thai', 'mexican', 'italian', 'korean', 'japanese', 'chinese', 'indian',
    'mediterranean', 'greek', 'french', 'german', 'spanish', 'vietnamese',
    'moroccan', 'turkish', 'lebanese', 'peruvian', 'american',
  ];

  const queries: string[] = [];

  // Protein + dish type combos (most important)
  for (const p of proteins) {
    for (const d of dishes) {
      queries.push(`${p} ${d} food`);
    }
  }

  // Cuisine + dish type
  for (const c of cuisines) {
    for (const d of dishes.slice(0, 15)) {
      queries.push(`${c} ${d} food`);
    }
  }

  // Cuisine + protein
  for (const c of cuisines) {
    for (const p of proteins.slice(0, 8)) {
      queries.push(`${c} ${p} dish`);
    }
  }

  // Generic food queries for variety
  const generic = [
    'healthy food plate', 'food plating overhead', 'gourmet dish plate',
    'breakfast plate food', 'lunch plate food', 'dinner plate food',
    'snack food plate', 'dessert plate food', 'brunch food plate',
    'vegetable bowl food', 'grain bowl food', 'protein bowl food',
    'baked food dish', 'grilled food plate', 'roasted vegetables plate',
    'avocado dish food', 'quinoa bowl food', 'sweet potato dish',
    'cauliflower dish food', 'broccoli dish food', 'spinach dish food',
    'mushroom dish food', 'tomato dish food', 'zucchini dish food',
    'mango food dish', 'berry breakfast food', 'yogurt parfait food',
    'chia pudding food', 'overnight oats food', 'smoothie bowl food',
    'stuffed peppers food', 'spring roll food', 'dumpling food plate',
    'falafel plate food', 'hummus plate food', 'bruschetta food',
    'flatbread food', 'crepe food plate', 'waffle food plate',
    'muffin food', 'energy balls food', 'protein bars food',
    'meal prep containers', 'sheet pan dinner', 'one pot meal food',
  ];
  queries.push(...generic);

  // Deduplicate
  const seen = new Set<string>();
  return queries.filter(q => {
    const k = q.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ══════════════════════════ PEXELS API ═══════════════════════

const THROTTLE_MS = 12000; // 12 seconds between calls (5/min)
let lastCallTs = 0;

async function throttle(): Promise<void> {
  const wait = THROTTLE_MS - (Date.now() - lastCallTs);
  if (wait > 0) await sleep(wait);
  lastCallTs = Date.now();
}

async function pexelsSearch(query: string, page = 1): Promise<PexelsPhoto[]> {
  await throttle();
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=80&orientation=landscape&size=large&page=${page}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });
      if (res.status === 429) {
        const waitSec = 60 * (attempt + 1);
        console.error(`  [RATE-LIMIT] 429, waiting ${waitSec}s (attempt ${attempt + 1}/5)`);
        await sleep(waitSec * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`Pexels ${res.status}`);
      return (((await res.json()) as any).photos || []) as PexelsPhoto[];
    } catch (e: any) {
      if (attempt === 4) throw e;
      await sleep(10000 * (attempt + 1));
    }
  }
  return [];
}

// ══════════════════════════ FILTERING ════════════════════════

const PEOPLE_BL = [
  'person','people','man','woman','boy','girl','human','face','portrait',
  'hands','hand','holding','chef','cook','cooking','kitchen','waiter',
  'eating','bite','selfie','couple','family','child','children','kid','baby',
  'model','lifestyle','dining','sitting','standing',
];

const DRINK_KW = [
  'coffee','latte','cappuccino','espresso','cocktail','wine','beer','ale',
  'whiskey','vodka','martini','champagne',
];

function getPhotoText(p: PexelsPhoto): string {
  const slug = p.url.split('/').pop() || '';
  return `${(p.alt || '').toLowerCase()} ${slug.replace(/-/g, ' ').toLowerCase()}`;
}

function isCleanFoodPhoto(text: string): boolean {
  for (const kw of PEOPLE_BL) {
    if (new RegExp(`\\b${kw}\\b`, 'i').test(text)) return false;
  }
  for (const kw of DRINK_KW) {
    if (new RegExp(`\\b${kw}\\b`, 'i').test(text)) return false;
  }
  return true;
}

// ══════════════════════════ PHASE 1: BUILD POOL ═════════════

async function buildPool(): Promise<void> {
  console.error('═══ PHASE 1: BUILD PHOTO POOL ═══\n');

  // Load existing pool if resuming
  let pool: PoolPhoto[] = [];
  let completedQueries = new Set<string>();

  if (fs.existsSync(POOL_FILE)) {
    pool = JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8'));
    console.error(`Loaded existing pool: ${pool.length} photos`);
  }
  if (fs.existsSync(POOL_PROGRESS_FILE)) {
    const progress = JSON.parse(fs.readFileSync(POOL_PROGRESS_FILE, 'utf-8'));
    completedQueries = new Set(progress.completedQueries || []);
    console.error(`Resuming: ${completedQueries.size} queries already done`);
  }

  const seenIds = new Set(pool.map(p => p.id));
  const allQueries = generatePoolQueries();
  const remainingQueries = allQueries.filter(q => !completedQueries.has(q));

  console.error(`Total queries: ${allQueries.length}, remaining: ${remainingQueries.length}`);
  console.error(`Target: ~15,000+ clean food photos (need 5,023 unique)\n`);

  for (let i = 0; i < remainingQueries.length; i++) {
    const query = remainingQueries[i];
    const globalIdx = completedQueries.size + 1;
    const totalQ = allQueries.length;
    process.stderr.write(`[${globalIdx}/${totalQ}] "${query}" ... `);

    let added = 0;
    try {
      const photos = await pexelsSearch(query, 1);
      for (const photo of photos) {
        if (seenIds.has(photo.id)) continue;
        const text = getPhotoText(photo);
        if (!isCleanFoodPhoto(text)) continue;

        seenIds.add(photo.id);
        pool.push({
          id: photo.id,
          url: photo.url,
          alt: photo.alt || '',
          photographer: photo.photographer,
          src_original: photo.src.original,
          src_large: photo.src.large,
          src_large2x: photo.src.large2x,
          width: photo.width,
          height: photo.height,
          text,
          query,
        });
        added++;
      }
    } catch (e: any) {
      console.error(`ERROR: ${e.message}`);
    }

    completedQueries.add(query);
    console.error(`+${added} (pool: ${pool.length})`);

    // Save every 10 queries
    if (globalIdx % 10 === 0) {
      fs.writeFileSync(POOL_FILE, JSON.stringify(pool), 'utf-8');
      fs.writeFileSync(POOL_PROGRESS_FILE, JSON.stringify({
        completedQueries: [...completedQueries],
        poolSize: pool.length,
        ts: new Date().toISOString(),
      }), 'utf-8');
      console.error(`  [Saved: ${pool.length} photos, ${completedQueries.size} queries]\n`);
    }

    // Stop early if we have enough photos (need ~5,500 to be safe)
    if (pool.length >= 8000 && globalIdx >= 200) {
      console.error(`\nPool size ${pool.length} is sufficient. Stopping early.`);
      break;
    }
  }

  // Final save
  fs.writeFileSync(POOL_FILE, JSON.stringify(pool), 'utf-8');
  fs.writeFileSync(POOL_PROGRESS_FILE, JSON.stringify({
    completedQueries: [...completedQueries],
    poolSize: pool.length,
    ts: new Date().toISOString(),
  }), 'utf-8');

  console.error(`\n═══ POOL COMPLETE: ${pool.length} photos from ${completedQueries.size} queries ═══\n`);
}

// ══════════════════════════ PHASE 2: ASSIGN PHOTOS ══════════

const FILLER = new Set([
  'healthy','easy','quick','simple','best','homemade','meal','prep','low','kcal','cal',
  'high','protein','gluten','free','no','sugar','added','fat','keto','vegan','vegetarian',
  'paleo','whole30','clean','light','lean','skinny','diet','macro','friendly','style',
  'inspired','classic','traditional','authentic','ultimate','perfect','delicious','gf','sf',
  'lf','hf','ii','iii','iv','v','with','and','the','a','an','of','in','on','for','from',
  'raw','fresh','organic','budget','filling','hearty','satisfying','warming','cooling',
  'heavy','veg','loaded','creamy','crispy','crunchy','tender','juicy','rich','savory',
  'sweet','spicy','mild','smoky','tangy','zesty','aromatic','fragrant',
]);

const SYNONYMS: Record<string, string> = {
  aubergine:'eggplant', courgette:'zucchini', garbanzo:'chickpea', rocket:'arugula',
  capsicum:'bell pepper', coriander:'cilantro', prawns:'shrimp', prawn:'shrimp',
  pak:'bok', choi:'choy',
};

const CUISINES = new Set([
  'thai','mexican','italian','korean','japanese','chinese','indian','mediterranean','greek',
  'french','german','american','british','spanish','vietnamese','indonesian','ethiopian',
  'moroccan','turkish','lebanese','brazilian','peruvian','caribbean','scandinavian','polish',
  'ukrainian','hungarian','czech','austrian','swiss','dutch','belgian','romanian','serbian',
  'croatian','albanian','georgian','armenian','filipino','malaysian',
]);

const PROTEINS = new Set([
  'chicken','turkey','beef','pork','lamb','salmon','tuna','cod','shrimp','prawn','fish',
  'tofu','tempeh','lentil','lentils','chickpea','chickpeas','egg','eggs','duck','venison',
  'bison','veal','steak','ham','bacon','sausage','meatball','meatballs','sardine','mackerel',
  'trout','tilapia','scallop','lobster','crab','mussel','clam','octopus','squid','seitan',
]);

const DISH_TYPES = new Set([
  'salad','soup','stew','curry','bowl','pasta','noodles','noodle','rice','tacos','taco',
  'wrap','burrito','sandwich','burger','pizza','pie','casserole','frittata','omelette',
  'omelet','pancake','pancakes','waffle','waffles','oatmeal','oats','porridge','smoothie',
  'toast','muffin','cake','cookie','cookies','brownie','brownies','pudding','risotto',
  'paella','biryani','ramen','pho','chili','dumpling','dumplings','gyoza','skewer','skewers',
  'kebab','fajita','fajitas','quesadilla','enchilada','nachos','sushi','poke',
]);

function extractKw(title: string) {
  const words = title.toLowerCase()
    .replace(/\([^)]*\)/g, ' ').replace(/[+–—]/g, ' ').replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ').trim().split(' ')
    .map(w => SYNONYMS[w] || w).filter(w => w.length > 1 && !FILLER.has(w));
  return {
    all: words,
    cuisines:    words.filter(w => CUISINES.has(w)),
    proteins:    words.filter(w => PROTEINS.has(w)),
    dishTypes:   words.filter(w => DISH_TYPES.has(w)),
    ingredients: words.filter(w => !CUISINES.has(w) && !PROTEINS.has(w) && !DISH_TYPES.has(w) && w.length > 2),
  };
}

const DIET_TAG_RE = /\b(no sugar|sugar free|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

function stripDietTags(title: string): string {
  return title.replace(/\([^)]*\)/g, ' ').replace(DIET_TAG_RE, ' ').replace(/\s+/g, ' ').trim();
}

function scorePhotoForRecipe(photo: PoolPhoto, title: string): number {
  const kw = extractKw(title);
  const text = photo.text;
  const altText = (photo.alt || '').toLowerCase();
  let score = 0;

  // Title-word overlap: reward photos whose alt text shares words with the recipe title
  const titleWords = stripDietTags(title).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !FILLER.has(w));
  const altWords = new Set(altText.split(/\s+/));
  const titleOverlap = titleWords.filter(w => altWords.has(w)).length;
  if (titleOverlap >= 3) score += 5;
  else if (titleOverlap >= 2) score += 4;
  else if (titleOverlap >= 1) score += 2;

  for (const dt of kw.dishTypes) { if (text.includes(dt)) { score += 3; break; } }
  for (const p of kw.proteins)   { if (text.includes(p))  { score += 3; break; } }
  for (const c of kw.cuisines)   { if (text.includes(c))  { score += 2; break; } }

  let im = 0;
  for (const ing of kw.ingredients) {
    if (text.includes(ing) && im < 3) { score += 1; im++; }
  }

  const luxTerms = ['plate','bowl','dish','plated','served','gourmet','fresh','delicious','homemade'];
  if (luxTerms.some(t => text.includes(t))) score += 1;
  if (photo.width > photo.height) score += 0.5;

  // Penalty: generic single-keyword alt text
  const altWordCount = altText.split(/\s+/).filter(w => w.length > 2).length;
  if (altWordCount <= 2 && titleOverlap <= 1) score -= 3;

  return score;
}

async function assignPhotos(): Promise<void> {
  console.error('═══ PHASE 2: ASSIGN PHOTOS TO RECIPES ═══\n');

  if (!fs.existsSync(POOL_FILE)) {
    console.error('No pool file found. Run --phase pool first.');
    process.exit(1);
  }

  const pool: PoolPhoto[] = JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8'));
  console.error(`Pool size: ${pool.length} photos`);

  // Load already-used IDs (from previous per-recipe matching)
  let usedIds = new Set<number>();
  if (fs.existsSync(USED_IDS_PATH)) {
    usedIds = new Set(JSON.parse(fs.readFileSync(USED_IDS_PATH, 'utf-8')) as number[]);
    console.error(`Already used IDs: ${usedIds.size}`);
  }

  // Fetch all recipes
  console.error('Fetching all recipes from Supabase...');
  const allRecipes: RecipeRow[] = [];
  let offset = 0;
  while (true) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/recipes_core?select=id,title,cuisine,meal_type,image_url&order=quality_score.desc,id.asc&offset=${offset}&limit=1000`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' } },
    );
    const batch = (await res.json()) as RecipeRow[];
    if (batch.length === 0) break;
    allRecipes.push(...batch);
    offset += batch.length;
  }
  console.error(`Total recipes: ${allRecipes.length}`);

  // Separate already-matched recipes
  const needsMatching = allRecipes.filter(r => !r.image_url || !r.image_url.includes('pexels.com'));
  const alreadyMatched = allRecipes.filter(r => r.image_url && r.image_url.includes('pexels.com'));
  console.error(`Already matched: ${alreadyMatched.length}, needs matching: ${needsMatching.length}`);

  // Mark already-used photos
  for (const r of alreadyMatched) {
    const m = r.image_url!.match(/pexels-photo-(\d+)/);
    if (m) usedIds.add(parseInt(m[1]));
  }

  // Filter pool to exclude already-used
  const available = pool.filter(p => !usedIds.has(p.id));
  console.error(`Available photos in pool: ${available.length}\n`);

  if (available.length < needsMatching.length) {
    console.error(`WARNING: Pool (${available.length}) < recipes needing matching (${needsMatching.length}). Some recipes will get NEEDS_REVIEW.`);
  }

  // Score all recipes against all photos (optimized with early-stop)
  const assignments: Assignment[] = [];
  const assignedPhotoIds = new Set<number>();
  let reviewCount = 0;

  // Build index of photos by keyword for faster matching
  const photoIndex = new Map<string, number[]>();
  for (let i = 0; i < available.length; i++) {
    const words = available[i].text.split(/\s+/);
    for (const w of words) {
      if (w.length > 2) {
        if (!photoIndex.has(w)) photoIndex.set(w, []);
        photoIndex.get(w)!.push(i);
      }
    }
  }

  for (let ri = 0; ri < needsMatching.length; ri++) {
    const recipe = needsMatching[ri];
    const kw = extractKw(recipe.title);
    const pct = ((ri / needsMatching.length) * 100).toFixed(1);

    // Get candidate photo indices from keyword index
    const candidateSet = new Set<number>();
    for (const w of [...kw.all, ...kw.cuisines, ...kw.proteins, ...kw.dishTypes, ...kw.ingredients]) {
      const indices = photoIndex.get(w);
      if (indices) for (const idx of indices) candidateSet.add(idx);
    }

    // Also add some random candidates for variety
    const randomCount = Math.min(200, available.length);
    for (let j = 0; j < randomCount; j++) {
      candidateSet.add(Math.floor(Math.random() * available.length));
    }

    let bestIdx = -1;
    let bestScore = -1;

    for (const idx of candidateSet) {
      const photo = available[idx];
      if (assignedPhotoIds.has(photo.id)) continue;
      const score = scorePhotoForRecipe(photo, recipe.title);
      if (score > bestScore) { bestScore = score; bestIdx = idx; }
    }

    if (bestIdx >= 0) {
      const photo = available[bestIdx];
      assignedPhotoIds.add(photo.id);
      assignments.push({
        recipe_id: recipe.id,
        recipe_title: recipe.title,
        photo_id: photo.id,
        photo_url: photo.url,
        image_url: photo.src_large2x || photo.src_large || photo.src_original,
        photographer: photo.photographer,
        score: bestScore,
      });
      if (ri % 100 === 0 || ri < 10) {
        console.error(`  [${ri + 1}/${needsMatching.length} ${pct}%] ${recipe.title.slice(0, 55).padEnd(55)} score=${bestScore.toFixed(1)}`);
      }
    } else {
      reviewCount++;
      console.error(`  [${ri + 1}/${needsMatching.length}] ${recipe.title.slice(0, 55)} NEEDS_REVIEW`);
    }
  }

  // Save assignments
  fs.writeFileSync(ASSIGNMENTS_FILE, JSON.stringify(assignments, null, 2), 'utf-8');

  // Save updated used IDs
  const allUsedIds = new Set([...usedIds, ...assignedPhotoIds]);
  fs.writeFileSync(USED_IDS_PATH, JSON.stringify([...allUsedIds]), 'utf-8');

  // Score distribution
  const scoreDist: Record<string, number> = {};
  for (const a of assignments) {
    const bucket = Math.floor(a.score).toString();
    scoreDist[bucket] = (scoreDist[bucket] || 0) + 1;
  }

  console.error(`\n═══ ASSIGNMENT COMPLETE ═══`);
  console.error(`Assigned: ${assignments.length}, Needs review: ${reviewCount}`);
  console.error(`Score distribution:`);
  for (const [score, count] of Object.entries(scoreDist).sort((a, b) => Number(b[0]) - Number(a[0]))) {
    console.error(`  Score ${score}+: ${count} recipes`);
  }
  console.error(`Saved to ${ASSIGNMENTS_FILE}\n`);
}

// ══════════════════════════ PHASE 3: UPDATE DB ══════════════

async function updateDb(): Promise<void> {
  console.error('═══ PHASE 3: UPDATE DATABASE ═══\n');

  if (!fs.existsSync(ASSIGNMENTS_FILE)) {
    console.error('No assignments file found. Run --phase assign first.');
    process.exit(1);
  }

  const assignments: Assignment[] = JSON.parse(fs.readFileSync(ASSIGNMENTS_FILE, 'utf-8'));
  console.error(`Assignments to apply: ${assignments.length}`);

  // Init mappings CSV
  if (!fs.existsSync(MAPPINGS_PATH)) {
    fs.writeFileSync(MAPPINGS_PATH, 'recipe_id,recipe_title,pexels_photo_id,pexels_url,photographer,src_original,src_large\n', 'utf-8');
  }

  let success = 0;
  let failed = 0;

  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/recipes_core?id=eq.${a.recipe_id}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ image_url: a.image_url }),
      });

      if (!res.ok) throw new Error(`${res.status}`);
      success++;

      // Append to CSV
      const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
      fs.appendFileSync(MAPPINGS_PATH, [a.recipe_id, esc(a.recipe_title), a.photo_id, a.photo_url, esc(a.photographer), a.image_url, a.image_url].join(',') + '\n', 'utf-8');

    } catch (e: any) {
      failed++;
      console.error(`  FAILED ${a.recipe_id}: ${e.message}`);
    }

    if ((i + 1) % 100 === 0) {
      console.error(`  [${i + 1}/${assignments.length}] Updated ${success}, failed ${failed}`);
    }

    // Small delay to avoid overloading Supabase
    if ((i + 1) % 50 === 0) await sleep(500);
  }

  console.error(`\n═══ DB UPDATE COMPLETE ═══`);
  console.error(`Success: ${success}, Failed: ${failed}`);
}

// ══════════════════════════ MAIN ═════════════════════════════

async function main(): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  const phase = process.argv.find(a => a === '--phase')
    ? process.argv[process.argv.indexOf('--phase') + 1]
    : 'all';

  console.error(`Phase: ${phase}\n`);

  if (phase === 'pool' || phase === 'all') {
    await buildPool();
  }
  if (phase === 'assign' || phase === 'all') {
    await assignPhotos();
  }
  if (phase === 'update' || phase === 'all') {
    await updateDb();
  }
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
