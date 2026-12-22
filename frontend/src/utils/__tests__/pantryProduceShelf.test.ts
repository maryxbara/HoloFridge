/**
 * Potatoes, onions and garlic kept in the Pantry sit on Pantry's own
 * Vegetables & Fruits shelf. They used to fall through to Canned Goods & Jars,
 * because the Pantry tab had no produce shelf.
 */

import { resolveSectionKey } from '../sectionPlacement';
import { resolveDisplayCategory } from '../productDetection';

const shelf = (name: string, stored: string) => resolveSectionKey(resolveDisplayCategory(name, stored), 'pantry');

describe('the Pantry produce shelf', () => {
  it.each(['Potatoes', 'Onion', 'Garlic', 'Картопля'])('%s on Pantry -> Vegetables & Fruits', (name) => {
    expect(shelf(name, 'vegetables_fruits')).toBe('vegetables_fruits');
  });

  it('a stored category that was wrong still lands on the produce shelf', () => {
    expect(shelf('Potatoes', 'canned_goods_jars')).toBe('vegetables_fruits');
  });

  it('the other Pantry shelves are unchanged', () => {
    expect(resolveSectionKey('grains_pasta', 'pantry')).toBe('grains_pasta');
    expect(resolveSectionKey('dairy_eggs', 'pantry')).toBe('canned_goods_jars');
  });

  it('the Fridge shelf is unchanged', () => {
    expect(resolveSectionKey('vegetables_fruits', 'fridge')).toBe('vegetables_fruits');
  });
});
