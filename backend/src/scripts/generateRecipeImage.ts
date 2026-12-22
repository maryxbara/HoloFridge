/**
 * Generate Recipe Image (AI Fallback)
 *
 * For recipes that failed Pexels matching, generates a food photo using
 * DALL-E 3 (OpenAI). Each generated image is QA'd with vision analysis
 * before acceptance. (xAI Grok was removed 12 Oct 2026.)
 *
 * Usage (from backend/):
 *   npx tsx src/scripts/generateRecipeImage.ts                  # process all manual_review
 *   npx tsx src/scripts/generateRecipeImage.ts --batch=50       # first 50
 *   npx tsx src/scripts/generateRecipeImage.ts --recipe-id=UUID # single recipe
 *   npx tsx src/scripts/generateRecipeImage.ts --dry-run        # no DB writes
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
  buildGenerationPrompt,
} from '../services/imageAuditService.js';
import { isImageUsed, registerImage } from '../services/imageRegistryService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: resolve(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;

if (!SUPABASE_URL || !SUPABASE_KEY) { console.error('Missing Supabase credentials'); process.exit(1); }
if (!OPENAI_API_KEY) { console.error('Need OPENAI_API_KEY'); process.exit(1); }

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// --------------- CLI args ---------------

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const batchArg = args.find(a => a.startsWith('--batch='));
const recipeIdArg = args.find(a => a.startsWith('--recipe-id='));
const BATCH_SIZE = batchArg ? parseInt(batchArg.split('=')[1]) : 500;
const SINGLE_RECIPE_ID = recipeIdArg ? recipeIdArg.split('=')[1] : null;
const MAX_RETRIES = 3;

// --------------- DALL-E 3 generation ---------------

async function generateWithDallE(prompt: string): Promise<string | null> {
  if (!OPENAI_API_KEY) return null;

  try {
    const resp = await openai.images.generate({
      model: 'dall-e-3',
      prompt,
      n: 1,
      size: '1024x1024',
      quality: 'standard',
      style: 'natural',
    });

    return resp.data?.[0]?.url || null;
  } catch (e: any) {
    console.error(`  [DALLE ERROR] ${e.message}`);
    return null;
  }
}

// --------------- Upload to Supabase Storage ---------------

async function uploadToStorage(imageUrl: string, recipeId: string): Promise<string | null> {
  try {
    const resp = await fetch(imageUrl);
    if (!resp.ok) return null;
    const buffer = Buffer.from(await resp.arrayBuffer());

    const filePath = `recipe-images/${recipeId}.webp`;

    // Convert to webp
    const sharp = (await import('sharp')).default;
    const webpBuffer = await sharp(buffer)
      .resize(1200, 900, { fit: 'cover' })
      .webp({ quality: 85 })
      .toBuffer();

    const { error } = await supabase.storage
      .from('recipe-images')
      .upload(filePath, webpBuffer, {
        contentType: 'image/webp',
        upsert: true,
      });

    if (error) {
      console.error(`  [STORAGE ERROR] ${error.message}`);
      // Fallback: use the original URL directly
      return imageUrl;
    }

    const { data: publicUrl } = supabase.storage
      .from('recipe-images')
      .getPublicUrl(filePath);

    return publicUrl.publicUrl || imageUrl;
  } catch (e: any) {
    console.error(`  [UPLOAD ERROR] ${e.message}`);
    return imageUrl;
  }
}

// --------------- Main generation pipeline ---------------

async function generateForRecipe(
  recipe: { id: string; title: string; cuisine: string | null; ingredients: any },
): Promise<boolean> {
  const prompt = buildGenerationPrompt(
    recipe.title,
    Array.isArray(recipe.ingredients) ? recipe.ingredients : [],
    recipe.cuisine,
  );

  console.log(`  Prompt: "${prompt.slice(0, 120)}..."`);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    console.log(`  Attempt ${attempt}/${MAX_RETRIES}...`);

    const generatedUrl = await generateWithDallE(prompt);
    const source = 'dalle' as const;

    if (!generatedUrl) {
      console.error(`  ✗ DALL-E failed on attempt ${attempt}`);
      await sleep(5000);
      continue;
    }

    console.log(`  Generated via ${source}: ${generatedUrl.slice(0, 80)}...`);

    // QA: vision analysis
    try {
      const analysis = await analyzeImageWithVision(openai, generatedUrl);
      const matchScore = computeMatchScore(analysis.caption, recipe.title);

      console.log(`  QA: food=${analysis.isFoodScore.toFixed(2)} match=${matchScore} people=${analysis.hasPeople} caption="${analysis.caption.slice(0, 60)}"`);

      if (analysis.isFoodScore < 0.8 || matchScore < 30 || analysis.hasPeople) {
        console.log(`  ✗ QA failed, retrying with stronger prompt...`);
        await sleep(3000);
        continue;
      }

      // phash check
      let phash = '';
      try {
        phash = await computePhash(generatedUrl);
        const dupRecipe = await isImageUsed(supabase, { phash, excludeRecipeId: recipe.id });
        if (dupRecipe) {
          console.log(`  ✗ Duplicate phash with recipe ${dupRecipe}, retrying...`);
          continue;
        }
      } catch { /* non-fatal */ }

      // Upload to storage
      const finalUrl = await uploadToStorage(generatedUrl, recipe.id);
      if (!finalUrl) {
        console.error(`  ✗ Failed to upload/store image`);
        continue;
      }

      if (!isDryRun) {
        // Update recipe
        await supabase
          .from('recipes_core')
          .update({
            image_url: finalUrl,
            image_match_status: 'matched',
            updated_at: new Date().toISOString(),
          })
          .eq('id', recipe.id);

        // Register
        await registerImage(supabase, {
          recipeId: recipe.id,
          imageSource: 'ai_generated',
          providerAssetId: `${source}-${Date.now()}`,
          imageUrl: finalUrl,
          phash: phash || null,
          matchScore,
          aiCaption: analysis.caption,
        });

        // Update audit
        await supabase
          .from('recipe_image_audit')
          .update({
            decision: 'keep',
            image_url: finalUrl,
            ai_caption: analysis.caption,
            match_score: matchScore,
            is_food_score: analysis.isFoodScore,
            is_food: analysis.isFood,
            phash,
            audited_at: new Date().toISOString(),
          })
          .eq('recipe_id', recipe.id);
      }

      console.log(`  ✓ Accepted (${source}): score=${matchScore}, food=${analysis.isFoodScore.toFixed(2)}`);
      return true;
    } catch (e: any) {
      console.error(`  [QA ERROR] ${e.message}`);
    }

    await sleep(3000);
  }

  return false;
}

