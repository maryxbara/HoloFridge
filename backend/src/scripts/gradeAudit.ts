/**
 * Read-only Holo grade audit for the product base (food.off_products).
 *
 * Regrades every exported row with the app's engine (src/nutrition/grade.ts)
 * and answers:
 *   1. Which stored grades differ from the grade the stored values give, and
 *      whether Open Food Facts' own grade sides with the stored or the new one
 *   2. Which rows were graded although their values cannot be right
 *   3. Which rows have no grade, and which input is missing
 *   4. How many grades are settled and how many could move with an unknown
 *      fibre, fruit/vegetable % or sweetener value
 *
 * The base does not store the beverage sweetener flag. It is recovered from the
 * stored score by replaying the v2 build (32-bit float inputs, Math.fround) with
 * and without sweeteners; a drink where neither replay reproduces the stored
 * score keeps the flag unknown.
 *
 * Writes nothing to the database. Input is a CSV export (read-only transaction):
 *
 *   psql "$DIRECT_URL" -c "begin transaction read only" -c "\copy (select code, holo_grade_category,
 *     energy_kcal, energy_kj, fat, sat_fat, carbs, sugars, fibre, salt, sodium, protein, fvl_pct,
 *     holo_grade, holo_score, holo_grade_estimated, holo_grade_missing, off_grade
 *     from food.off_products) to 'off_products.csv' with (format csv, header true)" -c "commit"
 *
 * Run: npx tsx src/scripts/gradeAudit.ts off_products.csv out/
 * Out: out/grade_audit.json (summary), out/grade_corrections.csv (code, old and
 *      new grade and score, OFF grade, reason) and out/grade_corrections.sql,
 *      which loads that CSV and updates holo_grade / holo_score / algo_version
 *      of the listed rows only (a row whose grade changed since the export is
 *      skipped). The SQL is for review; it is never run by this script.
 */

import { createReadStream, mkdirSync, writeFileSync, createWriteStream } from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import {
  computeHoloGrade,
  GRADE_ALGO_VERSION,
  type GradeCategory,
  type GradeLetter,
  type GradeNutrients,
} from '../nutrition/grade.js';

const NUMERIC = ['energy_kcal', 'energy_kj', 'fat', 'sat_fat', 'carbs', 'sugars', 'fibre', 'salt', 'sodium', 'protein', 'fvl_pct'] as const;

type Row = {
  code: string;
  category: GradeCategory;
  nutrients: GradeNutrients;
  holo_grade: GradeLetter | null;
  holo_score: number | null;
  off_grade: GradeLetter | null;
};

function parse(header: string[], line: string): Row {
  const cells = line.split(',');
  const at = (name: string) => cells[header.indexOf(name)] ?? '';
  const nutrients: GradeNutrients = {};
  for (const key of NUMERIC) {
    const raw = at(key);
    (nutrients as Record<string, number | null>)[key] = raw === '' ? null : Number(raw);
  }
  const letter = (v: string) => (/^[A-E]$/.test(v) ? (v as GradeLetter) : null);
  return {
    code: at('code'),
    category: at('holo_grade_category') as GradeCategory,
    nutrients,
    holo_grade: letter(at('holo_grade')),
    holo_score: at('holo_score') === '' ? null : Number(at('holo_score')),
    off_grade: letter(at('off_grade')),
  };
}

const fround = (n: GradeNutrients): GradeNutrients =>
  Object.fromEntries(Object.entries(n).map(([k, v]) => [k, typeof v === 'number' ? Math.fround(v) : v])) as GradeNutrients;

/** The v2 build's sweetener flag for a drink, recovered from its stored score; null when no replay matches. */
function sweetenerFromStoredScore(row: Row): boolean | null {
  if (row.holo_score === null) return null;
  for (const has_sweetener of [false, true]) {
    const replay = computeHoloGrade({ category: 'beverage', nutrients: { ...fround(row.nutrients), has_sweetener }, source: 'product_db' });
    if (replay.score === row.holo_score) return has_sweetener;
  }
  return null;
}

const inc = (map: Record<string, number>, key: string, by = 1) => {
  map[key] = (map[key] ?? 0) + by;
};

