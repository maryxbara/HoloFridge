/**
 * Pexels Photo Matcher – Batch Runner for ALL Holo Fridge recipes.
 *
 * Fetches recipes from Supabase, finds the best Pexels photo for each,
 * updates `image_url` in `recipes_core`, and persists dedupe state + mappings.
 *
 * Resumable: tracks offset in data/batch_progress.json.
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/pexels-matcher/runAllBatches.ts
 *   npx tsx src/scripts/pexels-matcher/runAllBatches.ts --start 0
 *   npx tsx src/scripts/pexels-matcher/runAllBatches.ts --dry-run
 */

import * as dotenv from 'dotenv';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: resolve(__dirname, '../../../.env') });

// ══════════════════════════ CONFIG ═══════════════════════════

const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;
const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!PEXELS_API_KEY) { console.error('Missing PEXELS_API_KEY'); process.exit(1); }
if (!SUPABASE_URL)   { console.error('Missing SUPABASE_URL');   process.exit(1); }
if (!SUPABASE_KEY)   { console.error('Missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const BATCH_SIZE = 50;
const STRONG_THRESHOLD = 5;
const GOOD_ENOUGH_THRESHOLD = 3;
const PER_PAGE = 80;
const MAX_PAGES = 2;
let API_THROTTLE_MS = 5000;
const DATA_DIR = join(__dirname, 'data');

// ══════════════════════════ TYPES ════════════════════════════

interface RecipeRow { id: string; title: string; cuisine: string; meal_type: string }
interface PexelsPhoto {
  id: number; url: string; alt: string; photographer: string;
  src: { original: string; large: string; large2x: string; medium: string; small: string; tiny: string };
  width: number; height: number;
}

// ══════════════════════════ PERSISTENCE ══════════════════════

const USED_IDS_PATH = join(DATA_DIR, 'pexels_used_ids.json');
const MAPPINGS_PATH = join(DATA_DIR, 'pexels_mappings.csv');
const LOG_PATH      = join(DATA_DIR, 'matcher_log.jsonl');
const PROGRESS_PATH = join(DATA_DIR, 'batch_progress.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadUsedIds(): Set<number> {
  if (!fs.existsSync(USED_IDS_PATH)) return new Set();
  return new Set(JSON.parse(fs.readFileSync(USED_IDS_PATH, 'utf-8')) as number[]);
}

function saveUsedIds(ids: Set<number>): void {
  fs.writeFileSync(USED_IDS_PATH, JSON.stringify([...ids]), 'utf-8');
}

function loadProgress(): number {
  if (!fs.existsSync(PROGRESS_PATH)) return 0;
  try { return JSON.parse(fs.readFileSync(PROGRESS_PATH, 'utf-8')).offset || 0; } catch { return 0; }
}

function saveProgress(offset: number, total: number): void {
  fs.writeFileSync(PROGRESS_PATH, JSON.stringify({ offset, total, ts: new Date().toISOString() }), 'utf-8');
}

function initMappingsCsv(): void {
  if (!fs.existsSync(MAPPINGS_PATH)) {
    fs.writeFileSync(MAPPINGS_PATH, 'recipe_id,recipe_title,pexels_photo_id,pexels_url,photographer,src_original,src_large\n', 'utf-8');
  }
}

function appendMapping(m: { recipe_id: string; recipe_title: string; pexels_photo_id: number | null; pexels_url: string; photographer: string; src_original: string; src_large: string }): void {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const row = [m.recipe_id, esc(m.recipe_title), m.pexels_photo_id ?? '', m.pexels_url, esc(m.photographer), m.src_original, m.src_large].join(',');
  fs.appendFileSync(MAPPINGS_PATH, row + '\n', 'utf-8');
}

function logEntry(obj: Record<string, unknown>): void {
  fs.appendFileSync(LOG_PATH, JSON.stringify(obj) + '\n', 'utf-8');
}

// ══════════════════════════ SUPABASE ═════════════════════════

const sbHeaders = (): Record<string, string> => ({
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  'Content-Type': 'application/json',
});

async function getRecipeCount(): Promise<number> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/recipes_core?select=id&limit=1`, {
    headers: { ...sbHeaders(), Prefer: 'count=exact' },
  });
  const range = res.headers.get('content-range') || '';
  return parseInt(range.split('/')[1] || '0', 10);
}

async function getRecipeBatch(offset: number, limit: number): Promise<RecipeRow[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/recipes_core?select=id,title,cuisine,meal_type,image_url&order=quality_score.desc,id.asc&offset=${offset}&limit=${limit}`,
    { headers: sbHeaders() },
  );
  if (!res.ok) throw new Error(`Supabase GET ${res.status}: ${await res.text()}`);
  return (await res.json()) as RecipeRow[];
}

