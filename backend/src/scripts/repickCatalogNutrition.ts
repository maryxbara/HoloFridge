/**
 * Re-pick ingredient_catalog nutrition from USDA rows in public.products with
 * the stricter rule in nutrition/catalogRepick.ts (8 Oct 2026).
 *
 * Dry run by default: prints a summary and writes a before/after report.
 * Writes only with --apply: items that had no value, and items whose current
 * row is an excluded kind (see decide()); names, translations and aliases are
 * never touched.
 *
 *   npx tsx src/scripts/repickCatalogNutrition.ts                 # report only
 *   npx tsx src/scripts/repickCatalogNutrition.ts --apply         # write the report's changes
 *
 * Flags: --apply  --report PATH (default /tmp/catalog-repick-<ts>.json)
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { writeFileSync } from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { decide, pickRow, type UsdaRow } from '../nutrition/catalogRepick.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const APPLY = process.argv.includes('--apply');
const reportIdx = process.argv.indexOf('--report');
const REPORT = reportIdx >= 0 ? process.argv[reportIdx + 1] : `/tmp/catalog-repick-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
const PAGE = 1000;

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (names only; values come from .env).');
  process.exit(2);
}
const supabase = createClient(supabaseUrl, serviceKey);

interface CatalogItem {
  id: string;
  canonical_key: string;
  name_en: string;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
}

async function readAll<T>(table: string, columns: string, filter?: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select(columns).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table} read failed: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

const n = (v: unknown): number | null => (v == null ? null : Number(v));

/**
 * Items whose right USDA row depends on what the user means (green or ripe
 * olives, dry or cooked beans, pork or turkey sausage): left as they are.
 */
const AMBIGUOUS = new Set(['olives', 'olive', 'beans', 'sausages', 'sausage', 'soup', 'maple', 'pectin']);

async function main(): Promise<void> {
  const usda = (await readAll<UsdaRow>('products', 'id, name, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g', (q) => q.eq('source', 'usda'))).map((r) => ({
    ...r,
    kcal_per_100g: n(r.kcal_per_100g),
    protein_per_100g: n(r.protein_per_100g),
    fat_per_100g: n(r.fat_per_100g),
    carbs_per_100g: n(r.carbs_per_100g),
  }));
  const catalog = await readAll<CatalogItem>('ingredient_catalog', 'id, canonical_key, name_en, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g');
  console.log(`[repick] mode=${APPLY ? 'apply' : 'dry-run'} usda=${usda.length} catalog=${catalog.length}`);

  const changes: any[] = [];
  const kept: Record<string, number> = {};
  const unknownSource: any[] = [];
  for (const item of catalog) {
    const current = { kcal_per_100g: n(item.kcal_per_100g), protein_per_100g: n(item.protein_per_100g), fat_per_100g: n(item.fat_per_100g), carbs_per_100g: n(item.carbs_per_100g) };
    if (AMBIGUOUS.has(item.canonical_key)) {
      kept.ambiguous = (kept.ambiguous ?? 0) + 1;
      continue;
    }
    const d = decide(item.name_en, current, usda);
    if (d.action === 'keep') {
      kept[d.reason] = (kept[d.reason] ?? 0) + 1;
      if (d.reason === 'source_unknown') {
        const p = pickRow(item.name_en, usda);
        if (p) unknownSource.push({ key: item.canonical_key, name: item.name_en, kcal: current.kcal_per_100g, pick_kcal: p.row.kcal_per_100g, pick_row: p.row.name });
      }
      continue;
    }
    const r = d.pick.row;
    changes.push({
      id: item.id,
      key: item.canonical_key,
      name: item.name_en,
      kind: d.action === 'fill' ? 'filled' : 'changed',
      old: { kcal: current.kcal_per_100g, protein: current.protein_per_100g, fat: current.fat_per_100g, carbs: current.carbs_per_100g },
      old_row: d.source,
      new: { kcal: r.kcal_per_100g, protein: r.protein_per_100g, fat: r.fat_per_100g, carbs: r.carbs_per_100g },
      usda_row: r.name,
      usda_id: r.id,
      tier: d.pick.tier,
      pool: d.pick.pool,
    });
  }

  let written = 0;
  if (APPLY) {
    for (const c of changes) {
      const { error } = await supabase
        .from('ingredient_catalog')
        .update({ kcal_per_100g: c.new.kcal, protein_per_100g: c.new.protein, fat_per_100g: c.new.fat, carbs_per_100g: c.new.carbs, updated_at: new Date().toISOString() })
        .eq('id', c.id);
      if (error) console.error(`[repick] write failed for ${c.key}: ${error.message}`);
      else written++;
    }
  }

  writeFileSync(REPORT, JSON.stringify({ mode: APPLY ? 'apply' : 'dry-run', catalog: catalog.length, kept, changes, unknownSource, written }, null, 2));
  const changed = changes.filter((c) => c.kind === 'changed').length;
  console.log(`[repick] changed ${changed}, filled ${changes.length - changed}, kept ${JSON.stringify(kept)}, written ${written}`);
  console.log(`[repick] report → ${REPORT}`);
}

main().catch((err) => {
  console.error('[repick] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
