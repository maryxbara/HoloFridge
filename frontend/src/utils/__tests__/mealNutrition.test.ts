/**
 * Meal nutrition calculation tests.
 *
 * Covers the per-100g totals over used ingredients, the piece/pack weight a
 * counted "pcs" amount is converted through, skipping of ingredients whose
 * nutrition or weight is unknown (estimate flag), and the per-portion division
 * by the servings from the servings modal (one person's portion, never the
 * batch).
 */

import {
  computeUsedItemsNutrition,
  estimateGramsForUnit,
  perPortionNutrition,
  PORTION_GRAMS,
  recipeCostPerPortion,
  recipeKcalPer100g,
  recipeNutritionPer100g,
  recipePerServingNutrition,
  recipePortionCount,
  recipePortionNutrition,
  scalePortion,
  usedItemsPortionNutrition,
} from '../mealNutrition';
import { setProductSizeOverrides } from '../productSizeOverrides';

afterEach(() => {
  setProductSizeOverrides(null);
});

describe('estimateGramsForUnit', () => {
  it('converts weight and volume units to grams', () => {
    expect(estimateGramsForUnit(250, 'g')).toBe(250);
    expect(estimateGramsForUnit(1.5, 'kg')).toBe(1500);
    expect(estimateGramsForUnit(200, 'ml')).toBe(200);
    expect(estimateGramsForUnit(2, 'L')).toBe(2000);
  });

  it('returns no weight for a piece amount of an unknown product', () => {
    expect(estimateGramsForUnit(2, 'pcs')).toBe(0);
    expect(estimateGramsForUnit(1, 'pcs', 'Mystery product')).toBe(0);
  });

  it('uses the product typical piece weight when the name is known', () => {
    expect(estimateGramsForUnit(2, 'pcs', 'Bananas')).toBe(240); // 120 g each
    expect(estimateGramsForUnit(3, 'pcs', 'Eggs')).toBe(180); // 60 g each
  });

  it('resolves the piece weight for a name stored in another language', () => {
    // Items keep the name they were added in; the piece weight is looked up by
    // canonical product key, so it must not depend on the language.
    expect(estimateGramsForUnit(3, 'pcs', 'Kiaušiniai')).toBe(180);
    expect(estimateGramsForUnit(3, 'pcs', 'Eier')).toBe(180);
    expect(estimateGramsForUnit(3, 'pcs', 'Яйця')).toBe(180);
  });

  it('prefers the user product rule over the base piece weight', () => {
    setProductSizeOverrides({ eggs: { amount: 70, unit: 'g' } });
    expect(estimateGramsForUnit(3, 'pcs', 'Eggs')).toBe(210);
    expect(estimateGramsForUnit(3, 'pcs', 'Eier')).toBe(210);
  });

  it('reads a piece amount of a pack product as one pack', () => {
    // Products sold by weight are still added as "1 pcs", meaning one pack.
    expect(estimateGramsForUnit(1, 'pcs', 'Yogurt')).toBe(450);
    setProductSizeOverrides({ yogurt: { amount: 200, unit: 'g' } });
    expect(estimateGramsForUnit(1, 'pcs', 'Yogurt')).toBe(200);
  });

  it('ignores the product name for weight/volume units', () => {
    expect(estimateGramsForUnit(250, 'g', 'Bananas')).toBe(250);
  });
});

