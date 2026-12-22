/**
 * One-shot migration: upload local recipe photos to Supabase Storage and
 * update DB rows to use public CDN URLs instead of /api/recipe-photos/* paths.
 *
 * Usage:
 *   cd backend && npx tsx src/scripts/migrateRecipeImagesToStorage.ts
 *
 * Requires: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Optional: IMAGE_CDN_BASE_URL (defaults to Supabase project public URL)
 */

import fs from 'fs';
import path from 'path';
import { supabase } from '../config/supabase.js';
import { env } from '../config/env.js';

const BUCKET = 'recipe-images';
const LOCAL_DIR = path.resolve(process.cwd(), '..', 'recipes new photos');

async function ensureBucket(): Promise<void> {
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET)) {
    const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
    if (error) throw error;
    console.log(`Created bucket: ${BUCKET}`);
  }
}

function publicUrl(key: string): string {
  const base = env.IMAGE_CDN_BASE_URL ?? env.SUPABASE_URL.replace(/\/$/, '');
  return `${base}/storage/v1/object/public/${BUCKET}/${key}`;
}

async function main(): Promise<void> {
  if (!fs.existsSync(LOCAL_DIR)) {
    console.log(`No local directory at ${LOCAL_DIR} — skipping file upload.`);
  } else {
    await ensureBucket();
    const files = fs.readdirSync(LOCAL_DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    console.log(`Uploading ${files.length} files...`);
    for (const file of files) {
      const buf = fs.readFileSync(path.join(LOCAL_DIR, file));
      const key = `migrated/${file}`;
      const { error } = await supabase.storage.from(BUCKET).upload(key, buf, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      if (error) {
        console.warn(`  skip ${file}: ${error.message}`);
        continue;
      }
      const url = publicUrl(key);
      await supabase.from('recipes').update({ image_url: url }).ilike('image_url', `%${file}%`);
      console.log(`  ✓ ${file}`);
    }
  }

  // Rewrite remaining /api/recipe-photos paths in DB to storage URLs
  const { data: rows } = await supabase
    .from('recipes')
    .select('id, image_url')
    .like('image_url', '/api/recipe-photos%')
    .limit(5000);

  for (const row of rows ?? []) {
    const filename = path.basename(row.image_url ?? '');
    if (!filename) continue;
    const key = `legacy/${filename}`;
    const url = publicUrl(key);
    await supabase.from('recipes').update({ image_url: url }).eq('id', row.id);
  }

  console.log(`Rewrote ${rows?.length ?? 0} legacy API image paths.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
