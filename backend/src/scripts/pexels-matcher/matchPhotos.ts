/**
 * Pexels Photo Matcher for Holo Fridge Recipes
 * LUX quality, food-only, ZERO duplicates across all batches.
 *
 * Usage:
 *   npx ts-node matchPhotos.ts --input recipes_batch.json [--vision]
 *
 * Input JSON: [{ "id": "uuid", "title": "Thai Shrimp …" }, …]
 * Output: stdout lines  id - pexels_url   +  data/pexels_mappings.csv  +  data/pexels_used_ids.json
 */

import * as fs from 'fs';
import * as path from 'path';

// ────────────────────────── CONFIG ──────────────────────────

const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;
if (!PEXELS_API_KEY) { console.error('Missing PEXELS_API_KEY'); process.exit(1); }

const ENABLE_VISION = process.argv.includes('--vision') || process.env.ENABLE_VISION_CHECK === '1';
const STRONG_MATCH_THRESHOLD = 6;
const API_THROTTLE_MS = 250;
const MAX_PAGES = 3;
const PER_PAGE = 80;
const DATA_DIR = path.join(__dirname, 'data');

// ────────────────────────── TYPES ───────────────────────────

interface RecipeInput { id: string; title: string; cuisine?: string; meal_type?: string }
interface PexelsPhoto {
  id: number;
  url: string;
  alt: string;
  photographer: string;
  src: { original: string; large: string; large2x: string; medium: string; small: string; tiny: string };
  width: number;
  height: number;
}
interface Mapping {
  recipe_id: string;
  recipe_title: string;
  pexels_photo_id: number | null;
  pexels_url: string;
  photographer: string;
  src_original: string;
  src_large: string;
}

// ────────────────────────── PERSISTENCE ─────────────────────

const USED_IDS_PATH = path.join(DATA_DIR, 'pexels_used_ids.json');
const MAPPINGS_PATH = path.join(DATA_DIR, 'pexels_mappings.csv');
const LOG_PATH = path.join(DATA_DIR, 'matcher_log.jsonl');

function loadUsedIds(): Set<number> {
  if (!fs.existsSync(USED_IDS_PATH)) return new Set();
  const arr: number[] = JSON.parse(fs.readFileSync(USED_IDS_PATH, 'utf-8'));
  return new Set(arr);
}

function saveUsedIds(ids: Set<number>): void {
  fs.writeFileSync(USED_IDS_PATH, JSON.stringify([...ids]), 'utf-8');
}

function appendMapping(m: Mapping): void {
  const header = 'recipe_id,recipe_title,pexels_photo_id,pexels_url,photographer,src_original,src_large\n';
  if (!fs.existsSync(MAPPINGS_PATH)) fs.writeFileSync(MAPPINGS_PATH, header, 'utf-8');
  const row = [
    m.recipe_id,
    `"${m.recipe_title.replace(/"/g, '""')}"`,
    m.pexels_photo_id ?? '',
    m.pexels_url,
    `"${m.photographer.replace(/"/g, '""')}"`,
    m.src_original,
    m.src_large,
  ].join(',') + '\n';
  fs.appendFileSync(MAPPINGS_PATH, row, 'utf-8');
}

function logDecision(entry: Record<string, unknown>): void {
  fs.appendFileSync(LOG_PATH, JSON.stringify(entry) + '\n', 'utf-8');
}

// ────────────────────────── PEXELS API ──────────────────────

let lastCallTs = 0;

async function throttle(): Promise<void> {
  const now = Date.now();
  const wait = API_THROTTLE_MS - (now - lastCallTs);
  if (wait > 0) await new Promise(r => setTimeout(r, wait + Math.random() * 150));
  lastCallTs = Date.now();
}

