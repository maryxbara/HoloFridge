/**
 * recipes/streakRecipes.ts — the sixteen streak recipes: every language carries
 * the same amounts, every language opens on the detail page, and the nutrition
 * is the arithmetic of its sources (per serving = total / servings, per 100 g =
 * total × 100 / finished weight).
 */

import { readFileSync } from 'fs';
import path from 'path';
import type { Per100 } from '../../src/nutrition/math.js';
import { checkServable, isServable } from '../../src/recipes/servable.js';
import { STREAK_RECIPE_IDS } from '../../src/recipes/streakRewards.js';
import { STREAK_RECIPES, ingredientGrams, loadStreakTranslations, refKey, streakNutrition } from '../../src/recipes/streakRecipes.js';

const fixture = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'streak-sources-2026-10-20.json'), 'utf-8'));
const SOURCES = new Map<string, Per100>(Object.entries(fixture.sources));
const translations = loadStreakTranslations();

const LOCALES = ['en', 'da', 'nl', 'fi', 'fr', 'de', 'it', 'lt', 'pl', 'pt', 'ro', 'ru', 'es', 'sv', 'uk'];

const DAYS = [3, 7, 14, 30, 60, 90, 180, 365];
const MAIN = STREAK_RECIPES.filter((r) => !r.alternativeFor);
const SAFE = STREAK_RECIPES.filter((r) => r.alternativeFor);

