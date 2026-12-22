/**
 * Image Replacement Pipeline
 *
 * For recipes marked 'replace' in the audit, searches Pexels for better matches,
 * ranks candidates with vision analysis, and updates the recipe image.
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/imageReplacementPipeline.ts                  # replace all
 *   npx tsx src/scripts/imageReplacementPipeline.ts --batch=200      # first 200
 *   npx tsx src/scripts/imageReplacementPipeline.ts --offset=200     # skip first 200
 *   npx tsx src/scripts/imageReplacementPipeline.ts --resume         # skip already-registered
 *   npx tsx src/scripts/imageReplacementPipeline.ts --dry-run        # don't update DB
 */

import * as dotenv from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';
import {
  analyzeImageWithVision,
  computeMatchScore,
  computePhash,
  buildSearchQueries,
} from '../services/imageAuditService.js';
import { isImageUsed, registerImage } from '../services/imageRegistryService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
if (!OPENAI_API_KEY) { console.error('Missing OPENAI_API_KEY'); process.exit(1); }
if (!PEXELS_API_KEY) { console.error('Missing PEXELS_API_KEY'); process.exit(1); }

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// --------------- CLI args ---------------

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const isResume = args.includes('--resume');
const batchArg = args.find(a => a.startsWith('--batch='));
const offsetArg = args.find(a => a.startsWith('--offset='));
const BATCH_SIZE = batchArg ? parseInt(batchArg.split('=')[1]) : 5023;
const OFFSET = offsetArg ? parseInt(offsetArg.split('=')[1]) : 0;

// --------------- Pexels API ---------------

const PEXELS_THROTTLE_MS = 18500; // ~3.2 req/min to stay under 200/hr
let lastPexelsCall = 0;

async function pexelsThrottle(): Promise<void> {
  const wait = PEXELS_THROTTLE_MS - (Date.now() - lastPexelsCall);
  if (wait > 0) await sleep(wait);
  lastPexelsCall = Date.now();
}

interface PexelsPhoto {
  id: number;
  url: string;
  alt: string;
  photographer: string;
  src: { large2x: string; large: string; original: string };
  width: number;
  height: number;
}

