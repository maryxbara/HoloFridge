/**
 * Holo Academy content check (spec 15.1): counts the valid L1, L2 and L3
 * questions per template, track and level, lists the products left out and
 * why, prints samples, and exits 1 when a template is below its 1.3 minimum
 * (60 L1, 60 L2, 80 L3). backend/tests/academy/contentCheck.test.ts runs the
 * same check in CI on the local sources. It also checks the v2 tasks and level
 * exams (taskQuestions.json) and that the backend copy matches the app's.
 *
 *   cd backend
 *   npx tsx src/scripts/academyContentCheck.ts                    # production product_facts
 *   npx tsx src/scripts/academyContentCheck.ts --local            # pinned FoodKeeper + FDC snapshot
 *   npx tsx src/scripts/academyContentCheck.ts --write-snapshot   # refresh the FDC snapshot from production
 *
 * Flags: --samples N (default 5)  --json PATH (full report)
 *
 * L3 compares only everyday products: the allowlist in
 * academy/content/everyday.ts plus products in at least 3 users' fridges.
 *
 * Env (backend/.env): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. product_facts
 * is readable by signed-in users only, so the read uses the service role;
 * the script only ever selects, and prints no user data.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { TASK_CONTENT, type TaskFile } from '../academy/content/appContent.js';
import { contentCheck, MINIMUM, type PathNode, type Template } from '../academy/content/check.js';
import { taskCheck } from '../academy/content/taskCheck.js';
import { localSources, snapshotEntry, type FdcSnapshot } from '../academy/content/localFacts.js';
import { commonKeys, type FactRow } from '../academy/content/rules.js';

dotenv.config();

const HERE = dirname(fileURLToPath(import.meta.url));
const FOODKEEPER_FILE = resolve(HERE, '../data/foodkeeper-v128.json');
const SNAPSHOT_FILE = resolve(HERE, '../data/academy-fdc-snapshot.json');
const PATH_FILE = resolve(HERE, '../../../frontend/src/academy/content/path.json');
const TASKS_FILE = resolve(HERE, '../../../frontend/src/academy/content/taskQuestions.json');
const TASK_IMAGES_DIR = resolve(HERE, '../../../frontend/src/assets/academy/tasks');
const PAGE = 1000;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const LOCAL = process.argv.includes('--local');
const WRITE_SNAPSHOT = process.argv.includes('--write-snapshot');
const SAMPLES = Number(arg('samples') ?? 5);
const JSON_OUT = arg('json');

function fail(message: string): never {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function db(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env (or use --local).');
  return createClient(url, key, { auth: { persistSession: false } });
}

async function selectAll<T>(client: SupabaseClient, table: string, columns: string, order: string[], like?: [string, string]): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = client.from(table).select(columns);
    if (like) q = q.like(...like);
    for (const c of order) q = q.order(c);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) fail(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Distinct users per catalog key, from fridge items whose nutrition came from the catalog. */
async function fridgesByKey(client: SupabaseClient): Promise<Map<string, number>> {
  const items = await selectAll<{ id: string; nutrition_ref: string; user_id: string }>(client, 'inventory_items', 'id, nutrition_ref, user_id', ['id'], [
    'nutrition_ref',
    'catalog:%',
  ]);
  const users = new Map<string, Set<string>>();
  for (const i of items) {
    const key = i.nutrition_ref.slice('catalog:'.length);
    (users.get(key) ?? users.set(key, new Set()).get(key)!).add(i.user_id);
  }
  return new Map([...users].map(([k, u]) => [k, u.size]));
}

async function productionSources(): Promise<{ rows: FactRow[]; common: Set<string>; fridges: Map<string, number> }> {
  const client = db();
  const rows = await selectAll<FactRow>(client, 'product_facts', 'product_key, fact_key, value_json, source, source_ref', ['product_key', 'fact_key']);
  const fridges = await fridgesByKey(client);
  return { rows, common: commonKeys(fridges), fridges };
}

function writeSnapshot(rows: FactRow[], fridges: ReadonlyMap<string, number>) {
  const byProduct = new Map<string, Record<string, Record<string, unknown>>>();
  for (const r of rows) {
    if (r.source !== 'usda_fdc') continue;
    const m = byProduct.get(r.product_key) ?? {};
    m[r.fact_key] = r.value_json;
    byProduct.set(r.product_key, m);
  }
  const products = [...byProduct]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, m]) => snapshotEntry(k, m, fridges.get(k) ?? 0))
    .filter((e) => e !== null);
  const snapshot: FdcSnapshot = { from: 'public.product_facts', taken_at: new Date().toISOString().slice(0, 10), products };
  const lines = products.map((p) => `  ${JSON.stringify(p)}`).join(',\n');
  writeFileSync(SNAPSHOT_FILE, `{"from":${JSON.stringify(snapshot.from)},"taken_at":${JSON.stringify(snapshot.taken_at)},"products":[\n${lines}\n]}\n`);
  console.log(`Wrote ${products.length} FDC products to ${SNAPSHOT_FILE}`);
}

