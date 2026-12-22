/**
 * Not found replacements (06b): strict product matching, table swaps first,
 * one fridge option kept, never the same product twice, nothing without a
 * matching rule or fridge line.
 */

import { fridgeHolds, notFoundOptions, productKey, replacementQuantity, ruleApplies, similarProducts } from '../notFoundSwaps';
import type { SwapRule } from '@/recipes/swapApi';

const rule = (from_name: string, to_name: string, ratio = 1): SwapRule => ({ from_name, to_name, ratio, role: 'x' });

// A slice of the live table (12 Oct), including the rows the loose matcher got wrong.
const rules: SwapRule[] = [
  rule('parmesan', 'pecorino'),
  rule('parmesan', 'grana padano'),
  rule('parmesan', 'feta', 1.2),
  rule('parmesan', 'gruyere'),
  rule('tomatoes', 'canned tomatoes'),
  rule('tomatoes', 'cherry tomatoes'),
  rule('cherry tomatoes', 'tomatoes'),
  rule('tomato paste', 'canned tomatoes', 3),
  rule('sugar', 'honey', 0.75),
  rule('sugar', 'maple syrup', 0.75),
  rule('onion', 'shallot'),
  rule('onion', 'leek'),
  rule('spring onion', 'chives'),
  rule('red onion', 'onion'),
  rule('olive oil', 'sunflower oil'),
  rule('coconut oil', 'butter'),
  rule('sesame oil', 'olive oil'),
  rule('spinach', 'kale'),
  rule('milk', 'oat milk'),
  rule('cottage cheese', 'ricotta'),
];

describe('productKey / ruleApplies / fridgeHolds', () => {
  it('normalises case, plurals, pack sizes and "(optional)"', () => {
    expect(productKey('Tomatoes')).toBe('tomato');
    expect(productKey('Cherry tomatoes')).toBe('cherry tomato');
    expect(productKey('Cottage cheese 2% - 600 g')).toBe('cottage cheese');
    expect(productKey('Mango (optional)')).toBe('mango');
    expect(productKey('Chickpeas')).toBe('chickpea');
    expect(productKey('  ')).toBe('');
  });

  it('a rule applies to the same product or a qualified form of a one-word rule, not to a shared word', () => {
    expect(ruleApplies('Tomatoes', 'tomatoes')).toBe(true);
    expect(ruleApplies('Tomatoes', 'cherry tomatoes')).toBe(false);
    expect(ruleApplies('Tomatoes', 'tomato paste')).toBe(false);
    expect(ruleApplies('Baby spinach', 'spinach')).toBe(true);
    expect(ruleApplies('Olive Oil', 'coconut oil')).toBe(false);
    expect(ruleApplies('Olive Oil', 'sesame oil')).toBe(false);
    expect(ruleApplies('Onion', 'spring onion')).toBe(false);
    expect(ruleApplies('Tomatoes', 'sugar')).toBe(false);
  });

  it('the fridge holds a product when it is the same or a qualified form of it', () => {
    expect(fridgeHolds('Greek yogurt', 'yogurt')).toBe(true);
    expect(fridgeHolds('Milk', 'oat milk')).toBe(false);
    expect(fridgeHolds('Feta', 'Feta cheese')).toBe(false);
  });
});

