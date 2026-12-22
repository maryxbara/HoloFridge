/**
 * Holo meal grade — A–E from the meal's stored kcal and macros.
 *
 * This is not the product Holo grade (Nutri-Score 2023 in the food-db kit).
 * Meals only store kcal / protein / carbs / fat (and grams), so a 2023
 * Nutri-Score cannot be computed: it also needs saturated fat, sugars, salt,
 * fibre and fruit/veg %. Never show the words "Nutri-Score". Label: Holo grade.
 *
 * When the plate weight is known (≥ 50 g) the band follows energy density
 * (kcal / 100 g), with a protein-density bonus and a high-fat penalty.
 * Recipe meals often have no plate weight; those use protein's share of energy.
 */

export type HoloGrade = 'A' | 'B' | 'C' | 'D' | 'E';

/** What drove the letter — used for Holo's one-sentence why. */
export type GradeReason = 'fat_heavy' | 'protein_lift' | 'energy_light' | 'energy_mid' | 'energy_dense' | 'protein_share';
export type GradeLead = 'protein' | 'carbs' | 'fat' | 'mixed';

const LETTERS: readonly HoloGrade[] = ['A', 'B', 'C', 'D', 'E'];

export interface GradeInput {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** Sum of item grams. Ignored below 50 g (a serving stored as "1" is not a weight). */
  grams?: number | null;
}

export interface MealGradeReport {
  grade: HoloGrade;
  reason: GradeReason;
  /** Which macro carries most of the energy. */
  lead: GradeLead;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** Rounded kcal / 100 g when the plate weight is known. */
  kcal_100g: number | null;
  protein_pct: number;
  carbs_pct: number;
  fat_pct: number;
}

/** Facts for the Holo bubble, or null when there is no energy to grade. */
export function holoMealReport(input: GradeInput): MealGradeReport | null {
  const kcal = Number(input.kcal);
  if (!Number.isFinite(kcal) || kcal <= 0) return null;

  const protein = Math.max(0, Number(input.protein_g) || 0);
  const carbs = Math.max(0, Number(input.carbs_g) || 0);
  const fat = Math.max(0, Number(input.fat_g) || 0);
  const grams = Number(input.grams);
  const hasWeight = Number.isFinite(grams) && grams >= 50;

  const proteinKcal = protein * 4;
  const carbsKcal = carbs * 4;
  const fatKcal = fat * 9;
  const macroKcal = proteinKcal + carbsKcal + fatKcal;
  const denom = macroKcal > 0 ? macroKcal : kcal;
  const fatShare = Math.min(1, fatKcal / kcal);
  const proteinShare = Math.min(1, proteinKcal / kcal);
  const carbsShare = Math.min(1, carbsKcal / kcal);
  const protein_pct = Math.round(proteinShare * 100);
  const carbs_pct = Math.round(carbsShare * 100);
  const fat_pct = Math.round(fatShare * 100);
  let lead: GradeLead = 'mixed';
  if (proteinKcal / denom >= 0.4) lead = 'protein';
  else if (carbsKcal / denom >= 0.4) lead = 'carbs';
  else if (fatKcal / denom >= 0.4) lead = 'fat';
  const kcal_100g = hasWeight ? Math.round((kcal / grams) * 100) : null;

  // 0 = A … 4 = E
  let band: number;
  let reason: GradeReason;
  if (hasWeight) {
    const kcal100 = (kcal / grams) * 100;
    if (kcal100 <= 90) {
      band = 0;
      reason = 'energy_light';
    } else if (kcal100 <= 170) {
      band = 1;
      reason = 'energy_mid';
    } else if (kcal100 <= 250) {
      band = 2;
      reason = 'energy_mid';
    } else if (kcal100 <= 350) {
      band = 3;
      reason = 'energy_dense';
    } else {
      band = 4;
      reason = 'energy_dense';
    }
    if ((protein / grams) * 100 >= 12) {
      band -= 1;
      reason = 'protein_lift';
    }
  } else if (proteinShare >= 0.28) {
    band = 0;
    reason = 'protein_share';
  } else if (proteinShare >= 0.2) {
    band = 1;
    reason = 'protein_share';
  } else if (proteinShare >= 0.14) {
    band = 2;
    reason = 'protein_share';
  } else if (proteinShare >= 0.08) {
    band = 3;
    reason = 'protein_share';
  } else {
    band = 4;
    reason = 'protein_share';
  }

  if (fatShare >= 0.5) {
    band += 1;
    reason = 'fat_heavy';
  }

  return {
    grade: LETTERS[Math.max(0, Math.min(4, band))],
    reason,
    lead,
    kcal: Math.round(kcal),
    protein_g: Math.round(protein),
    carbs_g: Math.round(carbs),
    fat_g: Math.round(fat),
    kcal_100g,
    protein_pct,
    carbs_pct,
    fat_pct,
  };
}

/** A–E from server macros, or null when there is no energy to grade. */
export function holoMealGrade(input: GradeInput): HoloGrade | null {
  return holoMealReport(input)?.grade ?? null;
}
