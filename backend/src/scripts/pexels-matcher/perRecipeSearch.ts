/**
 * Per-Recipe Pexels Search
 * Searches Pexels API using the full dish title for each recipe.
 * Respects 200 req/hour rate limit (18s between calls).
 *
 * Usage:
 *   npx tsx src/scripts/pexels-matcher/perRecipeSearch.ts [--batch-size 200] [--offset 0]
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
const PROGRESS_FILE = join(DATA_DIR, 'per_recipe_progress.json');
const THROTTLE_MS = 18500; // ~195 req/hour (safe under 200 limit)

// ─── Helpers ───

const FILLER = new Set([
  'healthy','easy','quick','simple','best','homemade','meal','prep','low','kcal','cal',
  'high','protein','gluten','free','no','sugar','added','fat','keto','vegan','vegetarian',
  'paleo','whole30','clean','light','lean','skinny','diet','macro','friendly','style',
  'inspired','classic','traditional','authentic','ultimate','perfect','delicious','gf','sf',
  'lf','hf','with','and','the','a','an','of','in','on','for','from','raw','fresh','organic',
]);

const DIET_TAG_RE = /\b(no sugar|sugar free|no added sugar|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

function buildSearchQuery(title: string): string {
  const clean = title
    .replace(/\([^)]*\)/g, ' ')   // strip parenthetical diet tags
    .replace(DIET_TAG_RE, ' ')     // strip inline diet tags
    .replace(/[+–—"]/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Keep first 6 meaningful words
  const words = clean.split(' ').filter(w => w.length > 1 && !FILLER.has(w.toLowerCase()));
  return words.slice(0, 6).join(' ') + ' food';
}

const PEOPLE_BLOCK = /\b(person|people|man|woman|hands|hand|holding|chef|cook|cooking|kitchen|eating|selfie|couple|family|child|portrait|face|model|lifestyle|restaurant|dining|sitting|standing)\b/i;

function scorePhoto(photo: any, title: string): number {
  const alt = (photo.alt || '').toLowerCase();
  const titleWords = title
    .replace(/\([^)]*\)/g, ' ').replace(DIET_TAG_RE, ' ')
    .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter(w => w.length > 2 && !FILLER.has(w));

  const altWords = new Set(alt.split(/\s+/));
  const overlap = titleWords.filter(w => altWords.has(w)).length;

  let score = overlap * 2;
  if (photo.width > photo.height) score += 0.5;
  if (PEOPLE_BLOCK.test(alt)) score -= 5;

  // Bonus for food-related alt text
  if (/\b(food|dish|plate|bowl|meal|served|cooked|recipe)\b/i.test(alt)) score += 1;

  return score;
}

let lastCallTs = 0;

async function pexelsSearch(query: string): Promise<any[]> {
  const wait = THROTTLE_MS - (Date.now() - lastCallTs);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastCallTs = Date.now();

  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=30&orientation=landscape&size=large`;
  const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });

  if (res.status === 429) {
    console.log('  Rate limited — waiting 65s...');
    await new Promise(r => setTimeout(r, 65000));
    return pexelsSearch(query);
  }
  if (!res.ok) throw new Error(`Pexels ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  return data.photos || [];
}

async function supaFetch(path: string, init?: RequestInit) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
      ...(init?.headers || {}),
    },
  });
}

// ─── Main ───

async function main() {
  const args = process.argv.slice(2);
  const batchSizeIdx = args.indexOf('--batch-size');
  const batchSize = batchSizeIdx >= 0 ? parseInt(args[batchSizeIdx + 1], 10) : 200;
  const offsetIdx = args.indexOf('--offset');
  const startOffset = offsetIdx >= 0 ? parseInt(args[offsetIdx + 1], 10) : 0;

  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  // Load progress
  let processedIds = new Set<string>();
  if (fs.existsSync(PROGRESS_FILE)) {
    const saved = JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
    processedIds = new Set(saved.processedIds || []);
    console.log(`Resuming: ${processedIds.size} recipes already processed.`);
  }

  // Load all used image URLs to prevent duplicates
  console.log('Loading existing image URLs...');
  const usedUrls = new Set<string>();
  const usedPexelsIds = new Set<number>();
  let urlOffset = 0;
  while (true) {
    const res = await supaFetch(`recipes_core?select=image_url&offset=${urlOffset}&limit=1000`);
    const batch = (await res.json()) as any[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    batch.forEach(r => { if (r.image_url) usedUrls.add(r.image_url); });
    if (batch.length < 1000) break;
    urlOffset += 1000;
  }
  console.log(`Tracking ${usedUrls.size} existing URLs.`);

  // Fetch recipes to process
  console.log(`Fetching recipes (offset=${startOffset}, limit=${batchSize})...`);
  const res = await supaFetch(`recipes_core?select=id,title,image_url&order=id&offset=${startOffset}&limit=${batchSize}`);
  const recipes = (await res.json()) as any[];
  console.log(`Got ${recipes.length} recipes to process.\n`);

  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const startTime = Date.now();

  for (let i = 0; i < recipes.length; i++) {
    const recipe = recipes[i];

    if (processedIds.has(recipe.id)) {
      skipped++;
      continue;
    }

    const query = buildSearchQuery(recipe.title);
    const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    const eta = i > 0 ? (((Date.now() - startTime) / i) * (recipes.length - i) / 1000 / 60).toFixed(0) : '?';
    console.log(`[${i + 1}/${recipes.length}] (${elapsed}m, ETA ${eta}m) "${recipe.title}" → query: "${query}"`);

    try {
      const photos = await pexelsSearch(query);

      let bestPhoto: any = null;
      let bestScore = -Infinity;

      for (const photo of photos) {
        if (usedPexelsIds.has(photo.id)) continue;
        const imgUrl = photo.src?.large;
        if (!imgUrl || usedUrls.has(imgUrl)) continue;
        if (PEOPLE_BLOCK.test((photo.alt || '').toLowerCase())) continue;

        const score = scorePhoto(photo, recipe.title);
        if (score > bestScore) {
          bestScore = score;
          bestPhoto = photo;
        }
      }

      if (bestPhoto && bestScore >= 1) {
        const newUrl = bestPhoto.src.large;
        const updateRes = await supaFetch(`recipes_core?id=eq.${recipe.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ image_url: newUrl, image_match_status: 'matched' }),
        });

        if (updateRes.ok) {
          usedUrls.add(newUrl);
          usedPexelsIds.add(bestPhoto.id);
          updated++;
          console.log(`  ✓ Updated (score ${bestScore}): "${(bestPhoto.alt || '').substring(0, 60)}"`);
        } else {
          failed++;
          console.log(`  ✗ DB update failed: ${updateRes.status}`);
        }
      } else {
        skipped++;
        console.log(`  – No good match (best score: ${bestScore})`);
      }
    } catch (err: any) {
      failed++;
      console.log(`  ✗ Error: ${err.message}`);
    }

    processedIds.add(recipe.id);

    // Save progress every 10 recipes
    if ((i + 1) % 10 === 0) {
      fs.writeFileSync(PROGRESS_FILE, JSON.stringify({
        processedIds: [...processedIds],
        updated, skipped, failed,
        lastOffset: startOffset + i,
        ts: new Date().toISOString(),
      }));
    }
  }

  // Final save
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify({
    processedIds: [...processedIds],
    updated, skipped, failed,
    lastOffset: startOffset + recipes.length,
    ts: new Date().toISOString(),
  }));

  console.log(`\n═══ DONE ═══`);
  console.log(`Updated: ${updated}, Skipped: ${skipped}, Failed: ${failed}`);
  console.log(`Total time: ${((Date.now() - startTime) / 1000 / 60).toFixed(1)} minutes`);
  console.log(`\nTo continue with next batch: --offset ${startOffset + recipes.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
