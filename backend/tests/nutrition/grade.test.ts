import { readFileSync } from 'fs';
import path from 'path';
import {
  computeHoloGrade,
  gradeFactors,
  gradeHighlights,
  GRADE_ALGO_VERSION,
  type GradeCategory,
  type GradeNutrients,
  type GradeRequest,
} from '../../src/nutrition/grade.js';

const fixture = (name: string) => JSON.parse(readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));

const grade = (category: GradeCategory, nutrients: GradeNutrients, extra: Partial<GradeRequest> = {}) =>
  computeHoloGrade({ category, nutrients, source: 'product_db', ...extra });

const complete = { fibre: 0, fvl_pct: 0 } as const;

describe('Open Food Facts reference suite (nutriscore.t, 2023 block)', () => {
  const { cases } = fixture('off-nutriscore-2023-reference.json') as {
    cases: Array<{ id: string; category: GradeCategory; inputs: GradeNutrients; expected: { grade: string | null; score: number | null; N?: number; P?: number; protein_counted?: boolean } }>;
  };

  it('holds every graded case OFF ships plus its not-applicable case', () => {
    expect(cases.length).toBe(52);
  });

  // Synthetic panels in OFF's suite that no real product has; OFF grades them, Holo refuses to.
  const IMPOSSIBLE: Record<string, string> = {
    'breakfast-cereals': '100 g fat next to 31 g sugars and 10 g protein',
    'cocoa-and-chocolate-powders': '1.1 g saturated fat in 0 g fat',
  };

  it.each(Object.entries(IMPOSSIBLE))('%s is refused as implausible (%s)', (id) => {
    const c = cases.find((x) => x.id === id)!;
    expect(grade(c.category, c.inputs)).toMatchObject({ status: 'unavailable', unavailable_reason: 'implausible', grade: null });
  });

  it.each(cases.filter((c) => !IMPOSSIBLE[c.id]).map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const r = grade(c.category, c.inputs);
    if (c.expected.grade === null) {
      expect(r.status).toBe('unavailable');
      expect(r.unavailable_reason).toBe('not_applicable');
      return;
    }
    expect(r.grade).toBe(c.expected.grade);
    expect(r.score).toBe(c.expected.score);
    const n = r.negative.reduce((s, x) => s + x.points, 0);
    expect(n).toBe(c.expected.N);
    expect(r.protein_counted).toBe(c.expected.protein_counted);
  });
});

describe('Holo product base sample (357 real products)', () => {
  const { rows } = fixture('grade-product-base-sample.json') as {
    rows: Array<{ code: string; category: GradeCategory; nutrients: GradeNutrients; expected: { grade: string | null; score: number | null }; off_grade: string | null }>;
  };

  it.each(rows.map((r) => [r.code, r.category, r] as const))('%s (%s) recomputes the stored decimal values', (_code, _cat, row) => {
    const r = grade(row.category, row.nutrients);
    expect(r.grade).toBe(row.expected.grade);
    expect(r.score).toBe(row.expected.score);
  });
});

