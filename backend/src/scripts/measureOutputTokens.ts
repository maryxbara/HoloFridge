/**
 * How close do real completions come to the output ceiling?
 *
 * A completion stopped by `max_tokens` reports `completion_tokens` exactly equal
 * to that limit, so the ceiling is visible in the data: a cluster sitting on the
 * number is truncation, and a distribution well below it means the ceiling never
 * binds. Reads `ai_cost_tracking`, which the billing wrapper writes for every
 * paid call, and reports the shape per feature and model rather than a mean —
 * the mean of "mostly short, occasionally cut off" hides the thing we care about.
 *
 * Run: npx tsx src/scripts/measureOutputTokens.ts [days]
 */

import { supabase } from '../config/supabase.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';

const days = Number(process.argv[2] ?? 30);
const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

type Row = { feature_key: string; model: string | null; tokens_out: number };

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
  return sorted[i];
}

async function main() {
  const rows: Row[] = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('ai_cost_tracking')
      .select('feature_key, model, tokens_out')
      .gte('created_at', since)
      .gt('tokens_out', 0)
      .range(from, from + pageSize - 1);

    if (error) {
      console.error('query failed:', error.message);
      process.exit(1);
    }
    if (!data || data.length === 0) break;
    rows.push(...(data as Row[]));
    if (data.length < pageSize) break;
  }

  console.log(`window: last ${days} days (since ${since})`);
  console.log(`rows with a completion: ${rows.length}`);
  console.log(`default roof: ${PAID_CALL_LIMITS.maxOutputTokens}, declared cap: ${PAID_CALL_LIMITS.maxDeclaredOutputTokens}\n`);

  if (rows.length === 0) {
    console.log('No token rows in the window — nothing to size a ceiling from.');
    return;
  }

  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const key = `${r.feature_key} | ${r.model ?? 'unknown'}`;
    const list = groups.get(key) ?? [];
    list.push(Number(r.tokens_out));
    groups.set(key, list);
  }

  const ROOF = PAID_CALL_LIMITS.maxOutputTokens;
  const header = 'feature | model'.padEnd(52) + ' n     p50   p95   max   at-roof';
  console.log(header);
  console.log('-'.repeat(header.length));

  const sorted = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [key, values] of sorted) {
    values.sort((a, b) => a - b);
    // Within 1% of the roof counts as "stopped by it": providers can land a
    // token or two under when the limit cuts mid-word.
    const atRoof = values.filter((v) => v >= ROOF * 0.99).length;
    const flag = atRoof > 0 ? `  ${atRoof} (${((atRoof / values.length) * 100).toFixed(1)}%)` : '  0';
    console.log(
      key.slice(0, 50).padEnd(52) +
        String(values.length).padEnd(6) +
        String(quantile(values, 0.5)).padEnd(6) +
        String(quantile(values, 0.95)).padEnd(6) +
        String(values[values.length - 1]).padEnd(6) +
        flag,
    );
  }

  const all = rows.map((r) => Number(r.tokens_out)).sort((a, b) => a - b);
  const truncated = all.filter((v) => v >= ROOF * 0.99).length;
  console.log(
    `\noverall: p50=${quantile(all, 0.5)} p95=${quantile(all, 0.95)} max=${all[all.length - 1]}`,
  );
  console.log(
    `completions at or within 1% of the ${ROOF} roof: ${truncated} of ${all.length} (${((truncated / all.length) * 100).toFixed(2)}%)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