async function main() {
  const nodes = (JSON.parse(readFileSync(PATH_FILE, 'utf8')).units as { nodes: PathNode[] }[]).flatMap((u) => u.nodes);
  if (WRITE_SNAPSHOT && LOCAL) fail('--write-snapshot reads production; drop --local.');
  const source = LOCAL ? localSources(FOODKEEPER_FILE, SNAPSHOT_FILE) : await productionSources();
  const { rows, common } = source;
  if (WRITE_SNAPSHOT) {
    writeSnapshot(rows, (source as Awaited<ReturnType<typeof productionSources>>).fridges);
    return;
  }

  const report = contentCheck(rows, nodes, common, SAMPLES);
  const products = new Set(rows.map((r) => r.product_key)).size;
  console.log(`Holo Academy content check · ${LOCAL ? 'local (FoodKeeper v128 + FDC snapshot)' : 'production product_facts'}`);
  console.log(`${rows.length} fact rows, ${products} products\n`);

  console.log('Valid questions per template and level (one per source food; per product key in brackets)');
  for (const t of Object.keys(MINIMUM) as Template[]) {
    const cells = (['easy', 'medium', 'hard', 'pro'] as const).map((l) => `${l} ${report.pool[t][l]} (${report.poolByProductKey[t][l]})`);
    console.log(`  ${t}  ${cells.join('  ·  ')}   minimum ${MINIMUM[t]}`);
  }
  console.log(`  L1 with a FoodKeeper note: ${report.l1WithNote} product keys at Easy`);
  console.log(`  L3 by nutrient: ${Object.entries(report.l3ByNutrient).map(([n, c]) => `${n} ${c}`).join(', ')}`);

  console.log('\nPer path node (track · level · questions asked · pool)');
  for (const n of report.nodes) {
    const own = n.products === 'own' ? ' · drawn from the user’s own products' : '';
    console.log(`  ${n.id.padEnd(16)} ${n.template}  ${n.track} · ${n.level} · asks ${n.asks ?? '-'} · pool ${n.pool}${own}`);
  }

  console.log('\nExcluded products and why');
  for (const t of ['L1', 'L2', 'L3'] as const) {
    for (const [reason, keys] of Object.entries(report.excluded[t]).sort(([, a], [, b]) => b.length - a.length)) {
      const shown = keys.length > 12 ? `${keys.slice(0, 12).join(', ')}, … +${keys.length - 12}` : keys.join(', ');
      console.log(`  ${t} ${reason} (${keys.length}): ${shown}`);
    }
  }
  console.log(`  L3 pairs left out: ${Object.entries(report.excluded.L3pairs).map(([r, c]) => `${r} ${c}`).join(', ')}`);

  console.log('\nSamples');
  for (const t of Object.keys(MINIMUM) as Template[]) {
    for (const s of report.samples[t]) {
      console.log(`  ${t}  ${s.products.join(' / ')} → ${s.answer}${s.detail ? ` · ${s.detail}` : ''} · ${s.source_ref}`);
    }
  }

  const taskFile = JSON.parse(readFileSync(TASKS_FILE, 'utf8')) as TaskFile;
  const images = new Set(readdirSync(TASK_IMAGES_DIR).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)));
  const tasks = taskCheck(taskFile, nodes as (PathNode & { kind: string })[], images);
  console.log('\nAcademy v2 tasks (taskQuestions.json)');
  console.log(`  ${Object.entries(tasks.counts).map(([t, c]) => `${t} ${c}`).join(' · ')} · level exams ${tasks.exams}`);
  if (!isDeepStrictEqual(taskFile, TASK_CONTENT)) tasks.errors.push('backend/src/academy/content/appContent.ts TASK_CONTENT differs from taskQuestions.json');
  for (const e of tasks.errors) console.log(`  ✖ ${e}`);

  if (JSON_OUT) writeFileSync(JSON_OUT, `${JSON.stringify({ ...report, tasks }, null, 1)}\n`);
  if (report.belowMinimum.length) fail(`Below the 1.3 minimum: ${report.belowMinimum.join('; ')}`);
  if (tasks.errors.length) fail(`${tasks.errors.length} task content error(s)`);
  console.log('\n✓ Every template meets its 1.3 minimum, and the v2 tasks pass their check.');
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
