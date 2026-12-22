/**
 * Holo meal grade: A–E from stored kcal / macros / grams. Not Nutri-Score.
 */
import { holoMealGrade, holoMealReport } from '../holoGrade';

describe('holoMealGrade', () => {
  it('returns null without energy', () => {
    expect(holoMealGrade({ kcal: 0, protein_g: 20, carbs_g: 0, fat_g: 0, grams: 100 })).toBeNull();
    expect(holoMealGrade({ kcal: -10, protein_g: 0, carbs_g: 0, fat_g: 0, grams: 100 })).toBeNull();
  });

  it('bands a weighed plate by energy density, with a protein bonus and a high-fat penalty', () => {
    // 25 kcal / 100 g salad
    expect(holoMealGrade({ kcal: 25, protein_g: 1, carbs_g: 4, fat_g: 0.2, grams: 100 })).toBe('A');
    // chicken breast ~165 kcal, 31 g protein / 100 g → B then protein bonus → A
    expect(holoMealGrade({ kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, grams: 100 })).toBe('A');
    // mixed plate ~230 kcal / 100 g, modest protein → C
    expect(holoMealGrade({ kcal: 690, protein_g: 20, carbs_g: 40, fat_g: 20, grams: 300 })).toBe('C');
    // same plate but protein-dense → B
    expect(holoMealGrade({ kcal: 690, protein_g: 40, carbs_g: 30, fat_g: 20, grams: 300 })).toBe('B');
    // fried / creamy: 230 kcal / 100 g and ≥ 50 % energy from fat → D
    expect(holoMealGrade({ kcal: 690, protein_g: 20, carbs_g: 10, fat_g: 50, grams: 300 })).toBe('D');
    // oil
    expect(holoMealGrade({ kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100, grams: 100 })).toBe('E');
  });

  it('uses protein share of energy when the plate weight is missing or a serving count', () => {
    expect(holoMealGrade({ kcal: 480, protein_g: 35, carbs_g: 40, fat_g: 18, grams: 1 })).toBe('A');
    expect(holoMealGrade({ kcal: 480, protein_g: 35, carbs_g: 40, fat_g: 18 })).toBe('A');
    expect(holoMealGrade({ kcal: 400, protein_g: 14, carbs_g: 70, fat_g: 8 })).toBe('C');
    expect(holoMealGrade({ kcal: 400, protein_g: 8, carbs_g: 70, fat_g: 8 })).toBe('D');
    expect(holoMealGrade({ kcal: 400, protein_g: 2, carbs_g: 80, fat_g: 8 })).toBe('E');
  });

  it('names the reason Holo will say, and rounds the report figures', () => {
    expect(holoMealReport({ kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6, grams: 100 })).toMatchObject({ grade: 'A', reason: 'protein_lift', lead: 'protein' });
    expect(holoMealReport({ kcal: 25, protein_g: 1, carbs_g: 4, fat_g: 0.2, grams: 100 })).toMatchObject({ grade: 'A', reason: 'energy_light', lead: 'carbs', kcal_100g: 25 });
    expect(holoMealReport({ kcal: 690, protein_g: 20, carbs_g: 40, fat_g: 20, grams: 300 })).toMatchObject({ grade: 'C', reason: 'energy_mid', kcal: 690, protein_g: 20, carbs_g: 40, fat_g: 20, lead: 'fat' });
    expect(holoMealReport({ kcal: 690, protein_g: 20, carbs_g: 10, fat_g: 50, grams: 300 })).toMatchObject({ grade: 'D', reason: 'fat_heavy' });
    expect(holoMealReport({ kcal: 480, protein_g: 35, carbs_g: 40, fat_g: 18 })).toMatchObject({ grade: 'A', reason: 'protein_share' });
    expect(holoMealReport({ kcal: 0, protein_g: 10, carbs_g: 0, fat_g: 0 })).toBeNull();
  });
});
