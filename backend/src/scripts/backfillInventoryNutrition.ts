/**
 * One pass over every inventory row: empty nutrition filled, legacy values
 * checked, unsafe storage noted. Dry run unless --apply.
 *
 *   npx tsx src/scripts/backfillInventoryNutrition.ts            # dry run, counts + report
 *   npx tsx src/scripts/backfillInventoryNutrition.ts --apply    # write
 *   ... --model                                                  # also ask the model for
 *                                                                  Premium users with AI
 *                                                                  allowed and budget left
 *
 * What it may write, and nothing else:
 *   - empty rows (all four values NULL): values + 'database' / 'estimated', or
 *     'unavailable', via nutrition/enrich.ts with its "still empty" guard
 *   - rows with values and no source (earlier lookups): 'database' + ref when a
 *     database agrees with the stored values; otherwise the flag
 *     'differs_from_reference'. The values themselves are never changed
 *   - suggested_location, when the location the row is in is unsafe for it
 *     (storage/classify.ts). `location` is never changed
 * Rows the user typed or scanned ('manual' / 'barcode' / 'ocr_label' with
 * values) are only counted; their quality flags come from the database trigger.
 *
 * Every row it writes is listed with its before and after values in the
 * report (default /tmp/inventory-nutrition-backfill-<time>.json), which is
 * what an undo would read.
 */

import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { supabase } from '../config/supabase.js';
import { ground } from '../nutrition/ground.js';
import { cleanIngredientName } from '../nutrition/backfill.js';
import {
  INVENTORY_NUTRITION_COLUMNS,
  decideRows,
  defaultCanUseModel,
  hasAnyValue,
  matchProblem,
  needsLookup,
  refForFood,
  writeDecision,
  type EnrichDecision,
  type InventoryNutritionRow,
} from '../nutrition/enrich.js';
import { classifyStorage, type StorageLocation } from '../storage/classify.js';
import type { GroundedFood } from '../nutrition/types.js';

const APPLY = process.argv.includes('--apply');
const MODEL = process.argv.includes('--model');
const REPORT = process.argv.find((a) => a.startsWith('--report='))?.slice(9) ?? `/tmp/inventory-nutrition-backfill-${Date.now()}.json`;

const USER_ENTERED = new Set(['manual', 'barcode', 'ocr_label']);
const LOCATIONS = new Set<StorageLocation>(['fridge', 'freezer', 'pantry', 'longTerm']);

type Row = InventoryNutritionRow & {
  location: string | null;
  is_open: boolean | null;
  quantity: number | string | null;
  unit: string | null;
  location_source: string | null;
  suggested_location: string | null;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Stored values agree with a database food: kcal within 10 % or 10, macros within 15 % or 2 g. */
export function agrees(row: Row, food: GroundedFood): boolean {
  const pairs: Array<[number | null, number, number, number]> = [
    [num(row.calories_per_100g), food.kcal_100g, 0.1, 10],
    [num(row.protein_per_100g), food.protein_100g, 0.15, 2],
    [num(row.carbs_per_100g), food.carbs_100g, 0.15, 2],
    [num(row.fat_per_100g), food.fat_100g, 0.15, 2],
  ];
  return pairs.every(([stored, ref, share, slack]) => stored !== null && Math.abs(stored - ref) <= Math.max(slack, ref * share));
}

async function loadRows(): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('inventory_items')
      .select(`${INVENTORY_NUTRITION_COLUMNS}, location, is_open, quantity, unit, location_source, suggested_location`)
      .order('id')
      .range(from, from + 999);
    if (error) throw error;
    out.push(...((data as Row[]) ?? []));
    if (!data || data.length < 1000) return out;
  }
}

async function languages(userIds: string[]): Promise<Map<string, string | null>> {
  const { data } = await supabase.from('user_settings').select('user_id, language').in('user_id', userIds);
  return new Map(((data as Array<{ user_id: string; language: string | null }>) ?? []).map((r) => [r.user_id, r.language]));
}

