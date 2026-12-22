/**
 * Fills public.product_facts for Holo Academy (spec section 25, decision 1):
 * storage place, storage note and shelf life from USDA FSIS FoodKeeper, and
 * the FDC reference, fibre, sugars and comparison group from USDA FoodData
 * Central. Every row carries its source and source_ref; a product without a
 * source gets no row.
 *
 * Dry run by default: reads the catalog with the public anon key, writes
 * nothing, prints counts and samples, and saves the full row list as a report.
 * `--apply` upserts with the service role, then deletes this script's older
 * rows that the run no longer produces.
 *
 *   cd backend
 *   NODE_OPTIONS=--max-old-space-size=4096 npx tsx src/scripts/importProductFacts.ts
 *   NODE_OPTIONS=--max-old-space-size=4096 npx tsx src/scripts/importProductFacts.ts --apply
 *
 * Flags: --apply  --fdc-dir PATH (default /tmp/holo-fdc)
 *        --report PATH (default /tmp/product-facts-<ts>.json)  --samples N (default 10)
 *
 * Env (backend/.env): SUPABASE_URL, SUPABASE_ANON_KEY (dry run),
 * SUPABASE_SERVICE_ROLE_KEY (--apply only).
 *
 * FoodKeeper is read from the pinned copy in src/data, because fsis.usda.gov
 * refuses requests from some networks. The FDC files are downloaded once into
 * --fdc-dir and checked against their SHA-256 before use.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, explicitFdcIds, fdcFacts, matchCatalog, parseFdc, type CatalogEntry, type FdcFood } from '../academy/facts/fdc.js';
import { foodkeeperFacts, FOODKEEPER_VERSION, fkName, parseFoodKeeper, type FactRowDraft } from '../academy/facts/foodkeeper.js';
import { FOODKEEPER_MAP } from '../academy/facts/foodkeeperMap.js';
import { PRODUCT_FACT_KEYS, PRODUCT_FACT_SOURCES } from '../academy/types.js';

dotenv.config();

const HERE = dirname(fileURLToPath(import.meta.url));
const FOODKEEPER_FILE = resolve(HERE, '../data/foodkeeper-v128.json');
const FOODKEEPER_SHA256 = 'e43c7c2b43688cc3080042f1d4ce91d3c4e5f2a46b6c1ba0f904c2b01c377bed';
const FDC_ID_MIGRATIONS = [
  '20261020150000_ingredient_catalog_usda_fill.sql',
  '20261109150000_ingredient_catalog_raw_values.sql',
].map((f) => resolve(HERE, '../../../supabase/migrations', f));
const FDC_BASE = 'https://fdc.nal.usda.gov/fdc-datasets/';
const FDC_FILES = [
  { zip: 'FoodData_Central_sr_legacy_food_json_2018-04.zip', dataset: 'sr_legacy', release: '2018-04', sha256: '0fe8ae486a2c8eb42cb96413f058deb51863a46c8fb8eeb4b1fb45006dd338ef' },
  { zip: 'FoodData_Central_foundation_food_json_2026-10-29.zip', dataset: 'foundation', release: '2026-10-29', sha256: 'dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579' },
  { zip: 'FoodData_Central_foundation_food_json_2026-04-30.zip', dataset: 'foundation', release: '2026-04-30', sha256: '186e988ec542e913f51ef62b86a47758e8cdd0d1dc3889e7b055581f3c09c77a' },
] as const;
const SOURCES = ['usda_fsis_foodkeeper', 'usda_fdc'] as const;
const BATCH = 500;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const APPLY = process.argv.includes('--apply');
const FDC_DIR = arg('fdc-dir') ?? '/tmp/holo-fdc';
const REPORT = arg('report') ?? `/tmp/product-facts-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
const SAMPLES = Number(arg('samples') ?? 10);

const sha256 = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

function fail(message: string): never {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

async function loadFdc(): Promise<FdcFood[]> {
  mkdirSync(FDC_DIR, { recursive: true });
  const foods: FdcFood[] = [];
  for (const f of FDC_FILES) {
    const zipPath = join(FDC_DIR, f.zip);
    const jsonPath = zipPath.replace(/\.zip$/, '.json');
    if (!existsSync(zipPath)) {
      console.log(`  downloading ${f.zip}`);
      const res = await fetch(FDC_BASE + f.zip);
      if (!res.ok) fail(`FDC download ${f.zip}: HTTP ${res.status}`);
      writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
    }
    if (sha256(readFileSync(zipPath)) !== f.sha256) fail(`${f.zip} does not match its pinned SHA-256; delete it and re-run`);
    if (!existsSync(jsonPath)) execFileSync('unzip', ['-o', '-q', zipPath, '-d', FDC_DIR]);
    if (!existsSync(jsonPath)) fail(`${f.zip} did not unpack to ${jsonPath}`);
    foods.push(...parseFdc(JSON.parse(readFileSync(jsonPath, 'utf8')), f.dataset, f.release));
  }
  return foods;
}

async function loadCatalog(db: SupabaseClient): Promise<CatalogEntry[]> {
  const out: CatalogEntry[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('ingredient_catalog')
      .select('canonical_key,name_en,search_en:search_i18n->>en,kcal_per_100g,protein_per_100g,fat_per_100g,carbs_per_100g')
      .order('canonical_key')
      .range(from, from + 999);
    if (error) fail(`ingredient_catalog: ${error.message}`);
    out.push(...((data ?? []) as unknown as CatalogEntry[]));
    if (!data || data.length < 1000) return out;
  }
}

function tally<T>(items: readonly T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of items) out[key(t)] = (out[key(t)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Round-robin over the fact types, at fixed spread-out positions, so a re-run
 * shows the same rows. Drawn from the everyday products FoodKeeper covers.
 */
