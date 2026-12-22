/**
 * Holo grade — the product A–E, calculated with the public 2023 Nutri-Score
 * method (the "updated algorithm"; in force since 1 Jan 2024 in DE/BE/NL/CH,
 * since 16 Mar 2025 in France). The one engine every screen, the chat and the
 * server use; `frontend/src/nutrition/grade.ts` is a byte-identical copy and a
 * test fails when the two drift.
 *
 * Point tables and combination rules are the ones in holo-food-db-kit
 * (nutriscore.py, ALGO_VERSION below), which were checked against the
 * Santé publique France Q&A (V11, 17 Mar 2025, tables 3–10) and reproduce every
 * graded case of Open Food Facts' reference suite (tests/unit/nutriscore.t).
 * The same numbers give the same letter here and in the product base.
 *
 * No input is ever invented to reach a letter:
 *   - a missing required value (energy, fat, saturated fat, sugars, salt,
 *     protein) means no grade;
 *   - fibre, fruit/vegetable/legume % and the beverage sweetener flag only move
 *     the score one way, so when one is unknown the grade is the worst case and
 *     `best_grade` the best case; the two differ only when the gap matters, and
 *     then the status is 'estimated', never 'calculated'.
 *
 * The words "Nutri-Score" and its logo are not shown in the app until Santé
 * publique France grants exceptional use (Conditions of Use, March 2025,
 * art. 4.1). Label: "Holo grade".
 *
 * No imports: this file is copied verbatim into the app.
 */

export const GRADE_ALGO_VERSION = 'holo-grade-2023-v3';

export type GradeLetter = 'A' | 'B' | 'C' | 'D' | 'E';
export const GRADE_LETTERS: readonly GradeLetter[] = ['A', 'B', 'C', 'D', 'E'];

/**
 * Scoring family. 'fat' is the 2023 "fats, oils, nuts and seeds" group;
 * 'beverage' includes milks, drinkable yoghurts and plant drinks (2023 rule);
 * 'water' is plain mineral, spring or table water only; 'not_applicable' is an
 * official exemption (alcohol, baby food, supplements, salt, spices, vinegar…).
 */
export type GradeCategory = 'general' | 'cheese' | 'fat' | 'beverage' | 'water' | 'red_meat' | 'not_applicable';
export const GRADE_CATEGORIES: readonly GradeCategory[] = ['general', 'cheese', 'fat', 'beverage', 'water', 'red_meat', 'not_applicable'];

/**
 * verified    — calculated from this product's own data, and an independent
 *               grade from the data source (Open Food Facts) agrees.
 * calculated  — calculated from this product's own data; every input that can
 *               change the letter is known.
 * estimated   — a letter exists but is not this product's settled grade: an
 *               unknown optional input could change it, or the numbers describe
 *               a similar food rather than this product.
 * unavailable — no letter: exempt category, unknown category, a required value
 *               missing, or values that cannot be right.
 */
export type GradeStatus = 'verified' | 'calculated' | 'estimated' | 'unavailable';

/**
 * Where the numbers come from.
 *   product_db — exact barcode match in Holo's product base or Open Food Facts
 *   label      — this pack's own nutrition table (photo read or typed), saved by the user
 *   manual     — typed by the user
 *   generic    — a food with the same name, a catalog average or any model guess
 */
export type GradeDataSource = 'product_db' | 'label' | 'manual' | 'generic';

/** Per 100 g (per 100 ml for beverages and water). Null or absent means unknown. */
export interface GradeNutrients {
  energy_kj?: number | null;
  energy_kcal?: number | null;
  fat?: number | null;
  sat_fat?: number | null;
  sugars?: number | null;
  carbs?: number | null;
  salt?: number | null;
  sodium?: number | null;
  fibre?: number | null;
  protein?: number | null;
  /** Fruits, vegetables and legumes, % (2023 definition). */
  fvl_pct?: number | null;
  /** Non-nutritive sweeteners present (beverages only). */
  has_sweetener?: boolean | null;
}

export interface GradeRequest {
  category: GradeCategory | null | undefined;
  nutrients: GradeNutrients;
  source: GradeDataSource;
  /** The data source's own grade (Open Food Facts), used only to verify. */
  reference_grade?: string | null;
}