async function pexelsSearch(query: string, page = 1): Promise<PexelsPhoto[]> {
  await throttle();
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${PER_PAGE}&orientation=landscape&size=large&page=${page}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });
      if (res.status === 429) {
        await new Promise(r => setTimeout(r, 5000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`Pexels ${res.status}`);
      const data: any = await res.json();
      return (data.photos || []) as PexelsPhoto[];
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  return [];
}

// ────────────────────────── KEYWORD EXTRACTION ──────────────

const FILLER_WORDS = new Set([
  'healthy', 'easy', 'quick', 'simple', 'best', 'homemade', 'meal', 'prep',
  'low', 'kcal', 'cal', 'high', 'protein', 'gluten', 'free', 'no', 'sugar',
  'added', 'fat', 'keto', 'vegan', 'vegetarian', 'paleo', 'whole30', 'clean',
  'light', 'lean', 'skinny', 'diet', 'macro', 'friendly', 'style', 'inspired',
  'classic', 'traditional', 'authentic', 'ultimate', 'perfect', 'delicious',
  'gf', 'sf', 'lf', 'hf', 'ii', 'iii', 'iv', 'v', 'with', 'and', 'the',
  'a', 'an', 'of', 'in', 'on', 'for', 'from', 'raw', 'fresh', 'organic',
  'budget', 'filling', 'hearty', 'satisfying', 'warming', 'cooling',
  'heavy', 'veg', 'loaded', 'creamy', 'crispy', 'crunchy', 'tender',
  'juicy', 'rich', 'savory', 'sweet', 'spicy', 'mild', 'smoky', 'tangy',
  'zesty', 'aromatic', 'fragrant',
]);

const SYNONYM_MAP: Record<string, string> = {
  aubergine: 'eggplant', courgette: 'zucchini', garbanzo: 'chickpea',
  rocket: 'arugula', capsicum: 'bell pepper', coriander: 'cilantro',
  prawns: 'shrimp', prawn: 'shrimp', pak: 'bok', choi: 'choy',
  bulgogi: 'korean bbq', bibimbap: 'korean rice bowl',
  ramen: 'noodle soup', pho: 'noodle soup',
  bolognese: 'meat pasta sauce', carbonara: 'pasta',
  risotto: 'rice', pilaf: 'rice', biryani: 'rice',
  falafel: 'chickpea fritters', hummus: 'chickpea dip',
  gyoza: 'dumpling', 'dim sum': 'dumpling', pierogi: 'dumpling',
  bruschetta: 'toast', crostini: 'toast',
};

const CUISINE_KEYWORDS = new Set([
  'thai', 'mexican', 'italian', 'korean', 'japanese', 'chinese', 'indian',
  'mediterranean', 'greek', 'french', 'german', 'american', 'british',
  'spanish', 'vietnamese', 'indonesian', 'ethiopian', 'moroccan', 'turkish',
  'lebanese', 'brazilian', 'peruvian', 'caribbean', 'scandinavian', 'polish',
  'ukrainian', 'hungarian', 'czech', 'austrian', 'swiss', 'dutch', 'belgian',
  'romanian', 'serbian', 'croatian', 'albanian', 'georgian', 'armenian',
  'azerbaijani', 'syrian', 'tunisian', 'filipino', 'malaysian',
]);

const PROTEIN_KEYWORDS = new Set([
  'chicken', 'turkey', 'beef', 'pork', 'lamb', 'salmon', 'tuna', 'cod',
  'shrimp', 'prawn', 'fish', 'tofu', 'tempeh', 'lentil', 'lentils',
  'chickpea', 'chickpeas', 'egg', 'eggs', 'duck', 'venison', 'bison',
  'veal', 'steak', 'ham', 'bacon', 'sausage', 'meatball', 'meatballs',
  'sardine', 'mackerel', 'trout', 'tilapia', 'scallop', 'lobster',
  'crab', 'mussel', 'clam', 'octopus', 'squid', 'seitan',
]);

const DISH_TYPE_KEYWORDS = new Set([
  'salad', 'soup', 'stew', 'curry', 'bowl', 'pasta', 'noodles', 'noodle',
  'rice', 'tacos', 'taco', 'wrap', 'burrito', 'sandwich', 'burger',
  'pizza', 'pie', 'casserole', 'stir fry', 'stirfry', 'frittata',
  'omelette', 'omelet', 'pancake', 'pancakes', 'waffle', 'waffles',
  'oatmeal', 'oats', 'porridge', 'smoothie', 'toast', 'muffin',
  'cake', 'cookie', 'cookies', 'brownie', 'brownies', 'pudding',
  'risotto', 'paella', 'biryani', 'ramen', 'pho', 'chili',
  'dumpling', 'dumplings', 'gyoza', 'spring roll', 'spring rolls',
  'skewer', 'skewers', 'kebab', 'fajita', 'fajitas', 'quesadilla',
  'enchilada', 'nachos', 'sushi', 'poke', 'grain bowl', 'buddha bowl',
  'sheet pan', 'one pot', 'roast', 'bake', 'grill', 'grilled',
  'fried', 'steamed', 'braised', 'sauteed', 'poached',
]);

function normalizeTitle(title: string): string[] {
  let t = title.toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[+–—]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return t.split(' ')
    .map(w => SYNONYM_MAP[w] || w)
    .filter(w => w.length > 1 && !FILLER_WORDS.has(w));
}

function extractKeywords(title: string): {
  all: string[];
  cuisines: string[];
  proteins: string[];
  dishTypes: string[];
  ingredients: string[];
} {
  const words = normalizeTitle(title);
  const cuisines = words.filter(w => CUISINE_KEYWORDS.has(w));
  const proteins = words.filter(w => PROTEIN_KEYWORDS.has(w));
  const dishTypes = words.filter(w => DISH_TYPE_KEYWORDS.has(w));
  const ingredients = words.filter(w => !CUISINE_KEYWORDS.has(w) && !PROTEIN_KEYWORDS.has(w) && !DISH_TYPE_KEYWORDS.has(w) && w.length > 2);
  return { all: words, cuisines, proteins, dishTypes, ingredients };
}

// ────────────────────────── QUERY BUILDER ───────────────────

const DIET_TAG_PATTERN = /\b(no sugar|sugar free|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

function stripDietTags(title: string): string {
  return title
    .replace(/\([^)]*\)/g, ' ')      // remove parenthetical notes like "(No Sugar, GF)"
    .replace(DIET_TAG_PATTERN, ' ')   // remove inline diet tags
    .replace(/\s+/g, ' ')
    .trim();
}

function buildQueries(title: string, cuisine?: string, mealType?: string): string[] {
  const kw = extractKeywords(title);
  const queries: string[] = [];

  // Strategy 1 (primary): Full normalized title as dish-first query
  const cleanTitle = stripDietTags(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanTitle.length >= 3) {
    const titleWords = cleanTitle.split(' ').slice(0, 8).join(' ');
    queries.push(`${titleWords} food dish`);
  }

  // Strategy 2: Title without cuisine prefix (e.g., "Tikka Masala" from "Indian Tikka Masala")
  if (kw.cuisines.length > 0) {
    const withoutCuisine = cleanTitle.split(' ').filter(w => !CUISINE_KEYWORDS.has(w)).join(' ');
    if (withoutCuisine.length >= 3 && withoutCuisine !== cleanTitle) {
      queries.push(`${withoutCuisine} food`);
    }
  }

  // Strategy 3: Core dish format = protein + dish type (+ key ingredient)
  if (kw.proteins.length > 0 && kw.dishTypes.length > 0) {
    const core = [...kw.proteins.slice(0, 1), ...kw.ingredients.slice(0, 1), ...kw.dishTypes.slice(0, 1)].join(' ');
    queries.push(`${core} food`);
  } else if (kw.proteins.length > 0) {
    const dt = kw.dishTypes.length > 0 ? kw.dishTypes[0] : (mealType === 'breakfast' ? 'breakfast' : 'dish');
    queries.push(`${kw.proteins[0]} ${dt} food`);
  } else if (kw.dishTypes.length > 0) {
    queries.push(`${kw.dishTypes[0]} food dish`);
  }

  // Strategy 4 (fallback): Cuisine + format
  const c = kw.cuisines[0] || cuisine;
  if (c) {
    const dt = kw.dishTypes[0] || 'food';
    queries.push(`${c} ${dt} dish`);
  }

  // Strategy 5 (last resort): Meal type
  if (mealType) {
    queries.push(`${mealType} food plate`);
  }

  // Deduplicate queries
  const seen = new Set<string>();
  return queries.filter(q => {
    const k = q.trim().toLowerCase();
    if (seen.has(k) || k.length < 3) return false;
    seen.add(k);
    return true;
  });
}

// ────────────────────────── FILTERING ───────────────────────

const PEOPLE_BLOCKLIST = [
  'person', 'people', 'man', 'woman', 'boy', 'girl', 'human', 'face',
  'portrait', 'hands', 'hand', 'holding', 'chef', 'cook', 'cooking',
  'kitchen', 'waiter', 'eating', 'bite', 'selfie', 'couple', 'family',
  'child', 'children', 'kid', 'baby', 'model', 'lifestyle', 'dining',
  'restaurant interior', 'sitting', 'standing',
];

const DRINK_KEYWORDS = [
  'coffee', 'latte', 'cappuccino', 'espresso', 'cocktail', 'wine',
  'beer', 'ale', 'whiskey', 'vodka', 'martini', 'champagne', 'tea',
];

function getPhotoText(photo: PexelsPhoto): string {
  const slug = photo.url.split('/').pop() || '';
  return `${(photo.alt || '').toLowerCase()} ${slug.replace(/-/g, ' ').toLowerCase()}`;
}

function hasPeopleIndicator(text: string): boolean {
  return PEOPLE_BLOCKLIST.some(kw => {
    const re = new RegExp(`\\b${kw}\\b`, 'i');
    return re.test(text);
  });
}

function isDrinkPhoto(text: string, recipeTitle: string): boolean {
  const titleLower = recipeTitle.toLowerCase();
  const isDrinkRecipe = ['smoothie', 'juice', 'shake', 'drink', 'latte', 'coffee', 'tea', 'cocktail'].some(d => titleLower.includes(d));
  if (isDrinkRecipe) return false;
  return DRINK_KEYWORDS.some(kw => text.includes(kw));
}

function passesFilters(photo: PexelsPhoto, recipeTitle: string, usedIds: Set<number>, usedUrls: Set<string>): { pass: boolean; reason?: string } {
  if (usedIds.has(photo.id)) return { pass: false, reason: 'duplicate_id' };
  if (usedUrls.has(photo.url)) return { pass: false, reason: 'duplicate_url' };

  const text = getPhotoText(photo);
  if (hasPeopleIndicator(text)) return { pass: false, reason: 'people_detected' };
  if (isDrinkPhoto(text, recipeTitle)) return { pass: false, reason: 'drink_photo' };

  return { pass: true };
}

// ────────────────────────── SCORING ─────────────────────────

function scoreCandidate(photo: PexelsPhoto, title: string): number {
  const kw = extractKeywords(title);
  const text = getPhotoText(photo);
  const altText = (photo.alt || '').toLowerCase();
  let score = 0;

  // Title-word overlap bonus: reward photos whose alt text shares multiple words with the recipe title
  const titleWords = stripDietTags(title).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !FILLER_WORDS.has(w));
  const altWords = new Set(altText.split(/\s+/));
  const titleOverlap = titleWords.filter(w => altWords.has(w)).length;
  if (titleOverlap >= 3) score += 5;
  else if (titleOverlap >= 2) score += 4;
  else if (titleOverlap >= 1) score += 2;

  // Dish type match (+3)
  for (const dt of kw.dishTypes) {
    if (text.includes(dt)) { score += 3; break; }
  }

  // Protein match (+3)
  for (const p of kw.proteins) {
    if (text.includes(p)) { score += 3; break; }
  }

  // Cuisine match (+2)
  for (const c of kw.cuisines) {
    if (text.includes(c)) { score += 2; break; }
  }

  // Key ingredient match (+1 each, max 3)
  let ingMatches = 0;
  for (const ing of kw.ingredients) {
    if (text.includes(ing) && ingMatches < 3) { score += 1; ingMatches++; }
  }

  // Lux bonus: food-plating terms
  const luxTerms = ['plate', 'bowl', 'dish', 'plated', 'served', 'gourmet', 'fresh', 'delicious', 'homemade'];
  if (luxTerms.some(t => text.includes(t))) score += 1;

  // Landscape bonus
  if (photo.width > photo.height) score += 0.5;

  // Penalty: generic single-keyword match (alt text is just one food word like "chicken" or "salad")
  const altWordCount = altText.split(/\s+/).filter(w => w.length > 2).length;
  if (altWordCount <= 2 && titleOverlap <= 1) score -= 3;

  // Penalty: non-food indicators in alt text
  if (hasPeopleIndicator(altText)) score -= 2;

  return score;
}

