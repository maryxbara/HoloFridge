/**
 * Repair recipes_core.*_per_100g.
 *
 * Every row was written as `per_serving_value / total_weight_g * 100`, leaving
 * out the servings factor: the stored columns describe one serving spread over
 * the whole batch, so they read a factor of `servings` low. Rows with
 * `servings: 1` are the only ones the two formulas agree on.
 *
 * The correct density divides the WHOLE batch by the batch weight:
 *   per_100g = (per_serving_value * servings) / total_weight_g * 100
 *
 * This is the same expression `recipeNutritionPer100g` derives on the client,
 * so a repaired row stores exactly what the app already displays — no screen
 * changes, only the API responses that pass these columns through stop being
 * wrong.
 *
 * Dry run by default. Run:
 *   npx tsx src/scripts/fixPer100gColumns.ts            # report only
 *   npx tsx src/scripts/fixPer100gColumns.ts --apply    # write
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const APPLY = process.argv.includes('--apply');

// The band the client enforces before it will believe a density
// (frontend/src/utils/mealNutrition.ts). Staying inside it guarantees we never
// store a value the app would refuse to show.
const MIN_KCAL_PER_100G = 5;
const MAX_KCAL_PER_100G = 900;

const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number, total: number) => (total === 0 ? '0%' : `${((n / total) * 100).toFixed(1)}%`);

interface Row {
  id: string;
  title: string | null;
  servings: number | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fats: number | null;
  total_weight_g: number | null;
  calories_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fats_per_100g: number | null;
}

interface Update {
  id: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fats_per_100g: number;
}

async function fetchAll(): Promise<Row[]> {
  const rows: Row[] = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, servings, calories, protein, carbs, fats, total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...(data as Row[]));
    offset += pageSize;
    process.stdout.write(`\r  Fetched ${rows.length} rows...`);
  }
  console.log('');
  return rows;
}

async function main() {
  console.log(APPLY ? 'MODE: APPLY (writing)\n' : 'MODE: DRY RUN (no writes)\n');

  const rows = await fetchAll();

  const updates: Update[] = [];
  const skipped = {
    missingInputs: 0,
    alreadyCorrect: 0,
    densityOutOfBand: [] as string[],
    macrosImpossible: [] as string[],
  };

  for (const r of rows) {
    const cal = Number(r.calories);
    const srv = Number(r.servings);
    const wt = Number(r.total_weight_g);

    if (!(cal > 0) || !(srv > 0) || !(wt > 0)) {
      skipped.missingInputs++;
      continue;
    }

    const per100 = (perServing: unknown) => {
      const n = Number(perServing);
      if (!Number.isFinite(n) || n <= 0) return 0;
      return round2(((n * srv) / wt) * 100);
    };

    const nextCal = round2(((cal * srv) / wt) * 100);
    if (nextCal < MIN_KCAL_PER_100G || nextCal > MAX_KCAL_PER_100G) {
      // One of calories, servings or total_weight_g is wrong on this row; a
      // density can't be rescued from it, and writing the number anyway would
      // store something the client rejects.
      skipped.densityOutOfBand.push(
        `    ${nextCal} kcal/100g  (${cal} kcal x ${srv} srv / ${wt} g)  "${String(r.title).slice(0, 44)}"`,
      );
      continue;
    }

    const nextProtein = per100(r.protein);
    const nextCarbs = per100(r.carbs);
    const nextFats = per100(r.fats);

    // 100 g of food cannot hold more than 100 g of macronutrients.
    if (nextProtein + nextCarbs + nextFats > 100) {
      skipped.macrosImpossible.push(
        `    P${nextProtein} C${nextCarbs} F${nextFats} = ${round2(nextProtein + nextCarbs + nextFats)} g/100g  "${String(r.title).slice(0, 40)}"`,
      );
      continue;
    }

    const unchanged =
      r.calories_per_100g != null &&
      Math.abs(Number(r.calories_per_100g) - nextCal) < 0.01 &&
      Math.abs(Number(r.protein_per_100g ?? 0) - nextProtein) < 0.01 &&
      Math.abs(Number(r.carbs_per_100g ?? 0) - nextCarbs) < 0.01 &&
      Math.abs(Number(r.fats_per_100g ?? 0) - nextFats) < 0.01;
    if (unchanged) {
      skipped.alreadyCorrect++;
      continue;
    }

    updates.push({
      id: r.id,
      calories_per_100g: nextCal,
      protein_per_100g: nextProtein,
      carbs_per_100g: nextCarbs,
      fats_per_100g: nextFats,
    });
  }

  const total = rows.length;
  console.log('PLAN');
  console.log(`  rows examined:            ${total}`);
  console.log(`  to update:                ${updates.length} (${pct(updates.length, total)})`);
  console.log(`  already correct:          ${skipped.alreadyCorrect} (${pct(skipped.alreadyCorrect, total)})`);
  console.log(`  missing calories/srv/wt:  ${skipped.missingInputs}`);
  console.log(`  density out of band:      ${skipped.densityOutOfBand.length}`);
  skipped.densityOutOfBand.slice(0, 10).forEach((s) => console.log(s));
  console.log(`  macros over 100 g/100g:   ${skipped.macrosImpossible.length}`);
  skipped.macrosImpossible.slice(0, 10).forEach((s) => console.log(s));

  // Before/after shape of the column we care about most.
  const before = rows.map((r) => Number(r.calories_per_100g)).filter((n) => Number.isFinite(n) && n > 0);
  const afterMap = new Map(updates.map((u) => [u.id, u.calories_per_100g]));
  const after = rows
    .map((r) => afterMap.get(r.id) ?? Number(r.calories_per_100g))
    .filter((n) => Number.isFinite(n) && n > 0);
  const median = (xs: number[]) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const band = (xs: number[]) => {
    const lo = xs.filter((n) => n < 50).length;
    const mid = xs.filter((n) => n >= 50 && n < 250).length;
    const hi = xs.filter((n) => n >= 250).length;
    return `<50: ${lo}   50-250: ${mid}   >=250: ${hi}`;
  };
  console.log('\ncalories_per_100g DISTRIBUTION');
  console.log(`  before  median ${median(before).toFixed(0)}   ${band(before)}`);
  console.log(`  after   median ${median(after).toFixed(0)}   ${band(after)}`);

  const samples = updates.slice(0, 8);
  if (samples.length) {
    console.log('\nSAMPLE CHANGES');
    for (const u of samples) {
      const r = rows.find((x) => x.id === u.id)!;
      console.log(`    ${r.calories_per_100g} -> ${u.calories_per_100g} kcal/100g  (${r.calories} kcal x ${r.servings} srv / ${r.total_weight_g} g)  "${String(r.title).slice(0, 38)}"`);
    }
  }

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply to write.');
    return;
  }

  console.log(`\nWriting ${updates.length} rows...`);
  let written = 0;
  let failed = 0;
  const BATCH = 50;
  for (let i = 0; i < updates.length; i += BATCH) {
    const batch = updates.slice(i, i + BATCH);
    await Promise.all(
      batch.map(async (u) => {
        const { error } = await supabase
          .from('recipes_core')
          .update({
            calories_per_100g: u.calories_per_100g,
            protein_per_100g: u.protein_per_100g,
            carbs_per_100g: u.carbs_per_100g,
            fats_per_100g: u.fats_per_100g,
          })
          .eq('id', u.id);
        if (error) {
          failed++;
          if (failed <= 5) console.error(`  update failed ${u.id}: ${error.message}`);
        } else {
          written++;
        }
      }),
    );
    process.stdout.write(`\r  ${written} written, ${failed} failed...`);
  }
  console.log(`\nDone. Written: ${written}  Failed: ${failed}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