describe('notFoundOptions', () => {
  it('offers the table swaps for the missing line, store options first', () => {
    expect(notFoundOptions('Parmesan', rules, []).map((o) => [o.name, o.ratio, o.source])).toEqual([
      ['pecorino', 1, 'store'],
      ['grana padano', 1, 'store'],
      ['feta', 1.2, 'store'],
    ]);
  });

  it('Tomatoes get canned and cherry tomatoes, never honey; Onion never chives; Olive oil never butter', () => {
    expect(notFoundOptions('Tomatoes', rules, []).map((o) => o.name)).toEqual(['canned tomatoes', 'cherry tomatoes']);
    expect(notFoundOptions('Onion', rules, []).map((o) => o.name)).toEqual(['shallot', 'leek']);
    expect(notFoundOptions('Olive Oil', rules, []).map((o) => o.name)).toEqual(['sunflower oil']);
  });

  it('keeps one fridge option even when the table has three store swaps', () => {
    const out = notFoundOptions('Parmesan', rules, [{ name: 'Feta', quantity: 120, unit: 'g' }]);
    expect(out.map((o) => [o.name, o.source])).toEqual([
      ['pecorino', 'store'],
      ['grana padano', 'store'],
      ['Feta', 'fridge'],
    ]);
    expect(out[2].fridge).toEqual({ name: 'Feta', quantity: 120, unit: 'g' });
  });

  it('the line itself in the fridge comes as the fridge option, not a store swap', () => {
    const out = notFoundOptions('Parmesan', rules, [{ name: 'Parmesan', quantity: 50, unit: 'g' }, { name: 'Feta', quantity: 120, unit: 'g' }]);
    expect(out.filter((o) => o.source === 'fridge').map((o) => o.name)).toEqual(['Parmesan']);
    expect(out).toHaveLength(3);
  });

  it('a qualified line sees its own rules before the base product’s', () => {
    expect(notFoundOptions('Cottage cheese 2% - 600 g', rules, []).map((o) => o.name)).toEqual(['ricotta']);
    expect(notFoundOptions('Baby spinach', rules, []).map((o) => o.name)).toEqual(['kale']);
  });

  it('ignores empty fridge lines and products without a rule', () => {
    expect(notFoundOptions('Parmesan', rules, [{ name: 'Feta', quantity: 0, unit: 'g' }]).every((o) => o.source === 'store')).toBe(true);
    expect(notFoundOptions('Bananas', rules, [])).toEqual([]);
    expect(notFoundOptions('  ', rules, [{ name: 'Milk', quantity: 1, unit: 'l' }])).toEqual([]);
  });

  it('with no rules, something already home is still offered', () => {
    expect(notFoundOptions('Milk 2%', [], [{ name: 'Milk', quantity: 1, unit: 'l' }])).toEqual([
      { key: 'fridge:milk', name: 'Milk', ratio: 1, source: 'fridge', fridge: { name: 'Milk', quantity: 1, unit: 'l' } },
    ]);
  });
});

describe('replacementQuantity', () => {
  it('scales by the ratio; count units stay whole and never drop below one', () => {
    expect(replacementQuantity(200, 'g', 0.75)).toBe(150);
    expect(replacementQuantity(6, 'pieces', 0.75)).toBe(5);
    expect(replacementQuantity(1, 'pcs', 0.15)).toBe(1);
    expect(replacementQuantity(2, '', 1)).toBe(2);
  });
});

describe('similarProducts', () => {
  it('returns store alternatives only, two at most', () => {
    expect(similarProducts('Parmesan', rules).map((o) => o.name)).toEqual(['pecorino', 'grana padano']);
    expect(similarProducts('Bananas', rules)).toEqual([]);
  });

  it('never offers to buy a product the fridge already holds (13 Oct)', () => {
    const fridge = [{ name: 'Pecorino', quantity: 1, unit: 'pcs' }];
    // Pecorino is at home, so the next store alternatives take its place — still two, still store.
    expect(similarProducts('Parmesan', rules, 2, fridge).map((o) => o.name)).toEqual(['grana padano', 'feta']);
    expect(similarProducts('Parmesan', rules, 1, fridge).map((o) => o.name)).toEqual(['grana padano']);
    // The only alternative is in the fridge: no row at all, rather than "Add".
    expect(similarProducts('Spinach', rules, 1, [{ name: 'Kale', quantity: 1, unit: 'pcs' }])).toEqual([]);
    // Used up (quantity 0) does not count as holding it.
    expect(similarProducts('Spinach', rules, 1, [{ name: 'Kale', quantity: 0, unit: 'pcs' }]).map((o) => o.name)).toEqual(['kale']);
  });
});
