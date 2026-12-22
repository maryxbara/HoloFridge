/**
 * nutrition/math.ts — table-driven, every branch (B4.4, S3 acceptance: 100 %).
 */

import {
  ACTIVITY_MULTIPLIER,
  adaptedRecipe,
  ageFromBirthYear,
  bmr,
  itemMacros,
  kcalTarget,
  kcalTargetFromFormula,
  KCAL_PER_KG,
  WEIGHT_GOAL_PACES,
  weightGoalSuggestion,
  mealEstimate,
  mealTotal,
  per100Consistent,
  per100gCooked,
  portionRange,
  PORTION_MIN_BAND,
  recipePerServing,
  round2,
  roundKcal,
  roundMacro,
  servingFromRecipe,
  tdee,
  toGrams,
} from '../../src/nutrition/math';

const CHICKEN = { kcal_100g: 195, protein_100g: 29.55, carbs_100g: 0, fat_100g: 7.72 };

describe('rounding', () => {
  it('kcal to integer, macros to 0.1, amounts to 0.01', () => {
    expect(roundKcal(12.5)).toBe(13);
    expect(roundKcal(12.4)).toBe(12);
    expect(roundMacro(1.25)).toBe(1.3);
    expect(roundMacro(1.24)).toBe(1.2);
    expect(round2(1.005)).toBe(1);
    expect(round2(1.015)).toBe(1.01);
  });
});

describe('itemMacros', () => {
  it.each([
    [100, { kcal: 195, protein_g: 29.6, carbs_g: 0, fat_g: 7.7 }],
    [150, { kcal: 293, protein_g: 44.3, carbs_g: 0, fat_g: 11.6 }],
    [50, { kcal: 98, protein_g: 14.8, carbs_g: 0, fat_g: 3.9 }],
  ])('%d g of chicken', (grams, expected) => {
    expect(itemMacros(CHICKEN, grams)).toEqual(expected);
  });

  it.each([0, -10, Number.NaN, Number.POSITIVE_INFINITY])('rejects grams=%p', (grams) => {
    expect(() => itemMacros(CHICKEN, grams)).toThrow(RangeError);
  });
});

describe('mealTotal', () => {
  const high = { kcal: 300, protein_g: 20, carbs_g: 10.5, fat_g: 5, confidence: 'high' as const };
  const med = { kcal: 200, protein_g: 5, carbs_g: 30, fat_g: 2.2, confidence: 'med' as const };
  const low = { kcal: 100, protein_g: 1, carbs_g: 2, fat_g: 0.1, confidence: 'low' as const };

  it('sums and leaves the range null when no item is low confidence', () => {
    expect(mealTotal([high, med])).toEqual({ kcal: 500, protein_g: 25, carbs_g: 40.5, fat_g: 7.2, kcal_low: null, kcal_high: null });
  });

  it('puts low-confidence items at ±30 % in the range and only those', () => {
    expect(mealTotal([high, low])).toEqual({ kcal: 400, protein_g: 21, carbs_g: 12.5, fat_g: 5.1, kcal_low: 370, kcal_high: 430 });
  });

  it('is zero for an empty meal, not null', () => {
    expect(mealTotal([])).toEqual({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, kcal_low: null, kcal_high: null });
  });
});

describe('per100gCooked', () => {
  it('divides the dish by its finished weight', () => {
    const dish = { kcal: 1286, protein_g: 61, carbs_g: 120, fat_g: 70, kcal_low: null, kcal_high: null };
    expect(per100gCooked(dish, 670)).toEqual({ kcal: 192, protein_g: 9.1, carbs_g: 17.9, fat_g: 10.4, kcal_low: null, kcal_high: null });
  });

  it('scales the range with the total', () => {
    const dish = { kcal: 400, protein_g: 21, carbs_g: 12.5, fat_g: 5.2, kcal_low: 370, kcal_high: 430 };
    expect(per100gCooked(dish, 200)).toEqual({ kcal: 200, protein_g: 10.5, carbs_g: 6.3, fat_g: 2.6, kcal_low: 185, kcal_high: 215 });
  });

  it.each([0, -10, Number.NaN, Number.POSITIVE_INFINITY])('rejects cookedGrams=%p', (grams) => {
    expect(() => per100gCooked({ kcal: 1, protein_g: 0, carbs_g: 0, fat_g: 0, kcal_low: null, kcal_high: null }, grams)).toThrow(RangeError);
  });
});