describe('official thresholds: a value on a threshold scores the lower band', () => {
  const base = { energy_kj: 0, fat: 0, sat_fat: 0, sugars: 0, salt: 0, protein: 0, ...complete };
  const negative = (n: GradeNutrients, id: string, category: GradeCategory = 'general') =>
    grade(category, { ...base, ...n }).negative.find((c) => c.id === id)!.points;

  it('energy 335 kJ is 0 points, 335.1 kJ is 1; 3350.1 kJ is the maximum 10', () => {
    expect(negative({ energy_kj: 335 }, 'energy')).toBe(0);
    expect(negative({ energy_kj: 335.1 }, 'energy')).toBe(1);
    expect(negative({ energy_kj: 3350.1 }, 'energy')).toBe(10);
  });

  it('salt 0.8 g is 3 points and 0.801 g is 4; salt 4.01 g is the maximum 20', () => {
    expect(negative({ salt: 0.8 }, 'salt')).toBe(3);
    expect(negative({ salt: 0.801 }, 'salt')).toBe(4);
    expect(negative({ salt: 4.01, energy_kj: 0 }, 'salt')).toBe(20);
  });

  it('sugars use the 15-step 2023 scale for foods and the 10-step scale for drinks', () => {
    expect(negative({ sugars: 51.1 }, 'sugars')).toBe(15);
    expect(negative({ sugars: 3.4 }, 'sugars')).toBe(0);
    expect(negative({ sugars: 0.5 }, 'sugars', 'beverage')).toBe(0);
    expect(negative({ sugars: 0.6 }, 'sugars', 'beverage')).toBe(1);
    expect(negative({ sugars: 11.1 }, 'sugars', 'beverage')).toBe(10);
  });

  it('the saturated-fat ratio of the fats group counts a value on the threshold (≥)', () => {
    const r = grade('fat', { ...base, fat: 100, sat_fat: 10, energy_kj: 3700 });
    expect(r.negative.find((c) => c.id === 'sat_fat_ratio')).toMatchObject({ value: 10, points: 1 });
    const r2 = grade('fat', { ...base, fat: 100, sat_fat: 9.99, energy_kj: 3700 });
    expect(r2.negative.find((c) => c.id === 'sat_fat_ratio')).toMatchObject({ value: 10, points: 1 });
    const r3 = grade('fat', { ...base, fat: 100, sat_fat: 9.9, energy_kj: 3700 });
    expect(r3.negative.find((c) => c.id === 'sat_fat_ratio')).toMatchObject({ value: 9.9, points: 0 });
  });

  it('fats score energy from saturates (sat fat × 37 kJ), not total energy', () => {
    const r = grade('fat', { ...base, fat: 92, sat_fat: 14, energy_kj: 3460 });
    expect(r.negative.find((c) => c.id === 'energy_from_sat_fat')).toMatchObject({ value: 518, points: 4 });
  });

  it('fruit/veg/legume points jump 2 → 5 above 80 % for foods and 4 → 6 for drinks', () => {
    const pos = (fvl: number, category: GradeCategory = 'general') =>
      grade(category, { ...base, fvl_pct: fvl }).positive.find((c) => c.id === 'fvl')!.points;
    expect([pos(40), pos(40.1), pos(60.1), pos(80), pos(80.1)]).toEqual([0, 1, 2, 2, 5]);
    expect([pos(40, 'beverage'), pos(40.1, 'beverage'), pos(60.1, 'beverage'), pos(80.1, 'beverage')]).toEqual([0, 2, 4, 6]);
  });

  it('letter cut-offs per family', () => {
    // general: A ≤ 0, B 1–2, C 3–10, D 11–18, E ≥ 19 (sugars alone move the score here)
    const general = (sugars: number) => grade('general', { ...base, sugars }).grade;
    expect([general(3.4), general(3.5), general(6.9), general(10.1), general(37.1), general(48.1)]).toEqual(['A', 'B', 'B', 'C', 'D', 'D']);
    expect(grade('general', { ...base, sugars: 51.1, salt: 0.81 }).grade).toBe('E');
    // beverages: never A; B ≤ 2, C 3–6, D 7–9, E ≥ 10
    const drink = (energy_kj: number) => grade('beverage', { ...base, energy_kj, has_sweetener: false }).grade;
    expect([drink(0), drink(90.1), drink(150.1), drink(300.1), drink(390.1)]).toEqual(['B', 'B', 'C', 'D', 'E']);
  });
});

