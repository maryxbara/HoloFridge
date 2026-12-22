import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const assignments = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, 'pexels-matcher/data/assignments.json'), 'utf-8')
  );
  const titleMap: Record<string, string> = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../../Recipes Photo/_title_photo_map.json'), 'utf-8')
  );

  console.log('Assignments:', assignments.length, '| Title map entries:', Object.keys(titleMap).length);

  const updates: { id: string; url: string }[] = [];
  for (const r of assignments) {
    const fn = titleMap[r.recipe_title];
    if (fn) {
      updates.push({ id: r.recipe_id, url: `/api/recipe-photos/${fn}` });
    }
  }
  console.log('Updates to apply:', updates.length);

  const BATCH = 100;
  let done = 0;
  let errors = 0;

  for (let i = 0; i < updates.length; i += BATCH) {
    const batch = updates.slice(i, i + BATCH);
    const promises = batch.map((u) =>
      supabase.from('recipes_core').update({ image_url: u.url }).eq('id', u.id)
    );
    const results = await Promise.all(promises);
    for (const r of results) {
      if (r.error) {
        errors++;
        if (errors <= 3) console.error('  Error:', r.error.message);
      }
    }
    done += batch.length;
    if (done % 500 === 0 || i + BATCH >= updates.length) {
      console.log(`  Updated ${done} / ${updates.length}${errors ? ` (errors: ${errors})` : ''}`);
    }
  }

  const { count } = await supabase
    .from('recipes_core')
    .select('*', { count: 'exact', head: true })
    .like('image_url', '/api/recipe-photos/%');

  console.log(`\nVerification: ${count} recipes now have local image_url`);
  console.log('Done.');
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
