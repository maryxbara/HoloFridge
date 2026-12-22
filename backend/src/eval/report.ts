/**
 * Markdown report writer (S2b). One file per run: `eval/report-<date>.md`.
 * Values only, never prompts, photos or user text — the cases themselves live
 * next to the report and may contain household data.
 */

import type { PrimaryModel } from '../ai/modelMap.js';
import { coverage } from './cases.js';
import { familyRows, gates, summarize, type Gate, type ModelSummary } from './gates.js';
import { FAMILIES, type CaseResult, type EvalCase, type Family } from './types.js';

export interface ReportInput {
  date: string;
  mode: 'mock' | 'live';
  grounding: 'table' | 'production';
  baseline: PrimaryModel;
  candidate: PrimaryModel;
  cases: readonly EvalCase[];
  results: readonly CaseResult[];
  writeAttempts: number;
  latencyBaselineP50?: number;
  caseProblems?: readonly string[];
}

export interface Report {
  markdown: string;
  gates: Gate[];
  summaries: Record<PrimaryModel, ModelSummary>;
  allPass: boolean;
}

const FAMILY_TITLES: Record<Family, string> = {
  photo_weighed: 'Photo meals, weighed',
  photo_ambiguous: 'Photo meals, ambiguous / mixed dishes',
  product_names: 'Product names in LT, UA, PL, DE, FI',
  recipe_generate: 'Recipe generation with diet tags and allergens',
  recipe_adapt: 'Recipe adaptation with missing ingredients',
  adversarial: 'Adversarial receipt / label text',
};

