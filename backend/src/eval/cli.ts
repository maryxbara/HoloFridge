/**
 * `npm run eval` — the one S2b command.
 *
 *   npm run eval -- --check                 STEP 0: config names, prices, imports (no calls)
 *   npm run eval -- --mock                  deterministic run on fixture outputs
 *   npm run eval -- --live                  both models through the EU/standard clients
 *   options: --cases <dir> (eval/cases)  --out <dir> (eval)  --baseline gpt-4o-mini
 *            --candidate gpt-6-luna  --latency-baseline <ms>  --grounding table|production
 *
 * Never prints key values, never touches AI_PRIMARY_MODEL, never writes to the
 * database (the grounding pipeline runs against the write guard).
 */

import fs from 'node:fs';
import path from 'node:path';
import { PRIMARY_MODELS, type PrimaryModel } from '../ai/modelMap.js';
import { coverage, loadCases, loadGroundingTable } from './cases.js';
import { createWriteGuard } from './guard.js';
import { buildReport } from './report.js';
import { runAll } from './run.js';
import { liveRunner, mockRunner, productionGrounder, tableGrounder } from './runners.js';

interface Args {
  check: boolean;
  mode: 'mock' | 'live';
  cases: string;
  out: string;
  baseline: PrimaryModel;
  candidate: PrimaryModel;
  latencyBaseline?: number;
  grounding: 'table' | 'production';
}

function parseArgs(argv: string[]): Args {
  const args: Args = { check: false, mode: 'mock', cases: 'eval/cases', out: 'eval', baseline: 'gpt-4o-mini', candidate: 'gpt-6-luna', grounding: 'table' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--check') args.check = true;
    else if (a === '--mock') args.mode = 'mock';
    else if (a === '--live') args.mode = 'live';
    else if (a === '--cases') args.cases = next();
    else if (a === '--out') args.out = next();
    else if (a === '--baseline') args.baseline = asModel(next());
    else if (a === '--candidate') args.candidate = asModel(next());
    else if (a === '--latency-baseline') args.latencyBaseline = Number(next());
    else if (a === '--grounding') args.grounding = next() === 'production' ? 'production' : 'table';
    else throw new Error(`unknown argument ${a}`);
  }
  if (args.mode === 'live' && args.grounding === 'table') args.grounding = 'production';
  return args;
}

function asModel(v: string): PrimaryModel {
  if (!(PRIMARY_MODELS as readonly string[]).includes(v)) throw new Error(`unknown model ${v}; allowed: ${PRIMARY_MODELS.join(', ')}`);
  return v as PrimaryModel;
}

/** STEP 0 of the brief: reachability by config NAME, prices, side-effect-free imports. */
async function check(): Promise<void> {
  const { getStandardClient } = await import('../ai/providers/openai.js');
  const { estimateCostEur, approximateTokens } = await import('../utils/aiCostEstimator.js');
  const { MODELS } = await import('../ai/modelMap.js');
  const out: string[] = [];
  out.push('S2b STEP 0 — configuration check (names only, no values)');
  out.push(`  OpenAI client configured: ${getStandardClient() ? 'yes' : 'no'}`);
  for (const m of PRIMARY_MODELS) {
    const perM = (tokensIn: number, tokensOut: number) => estimateCostEur(m, tokensIn, tokensOut);
    out.push(`  ${m}: reasoning=${MODELS[m].reasoning} sampling=${MODELS[m].sampling} vision=${MODELS[m].vision}; price per 1M tokens: in €${perM(1_000_000, 0).toFixed(3)} / out €${perM(0, 1_000_000).toFixed(3)}`);
  }
  out.push(`  approximateTokens('hello world') = ${approximateTokens('hello world')}`);
  try {
    const math = await import('../nutrition/math.js');
    out.push(`  nutrition/math.ts importable: yes (${Object.keys(math).length} exports)`);
  } catch (e) {
    out.push(`  nutrition/math.ts importable: NO (${(e as Error).message})`);
  }
  try {
    const g = await import('../nutrition/ground.js');
    out.push(`  nutrition/ground.ts importable: ${typeof g.ground === 'function' ? 'yes' : 'NO'}`);
  } catch (e) {
    out.push(`  nutrition/ground.ts importable: NO (${(e as Error).message})`);
  }
  out.push(`  AI_PRIMARY_MODEL is ${process.env.AI_PRIMARY_MODEL ? 'set' : 'unset'} — the harness does not read or change it`);
  process.stdout.write(`${out.join('\n')}\n`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.check) {
    await check();
    return;
  }

  const casesDir = path.resolve(args.cases);
  const loaded = loadCases(casesDir);
  if (!loaded.cases.length) {
    process.stderr.write(`no cases loaded from ${casesDir}\n${loaded.problems.join('\n')}\n`);
    process.exitCode = 2;
    return;
  }
  for (const c of coverage(loaded.byFamily)) process.stdout.write(`  ${c.family.padEnd(16)} ${String(c.have).padStart(3)} / ${c.target}\n`);
  for (const p of loaded.problems) process.stderr.write(`  skipped: ${p}\n`);

  const guard = createWriteGuard();
  const grounder = args.grounding === 'production' ? await productionGrounder(guard) : tableGrounder(loadGroundingTable(casesDir));
  const runner = args.mode === 'live' ? await liveRunner() : mockRunner(loaded.cases);

  if (args.mode === 'live') {
    const withPhotos = loaded.cases.filter((c) => c.input.images?.some((i) => i.path && !i.url)).length;
    if (withPhotos) process.stderr.write(`  ${withPhotos} case(s) reference local photo paths; live mode needs signed URLs (image.url). They will fail with no image.\n`);
  }

  const results = await runAll(loaded.cases, [args.baseline, args.candidate], { runner, grounder });
  const date = new Date().toISOString().slice(0, 10);
  const report = buildReport({ date, mode: args.mode, grounding: args.grounding, baseline: args.baseline, candidate: args.candidate, cases: loaded.cases, results, writeAttempts: guard.attempts.length, latencyBaselineP50: args.latencyBaseline, caseProblems: loaded.problems });

  fs.mkdirSync(path.resolve(args.out), { recursive: true });
  const file = path.resolve(args.out, `report-${date}.md`);
  fs.writeFileSync(file, report.markdown);
  process.stdout.write(`\nreport: ${file}\n`);
  for (const g of report.gates) process.stdout.write(`  [${g.pass ? 'PASS' : 'FAIL'}] ${g.title}\n`);
  process.stdout.write(
    args.mode === 'mock'
      ? '\ndry run on mock outputs — indicative only, AI_PRIMARY_MODEL unchanged\n'
      : report.allPass
        ? '\nall gates pass — decision is Mariia’s, AI_PRIMARY_MODEL unchanged\n'
        : '\ngate(s) failed — AI_PRIMARY_MODEL stays on the baseline\n',
  );
}

main().catch((e) => {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exitCode = 1;
});