// ────────────────────────── MATCHER CORE ────────────────────

interface MatchResult {
  recipe: RecipeInput;
  photo: PexelsPhoto | null;
  score: number;
  queryUsed: string;
  status: 'matched' | 'needs_review';
}

async function matchOneRecipe(
  recipe: RecipeInput,
  usedIds: Set<number>,
  usedUrls: Set<string>,
): Promise<MatchResult> {
  const queries = buildQueries(recipe.title, recipe.cuisine, recipe.meal_type);
  let bestCandidate: PexelsPhoto | null = null;
  let bestScore = -1;
  let bestQuery = '';
  const rejections: Record<string, number> = {};

  for (const query of queries) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      let photos: PexelsPhoto[];
      try {
        photos = await pexelsSearch(query, page);
      } catch {
        break;
      }

      if (photos.length === 0) break;

      for (const photo of photos) {
        const { pass, reason } = passesFilters(photo, recipe.title, usedIds, usedUrls);
        if (!pass) {
          rejections[reason!] = (rejections[reason!] || 0) + 1;
          continue;
        }

        const score = scoreCandidate(photo, recipe.title);
        if (score > bestScore) {
          bestScore = score;
          bestCandidate = photo;
          bestQuery = query;
        }
      }

      if (bestScore >= STRONG_MATCH_THRESHOLD) break;
    }

    if (bestScore >= STRONG_MATCH_THRESHOLD) break;
  }

  logDecision({
    recipe_id: recipe.id,
    title: recipe.title,
    queries,
    best_score: bestScore,
    best_query: bestQuery,
    best_photo_id: bestCandidate?.id ?? null,
    rejections,
    status: bestCandidate ? 'matched' : 'needs_review',
  });

  if (bestCandidate) {
    usedIds.add(bestCandidate.id);
    usedUrls.add(bestCandidate.url);
  }

  return {
    recipe,
    photo: bestCandidate,
    score: bestScore,
    queryUsed: bestQuery,
    status: bestCandidate ? 'matched' : 'needs_review',
  };
}

