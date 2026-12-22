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
    .replace(/\s+/g, ' ').trim();
}

const RETRY_FILES = [
  '"American Apple Cinnamon Protein Pancakes (No Sugar, GF)".jpeg',
  'Chinese Tofu Eggplant Soup (No Sugar)].jpeg',
  'Japanese Eggplant Cucumber Tamari Bowl .jpeg',
  'Japanese Egg White Asparagus Scramble .jpeg',
  'Japanese Egg White Edamame Spinach Scramble .jpeg',
  'Japanese Egg White Mushroom Spinach Omelet .jpeg',
  'Japanese Egg Drop Spinach Soup .jpeg',
  'Japanese Egg White Spinach Mushroom Scramble .jpeg',
  'Japanese Egg White Spinach Tamagoyaki Scramble .jpeg',
  'Japanese Egg White Mushroom Spinach Scramble.jpeg',
  'Japanese Eggplant Cucumber Sesame Salad .jpeg',
  'Japanese Egg White Mushroom Spinach Scramble .jpeg',
  'Thai Beef Larb Lettuce Cups ¨.jpeg',
];

async function main() {
  let recipes: { id: string; title: string }[] = [];
  let off = 0;
  while (true) {
    const { data } = await supabase.from('recipes_core').select('id, title').range(off, off + 999);
    if (!data || data.length === 0) break;
    recipes = recipes.concat(data);
    if (data.length < 1000) break;
    off += 1000;
  }
  const titleMap = new Map<string, typeof recipes[0]>();
  for (const r of recipes) titleMap.set(norm(r.title), r);

  let ok = 0, fail = 0;
  for (const file of RETRY_FILES) {
    const fp = path.join(DIR, file);
    if (!fs.existsSync(fp)) { console.log(`  Skip (not found): ${file}`); continue; }

    const cleaned = file.replace(/\.(jpg|jpeg|png|webp)$/i, '').replace(/^[\s"']+|[\s"']+$/g, '').trim();
    const n = norm(cleaned);
    let recipe = titleMap.get(n);
    if (!recipe) {
      const prefix = n.replace(/[,()\[\]¨\s]+$/, '').trim();
      for (const r of recipes) {
        const nt = norm(r.title);
        if (prefix.length >= 15 && nt.startsWith(prefix)) { recipe = r; break; }
        const sp = n.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
        const st = nt.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
        if (sp.length > 10 && (st.includes(sp) || sp.includes(st))) { recipe = r; break; }
      }
    }
    if (!recipe) { console.log(`  No match: ${file}`); fail++; continue; }

    try {
      const buf = fs.readFileSync(fp);
      const key = sanitize(file);
      const { error: ue } = await supabase.storage.from(BUCKET).upload(key, buf, { contentType: 'image/jpeg', upsert: true });
      if (ue) { console.error(`  ✗ Upload: ${ue.message}`); fail++; continue; }
      const { data: u } = supabase.storage.from(BUCKET).getPublicUrl(key);
      if (!u?.publicUrl) { fail++; continue; }
      await supabase.from('recipes_core').update({ image_url: u.publicUrl }).eq('id', recipe.id);
      ok++;
      console.log(`  ✓ ${recipe.title}`);
    } catch (e: any) { console.error(`  ✗ ${file}: ${e.message}`); fail++; }
  }
  console.log(`\nDone: ${ok} ok, ${fail} fail`);
}
main().catch(console.error);