async function searchPexels(query: string, perPage: number = 20): Promise<PexelsPhoto[]> {
  await pexelsThrottle();
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${perPage}&orientation=landscape&size=large`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: PEXELS_API_KEY } });
      if (res.status === 429) {
        console.error(`  [RATE LIMIT] Waiting 60s...`);
        await sleep(60000);
        continue;
      }
      if (!res.ok) throw new Error(`Pexels ${res.status}`);
      return (((await res.json()) as any).photos || []) as PexelsPhoto[];
    } catch (e: any) {
      if (attempt === 2) throw e;
      await sleep(5000 * (attempt + 1));
    }
  }
  return [];
}

// --------------- Candidate scoring ---------------

interface ScoredCandidate {
  photo: PexelsPhoto;
  imageUrl: string;
  caption: string;
  matchScore: number;
  isFoodScore: number;
  isFood: boolean;
  hasPeople: boolean;
  hasTextWatermark: boolean;
  phash: string;
  totalScore: number;
}

const PEOPLE_BLOCKLIST = new Set([
  'person','people','man','woman','boy','girl','human','face','portrait',
  'hands','hand','holding','chef','cook','cooking','kitchen','waiter',
  'eating','selfie','couple','family','child','model','lifestyle','dining',
]);

function quickRejectByAlt(alt: string): boolean {
  const lower = alt.toLowerCase();
  for (const kw of PEOPLE_BLOCKLIST) {
    if (lower.includes(kw)) return true;
  }
  return false;
}

async function scoreCandidate(
  photo: PexelsPhoto,
  recipeTitle: string,
  recipeId: string,
): Promise<ScoredCandidate | null> {
  const imageUrl = photo.src.large2x || photo.src.large;

  // Quick reject by alt text
  if (quickRejectByAlt(photo.alt || '')) return null;

  // Check if already used in registry
  const usedBy = await isImageUsed(supabase, {
    providerAssetId: String(photo.id),
    excludeRecipeId: recipeId,
  });
  if (usedBy) return null;

  // Vision analysis
  const analysis = await analyzeImageWithVision(openai, imageUrl);

  // Hard rejects
  if (analysis.hasPeople) return null;
  if (analysis.hasTextWatermark) return null;
  if (!analysis.isFood || analysis.isFoodScore < 0.5) return null;

  // Match score
  const matchScore = computeMatchScore(analysis.caption, recipeTitle);

  // phash
  let phash = '';
  try {
    phash = await computePhash(imageUrl);
    // Check phash duplicate
    const phashUsed = await isImageUsed(supabase, { phash, excludeRecipeId: recipeId });
    if (phashUsed) return null;
  } catch {
    // Non-fatal: proceed without phash
  }

  // Combined score
  const totalScore = matchScore * 0.5 + analysis.isFoodScore * 100 * 0.3 +
    (photo.width > photo.height ? 10 : 0) * 0.2;

  return {
    photo,
    imageUrl,
    caption: analysis.caption,
    matchScore,
    isFoodScore: analysis.isFoodScore,
    isFood: analysis.isFood,
    hasPeople: analysis.hasPeople,
    hasTextWatermark: analysis.hasTextWatermark,
    phash,
    totalScore,
  };
}

// --------------- Main pipeline ---------------

async function runReplacementPipeline(): Promise<void> {
  console.log(`═══ IMAGE REPLACEMENT PIPELINE ═══`);
  console.log(`Mode: ${isDryRun ? 'DRY RUN' : 'LIVE'}\n`);

  // Get recipes marked for replacement
  const { data: auditRows, error: auditErr } = await supabase
    .from('recipe_image_audit')
    .select('recipe_id')
    .eq('decision', 'replace')
    .order('match_score', { ascending: true })
    .range(OFFSET, OFFSET + BATCH_SIZE - 1);

  if (auditErr || !auditRows) {
    console.error('Failed to fetch audit rows:', auditErr?.message);
    process.exit(1);
  }

  const recipeIds = auditRows.map(r => r.recipe_id);

  // If resuming, filter out already-registered
  let idsToProcess = recipeIds;
  if (isResume) {
    const { data: registered } = await supabase
      .from('recipe_image_registry')
      .select('recipe_id')
      .in('recipe_id', recipeIds);

    const doneSet = new Set((registered || []).map(r => r.recipe_id));
    idsToProcess = recipeIds.filter(id => !doneSet.has(id));
    console.log(`Resuming: ${doneSet.size} already done, ${idsToProcess.length} remaining.\n`);
  }

  // Fetch recipe details
  const { data: recipes, error: recErr } = await supabase
    .from('recipes_core')
    .select('id, title, cuisine, meal_type, ingredients, image_url, image_locked')
    .in('id', idsToProcess)
    .eq('core_exclude', false);

  if (recErr || !recipes) {
    console.error('Failed to fetch recipes:', recErr?.message);
    process.exit(1);
  }

  // Filter locked
  const toProcess = recipes.filter(r => !r.image_locked);
  console.log(`Recipes to process: ${toProcess.length} (${recipes.length - toProcess.length} locked)\n`);

  let replaced = 0;
  let failed = 0;
  let noCandidate = 0;

  for (let i = 0; i < toProcess.length; i++) {
    const recipe = toProcess[i];
    const queries = buildSearchQueries(recipe.title, recipe.cuisine);
    console.log(`[${i + 1}/${toProcess.length}] "${recipe.title}"`);
    console.log(`  Queries: ${queries.join(' | ')}`);

    let bestCandidate: ScoredCandidate | null = null;

    for (const query of queries) {
      try {
        const photos = await searchPexels(query, 20);
        console.log(`  "${query}" → ${photos.length} results`);

        // Score top 5 candidates per query (vision calls are expensive)
        const candidates = photos.slice(0, 5);
        for (const photo of candidates) {
          try {
            const scored = await scoreCandidate(photo, recipe.title, recipe.id);
            if (scored && scored.totalScore >= 25) {
              if (!bestCandidate || scored.totalScore > bestCandidate.totalScore) {
                bestCandidate = scored;
              }
            }
          } catch (e: any) {
            console.error(`    [SCORE ERROR] photo ${photo.id}: ${e.message}`);
          }
        }

        // If we found a great match, stop searching
        if (bestCandidate && bestCandidate.totalScore >= 50) break;
      } catch (e: any) {
        console.error(`  [SEARCH ERROR] "${query}": ${e.message}`);
      }
    }

    if (bestCandidate) {
      console.log(`  ✓ Best: score=${bestCandidate.totalScore.toFixed(1)} match=${bestCandidate.matchScore} ` +
        `food=${bestCandidate.isFoodScore.toFixed(2)} → "${bestCandidate.caption.slice(0, 60)}"`);

      if (!isDryRun) {
        // Update recipe
        const { error: updateErr } = await supabase
          .from('recipes_core')
          .update({
            image_url: bestCandidate.imageUrl,
            image_match_status: 'matched',
            updated_at: new Date().toISOString(),
          })
          .eq('id', recipe.id);

        if (updateErr) {
          console.error(`  [UPDATE ERROR]: ${updateErr.message}`);
          failed++;
          continue;
        }

        // Register in global registry
        await registerImage(supabase, {
          recipeId: recipe.id,
          imageSource: 'pexels',
          providerAssetId: String(bestCandidate.photo.id),
          imageUrl: bestCandidate.imageUrl,
          phash: bestCandidate.phash || null,
          matchScore: bestCandidate.matchScore,
          aiCaption: bestCandidate.caption,
          authorName: bestCandidate.photo.photographer,
          sourcePageUrl: bestCandidate.photo.url,
        });

        // Update audit decision
        await supabase
          .from('recipe_image_audit')
          .update({
            decision: 'keep',
            image_url: bestCandidate.imageUrl,
            ai_caption: bestCandidate.caption,
            match_score: bestCandidate.matchScore,
            is_food_score: bestCandidate.isFoodScore,
            is_food: bestCandidate.isFood,
            phash: bestCandidate.phash,
            audited_at: new Date().toISOString(),
          })
          .eq('recipe_id', recipe.id);
      }

      replaced++;
    } else {
      console.log(`  ✗ No suitable candidate found → marking for AI generation`);

      if (!isDryRun) {
        await supabase
          .from('recipe_image_audit')
          .update({ decision: 'manual_review' })
          .eq('recipe_id', recipe.id);
      }

      noCandidate++;
    }
  }

  console.log(`\n═══ PIPELINE SUMMARY ═══`);
  console.log(`  Replaced:        ${replaced}`);
  console.log(`  No candidate:    ${noCandidate} (need AI generation or manual review)`);
  console.log(`  Failed:          ${failed}`);
  console.log(`═══ DONE ═══\n`);
}

// --------------- Entry ---------------

(async () => {
  try {
    await runReplacementPipeline();
  } catch (e: any) {
    console.error('Fatal error:', e);
    process.exit(1);
  }
})();
