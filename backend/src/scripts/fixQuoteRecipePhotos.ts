/**
 * Fix remaining recipe photos that failed due to accented characters in storage keys.
 * Targets specific recipes by title pattern.
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const PHOTOS_DIR = '/Users/mariiabaranauskas/Desktop/holo-fridge-app/recipes new photos';
const STORAGE_BUCKET = 'Recipes Photos';

function sanitizeStorageKey(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""]/g, '')
    .replace(/%/g, 'pct')
    .replace(/\s+/g, ' ')
    .trim();
}

const TARGET_PATTERNS = ['Niçoise', 'Ragù', 'Rösti', '100%'];

async function main(): Promise<void> {
  console.log('=== FIX REMAINING RECIPE PHOTOS ===\n');

  // Find matching recipes in DB
  const { data: recipes, error } = await supabase
    .from('recipes_core')
    .select('id, title, image_url')
    .or(TARGET_PATTERNS.map(p => `title.ilike.%${p}%`).join(','));

  if (error || !recipes) {
    console.error('DB error:', error);
    return;
  }

  console.log(`Found ${recipes.length} recipes to fix\n`);

  // Find matching photo files
  const photoFiles = fs.readdirSync(PHOTOS_DIR).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));

  function normalizeForMatch(s: string): string {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""']/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  let uploaded = 0;
  let failed = 0;

  for (const recipe of recipes) {
    const normTitle = normalizeForMatch(recipe.title);

    // Find best matching photo
    let bestPhoto: string | null = null;
    for (const file of photoFiles) {
      const cleanName = file.replace(/\.(jpg|jpeg|png|webp)$/i, '').replace(/^[\s"']+|[\s"']+$/g, '').trim();
      const normFile = normalizeForMatch(cleanName);
      if (normFile === normTitle || normTitle.includes(normFile) || normFile.includes(normTitle)) {
        bestPhoto = file;
        break;
      }
    }

    if (!bestPhoto) {
      // Try prefix match
      for (const file of photoFiles) {
        const cleanName = file.replace(/\.(jpg|jpeg|png|webp)$/i, '').replace(/^[\s"']+|[\s"']+$/g, '').replace(/[,()\s]+$/, '').trim();
        const normFile = normalizeForMatch(cleanName);
        if (normFile.length >= 15 && normTitle.startsWith(normFile)) {
          bestPhoto = file;
          break;
        }
      }
    }

    if (!bestPhoto) {
      console.log(`  ⚠ No photo found for: ${recipe.title}`);
      continue;
    }

    try {
      const filepath = path.join(PHOTOS_DIR, bestPhoto);
      const fileBuffer = fs.readFileSync(filepath);
      const ext = path.extname(bestPhoto).toLowerCase();
      const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

      const storageName = sanitizeStorageKey(`${recipe.title}.jpeg`);
      
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storageName, fileBuffer, { contentType, upsert: true });

      if (uploadError) {
        console.error(`  ✗ Upload failed [${recipe.title}]: ${uploadError.message}`);
        failed++;
        continue;
      }

      const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storageName);

      if (!urlData?.publicUrl) {
        console.error(`  ✗ No URL for ${storageName}`);
        failed++;
        continue;
      }

      const { error: updateError } = await supabase
        .from('recipes_core')
        .update({ image_url: urlData.publicUrl })
        .eq('id', recipe.id);

      if (updateError) {
        console.error(`  ✗ DB update failed [${recipe.title}]: ${updateError.message}`);
        failed++;
        continue;
      }

      uploaded++;
      console.log(`  ✓ Fixed: ${recipe.title}`);
    } catch (err: any) {
      console.error(`  ✗ Error [${recipe.title}]: ${err.message}`);
      failed++;
    }
  }

  console.log(`\n=== DONE ===`);
  console.log(`Fixed: ${uploaded}, Failed: ${failed}`);
}

main().catch(console.error);