async function main() {
  const now = new Date();
  const rows = await loadRows();
  const report: Record<string, unknown[]> = { nutrition: [], legacy: [], storage: [] };
  const counts: Record<string, number> = {};
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);

  // ── Nutrition: empty rows ────────────────────────────────────────────────
  const byUser = new Map<string, Row[]>();
  for (const row of rows) {
    if (hasAnyValue(row)) continue;
    const early = needsLookup(row, now);
    if (early) {
      bump(`empty.${early.kind}`);
      continue;
    }
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);
  }
  const langs = await languages([...byUser.keys()]);
  for (const [userId, list] of byUser) {
    const decisions = await decideRows(list, { userId, language: langs.get(userId) ?? null }, {
      canUseModel: MODEL ? defaultCanUseModel : async () => false,
    });
    for (const row of list) {
      const d: EnrichDecision = decisions.get(row.id) ?? { kind: 'retry_later' };
      bump(`empty.${d.kind}${d.kind === 'filled' ? `.${d.source}` : ''}`);
      const after = APPLY ? await writeDecision(supabase, row, d, now) : null;
      report.nutrition.push({
        id: row.id,
        name: row.name,
        before: { nutrition_source: row.nutrition_source, nutrition_checked_at: row.nutrition_checked_at },
        decision: d,
        written: APPLY ? Boolean(after) : false,
      });
    }
  }

  // ── Nutrition: values with no source (earlier lookups) ───────────────────
  for (const row of rows) {
    if (!hasAnyValue(row)) continue;
    if (row.nutrition_source && USER_ENTERED.has(row.nutrition_source)) {
      bump(`values.${row.nutrition_source}.protected`);
      continue;
    }
    if (row.nutrition_source) {
      bump(`values.${row.nutrition_source}`);
      continue;
    }
    let outcome = await ground({ name: row.name, userId: row.user_id });
    const cleaned = cleanIngredientName(row.name);
    if (outcome.status !== 'matched' && cleaned && cleaned !== row.name.toLowerCase()) {
      outcome = await ground({ name: cleaned, userId: row.user_id });
    }
    const match = outcome.status === 'matched' && !matchProblem(row.name, row.category, outcome.food) ? outcome.food : null;
    // One brand's pack disagreeing with another's says nothing; a generic reference does.
    const generic = outcome.status === 'matched' && outcome.via !== 'holo_db';
    const verdict = match && agrees(row, match) ? 'labelled_database' : match && generic ? 'differs_from_reference' : 'no_reference';
    bump(`values.null.${verdict}`);
    const patch: Record<string, unknown> =
      verdict === 'labelled_database'
        ? { nutrition_source: 'database', nutrition_ref: refForFood(match!), nutrition_checked_at: now.toISOString() }
        : verdict === 'differs_from_reference'
          ? { nutrition_flags: [...new Set([...(row.nutrition_flags ?? []), 'differs_from_reference'])], nutrition_checked_at: now.toISOString() }
          : { nutrition_checked_at: now.toISOString() };
    let written = false;
    if (APPLY) {
      const { data, error } = await supabase
        .from('inventory_items')
        .update(patch)
        .eq('id', row.id)
        .is('nutrition_source', null)
        .eq('calories_per_100g', row.calories_per_100g)
        .select('id');
      if (error) throw error;
      written = (data?.length ?? 0) > 0;
    }
    report.legacy.push({
      id: row.id,
      name: row.name,
      stored: { kcal: row.calories_per_100g, protein: row.protein_per_100g, carbs: row.carbs_per_100g, fat: row.fat_per_100g },
      reference: match ? { ref: refForFood(match), kcal: match.kcal_100g, protein: match.protein_100g, carbs: match.carbs_100g, fat: match.fat_100g } : null,
      verdict,
      before: { nutrition_source: row.nutrition_source, nutrition_flags: row.nutrition_flags, nutrition_checked_at: row.nutrition_checked_at },
      patch,
      written,
    });
  }

  // ── Storage: suggestions only ────────────────────────────────────────────
  for (const row of rows) {
    const location = row.location as StorageLocation | null;
    if (!location || !LOCATIONS.has(location)) {
      bump('storage.unknown_location');
      continue;
    }
    const decision = classifyStorage({
      name: row.name,
      category: row.category,
      isOpen: row.is_open,
      quantity: num(row.quantity),
      unit: row.unit,
      userLocation: location,
    });
    const auto = classifyStorage({ name: row.name, category: row.category, isOpen: row.is_open, quantity: num(row.quantity), unit: row.unit });
    if (auto.location !== location) bump(`storage.auto_differs.${location}->${auto.location}`);
    const suggestion = decision.suggestedLocation;
    if ((row.suggested_location ?? null) === suggestion) {
      bump(suggestion ? 'storage.suggestion_unchanged' : 'storage.ok');
      continue;
    }
    bump(suggestion ? `storage.suggest.${location}->${suggestion}` : 'storage.suggestion_cleared');
    let written = false;
    if (APPLY) {
      const { data, error } = await supabase
        .from('inventory_items')
        .update({ suggested_location: suggestion })
        .eq('id', row.id)
        .eq('location', location)
        .select('id');
      if (error) throw error;
      written = (data?.length ?? 0) > 0;
    }
    report.storage.push({ id: row.id, name: row.name, category: row.category, location, is_open: row.is_open, before: row.suggested_location, suggestion, written });
  }

  writeFileSync(REPORT, JSON.stringify({ apply: APPLY, model: MODEL, at: now.toISOString(), rows: rows.length, counts, ...report }, null, 2));
  console.log(JSON.stringify({ apply: APPLY, model: MODEL, rows: rows.length, counts: Object.fromEntries(Object.entries(counts).sort()), report: REPORT }, null, 2));
}

main().catch((err) => {
  console.error('backfill failed:', err?.code ?? err?.message ?? err);
  process.exit(1);
});
