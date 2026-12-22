/**
 * S3b — recompute recipes_core per-serving nutrition from database values.
 *
 * Dry run by default: reads the rows, grounds the distinct ingredient names
 * (foods_cache → FatSecret → ingredient_catalog whole-alias match; without
 * FatSecret keys only the catalog is used; OFF is barcode-only so it does not apply here),
 * decides every recipe with `nutrition/backfill.ts` and prints a report. Writes
 * nothing unless `--apply`. Never touches rows with nutrition_source='editorial'
 * and never rewrites the legacy calories/protein/carbs/fats columns.
 *
 *   npx tsx src/scripts/nutritionBackfill.ts                       # plan + dry run, uses network up to the budget
 *   npx tsx src/scripts/nutritionBackfill.ts --no-network          # plan only, cache hits only
 *   npx tsx src/scripts/nutritionBackfill.ts --apply --budget 4500 # write db_computed rows
 *   npx tsx src/scripts/nutritionBackfill.ts --apply --recompute   # also redo existing db_computed rows
 *
 * Flags: --apply  --no-network  --no-fatsecret  --recompute  --limit N  --offset N  --budget N
 *        --region XX  --report PATH (default /tmp/nutrition-backfill-<ts>.json)
 *
 * Keys in nutrition/recipeRefs.ts are read from their reviewed USDA row in
 * public.products and never grounded; a product-base (OFF) hit for any other
 * key counts only if trustOutcome() accepts it. --no-fatsecret skips FatSecret
 * (catalog and product base only), for a machine outside its IP allow-list.
 *
 * Quota: each distinct ingredient name costs one foods.search (plus a food.get
 * for the minority of hits without a 100 g serving). The run stops grounding new
 * names once `--budget` provider calls were made in this run; recipes that still
 * need names are reported as coverage_low and picked up on the next day's run,
 * since foods_cache remembers what was grounded (FATSECRET_STORABLE_NUTRITION
 * must be true for FatSecret rows to persist between runs — see ledger S3).
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { writeFileSync } from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import {
  collectIngredientKeys,
  cookedKey,
  decideRecipe,
  emptySkips,
  quotaPlan,
  trustOutcome,
  usdaOutcome,
  USDA_PRODUCT_COLUMNS,
  type BackfillReport,
  type RecipeRow,
  type UsdaProductRow,
} from '../nutrition/backfill.js';
import { COOKED_REFS, RECIPE_INGREDIENT_REFS, type UsdaRef } from '../nutrition/recipeRefs.js';
import { fatsecretConfig, fatsecretConfigured } from '../nutrition/config.js';
import { groundByName, readFoodsCacheByName } from '../nutrition/ground.js';
import { isGrounded, type GroundOutcome } from '../nutrition/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
function opt(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const APPLY = flag('apply');
const NO_NETWORK = flag('no-network');
const NO_FATSECRET = flag('no-fatsecret');
const RECOMPUTE = flag('recompute');
const LIMIT = Number(opt('limit') ?? 0) || 0;
const OFFSET = Number(opt('offset') ?? 0) || 0;
const BUDGET = Number(opt('budget') ?? 4500) || 4500;
const REGION = opt('region') ?? fatsecretConfig().region ?? undefined;
const REPORT = opt('report') ?? `/tmp/nutrition-backfill-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
const BATCH = 500;

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (names only; values come from .env).');
  process.exit(2);
}
const supabase = createClient(supabaseUrl, serviceKey);

async function loadRows(): Promise<RecipeRow[]> {
  const rows: RecipeRow[] = [];
  let from = OFFSET;
  while (true) {
    let q = supabase
      .from('recipes_core')
      .select('id, title, servings, ingredients, nutrition_source')
      .order('id', { ascending: true })
      .range(from, from + BATCH - 1);
    if (!RECOMPUTE) q = q.or('nutrition_source.is.null,nutrition_source.eq.model');
    const { data, error } = await q;
    if (error) throw new Error(`recipes_core read failed: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as RecipeRow[]));
    if (LIMIT && rows.length >= LIMIT) return rows.slice(0, LIMIT);
    if (data.length < BATCH) break;
    from += BATCH;
  }
  return rows;
}

/** Outcomes for every reviewed key and cooked reference, read from their USDA rows. */
async function loadReviewedRefs(): Promise<Map<string, GroundOutcome>> {
  const entries: Array<[string, UsdaRef]> = [
    ...Object.entries(RECIPE_INGREDIENT_REFS),
    ...Object.entries(COOKED_REFS).map(([key, ref]) => [cookedKey(key), ref] as [string, UsdaRef]),
  ];
  const ids = [...new Set(entries.map(([, ref]) => ref.id))];
  const { data, error } = await supabase
    .from('products')
    .select(USDA_PRODUCT_COLUMNS)
    .eq('source', 'usda')
    .in('id', ids);
  if (error) throw new Error(`products read failed: ${error.message}`);
  const byId = new Map(((data ?? []) as UsdaProductRow[]).map((r) => [r.id, r]));
  const out = new Map<string, GroundOutcome>();
  for (const [key, ref] of entries) {
    const outcome = usdaOutcome(ref, byId.get(ref.id));
    if (outcome.status !== 'matched') console.error(`[backfill] reviewed row missing for "${key}" (${ref.row}); the key stays unmatched`);
    out.set(key, outcome);
  }
  return out;
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  console.log(`[backfill] mode=${APPLY ? 'apply' : 'dry-run'} network=${!NO_NETWORK} budget=${BUDGET} region=${REGION ?? '-'}`);
  if (!NO_NETWORK && !fatsecretConfigured()) {
    console.log('[backfill] FATSECRET_CLIENT_ID / FATSECRET_CLIENT_SECRET not set; grounding from ingredient_catalog only.');
  }

  const rows = await loadRows();
  const keyCounts = collectIngredientKeys(rows);
  console.log(`[backfill] ${rows.length} recipes, ${keyCounts.size} distinct ingredient names`);

  // Phase 0: reviewed USDA rows (recipeRefs.ts), never grounded by name.
  const outcomes = new Map<string, GroundOutcome>();
  const refs = await loadReviewedRefs();
  for (const [key, outcome] of refs) outcomes.set(key, outcome);
  console.log(`[backfill] ${refs.size} reviewed references loaded`);

  // Phase 1: what is already in foods_cache (no provider calls).
  const now = new Date();
  let cached = 0;
  for (const key of keyCounts.keys()) {
    if (outcomes.has(key)) continue;
    const hit = await readFoodsCacheByName(supabase, key, now).catch(() => null);
    if (hit && isGrounded(hit)) {
      const outcome = trustOutcome(key, { status: 'matched', food: hit, via: 'cache' });
      if (outcome.status === 'matched') {
        outcomes.set(key, outcome);
        cached++;
      }
    }
  }
  const plan = quotaPlan(rows.length, keyCounts.size, cached, BUDGET);
  console.log(`[backfill] plan: ${plan.alreadyCached} cached, ${plan.toLookUp} to look up, ~${plan.estimatedCalls} calls, ~${plan.daysNeeded} day(s) at ${BUDGET}/day`);

  // Phase 2: ground the rest, most frequent names first, until the budget is spent.
  let providerCalls = 0;
  let budgetExhausted = false;
  const countingFetch: typeof fetch = async (input, init) => {
    providerCalls++;
    return fetch(input, init);
  };
  if (!NO_NETWORK) {
    const pending = [...keyCounts.entries()].filter(([k]) => !outcomes.has(k)).sort((a, b) => b[1] - a[1]);
    for (const [key] of pending) {
      if (providerCalls >= BUDGET) {
        budgetExhausted = true;
        break;
      }
      const outcome = await groundByName(
        { name: key, region: REGION },
        { supabase, fatsecretDeps: { fetch: countingFetch }, ...(NO_FATSECRET ? { fatsecretEnabled: false } : {}) },
      );
      outcomes.set(key, trustOutcome(key, outcome));
      if (outcomes.size % 500 === 0) console.log(`[backfill] ${providerCalls} provider calls, ${outcomes.size}/${keyCounts.size} names decided`);
    }
  }

  // Phase 3: decide and (optionally) write.
  const skipped = emptySkips();
  const unmatchedCounts = new Map<string, number>();
  let computed = 0;
  let written = 0;
  for (const row of rows) {
    const decision = decideRecipe(row, outcomes);
    for (const u of decision.unmatched) unmatchedCounts.set(u, (unmatchedCounts.get(u) ?? 0) + 1);
    if (decision.status === 'skipped') {
      skipped[decision.reason]++;
      continue;
    }
    computed++;
    if (!APPLY) continue;
    const { error } = await supabase
      .from('recipes_core')
      .update({
        kcal_per_serving: decision.perServing.kcal,
        protein_g_per_serving: decision.perServing.protein_g,
        carbs_g_per_serving: decision.perServing.carbs_g,
        fat_g_per_serving: decision.perServing.fat_g,
        nutrition_source: 'db_computed',
        nutrition_computed_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .neq('nutrition_source', 'editorial');
    if (error) console.error(`[backfill] write failed for ${row.id}: ${error.message}`);
    else written++;
  }

  const report: BackfillReport = {
    mode: APPLY ? 'apply' : 'dry-run',
    startedAt,
    finishedAt: new Date().toISOString(),
    scanned: rows.length,
    computed,
    written,
    skipped,
    providerCalls,
    budgetExhausted,
    topUnmatched: [...unmatchedCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([key, recipes]) => ({ key, recipes })),
    plan,
  };
  writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.log(`[backfill] computed ${computed}/${rows.length}, written ${written}, provider calls ${providerCalls}${budgetExhausted ? ' (budget exhausted)' : ''}`);
  console.log(`[backfill] skipped: ${Object.entries(skipped).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  console.log(`[backfill] report → ${REPORT}`);
}

main().catch((err) => {
  console.error('[backfill] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