describe('servingFromRecipe', () => {
  const perServing = { kcal: 520, protein_g: 31.3, carbs_g: 44.1, fat_g: 18.9 };
  it.each([
    [0.5, { kcal: 260, protein_g: 15.7, carbs_g: 22.1, fat_g: 9.5 }],
    [1, perServing],
    [1.5, { kcal: 780, protein_g: 47, carbs_g: 66.2, fat_g: 28.4 }],
  ])('portion %p', (portion, expected) => {
    expect(servingFromRecipe(perServing, portion)).toEqual(expected);
  });
  it('rejects any other portion', () => {
    expect(() => servingFromRecipe(perServing, 2)).toThrow(RangeError);
  });
});

describe('Mifflin-St Jeor', () => {
  it('male 80 kg / 180 cm / 30 y → BMR 1780', () => {
    expect(bmr('male', 80, 180, 30)).toBe(1780);
  });
  it('female constant is −161', () => {
    expect(bmr('female', 80, 180, 30)).toBe(1780 - 5 - 161);
  });
  it.each(Object.entries(ACTIVITY_MULTIPLIER))('tdee × %s', (level, factor) => {
    expect(tdee(1780, level as keyof typeof ACTIVITY_MULTIPLIER)).toBeCloseTo(1780 * factor, 6);
  });
  it.each([
    [1780 * 1.55, 2760],
    [2764, 2760],
    [2765, 2770],
    [900, 1200],
    [9000, 4000],
  ])('kcalTarget(%p) = %p (rounded to 10, clamped 1200..4000)', (input, expected) => {
    expect(kcalTarget(input)).toBe(expected);
  });
  it('kcalTargetFromFormula runs the whole path with the birth year', () => {
    const now = new Date('2026-10-06T00:00:00Z');
    expect(ageFromBirthYear(1996, now)).toBe(30);
    expect(kcalTargetFromFormula({ sex: 'male', weight_kg: 80, height_cm: 180, birth_year: 1996, activity_level: 'moderate' }, now)).toBe(2760);
    expect(kcalTargetFromFormula({ sex: 'female', weight_kg: 40, height_cm: 150, birth_year: 1940, activity_level: 'sedentary' }, now)).toBe(1200);
  });
  it('defaults to the current date', () => {
    const thisYear = new Date().getUTCFullYear();
    expect(ageFromBirthYear(thisYear - 30)).toBe(30);
    expect(kcalTargetFromFormula({ sex: 'male', weight_kg: 80, height_cm: 180, birth_year: thisYear - 30, activity_level: 'moderate' })).toBe(2760);
  });
});

describe('weightGoalSuggestion', () => {
  const now = new Date('2026-10-13T00:00:00Z');
  // male 80 kg / 180 cm / 30 y, moderate → BMR 1780, TDEE 2759 → upkeep 2760
  const man = { sex: 'male' as const, weight_kg: 80, height_cm: 180, birth_year: 1996, activity_level: 'moderate' as const };

  it('lose 4 kg at 0.5 kg a week: 550 under upkeep, 8 weeks', () => {
    expect(weightGoalSuggestion(man, 76, 0.5, now)).toEqual({ tdee: 2760, direction: 'lose', deficit: 550, suggested_kcal: 2210, weeks: 8, floored: false });
  });
  it('gain adds the same amount and counts the weeks the same way', () => {
    const s = weightGoalSuggestion(man, 83, 0.25, now);
    expect(s).toMatchObject({ direction: 'gain', deficit: 280, suggested_kcal: 3040, floored: false });
    expect(s.weeks).toBe(Math.ceil(3 / ((280 * 7) / 7700)));
  });
  it('the same weight means keep: no deficit, no weeks, upkeep as the suggestion', () => {
    expect(weightGoalSuggestion(man, 80, 0.5, now)).toEqual({ tdee: 2760, direction: 'keep', deficit: 0, suggested_kcal: 2760, weeks: 0, floored: false });
  });
  it('never suggests below 1200: the deficit shrinks and the weeks stretch', () => {
    // female 55 kg / 160 cm / 60 y sedentary → BMR 1089, TDEE 1306.8 → upkeep 1310
    const s = weightGoalSuggestion({ sex: 'female', weight_kg: 55, height_cm: 160, birth_year: 1966, activity_level: 'sedentary' }, 52, 0.5, now);
    expect(s.suggested_kcal).toBe(1200);
    expect(s.floored).toBe(true);
    expect(s.deficit).toBe(110);
    expect(s.weeks).toBe(Math.ceil(3 / ((110 * 7) / 7700)));
  });
  it('the three paces are the sheet\'s and nothing else', () => {
    expect(WEIGHT_GOAL_PACES).toEqual([0.25, 0.5, 0.75]);
    expect(KCAL_PER_KG).toBe(7700);
  });
});

