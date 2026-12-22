/**
 * nutrition/ground.ts lookup order with both providers stubbed:
 *   barcode → foods_cache → OFF → FatSecret barcode → food.get
 *   name    → foods_cache → FatSecret search → food.get → catalog → Holo product base
 * and the storable-data rule: FatSecret rows reach foods_cache only when
 * persistence is enabled; OFF rows always do.
 */

import { ground, groundByBarcode, groundByName, normalizeName, pickSearchHit } from '../../src/nutrition/ground';
import { normalizeBarcode } from '../../src/nutrition/barcode';
import type { Food } from '../../src/nutrition/types';
import { FakeSupabase } from './fakeSupabase';

const NOW = new Date('2026-10-06T12:00:00Z');
const BARCODE = '4820001234565';

const offKefir: Food = { db_source: 'off', db_ref: BARCODE, name: 'Kefir 2.5%', brand: null, kcal_100g: 53, protein_100g: 2.9, carbs_100g: 4, fat_100g: 2.5, serving_g: 250, serving_label: '250 ml', barcode: BARCODE };
const fsChicken: Food = { db_source: 'fatsecret', db_ref: '1641', name: 'Chicken Breast', brand: null, kcal_100g: 195, protein_100g: 29.6, carbs_100g: 0, fat_100g: 7.7, serving_g: 84, serving_label: null, barcode: null };
const fsNoNutrition: Food = { ...fsChicken, db_ref: '7', name: 'Mystery', kcal_100g: null };

function harness(opts: { fsEnabled?: boolean; persist?: boolean } = {}) {
  const db = new FakeSupabase();
  const off = { getProductByBarcode: jest.fn() };
  const fs = { searchFoods: jest.fn(), getFood: jest.fn(), findIdForBarcode: jest.fn() };
  const catalog = { matchCatalogName: jest.fn().mockResolvedValue(null), catalogEnglishTerms: jest.fn().mockResolvedValue([]) };
  const foodDbSearch = jest.fn().mockResolvedValue([]);
  const deps = { supabase: db, off, fatsecret: fs, catalog, foodDbSearch, fatsecretEnabled: opts.fsEnabled ?? true, persistFatSecret: opts.persist ?? false, now: () => NOW };
  return { db, off, fs, catalog, foodDbSearch, deps };
}

const catalogApples = { db_source: 'catalog' as const, db_ref: 'apples', name: 'Apples', brand: null, kcal_100g: 48, protein_100g: 0.27, carbs_100g: 12.76, fat_100g: 0.13, serving_g: null, serving_label: null, barcode: null };

describe('barcode normalisation', () => {
  it.each([
    ['4820001234565', '4820001234565', '4820001234565'],
    ['012345678905', '012345678905', '0012345678905'],
    ['96385074', '96385074', '0000096385074'],
    ['04820001234565', '04820001234565', '4820001234565'],
    [' 4820 0012 34565 ', '4820001234565', '4820001234565'],
  ])('%s → raw %s, gtin13 %s', (input, raw, gtin13) => {
    expect(normalizeBarcode(input)).toEqual({ raw, gtin13 });
  });
  it.each(['4820001234568', 'abc', '123', '', null, undefined, '12345678901234567'])('rejects %p', (input) => {
    expect(normalizeBarcode(input as any)).toBeNull();
  });
});

