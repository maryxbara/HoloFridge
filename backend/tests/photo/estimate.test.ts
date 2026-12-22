/**
 * Known-weight meals through analyzePhoto: the model is stubbed to name the
 * foods and read the scale weights exactly, so every figure on the way out is
 * the server's arithmetic on reference per-100 g values. What the model gets
 * wrong on a real photo is the eval harness's job (`npm run eval`,
 * photo_weighed with per_100g references); this file pins that the numbers
 * the app shows add up, stay consistent and repeat.
 *
 * Reference values are typical per-100 g figures (USDA-style), chosen to
 * mirror the two ChatGPT screenshots Mariia sent on 20 Oct; they are a test
 * fixture, not verified data for those photographed meals.
 */

import { analyzePhoto } from '../../src/photo/analyze';
import { itemMacros, mealRangeSide, per100Consistent } from '../../src/nutrition/math';

type Ref = { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number };

const food = (name: string, per100: Ref) => ({ db_source: 'fatsecret', db_ref: `fs-${name}`, name, brand: null, ...per100, serving_g: null, serving_label: null, barcode: null });

const REF: Record<string, Ref> = {
  'whole wheat bread toasted': { kcal_100g: 252, protein_100g: 12.4, carbs_100g: 43, fat_100g: 3.5 },
  avocado: { kcal_100g: 160, protein_100g: 2, carbs_100g: 8.5, fat_100g: 14.7 },
  'lightly salted salmon': { kcal_100g: 202, protein_100g: 22, carbs_100g: 0, fat_100g: 12.5 },
  'poached egg': { kcal_100g: 143, protein_100g: 12.5, carbs_100g: 0.7, fat_100g: 9.5 },
  feta: { kcal_100g: 264, protein_100g: 14.2, carbs_100g: 4.1, fat_100g: 21.3 },
  'pumpkin salad': { kcal_100g: 163, protein_100g: 5.3, carbs_100g: 9.4, fat_100g: 11.6 },
  'georgian salad with walnut sauce': { kcal_100g: 171, protein_100g: 4.2, carbs_100g: 6.6, fat_100g: 14.2 },
  ajapsandali: { kcal_100g: 96, protein_100g: 1.5, carbs_100g: 10.8, fat_100g: 5.2 },
};

const groundFn = jest.fn(async (req: { name: string }) => {
  const per100 = REF[req.name];
  return per100 ? { status: 'matched', food: food(req.name, per100), via: 'fatsecret' } : { status: 'unmatched', reason: 'no_match' };
});

type DraftItem = { name_en: string; grams: number; min?: number; max?: number; confidence?: 'low' | 'med' | 'high' };
const draft = (items: DraftItem[]) =>
  jest.fn(async () => ({
    data: {
      is_food: true,
      items: items.map((i) => ({
        name: i.name_en,
        name_en: i.name_en,
        name_generic: i.name_en,
        grams_estimate: i.grams,
        grams_min: i.min ?? i.grams,
        grams_max: i.max ?? i.grams,
        confidence: i.confidence ?? 'med',
        barcode_visible: null,
        matches_inventory_hint: null,
      })),
    },
    model: 'test',
  }));

const run = (items: DraftItem[]) => analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: draft(items) as any, ground: groundFn as any });

const TOAST: DraftItem[] = [
  { name_en: 'whole wheat bread toasted', grams: 100, min: 70, max: 120 },
  { name_en: 'avocado', grams: 100, min: 80, max: 130 },
  { name_en: 'lightly salted salmon', grams: 70, min: 55, max: 85 },
  { name_en: 'poached egg', grams: 110, min: 100, max: 120, confidence: 'high' },
  { name_en: 'feta', grams: 20, min: 10, max: 35, confidence: 'low' },
];