interface RecipeRowFull extends RecipeRow { image_url?: string | null }

async function updateRecipeImage(id: string, imageUrl: string): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/recipes_core?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...sbHeaders(), Prefer: 'return=minimal' },
    body: JSON.stringify({ image_url: imageUrl }),
  });
  if (!res.ok) throw new Error(`Supabase PATCH ${res.status}`);
}

// ══════════════════════════ PEXELS API ═══════════════════════

let lastPexelsCall = 0;
function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

async function throttle(): Promise<void> {
  const wait = API_THROTTLE_MS - (Date.now() - lastPexelsCall);
  if (wait > 0) await sleep(wait + Math.random() * 150);
  lastPexelsCall = Date.now();
}

async function pexelsSearch(query: string, page = 1): Promise<PexelsPhoto[]> {
  await throttle();
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${PER_PAGE}&orientation=landscape&size=large&page=${page}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });
      if (res.status === 429) {
        // Adaptive: increase base throttle when hitting limits
        API_THROTTLE_MS = Math.min(API_THROTTLE_MS + 1000, 15000);
        const waitSec = 30 + 15 * attempt;
        console.error(`[RATE-LIMIT] 429, waiting ${waitSec}s (throttle now ${API_THROTTLE_MS}ms)`);
        await sleep(waitSec * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`Pexels ${res.status}`);
      // On success, slowly reduce throttle (but not below 5s)
      if (API_THROTTLE_MS > 5000) API_THROTTLE_MS = Math.max(5000, API_THROTTLE_MS - 200);
      const data: any = await res.json();
      return (data.photos || []) as PexelsPhoto[];
    } catch (e: any) {
      if (attempt === 4) throw e;
      await sleep(5000 * (attempt + 1));
    }
  }
  return [];
}

// ══════════════════════════ KEYWORD ENGINE ═══════════════════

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
  'croatian','albanian','georgian','armenian','azerbaijani','syrian','tunisian','filipino','malaysian',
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

function normalizeTitle(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[+–—]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(w => SYNONYMS[w] || w)
    .filter(w => w.length > 1 && !FILLER.has(w));
}

function extractKw(title: string) {
  const words = normalizeTitle(title);
  return {
    all: words,
    cuisines:    words.filter(w => CUISINES.has(w)),
    proteins:    words.filter(w => PROTEINS.has(w)),
    dishTypes:   words.filter(w => DISH_TYPES.has(w)),
    ingredients: words.filter(w => !CUISINES.has(w) && !PROTEINS.has(w) && !DISH_TYPES.has(w) && w.length > 2),
  };
}

function buildQueries(title: string, cuisine?: string, mealType?: string): string[] {
  const kw = extractKw(title);
  const qs: string[] = [];

  if (kw.all.length > 0)
    qs.push(kw.all.slice(0, 6).join(' '));

  if (kw.cuisines.length && (kw.proteins.length || kw.dishTypes.length))
    qs.push([...kw.cuisines.slice(0, 1), ...kw.proteins.slice(0, 1), ...kw.dishTypes.slice(0, 1)].join(' '));

  if (kw.proteins.length && kw.dishTypes.length)
    qs.push([...kw.proteins.slice(0, 1), ...kw.ingredients.slice(0, 1), ...kw.dishTypes.slice(0, 1)].join(' '));

  if (kw.proteins.length) {
    const dt = kw.dishTypes[0] || (mealType === 'breakfast' ? 'breakfast' : 'dish');
    qs.push(`${kw.proteins[0]} ${dt} food`);
  }

  if (kw.dishTypes.length)
    qs.push(`${kw.dishTypes[0]} food`);

  const c = kw.cuisines[0] || cuisine;
  if (c) qs.push(`${c} food dish`);

  if (mealType) qs.push(`${mealType} food plate`);

  const seen = new Set<string>();
  return qs.filter(q => {
    const k = q.trim().toLowerCase();
    if (seen.has(k) || k.length < 3) return false;
    seen.add(k);
    return true;
  });
}