describe('groundByBarcode', () => {
  it('invalid barcode → unmatched without touching a provider', async () => {
    const { off, deps } = harness();
    expect(await groundByBarcode({ barcode: 'nope' }, deps)).toEqual({ status: 'unmatched', reason: 'no_match' });
    expect(off.getProductByBarcode).not.toHaveBeenCalled();
  });

  it('a fresh foods_cache row answers first — no provider call', async () => {
    const { db, off, fs, deps } = harness();
    db.seed('foods_cache', [{ db_source: 'off', db_ref: BARCODE, name: 'Kefir 2.5%', kcal_100g: 53, protein_100g: 2.9, carbs_100g: 4, fat_100g: 2.5, serving_g: 250, fetched_at: NOW.toISOString() }]);
    const out = await groundByBarcode({ barcode: BARCODE }, deps);
    expect(out).toMatchObject({ status: 'matched', via: 'cache', food: { db_source: 'off', kcal_100g: 53, barcode: BARCODE } });
    expect(off.getProductByBarcode).not.toHaveBeenCalled();
    expect(fs.findIdForBarcode).not.toHaveBeenCalled();
  });

  it('OFF hit → matched via off and written to foods_cache', async () => {
    const { db, off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'found', food: offKefir, via: 'network' });
    const out = await groundByBarcode({ barcode: BARCODE, userId: 'u' }, deps);
    expect(out).toMatchObject({ status: 'matched', via: 'off' });
    expect(off.getProductByBarcode).toHaveBeenCalledWith(BARCODE, 'u', expect.anything());
    expect(db.rows('foods_cache')).toHaveLength(1);
    expect(fs.findIdForBarcode).not.toHaveBeenCalled();
  });

  it('OFF product without nutrition falls through to FatSecret with the GTIN-13', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'found', food: { ...offKefir, kcal_100g: null }, via: 'network' });
    fs.findIdForBarcode.mockResolvedValue('1641');
    fs.getFood.mockResolvedValue(fsChicken);
    const out = await groundByBarcode({ barcode: '012345678905', region: 'LT' }, deps);
    expect(out).toMatchObject({ status: 'matched', via: 'fatsecret', food: { db_ref: '1641', barcode: '012345678905' } });
    expect(fs.findIdForBarcode).toHaveBeenCalledWith('0012345678905', { region: 'LT', language: undefined }, expect.anything());
  });

  it('OFF miss and FatSecret has no id → unmatched no_match', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue(null);
    expect(await groundByBarcode({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'no_match' });
  });

  it('FatSecret id but no usable nutrition → unmatched no_nutrition', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue('7');
    fs.getFood.mockResolvedValue(fsNoNutrition);
    expect(await groundByBarcode({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'no_nutrition' });
  });

  it('keeps the softer OFF reason when FatSecret is not configured', async () => {
    const { off, deps } = harness({ fsEnabled: false });
    off.getProductByBarcode.mockResolvedValue({ status: 'rate_limited', scope: 'global' });
    expect(await groundByBarcode({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'rate_limited' });
    off.getProductByBarcode.mockResolvedValue({ status: 'unavailable' });
    expect(await groundByBarcode({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'provider_unavailable' });
  });

  it('a FatSecret failure is provider_unavailable', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockRejectedValue(new Error('boom'));
    expect(await groundByBarcode({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'provider_unavailable' });
  });

  it('with storable nutrition enabled the FatSecret row and the gtin link are cached and served next time', async () => {
    const { db, off, fs, deps } = harness({ persist: true });
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue('1641');
    fs.getFood.mockResolvedValue(fsChicken);
    await groundByBarcode({ barcode: BARCODE }, deps);
    expect(db.rows('foods_cache').map((r) => r.db_ref).sort()).toEqual(['1641', `gtin:${BARCODE}`]);

    fs.findIdForBarcode.mockClear();
    const again = await groundByBarcode({ barcode: BARCODE }, deps);
    expect(again).toMatchObject({ status: 'matched', via: 'cache', food: { db_ref: '1641' } });
    expect(fs.findIdForBarcode).not.toHaveBeenCalled();
  });

  it('without storable nutrition nothing from FatSecret is persisted', async () => {
    const { db, off, fs, deps } = harness({ persist: false });
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue('1641');
    fs.getFood.mockResolvedValue(fsChicken);
    await groundByBarcode({ barcode: BARCODE }, deps);
    expect(db.rows('foods_cache')).toHaveLength(0);
  });
});