describe('computeUsedItemsNutrition', () => {
  it('sums nutrition from per-100g values scaled by used grams', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 200, unit: 'g', calories_per_100g: 100, protein_per_100g: 10, fat_per_100g: 5, carbs_per_100g: 20 },
      { quantity: 0.5, unit: 'kg', calories_per_100g: 50, protein_per_100g: 2, fat_per_100g: 1, carbs_per_100g: 10 },
    ]);
    expect(totals.kcal).toBeCloseTo(200 + 250, 6);
    expect(totals.protein).toBeCloseTo(20 + 10, 6);
    expect(totals.fat).toBeCloseTo(10 + 5, 6);
    expect(totals.carbs).toBeCloseTo(40 + 50, 6);
    expect(totals.hasAny).toBe(true);
    expect(totals.skippedAny).toBe(false);
  });

  it('uses the typical piece weight for named piece-based ingredients', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 2, unit: 'pcs', name: 'Bananas', calories_per_100g: 89 },
    ]);
    // 2 × 120 g = 240 g → 89 × 2.4
    expect(totals.kcal).toBeCloseTo(213.6, 6);
  });

  // The repro that shipped 888 kcal for three eggs: the item was stored under a
  // non-English name, no piece weight was found and each egg was counted as a
  // 200 g generic piece (600 g of egg).
  it('keeps a piece-based ingredient at its real weight, whatever its name', () => {
    const eggs = {
      quantity: 3,
      unit: 'pcs',
      calories_per_100g: 148,
      protein_per_100g: 12.4,
      fat_per_100g: 9.96,
      carbs_per_100g: 0.96,
    };

    for (const name of ['Eggs', 'Eier', 'Kiaušiniai']) {
      const totals = computeUsedItemsNutrition([{ ...eggs, name }]);
      // 3 × 60 g = 180 g → 148 × 1.8
      expect(totals.kcal).toBeCloseTo(266.4, 6);
      expect(totals.protein).toBeCloseTo(22.32, 6);
      expect(totals.hasAny).toBe(true);
      expect(totals.skippedAny).toBe(false);
      expect(perPortionNutrition(totals, 1)).toEqual({
        kcal: 266,
        protein: 22,
        fat: 18,
        carbs: 2,
      });
    }
  });

  it('scales a piece-based ingredient by the user product rule', () => {
    setProductSizeOverrides({ eggs: { amount: 70, unit: 'g' } });
    const totals = computeUsedItemsNutrition([
      { quantity: 3, unit: 'pcs', name: 'Eier', calories_per_100g: 148, protein_per_100g: 12.4 },
    ]);
    // 3 × 70 g = 210 g → 148 × 2.1
    expect(totals.kcal).toBeCloseTo(310.8, 6);
    expect(totals.protein).toBeCloseTo(26.04, 6);
  });

  it('skips a counted ingredient whose weight is unknown instead of guessing', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 2, unit: 'pcs', name: 'Mystery product', calories_per_100g: 148 },
    ]);
    expect(totals.kcal).toBe(0);
    expect(totals.hasAny).toBe(false);
    expect(totals.skippedAny).toBe(true);
  });

  it('skips ingredients without nutrition data and flags the estimate', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 100, unit: 'g', calories_per_100g: 100, protein_per_100g: 10, fat_per_100g: 5, carbs_per_100g: 20 },
      { quantity: 300, unit: 'g' },
    ]);
    expect(totals.kcal).toBeCloseTo(100, 6);
    expect(totals.hasAny).toBe(true);
    expect(totals.skippedAny).toBe(true);
  });

  it('reports hasAny=false when no ingredient carries nutrition data', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 2, unit: 'pcs' },
      { quantity: 100, unit: 'g', calories_per_100g: null },
    ]);
    expect(totals.hasAny).toBe(false);
    expect(totals.skippedAny).toBe(true);
    expect(totals.kcal).toBe(0);
  });

  it('missing macro fields contribute 0 without skipping the ingredient', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 100, unit: 'g', calories_per_100g: 80 },
    ]);
    expect(totals.kcal).toBeCloseTo(80, 6);
    expect(totals.protein).toBe(0);
    expect(totals.hasAny).toBe(true);
    expect(totals.skippedAny).toBe(false);
  });
});

describe('usedItemsPortionNutrition', () => {
  // The repro that shipped 785 kcal "per portion" for a fruit salad: a counted
  // "1 pcs" is a whole 1000 g pineapple and a 500 g pack of grapes, and asking
  // the user how many servings the dish made let the answer "1" declare all
  // 1.5 kg of it to be a single plate.
  it('serves a PORTION_GRAMS plate of a batch bigger than one portion', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 1, unit: 'pcs', name: 'Ананас', calories_per_100g: 50 },
      { quantity: 1, unit: 'pcs', name: 'Виноград червоний', calories_per_100g: 57 },
    ]);
    expect(totals.grams).toBe(1500);
    expect(totals.kcal).toBeCloseTo(785, 6);

    // 250 g of 1500 g is a sixth of the batch.
    expect(usedItemsPortionNutrition(totals)?.kcal).toBe(131);
  });

  it('treats a batch lighter than one portion as the portion', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 1, unit: 'pcs', name: 'Лимон', calories_per_100g: 29 },
      { quantity: 1, unit: 'pcs', name: 'Orange', calories_per_100g: 47 },
    ]);
    expect(totals.grams).toBe(240);
    expect(totals.grams).toBeLessThan(PORTION_GRAMS);

    // Nobody eats more of a dish than was cooked: 29 + 65.8 kcal, all of it.
    expect(usedItemsPortionNutrition(totals)?.kcal).toBe(95);
  });

  it('scales the plate by the portions eaten', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 500, unit: 'g', calories_per_100g: 100, protein_per_100g: 10 },
    ]);
    const portion = usedItemsPortionNutrition(totals)!;
    expect(portion).toEqual({ kcal: 250, protein: 25, fat: 0, carbs: 0 });
    expect(scalePortion(portion, 2)).toEqual({ kcal: 500, protein: 50, fat: 0, carbs: 0 });
  });

  it('has no portion when nothing could be weighed', () => {
    const totals = computeUsedItemsNutrition([
      { quantity: 2, unit: 'pcs', name: 'Mystery product', calories_per_100g: 148 },
    ]);
    expect(totals.grams).toBe(0);
    expect(usedItemsPortionNutrition(totals)).toBeNull();
  });
});