// ══════════════════════════ FILTERING + SCORING ══════════════

const PEOPLE_BL = [
  'person','people','man','woman','boy','girl','human','face','portrait',
  'hands','hand','holding','chef','cook','cooking','kitchen','waiter',
  'eating','bite','selfie','couple','family','child','children','kid','baby',
  'model','lifestyle','dining','sitting','standing',
];

const DRINK_KW = [
  'coffee','latte','cappuccino','espresso','cocktail','wine','beer','ale',
  'whiskey','vodka','martini','champagne','tea',
];

function getPhotoText(p: PexelsPhoto): string {
  const slug = p.url.split('/').pop() || '';
  return `${(p.alt || '').toLowerCase()} ${slug.replace(/-/g, ' ').toLowerCase()}`;
}

function passesFilters(
  photo: PexelsPhoto,
  title: string,
  usedIds: Set<number>,
  usedUrls: Set<string>,
): { ok: boolean; reason?: string } {
  if (usedIds.has(photo.id))  return { ok: false, reason: 'dup_id' };
  if (usedUrls.has(photo.url)) return { ok: false, reason: 'dup_url' };

  const text = getPhotoText(photo);

  for (const kw of PEOPLE_BL) {
    if (new RegExp(`\\b${kw}\\b`, 'i').test(text))
      return { ok: false, reason: `people:${kw}` };
  }

  const titleLower = title.toLowerCase();
  const isDrinkRecipe = ['smoothie','juice','shake','drink','latte','coffee','tea','cocktail']
    .some(d => titleLower.includes(d));
  if (!isDrinkRecipe && DRINK_KW.some(kw => text.includes(kw)))
    return { ok: false, reason: 'drink' };

  return { ok: true };
}

function scoreCandidate(photo: PexelsPhoto, title: string): number {
  const kw = extractKw(title);
  const text = getPhotoText(photo);
  let score = 0;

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

  return score;
}

// ══════════════════════════ MATCH ONE RECIPE ═════════════════

async function matchOne(
  recipe: RecipeRow,
  usedIds: Set<number>,
  usedUrls: Set<string>,
): Promise<{ photo: PexelsPhoto | null; score: number; query: string; apiCalls: number }> {
  const queries = buildQueries(recipe.title, recipe.cuisine, recipe.meal_type);

  let best: PexelsPhoto | null = null;
  let bestScore = -1;
  let bestQuery = '';
  let apiCalls = 0;
  const rejections: Record<string, number> = {};

  for (const query of queries) {
    // Only search page 1 first. If strong match, accept immediately.
    let photos: PexelsPhoto[];
    try { photos = await pexelsSearch(query, 1); apiCalls++; } catch { continue; }
    if (photos.length === 0) continue;

    for (const photo of photos) {
      const { ok, reason } = passesFilters(photo, recipe.title, usedIds, usedUrls);
      if (!ok) { rejections[reason!] = (rejections[reason!] || 0) + 1; continue; }

      const score = scoreCandidate(photo, recipe.title);
      if (score > bestScore) { bestScore = score; best = photo; bestQuery = query; }
    }

    // Strong match -> stop immediately
    if (bestScore >= STRONG_THRESHOLD) break;

    // If we have a good-enough match and already tried 2+ queries, accept it
    if (bestScore >= GOOD_ENOUGH_THRESHOLD && apiCalls >= 2) break;

    // Only search page 2 if no candidate yet from this query
    if (bestScore < GOOD_ENOUGH_THRESHOLD) {
      try { photos = await pexelsSearch(query, 2); apiCalls++; } catch { continue; }
      for (const photo of photos) {
        const { ok, reason } = passesFilters(photo, recipe.title, usedIds, usedUrls);
        if (!ok) { rejections[reason!] = (rejections[reason!] || 0) + 1; continue; }
        const score = scoreCandidate(photo, recipe.title);
        if (score > bestScore) { bestScore = score; best = photo; bestQuery = query; }
      }
      if (bestScore >= STRONG_THRESHOLD) break;
    }
  }

  logEntry({
    recipe_id: recipe.id,
    title: recipe.title,
    queries,
    best_score: bestScore,
    best_query: bestQuery,
    photo_id: best?.id ?? null,
    api_calls: apiCalls,
    rejections,
    status: best ? 'matched' : 'needs_review',
  });

  if (best) {
    usedIds.add(best.id);
    usedUrls.add(best.url);
  }

  return { photo: best, score: bestScore, query: bestQuery, apiCalls };
}