describe('category rules', () => {
  it('cheese always counts protein; the same panel as a general food does not', () => {
    // 1600 kJ → 4, sugars 0 → 0, sat fat 18 g → 10, salt 0.7 g → 3: N = 17; protein 28 g → 7
    const panel = { energy_kj: 1600, fat: 28, sat_fat: 18, sugars: 0, salt: 0.7, protein: 28, ...complete };
    expect(grade('cheese', panel)).toMatchObject({ score: 10, grade: 'C', protein_counted: true });
    expect(grade('general', panel)).toMatchObject({ score: 17, grade: 'D', protein_counted: false });
  });

  it('red meat caps protein at 2 points', () => {
    // lean beef mince: 520 kJ → 1, sat fat 2.2 → 2, salt 0.2 → 0: N = 3; protein 21 g → 7, capped at 2
    const panel = { energy_kj: 520, fat: 5, sat_fat: 2.2, sugars: 0, salt: 0.2, protein: 21, ...complete };
    expect(grade('red_meat', panel)).toMatchObject({ score: 1, grade: 'B' });
    expect(grade('general', panel)).toMatchObject({ score: -4, grade: 'A' });
  });

  it('fats drop protein from N ≥ 7, other foods from N ≥ 11', () => {
    // butter: sat 52 g → 1924 kJ from saturates → 10, ratio 63.4 % → 9: N = 19 → E
    const butter = grade('fat', { energy_kj: 3000, fat: 82, sat_fat: 52, sugars: 0.6, salt: 0.05, protein: 0.7, ...complete });
    expect(butter).toMatchObject({ score: 19, grade: 'E', protein_counted: false });
  });

  it('drinks with non-nutritive sweeteners get 4 extra points', () => {
    const diet = { energy_kj: 1.5, fat: 0, sat_fat: 0, sugars: 0, salt: 0.02, protein: 0, ...complete };
    expect(grade('beverage', { ...diet, has_sweetener: true })).toMatchObject({ score: 4, grade: 'C' });
    expect(grade('beverage', { ...diet, has_sweetener: false })).toMatchObject({ score: 0, grade: 'B' });
  });

  it('plain water is A without nutrients; exempt categories and unknown categories get no letter', () => {
    expect(grade('water', {})).toMatchObject({ grade: 'A', status: 'calculated' });
    expect(grade('not_applicable', { energy_kj: 1000 })).toMatchObject({ grade: null, status: 'unavailable', unavailable_reason: 'not_applicable' });
    expect(computeHoloGrade({ category: null, nutrients: { energy_kj: 1 }, source: 'manual' })).toMatchObject({ grade: null, unavailable_reason: 'no_category' });
    expect(computeHoloGrade({ category: 'snack' as GradeCategory, nutrients: {}, source: 'manual' }).unavailable_reason).toBe('no_category');
  });
});

describe('food families (hand-checked against tables 3–10 of the SPF Q&A)', () => {
  it.each([
    // energy kJ, sugars, sat fat, salt → N; protein, fibre, FVL → P
    ['fruit: apple', 'general', { energy_kj: 218, fat: 0.2, sat_fat: 0, sugars: 10.4, salt: 0, protein: 0.3, fibre: 2.4, fvl_pct: 100 }, -2, 'A'],
    ['vegetable: frozen peas', 'general', { energy_kj: 340, fat: 0.4, sat_fat: 0.2, sugars: 4.5, salt: 0.01, protein: 5.4, fibre: 5.1, fvl_pct: 100 }, -7, 'A'],
    ['cereal: plain oats', 'general', { energy_kj: 1560, fat: 7, sat_fat: 1.3, sugars: 1, salt: 0.01, protein: 13, fibre: 10, fvl_pct: 0 }, -5, 'A'],
    ['cereal: frosted flakes', 'general', { energy_kj: 1590, fat: 0.6, sat_fat: 0.1, sugars: 37, salt: 0.75, protein: 4.5, fibre: 2, fvl_pct: 0 }, 17, 'D'],
    ['dairy: whole milk (drink)', 'beverage', { energy_kj: 268, fat: 3.6, sat_fat: 2.3, sugars: 4.8, salt: 0.1, protein: 3.3, fibre: 0, fvl_pct: 0, has_sweetener: false }, 3, 'C'],
    ['nuts: almonds', 'fat', { energy_kj: 2400, fat: 52, sat_fat: 4, sugars: 4.4, salt: 0.01, protein: 21, fibre: 12.5, fvl_pct: 0 }, -10, 'A'],
    ['canned: chickpeas, drained', 'general', { energy_kj: 500, fat: 2, sat_fat: 0.3, sugars: 0.5, salt: 0.6, protein: 7, fibre: 6, fvl_pct: 100 }, -7, 'A'],
    ['ready meal: frozen margherita pizza', 'general', { energy_kj: 1050, fat: 9, sat_fat: 4.5, sugars: 3.5, salt: 1.3, protein: 10, fibre: 2, fvl_pct: 15 }, 14, 'D'],
    ['high sugar: table sugar', 'general', { energy_kj: 1700, fat: 0, sat_fat: 0, sugars: 100, salt: 0, protein: 0, fibre: 0, fvl_pct: 0 }, 20, 'E'],
    ['high sodium: soy sauce', 'general', { energy_kj: 250, fat: 0, sat_fat: 0, sugars: 3, salt: 16, protein: 8, fibre: 0.8, fvl_pct: 0 }, 20, 'E'],
    ['drink: cola', 'beverage', { energy_kj: 180, fat: 0, sat_fat: 0, sugars: 10.6, salt: 0, protein: 0, fibre: 0, fvl_pct: 0, has_sweetener: false }, 12, 'E'],
    ['oil: olive oil', 'fat', { energy_kj: 3700, fat: 100, sat_fat: 14, sugars: 0, salt: 0, protein: 0, fibre: 0, fvl_pct: 100 }, 0, 'B'],
  ] as const)('%s', (_name, category, nutrients, score, letter) => {
    expect(grade(category as GradeCategory, nutrients)).toMatchObject({ score, grade: letter, status: 'calculated' });
  });
});