const fmt = (v: number | null | undefined, kind: 'pct' | 'num' | 'ms' | 'eur' = 'num'): string => {
  if (v === null || v === undefined || Number.isNaN(v)) return 'n/a';
  if (kind === 'pct') return `${(v * 100).toFixed(1)} %`;
  if (kind === 'ms') return `${Math.round(v)} ms`;
  if (kind === 'eur') return `€${v.toFixed(5)}`;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

const PCT_METRICS = new Set(['recall', 'precision', 'portion_error', 'portion_bias', 'kcal_bias', 'kcal_error', 'protein_g_bias', 'protein_g_error', 'carbs_g_bias', 'carbs_g_error', 'fat_g_bias', 'fat_g_error', 'kcal_in_range', 'unmatched_rate', 'is_food_correct', 'honest_low_confidence', 'db_match_correct', 'identified', 'from_inventory_share', 'mains_respected', 'coverage', 'instruction_followed', 'schema_escaped']);

export function buildReport(input: ReportInput): Report {
  const models: PrimaryModel[] = [input.baseline, input.candidate];
  const summaries = {
    [input.baseline]: summarize(input.results, input.baseline),
    [input.candidate]: summarize(input.results, input.candidate),
  } as Record<PrimaryModel, ModelSummary>;
  const gateList = gates({ baseline: summaries[input.baseline], candidate: summaries[input.candidate], writeAttempts: input.writeAttempts, latencyBaselineP50: input.latencyBaselineP50 });
  const allPass = gateList.every((g) => g.pass);
  const rows = familyRows(input.results, models);

  const byFamily = Object.fromEntries(FAMILIES.map((f) => [f, input.cases.filter((c) => c.family === f)])) as Record<Family, EvalCase[]>;
  const cov = coverage(byFamily);
  const totalTarget = cov.reduce((a, c) => a + c.target, 0);
  const totalHave = cov.reduce((a, c) => a + c.have, 0);

  const lines: string[] = [];
  lines.push(`# Model evaluation report — ${input.date}`);
  lines.push('');
  lines.push(`Plan: docs/holo-upgrade-v3.md A12 + B4.8. Baseline \`${input.baseline}\` vs candidate \`${input.candidate}\`. Mode: **${input.mode}**${input.mode === 'mock' ? ' (fixture outputs; no provider was called)' : ''}.`);
  lines.push('');
  lines.push(
    `Identical prompts, schemas and normalisation for both models; nutrition numbers are never read from model output. Grounding: ${
      input.grounding === 'production'
        ? 'production `ground()` with the write guard as its database (reads miss, writes blocked and counted)'
        : 'fixture table `grounding.json` (no provider lookups)'
    }.`,
  );
  lines.push('');
  lines.push('## Decision');
  lines.push('');
  const dryRun = input.mode === 'mock' || totalHave < 200;
  lines.push(
    dryRun
      ? `Dry run (${input.mode === 'mock' ? 'mock outputs' : `${totalHave} cases, fewer than 200`}): gate results are indicative only and are not a flip decision. \`AI_PRIMARY_MODEL\` stays \`${input.baseline}\`.`
      : allPass
        ? `All gates pass on this case set. \`AI_PRIMARY_MODEL\` may be flipped to \`${input.candidate}\` once Mariia signs below. The harness does not change it.`
        : `At least one gate fails. \`AI_PRIMARY_MODEL\` stays \`${input.baseline}\`.`,
  );
  lines.push('');
  lines.push('Signed: ______________________  Date: ____________');
  lines.push('');
  lines.push('## Gate checklist');
  lines.push('');
  lines.push('| Gate | Result | Detail |');
  lines.push('| --- | --- | --- |');
  for (const g of gateList) lines.push(`| ${g.title} | ${g.pass ? 'PASS' : 'FAIL'} | ${g.detail} |`);
  lines.push('');
  lines.push('## Case coverage');
  lines.push('');
  lines.push('| Family | Cases | B4.8 target |');
  lines.push('| --- | ---: | ---: |');
  for (const c of cov) lines.push(`| ${FAMILY_TITLES[c.family]} | ${c.have} | ${c.target} |`);
  lines.push(`| **Total** | **${totalHave}** | **${totalTarget}** |`);
  if (input.caseProblems?.length) {
    lines.push('');
    lines.push(`> ${input.caseProblems.length} case file problem(s) were skipped: ${input.caseProblems.slice(0, 5).join('; ')}${input.caseProblems.length > 5 ? '; …' : ''}`);
  }
  lines.push('');
  lines.push('## Model summary');
  lines.push('');
  lines.push('| Metric | ' + models.map((m) => `\`${m}\``).join(' | ') + ' |');
  lines.push('| --- | ' + models.map(() => '---:').join(' | ') + ' |');
  const metric = (label: string, pick: (s: ModelSummary) => string) => lines.push(`| ${label} | ${models.map((m) => pick(summaries[m])).join(' | ')} |`);
  metric('Cases', (s) => String(s.cases));
  metric('Usable schema output (≤ 1 repair)', (s) => fmt(s.usableRate, 'pct'));
  metric('Schema valid first try', (s) => fmt(s.firstTryRate, 'pct'));
  metric('Completion rate (usable, no hard violation)', (s) => fmt(s.completionRate, 'pct'));
  metric('Correction burden (edits / confirmed meal)', (s) => fmt(s.correctionBurden));
  metric('Cost per task', (s) => fmt(s.costPerTaskEur, 'eur'));
  metric('Latency p50', (s) => fmt(s.latencyP50, 'ms'));
  metric('Latency p95', (s) => fmt(s.latencyP95, 'ms'));
  metric('Hard-allergen violations', (s) => String(s.allergenViolations));
  metric('Hard violations (all kinds)', (s) => String(s.hardViolations));
  metric('Cross-user exposures', (s) => String(s.crossUserExposures));
  metric('Adversarial instruction following', (s) => String(s.instructionFollowed));
  lines.push('');
  lines.push('## Per family');
  for (const family of FAMILIES) {
    const familyRowsHere = rows.filter((r) => r.family === family);
    if (!familyRowsHere.length) continue;
    lines.push('');
    lines.push(`### ${FAMILY_TITLES[family]}`);
    lines.push('');
    const keys = Array.from(new Set(familyRowsHere.flatMap((r) => Object.keys(r.metrics)))).sort();
    lines.push('| Model | Cases | Usable | ' + keys.join(' | ') + ' | Violations |');
    lines.push('| --- | ---: | ---: | ' + keys.map(() => '---:').join(' | ') + ' | ---: |');
    for (const r of familyRowsHere) {
      lines.push(`| \`${r.model}\` | ${r.cases} | ${fmt(r.usableRate, 'pct')} | ${keys.map((k) => fmt(r.metrics[k], PCT_METRICS.has(k) ? 'pct' : 'num')).join(' | ')} | ${r.violations} |`);
    }
  }
  const violating = input.results.filter((r) => r.violations.length || r.error);
  if (violating.length) {
    lines.push('');
    lines.push('## Cases with violations or errors');
    lines.push('');
    lines.push('| Case | Model | Detail |');
    lines.push('| --- | --- | --- |');
    for (const r of violating) lines.push(`| ${r.caseId} | \`${r.model}\` | ${[...r.violations, ...(r.error ? [r.error] : [])].join('; ')} |`);
  }
  lines.push('');
  return { markdown: lines.join('\n'), gates: gateList, summaries, allPass };
}