describe('toGrams', () => {
  const food = { density_g_ml: 1.03, serving_g: { serving: 250, slice: 30, pcs: 60, cup: 240, tbsp: 15, tsp: 5 } };

  it('grams pass through as user weight', () => {
    expect(toGrams(123.456, 'g')).toEqual({ grams: 123.46, conversion_source: 'user_weight' });
  });
  it('ml needs a density from the table', () => {
    expect(toGrams(200, 'ml', food)).toEqual({ grams: 206, conversion_source: 'density_table' });
    expect(toGrams(200, 'ml', { density_g_ml: null })).toBeNull();
    expect(toGrams(200, 'ml', { density_g_ml: 0 })).toBeNull();
    expect(toGrams(200, 'ml')).toBeNull();
  });
  it.each(['serving', 'slice', 'pcs', 'cup', 'tbsp', 'tsp'] as const)('%s only with a database weight', (unit) => {
    expect(toGrams(2, unit, food)).toEqual({ grams: 2 * food.serving_g[unit], conversion_source: 'db_serving' });
    expect(toGrams(2, unit, { serving_g: { [unit]: null } })).toBeNull();
    expect(toGrams(2, unit, { serving_g: { [unit]: 0 } })).toBeNull();
    expect(toGrams(2, unit, { serving_g: null })).toBeNull();
    expect(toGrams(2, unit)).toBeNull();
  });
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects amount=%p', (amount) => {
    expect(toGrams(amount, 'g')).toBeNull();
  });
});

describe('adaptedRecipe', () => {
  const butter = { key: 'butter', kcal: 717, protein_g: 0.9, carbs_g: 0.1, fat_g: 81.1 };
  const flour = { key: 'flour', kcal: 728, protein_g: 20, carbs_g: 152, fat_g: 2 };
  const oil = { kcal: 640, protein_g: 0, carbs_g: 0, fat_g: 72 };

  it('removes, adds, recomputes per serving and reports the kcal difference', () => {
    const result = adaptedRecipe({ servings: 4, original: [butter, flour], removedKeys: ['butter'], replacements: [oil] });
    expect(result.total).toEqual({ kcal: 1368, protein_g: 20, carbs_g: 152, fat_g: 74 });
    expect(result.perServing).toEqual({ kcal: 342, protein_g: 5, carbs_g: 38, fat_g: 18.5 });
    expect(result.kcalDiffPerServing).toBe(342 - 361);
  });
  it('is the identity with nothing removed or added', () => {
    const result = adaptedRecipe({ servings: 2, original: [butter], removedKeys: [], replacements: [] });
    expect(result.perServing.kcal).toBe(359);
    expect(result.kcalDiffPerServing).toBe(0);
  });
  it.each([0, -1, 1.5])('rejects servings=%p', (servings) => {
    expect(() => adaptedRecipe({ servings, original: [], removedKeys: [], replacements: [] })).toThrow(RangeError);
  });
});

describe('recipePerServing', () => {
  it('divides grounded ingredient totals by servings', () => {
    expect(
      recipePerServing(
        [
          { kcal: 400, protein_g: 10, carbs_g: 50, fat_g: 10 },
          { kcal: 200, protein_g: 5.5, carbs_g: 10.2, fat_g: 12.3 },
        ],
        3,
      ),
    ).toEqual({ kcal: 200, protein_g: 5.2, carbs_g: 20.1, fat_g: 7.4 });
  });
  it.each([0, 2.5])('rejects servings=%p', (servings) => {
    expect(() => recipePerServing([], servings)).toThrow(RangeError);
  });
});

describe('per100Consistent', () => {
  it('accepts real food and rejects kJ filed as kcal, macros over 100 g and negative values', () => {
    const avocado = { kcal_100g: 160, protein_100g: 2, carbs_100g: 8.5, fat_100g: 14.7 };
    expect(per100Consistent(avocado)).toBe(true);
    expect(per100Consistent(CHICKEN)).toBe(true);
    expect(per100Consistent({ kcal_100g: 884, protein_100g: 0, carbs_100g: 0, fat_100g: 100 })).toBe(true);
    expect(per100Consistent({ ...avocado, kcal_100g: 670 })).toBe(false);
    expect(per100Consistent({ kcal_100g: 500, protein_100g: 60, carbs_100g: 30, fat_100g: 20 })).toBe(false);
    expect(per100Consistent({ ...avocado, fat_100g: -1 })).toBe(false);
    expect(per100Consistent({ ...avocado, kcal_100g: Number.NaN })).toBe(false);
  });

  it('allows 25 kcal of slack for lean foods', () => {
    expect(per100Consistent({ kcal_100g: 20, protein_100g: 0.5, carbs_100g: 0, fat_100g: 0 })).toBe(true);
    expect(per100Consistent({ kcal_100g: 30, protein_100g: 0, carbs_100g: 0, fat_100g: 0 })).toBe(false);
  });
});

