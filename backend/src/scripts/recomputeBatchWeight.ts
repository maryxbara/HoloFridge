/**
 * Recompute recipes_core.total_weight_g from the ingredients, unit-aware.
 *
 * The stored weights were summed from the `quantity` field as though every unit
 * were grams, so "2 tbsp olive oil" counted 2 g and "3 eggs" counted 3 g, and
 * ingredients whose amount lived in the name counted nothing at all. The batch
 * came out light, and since the app derives
 *
 *   kcal/100g = calories x servings / total_weight_g x 100
 *
 * a light batch reads back as a dish far more energy-dense than it is. Past
 * roughly 900 kcal/100g the client stops believing the figure and falls back to
 * quoting calories per serving, which is why some recipes showed no per-100 g
 * figure at all.
 *
 * This recomputes the weight with `ingredientWeight`, which converts volumes and
 * counts properly and reads amounts out of ingredient names.
 *
 * Guards, since this rewrites a column the whole nutrition display hangs off:
 *   - the recomputed density must sit inside the band the client will believe;
 *   - a serving must weigh something a person could eat;
 *   - macros must fit inside 100 g of food;
 *   - a weight that barely moves is left alone.
 * Rows failing a guard keep the weight they have and are reported.
 *
 * Dry run by default. Run:
 *   npx tsx src/scripts/recomputeBatchWeight.ts            # report only
 *   npx tsx src/scripts/recomputeBatchWeight.ts --apply    # write
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

import { batchWeightG } from '../utils/ingredientWeight.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const APPLY = process.argv.includes('--apply');

// The band the client enforces before it will believe a density
// (frontend/src/utils/mealNutrition.ts).
const MIN_KCAL_PER_100G = 5;
const MAX_KCAL_PER_100G = 900;

// What one serving of a dish can weigh. Outside this the ingredients do not
// describe the servings the row claims, and the weight is not trustworthy. The
// floor is low because portion-controlled snacks are real: a serving of a nut
// mix or two energy balls is 30-50 g, and the density check below is what
// catches a genuinely broken row.
const MIN_G_PER_SERVING = 30;
const MAX_G_PER_SERVING = 2000;

/** Below this the recompute agrees with what is stored; leave the row alone. */
const MEANINGFUL_CHANGE = 0.02;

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
  ingredients: any;
}

