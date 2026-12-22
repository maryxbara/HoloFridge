/**
 * Clean & Upload Recipe Photos
 * 
 * 1. Deletes ALL existing files from "Recipes Photos" bucket
 * 2. Uploads new photos from "recipes new photos" folder using the photo's own filename
 * 3. Matches photos to recipes and updates image_url in recipes_core
 * 
 * Usage:
 *   npx tsx src/scripts/cleanAndUploadPhotos.ts
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = '/Users/mariiabaranauskas/Desktop/holo-fridge-app/recipes new photos';
const STORAGE_BUCKET = 'Recipes Photos';
const UPLOAD_BATCH = 10;

function sanitizeStorageKey(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""]/g, '')
    .replace(/%/g, 'pct')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanFilename(filename: string): string {
  return filename
    .replace(/\.(jpg|jpeg|png|webp|avif|heic)$/i, '')
    .replace(/^[\s"']+|[\s"']+$/g, '')
    .replace(/,\s*without text$/i, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b]/g, '"')
    .trim();
}

function stripParens(s: string): string {
  return s.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
}

// ─── STEP 1: Delete ALL old files ───────────────────────────────────

async function deleteAllFromBucket(): Promise<void> {
  console.log('=== STEP 1: DELETE ALL OLD PHOTOS ===\n');

  let totalDeleted = 0;
  let hasMore = true;

  while (hasMore) {
    const { data: files, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list('', { limit: 1000 });

    if (error) {
      console.error('List error:', error.message);
      break;
    }

    if (!files || files.length === 0) {
      hasMore = false;
      break;
    }

    // Also list files in recipe-images/ subdirectory
    const filePaths = files
      .filter(f => f.name && !f.id?.startsWith('.'))
      .map(f => f.name);

    if (filePaths.length === 0) {
      hasMore = false;
      break;
    }

    // Delete in batches of 100
    for (let i = 0; i < filePaths.length; i += 100) {
      const batch = filePaths.slice(i, i + 100);
      const { error: delError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(batch);

      if (delError) {
        console.error(`Delete batch error: ${delError.message}`);
      } else {
        totalDeleted += batch.length;
      }
    }

    console.log(`  Deleted ${totalDeleted} files so far...`);

    if (files.length < 1000) {
      hasMore = false;
    }
  }

  // Also delete from recipe-images/ subdirectory
  let subHasMore = true;
  while (subHasMore) {
    const { data: subFiles, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list('recipe-images', { limit: 1000 });

    if (error || !subFiles || subFiles.length === 0) {
      subHasMore = false;
      break;
    }

    const subPaths = subFiles
      .filter(f => f.name)
      .map(f => `recipe-images/${f.name}`);

    if (subPaths.length === 0) {
      subHasMore = false;
      break;
    }

    for (let i = 0; i < subPaths.length; i += 100) {
      const batch = subPaths.slice(i, i + 100);
      const { error: delError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(batch);

      if (delError) {
        console.error(`Delete sub-batch error: ${delError.message}`);
      } else {
        totalDeleted += batch.length;
      }
    }

    if (subFiles.length < 1000) subHasMore = false;
  }

  console.log(`\n  Total deleted: ${totalDeleted}\n`);
}

// ─── STEP 2: Upload new photos & match to recipes ───────────────────

async function uploadAndMatch(): Promise<void> {
  console.log('=== STEP 2: UPLOAD NEW PHOTOS ===\n');

  if (!fs.existsSync(PHOTOS_DIR)) {
    console.error(`Photos directory not found: ${PHOTOS_DIR}`);
    return;
  }

  const photoFiles = fs.readdirSync(PHOTOS_DIR)
    .filter(f => /\.(jpg|jpeg|png|webp|avif)$/i.test(f))
    .filter(f => !f.startsWith('.') && !f.includes('pngwing') && !f.includes('copy'));

  console.log(`Found ${photoFiles.length} photos\n`);

  // Fetch all recipes
  let allRecipes: { id: string; title: string }[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title')
      .range(offset, offset + 999);
    if (error || !data || data.length === 0) break;
    allRecipes = allRecipes.concat(data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  console.log(`Loaded ${allRecipes.length} recipes from DB\n`);

  // Build lookup maps
  const normalizedTitleMap = new Map<string, typeof allRecipes[0]>();
  for (const r of allRecipes) {
    normalizedTitleMap.set(normalizeForMatch(r.title), r);
  }

  // Match photos to recipes
  type Match = { file: string; recipe: typeof allRecipes[0] };
  const matches: Match[] = [];
  const unmatched: string[] = [];
  const usedRecipeIds = new Set<string>();

  for (const file of photoFiles) {
    const cleaned = cleanFilename(file);
    const normalizedCleaned = normalizeForMatch(cleaned);

    // Exact normalized match
    let recipe = normalizedTitleMap.get(normalizedCleaned);
    if (recipe && !usedRecipeIds.has(recipe.id)) {
      matches.push({ file, recipe });
      usedRecipeIds.add(recipe.id);
      continue;
    }

    // Prefix match for truncated filenames
    const searchPrefix = normalizedCleaned.replace(/[,()\s]+$/, '').trim();
    let bestMatch: typeof allRecipes[0] | null = null;
    let bestScore = 0;

    for (const r of allRecipes) {
      if (usedRecipeIds.has(r.id)) continue;
      const normTitle = normalizeForMatch(r.title);

      // Prefix match
      if (searchPrefix.length >= 15 && normTitle.startsWith(searchPrefix)) {
        const score = searchPrefix.length / normTitle.length * 100;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = r;
        }
        continue;
      }

      // Strip parens match
      const strippedPhoto = stripParens(normalizedCleaned);
      const strippedTitle = stripParens(normTitle);
      if (strippedPhoto.length > 5 && strippedPhoto === strippedTitle) {
        bestMatch = r;
        bestScore = 100;
        break;
      }

      // Substring match
      if (strippedPhoto.length > 15 && strippedTitle.length > 15) {
        if (strippedTitle.includes(strippedPhoto) || strippedPhoto.includes(strippedTitle)) {
          const score = Math.min(strippedPhoto.length, strippedTitle.length) / Math.max(strippedPhoto.length, strippedTitle.length) * 80;
          if (score > bestScore) {
            bestScore = score;
            bestMatch = r;
          }
        }
      }
    }

    if (bestMatch && bestScore >= 50) {
      matches.push({ file, recipe: bestMatch });
      usedRecipeIds.add(bestMatch.id);
    } else {
      unmatched.push(file);
    }
  }

  console.log(`Matched: ${matches.length} / ${photoFiles.length}`);
  console.log(`Unmatched: ${unmatched.length}`);
  if (unmatched.length > 0 && unmatched.length <= 30) {
    unmatched.forEach(f => console.log(`  - ${f}`));
  }
  console.log('');

  // Upload in batches
  let uploaded = 0;
  let failed = 0;

  for (let i = 0; i < matches.length; i += UPLOAD_BATCH) {
    const batch = matches.slice(i, i + UPLOAD_BATCH);

    await Promise.all(batch.map(async ({ file, recipe }) => {
      try {
        const filepath = path.join(PHOTOS_DIR, file);
        const fileBuffer = fs.readFileSync(filepath);
        const ext = path.extname(file).toLowerCase();
        const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

        // Use sanitized photo filename as storage key (not recipe title)
        const safeKey = sanitizeStorageKey(file);

        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(safeKey, fileBuffer, { contentType, upsert: true });

        if (uploadError) {
          console.error(`  ✗ Upload [${file}]: ${uploadError.message}`);
          failed++;
          return;
        }

        const { data: urlData } = supabase.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(safeKey);

        if (!urlData?.publicUrl) {
          failed++;
          return;
        }

        const { error: updateError } = await supabase
          .from('recipes_core')
          .update({ image_url: urlData.publicUrl })
          .eq('id', recipe.id);

        if (updateError) {
          console.error(`  ✗ DB [${recipe.title}]: ${updateError.message}`);
          failed++;
          return;
        }

        uploaded++;
        if (uploaded % 200 === 0) {
          console.log(`  ✓ Progress: ${uploaded}/${matches.length}`);
        }
      } catch (err: any) {
        console.error(`  ✗ Error [${file}]: ${err.message}`);
        failed++;
      }
    }));
  }

  console.log(`\n=== RESULTS ===`);
  console.log(`Uploaded: ${uploaded}`);
  console.log(`Failed: ${failed}`);
  console.log(`Recipes matched: ${usedRecipeIds.size} / ${allRecipes.length}`);
}

// ─── Main ───────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log('=== CLEAN & UPLOAD RECIPE PHOTOS ===\n');
  await deleteAllFromBucket();
  await uploadAndMatch();
  console.log('\nDone!');
}

main().catch(console.error);