// ══════════════════════════ MAIN LOOP ════════════════════════

async function main(): Promise<void> {
  ensureDataDir();
  initMappingsCsv();

  const dryRun = process.argv.includes('--dry-run');
  const startIdx = process.argv.indexOf('--start');
  let offset = startIdx >= 0 ? parseInt(process.argv[startIdx + 1], 10) : loadProgress();

  const total = await getRecipeCount();
  const usedIds = loadUsedIds();
  const usedUrls = new Set<string>();

  console.error(`\n╔══════════════════════════════════════════════════════╗`);
  console.error(`║  PEXELS PHOTO MATCHER – Holo Fridge                 ║`);
  console.error(`║  Recipes: ${String(total).padEnd(6)} | Already matched: ${String(usedIds.size).padEnd(6)} ║`);
  console.error(`║  Starting offset: ${String(offset).padEnd(6)}| Dry-run: ${String(dryRun).padEnd(13)}  ║`);
  console.error(`╚══════════════════════════════════════════════════════╝\n`);

  let totalMatched = 0;
  let totalReview = 0;
  let totalApiCalls = 0;

  while (offset < total) {
    const batchNum = Math.floor(offset / BATCH_SIZE) + 1;
    const batchTotal = Math.ceil(total / BATCH_SIZE);

    const recipes: RecipeRowFull[] = await getRecipeBatch(offset, BATCH_SIZE);
    if (recipes.length === 0) break;

    console.error(`--- Batch ${batchNum}/${batchTotal} (offset ${offset}) ---`);

    for (let i = 0; i < recipes.length; i++) {
      const recipe = recipes[i];
      const globalIdx = offset + i + 1;
      const pct = ((globalIdx / total) * 100).toFixed(1);

      // Skip already-matched recipes
      if (recipe.image_url && recipe.image_url.includes('pexels.com')) {
        console.error(`  [${globalIdx}/${total} ${pct}%] ${recipe.title.slice(0, 55).padEnd(55)} SKIP (already matched)`);
        totalMatched++;
        continue;
      }

      process.stderr.write(`  [${globalIdx}/${total} ${pct}%] ${recipe.title.slice(0, 55).padEnd(55)} `);

      const { photo, score, apiCalls } = await matchOne(recipe, usedIds, usedUrls);
      totalApiCalls += apiCalls;

      if (photo) {
        totalMatched++;
        const imageUrl = photo.src.large2x || photo.src.large || photo.src.original;

        if (!dryRun) {
          try { await updateRecipeImage(recipe.id, imageUrl); } catch (e: any) {
            console.error(`\n    DB update failed for ${recipe.id}: ${e.message}`);
          }
        }

        appendMapping({
          recipe_id: recipe.id,
          recipe_title: recipe.title,
          pexels_photo_id: photo.id,
          pexels_url: photo.url,
          photographer: photo.photographer,
          src_original: photo.src.original,
          src_large: photo.src.large,
        });

        console.error(`OK ${score.toFixed(1)}`);
      } else {
        totalReview++;
        appendMapping({
          recipe_id: recipe.id,
          recipe_title: recipe.title,
          pexels_photo_id: null,
          pexels_url: 'NEEDS_REVIEW',
          photographer: '',
          src_original: '',
          src_large: '',
        });
        console.error(`NEEDS_REVIEW`);
      }
    }

    offset += recipes.length;
    saveProgress(offset, total);
    saveUsedIds(usedIds);
    console.error(`  -> Saved at offset ${offset}. Photos: ${usedIds.size} | API calls: ${totalApiCalls}\n`);
  }

  console.error(`\n╔══════════════════════════════════════════════════════╗`);
  console.error(`║  COMPLETE                                           ║`);
  console.error(`║  Matched: ${String(totalMatched).padEnd(6)} | Needs review: ${String(totalReview).padEnd(6)}    ║`);
  console.error(`║  Total unique photos: ${String(usedIds.size).padEnd(30)} ║`);
  console.error(`╚══════════════════════════════════════════════════════╝`);
}

main().catch(e => { console.error('FATAL:', e); process.exit(1); });
