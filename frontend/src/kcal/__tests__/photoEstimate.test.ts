/**
 * The photo meal's likely range and recommended figure on screen: untouched it
 * is the server's own range, "Use recommended" grams give the recommended
 * figure (and the same total the server will log), an amount set by hand
 * counts as that amount, and the least certain row is the doubtful one.
 */

jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: jest.fn() }));
jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/services/supabase', () => ({ supabase: {} }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({}) } }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => ({}) } }));

import { previewTotals, type PreviewItem } from '../photoApi';
import { gramsForKcal, leastCertainItem, previewEstimate } from '../photoEstimate';

const row = (idx: number, name: string, grams: number, kcal: number, min: number, max: number, rec: number, confidence: PreviewItem['confidence'] = 'med'): PreviewItem => ({
  idx,
  name,
  name_en: name,
  grams,
  confidence,
  db_source: 'fatsecret',
  db_ref: `fs-${name}`,
  food_name: name,
  inventory_item_id: null,
  kcal,
  protein_g: 1,
  carbs_g: 1,
  fat_g: 1,
  presets: [Math.round(grams * 0.75), grams, Math.round(grams * 1.25)],
  grams_min: min,
  grams_max: max,
  grams_recommended: rec,
});

// The server's numbers for toast with avocado, salmon, a poached egg and feta (backend estimate.test.ts).
const ITEMS = [
  row(0, 'toast', 100, 252, 70, 120, 97),
  row(1, 'avocado', 100, 160, 80, 130, 103),
  row(2, 'salmon', 70, 141, 55, 85, 70),
  row(3, 'poached egg', 110, 157, 99, 121, 110, 'high'),
  row(4, 'feta', 20, 53, 10, 35, 22, 'low'),
];
const preview = { items: ITEMS, range: { kcal_min: 583, kcal_max: 947 } };
const RECOMMENDED = Object.fromEntries(ITEMS.map((i) => [i.idx, i.grams_recommended!]));

describe('previewEstimate', () => {
  it('shows the server range untouched, and a recommended figure to switch to', () => {
    expect(previewEstimate(preview, {})).toEqual({ range: { low: 583, high: 947 }, recommended: 765, usingRecommended: false, canRecommend: true });
  });

  it('"Use recommended" grams: the same range, and the total on screen is the recommended figure', () => {
    expect(previewEstimate(preview, RECOMMENDED)).toMatchObject({ range: { low: 583, high: 947 }, recommended: 765, usingRecommended: true });
    expect(previewTotals(ITEMS, RECOMMENDED).kcal).toBe(765);
  });

  it('counts an amount set by hand as that amount', () => {
    expect(previewEstimate(preview, { 4: 30 })).toMatchObject({ range: { low: 636, high: 934 }, recommended: 765, usingRecommended: false });
  });

  it('scales with the serving and leaves removed rows out', () => {
    expect(previewEstimate(preview, {}, { portion: 0.5 })).toMatchObject({ range: { low: 292, high: 474 }, recommended: 383 });
    expect(previewEstimate(preview, {}, { removed: { 4: true } })).toMatchObject({ range: { low: 556, high: 854 }, recommended: 707 });
  });

  it('has no range when every amount was set by hand, and nothing for a preview without gram ranges', () => {
    expect(previewEstimate(preview, { 0: 50, 1: 50, 2: 50, 3: 50, 4: 5 })!.range).toBeNull();
    const plain = ITEMS.map(({ grams_min, grams_max, grams_recommended, ...rest }) => rest);
    expect(previewEstimate({ items: plain }, {})).toBeNull();
  });
});

describe('gramsForKcal', () => {
  const ESTIMATE = Object.fromEntries(ITEMS.map((i) => [i.idx, i.grams]));
  const MIN = Object.fromEntries(ITEMS.map((i) => [i.idx, i.grams_min!]));
  const MAX = Object.fromEntries(ITEMS.map((i) => [i.idx, i.grams_max!]));

  it('the estimate, the range ends and a point between them land on the matching grams and total', () => {
    expect(gramsForKcal(preview, {}, 763)).toEqual(ESTIMATE);
    expect(gramsForKcal(preview, {}, 583)).toEqual(MIN);
    expect(gramsForKcal(preview, {}, 947)).toEqual(MAX);
  });

  it('the total on screen is exactly the figure asked for', () => {
    for (let target = 583; target <= 947; target += 1) {
      expect(previewTotals(ITEMS, gramsForKcal(preview, {}, target)!).kcal).toBe(target);
    }
    expect(previewTotals(ITEMS, { 4: 30, ...gramsForKcal(preview, { 4: 30 }, 701)! }).kcal).toBe(701);
  });

  it('past the range ends every row scales by the same factor', () => {
    const half = gramsForKcal(preview, {}, 292)!;
    for (const i of ITEMS) expect(Math.abs(half[i.idx] - i.grams_min! / 2)).toBeLessThanOrEqual(1);
    expect(previewTotals(ITEMS, half).kcal).toBe(292);
    expect(previewTotals(ITEMS, gramsForKcal(preview, {}, 1200)!).kcal).toBe(1200);
  });

  it('keeps a row set by hand, moves a row the line set, and works per serving', () => {
    expect(gramsForKcal(preview, { 4: 30 }, 700)).not.toHaveProperty('4');
    expect(gramsForKcal(preview, { 4: 30 }, 700, { slid: { 4: true } })).toHaveProperty('4');
    expect(gramsForKcal(preview, {}, 763 * 2, { portion: 2 })).toEqual(ESTIMATE);
    expect(gramsForKcal(preview, {}, 700, { removed: { 4: true } })).not.toHaveProperty('4');
  });

  it('rows the line set keep the server range, and nothing moves when every row was set by hand', () => {
    const slid = Object.fromEntries(ITEMS.map((i) => [i.idx, true]));
    expect(previewEstimate(preview, gramsForKcal(preview, {}, 700)!, { slid })!.range).toEqual({ low: 583, high: 947 });
    expect(gramsForKcal(preview, { 0: 50, 1: 50, 2: 50, 3: 50, 4: 5 }, 700)).toBeNull();
  });
});

describe('leastCertainItem', () => {
  it('picks the doubtful row, and none when every row is sure', () => {
    expect(leastCertainItem(ITEMS)?.name).toBe('feta');
    expect(leastCertainItem(ITEMS, { 4: true })?.name).toBe('toast');
    expect(leastCertainItem(ITEMS.map((i) => ({ ...i, grams_min: i.grams, grams_max: i.grams })))).toBeNull();
  });
});
