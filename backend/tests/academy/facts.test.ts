/**
 * The product_facts import: FoodKeeper windows and places, the reviewed
 * FoodKeeper map, and the catalog → FDC link (exact values plus a name check,
 * no guessing), read against the pinned FoodKeeper file and the committed
 * catalog.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  buildIndex,
  explicitFdcIds,
  fdcFacts,
  formWords,
  matchCatalog,
  nameCovers,
  parseFdc,
  sameAt3Figures,
  type CatalogEntry,
  type FdcFood,
} from '../../src/academy/facts/fdc';
import { foodkeeperFacts, parseFoodKeeper, readWindow, shelf, storagePlace, type FkRow } from '../../src/academy/facts/foodkeeper';
import { FOODKEEPER_MAP } from '../../src/academy/facts/foodkeeperMap';

const root = path.join(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const FK = parseFoodKeeper(JSON.parse(read('backend/src/data/foodkeeper-v128.json')));
const fk = (id: number) => FK.products.get(id)!;

describe('FoodKeeper', () => {
  it('reads the pinned v128 file', () => {
    expect(FK.version).toBe(128);
    expect(FK.products.size).toBe(661);
    expect(fk(248).Name).toBe('Apples');
  });

  it('keeps the unit as published and derives days', () => {
    expect(readWindow(fk(21), 'DOP_Refrigerate')).toEqual({ status: 'range', min: 3, max: 5, unit: 'weeks', min_days: 21, max_days: 35 });
    expect(readWindow(fk(113), 'DOP_Refrigerate')).toMatchObject({ min: 1, max: 2, unit: 'days', min_days: 1, max_days: 2 });
    expect(readWindow(fk(21), 'Freeze')).toMatchObject({ status: 'not_recommended', min_days: null });
    expect(readWindow(fk(27), 'Refrigerate')).toMatchObject({ status: 'package_date' });
    expect(readWindow(fk(306), 'Pantry')).toMatchObject({ status: 'when_ripe' });
    expect(readWindow({ X_Metric: 'Days', X_Min: null, X_Max: 2 }, 'X')).toBeNull();
    expect(readWindow({ X_Metric: 'Days', X_Min: 3, X_Max: 2 }, 'X')).toBeNull();
  });

  it('prefers the from-purchase window, and flags a place that has a tip', () => {
    const row: FkRow = { ID: 1, Name: 'X', DOP_Refrigerate_Metric: 'Days', DOP_Refrigerate_Min: 1, DOP_Refrigerate_Max: 2, Refrigerate_Metric: 'Weeks', Refrigerate_Min: 1, Refrigerate_Max: 1 };
    expect(shelf(row, 'fridge')).toMatchObject({ basis: 'purchase', unit: 'days', qualified: false });
    expect(shelf(fk(248), 'freezer')).toMatchObject({ basis: 'listed', qualified: true });
    expect(shelf(fk(3), 'fridge')).toMatchObject({ opened: { min: 3, max: 4, unit: 'weeks' } });
  });

  it('reads the place from the source alone', () => {
    expect(storagePlace(fk(297))).toMatchObject({ place: 'pantry', rule: 'recommended_tip' });
    expect(storagePlace(fk(21))).toMatchObject({ place: 'fridge', rule: 'only_window' });
    expect(storagePlace(fk(306))).toMatchObject({ place: 'pantry', rule: 'only_window' });
    expect(storagePlace(fk(251))).toMatchObject({ place: 'either', rule: 'both_windows' });
    expect(storagePlace({ ID: 2, Name: 'Y', DOP_Freeze_Metric: 'Months', DOP_Freeze_Min: 2, DOP_Freeze_Max: 3 })).toMatchObject({ place: 'freezer' });
    expect(storagePlace({ ID: 3, Name: 'Z' })).toBeNull();
  });

  it('writes one sourced row per fact', () => {
    const rows = foodkeeperFacts('chickenbreast', fk(117));
    expect(rows.map((r) => r.fact_key).sort()).toEqual(['shelf_freezer', 'shelf_fridge', 'storage_place']);
    for (const r of rows) expect(r).toMatchObject({ product_key: 'chickenbreast', source: 'usda_fsis_foodkeeper', source_ref: 'foodkeeper:v128:117' });
    expect(rows.find((r) => r.fact_key === 'shelf_fridge')!.value_json).toMatchObject({ min_days: 1, max_days: 2, fk_name: 'Chicken parts (breast halves, boneless)' });
    expect(foodkeeperFacts('potatoes', fk(297)).find((r) => r.fact_key === 'storage_note')!.value_json).toMatchObject({ lang: 'en' });
  });

  it('maps only catalog keys to FoodKeeper ids that exist', () => {
    const catalogKeys = new Set(
      (JSON.parse(read('backend/src/data/ingredientCatalog.json')).entries as { canonical_key: string }[]).map((e) => e.canonical_key),
    );
    for (const [key, id] of Object.entries(FOODKEEPER_MAP)) {
      expect(catalogKeys.has(key)).toBe(true);
      expect(FK.products.has(id)).toBe(true);
    }
  });
});

const food = (over: Partial<FdcFood>): FdcFood => ({
  id: 1, description: 'Food', category: 'Group', dataset: 'sr_legacy', release: '2018-04',
  kcal: 10, protein: 1, fat: 1, carbs: 1, fibre: null, sugars: null, ...over,
});
const entry = (over: Partial<CatalogEntry>): CatalogEntry => ({
  canonical_key: 'k', name_en: 'Food', search_en: null,
  kcal_per_100g: 10, protein_per_100g: 1, fat_per_100g: 1, carbs_per_100g: 1, ...over,
});

describe('FDC', () => {
  it('reads the explicit ids from the fill migration', () => {
    const ids = explicitFdcIds(read('supabase/migrations/20261020150000_ingredient_catalog_usda_fill.sql'));
    expect(ids.size).toBe(129);
    expect(ids.get('amaranth')).toBe(170682);
    const raw = explicitFdcIds(read('supabase/migrations/20261109150000_ingredient_catalog_raw_values.sql'));
    expect(Object.fromEntries(raw)).toEqual({
      chickenbreast: 171077, corn: 169998, courgette: 169291, mozzarella: 170845, peppers: 170108, wine: 174157, zucchini: 169291,
    });
  });

  it('parses nutrients, skipping empty entries, with either sugars number', () => {
    const foods = parseFdc({ FoundationFoods: [null, {
      fdcId: 9, description: ' Kale, raw ', foodCategory: { description: 'Vegetables and Vegetable Products' },
      foodNutrients: [
        { amount: 35, nutrient: { number: '208' } }, { amount: 2.92, nutrient: { number: '203' } },
        { amount: 1.49, nutrient: { number: '204' } }, { amount: 4.42, nutrient: { number: '205' } },
        { amount: 4.1, nutrient: { number: '291' } }, { amount: 0.8, nutrient: { number: '269.3' } }, null,
      ],
    }] }, 'foundation', '2026-10-29');
    expect(foods).toEqual([{ id: 9, description: 'Kale, raw', category: 'Vegetables and Vegetable Products', dataset: 'foundation', release: '2026-10-29', kcal: 35, protein: 2.92, fat: 1.49, carbs: 4.42, fibre: 4.1, sugars: 0.8 }]);
  });

  it('compares full-precision values with published three-figure ones', () => {
    expect(sameAt3Figures(13.56, 13.6)).toBe(true);
    expect(sameAt3Figures(65.25, 65.2)).toBe(true);
    expect(sameAt3Figures(79.95, 80)).toBe(true);
    expect(sameAt3Figures(0, 0)).toBe(true);
    expect(sameAt3Figures(13.7, 13.6)).toBe(false);
    expect(sameAt3Figures(null, 1)).toBe(false);
  });

  it('accepts a name only when all its words are in the description', () => {
    expect(nameCovers('Orange', 'Oranges, raw, navels')).toBe(true);
    expect(nameCovers('Avocado Oil', 'Oil, avocado')).toBe(true);
    expect(nameCovers('Cookie', 'Cookies, gingersnaps')).toBe(true);
    expect(nameCovers('Lemon Zest', 'Lemon peel, raw')).toBe(false);
    expect(nameCovers('Zucchini', 'Squash, summer, scallop, raw')).toBe(false);
  });

  it('links by exact values and name, and never guesses', () => {
    const avocado = food({ id: 1, description: 'Oil, avocado', kcal: 884, protein: 0, fat: 100, carbs: 0 });
    const corn = food({ id: 2, description: 'Oil, corn and canola', kcal: 884, protein: 0, fat: 100, carbs: 0 });
    const index = buildIndex([avocado, corn]);
    const oil = { kcal_per_100g: 884, protein_per_100g: 0, fat_per_100g: 100, carbs_per_100g: 0 };
    expect(matchCatalog(entry({ name_en: 'Avocado Oil', ...oil }), index, new Map())).toEqual({ food: avocado, match: 'unique' });
    expect(matchCatalog(entry({ name_en: 'Sesame Oil', ...oil }), index, new Map())).toEqual({ miss: 'name_mismatch' });
    expect(matchCatalog(entry({ name_en: 'Oil', ...oil }), index, new Map())).toEqual({ food: avocado, match: 'tied_same_values' });
    expect(matchCatalog(entry({ kcal_per_100g: null }), index, new Map())).toEqual({ miss: 'no_values' });
    expect(matchCatalog(entry({ kcal_per_100g: 999 }), index, new Map())).toEqual({ miss: 'no_value_match' });

    const plain = food({ id: 3, description: 'Rice, white', fibre: 1 });
    const enriched = food({ id: 4, description: 'Rice, white, enriched', fibre: 2 });
    expect(matchCatalog(entry({ name_en: 'Rice' }), buildIndex([plain, enriched]), new Map())).toEqual({ miss: 'ambiguous' });
  });

  it('trusts an explicit id only while the row still holds its values', () => {
    const amaranth = food({ id: 170682, description: 'Amaranth grain, uncooked', kcal: 371, protein: 13.6, fat: 7.02, carbs: 65.2 });
    const index = buildIndex([amaranth]);
    const explicit = new Map([['amaranth', 170682]]);
    const row = entry({ canonical_key: 'amaranth', name_en: 'Amaranth', kcal_per_100g: 371, protein_per_100g: 13.56, fat_per_100g: 7.02, carbs_per_100g: 65.25 });
    expect(matchCatalog(row, index, explicit)).toEqual({ food: amaranth, match: 'explicit' });
    expect(matchCatalog({ ...row, protein_per_100g: 20 }, index, explicit)).toEqual({ miss: 'no_value_match' });
    expect(matchCatalog(row, buildIndex([]), explicit)).toEqual({ miss: 'explicit_not_in_fdc' });
  });

  it('flags a different form, but not one the name already says', () => {
    expect(formWords('Parmesan', 'Parmesan cheese topping, fat free')).toEqual(['topping', 'fat free']);
    expect(formWords('Roast Chicken', 'Chicken, broilers or fryers, meat and skin, cooked, roasted')).toEqual(['cooked']);
    expect(formWords('Canned Tuna', 'Fish, tuna, light, canned in water, drained solids')).toEqual([]);
    expect(formWords('Cod', 'Fish, cod, Pacific, raw (may have been previously frozen)')).toEqual([]);
    expect(formWords('Cookie', 'Cookies, cooked')).toEqual(['cooked']);
  });

  it('writes fdc_ref always, and fibre, sugars and group only when FDC has them', () => {
    const rows = fdcFacts(entry({ canonical_key: 'kale', name_en: 'Kale' }), food({ id: 9, description: 'Kale, raw', fibre: 4.1, category: 'Vegetables and Vegetable Products' }), 'unique');
    expect(rows.map((r) => r.fact_key)).toEqual(['fdc_ref', 'fibre', 'compare_group']);
    for (const r of rows) expect(r).toMatchObject({ product_key: 'kale', source: 'usda_fdc', source_ref: 'fdc:9' });
    expect(rows[0].value_json).toMatchObject({ plain: true, match: 'unique', per_100g: { kcal: 10 } });
    expect(rows[2].value_json).toMatchObject({ group: 'vegetables_and_vegetable_products' });
  });

  it('marks a one-variety link as not plain', () => {
    const [ref] = fdcFacts(entry({ canonical_key: 'cookie', name_en: 'Cookie' }), food({ description: 'Cookies, gingersnaps' }), 'unique');
    expect(ref.value_json).toMatchObject({ plain: false, form_words: [] });
  });
});
