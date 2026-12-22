/**
 * Case loader (S2b). Reads every `*.json` under the cases directory; each file
 * is an array of cases. Photos are referenced by path or URL only and are never
 * committed (consented household photos stay with Mariia). Family counts are
 * reported against the B4.8 targets.
 */

import fs from 'node:fs';
import path from 'node:path';
import { EvalCase, FAMILIES, FAMILY_TARGETS, type Family } from './types.js';

/** Case files are `<name>.cases.json`; `grounding.json` (name → canonical) is the fixture grounder table. */
export const CASE_FILE_SUFFIX = '.cases.json';
export const GROUNDING_TABLE_FILE = 'grounding.json';

export function loadGroundingTable(dir: string): Record<string, string> {
  const file = path.join(dir, GROUNDING_TABLE_FILE);
  if (!fs.existsSync(file)) return {};
  const json = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error(`${GROUNDING_TABLE_FILE}: expected an object of name → canonical`);
  return json as Record<string, string>;
}

export interface LoadedCases {
  cases: EvalCase[];
  byFamily: Record<Family, EvalCase[]>;
  problems: string[];
}

export function parseCases(json: unknown, source: string): { cases: EvalCase[]; problems: string[] } {
  const problems: string[] = [];
  if (!Array.isArray(json)) return { cases: [], problems: [`${source}: expected an array of cases`] };
  const cases: EvalCase[] = [];
  json.forEach((raw, i) => {
    const parsed = EvalCase.safeParse(raw);
    if (!parsed.success) {
      problems.push(`${source}[${i}]: ${parsed.error.issues.map((e) => `${e.path.join('.')} ${e.message}`).join('; ')}`);
      return;
    }
    cases.push(parsed.data);
  });
  return { cases, problems };
}

export function groupByFamily(cases: EvalCase[]): Record<Family, EvalCase[]> {
  const byFamily = Object.fromEntries(FAMILIES.map((f) => [f, [] as EvalCase[]])) as Record<Family, EvalCase[]>;
  for (const c of cases) byFamily[c.family].push(c);
  return byFamily;
}

export function loadCases(dir: string): LoadedCases {
  const problems: string[] = [];
  const cases: EvalCase[] = [];
  if (!fs.existsSync(dir)) return { cases, byFamily: groupByFamily(cases), problems: [`cases directory not found: ${dir}`] };
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(CASE_FILE_SUFFIX)).sort();
  const seen = new Set<string>();
  for (const file of files) {
    let json: unknown;
    try {
      json = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    } catch (e) {
      problems.push(`${file}: invalid JSON (${(e as Error).message})`);
      continue;
    }
    const parsed = parseCases(json, file);
    problems.push(...parsed.problems);
    for (const c of parsed.cases) {
      if (seen.has(c.id)) {
        problems.push(`${file}: duplicate case id ${c.id}`);
        continue;
      }
      seen.add(c.id);
      cases.push(c);
    }
  }
  return { cases, byFamily: groupByFamily(cases), problems };
}

export function coverage(byFamily: Record<Family, EvalCase[]>): { family: Family; have: number; target: number }[] {
  return FAMILIES.map((family) => ({ family, have: byFamily[family].length, target: FAMILY_TARGETS[family] }));
}