describe('portionRange', () => {
  it('keeps an even model range and recommends the estimate itself', () => {
    expect(portionRange(100, 80, 120, 'med')).toEqual({ grams_min: 80, grams: 100, grams_max: 120, grams_recommended: 100 });
  });

  it.each([
    ['high', 90, 110],
    ['med', 80, 120],
    ['low', 70, 130],
  ] as const)('widens a missing or too-narrow range to the %s band', (confidence, lo, hi) => {
    expect(PORTION_MIN_BAND[confidence]).toBeGreaterThan(0);
    expect(portionRange(100, null, null, confidence)).toMatchObject({ grams_min: lo, grams_max: hi, grams_recommended: 100 });
    expect(portionRange(100, 99, 101, confidence)).toMatchObject({ grams_min: lo, grams_max: hi });
  });

  it('recommends the triangular mean, pulled toward the longer side — not the midpoint of the range', () => {
    // 200 · 240 · 300 → mean 246.7; the midpoint would be 250.
    expect(portionRange(240, 200, 300, 'high').grams_recommended).toBe(247);
    expect(portionRange(240, 150, 270, 'high').grams_recommended).toBe(220);
  });

  it('orders ends that the model put on the wrong side of the estimate, and clips absurd ends', () => {
    expect(portionRange(100, 150, 200, 'med')).toMatchObject({ grams_min: 80, grams_max: 200 });
    expect(portionRange(100, 1, 900, 'med')).toMatchObject({ grams_min: 33, grams_max: 300 });
  });

  it('never goes below 1 g and rejects a non-positive estimate', () => {
    expect(portionRange(1, 1, 1, 'low').grams_min).toBe(1);
    expect(() => portionRange(0, null, null, 'low')).toThrow(RangeError);
    expect(() => portionRange(Number.NaN, null, null, 'low')).toThrow(RangeError);
  });
});

describe('mealEstimate', () => {
  const AVOCADO = { kcal_100g: 160, protein_100g: 2, carbs_100g: 8.5, fat_100g: 14.7 };

  it('sums items at their most likely, range-end and recommended weights from the same per-100 g values', () => {
    const items = [
      { per100: CHICKEN, range: portionRange(150, 120, 180, 'med') },
      { per100: AVOCADO, range: portionRange(100, 80, 140, 'med') },
    ];
    const m = mealEstimate(items);
    const at = (g1: number, g2: number) => mealTotal([{ ...itemMacros(CHICKEN, g1), confidence: 'high' }, { ...itemMacros(AVOCADO, g2), confidence: 'high' }]);
    expect(m.estimate).toEqual((({ kcal, protein_g, carbs_g, fat_g }) => ({ kcal, protein_g, carbs_g, fat_g }))(at(150, 100)));
    expect(m.kcal_min).toBe(at(120, 80).kcal);
    expect(m.kcal_max).toBe(at(180, 140).kcal);
    expect(m.recommended).toEqual((({ kcal, protein_g, carbs_g, fat_g }) => ({ kcal, protein_g, carbs_g, fat_g }))(at(150, 107)));
    expect(m.kcal_min).toBeLessThan(m.estimate.kcal);
    expect(m.kcal_max).toBeGreaterThan(m.estimate.kcal);
  });

  it('keeps the recommended macros consistent with the recommended kcal — never rescaled to a rounded figure', () => {
    const m = mealEstimate([{ per100: AVOCADO, range: portionRange(100, 80, 160, 'med') }]);
    const fromMacros = 4 * m.recommended.protein_g + 4 * m.recommended.carbs_g + 9 * m.recommended.fat_g;
    expect(Math.abs(fromMacros - m.recommended.kcal)).toBeLessThanOrEqual(Math.max(25, m.recommended.kcal * 0.25));
    // 80 · 100 · 160 → 113 g.
    expect(m.recommended).toEqual(itemMacros(AVOCADO, 113));
  });

  it('is empty-safe', () => {
    expect(mealEstimate([])).toEqual({ estimate: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, kcal_min: 0, kcal_max: 0, recommended: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } });
  });
});
