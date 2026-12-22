/**
 * Upload-only: new photos from "recipes new photos" folder.
 * Bucket has already been cleared. This script uploads photos and updates DB.
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = '/Users/mariiabaranauskas/Desktop/holo-fridge-app/recipes new photos';
const STORAGE_BUCKET = 'Recipes Photos';
const BATCH = 10;

function sanitize(name: string): string {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""]/g, '')
    .replace(/%/g, 'pct')
    .replace(/\s+/g, ' ')
    .trim();
}

function norm(s: string): string {
  return s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""']/g, '')
    .replace(/\s+/g, ' ').trim();
}

function clean(f: string): string {
  return f.replace(/\.(jpg|jpeg|png|webp|avif)$/i, '')
    .replace(/^[\s"']+|[\s"']+$/g, '')
    .replace(/,\s*without text$/i, '')
    .trim();
}

async function main(): Promise<void> {
  console.log('=== UPLOAD NEW PHOTOS ===\n');

  const files = fs.readdirSync(PHOTOS_DIR)
    .filter(f => /\.(jpg|jpeg|png|webp|avif)$/i.test(f))
    .filter(f => !f.startsWith('.') && !f.includes('pngwing') && !f.includes(' copy'));
  console.log(`Photos: ${files.length}\n`);

  // Load recipes
  let recipes: { id: string; title: string }[] = [];
  let off = 0;
  while (true) {
    const { data } = await supabase.from('recipes_core').select('id, title').range(off, off + 999);
    if (!data || data.length === 0) break;
    recipes = recipes.concat(data);
    if (data.length < 1000) break;
    off += 1000;
  }
  console.log(`Recipes: ${recipes.length}\n`);

  // Build map
  const titleMap = new Map<string, typeof recipes[0]>();
  for (const r of recipes) titleMap.set(norm(r.title), r);

  // Match
  type M = { file: string; recipe: typeof recipes[0] };
  const matches: M[] = [];
  const used = new Set<string>();

  for (const file of files) {
    const cleaned = clean(file);
    const n = norm(cleaned);

    let recipe = titleMap.get(n);
    if (recipe && !used.has(recipe.id)) {
      matches.push({ file, recipe });
      used.add(recipe.id);
      continue;
    }

    const prefix = n.replace(/[,()\s]+$/, '').trim();
    let best: typeof recipes[0] | null = null;
    let bestS = 0;

    for (const r of recipes) {
      if (used.has(r.id)) continue;
      const nt = norm(r.title);

      if (prefix.length >= 15 && nt.startsWith(prefix)) {
        const s = prefix.length / nt.length * 100;
        if (s > bestS) { bestS = s; best = r; }
        continue;
      }

      const sp = n.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
      const st = nt.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
      if (sp.length > 5 && sp === st) { best = r; bestS = 100; break; }

      if (sp.length > 15 && st.length > 15) {
        if (st.includes(sp) || sp.includes(st)) {
          const s = Math.min(sp.length, st.length) / Math.max(sp.length, st.length) * 80;
          if (s > bestS) { bestS = s; best = r; }
        }
      }
    }

    if (best && bestS >= 50) {
      matches.push({ file, recipe: best });
      used.add(best.id);
    }
  }

  console.log(`Matched: ${matches.length} / ${files.length}\n`);

  // Upload
  let ok = 0, fail = 0;

  for (let i = 0; i < matches.length; i += BATCH) {
    const batch = matches.slice(i, i + BATCH);
    await Promise.all(batch.map(async ({ file, recipe }) => {
      try {
        const buf = fs.readFileSync(path.join(PHOTOS_DIR, file));
        const ext = path.extname(file).toLowerCase();
        const ct = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const key = sanitize(file);

        const { error: ue } = await supabase.storage
          .from(STORAGE_BUCKET).upload(key, buf, { contentType: ct, upsert: true });
        if (ue) { console.error(`  ✗ ${file}: ${ue.message}`); fail++; return; }

        const { data: u } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(key);
        if (!u?.publicUrl) { fail++; return; }

        const { error: de } = await supabase.from('recipes_core')
          .update({ image_url: u.publicUrl }).eq('id', recipe.id);
        if (de) { console.error(`  ✗ DB ${recipe.title}: ${de.message}`); fail++; return; }

        ok++;
        if (ok % 200 === 0) console.log(`  ✓ ${ok}/${matches.length}`);
      } catch (e: any) { console.error(`  ✗ ${file}: ${e.message}`); fail++; }
    }));
  }

  console.log(`\n=== DONE ===`);
  console.log(`Uploaded: ${ok}, Failed: ${fail}, Matched: ${used.size}/${recipes.length}`);
}

main().catch(console.error);