export type GradeInputName = 'energy' | 'fat' | 'sat_fat' | 'sugars' | 'salt' | 'protein' | 'fibre' | 'fvl_pct' | 'sweetener';
export type GradeComponentId = 'energy' | 'energy_from_sat_fat' | 'sugars' | 'sat_fat' | 'sat_fat_ratio' | 'salt' | 'sweetener' | 'protein' | 'fibre' | 'fvl';

export interface GradeComponent {
  id: GradeComponentId;
  points: number;
  max: number;
  /** The value that was scored, in the table's unit (kJ, g, %); null when the input was unknown and counted as 0. */
  value: number | null;
}

export type GradeUnavailableReason = 'not_applicable' | 'no_category' | 'missing_inputs' | 'implausible';

export interface GradeResult {
  status: GradeStatus;
  /** The letter to show (worst case when an optional input is unknown); null when unavailable. */
  grade: GradeLetter | null;
  /** The letter if every unknown optional input were at its most favourable value. */
  best_grade: GradeLetter | null;
  score: number | null;
  category: GradeCategory | null;
  source: GradeDataSource;
  unavailable_reason: GradeUnavailableReason | null;
  /** Required inputs that are missing or implausible (unavailable), or optional inputs that are unknown. */
  missing: GradeInputName[];
  /** Inputs whose values cannot be right (out of range, sat fat above fat, sugars above carbs…). */
  implausible: GradeInputName[];
  negative: GradeComponent[];
  positive: GradeComponent[];
  /** False when the method leaves protein out (N ≥ 11, or N ≥ 7 for fats). */
  protein_counted: boolean;
  reference_grade: GradeLetter | null;
  /** True when the source's own grade disagrees with ours on the same data. */
  discrepancy: boolean;
  algo_version: string;
}

// ---- point tables: points = number of thresholds strictly exceeded ---------------------
const ENERGY_GEN = [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350]; // kJ
const ENERGY_BEV = [30, 90, 150, 210, 240, 270, 300, 330, 360, 390]; // kJ
const ENERGY_SAT = [120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200]; // kJ from saturates
const SUGAR_GEN = [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51]; // g
const SUGAR_BEV = [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11]; // g
const SATFAT_GEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // g
const SATFAT_RATIO = [10, 16, 22, 28, 34, 40, 46, 52, 58, 64]; // % of fat, counted with >=
const SALT = [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4]; // g
const FIBRE = [3.0, 4.1, 5.2, 6.3, 7.4]; // g
const PROTEIN_GEN = [2.4, 4.8, 7.2, 9.6, 12, 14, 17]; // g
const PROTEIN_BEV = [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0]; // g
const FVL_GEN = [40, 60, 80, 80, 80]; // % -> 0, 1, 2, 5
const FVL_BEV = [40, 40, 60, 60, 80, 80]; // % -> 0, 2, 4, 6
const SWEETENER_POINTS = 4;
const EPS = 1e-9;

/** Plausible per-100 g ranges (same bounds as holo-food-db-kit build_db.py). */
const RANGE: Record<string, [number, number]> = {
  energy_kj: [0, 4200], energy_kcal: [0, 1000], fat: [0, 100], sat_fat: [0, 100], sugars: [0, 100],
  carbs: [0, 100], salt: [0, 100], sodium: [0, 40], fibre: [0, 100], protein: [0, 100], fvl_pct: [0, 100],
};
/** Label rounding allowance when one value must not exceed another. */
const NESTED_TOLERANCE_G = 0.5;
/** Fat + protein + carbohydrate + salt per 100 g. Fibre is left out: US labels count it inside carbohydrate. */
const MAX_MASS_G = 105;

function points(value: number, thresholds: readonly number[], inclusive = false): number {
  let p = 0;
  for (const t of thresholds) {
    if (inclusive ? value >= t - EPS : value > t + EPS) p += 1;
    else break;
  }
  return p;
}

/** Highest points a table can give (FVL tables repeat a threshold to skip a value). */
function maxPoints(thresholds: readonly number[]): number {
  return thresholds.length;
}

