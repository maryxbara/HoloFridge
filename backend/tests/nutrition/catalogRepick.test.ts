/**
 * The catalog re-pick: a value is replaced only when its USDA row is a
 * different form of the food, and the new row is the plainest raw one.
 */

import { decide, isCandidate, isExcluded, pickRow, type UsdaRow } from '../../src/nutrition/catalogRepick';

let id = 0;
const row = (name: string, kcal: number, protein = 1, fat = 1, carbs = 1): UsdaRow => ({ id: `p${++id}`, name, kcal_per_100g: kcal, protein_per_100g: protein, fat_per_100g: fat, carbs_per_100g: carbs });

const EGGS = [
  row('Egg, yolk, raw, fresh', 322, 15.9, 26.5, 3.59),
  row('Egg, whole, raw, fresh', 143, 12.6, 9.51, 0.72),
  row('Egg, white, raw, fresh', 52),
  row('Egg, duck, whole, fresh, raw', 185),
  row('Egg, whole, dried', 592),
  row('Eggplant, raw', 25),
];

describe('candidates and exclusions', () => {
  it('matches the item, its plural, a USDA shelf and a reversed pair', () => {
    expect(isCandidate('Carrot', 'Carrots, raw')).toBe(true);
    expect(isCandidate('Salmon', 'Fish, salmon, Atlantic, wild, raw')).toBe(true);
    expect(isCandidate('Olive Oil', 'Oil, olive, salad or cooking')).toBe(true);
    expect(isCandidate('Egg', 'Eggplant, raw')).toBe(false);
    expect(isCandidate('Milk Chocolate', 'Milk, chocolate, fluid, commercial')).toBe(false);
  });

  it('skips other forms and variants unless the name asks for them', () => {
    expect(isExcluded('Carrot', 'Carrot, dehydrated')).toBe(true);
    expect(isExcluded('Parsley', 'Parsley, freeze-dried')).toBe(true);
    expect(isExcluded('Pork', 'Pork, fresh, backfat, raw')).toBe(true);
    expect(isExcluded('Butter', 'Butter, Clarified butter (ghee)')).toBe(true);
    expect(isExcluded('Milk', 'Milk, indian buffalo, fluid')).toBe(true);
    expect(isExcluded('Yogurt', 'Yogurt, Greek, strawberry, DANNON OIKOS')).toBe(true);
    expect(isExcluded('Egg Yolk', 'Egg, yolk, raw, fresh')).toBe(false);
    expect(isExcluded('Potatoes', 'Potatoes, flesh and skin, raw')).toBe(false);
    expect(isExcluded('Rice', 'Rice, white, medium-grain, raw')).toBe(false);
    expect(isExcluded('Egg', 'Egg, white, raw, fresh')).toBe(true);
  });
});

describe('pickRow', () => {
  it('takes the plainest raw row', () => {
    expect(pickRow('Egg', EGGS)?.row.name).toBe('Egg, whole, raw, fresh');
  });

  it('keeps uncooked "dry" rows, the USDA reference for grains', () => {
    const oats = [row('Cereals, oats, regular and quick, not fortified, dry', 379), row('Cereals, oats, regular and quick, cooked with water', 71)];
    expect(pickRow('Oats', oats)?.row.kcal_per_100g).toBe(379);
  });

  it('returns null when nothing qualifies', () => {
    expect(pickRow('Carrot', [row('Carrot, dehydrated', 341)])).toBeNull();
  });
});

describe('decide', () => {
  const now = (r: UsdaRow) => ({ kcal_per_100g: r.kcal_per_100g, protein_per_100g: r.protein_per_100g, fat_per_100g: r.fat_per_100g, carbs_per_100g: r.carbs_per_100g });

  it('replaces a value that came from an excluded row', () => {
    const d = decide('Egg', now(EGGS[0]), EGGS);
    expect(d).toMatchObject({ action: 'replace', source: 'Egg, yolk, raw, fresh', pick: { row: { kcal_per_100g: 143 } } });
  });

  it('keeps a value that came from an acceptable row, or from a row it cannot identify', () => {
    expect(decide('Egg', now(EGGS[1]), EGGS)).toEqual({ action: 'keep', reason: 'source_ok' });
    expect(decide('Egg', { kcal_per_100g: 150, protein_per_100g: 1, fat_per_100g: 1, carbs_per_100g: 1 }, EGGS)).toEqual({ action: 'keep', reason: 'source_unknown' });
  });

  it('fills an empty item', () => {
    const empty = { kcal_per_100g: null, protein_per_100g: null, fat_per_100g: null, carbs_per_100g: null };
    expect(decide('Eggs', empty, EGGS)).toMatchObject({ action: 'fill', pick: { row: { name: 'Egg, whole, raw, fresh' } } });
  });
});
