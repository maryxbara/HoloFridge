/**
 * Re-Match Low-Score Recipe Images
 * 
 * Finds recipes with low-confidence image matches and re-runs the
 * dish-first Pexels search strategy to find better photos.
 *
 * Usage:
 *   npx tsx src/scripts/pexels-matcher/reMatchLowScore.ts [--dry-run] [--limit 50]
 */

import * as fs from 'fs';
import * as path from 'path';
import { env } from '../../config/env.js';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PEXELS_API_KEY = process.env.PEXELS_API_KEY || '';
const API_THROTTLE_MS = 2000; // 30 req/min safe rate
const PER_PAGE = 40;
const DATA_DIR = path.join(__dirname, 'data');
const REPORT_PATH = path.join(DATA_DIR, 'rematch_report.csv');

const FILLER_WORDS = new Set([
  'healthy', 'easy', 'quick', 'simple', 'best', 'homemade', 'meal', 'prep',
  'low', 'kcal', 'cal', 'high', 'protein', 'gluten', 'free', 'no', 'sugar',
  'added', 'fat', 'keto', 'vegan', 'vegetarian', 'paleo', 'whole30', 'clean',
  'light', 'lean', 'skinny', 'diet', 'macro', 'friendly', 'style', 'inspired',
  'classic', 'traditional', 'authentic', 'ultimate', 'perfect', 'delicious',
  'gf', 'sf', 'lf', 'hf', 'with', 'and', 'the', 'a', 'an', 'of', 'in', 'on',
  'for', 'from', 'raw', 'fresh', 'organic',
]);

const DIET_TAG_PATTERN = /\b(no sugar|sugar free|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

function stripDietTags(title: string): string {
  return title
    .replace(/\([^)]*\)/g, ' ')
    .replace(DIET_TAG_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDishFirstQuery(title: string): string {
  const clean = stripDietTags(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = clean.split(' ').filter(w => w.length > 1 && !FILLER_WORDS.has(w));
  return words.slice(0, 8).join(' ') + ' food dish';
}

let lastCallTs = 0;

async function pexelsSearch(query: string): Promise<any[]> {
  const now = Date.now();
  const wait = API_THROTTLE_MS - (now - lastCallTs);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastCallTs = Date.now();

  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${PER_PAGE}&orientation=landscape&size=large`;
  const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });
  if (res.status === 429) {
    console.log('  Rate limited, waiting 60s...');
    await new Promise(r => setTimeout(r, 60000));
    return pexelsSearch(query);
  }
  if (!res.ok) throw new Error(`Pexels ${res.status}`);
  const data: any = await res.json();
  return data.photos || [];
}

const PEOPLE_BLOCKLIST = [
  'person', 'people', 'man', 'woman', 'hands', 'hand', 'holding', 'chef',
  'cook', 'cooking', 'kitchen', 'eating', 'selfie', 'couple', 'family',
  'child', 'portrait', 'face', 'model', 'lifestyle',
];

function hasPeople(text: string): boolean {
  return PEOPLE_BLOCKLIST.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(text));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? parseInt(args[limitIdx + 1], 10) : 50;

  if (!PEXELS_API_KEY) {
    console.error('Set PEXELS_API_KEY environment variable');
    process.exit(1);
  }

  console.log(`[RE-MATCH] Finding low-confidence recipes (limit: ${limit}, dry-run: ${dryRun})...`);

  // Find recipes with pending status (bulk-assigned, not individually matched)
  // or low confidence / needs_review
  const { data: recipes, error } = await supabase
    .from('recipes_core')
    .select('id, title, image_url, image_match_status')
    .or('image_match_status.eq.pending,image_match_status.eq.needs_review,image_match_status.is.null')
    .limit(limit);

  if (error) { console.error(error); process.exit(1); }
  if (!recipes || recipes.length === 0) {
    console.log('[RE-MATCH] No low-confidence recipes found.');
    return;
  }

  console.log(`[RE-MATCH] Found ${recipes.length} recipes to re-match.`);

  // Load existing image URLs to avoid duplicates
  const { data: existingUrls } = await supabase
    .from('recipes_core')
    .select('image_url')
    .not('image_url', 'is', null);
  const usedUrls = new Set((existingUrls || []).map(r => r.image_url));
  const usedPexelsIds = new Set<number>();

  // Report header
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, 'recipe_id,title,old_url,new_url,status\n');

  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < recipes.length; i++) {
    const recipe = recipes[i];
    console.log(`[${i + 1}/${recipes.length}] ${recipe.title}`);

    const query = buildDishFirstQuery(recipe.title);
    let bestPhoto: any = null;
    let bestScore = -1;

    try {
      const photos = await pexelsSearch(query);
      for (const photo of photos) {
        if (usedPexelsIds.has(photo.id)) continue;
        const newUrl = photo.src?.large;
        if (!newUrl || usedUrls.has(newUrl)) continue;

        const altText = (photo.alt || '').toLowerCase();
        if (hasPeople(altText)) continue;

        // Score: count title word overlap in alt text
        const titleWords = stripDietTags(recipe.title).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w: string) => w.length > 2 && !FILLER_WORDS.has(w));
        const altWords = new Set(altText.split(/\s+/));
        const overlap = titleWords.filter((w: string) => altWords.has(w)).length;
        const score = overlap + (photo.width > photo.height ? 0.5 : 0);

        if (score > bestScore) {
          bestScore = score;
          bestPhoto = photo;
        }
      }
    } catch (err) {
      console.error(`  Error searching: ${err}`);
      continue;
    }

    if (bestPhoto && bestScore >= 1) {
      const newUrl = bestPhoto.src.large;
      console.log(`  Found better match (score ${bestScore}): ${bestPhoto.alt?.substring(0, 50)}`);

      if (!dryRun) {
        const { error: updateErr } = await supabase
          .from('recipes_core')
          .update({
            image_url: newUrl,
            image_confidence: bestScore >= 3 ? 'high' : 'medium',
            image_match_status: 'matched',
          })
          .eq('id', recipe.id);

        if (updateErr) {
          console.error(`  Update failed: ${updateErr.message}`);
          skipped++;
        } else {
          usedUrls.add(newUrl);
          usedPexelsIds.add(bestPhoto.id);
          updated++;
        }
      } else {
        updated++;
      }

      fs.appendFileSync(REPORT_PATH, `${recipe.id},"${recipe.title.replace(/"/g, '""')}",${recipe.image_url || ''},${newUrl},updated\n`);
    } else {
      skipped++;
      fs.appendFileSync(REPORT_PATH, `${recipe.id},"${recipe.title.replace(/"/g, '""')}",${recipe.image_url || ''},,skipped\n`);
    }
  }

  console.log(`\n[RE-MATCH] Done. Updated: ${updated}, Skipped: ${skipped}`);
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch(e => { console.error(e); process.exit(1); });
