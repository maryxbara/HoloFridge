import { amountPicks, isCountUnit, parseAmount, roundAmount, scaleRows } from '../usedIngredientAmounts';

const row = (recipeQuantity: number | undefined, unit: string) => ({ id: unit, recipeQuantity, recipeUnit: recipeQuantity != null ? unit : undefined, inventoryItem: { unit } });

describe('usedIngredientAmounts', () => {
  it('multiplies every used amount by servings: 1 carrot × 5 = 5 carrots, 150 g rice × 5 = 750 g', () => {
    const out = scaleRows([row(1, 'pcs'), row(150, 'g'), row(0.3, 'kg')], 1, 5);
    expect(out.map((r) => r.recipeQuantity)).toEqual([5, 750, 1.5]);
  });

  it('scales back down from the current servings and leaves rows without an amount alone', () => {
    const out = scaleRows([row(750, 'g'), row(undefined, 'pcs')], 5, 2);
    expect(out[0].recipeQuantity).toBe(300);
    expect(out[1].recipeQuantity).toBeUndefined();
    const same = [row(1, 'pcs')];
    expect(scaleRows(same, 3, 3)).toBe(same);
  });

  it('offers ±25 % for weights and volumes and ±1 for pieces, without a "less" of nothing', () => {
    expect(amountPicks(200, 'g')).toEqual([
      { key: 'less', amount: 150 },
      { key: 'used', amount: 200 },
      { key: 'more', amount: 250 },
    ]);
    expect(amountPicks(3, 'pcs').map((p) => p.amount)).toEqual([2, 3, 4]);
    expect(amountPicks(1, 'pcs').map((p) => p.key)).toEqual(['used', 'more']);
    expect(amountPicks(1, 'g').map((p) => p.key)).toEqual(['used', 'more']);
  });

  it('rounds grams and millilitres to whole numbers and other units to two decimals', () => {
    expect(roundAmount(112.4, 'g')).toBe(112);
    expect(roundAmount(0.333, 'kg')).toBe(0.33);
    expect(isCountUnit('Pieces')).toBe(true);
    expect(isCountUnit('ml')).toBe(false);
  });

  it('reads typed amounts with a comma or a dot', () => {
    expect(parseAmount('2,5')).toBe(2.5);
    expect(parseAmount(' 40 ')).toBe(40);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});