describe('missing and implausible data never produce a settled letter', () => {
  const panel = { energy_kj: 1560, fat: 7, sat_fat: 1.3, sugars: 1, salt: 0.01, protein: 13, fibre: 10, fvl_pct: 0 };

  it.each(['energy_kj', 'fat', 'sat_fat', 'sugars', 'salt', 'protein'] as const)('no %s → unavailable', (key) => {
    const r = grade('general', { ...panel, [key]: null });
    expect(r).toMatchObject({ status: 'unavailable', unavailable_reason: 'missing_inputs', grade: null });
    expect(r.missing).toEqual([key === 'energy_kj' ? 'energy' : key]);
  });

  it('kcal and sodium stand in for kJ and salt (×4.184, ×2.5), and zero carbs or zero fat settle sugars or sat fat', () => {
    expect(grade('general', { ...panel, energy_kj: null, energy_kcal: 372.8, salt: null, sodium: 0.004 }).grade).toBe('A');
    expect(grade('general', { energy_kj: 100, fat: 0, sugars: null, carbs: 0, salt: 0.1, protein: 1, ...complete }).status).toBe('calculated');
  });

  it('contradictory values are implausible: sat fat above fat, sugars above carbs, more than 100 g per 100 g', () => {
    expect(grade('general', { ...panel, sat_fat: 9 })).toMatchObject({ unavailable_reason: 'implausible', implausible: ['sat_fat'] });
    expect(grade('general', { ...panel, carbs: 0.2 })).toMatchObject({ unavailable_reason: 'implausible', implausible: ['sugars'] });
    expect(grade('general', { ...panel, fat: 60, carbs: 60 })).toMatchObject({ unavailable_reason: 'implausible' });
  });

  it('an out-of-range value counts as unknown, like the kit: a bad kcal next to a good kJ still grades', () => {
    expect(grade('general', { ...panel, energy_kcal: 3720 }).grade).toBe('A');
    expect(grade('general', { ...panel, energy_kj: null, energy_kcal: 3720 })).toMatchObject({ unavailable_reason: 'implausible', implausible: ['energy'] });
  });

  it('unknown fibre that could change the letter makes the grade estimated, with the best case alongside', () => {
    // wholemeal-style bread: N = 4 (1005 < 1050 kJ → 3, sugars 3.5 → 1); protein 9 → 3; fibre unknown (0–5)
    const r = grade('general', { energy_kj: 1050, fat: 3, sat_fat: 0.5, sugars: 3.5, salt: 0.2, protein: 9, fvl_pct: 0 });
    expect(r).toMatchObject({ status: 'estimated', grade: 'B', best_grade: 'A', missing: ['fibre'], score: 1 });
  });

  it('unknown fibre that cannot change the letter leaves the grade calculated', () => {
    const r = grade('general', { energy_kj: 2200, fat: 30, sat_fat: 15, sugars: 50, salt: 0.5, protein: 5, fvl_pct: 0 });
    expect(r).toMatchObject({ status: 'calculated', grade: 'E', best_grade: 'E', missing: ['fibre'] });
  });

  it('an unknown sweetener flag on a drink is scored as present, the best case as absent', () => {
    const r = grade('beverage', { energy_kj: 2, fat: 0, sat_fat: 0, sugars: 0, salt: 0, protein: 0, ...complete });
    expect(r).toMatchObject({ status: 'estimated', grade: 'C', best_grade: 'B', missing: ['sweetener'] });
  });
});

