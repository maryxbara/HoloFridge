import { cookNowOrder } from '../cookNow';

const r = (id: string, over: Record<string, unknown>) => ({ id, recipe_key: id, title: id, image_url: null, cuisine: null, minutes: 20, kcal_per_serving: null, matched: 5, total: 5, expiring_used: 0, missing: [], ...over }) as any;

describe('cookNowOrder', () => {
  it('puts what saves ending products first, then fewest to buy, then quickest', () => {
    const out = cookNowOrder([
      r('slow-all', { minutes: 45 }),
      r('quick-all', { minutes: 15 }),
      r('one-missing', { matched: 4, minutes: 10 }),
      r('saves-milk', { expiring_used: 1, matched: 4, minutes: 30 }),
    ]);
    expect(out.map((x) => x.id)).toEqual(['saves-milk', 'quick-all', 'slow-all', 'one-missing']);
  });
  it('an unknown time goes after a known one', () => {
    expect(cookNowOrder([r('none', { minutes: null }), r('ten', { minutes: 10 })]).map((x) => x.id)).toEqual(['ten', 'none']);
  });
});

import { applyFilters, closestOrder, quickestOf } from '../cookNow';

describe('Cook now chips and fallbacks', () => {
  const list = [r('oven-10', { minutes: 10, equipment: ['oven'] }), r('pan-15', { minutes: 15, equipment: ['stove'] }), r('pan-40', { minutes: 40 }), r('none', { minutes: null })];
  it('Quicker keeps known times up to 20 min, quickest first', () => {
    expect(applyFilters(list, { quick: true, noOven: false }).map((x) => x.id)).toEqual(['oven-10', 'pan-15']);
  });
  it('No oven leaves oven dishes out', () => {
    expect(applyFilters(list, { quick: false, noOven: true }).map((x) => x.id)).toEqual(['pan-15', 'pan-40', 'none']);
    expect(applyFilters(list, { quick: true, noOven: true }).map((x) => x.id)).toEqual(['pan-15']);
  });
  it('Let Holo decide picks the quickest', () => {
    expect(quickestOf(list)?.id).toBe('oven-10');
    expect(quickestOf([])).toBeNull();
  });
  it('closest dishes for an almost empty fridge: fewest to buy first, none with nothing from the fridge', () => {
    const pool = [r('needs3', { matched: 2, total: 5 }), r('needs1', { matched: 3, total: 4 }), r('nothing', { matched: 0, total: 4 })];
    expect(closestOrder(pool).map((x) => x.id)).toEqual(['needs1', 'needs3']);
  });
});
