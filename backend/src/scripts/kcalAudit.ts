/**
 * Read-only kcal audit for recipes_core.
 *
 * Answers, across the whole library:
 *   1. Which rows the app silently refuses to show a number for
 *   2. Which rows carry cap/default artifacts rather than computed values
 *   3. Whether the stored *_per_100g columns disagree with the derived value,
 *      and whether the disagreement really is a factor of `servings`
 *   4. Which rows are on the per-100g display basis vs the per-serving one
 *   5. What the maintained engine says versus what is stored, and which
 *      ingredient names it cannot resolve
 *
 * Writes nothing. Run: npx tsx src/scripts/kcalAudit.ts
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { calculateNutritionAndWeightFromIngredients } from '../services/nutritionCalculationService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// The bands the frontend actually enforces (frontend/src/utils/mealNutrition.ts).
const MIN_KCAL_PER_SERVING = 50;
const MAX_KCAL_PER_SERVING = 1500;
const MIN_KCAL_PER_100G = 5;
const MAX_KCAL_PER_100G = 900;

const pct = (n: number, total: number) => (total === 0 ? '0%' : `${((n / total) * 100).toFixed(1)}%`);

function normalizeIngredient(ing: any) {
  const name = typeof ing?.name === 'string' ? ing.name : (ing?.item ?? ing?.ingredient ?? '');
  const quantity = typeof ing?.quantity === 'number' ? ing.quantity : parseFloat(String(ing?.quantity ?? 1)) || 1;
  return { name: String(name).trim(), quantity, unit: String(ing?.unit ?? 'g').trim() || 'g' };
}

async function fetchAll() {
  const rows: any[] = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, servings, calories, protein, carbs, fats, total_weight_g, calories_per_100g, protein_per_100g, carbs_per_100g, fats_per_100g, ingredients, core_exclude, meal_type')
      .order('id', { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...data);
    offset += pageSize;
    process.stdout.write(`\r  Fetched ${rows.length} rows...`);
  }
  console.log('');
  return rows;
}

async function main() {
  const all = await fetchAll();
  const active = all.filter((r) => !r.core_exclude);
  const total = active.length;

  console.log(`\nTotal rows: ${all.length}   active (core_exclude=false): ${total}\n`);

  // ── 1. Rows the UI will not show a number for ──────────────────────────────
  const missing = active.filter((r) => !r.calories || r.calories <= 0);
  const tooHigh = active.filter((r) => Number(r.calories) > MAX_KCAL_PER_SERVING);
  const tooLow = active.filter((r) => Number(r.calories) > 0 && Number(r.calories) < MIN_KCAL_PER_SERVING);
  const placeholder = active.filter((r) => r.calories === 300 && r.protein === 20 && r.carbs === 30 && r.fats === 15);

  console.log('INVISIBLE / UNTRUSTED PER-SERVING FIGURES');
  console.log(`  calories missing or 0:        ${missing.length} (${pct(missing.length, total)})`);
  console.log(`  above ${MAX_KCAL_PER_SERVING} kcal/serving:     ${tooHigh.length} (${pct(tooHigh.length, total)})  <- blanked by the UI`);
  console.log(`  below ${MIN_KCAL_PER_SERVING} kcal/serving:       ${tooLow.length} (${pct(tooLow.length, total)})  <- blanked by the UI`);
  console.log(`  300/20/30/15 placeholder:     ${placeholder.length} (${pct(placeholder.length, total)})`);
  for (const r of tooHigh.slice(0, 10)) {
    console.log(`    ${r.calories} kcal x ${r.servings} srv  "${String(r.title).slice(0, 50)}"`);
  }

  // ── 2. Cap and default artifacts ───────────────────────────────────────────
  const near = (a: number, b: number, tol = 0.5) => Math.abs(a - b) <= tol;
  const capped500 = active.filter((r) => r.calories_per_100g != null && near(Number(r.calories_per_100g), 500));
  const default150 = active.filter((r) => r.calories_per_100g != null && near(Number(r.calories_per_100g), 150));
  const weight350 = active.filter((r) => r.total_weight_g != null && Number(r.total_weight_g) === (Number(r.servings) || 4) * 350);

  console.log('\nARTIFACTS RATHER THAN COMPUTED VALUES');
  console.log(`  calories_per_100g == 500:     ${capped500.length} (${pct(capped500.length, total)})  <- fixNutritionV2 density cap`);
  console.log(`  calories_per_100g == 150:     ${default150.length} (${pct(default150.length, total)})  <- recipeDataFix default`);
  console.log(`  total_weight_g == servings*350: ${weight350.length} (${pct(weight350.length, total)})  <- estimated, not from ingredients`);

  // ── 3. Stored vs derived per-100g ──────────────────────────────────────────
  let comparable = 0;
  let agrees = 0;
  let offByServings = 0;
  let other = 0;
  const otherSamples: string[] = [];
  const agreeServings = new Map<number, number>();
  // stored == calories/weight*100 (the servings factor left out) for every row?
  let matchesNoServingsFormula = 0;

  for (const r of active) {
    const cal = Number(r.calories);
    const srv = Number(r.servings);
    const wt = Number(r.total_weight_g);
    const stored = Number(r.calories_per_100g);
    if (!(cal > 0 && srv > 0 && wt > 0 && stored > 0)) continue;
    comparable++;
    const derived = ((cal * srv) / wt) * 100;
    const ratio = stored / derived;
    if (Math.abs(stored / ((cal / wt) * 100) - 1) <= 0.05) matchesNoServingsFormula++;
    if (Math.abs(ratio - 1) <= 0.05) {
      agrees++;
      agreeServings.set(srv, (agreeServings.get(srv) || 0) + 1);
    } else if (Math.abs(ratio * srv - 1) <= 0.05) offByServings++;
    else {
      other++;
      if (otherSamples.length < 10) {
        otherSamples.push(`    stored ${stored.toFixed(0)} vs derived ${derived.toFixed(0)} (x${ratio.toFixed(2)}) "${String(r.title).slice(0, 40)}"`);
      }
    }
  }

  console.log('\nSTORED calories_per_100g VS DERIVED (calories x servings / total_weight_g)');
  console.log(`  comparable rows:              ${comparable}`);
  console.log(`  agree within 5%:              ${agrees} (${pct(agrees, comparable)})`);
  console.log(`  stored low by exactly srv:    ${offByServings} (${pct(offByServings, comparable)})`);
  console.log(`  disagree some other way:      ${other} (${pct(other, comparable)})`);
  console.log(`  match calories/weight*100:    ${matchesNoServingsFormula} (${pct(matchesNoServingsFormula, comparable)})  <- one formula, servings omitted`);
  console.log(`  servings of the "agree" rows: ${[...agreeServings.entries()].sort((a, b) => a[0] - b[0]).map(([s, c]) => `${s}srv:${c}`).join(' ')}`);
  otherSamples.forEach((s) => console.log(s));

  // ── 3b. Are the two candidate densities physically plausible? ──────────────
  const histo = (values: number[], edges: number[]) => {
    const counts = new Array(edges.length + 1).fill(0);
    for (const v of values) {
      let i = 0;
      while (i < edges.length && v >= edges[i]) i++;
      counts[i]++;
    }
    const labels = edges.map((e, i) => (i === 0 ? `<${e}` : `${edges[i - 1]}-${e}`)).concat([`>=${edges[edges.length - 1]}`]);
    return labels.map((l, i) => `${l}: ${counts[i]}`).join('   ');
  };
  const derivedDensities: number[] = [];
  const storedDensities: number[] = [];
  for (const r of active) {
    const cal = Number(r.calories);
    const srv = Number(r.servings);
    const wt = Number(r.total_weight_g);
    if (cal > 0 && srv > 0 && wt > 0) derivedDensities.push(((cal * srv) / wt) * 100);
    if (r.calories_per_100g != null) storedDensities.push(Number(r.calories_per_100g));
  }
  const med = (xs: number[]) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const edges = [25, 50, 100, 150, 200, 300, 400];
  console.log('\nDENSITY PLAUSIBILITY (cooked mixed dishes are typically 80-200 kcal/100g)');
  console.log(`  derived  median ${med(derivedDensities).toFixed(0)} kcal/100g   ${histo(derivedDensities, edges)}`);
  console.log(`  stored   median ${med(storedDensities).toFixed(0)} kcal/100g   ${histo(storedDensities, edges)}`);

  // ── 4. Which display basis each row lands on ───────────────────────────────
  let per100gBasis = 0;
  let perServingBasis = 0;
  let noWeight = 0;
  let implausibleDensity = 0;

  for (const r of active) {
    const cal = Number(r.calories);
    const srv = Number(r.servings);
    const wt = Number(r.total_weight_g);
    if (!(wt > 0)) { noWeight++; perServingBasis++; continue; }
    if (!(cal > 0 && srv > 0)) { perServingBasis++; continue; }
    const density = ((cal * srv) / wt) * 100;
    if (density < MIN_KCAL_PER_100G || density > MAX_KCAL_PER_100G) { implausibleDensity++; perServingBasis++; }
    else per100gBasis++;
  }

  console.log('\nDISPLAY BASIS (what unit the card badge is quoted in)');
  console.log(`  "kcal/100g" basis:            ${per100gBasis} (${pct(per100gBasis, total)})`);
  console.log(`  "kcal per serving" fallback:  ${perServingBasis} (${pct(perServingBasis, total)})`);
  console.log(`    of which no total_weight_g: ${noWeight}`);
  console.log(`    of which density out of band: ${implausibleDensity}`);

  // ── 5. Maintained engine vs stored, and unresolved ingredients ─────────────
  const unresolvedCounts = new Map<string, number>();
  let engineRows = 0;
  let fullyResolved = 0;
  const deltas: number[] = [];
  const cleanDeltas: number[] = [];
  const worst: Array<{ delta: number; line: string }> = [];
  const engineWeightVsStored: number[] = [];

  for (const r of active) {
    const ings = Array.isArray(r.ingredients) ? r.ingredients.map(normalizeIngredient).filter((i: any) => i.name) : [];
    if (ings.length === 0) continue;
    engineRows++;
    const res = await calculateNutritionAndWeightFromIngredients(ings);
    for (const name of res.unresolvedNames) {
      const key = name.toLowerCase().trim();
      unresolvedCounts.set(key, (unresolvedCounts.get(key) || 0) + 1);
    }
    const clean = res.unresolvedNames.length === 0;
    if (clean) fullyResolved++;

    const srv = Math.max(1, Number(r.servings) || 4);
    const enginePerServing = res.totalCalories / srv;
    const stored = Number(r.calories);
    if (stored > 0 && enginePerServing > 0) {
      const delta = (enginePerServing - stored) / stored;
      deltas.push(delta);
      if (clean) cleanDeltas.push(delta);
      const line = `    stored ${Math.round(stored)} vs engine ${Math.round(enginePerServing)} kcal/srv (${(delta * 100).toFixed(0)}%)${clean ? ' [all resolved]' : ''} "${String(r.title).slice(0, 38)}"`;
      if (clean) worst.push({ delta: Math.abs(delta), line });
    }
    const storedWt = Number(r.total_weight_g);
    if (clean && storedWt > 0 && res.totalWeightG > 0) engineWeightVsStored.push(res.totalWeightG / storedWt);
    if (engineRows % 1000 === 0) process.stdout.write(`\r  Recomputed ${engineRows}...`);
  }
  console.log('');

  const summarize = (xs: number[], label: string) => {
    if (!xs.length) { console.log(`  ${label}: no rows`); return; }
    const s = [...xs].sort((a, b) => a - b);
    const median = s[Math.floor(s.length / 2)];
    const within20 = s.filter((d) => Math.abs(d) <= 0.2).length;
    const over50 = s.filter((d) => Math.abs(d) > 0.5).length;
    console.log(`  ${label}: n=${s.length}  median ${(median * 100).toFixed(1)}%  within20% ${within20} (${pct(within20, s.length)})  off>50% ${over50} (${pct(over50, s.length)})`);
  };

  console.log('\nMAINTAINED ENGINE VS STORED PER-SERVING KCAL');
  console.log(`  rows recomputed:              ${engineRows}`);
  console.log(`  all ingredients resolved:     ${fullyResolved} (${pct(fullyResolved, engineRows)})`);
  summarize(deltas, 'all rows            ');
  summarize(cleanDeltas, 'fully-resolved only ');
  const wtRatioMed = engineWeightVsStored.length
    ? [...engineWeightVsStored].sort((a, b) => a - b)[Math.floor(engineWeightVsStored.length / 2)]
    : 0;
  console.log(`  engine batch weight / stored total_weight_g (fully-resolved): median x${wtRatioMed.toFixed(2)}`);
  console.log('  worst fully-resolved disagreements:');
  worst.sort((a, b) => b.delta - a.delta);
  worst.slice(0, 12).forEach((w) => console.log(w.line));

  // ── 5b. Ingredient name hygiene ────────────────────────────────────────────
  // Names like "cooked buckwheat - 1200 g (42.33 oz)" carry the amount inside
  // the name, which no lookup can resolve and which duplicates the quantity
  // field it sits next to.
  const AMOUNT_IN_NAME = /\s[-–]\s*\d|\(\s*\d+(\.\d+)?\s*(oz|g|ml|kg|lb)\b/i;
  let rowsWithAmountInName = 0;
  let ingredientsWithAmountInName = 0;
  let rowsWithCommaQualifier = 0;
  const nameSamples: string[] = [];
  for (const r of active) {
    const ings = Array.isArray(r.ingredients) ? r.ingredients : [];
    let hitRow = false;
    let commaRow = false;
    for (const ing of ings) {
      const name = String(ing?.name ?? '');
      if (AMOUNT_IN_NAME.test(name)) {
        ingredientsWithAmountInName++;
        hitRow = true;
        if (nameSamples.length < 8) nameSamples.push(`    "${name}"  (quantity field: ${ing?.quantity} ${ing?.unit})`);
      }
      if (/,\s/.test(name)) commaRow = true;
    }
    if (hitRow) rowsWithAmountInName++;
    if (commaRow) rowsWithCommaQualifier++;
  }
  // Quantity coverage: an ingredient with no quantity is read as "1" by every
  // recalculation path, i.e. one gram of black beans.
  let ingTotal = 0;
  let ingNoQuantity = 0;
  let rowsAllQuantitiesMissing = 0;
  let rowsAnyQuantityMissing = 0;
  for (const r of active) {
    const ings = Array.isArray(r.ingredients) ? r.ingredients : [];
    if (!ings.length) continue;
    let miss = 0;
    for (const ing of ings) {
      ingTotal++;
      const q = ing?.quantity;
      const n = typeof q === 'number' ? q : parseFloat(String(q ?? ''));
      if (!Number.isFinite(n) || n <= 0) { ingNoQuantity++; miss++; }
    }
    if (miss > 0) rowsAnyQuantityMissing++;
    if (miss === ings.length) rowsAllQuantitiesMissing++;
  }
  console.log('\nQUANTITY COVERAGE (drives every ingredient-based recalculation)');
  console.log(`  ingredient entries total:               ${ingTotal}`);
  console.log(`  with no usable quantity:                ${ingNoQuantity} (${pct(ingNoQuantity, ingTotal)})  <- read as 1 unit`);
  console.log(`  rows with at least one missing:         ${rowsAnyQuantityMissing} (${pct(rowsAnyQuantityMissing, total)})`);
  console.log(`  rows with every quantity missing:       ${rowsAllQuantitiesMissing} (${pct(rowsAllQuantitiesMissing, total)})`);

  console.log('\nINGREDIENT NAME HYGIENE');
  console.log(`  rows with an amount inside a name:      ${rowsWithAmountInName} (${pct(rowsWithAmountInName, total)})`);
  console.log(`  such ingredient entries:                ${ingredientsWithAmountInName}`);
  console.log(`  rows with a "name, qualifier" form:     ${rowsWithCommaQualifier} (${pct(rowsWithCommaQualifier, total)})`);
  nameSamples.forEach((s) => console.log(s));

  console.log('\nTOP 40 UNRESOLVED INGREDIENT NAMES (add these to the engine first)');
  [...unresolvedCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .forEach(([name, count]) => console.log(`  ${String(count).padStart(5)}  ${name}`));

  // ── 6. Macro coherence ─────────────────────────────────────────────────────
  let macroChecked = 0;
  let macroOff = 0;
  for (const r of active) {
    const cal = Number(r.calories);
    const fromMacros = (Number(r.protein) || 0) * 4 + (Number(r.carbs) || 0) * 4 + (Number(r.fats) || 0) * 9;
    if (!(cal > 0 && fromMacros > 0)) continue;
    macroChecked++;
    if (Math.abs(fromMacros - cal) / cal > 0.3) macroOff++;
  }
  console.log('\nMACRO COHERENCE (4/4/9 vs stated calories)');
  console.log(`  checked:                      ${macroChecked}`);
  console.log(`  off by more than 30%:         ${macroOff} (${pct(macroOff, macroChecked)})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