interface Update {
  id: string;
  total_weight_g: number;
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
      .select('id, title, servings, calories, protein, carbs, fats, total_weight_g, calories_per_100g, ingredients')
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

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

async function main() {
  console.log(APPLY ? 'MODE: APPLY (writing)\n' : 'MODE: DRY RUN (no writes)\n');

  const rows = await fetchAll();

  const updates: Update[] = [];
  const skipped = {
    noIngredients: 0,
    missingInputs: 0,
    unchanged: 0,
    densityOutOfBand: [] as string[],
    servingWeightImplausible: [] as string[],
    macrosImpossible: 0,
  };
  const rescued: string[] = [];
  const samples: string[] = [];
  const beforeDensity: number[] = [];
  const afterDensity: number[] = [];

  for (const r of rows) {
    const ings: any[] = Array.isArray(r.ingredients) ? r.ingredients : [];
    if (!ings.length) {
      skipped.noIngredients++;
      continue;
    }

    const cal = Number(r.calories);
    const srv = Number(r.servings);
    const stored = Number(r.total_weight_g);
    if (!(cal > 0) || !(srv > 0)) {
      skipped.missingInputs++;
      continue;
    }

    const computed = Math.round(batchWeightG(ings));
    if (!(computed > 0)) {
      skipped.missingInputs++;
      continue;
    }

    const gPerServing = computed / srv;
    if (gPerServing < MIN_G_PER_SERVING || gPerServing > MAX_G_PER_SERVING) {
      skipped.servingWeightImplausible.push(
        `    ${Math.round(gPerServing)} g/serving  (${computed} g / ${srv})  "${String(r.title).slice(0, 40)}"`,
      );
      continue;
    }

    const nextCal = round2(((cal * srv) / computed) * 100);
    if (nextCal < MIN_KCAL_PER_100G || nextCal > MAX_KCAL_PER_100G) {
      skipped.densityOutOfBand.push(
        `    ${nextCal} kcal/100g  (${cal} kcal x ${srv} srv / ${computed} g)  "${String(r.title).slice(0, 40)}"`,
      );
      continue;
    }

    const per100 = (perServing: unknown) => {
      const n = Number(perServing);
      if (!Number.isFinite(n) || n <= 0) return 0;
      return round2(((n * srv) / computed) * 100);
    };
    const nextProtein = per100(r.protein);
    const nextCarbs = per100(r.carbs);
    const nextFats = per100(r.fats);
    if (nextProtein + nextCarbs + nextFats > 100) {
      skipped.macrosImpossible++;
      continue;
    }

    if (stored > 0 && Math.abs(computed - stored) / stored < MEANINGFUL_CHANGE) {
      skipped.unchanged++;
      continue;
    }

    const wasShowing = stored > 0 ? round2(((cal * srv) / stored) * 100) : null;
    if (wasShowing != null) {
      beforeDensity.push(wasShowing);
      afterDensity.push(nextCal);
      if (wasShowing > MAX_KCAL_PER_100G || wasShowing < MIN_KCAL_PER_100G) {
        rescued.push(
          `    ${wasShowing} -> ${nextCal} kcal/100g   ${stored} -> ${computed} g   "${String(r.title).slice(0, 40)}"`,
        );
      }
    }
    if (samples.length < 12) {
      samples.push(
        `    ${wasShowing ?? '—'} -> ${nextCal} kcal/100g   weight ${stored || '—'} -> ${computed} g   "${String(r.title).slice(0, 40)}"`,
      );
    }

    updates.push({
      id: r.id,
      total_weight_g: computed,
      calories_per_100g: nextCal,
      protein_per_100g: nextProtein,
      carbs_per_100g: nextCarbs,
      fats_per_100g: nextFats,
    });
  }

  const total = rows.length;
  console.log('PLAN');
  console.log(`  rows examined:                ${total}`);
  console.log(`  to update:                    ${updates.length} (${pct(updates.length, total)})`);
  console.log(`  already within ${(MEANINGFUL_CHANGE * 100).toFixed(0)}%:          ${skipped.unchanged}`);
  console.log(`  no ingredients:               ${skipped.noIngredients}`);
  console.log(`  missing calories/servings:    ${skipped.missingInputs}`);
  console.log(`  serving weight implausible:   ${skipped.servingWeightImplausible.length}`);
  skipped.servingWeightImplausible.slice(0, 10).forEach((s) => console.log(s));
  console.log(`  density out of band:          ${skipped.densityOutOfBand.length}`);
  skipped.densityOutOfBand.slice(0, 10).forEach((s) => console.log(s));
  console.log(`  macros over 100 g/100g:       ${skipped.macrosImpossible}`);

  console.log(`\nrecipes that showed NO per-100 g figure and now can: ${rescued.length}`);
  rescued.slice(0, 12).forEach((s) => console.log(s));

  if (beforeDensity.length) {
    const band = (xs: number[]) =>
      `<50: ${xs.filter((n) => n < 50).length}   50-250: ${xs.filter((n) => n >= 50 && n < 250).length}   250-900: ${xs.filter((n) => n >= 250 && n < 900).length}   >=900: ${xs.filter((n) => n >= 900).length}`;
    console.log('\nkcal/100g OF THE ROWS BEING CHANGED');
    console.log(`  before  median ${median(beforeDensity).toFixed(0)}   ${band(beforeDensity)}`);
    console.log(`  after   median ${median(afterDensity).toFixed(0)}   ${band(afterDensity)}`);
  }

  if (samples.length) {
    console.log('\nSAMPLE CHANGES');
    samples.forEach((s) => console.log(s));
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
            total_weight_g: u.total_weight_g,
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
