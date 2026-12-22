import { computeHoloGrade, gradeHighlights } from '../grade';

describe('Holo grade engine (app copy)', () => {
  it('is byte-identical to the server engine, so a product gets one letter everywhere', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    const path = require('path');
    const server = fs.readFileSync(path.join(__dirname, '../../../../backend/src/nutrition/grade.ts'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '../grade.ts'), 'utf8');
    expect(app).toBe(server);
  });

  it('grades a full panel and explains it from the evaluated factors only', () => {
    // plain oats: N = 5 (1560 kJ → 4, sat fat 1.3 → 1); P = 10 (protein 13 → 5, fibre 10 → 5)
    const r = computeHoloGrade({
      category: 'general',
      nutrients: { energy_kj: 1560, fat: 7, sat_fat: 1.3, sugars: 1, salt: 0.01, protein: 13, fibre: 10, fvl_pct: 0 },
      source: 'product_db',
      reference_grade: 'A',
    });
    expect(r).toMatchObject({ status: 'verified', grade: 'A', score: -5 });
    expect(gradeHighlights(r).map((f) => f.id)).toEqual(['energy', 'sat_fat', 'fibre']);
  });

  it('shows no letter for an item that only carries kcal and macros', () => {
    const r = computeHoloGrade({ category: 'general', nutrients: { energy_kcal: 64, protein: 3.3, fat: 3.6 }, source: 'product_db' });
    expect(r).toMatchObject({ status: 'unavailable', grade: null, unavailable_reason: 'missing_inputs' });
    expect(r.missing).toEqual(['sat_fat', 'sugars', 'salt']);
  });
});