describe('status and provenance', () => {
  const oats = { energy_kj: 1560, fat: 7, sat_fat: 1.3, sugars: 1, salt: 0.01, protein: 13, fibre: 10, fvl_pct: 0 };

  it('verified when the source grade agrees, calculated with a discrepancy when it does not', () => {
    expect(grade('general', oats, { reference_grade: 'a' })).toMatchObject({ status: 'verified', discrepancy: false, reference_grade: 'A' });
    expect(grade('general', oats, { reference_grade: 'C' })).toMatchObject({ status: 'calculated', grade: 'A', discrepancy: true });
    expect(grade('general', oats, { reference_grade: 'not-applicable' })).toMatchObject({ status: 'calculated', reference_grade: null });
  });

  it('numbers from a similar food are only ever an estimate, even when complete', () => {
    expect(computeHoloGrade({ category: 'general', nutrients: oats, source: 'generic', reference_grade: 'A' })).toMatchObject({ status: 'estimated', grade: 'A' });
  });

  it('is deterministic and carries the algorithm version', () => {
    const a = grade('general', oats);
    expect(grade('general', { ...oats })).toEqual(a);
    expect(a.algo_version).toBe(GRADE_ALGO_VERSION);
    expect(GRADE_ALGO_VERSION).toBe('holo-grade-2023-v3');
  });
});

describe('explanation factors', () => {
  it('lists only evaluated factors: no protein when the method dropped it, no unknown inputs', () => {
    const pizza = grade('general', { energy_kj: 1050, fat: 9, sat_fat: 4.5, sugars: 3.5, salt: 1.3, protein: 10, fibre: 2 });
    const ids = gradeFactors(pizza).map((f) => f.id);
    expect(ids).not.toContain('protein');
    expect(ids).not.toContain('fvl');
    expect(ids).toEqual(expect.arrayContaining(['energy', 'sugars', 'sat_fat', 'salt', 'fibre']));
  });

  it('highlights the strongest unfavourable factors and the best favourable one', () => {
    const almonds = grade('fat', { energy_kj: 2400, fat: 52, sat_fat: 4, sugars: 4.4, salt: 0.01, protein: 21, fibre: 12.5, fvl_pct: 0 });
    const h = gradeHighlights(almonds);
    expect(h).toHaveLength(3);
    expect(h[2]).toMatchObject({ kind: 'favourable', level: 'high' });
    expect(['protein', 'fibre']).toContain(h[2].id);
    const soy = grade('general', { energy_kj: 250, fat: 0, sat_fat: 0, sugars: 3, salt: 16, protein: 8, fibre: 0.8, fvl_pct: 0 });
    expect(gradeHighlights(soy)[0]).toMatchObject({ id: 'salt', kind: 'unfavourable', level: 'high' });
  });

  it('has nothing to explain without a letter or for water', () => {
    expect(gradeFactors(grade('general', {}))).toEqual([]);
    expect(gradeFactors(grade('water', {}))).toEqual([]);
  });
});