function samples(rows: readonly FactRowDraft[], n: number): FactRowDraft[] {
  const everyday = rows.filter((r) => r.product_key in FOODKEEPER_MAP);
  const groups = PRODUCT_FACT_KEYS.map((k) => everyday.filter((r) => r.fact_key === k)).filter((g) => g.length > 0);
  const out = new Set<FactRowDraft>();
  for (let round = 0; out.size < n && round < 20; round++) {
    for (const g of groups) {
      if (out.size < n) out.add(g[Math.floor(g.length * ((0.37 + round * 0.618) % 1))]);
    }
  }
  return [...out];
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = APPLY ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_ANON_KEY;
  if (!url || !key) fail(`set SUPABASE_URL and ${APPLY ? 'SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_ANON_KEY'}`);
  const db = createClient(url, key, { auth: { persistSession: false } });
  console.log(APPLY ? 'APPLY: writing public.product_facts' : 'DRY RUN: nothing is written');

  const fkRaw = readFileSync(FOODKEEPER_FILE);
  if (sha256(fkRaw) !== FOODKEEPER_SHA256) fail('src/data/foodkeeper-v128.json does not match its pinned SHA-256');
  const foodkeeper = parseFoodKeeper(JSON.parse(fkRaw.toString('utf8')));
  if (foodkeeper.version !== FOODKEEPER_VERSION) fail(`FoodKeeper data version ${foodkeeper.version}, expected ${FOODKEEPER_VERSION}`);

  console.log('Loading FDC …');
  const index = buildIndex(await loadFdc());
  const explicit = new Map(FDC_ID_MIGRATIONS.flatMap((f) => [...explicitFdcIds(readFileSync(f, 'utf8'))]));
  console.log('Loading ingredient_catalog …');
  const catalog = await loadCatalog(db);
  const byKey = new Map(catalog.map((c) => [c.canonical_key, c]));

  const unknownKeys = Object.keys(FOODKEEPER_MAP).filter((k) => !byKey.has(k));
  const unknownIds = Object.entries(FOODKEEPER_MAP).filter(([, id]) => !foodkeeper.products.has(id));
  if (unknownKeys.length || unknownIds.length) {
    fail(`FOODKEEPER_MAP: keys not in the catalog ${unknownKeys.join(', ') || '-'}; FoodKeeper ids not in v${FOODKEEPER_VERSION} ${unknownIds.map(([k, id]) => `${k}:${id}`).join(', ') || '-'}`);
  }

  const rows: FactRowDraft[] = [];
  for (const [productKey, id] of Object.entries(FOODKEEPER_MAP)) rows.push(...foodkeeperFacts(productKey, foodkeeper.products.get(id)!));
  const fdcOutcomes: { key: string; outcome: string }[] = [];
  for (const entry of catalog) {
    const m = matchCatalog(entry, index, explicit);
    fdcOutcomes.push({ key: entry.canonical_key, outcome: 'miss' in m ? m.miss : m.match });
    if (!('miss' in m)) rows.push(...fdcFacts(entry, m.food, m.match));
  }

  for (const r of rows) {
    if (!PRODUCT_FACT_KEYS.includes(r.fact_key) || !PRODUCT_FACT_SOURCES.includes(r.source) || !r.source_ref) {
      fail(`invalid row ${JSON.stringify(r)}`);
    }
  }
  const seen = new Set<string>();
  for (const r of rows) {
    const k = `${r.product_key}|${r.fact_key}`;
    if (seen.has(k)) fail(`duplicate ${k}`);
    seen.add(k);
  }

  const verifiedAt = new Date().toISOString();
  const products = new Set(rows.map((r) => r.product_key));
  const fkRows = rows.filter((r) => r.source === 'usda_fsis_foodkeeper');
  const fdcRefs = rows.filter((r) => r.fact_key === 'fdc_ref');
  const summary = {
    catalog_rows: catalog.length,
    products_with_a_fact: products.size,
    rows: rows.length,
    per_fact: tally(rows, (r) => r.fact_key),
    per_source: tally(rows, (r) => r.source),
    per_fact_and_source: tally(rows, (r) => `${r.fact_key} · ${r.source}`),
    foodkeeper: {
      products_mapped: Object.keys(FOODKEEPER_MAP).length,
      storage_place: tally(fkRows.filter((r) => r.fact_key === 'storage_place'), (r) => String(r.value_json.place)),
      shelf_status: tally(fkRows.filter((r) => r.fact_key.startsWith('shelf_')), (r) => `${r.fact_key} · ${r.value_json.status}`),
      shelf_with_a_tip: fkRows.filter((r) => r.fact_key.startsWith('shelf_') && r.value_json.qualified).length,
    },
    fdc: {
      outcome: tally(fdcOutcomes, (o) => o.outcome),
      plain: tally(fdcRefs, (r) => (r.value_json.plain ? 'plain' : 'other form')),
      dataset: tally(fdcRefs, (r) => `${r.value_json.dataset} ${r.value_json.release}`),
      compare_groups: Object.keys(tally(rows.filter((r) => r.fact_key === 'compare_group'), (r) => String(r.value_json.group))).length,
    },
  };

  console.log('\n' + JSON.stringify(summary, null, 2));
  console.log(`\n${SAMPLES} sample rows:`);
  for (const r of samples(rows, SAMPLES)) console.log(JSON.stringify(r));

  writeFileSync(
    REPORT,
    JSON.stringify(
      {
        summary,
        foodkeeper_pairs: Object.entries(FOODKEEPER_MAP).map(([k, id]) => ({ product_key: k, name_en: byKey.get(k)?.name_en, foodkeeper_id: id, foodkeeper_name: fkName(foodkeeper.products.get(id)!) })),
        fdc_outcomes: fdcOutcomes,
        rows,
      },
      null,
      1,
    ),
  );
  console.log(`\nFull report: ${REPORT}`);

  if (!APPLY) {
    console.log('\nDry run done. Re-run with --apply to write.');
    return;
  }

  const payload = rows.map((r) => ({ ...r, verified_at: verifiedAt }));
  for (let i = 0; i < payload.length; i += BATCH) {
    const { error } = await db.from('product_facts').upsert(payload.slice(i, i + BATCH), { onConflict: 'product_key,fact_key' });
    if (error) fail(`upsert rows ${i}–${i + BATCH}: ${error.message}`);
  }
  const { error: staleError, count: removed } = await db
    .from('product_facts')
    .delete({ count: 'exact' })
    .in('source', [...SOURCES])
    .lt('verified_at', verifiedAt);
  if (staleError) fail(`removing stale rows: ${staleError.message}`);
  const { count } = await db.from('product_facts').select('*', { count: 'exact', head: true });
  console.log(`\nWrote ${payload.length} rows, removed ${removed ?? 0} stale rows. product_facts now holds ${count} rows.`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
