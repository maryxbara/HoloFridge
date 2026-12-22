/**
 * recipes/rankRecipeRecords.ts — the eight rank recipes: one main and one
 * dietary-safe recipe per rank that opens one, the same ids the server keeps
 * out of "For you", every language with the same amounts and opening on the
 * detail page, and nutrition that is the arithmetic of the pinned sources.
 */

import { readFileSync } from 'fs';
import path from 'path';
import type { Per100 } from '../../src/nutrition/math.js';
import { RANK_RECIPE_RECORDS, loadRankTranslations } from '../../src/recipes/rankRecipeRecords.js';
import { RANK_RECIPE_IDS } from '../../src/recipes/rankRecipes.js';
import { checkServable, isServable } from '../../src/recipes/servable.js';
import { refKey, streakNutrition } from '../../src/recipes/streakRecipes.js';
import { HOLO_RECIPE_IDS, notStreakReward } from '../../src/recipes/streakRewards.js';

const fixture = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'rank-sources-2026-11-06.json'), 'utf-8'));
const SOURCES = new Map<string, Per100>(Object.entries(fixture.sources));
const translations = loadRankTranslations();

const LOCALES = ['en', 'da', 'nl', 'fi', 'fr', 'de', 'it', 'lt', 'pl', 'pt', 'ro', 'ru', 'es', 'sv', 'uk'];
const RANKS = ['commis', 'line_cook', 'sous_chef', 'chef_de_cuisine'];
const MAIN = RANK_RECIPE_RECORDS.filter((r) => !r.alternativeFor);
const SAFE = RANK_RECIPE_RECORDS.filter((r) => r.alternativeFor);

describe('rank recipe records', () => {
  it('has one recipe and one dietary-safe alternative per rank, under the ids kept out of "For you"', () => {
    expect(MAIN.map((r) => r.rank)).toEqual(RANKS);
    expect(SAFE.map((r) => r.rank)).toEqual(RANKS);
    for (const r of SAFE) expect(MAIN.find((m) => m.id === r.alternativeFor)?.rank).toBe(r.rank);
    expect([...RANK_RECIPE_IDS].sort()).toEqual(RANK_RECIPE_RECORDS.map((r) => r.id).sort());
    for (const r of RANK_RECIPE_RECORDS) {
      expect(notStreakReward(r)).toBe(false);
      expect(HOLO_RECIPE_IDS.has(r.id)).toBe(true);
    }
  });

  it('gives every recipe its own photo', () => {
    const files = RANK_RECIPE_RECORDS.map((r) => r.photo.file);
    expect(new Set(files).size).toBe(8);
    expect(new Set(RANK_RECIPE_RECORDS.map((r) => r.photo.storageName)).size).toBe(8);
    expect(files).toEqual(['rank_commis.jpg', 'rank_line_cook.jpg', 'rank_sous_chef.jpg', 'rank_chef.jpg', 'rank_commis_safe.jpg', 'rank_line_cook_safe.jpg', 'rank_sous_chef_safe.jpg', 'rank_chef_safe.jpg']);
  });

  it('keeps the alternatives vegan and gluten-free, with no allergen but sulphites and celery', () => {
    const animalOrAllergen = /^(goat_cheese|walnuts|honey|chickenthigh|butter|parmesan|cod|breadcrumbs|dry_white_wine)$/;
    for (const r of SAFE) {
      expect({ key: r.key, dietType: r.dietType, isVegetarian: r.isVegetarian, isGlutenFree: r.isGlutenFree })
        .toEqual({ key: r.key, dietType: 'vegan', isVegetarian: true, isGlutenFree: true });
      expect({ key: r.key, other: r.allergens.filter((a) => a !== 'sulfites' && a !== 'celery') }).toEqual({ key: r.key, other: [] });
      expect({ key: r.key, lines: r.ingredients.map((i) => i.key).filter((k) => animalOrAllergen.test(k)) }).toEqual({ key: r.key, lines: [] });
    }
  });

  it('declares sulphites for vinegar and wine, and celery for stock (EU)', () => {
    for (const r of RANK_RECIPE_RECORDS) {
      const keys = r.ingredients.map((i) => i.key);
      const sulphites = keys.some((k) => k === 'balsamic' || k === 'redwinevinegar' || k === 'dry_white_wine');
      expect({ key: r.key, sulfites: r.allergens.includes('sulfites') }).toEqual({ key: r.key, sulfites: sulphites });
      expect({ key: r.key, celery: r.allergens.includes('celery') }).toEqual({ key: r.key, celery: keys.includes('vegetable_stock') });
    }
  });

  it('labels the parmesan risotto as not vegetarian (animal rennet)', () => {
    const risotto = MAIN.find((r) => r.rank === 'sous_chef')!;
    expect({ dietType: risotto.dietType, isVegetarian: risotto.isVegetarian }).toEqual({ dietType: null, isVegetarian: false });
  });

  it('pins every counted ingredient to one source and every finished weight is an estimate', () => {
    for (const r of RANK_RECIPE_RECORDS) {
      expect(r.yieldMeasured).toBe(false);
      for (const ing of r.ingredients) {
        if (ing.quantity == null) expect(ing.ref.source).toBe('none');
        else expect(['usda', 'off']).toContain(ing.ref.source);
        const key = refKey(ing.ref);
        if (key) expect(SOURCES.has(key)).toBe(true);
        if (ing.unit === 'ml') expect(ing.density).toBeGreaterThan(0);
      }
    }
  });
});