function known(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** One decimal, rounded the way Open Food Facts rounds the saturated-fat ratio. */
function round1(value: number): number {
  return Number(value.toFixed(1));
}

/** OFF Food.pm saturated_fat_ratio: 0 unless sat fat > 0; fat ≤ 0 counts as sat fat. */
function saturatedFatRatio(satFat: number, fat: number): number {
  if (satFat <= 0) return 0;
  const f = fat > 0 ? fat : satFat;
  return round1((satFat / f) * 100);
}

function letterFor(category: GradeCategory, score: number): GradeLetter {
  if (category === 'beverage') return score <= 2 ? 'B' : score <= 6 ? 'C' : score <= 9 ? 'D' : 'E';
  if (category === 'fat') return score <= -6 ? 'A' : score <= 2 ? 'B' : score <= 10 ? 'C' : score <= 18 ? 'D' : 'E';
  return score <= 0 ? 'A' : score <= 2 ? 'B' : score <= 10 ? 'C' : score <= 18 ? 'D' : 'E';
}

function asLetter(value: string | null | undefined): GradeLetter | null {
  const v = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return (GRADE_LETTERS as readonly string[]).includes(v) ? (v as GradeLetter) : null;
}

function emptyResult(req: GradeRequest, category: GradeCategory | null, reason: GradeUnavailableReason, missing: GradeInputName[] = [], implausible: GradeInputName[] = []): GradeResult {
  return {
    status: 'unavailable',
    grade: null,
    best_grade: null,
    score: null,
    category,
    source: req.source,
    unavailable_reason: reason,
    missing,
    implausible,
    negative: [],
    positive: [],
    protein_counted: false,
    reference_grade: asLetter(req.reference_grade),
    discrepancy: false,
    algo_version: GRADE_ALGO_VERSION,
  };
}

interface Resolved {
  energy_kj: number;
  fat: number;
  sat_fat: number;
  sugars: number;
  salt: number;
  protein: number;
  fibre: number | null;
  fvl_pct: number | null;
  has_sweetener: boolean | null;
}

const INPUT_OF: Record<string, GradeInputName> = {
  energy_kj: 'energy', energy_kcal: 'energy', fat: 'fat', sat_fat: 'sat_fat', sugars: 'sugars', carbs: 'sugars',
  salt: 'salt', sodium: 'salt', fibre: 'fibre', protein: 'protein', fvl_pct: 'fvl_pct',
};

/**
 * Same derivations as the kit: an out-of-range value counts as unknown, kcal → kJ,
 * sodium → salt, sugars 0 when carbs are 0, sat fat 0 when fat is 0. Values that
 * contradict each other (sat fat above fat, sugars above carbs, more than 100 g
 * of nutrients in 100 g) make the whole panel implausible.
 */
function resolve(n: GradeNutrients): { values: Partial<Resolved>; missing: GradeInputName[]; implausible: GradeInputName[] } {
  const outOfRange = new Set<GradeInputName>();
  const raw: Record<string, number | null> = {};
  for (const key of Object.keys(RANGE)) {
    const v = known((n as Record<string, number | null | undefined>)[key]);
    const [lo, hi] = RANGE[key];
    if (v !== null && (v < lo || v > hi)) {
      outOfRange.add(INPUT_OF[key]);
      raw[key] = null;
    } else {
      raw[key] = v;
    }
  }

  const energy_kj = raw.energy_kj ?? (raw.energy_kcal !== null ? raw.energy_kcal * 4.184 : null);
  const salt = raw.salt ?? (raw.sodium !== null ? raw.sodium * 2.5 : null);
  const sugars = raw.sugars ?? (raw.carbs === 0 ? 0 : null);
  const sat_fat = raw.sat_fat ?? (raw.fat === 0 ? 0 : null);

  const contradictory = new Set<GradeInputName>();
  if (raw.fat !== null && sat_fat !== null && sat_fat > raw.fat + NESTED_TOLERANCE_G) contradictory.add('sat_fat');
  if (raw.carbs !== null && sugars !== null && sugars > raw.carbs + NESTED_TOLERANCE_G) contradictory.add('sugars');
  const mass = (raw.fat ?? 0) + (raw.protein ?? 0) + (raw.carbs ?? sugars ?? 0) + (salt ?? 0);
  if (mass > MAX_MASS_G) contradictory.add('fat');

  const missing: GradeInputName[] = [];
  if (energy_kj === null) missing.push('energy');
  if (raw.fat === null) missing.push('fat');
  if (sat_fat === null) missing.push('sat_fat');
  if (sugars === null) missing.push('sugars');
  if (salt === null) missing.push('salt');
  if (raw.protein === null) missing.push('protein');

  const implausible = [...contradictory, ...missing.filter((m) => outOfRange.has(m) && !contradictory.has(m))];

  return {
    values: {
      energy_kj: energy_kj ?? undefined,
      fat: raw.fat ?? undefined,
      sat_fat: sat_fat ?? undefined,
      sugars: sugars ?? undefined,
      salt: salt ?? undefined,
      protein: raw.protein ?? undefined,
      fibre: raw.fibre,
      fvl_pct: raw.fvl_pct,
      has_sweetener: typeof n.has_sweetener === 'boolean' ? n.has_sweetener : null,
    },
    missing: missing.filter((m) => !implausible.includes(m)),
    implausible,
  };
}

interface Scored {
  score: number;
  negative: GradeComponent[];
  positive: GradeComponent[];
  protein_counted: boolean;
}

/** One pass of the 2023 method. Unknown fibre / FVL count as 0 or their maximum, unknown sweetener as absent or present. */
function score(category: GradeCategory, v: Resolved, optimistic: boolean): Scored {
  const beverage = category === 'beverage';
  const fatGroup = category === 'fat';

  const negative: GradeComponent[] = [];
  if (fatGroup) {
    const kj = v.sat_fat * 37;
    negative.push({ id: 'energy_from_sat_fat', points: points(kj, ENERGY_SAT), max: maxPoints(ENERGY_SAT), value: Math.round(kj) });
  } else {
    const table = beverage ? ENERGY_BEV : ENERGY_GEN;
    negative.push({ id: 'energy', points: points(v.energy_kj, table), max: maxPoints(table), value: Math.round(v.energy_kj) });
  }
  const sugarTable = beverage ? SUGAR_BEV : SUGAR_GEN;
  negative.push({ id: 'sugars', points: points(v.sugars, sugarTable), max: maxPoints(sugarTable), value: v.sugars });
  if (fatGroup) {
    const ratio = saturatedFatRatio(v.sat_fat, v.fat);
    negative.push({ id: 'sat_fat_ratio', points: points(ratio, SATFAT_RATIO, true), max: maxPoints(SATFAT_RATIO), value: ratio });
  } else {
    negative.push({ id: 'sat_fat', points: points(v.sat_fat, SATFAT_GEN), max: maxPoints(SATFAT_GEN), value: v.sat_fat });
  }
  negative.push({ id: 'salt', points: points(v.salt, SALT), max: maxPoints(SALT), value: v.salt });
  if (beverage) {
    const present = v.has_sweetener === null ? !optimistic : v.has_sweetener;
    negative.push({ id: 'sweetener', points: present ? SWEETENER_POINTS : 0, max: SWEETENER_POINTS, value: v.has_sweetener === null ? null : present ? 1 : 0 });
  }
  const n = negative.reduce((sum, c) => sum + c.points, 0);

  const fvlTable = beverage ? FVL_BEV : FVL_GEN;
  const proteinTable = beverage ? PROTEIN_BEV : PROTEIN_GEN;
  let proteinPoints = points(v.protein, proteinTable);
  if (category === 'red_meat' && proteinPoints > 2) proteinPoints = 2;
  const fibrePoints = v.fibre === null ? (optimistic ? maxPoints(FIBRE) : 0) : points(v.fibre, FIBRE);
  const fvlPoints = v.fvl_pct === null ? (optimistic ? maxPoints(fvlTable) : 0) : points(v.fvl_pct, fvlTable);

  const protein_counted = beverage || category === 'cheese' ? true : fatGroup ? n < 7 : n < 11;
  const positive: GradeComponent[] = [
    { id: 'protein', points: proteinPoints, max: category === 'red_meat' ? 2 : maxPoints(proteinTable), value: v.protein },
    { id: 'fibre', points: fibrePoints, max: maxPoints(FIBRE), value: v.fibre },
    { id: 'fvl', points: fvlPoints, max: maxPoints(fvlTable), value: v.fvl_pct },
  ];
  const p = fibrePoints + fvlPoints + (protein_counted ? proteinPoints : 0);
  return { score: n - p, negative, positive, protein_counted };
}

/** The product's Holo grade. Pure and deterministic: same request, same result, on every screen. */
export function computeHoloGrade(req: GradeRequest): GradeResult {
  const category = req.category && (GRADE_CATEGORIES as readonly string[]).includes(req.category) ? req.category : null;
  if (!category) return emptyResult(req, null, 'no_category');
  if (category === 'not_applicable') return emptyResult(req, category, 'not_applicable');

  const reference = asLetter(req.reference_grade);
  const generic = req.source === 'generic';

  if (category === 'water') {
    return {
      ...emptyResult(req, category, 'not_applicable'),
      status: generic ? 'estimated' : reference === 'A' ? 'verified' : 'calculated',
      grade: 'A',
      best_grade: 'A',
      score: 0,
      unavailable_reason: null,
      discrepancy: reference !== null && reference !== 'A',
    };
  }

  const { values, missing, implausible } = resolve(req.nutrients ?? {});
  if (implausible.length) return emptyResult(req, category, 'implausible', missing, implausible);
  if (missing.length) return emptyResult(req, category, 'missing_inputs', missing);
  const v = values as Resolved;

  const unknown: GradeInputName[] = [];
  if (v.fibre === null) unknown.push('fibre');
  if (v.fvl_pct === null) unknown.push('fvl_pct');
  if (category === 'beverage' && v.has_sweetener === null) unknown.push('sweetener');

  const worst = score(category, v, false);
  const best = unknown.length ? score(category, v, true) : worst;
  const grade = letterFor(category, worst.score);
  const best_grade = letterFor(category, best.score);
  const settled = grade === best_grade;

  let status: GradeStatus;
  if (generic || !settled) status = 'estimated';
  else if (reference !== null && reference === grade) status = 'verified';
  else status = 'calculated';

  return {
    status,
    grade,
    best_grade,
    score: worst.score,
    category,
    source: req.source,
    unavailable_reason: null,
    missing: unknown,
    implausible: [],
    negative: worst.negative,
    positive: worst.positive,
    protein_counted: worst.protein_counted,
    reference_grade: reference,
    discrepancy: reference !== null && reference !== grade,
    algo_version: GRADE_ALGO_VERSION,
  };
}

export type GradeFactorLevel = 'low' | 'moderate' | 'high';

export interface GradeFactor {
  id: GradeComponentId;
  /** 'unfavourable' factors raise the score, 'favourable' ones lower it. */
  kind: 'unfavourable' | 'favourable';
  level: GradeFactorLevel;
  points: number;
  max: number;
}

function level(pointsGot: number, max: number): GradeFactorLevel {
  if (max <= 0 || pointsGot <= 0) return 'low';
  const r = pointsGot / max;
  return r < 1 / 3 ? 'low' : r < 2 / 3 ? 'moderate' : 'high';
}

/**
 * The factors that were actually evaluated, strongest first, for the "why"
 * line under the letter. Unknown inputs, a protein score the method left out
 * and the sweetener row of a drink without sweeteners are not listed.
 */
export function gradeFactors(result: GradeResult): GradeFactor[] {
  if (result.status === 'unavailable' || result.category === 'water') return [];
  const out: GradeFactor[] = [];
  for (const c of result.negative) {
    if (c.value === null) continue;
    if (c.id === 'sweetener' && c.points === 0) continue;
    out.push({ id: c.id, kind: 'unfavourable', level: level(c.points, c.max), points: c.points, max: c.max });
  }
  for (const c of result.positive) {
    if (c.value === null) continue;
    if (c.id === 'protein' && !result.protein_counted) continue;
    out.push({ id: c.id, kind: 'favourable', level: level(c.points, c.max), points: c.points, max: c.max });
  }
  return out.sort((a, b) => b.points / Math.max(1, b.max) - a.points / Math.max(1, a.max));
}

/**
 * Up to `limit` factors for a one-sentence explanation: the strongest
 * unfavourable ones first, then the strongest favourable one that scored.
 */
export function gradeHighlights(result: GradeResult, limit = 3): GradeFactor[] {
  const factors = gradeFactors(result);
  const bad = factors.filter((f) => f.kind === 'unfavourable');
  const good = factors.filter((f) => f.kind === 'favourable' && f.points > 0);
  const picked = [...bad.slice(0, Math.max(1, limit - (good.length ? 1 : 0))), ...good.slice(0, 1)];
  return picked.slice(0, limit);
}