// --------------- Main ---------------

async function run(): Promise<void> {
  console.log(`═══ AI IMAGE GENERATION ═══`);
  console.log(`Mode: ${isDryRun ? 'DRY RUN' : 'LIVE'}`);
  console.log(`DALL-E: ${OPENAI_API_KEY ? 'available' : 'not configured'}\n`);

  let recipes: any[];

  if (SINGLE_RECIPE_ID) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, cuisine, ingredients, image_locked')
      .eq('id', SINGLE_RECIPE_ID)
      .single();

    if (error || !data) {
      console.error(`Recipe not found: ${SINGLE_RECIPE_ID}`);
      process.exit(1);
    }
    recipes = [data];
  } else {
    // Get recipes needing AI generation (manual_review from audit that still need replacement)
    const { data: auditRows } = await supabase
      .from('recipe_image_audit')
      .select('recipe_id')
      .eq('decision', 'manual_review')
      .limit(BATCH_SIZE);

    if (!auditRows || auditRows.length === 0) {
      console.log('No recipes need AI generation.');
      return;
    }

    const ids = auditRows.map(r => r.recipe_id);
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, cuisine, ingredients, image_locked')
      .in('id', ids)
      .eq('core_exclude', false);

    if (error || !data) {
      console.error('Failed to fetch recipes:', error?.message);
      process.exit(1);
    }

    recipes = data.filter(r => !r.image_locked);
  }

  console.log(`Recipes to generate: ${recipes.length}\n`);

  let success = 0;
  let failed = 0;

  for (let i = 0; i < recipes.length; i++) {
    console.log(`[${i + 1}/${recipes.length}] "${recipes[i].title}"`);

    const ok = await generateForRecipe(recipes[i]);
    if (ok) {
      success++;
    } else {
      failed++;
      console.log(`  ✗ All attempts failed → stays as MANUAL_REVIEW`);
    }

    // Cooldown between generations
    if (i + 1 < recipes.length) await sleep(5000);
  }

  console.log(`\n═══ GENERATION SUMMARY ═══`);
  console.log(`  Success: ${success}`);
  console.log(`  Failed:  ${failed}`);
  console.log(`═══ DONE ═══\n`);
}

(async () => {
  try {
    await run();
  } catch (e: any) {
    console.error('Fatal error:', e);
    process.exit(1);
  }
})();