describe('recipePerServingNutrition', () => {
  it('takes the stored fields as they are, one serving already', () => {
    expect(recipePerServingNutrition({ calories: 520, protein: 31, fats: 18, carbs: 44 })).toEqual({
      kcal: 520,
      protein: 31,
      fat: 18,
      carbs: 44,
    });
  });

  it('has nothing to show for a figure outside the plausible band', () => {
    expect(recipePerServingNutrition({ calories: 6000 })).toBeNull();
    expect(recipePerServingNutrition({ calories: 12 })).toBeNull();
    expect(recipePerServingNutrition({ calories: null })).toBeNull();
  });
});

describe('recipeNutritionPer100g', () => {
  // The stored fields are ONE serving while total_weight_g is the whole batch,
  // so the servings count is what ties them together. Leaving it out is the bug
  // that put every *_per_100g column in the library a factor of `servings` low.
  const recipe = { calories: 500, protein: 40, fats: 20, carbs: 60, servings: 4, total_weight_g: 2000 };

  it('scales the serving up to the batch before dividing by the batch weight', () => {
    const per100g = recipeNutritionPer100g(recipe)!;
    expect(per100g.kcal).toBeCloseTo(100, 6); // 500 x 4 / 2000 x 100
    expect(per100g.protein).toBeCloseTo(8, 6);
    expect(per100g.fat).toBeCloseTo(4, 6);
    expect(per100g.carbs).toBeCloseTo(12, 6);
  });

  it('does not divide one serving by the whole batch', () => {
    // 500 / 2000 x 100 = 25, the value the columns used to hold.
    expect(recipeNutritionPer100g(recipe)!.kcal).not.toBeCloseTo(25, 6);
  });

  it('agrees with the serving figure when the recipe makes one serving', () => {
    const single = { calories: 500, servings: 1, total_weight_g: 500 };
    expect(recipeNutritionPer100g(single)!.kcal).toBeCloseTo(100, 6);
  });

  it('has no density without a batch weight', () => {
    expect(recipeNutritionPer100g({ calories: 500, servings: 4 })).toBeNull();
    expect(recipeNutritionPer100g({ calories: 500, servings: 4, total_weight_g: 0 })).toBeNull();
  });

  it('rejects a density nothing edible could reach', () => {
    // 760 x 2 / 100 x 100 = 1520 kcal/100g, denser than pure fat: one of the
    // three inputs is wrong, so no portion can be derived from it.
    expect(recipeNutritionPer100g({ calories: 760, servings: 2, total_weight_g: 100 })).toBeNull();
  });

  it('rounds for the card chip', () => {
    expect(recipeKcalPer100g({ calories: 880, servings: 2, total_weight_g: 923 })).toBe(191);
  });
});

describe('recipePortionNutrition', () => {
  const recipe = { calories: 500, protein: 40, fats: 20, carbs: 60, servings: 4, total_weight_g: 2000 };

  it('serves a fixed weight of finished dish, not the recipe author serving', () => {
    // 100 kcal/100g x 250 g
    expect(recipePortionNutrition(recipe)).toEqual({ kcal: 250, protein: 20, fat: 10, carbs: 30 });
  });

  it('counts how many such plates the batch yields', () => {
    expect(recipePortionCount(recipe)).toBeCloseTo(2000 / PORTION_GRAMS, 6);
  });

  it('quotes cost against the same plate as the nutrition', () => {
    // 8 portions per batch, 4 servings at 4.00 -> 16.00 total -> 2.00 a portion
    expect(recipeCostPerPortion(recipe, 4)).toBeCloseTo(2, 6);
  });

  it('stays on the recipe own servings when there is no batch weight', () => {
    const noWeight = { ...recipe, total_weight_g: null };
    expect(recipePortionNutrition(noWeight)).toBeNull();
    expect(recipePortionCount(noWeight)).toBeNull();
    expect(recipeCostPerPortion(noWeight, 4)).toBeNull();
  });
});

describe('perPortionNutrition', () => {
  const totals = { kcal: 900, protein: 60, fat: 30, carbs: 90, hasAny: true, skippedAny: false };

  it('divides the totals by the servings from the servings modal', () => {
    expect(perPortionNutrition(totals, 3)).toEqual({ kcal: 300, protein: 20, fat: 10, carbs: 30 });
  });

  it('supports half servings from the stepper', () => {
    expect(perPortionNutrition(totals, 1.5)).toEqual({ kcal: 600, protein: 40, fat: 20, carbs: 60 });
  });

  it('falls back to one portion for zero/invalid servings', () => {
    expect(perPortionNutrition(totals, 0).kcal).toBe(900);
    expect(perPortionNutrition(totals, NaN).kcal).toBe(900);
  });
});
