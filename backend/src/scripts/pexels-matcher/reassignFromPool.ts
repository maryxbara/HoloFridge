/**
 * Re-assign recipe images from existing photo pool using improved dish-first scoring.
 * No Pexels API calls needed - works entirely from the local pool file.
 *
 * Usage:
 *   npx tsx src/scripts/pexels-matcher/reassignFromPool.ts [--dry-run] [--limit 100]
 */

import * as dotenv from 'dotenv';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const DATA_DIR = join(__dirname, 'data');
const POOL_FILE = join(DATA_DIR, 'photo_pool.json');

interface PoolPhoto {
  id: number; url: string; alt: string; photographer: string;
  src_original: string; src_large: string; src_medium: string;
  width: number; height: number; text: string; query: string;
}

// ─── Keyword extraction (same as poolBasedMatcher) ───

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
  'bison','veal','steak','ham','bacon','sausage','meatball','sardine','mackerel',
  'trout','tilapia','scallop','lobster','crab','mussel','clam','octopus','squid','seitan',
]);

const DISH_TYPES = new Set([
  'salad','soup','stew','curry','bowl','pasta','noodles','noodle','rice','tacos','taco',
  'wrap','burrito','sandwich','burger','pizza','pie','casserole','frittata','omelette',
  'omelet','pancake','waffle','oatmeal','oats','porridge','smoothie','toast','muffin',
  'cake','cookie','brownie','pudding','risotto','paella','biryani','ramen','pho','chili',
  'dumpling','gyoza','skewer','kebab','fajita','quesadilla','enchilada','nachos','sushi','poke',
]);

const DIET_TAG_RE = /\b(no sugar|sugar free|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

function stripDietTags(title: string): string {
  return title.replace(/\([^)]*\)/g, ' ').replace(DIET_TAG_RE, ' ').replace(/\s+/g, ' ').trim();
}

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

const PEOPLE_BLOCKLIST = ['person','people','man','woman','hands','hand','holding','chef','cook','cooking','kitchen','eating','selfie','couple','family','child','portrait','face','model','lifestyle'];

function hasPeople(text: string): boolean {
  return PEOPLE_BLOCKLIST.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(text));
}

function scorePhotoForRecipe(photo: PoolPhoto, title: string): number {
  const kw = extractKw(title);
  const text = photo.text || '';
  const altText = (photo.alt || '').toLowerCase();
  let score = 0;

  // Title-word overlap in alt text (dish-first scoring)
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

  // Penalty: people in photo
  if (hasPeople(altText)) score -= 2;

  return score;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitIdx = args.indexOf('--limit');
  const batchLimit = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : 5023;

  if (!fs.existsSync(POOL_FILE)) {
    console.error(`Pool file not found: ${POOL_FILE}`);
    process.exit(1);
  }

  console.log(`Loading photo pool...`);
  const pool: PoolPhoto[] = JSON.parse(fs.readFileSync(POOL_FILE, 'utf-8'));
  console.log(`Pool: ${pool.length} photos`);

  // Fetch all recipes
  console.log(`Fetching recipes...`);
  const allRecipes: Array<{ id: string; title: string; image_url: string }> = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/recipes_core?select=id,title,image_url&order=id&offset=${offset}&limit=${pageSize}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    allRecipes.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  console.log(`Recipes: ${allRecipes.length}`);

  const recipesToProcess = allRecipes.slice(0, batchLimit);

  // Assign best photo to each recipe (no duplicates)
  const usedIds = new Set<number>();
  const assignments: Array<{ id: string; title: string; oldUrl: string; newUrl: string; score: number }> = [];
  let improved = 0;

  for (let i = 0; i < recipesToProcess.length; i++) {
    const recipe = recipesToProcess[i];
    let bestPhoto: PoolPhoto | null = null;
    let bestScore = -Infinity;

    for (const photo of pool) {
      if (usedIds.has(photo.id)) continue;
      const score = scorePhotoForRecipe(photo, recipe.title);
      if (score > bestScore) {
        bestScore = score;
        bestPhoto = photo;
      }
    }

    if (bestPhoto) {
      usedIds.add(bestPhoto.id);
      const newUrl = `https://images.pexels.com/photos/${bestPhoto.id}/pexels-photo-${bestPhoto.id}.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940`;
      if (newUrl !== recipe.image_url) {
        assignments.push({ id: recipe.id, title: recipe.title, oldUrl: recipe.image_url, newUrl, score: bestScore });
        improved++;
      }
    }

    if ((i + 1) % 500 === 0) {
      console.log(`  Scored ${i + 1}/${recipesToProcess.length} recipes (${improved} improved)...`);
    }
  }

  console.log(`\nAssignment complete: ${improved} recipes will get new images.`);

  if (dryRun) {
    console.log('[DRY RUN] No database updates.');
    // Print sample
    for (const a of assignments.slice(0, 10)) {
      console.log(`  ${a.title} (score ${a.score})`);
    }
    return;
  }

  // Update database in batches
  console.log(`Updating database...`);
  const updateBatchSize = 50;
  let updated = 0;

  for (let i = 0; i < assignments.length; i += updateBatchSize) {
    const batch = assignments.slice(i, i + updateBatchSize);
    for (const a of batch) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/recipes_core?id=eq.${a.id}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ image_url: a.newUrl, image_match_status: 'matched' }),
      });
      if (res.ok) updated++;
    }
    console.log(`  Updated ${Math.min(i + updateBatchSize, assignments.length)}/${assignments.length}...`);
  }

  console.log(`\nDone! Updated ${updated} recipe images.`);
}

main().catch(e => { console.error(e); process.exit(1); });