describe('groundByName', () => {
  it('normalises the name', () => {
    expect(normalizeName('  Chicken   BREAST ')).toBe('chicken breast');
  });

  it('too short → unmatched without a call', async () => {
    const { fs, deps } = harness();
    expect(await groundByName({ name: 'a' }, deps)).toEqual({ status: 'unmatched', reason: 'no_match' });
    expect(fs.searchFoods).not.toHaveBeenCalled();
  });

  it('foods_cache by name answers first', async () => {
    const { db, fs, deps } = harness();
    db.seed('foods_cache', [{ db_source: 'fatsecret', db_ref: '1641', name: 'Chicken Breast', kcal_100g: 195, protein_100g: 29.6, carbs_100g: 0, fat_100g: 7.7, serving_g: 84, fetched_at: NOW.toISOString() }]);
    expect(await groundByName({ name: 'chicken breast' }, deps)).toMatchObject({ status: 'matched', via: 'cache' });
    expect(fs.searchFoods).not.toHaveBeenCalled();
  });

  it('stale cache rows are ignored', async () => {
    const { db, fs, deps } = harness();
    db.seed('foods_cache', [{ db_source: 'fatsecret', db_ref: '1641', name: 'Chicken Breast', kcal_100g: 195, protein_100g: 29.6, carbs_100g: 0, fat_100g: 7.7, serving_g: 84, fetched_at: '2026-01-01T00:00:00Z' }]);
    fs.searchFoods.mockResolvedValue([fsChicken]);
    expect(await groundByName({ name: 'chicken breast' }, deps)).toMatchObject({ status: 'matched', via: 'fatsecret' });
  });

  it('search hit with servings → matched via fatsecret; no food.get needed', async () => {
    const { fs, deps } = harness();
    fs.searchFoods.mockResolvedValue([fsChicken]);
    expect(await groundByName({ name: 'Chicken breast', region: 'LT', language: 'lt' }, deps)).toMatchObject({ status: 'matched', via: 'fatsecret' });
    expect(fs.searchFoods).toHaveBeenCalledWith('chicken breast', { region: 'LT', language: 'lt', maxResults: 5 }, expect.anything());
    expect(fs.getFood).not.toHaveBeenCalled();
  });

  it('search hit without servings → one food.get', async () => {
    const { fs, deps } = harness();
    fs.searchFoods.mockResolvedValue([fsNoNutrition]);
    fs.getFood.mockResolvedValue(fsChicken);
    expect(await groundByName({ name: 'mystery' }, deps)).toMatchObject({ status: 'matched', food: { db_ref: '1641' } });
    expect(fs.getFood).toHaveBeenCalledWith('7', { region: undefined, language: undefined }, expect.anything());
  });

  it('no hits → no_match; hits without nutrition → no_nutrition; thrown → provider_unavailable; disabled → provider_unavailable', async () => {
    const { fs, deps } = harness();
    fs.searchFoods.mockResolvedValueOnce([]);
    expect(await groundByName({ name: 'xyz' }, deps)).toEqual({ status: 'unmatched', reason: 'no_match' });
    fs.searchFoods.mockResolvedValueOnce([fsNoNutrition]);
    fs.getFood.mockResolvedValueOnce(fsNoNutrition);
    expect(await groundByName({ name: 'xyz' }, deps)).toEqual({ status: 'unmatched', reason: 'no_nutrition' });
    fs.searchFoods.mockRejectedValueOnce(new Error('down'));
    expect(await groundByName({ name: 'xyz' }, deps)).toEqual({ status: 'unmatched', reason: 'provider_unavailable' });
    expect(await groundByName({ name: 'xyz' }, harness({ fsEnabled: false }).deps)).toEqual({ status: 'unmatched', reason: 'provider_unavailable' });
  });

  it('falls back to Holo product base when FatSecret finds nothing, using the locale name', async () => {
    const chia = {
      tier: 'off_products' as const,
      code: '1234567890123',
      product_name: 'Chocolate chia pudding',
      brands: null,
      quantity: null,
      categories: null,
      energy_kcal: 150,
      energy_kj: null,
      protein: 4,
      fat: 8,
      sat_fat: null,
      carbs: 16,
      sugars: null,
      fibre: null,
      salt: null,
      sodium: null,
      holo_grade: null,
      holo_score: null,
      holo_grade_category: null,
      holo_grade_estimated: null,
      emoji: null,
      emoji_source: null,
      serving_quantity_g: null,
      serving_size: null,
      names: { main: 'Chocolate chia pudding', lt: 'Šokoladinis čia pudingas' },
      has_nutrition: true,
      match_name: 'Šokoladinis čia pudingas',
    };
    const { fs, catalog, foodDbSearch, deps } = harness();
    fs.searchFoods.mockResolvedValue([]);
    foodDbSearch.mockResolvedValue([chia]);
    const out = await groundByName({ name: 'chocolate chia pudding', language: 'lt' }, deps);
    expect(out).toMatchObject({ status: 'matched', via: 'holo_db', food: { db_source: 'off', db_ref: '1234567890123', name: 'Šokoladinis čia pudingas', kcal_100g: 150 } });
    expect(catalog.matchCatalogName).toHaveBeenCalledWith('chocolate chia pudding', { supabase: expect.anything(), language: 'lt' });
  });

  it('a generic catalog food wins over a branded pack, and no product search runs', async () => {
    const { fs, catalog, foodDbSearch, deps } = harness();
    fs.searchFoods.mockResolvedValue([]);
    catalog.matchCatalogName.mockResolvedValue(catalogApples);
    const out = await groundByName({ name: 'apples', language: 'lt' }, deps);
    expect(out).toMatchObject({ status: 'matched', via: 'catalog', food: { db_ref: 'apples' } });
    expect(foodDbSearch).not.toHaveBeenCalled();
  });

  it('falls back to ingredient_catalog when FatSecret is off, finds nothing, has no nutrition or throws', async () => {
    const off = harness({ fsEnabled: false });
    off.catalog.matchCatalogName.mockResolvedValue(catalogApples);
    expect(await groundByName({ name: 'Apples', language: 'ua' }, off.deps)).toMatchObject({ status: 'matched', via: 'catalog', food: { db_source: 'catalog', db_ref: 'apples' } });
    expect(off.catalog.matchCatalogName).toHaveBeenCalledWith('apples', { supabase: off.db, language: 'ua' });
    expect(off.fs.searchFoods).not.toHaveBeenCalled();

    const { fs, catalog, deps } = harness();
    catalog.matchCatalogName.mockResolvedValue(catalogApples);
    fs.searchFoods.mockResolvedValueOnce([]);
    expect(await groundByName({ name: 'apples' }, deps)).toMatchObject({ status: 'matched', via: 'catalog' });
    fs.searchFoods.mockResolvedValueOnce([fsNoNutrition]);
    fs.getFood.mockResolvedValueOnce(fsNoNutrition);
    expect(await groundByName({ name: 'apples' }, deps)).toMatchObject({ status: 'matched', via: 'catalog' });
    fs.searchFoods.mockRejectedValueOnce(new Error('down'));
    expect(await groundByName({ name: 'apples' }, deps)).toMatchObject({ status: 'matched', via: 'catalog' });
  });

  it('a FatSecret hit wins over the catalog, and catalog foods are never cached', async () => {
    const { db, fs, catalog, deps } = harness({ persist: true });
    fs.searchFoods.mockResolvedValue([fsChicken]);
    expect(await groundByName({ name: 'chicken' }, deps)).toMatchObject({ via: 'fatsecret' });
    expect(catalog.matchCatalogName).not.toHaveBeenCalled();

    const local = harness({ fsEnabled: false, persist: true });
    local.catalog.matchCatalogName.mockResolvedValue(catalogApples);
    await groundByName({ name: 'apples' }, local.deps);
    expect(local.db.rows('foods_cache')).toHaveLength(0);
    expect(db.rows('foods_cache')).toHaveLength(1);
  });

  it('persists the FatSecret row only when storable nutrition is enabled', async () => {
    const a = harness({ persist: true });
    a.fs.searchFoods.mockResolvedValue([fsChicken]);
    await groundByName({ name: 'chicken' }, a.deps);
    expect(a.db.rows('foods_cache')).toHaveLength(1);

    const b = harness({ persist: false });
    b.fs.searchFoods.mockResolvedValue([fsChicken]);
    await groundByName({ name: 'chicken' }, b.deps);
    expect(b.db.rows('foods_cache')).toHaveLength(0);
  });
});