describe('streak recipe records', () => {
  it('has one recipe and one dietary-safe alternative per reward day, each with its own id', () => {
    expect(MAIN.map((r) => r.day)).toEqual(DAYS);
    expect(SAFE.map((r) => r.day)).toEqual(DAYS);
    expect(new Set(STREAK_RECIPES.map((r) => r.id)).size).toBe(16);
    expect(new Set(STREAK_RECIPES.map((r) => r.key)).size).toBe(16);
    for (const r of STREAK_RECIPES) expect(STREAK_RECIPE_IDS.has(r.id)).toBe(true);
    expect(STREAK_RECIPE_IDS.size).toBe(16);
  });

  it('pairs every alternative with the reward of the same day', () => {
    for (const r of SAFE) expect(MAIN.find((m) => m.id === r.alternativeFor)?.day).toBe(r.day);
  });

  it('keeps the alternatives vegan, gluten-free and free of declared allergens', () => {
    const animalOrAllergen = /^(bread|eggs?|feta|salmon|greek|protein_choc|syrup_choc|shrimp|tofu|peanut|ricepaper|philadelphia|mozzarella|turkey|dutchcheese|oats|protein|milk|curd|flour|raisins|stevia\d+|syrup)$/;
    for (const r of SAFE) {
      expect({ key: r.key, dietType: r.dietType, isVegetarian: r.isVegetarian, isGlutenFree: r.isGlutenFree, allergens: r.allergens })
        .toEqual({ key: r.key, dietType: 'vegan', isVegetarian: true, isGlutenFree: true, allergens: [] });
      expect({ key: r.key, lines: r.ingredients.map((i) => i.key).filter((k) => animalOrAllergen.test(k)) }).toEqual({ key: r.key, lines: [] });
    }
  });

  it('marks every finished weight as not measured', () => {
    for (const r of STREAK_RECIPES) {
      expect(r.yieldMeasured).toBe(false);
      expect(r.yieldG).toBeGreaterThan(0);
    }
  });

  it('pins every counted ingredient to one source', () => {
    for (const r of STREAK_RECIPES) {
      for (const ing of r.ingredients) {
        if (ing.quantity == null) expect(ing.ref.source).toBe('none');
        else expect(['usda', 'off', 'label', 'zero']).toContain(ing.ref.source);
        if (ing.ref.source === 'zero' || ing.ref.source === 'none') expect(ing.ref.note.length).toBeGreaterThan(0);
        const key = refKey(ing.ref);
        if (ing.ref.source === 'label') expect(ing.ref.url).toMatch(/^https:\/\//);
        else if (key) expect(SOURCES.has(key)).toBe(true);
      }
    }
  });
});

describe('streak recipe translations', () => {
  it('covers 16 recipes × 15 languages', () => {
    expect(translations.locales).toEqual(LOCALES);
    let records = 0;
    for (const r of STREAK_RECIPES) {
      for (const locale of LOCALES) {
        expect(translations.recipes[r.key][locale]).toBeDefined();
        records++;
      }
    }
    expect(records).toBe(240);
    expect(Object.keys(translations.recipes).sort()).toEqual(STREAK_RECIPES.map((r) => r.key).sort());
  });

  it.each(STREAK_RECIPES.map((r) => [r.key, r] as const))('%s has the canonical amounts in every language', (_key, r) => {
    for (const locale of LOCALES) {
      const text = translations.recipes[r.key][locale];
      expect(text.ingredients.map((i) => [i.key, i.quantity, i.unit])).toEqual(r.ingredients.map((i) => [i.key, i.quantity, i.unit]));
      for (const line of text.ingredients) expect(line.name.trim().length).toBeGreaterThan(0);
    }
  });

  it.each(STREAK_RECIPES.map((r) => [r.key, r] as const))('%s opens on the detail page in every language', (_key, r) => {
    for (const locale of LOCALES) {
      const text = translations.recipes[r.key][locale];
      const check = checkServable({
        title: text.title,
        ingredients: text.ingredients,
        steps: text.steps.map((description, i) => ({ number: i + 1, description })),
        calories: 200,
        protein: 10,
        carbs: 10,
        fats: 10,
        prep_time_minutes: r.prepMinutes,
        cook_time_minutes: r.cookMinutes,
      });
      expect({ locale, ok: isServable(check) }).toEqual({ locale, ok: true });
    }
  });

  it('gives every recipe a one-sentence description in every language', () => {
    for (const r of STREAK_RECIPES) {
      for (const locale of LOCALES) {
        const d = translations.recipes[r.key][locale].description;
        expect(d).not.toMatch(/!/);
        expect(d.trim().split(/(?<=[.?])\s+(?=\S)/).length).toBe(1);
      }
    }
  });

  it('splits methods into steps without breaking abbreviations', () => {
    for (const r of STREAK_RECIPES) {
      for (const locale of LOCALES) {
        for (const step of translations.recipes[r.key][locale].steps) expect(step.length).toBeGreaterThanOrEqual(10);
      }
    }
    for (const r of SAFE) {
      const steps = r.day === 3 ? 6 : 3;
      for (const locale of LOCALES) expect({ at: `${r.key}/${locale}`, steps: translations.recipes[r.key][locale].steps.length }).toEqual({ at: `${r.key}/${locale}`, steps });
    }
    expect(translations.recipes.streak_60_dietary_safe.da.steps[2]).toMatch(/ca\. 40–50 minutter/);
    expect(translations.recipes.streak_7_dietary_safe.lt.steps[1]).toMatch(/po 10 min\. vėl/);
  });
});

describe('streak recipe nutrition', () => {
  const computed = STREAK_RECIPES.map((r) => ({ r, n: streakNutrition(r, SOURCES) }));

  it.each(computed.map((c) => [c.r.key, c] as const))('%s: total is the sum of its ingredients', (_key, { n }) => {
    const sum = (k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => n.ingredients.reduce((a, i) => a + i[k], 0);
    expect(n.total.kcal).toBe(Math.round(sum('kcal')));
    expect(n.total.protein_g).toBeCloseTo(sum('protein_g'), 1);
    expect(n.total.carbs_g).toBeCloseTo(sum('carbs_g'), 1);
    expect(n.total.fat_g).toBeCloseTo(sum('fat_g'), 1);
  });

  it.each(computed.map((c) => [c.r.key, c] as const))('%s: per serving and per 100 g follow from the total', (_key, { r, n }) => {
    expect(Math.abs(n.perServing.kcal * r.servings - n.total.kcal)).toBeLessThanOrEqual(r.servings / 2);
    expect(n.per100g.kcal).toBe(Math.round((n.total.kcal * 100) / r.yieldG));
    expect(n.per100g.protein_g).toBeCloseTo((n.total.protein_g * 100) / r.yieldG, 1);
    expect(n.per100g.fat_g).toBeCloseTo((n.total.fat_g * 100) / r.yieldG, 1);
    expect(n.yieldG).toBe(r.yieldG);
  });

  it.each(computed.map((c) => [c.r.key, c] as const))('%s: energy agrees with its macros (Atwater, ±15 %)', (_key, { r, n }) => {
    const polyolCarbs = n.ingredients
      .filter((i) => r.ingredients.some((ing) => ing.key === i.key && ing.ref.source === 'off' && ing.ref.carbsArePolyols))
      .reduce((a, i) => a + i.carbs_g, 0);
    const atwater = 4 * n.total.protein_g + 4 * (n.total.carbs_g - polyolCarbs) + 9 * n.total.fat_g;
    expect(Math.abs(atwater - n.total.kcal) / n.total.kcal).toBeLessThan(0.15);
  });

  it('weighs liquids by density and applies a per-100 ml label to the millilitres', () => {
    const chia = STREAK_RECIPES.find((r) => r.key === 'streak_7')!;
    const coconut = chia.ingredients.find((i) => i.key === 'coconut')!;
    expect(ingredientGrams(coconut)).toBe(220);
    const rolls = STREAK_RECIPES.find((r) => r.key === 'streak_14')!;
    expect(ingredientGrams(rolls.ingredients.find((i) => i.key === 'orange')!)).toBeCloseTo(73.36, 2);
    const n = streakNutrition(chia, SOURCES);
    expect(n.ingredients.find((i) => i.key === 'coconut')!.kcal).toBe(31);
  });

  it('counts "to taste" lines as nothing', () => {
    const pumpkin = streakNutrition(STREAK_RECIPES.find((r) => r.key === 'streak_60')!, SOURCES);
    expect(pumpkin.ingredients.find((i) => i.key === 'seasoning')).toMatchObject({ grams: null, kcal: 0 });
  });

  it('takes the stevia sweetener from its label: no energy, its erythritol as carbohydrate', () => {
    const syrniki = streakNutrition(STREAK_RECIPES.find((r) => r.key === 'streak_365')!, SOURCES);
    expect(syrniki.ingredients.find((i) => i.key === 'stevia45')).toMatchObject({ grams: 45, kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 44.7 });
  });

  it('pins the brand-dependent items to labelled products', () => {
    const refs = STREAK_RECIPES.flatMap((r) => r.ingredients.map((i) => [`${r.key}.${i.key}`, refKey(i.ref)] as const));
    expect(Object.fromEntries(refs.filter(([k]) => /protein|syrup|stevia/.test(k)))).toEqual({
      'streak_7.protein_choc': 'off:5055534302682',
      'streak_7.syrup_choc': 'off:5600961114195',
      'streak_90.protein': 'off:5055534302903',
      'streak_180.stevia25': 'off:9342985000585',
      'streak_365.stevia45': 'off:9342985000585',
      'streak_365.syrup': 'off:7090017542085',
      'streak_7_dietary_safe.pea_protein': 'off:5060142012267',
    });
    const zero = STREAK_RECIPES.flatMap((r) => r.ingredients.filter((i) => i.ref.source === 'zero').map((i) => `${r.key}.${i.key}`));
    expect(zero).toEqual(['streak_90_dietary_safe.water', 'streak_365_dietary_safe.water']);
  });

  it('never lets an alternative finish heavier than its ingredients', () => {
    for (const { r, n } of computed.filter((c) => c.r.alternativeFor)) {
      if (r.yieldBasis === 'sum_of_ingredients') expect(r.yieldG).toBe(n.rawWeightG);
      else expect(r.yieldG).toBeLessThan(n.rawWeightG);
    }
    expect(SAFE.filter((r) => r.yieldBasis === 'sum_of_ingredients').map((r) => r.day)).toEqual([7, 14, 90, 365]);
  });

  it('takes day 3\'s grain-free bread from its manufacturer label', () => {
    const toast = STREAK_RECIPES.find((r) => r.key === 'streak_3_dietary_safe')!;
    const labels = STREAK_RECIPES.flatMap((r) => r.ingredients.filter((i) => i.ref.source === 'label').map((i) => `${r.key}.${i.key}`));
    expect(labels).toEqual(['streak_3_dietary_safe.grainfree_bread']);
    expect(streakNutrition(toast, SOURCES).ingredients.find((i) => i.key === 'grainfree_bread')).toMatchObject({ grams: 60, kcal: 103, protein_g: 3.8, carbs_g: 12.8, fat_g: 3.2 });
  });

  it('lists the allergens the pinned labels declare', () => {
    const allergens = (key: string) => STREAK_RECIPES.find((r) => r.key === key)!.allergens;
    expect(allergens('streak_7')).toEqual(expect.arrayContaining(['dairy', 'soy', 'sulfites']));
    expect(allergens('streak_90')).toEqual(expect.arrayContaining(['dairy', 'soy']));
  });

  it('gives syrniki a per-piece figure without the toppings', () => {
    const n = streakNutrition(STREAK_RECIPES.find((r) => r.key === 'streak_365')!, SOURCES);
    const dough = n.ingredients.filter((i) => i.key !== 'berries' && i.key !== 'syrup').reduce((a, i) => a + i.kcal, 0);
    expect(n.perPiece!.kcal).toBe(Math.round(dough / 9));
  });

  it('refuses to compute when a source is missing', () => {
    const partial = new Map(SOURCES);
    partial.delete('off:5453007100948');
    expect(() => streakNutrition(STREAK_RECIPES.find((r) => r.key === 'streak_7')!, partial)).toThrow(/coconut/);
  });

  it('matches the values seeded on 20 Oct 2026', () => {
    expect(computed.map(({ r, n }) => [r.day, n.total.kcal, n.perServing.kcal, n.per100g.kcal])).toEqual([
      [3, 600, 600, 190],
      [7, 550, 275, 126],
      [14, 470, 235, 101],
      [30, 467, 234, 146],
      [60, 940, 235, 102],
      [90, 647, 324, 160],
      [180, 1107, 185, 170],
      [365, 811, 270, 135],
      [3, 360, 360, 120],
      [7, 544, 272, 99],
      [14, 462, 231, 99],
      [30, 448, 224, 86],
      [60, 640, 160, 67],
      [90, 552, 276, 155],
      [180, 527, 132, 66],
      [365, 877, 292, 175],
    ]);
  });
});