describe('known-weight meal: toast with avocado, poached eggs, salmon and feta', () => {
  it('counts each component independently as per-100 g × grams, and the total is their sum', async () => {
    const out = await run(TOAST);
    expect(out.status).toBe('ok');
    if (out.status !== 'ok') return;
    const expected = TOAST.map((i) => itemMacros(REF[i.name_en], i.grams));
    expect(out.items.map((i) => i.kcal)).toEqual([252, 160, 141, 157, 53]);
    out.items.forEach((item, n) => expect(item).toMatchObject(expected[n]));
    expect(out.totals.kcal).toBe(763);
    expect(out.totals.protein_g).toBeCloseTo(expected.reduce((a, m) => a + m.protein_g, 0), 5);
    expect(out.totals.carbs_g).toBeCloseTo(expected.reduce((a, m) => a + m.carbs_g, 0), 5);
    expect(out.totals.fat_g).toBeCloseTo(expected.reduce((a, m) => a + m.fat_g, 0), 5);
  });

  it('keeps the total internally consistent: kcal agree with 4·P + 4·C + 9·F, and the estimate equals the shown total', async () => {
    const out = await run(TOAST);
    if (out.status !== 'ok') throw new Error('expected ok');
    const t = out.totals;
    const fromMacros = 4 * t.protein_g + 4 * t.carbs_g + 9 * t.fat_g;
    expect(Math.abs(fromMacros - t.kcal)).toBeLessThanOrEqual(t.kcal * 0.05);
    for (const i of out.items) expect(per100Consistent(REF[i.name_en])).toBe(true);
    expect(out.estimate!.estimate).toEqual({ kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g });
  });

  it('gives a realistic range around the estimate and a recommended figure inside it, macros from the same grams', async () => {
    const out = await run(TOAST);
    if (out.status !== 'ok') throw new Error('expected ok');
    const e = out.estimate!;
    expect(e.kcal_min).toBeLessThan(e.estimate.kcal);
    expect(e.kcal_max).toBeGreaterThan(e.estimate.kcal);
    expect(e.recommended.kcal).toBeGreaterThanOrEqual(e.kcal_min);
    expect(e.recommended.kcal).toBeLessThanOrEqual(e.kcal_max);
    const fromRows = out.items.map((i) => itemMacros(REF[i.name_en], i.grams_recommended!));
    expect(e.recommended.kcal).toBe(fromRows.reduce((a, m) => a + m.kcal, 0));
    expect(e.recommended.fat_g).toBeCloseTo(fromRows.reduce((a, m) => a + m.fat_g, 0), 5);
  });

  it('returns the same items, totals, range and recommendation for the same draft every time', async () => {
    const [a, b, c] = await Promise.all([run(TOAST), run(TOAST), run(TOAST)]);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
});

const THREE_DISHES: DraftItem[] = [
  { name_en: 'pumpkin salad', grams: 190, min: 160, max: 230 },
  // Nut sauce of unknown amount: the range runs longer on the high side.
  { name_en: 'georgian salad with walnut sauce', grams: 240, min: 210, max: 320 },
  { name_en: 'ajapsandali', grams: 270, min: 230, max: 310 },
];

describe('known-weight meal: three restaurant dishes', () => {
  it('estimates each whole dish on its own', async () => {
    const out = await run(THREE_DISHES);
    if (out.status !== 'ok') throw new Error('expected ok');
    expect(out.items.map((i) => i.kcal)).toEqual([310, 410, 259]);
    expect(out.totals.kcal).toBe(979);
  });

  it('half of each dish is each dish at half its grams: 155 + 205 + 130 = 490 kcal', () => {
    const half = THREE_DISHES.map((d) => itemMacros(REF[d.name_en], d.grams / 2).kcal);
    expect(half).toEqual([155, 205, 130]);
    expect(half.reduce((a, k) => a + k, 0)).toBe(490);
  });

  it('a range longer on one side moves the recommendation that way, and the range is uneven like the uncertainty', async () => {
    const out = await run(THREE_DISHES);
    if (out.status !== 'ok') throw new Error('expected ok');
    const e = out.estimate!;
    // 210 is within the 20 % medium band, so the low end widens to 192 (192–320 g); the meal
    // then runs past +150 kcal, so both sides draw in by one factor and stay uneven: (212 + 240 + 287) / 3.
    expect(out.items[1]).toMatchObject({ grams_min: 212, grams_max: 287, grams_recommended: 246 });
    expect(e.recommended.kcal).toBeGreaterThan(e.estimate.kcal);
    expect(e.kcal_max - e.estimate.kcal).toBeGreaterThan(e.estimate.kcal - e.kcal_min);
  });

  it('leaves an even range alone: no padding up or down', async () => {
    const out = await run([{ name_en: 'ajapsandali', grams: 270, min: 216, max: 324 }]);
    if (out.status !== 'ok') throw new Error('expected ok');
    expect(out.estimate!.recommended).toEqual(out.estimate!.estimate);
  });
});

describe('meal range held to about ±100–150 kcal (Mariia, 20 Oct)', () => {
  it.each([
    ['toast', TOAST],
    ['three dishes', THREE_DISHES],
  ])('%s: each side within mealRangeSide of the estimate, and the item ranges sum to it', async (_name, meal) => {
    const out = await run(meal);
    if (out.status !== 'ok') throw new Error('expected ok');
    const e = out.estimate!;
    const side = mealRangeSide(e.estimate.kcal);
    expect(side).toBeGreaterThanOrEqual(100);
    expect(side).toBeLessThanOrEqual(150);
    expect(e.estimate.kcal - e.kcal_min).toBeLessThanOrEqual(side + 2);
    expect(e.kcal_max - e.estimate.kcal).toBeLessThanOrEqual(side + 2);
    const { items } = out;
    const at = (pick: (i: (typeof items)[number]) => number) => items.reduce((a, i) => a + itemMacros(REF[i.name_en], pick(i)).kcal, 0);
    expect(at((i) => i.grams_min!)).toBe(e.kcal_min);
    expect(at((i) => i.grams_max!)).toBe(e.kcal_max);
    for (const i of items) {
      expect(i.grams_min!).toBeLessThanOrEqual(i.grams);
      expect(i.grams_max!).toBeGreaterThanOrEqual(i.grams);
    }
  });

  it('keeps a range already inside the cap as the model gave it', async () => {
    const out = await run([{ name_en: 'ajapsandali', grams: 270, min: 216, max: 324 }]);
    if (out.status !== 'ok') throw new Error('expected ok');
    expect(out.items[0]).toMatchObject({ grams_min: 216, grams_max: 324 });
  });

  it('a 400 kcal meal reaches 100 kcal either way, a 1000 kcal meal 150', () => {
    expect(mealRangeSide(200)).toBe(100);
    expect(mealRangeSide(463)).toBeCloseTo(115.75);
    expect(mealRangeSide(1000)).toBe(150);
  });
});

describe('unmatched rows', () => {
  it('stay out of the range and the recommendation as they stay out of the total', async () => {
    const out = await run([{ name_en: 'avocado', grams: 100 }, { name_en: 'mystery stew', grams: 300 }]);
    if (out.status !== 'ok') throw new Error('expected ok');
    expect(out.items[1]).toMatchObject({ db_source: 'unmatched', kcal: 0 });
    expect(out.totals.kcal).toBe(160);
    expect(out.estimate!.kcal_max).toBe(itemMacros(REF.avocado, 120).kcal);
  });

  it('give no estimate at all when nothing counted', async () => {
    const out = await run([{ name_en: 'mystery stew', grams: 300 }]);
    if (out.status !== 'ok') throw new Error('expected ok');
    expect(out.estimate).toBeNull();
  });
});