describe('rank recipe translations', () => {
  it('covers 8 recipes × 15 languages', () => {
    expect(translations.locales).toEqual(LOCALES);
    expect(Object.keys(translations.recipes).sort()).toEqual(RANK_RECIPE_RECORDS.map((r) => r.key).sort());
    for (const r of RANK_RECIPE_RECORDS) for (const locale of LOCALES) expect(translations.recipes[r.key][locale]).toBeDefined();
  });

  it.each(RANK_RECIPE_RECORDS.map((r) => [r.key, r] as const))('%s has the canonical amounts and opens on the detail page in every language', (_key, r) => {
    const steps = translations.recipes[r.key].en.steps.length;
    for (const locale of LOCALES) {
      const text = translations.recipes[r.key][locale];
      expect(text.ingredients.map((i) => [i.key, i.quantity, i.unit])).toEqual(r.ingredients.map((i) => [i.key, i.quantity, i.unit]));
      for (const line of text.ingredients) expect(line.name.trim().length).toBeGreaterThan(0);
      expect({ locale, steps: text.steps.length }).toEqual({ locale, steps });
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

  it('gives every recipe a one-sentence description and no exclamation marks', () => {
    for (const r of RANK_RECIPE_RECORDS) {
      for (const locale of LOCALES) {
        const text = translations.recipes[r.key][locale];
        expect(text.description.trim().split(/(?<=[.?])\s+(?=\S)/).length).toBe(1);
        expect([text.title, text.description, ...text.steps].join(' ')).not.toMatch(/!/);
      }
    }
  });
});

describe('rank recipe nutrition', () => {
  const computed = RANK_RECIPE_RECORDS.map((r) => ({ r, n: streakNutrition(r, SOURCES) }));

  it.each(computed.map((c) => [c.r.key, c] as const))('%s: per serving and per 100 g follow from the sum of its ingredients', (_key, { r, n }) => {
    expect(n.total.kcal).toBe(Math.round(n.ingredients.reduce((a, i) => a + i.kcal, 0)));
    expect(Math.abs(n.perServing.kcal * r.servings - n.total.kcal)).toBeLessThanOrEqual(r.servings / 2);
    expect(n.per100g.kcal).toBe(Math.round((n.total.kcal * 100) / r.yieldG));
    expect(r.yieldG).toBeLessThan(n.rawWeightG);
  });

  it.each(computed.map((c) => [c.r.key, c] as const))('%s: energy agrees with its macros (Atwater, ±15 %)', (_key, { r, n }) => {
    const alcohol = r.ingredients.some((i) => i.key === 'dry_white_wine') ? 0.1 : 0;
    const atwater = 4 * n.total.protein_g + 4 * n.total.carbs_g + 9 * n.total.fat_g;
    expect(Math.abs(atwater - n.total.kcal) / n.total.kcal).toBeLessThan(0.15 + alcohol);
  });

  it('pins nutritional yeast to its labelled product', () => {
    const refs = RANK_RECIPE_RECORDS.flatMap((r) => r.ingredients.filter((i) => i.ref.source === 'off').map((i) => [`${r.key}.${i.key}`, refKey(i.ref)]));
    expect(refs).toEqual([['rank_sous_chef_safe.nutritional_yeast', 'off:5016084170558']]);
  });

  it('matches the dry run of 6 Nov 2026', () => {
    expect(computed.map(({ r, n }) => [r.key, n.total.kcal, n.perServing.kcal, n.per100g.kcal])).toEqual([
      ['rank_commis', 809, 405, 156],
      ['rank_line_cook', 1634, 817, 182],
      ['rank_sous_chef', 1271, 636, 134],
      ['rank_chef_de_cuisine', 1048, 524, 148],
      ['rank_commis_safe', 763, 382, 102],
      ['rank_line_cook_safe', 921, 461, 84],
      ['rank_sous_chef_safe', 1085, 543, 117],
      ['rank_chef_de_cuisine_safe', 915, 458, 117],
    ]);
  });
});