describe('ground', () => {
  it('tries the barcode first and falls back to the name', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue(null);
    fs.searchFoods.mockResolvedValue([fsChicken]);
    expect(await ground({ barcode: BARCODE, name: 'chicken' }, deps)).toMatchObject({ status: 'matched', via: 'fatsecret', food: { db_ref: '1641' } });
  });

  it('returns the barcode outcome when there is no name to fall back to', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'not_found' });
    fs.findIdForBarcode.mockResolvedValue(null);
    expect(await ground({ barcode: BARCODE }, deps)).toEqual({ status: 'unmatched', reason: 'no_match' });
    expect(fs.searchFoods).not.toHaveBeenCalled();
  });

  it('a barcode match wins over the name', async () => {
    const { off, fs, deps } = harness();
    off.getProductByBarcode.mockResolvedValue({ status: 'found', food: offKefir, via: 'cache' });
    expect(await ground({ barcode: BARCODE, name: 'chicken' }, deps)).toMatchObject({ status: 'matched', via: 'cache', food: { db_source: 'off' } });
    expect(fs.searchFoods).not.toHaveBeenCalled();
  });
});

describe('pickSearchHit — which search hit stands for the named food', () => {
  const hit = (name: string, kcal: number, brand: string | null = null): Food => ({ ...fsChicken, db_ref: name, name, brand, kcal_100g: kcal });

  it('skips lighter variants the query did not ask for, even when they come first', () => {
    const hits = [hit('Whipped Cream Topping (Fat Free, Pressurized)', 40), hit('Whipped Cream', 257), hit('Heavy Whipping Cream', 345)];
    expect(pickSearchHit('whipped cream', hits)?.name).toBe('Whipped Cream');
  });

  it('keeps the lighter variant when the user named it', () => {
    const hits = [hit('Whipped Cream', 257), hit('Fat Free Whipped Cream', 40)];
    expect(pickSearchHit('fat free whipped cream', hits)?.name).toBe('Fat Free Whipped Cream');
  });

  it('prefers the generic over a brand and the plain food over a more specific one', () => {
    const hits = [hit('Chocolate Chip Pancakes with Syrup', 260), hit('Pancakes', 227, 'SomeBrand'), hit('Pancakes', 227)];
    expect(pickSearchHit('pancakes', hits)).toMatchObject({ name: 'Pancakes', brand: null });
  });

  it('on a tie takes the hit nearest the tied median, then the provider order — never the richest by default', () => {
    expect(pickSearchHit('blueberries', [hit('Blueberries', 51), hit('Blueberries', 57)])?.kcal_100g).toBe(51);
    expect(pickSearchHit('blueberries', [hit('Blueberries', 57), hit('Blueberries', 51)])?.kcal_100g).toBe(57);
    expect(pickSearchHit('blueberries', [hit('Blueberries', 90), hit('Blueberries', 57), hit('Blueberries', 51)])?.kcal_100g).toBe(57);
  });

  it('ranks a hit whose kcal disagree with its own macros below a consistent one', () => {
    const avocado = (kcal: number): Food => ({ ...fsChicken, db_ref: `av-${kcal}`, name: 'Avocado', brand: null, kcal_100g: kcal, protein_100g: 2, carbs_100g: 8.5, fat_100g: 14.7 });
    // 670 is the kJ figure filed as kcal; 4·2 + 4·8.5 + 9·14.7 ≈ 174.
    expect(pickSearchHit('avocado', [avocado(670), avocado(160)])?.kcal_100g).toBe(160);
  });

  it('for a sweetener takes the near-zero hit over a sugar-based blend, unless the query says sugar', () => {
    const hits = [hit('Stevia', 388), hit('Stevia (Zero Calorie)', 0), hit('Stevia Sweetener Packet', 375)];
    expect(pickSearchHit('stevia', hits)?.kcal_100g).toBe(0);
    expect(pickSearchHit('erythritol', [hit('Erythritol', 20), hit('Erythritol', 240)])?.kcal_100g).toBe(20);
    expect(pickSearchHit('stevia sugar blend', [hit('Stevia Sugar Blend', 388), hit('Stevia Sugar Blend Zero', 0)])?.kcal_100g).toBe(388);
  });

  it('never picks a hit without usable values', () => {
    expect(pickSearchHit('mystery', [fsNoNutrition])).toBeNull();
    expect(pickSearchHit('chicken', [])).toBeNull();
  });
});