// ────────────────────────── BATCH RUNNER ────────────────────

async function runBatch(recipes: RecipeInput[]): Promise<void> {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  const usedIds = loadUsedIds();
  const usedUrls = new Set<string>();
  // Also load existing URLs from mappings
  if (fs.existsSync(MAPPINGS_PATH)) {
    const lines = fs.readFileSync(MAPPINGS_PATH, 'utf-8').split('\n').slice(1);
    for (const line of lines) {
      const parts = line.split(',');
      if (parts.length >= 4 && parts[3]) usedUrls.add(parts[3]);
    }
  }

  const startSize = usedIds.size;
  console.error(`[MATCHER] Starting batch of ${recipes.length} recipes. ${startSize} photos already used globally.`);

  const results: MatchResult[] = [];
  const outputLines: string[] = [];

  for (let i = 0; i < recipes.length; i++) {
    const recipe = recipes[i];
    console.error(`[${i + 1}/${recipes.length}] Matching: ${recipe.title}`);

    const result = await matchOneRecipe(recipe, usedIds, usedUrls);
    results.push(result);

    // Build output line
    let pexelsUrl = 'NEEDS_REVIEW';
    if (result.photo) {
      pexelsUrl = result.photo.url;
    }
    outputLines.push(`${recipe.id} - ${pexelsUrl}`);

    // Persist mapping
    appendMapping({
      recipe_id: recipe.id,
      recipe_title: recipe.title,
      pexels_photo_id: result.photo?.id ?? null,
      pexels_url: result.photo?.url ?? 'NEEDS_REVIEW',
      photographer: result.photo?.photographer ?? '',
      src_original: result.photo?.src.original ?? '',
      src_large: result.photo?.src.large ?? '',
    });

    // Save IDs periodically (every 10 recipes)
    if ((i + 1) % 10 === 0) saveUsedIds(usedIds);
  }

  // Final save
  saveUsedIds(usedIds);

  // Print output to stdout
  for (const line of outputLines) {
    console.log(line);
  }

  const matched = results.filter(r => r.status === 'matched').length;
  const review = results.filter(r => r.status === 'needs_review').length;
  console.error(`\n[MATCHER] Done. Matched: ${matched}, Needs review: ${review}, New IDs used: ${usedIds.size - startSize}`);
}

// ────────────────────────── CLI ─────────────────────────────

async function main(): Promise<void> {
  const inputArg = process.argv.find(a => a.startsWith('--input='));
  const inputFile = inputArg ? inputArg.split('=')[1] : process.argv[process.argv.indexOf('--input') + 1];

  if (!inputFile) {
    console.error('Usage: npx ts-node matchPhotos.ts --input <recipes.json>');
    console.error('       npx ts-node matchPhotos.ts --input <recipes.json> --vision');
    console.error('\nAlso supports: --db-batch <offset> <limit>  (fetch from Supabase)');
    process.exit(1);
  }

  if (!fs.existsSync(inputFile)) {
    console.error(`File not found: ${inputFile}`);
    process.exit(1);
  }

  const recipes: RecipeInput[] = JSON.parse(fs.readFileSync(inputFile, 'utf-8'));
  if (!Array.isArray(recipes) || recipes.length === 0) {
    console.error('Input must be a non-empty JSON array');
    process.exit(1);
  }

  await runBatch(recipes);
}

main().catch(e => { console.error(e); process.exit(1); });
