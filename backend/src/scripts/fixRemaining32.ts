import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const DIR = '/Users/mariiabaranauskas/Desktop/holo-fridge-app/recipes new photos';
const BUCKET = 'Recipes Photos';

function sanitize(n: string): string {
  return n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""]/g, '')
    .replace(/[%¨\[\]]/g, '').replace(/\s+/g, ' ').trim();
}
function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u201c\u201d\u201e\u201f\u2018\u2019\u201a\u201b""']/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

async function main() {
  // Get the 32 unmatched recipes
  const { data: unmatched } = await supabase.from('recipes_core')
    .select('id, title')
    .lt('updated_at', new Date(Date.now() - 3600_000).toISOString());

  if (!unmatched || unmatched.length === 0) { console.log('Nothing to fix'); return; }
  console.log(`${unmatched.length} recipes need photos\n`);

  const files = fs.readdirSync(DIR).filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f));

  // Build word-bag index of photo filenames
  const photoWords = files.map(f => ({
    file: f,
    words: new Set(norm(f.replace(/\.(jpg|jpeg|png|webp)$/i, '').replace(/^[\s"']+|[\s"']+$/g, '')).split(/\s+/).filter(w => w.length > 2)),
  }));

  let ok = 0, notFound = 0;
  for (const recipe of unmatched) {
    const titleWords = norm(recipe.title).split(/\s+/).filter(w => w.length > 2);

    // Score each photo by word overlap
    let bestFile = '';
    let bestScore = 0;
    for (const { file, words } of photoWords) {
      let score = 0;
      for (const tw of titleWords) {
        if (words.has(tw)) score++;
      }
      const pct = score / titleWords.length;
      if (pct > bestScore) { bestScore = pct; bestFile = file; }
    }

    if (bestScore < 0.5 || !bestFile) {
      console.log(`  ⚠ No good match for: ${recipe.title} (best ${(bestScore * 100).toFixed(0)}%)`);
      notFound++;
      continue;
    }

    try {
      const buf = fs.readFileSync(path.join(DIR, bestFile));
      const key = sanitize(bestFile);
      await supabase.storage.from(BUCKET).upload(key, buf, { contentType: 'image/jpeg', upsert: true });
      const { data: u } = supabase.storage.from(BUCKET).getPublicUrl(key);
      if (u?.publicUrl) {
        await supabase.from('recipes_core').update({ image_url: u.publicUrl }).eq('id', recipe.id);
        ok++;
        console.log(`  ✓ ${recipe.title} → ${bestFile.substring(0, 50)}... (${(bestScore * 100).toFixed(0)}%)`);
      }
    } catch (e: any) { console.error(`  ✗ ${recipe.title}: ${e.message}`); }
  }
  console.log(`\nFixed: ${ok}, No match: ${notFound}`);
}
main().catch(console.error);
