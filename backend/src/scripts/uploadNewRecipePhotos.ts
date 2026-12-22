/**
 * Upload New Recipe Photos
 * 
 * Replaces all recipe photos with new ones from "recipes new photos" folder.
 * Matches photos to recipes by title, uploads to Supabase "Recipes Photos" bucket,
 * and updates image_url in recipes_core.
 * 
 * Usage:
 *   npx tsx src/scripts/uploadNewRecipePhotos.ts [--dry-run]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = '/Users/mariiabaranauskas/Desktop/holo-fridge-app/recipes new photos';
const STORAGE_BUCKET = 'Recipes Photos';
const BATCH_SIZE = 10;

function sanitizeStorageKey(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""]/g, '')
    .replace(/%/g, 'pct')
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

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents (ö→o, é→e, ñ→n, ç→c)
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""''«»"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParens(s: string): string {
  return s.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');

  console.log(`=== UPLOAD NEW RECIPE PHOTOS ${dryRun ? '(DRY RUN)' : ''} ===\n`);

  if (!fs.existsSync(PHOTOS_DIR)) {
    console.error(`Photos directory not found: ${PHOTOS_DIR}`);
    process.exit(1);
  }

  const photoFiles = fs.readdirSync(PHOTOS_DIR)
    .filter(f => /\.(jpg|jpeg|png|webp|avif)$/i.test(f));

  console.log(`Found ${photoFiles.length} photos in folder\n`);

  // Fetch ALL recipes
  let allRecipes: { id: string; title: string; image_url: string | null }[] = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, image_url')
      .range(offset, offset + pageSize - 1);
    if (error) { console.error('DB error:', error); break; }
    if (!data || data.length === 0) break;
    allRecipes = allRecipes.concat(data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  console.log(`Loaded ${allRecipes.length} recipes from DB\n`);

  // Build multiple lookup maps for matching
  const exactTitleMap = new Map<string, typeof allRecipes[0]>();
  const normalizedTitleMap = new Map<string, typeof allRecipes[0]>();
  for (const r of allRecipes) {
    exactTitleMap.set(r.title, r);
    normalizedTitleMap.set(normalizeForMatch(r.title), r);
  }

  // Match photos to recipes
  const matches: { file: string; storageName: string; recipe: typeof allRecipes[0] }[] = [];
  const unmatched: string[] = [];

  for (const file of photoFiles) {
    const cleaned = cleanFilename(file);
    
    // Try exact match
    let recipe = exactTitleMap.get(cleaned);
    if (recipe) {
      matches.push({ file, storageName: `${cleaned}.jpeg`, recipe });
      continue;
    }

    // Try normalized match
    const normalizedCleaned = normalizeForMatch(cleaned);
    recipe = normalizedTitleMap.get(normalizedCleaned);
    if (recipe) {
      matches.push({ file, storageName: `${recipe.title}.jpeg`, recipe });
      continue;
    }

    // Try prefix match for truncated filenames (e.g., filename ends with comma)
    const isTruncated = normalizedCleaned.endsWith(',') || normalizedCleaned.endsWith('(') || /,\s*$/.test(normalizedCleaned);
    const searchPrefix = normalizedCleaned.replace(/[,()\s]+$/, '').trim();

    let bestMatch: typeof allRecipes[0] | null = null;
    let bestScore = 0;

    for (const r of allRecipes) {
      const normTitle = normalizeForMatch(r.title);

      // Prefix match for truncated filenames
      if (isTruncated && searchPrefix.length >= 15 && normTitle.startsWith(searchPrefix)) {
        const score = 90;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = r;
        }
        continue;
      }

      // Strip parens match
      const strippedPhoto = stripParens(normalizedCleaned);
      const strippedTitle = stripParens(normTitle);
      if (strippedPhoto === strippedTitle) {
        bestMatch = r;
        bestScore = 100;
        break;
      }

      // Substring match
      if (strippedPhoto.length > 10 && strippedTitle.length > 10) {
        if (strippedTitle.includes(strippedPhoto) || strippedPhoto.includes(strippedTitle)) {
          const score = Math.min(strippedPhoto.length, strippedTitle.length) / Math.max(strippedPhoto.length, strippedTitle.length) * 80;
          if (score > bestScore) {
            bestScore = score;
            bestMatch = r;
          }
        }
      }

      // Prefix match even for non-truncated (photo name is start of recipe title)
      if (searchPrefix.length >= 15 && normTitle.startsWith(searchPrefix)) {
        const score = 85;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = r;
        }
      }
    }

    if (bestMatch && bestScore >= 55) {
      matches.push({ file, storageName: `${bestMatch.title}.jpeg`, recipe: bestMatch });
    } else {
      unmatched.push(file);
    }
  }

  console.log(`Matched: ${matches.length} / ${photoFiles.length}`);
  console.log(`Unmatched: ${unmatched.length}\n`);

  if (unmatched.length > 0 && unmatched.length <= 50) {
    console.log('Unmatched files:');
    unmatched.forEach(f => console.log(`  - ${f}`));
    console.log('');
  } else if (unmatched.length > 50) {
    console.log(`First 50 unmatched:`);
    unmatched.slice(0, 50).forEach(f => console.log(`  - ${f}`));
    console.log('');
  }

  if (dryRun) {
    console.log('DRY RUN - no uploads performed');
    process.exit(0);
  }

  // Upload in batches
  let uploaded = 0;
  let failed = 0;
  const updatedRecipeIds = new Set<string>();

  for (let i = 0; i < matches.length; i += BATCH_SIZE) {
    const batch = matches.slice(i, i + BATCH_SIZE);

    await Promise.all(batch.map(async ({ file, storageName, recipe }) => {
      if (updatedRecipeIds.has(recipe.id)) return; // skip duplicate matches

      try {
        const filepath = path.join(PHOTOS_DIR, file);
        const fileBuffer = fs.readFileSync(filepath);
        const ext = path.extname(file).toLowerCase();
        const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

        const safeStorageName = sanitizeStorageKey(storageName);
        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKET)
          .upload(safeStorageName, fileBuffer, { contentType, upsert: true });

        if (uploadError) {
          console.error(`  ✗ Upload failed [${file}]: ${uploadError.message}`);
          failed++;
          return;
        }

        const { data: urlData } = supabase.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(safeStorageName);

        if (!urlData?.publicUrl) {
          console.error(`  ✗ No public URL for ${storageName}`);
          failed++;
          return;
        }

        const { error: updateError } = await supabase
          .from('recipes_core')
          .update({ image_url: urlData.publicUrl })
          .eq('id', recipe.id);

        if (updateError) {
          console.error(`  ✗ DB update failed [${recipe.title}]: ${updateError.message}`);
          failed++;
          return;
        }

        updatedRecipeIds.add(recipe.id);
        uploaded++;
        if (uploaded % 100 === 0) {
          console.log(`  ✓ Progress: ${uploaded}/${matches.length} uploaded...`);
        }
      } catch (err: any) {
        console.error(`  ✗ Error [${file}]: ${err.message}`);
        failed++;
      }
    }));
  }

  console.log(`\n=== RESULTS ===`);
  console.log(`Uploaded & updated: ${uploaded}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total recipes in DB: ${allRecipes.length}`);
  console.log(`Recipes updated: ${updatedRecipeIds.size}`);
}

main().catch(console.error);