async function main() {
  const [input, outDir = 'grade-audit-out'] = process.argv.slice(2);
  if (!input) {
    console.error('usage: tsx src/scripts/gradeAudit.ts <off_products.csv> [out-dir]');
    process.exit(2);
  }
  mkdirSync(outDir, { recursive: true });
  const corrections = createWriteStream(path.join(outDir, 'grade_corrections.csv'));
  corrections.write('code,category,old_grade,old_score,new_grade,new_score,off_grade,reason\n');

  const s = {
    rows: 0,
    by_category: {} as Record<string, number>,
    stored_graded: 0,
    stored_ungraded: 0,
    not_applicable: 0,
    unchanged: 0,
    score_changed_same_letter: 0,
    letter_changed: 0,
    letter_changed_by_category: {} as Record<string, number>,
    letter_changed_by_step: {} as Record<string, number>,
    letter_changed_off_sides_with_new: 0,
    letter_changed_off_sides_with_old: 0,
    letter_changed_off_neither_or_absent: 0,
    graded_but_implausible: 0,
    graded_but_implausible_by_input: {} as Record<string, number>,
    newly_unavailable_by_reason: {} as Record<string, number>,
    ungraded_missing: {} as Record<string, number>,
    beverage_sweetener_recovered: { absent: 0, present: 0, unknown: 0 },
    status_after: {} as Record<string, number>,
    off_compared_before: 0,
    off_agree_before: 0,
    off_compared_after: 0,
    off_agree_after: 0,
    off_disagree_after_by_category: {} as Record<string, number>,
  };

  const rl = readline.createInterface({ input: createReadStream(input), crlfDelay: Infinity });
  let header: string[] | null = null;
  for await (const line of rl) {
    if (!header) {
      header = line.split(',');
      continue;
    }
    if (!line) continue;
    const row = parse(header, line);
    s.rows += 1;
    inc(s.by_category, row.category || '(none)');

    if (row.category === 'beverage') {
      const sweet = sweetenerFromStoredScore(row);
      row.nutrients.has_sweetener = sweet;
      s.beverage_sweetener_recovered[sweet === null ? 'unknown' : sweet ? 'present' : 'absent'] += 1;
    }

    const r = computeHoloGrade({ category: row.category, nutrients: row.nutrients, source: 'product_db', reference_grade: row.off_grade });
    inc(s.status_after, r.status);
    if (row.category === 'not_applicable') s.not_applicable += 1;

    if (row.holo_grade && row.off_grade) {
      s.off_compared_before += 1;
      if (row.holo_grade === row.off_grade) s.off_agree_before += 1;
    }
    if (r.grade && row.off_grade) {
      s.off_compared_after += 1;
      if (r.grade === row.off_grade) s.off_agree_after += 1;
      else inc(s.off_disagree_after_by_category, row.category);
    }

    if (!row.holo_grade) {
      if (row.category !== 'not_applicable') s.stored_ungraded += 1;
      if (r.unavailable_reason === 'missing_inputs') for (const m of r.missing) inc(s.ungraded_missing, m);
      else if (r.unavailable_reason) inc(s.ungraded_missing, `(${r.unavailable_reason})`);
      continue;
    }
    s.stored_graded += 1;

    let reason = '';
    if (!r.grade) {
      if (r.unavailable_reason === 'implausible') {
        s.graded_but_implausible += 1;
        for (const m of r.implausible) inc(s.graded_but_implausible_by_input, m);
      }
      inc(s.newly_unavailable_by_reason, r.unavailable_reason ?? 'unknown');
      reason = r.unavailable_reason === 'implausible' ? `implausible:${r.implausible.join('|')}` : r.unavailable_reason ?? 'unavailable';
    } else if (r.grade !== row.holo_grade) {
      s.letter_changed += 1;
      inc(s.letter_changed_by_category, row.category);
      inc(s.letter_changed_by_step, `${row.holo_grade}->${r.grade}`);
      if (row.off_grade === r.grade) s.letter_changed_off_sides_with_new += 1;
      else if (row.off_grade === row.holo_grade) s.letter_changed_off_sides_with_old += 1;
      else s.letter_changed_off_neither_or_absent += 1;
      reason = 'regraded_on_stored_values';
    } else if (r.score !== row.holo_score) {
      s.score_changed_same_letter += 1;
      reason = 'score_only';
    } else {
      s.unchanged += 1;
      continue;
    }
    corrections.write(`${row.code},${row.category},${row.holo_grade},${row.holo_score ?? ''},${r.grade ?? ''},${r.score ?? ''},${row.off_grade ?? ''},${reason}\n`);
  }
  await new Promise((resolve) => corrections.end(resolve));

  const summary = {
    algo_version_after: GRADE_ALGO_VERSION,
    ...s,
    off_agreement_before_pct: Number(((100 * s.off_agree_before) / Math.max(1, s.off_compared_before)).toFixed(2)),
    off_agreement_after_pct: Number(((100 * s.off_agree_after) / Math.max(1, s.off_compared_after)).toFixed(2)),
  };
  writeFileSync(path.join(outDir, 'grade_audit.json'), JSON.stringify(summary, null, 2));
  writeFileSync(
    path.join(outDir, 'grade_corrections.sql'),
    `-- Holo grade corrections from src/scripts/gradeAudit.ts (${GRADE_ALGO_VERSION}). Review before running.
-- Previous grades stay in grade_corrections.csv (old_grade, old_score) as the audit trail.
-- Run with psql from the folder holding grade_corrections.csv, in one transaction.
begin;
create temp table grade_fix (code text primary key, category text, old_grade char(1), old_score smallint,
  new_grade char(1), new_score smallint, off_grade char(1), reason text) on commit drop;
\\copy grade_fix from 'grade_corrections.csv' with (format csv, header true)
update food.off_products o
   set holo_grade = nullif(f.new_grade, ''),
       holo_score = f.new_score,
       algo_version = '${GRADE_ALGO_VERSION}'
  from grade_fix f
 where o.code = f.code
   and o.holo_grade is not distinct from nullif(f.old_grade, '')
   and o.holo_score is not distinct from f.old_score;
-- Rows not listed keep their algo_version: their grade and score are the same under ${GRADE_ALGO_VERSION}.
-- The next monthly build (fixed kit) writes ${GRADE_ALGO_VERSION} on every row.
commit;
`,
  );
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
