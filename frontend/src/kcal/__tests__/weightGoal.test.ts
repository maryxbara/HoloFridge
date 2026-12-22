/** The client preview must give the server's numbers (backend tests/nutrition/math.test.ts, weightGoalSuggestion). */
import { measurementsOf, previewWeightGoal } from '../weightGoal';

const now = new Date('2026-10-13T00:00:00Z');
const man = { sex: 'male' as const, weight_kg: 80, height_cm: 180, birth_year: 1996, activity_level: 'moderate' as const };

describe('previewWeightGoal', () => {
  it('matches the server: lose 4 kg at 0.5 a week → 550 under 2760, 8 weeks', () => {
    expect(previewWeightGoal(man, 76, 0.5, now)).toEqual({ tdee: 2760, direction: 'lose', deficit: 550, suggested_kcal: 2210, weeks: 8, floored: false });
  });
  it('keep and the 1200 floor behave as on the server', () => {
    expect(previewWeightGoal(man, 80, 0.5, now)).toMatchObject({ direction: 'keep', weeks: 0, suggested_kcal: 2760 });
    const s = previewWeightGoal({ sex: 'female', weight_kg: 55, height_cm: 160, birth_year: 1966, activity_level: 'sedentary' }, 52, 0.5, now);
    expect(s).toMatchObject({ suggested_kcal: 1200, floored: true, deficit: 110 });
  });
  it('measurementsOf needs all five fields', () => {
    expect(measurementsOf({ ...man, activity_level: null })).toBeNull();
    expect(measurementsOf(man)).toEqual(man);
  });
});
