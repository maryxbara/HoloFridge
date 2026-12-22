/**
 * Update inventory: drafts from Voice / Photo / a meal matched to the fridge,
 * and the selected preview rows turned into the POST /api/stock/consume body.
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/supabase', () => ({ supabase: { auth: { onAuthStateChange: jest.fn() } } }));

import type { InventoryItem } from '@/store/useInventoryStore';
import type { FamilyAwareInventoryItem } from '../familyAwareInventory';
import { buildConsumeRows } from '../usedIngredientsConsume';
import { appendUsedRows, matchDraftsToInventory, usedDraftsFromScan } from '../usedIngredientDrafts';

const item = (over: Partial<InventoryItem> & Pick<InventoryItem, 'id' | 'name'>): InventoryItem =>
  ({
    user_id: 'u1',
    category: 'dairy',
    location: 'fridge',
    quantity: 1,
    unit: 'pcs',
    ...over,
  }) as InventoryItem;

describe('usedDraftsFromScan', () => {
  it('keeps the ticked products that have a name and an amount', () => {
    expect(
      usedDraftsFromScan([
        { name: 'Milk', quantity_value: 250, unit: 'ml', selected: true },
        { name: 'Eggs', quantity_value: 2, unit: 'pcs', selected: false },
        { name: ' ', quantity_value: 1, unit: 'pcs', selected: true },
        { name: 'Butter', quantity_value: 0, unit: 'g', selected: true },
      ]),
    ).toEqual([{ name: 'Milk', amount: 250, unit: 'ml' }]);
  });
});

describe('matchDraftsToInventory', () => {
  const sealed = item({ id: 'm1', name: 'Milk', quantity: 2000, unit: 'ml' });
  const open = item({ id: 'm2', name: 'Milk', quantity: 400, unit: 'ml', category: 'just_used' });
  const shared = { ...item({ id: 'family_c1', name: 'Cheese', quantity: 300, unit: 'g' }), family_group_id: 'g1' } as FamilyAwareInventoryItem;

  it('takes the sealed product before its open rest, and reports what is not in the fridge', () => {
    const { rows, missing } = matchDraftsToInventory(
      [
        { name: 'milk', amount: 250, unit: 'ml' },
        { name: 'Pink pickled turnip', amount: 1, unit: 'pcs' },
      ],
      [open, sealed],
    );
    expect(rows).toEqual([{ id: 'm1', ingredientName: 'milk', inventoryItem: sealed, recipeQuantity: 250, recipeUnit: 'ml' }]);
    expect(missing).toEqual(['Pink pickled turnip']);
  });

  it('finds a meal row by its fridge id, a family product included', () => {
    const { rows } = matchDraftsToInventory(
      [
        { name: 'Milk', inventoryItemId: 'm2', amount: 100, unit: 'ml' },
        { name: 'Cheese', inventoryItemId: 'c1', amount: 40, unit: 'g' },
      ],
      [sealed, open, shared],
    );
    expect(rows.map((r) => r.id)).toEqual(['m2', 'family_c1']);
  });

  it('adds up the same product said twice and drops amounts of zero', () => {
    const { rows } = matchDraftsToInventory(
      [
        { name: 'Milk', amount: 100, unit: 'ml' },
        { name: 'Milk', amount: 150, unit: 'ml' },
        { name: 'Milk', amount: 0, unit: 'ml' },
      ],
      [sealed],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].recipeQuantity).toBe(250);
  });
});

describe('buildConsumeRows', () => {
  it('converts the used amount into the stored unit and names the Just Used partner', () => {
    const sealed = item({ id: 'm1', name: 'Milk', quantity: 2000, unit: 'ml', unit_size: 1000 });
    const open = item({ id: 'm2', name: 'Milk', quantity: 400, unit: 'ml', category: 'just_used', is_open: true } as any);
    const { items, skipped } = buildConsumeRows(
      [{ id: 'm1', inventoryItem: sealed, recipeQuantity: 0.25, recipeUnit: 'l' }],
      new Set(['m1']),
      [sealed, open],
    );
    expect(skipped).toEqual([]);
    expect(items).toEqual([
      { inventory_item_id: 'm1', used: 250, unit_size: 1000, micro_use: false, just_used: { inventory_item_id: 'm2' } },
    ]);
  });

  it('uses the picked amount when the row has none of its own, and leaves out unselected rows', () => {
    const eggs = item({ id: 'e1', name: 'Eggs', quantity: 10, unit: 'pcs' });
    const { items } = buildConsumeRows(
      [
        { id: 'e1', inventoryItem: { ...eggs, quantity: 3 } },
        { id: 'x', inventoryItem: item({ id: 'x', name: 'Butter', quantity: 200, unit: 'g' }), recipeQuantity: 10, recipeUnit: 'g' },
      ],
      new Set(['e1']),
      [eggs],
    );
    expect(items).toEqual([{ inventory_item_id: 'e1', used: 3, unit_size: 1, micro_use: false, just_used: null }]);
  });

  it('takes an amount picked in grams from a product stored in kg, own or shared', () => {
    const flour = item({ id: 'f1', name: 'Flour', quantity: 1, unit: 'kg', category: 'baking', location: 'pantry' });
    const rice = { ...item({ id: 'family_r1', name: 'Rice', quantity: 2, unit: 'kg', category: 'grains', location: 'pantry' }), family_group_id: 'g1' } as FamilyAwareInventoryItem;
    const { items } = buildConsumeRows(
      [
        { id: 'f1', inventoryItem: { ...flour, quantity: 200, unit: 'g' }, recipeQuantity: 200, recipeUnit: 'g' },
        { id: 'family_r1', inventoryItem: { ...rice, quantity: 300, unit: 'g' }, recipeQuantity: 300, recipeUnit: 'g' },
      ],
      new Set(['f1', 'family_r1']),
      [flour, rice],
    );
    expect(items.map((i) => [i.inventory_item_id, i.used])).toEqual([
      ['f1', 0.2],
      ['r1', 0.3],
    ]);
  });

  it('sends a family product by its real id with no partner, and skips an amount it cannot convert', () => {
    const { items, skipped } = buildConsumeRows(
      [
        { id: 'family_c1', inventoryItem: { name: 'Cheese', quantity: 300, unit: 'g' }, recipeQuantity: 40, recipeUnit: 'g' },
        { id: 'u1', inventoryItem: { name: 'Unicorn Dust', quantity: 3, unit: 'pcs' }, recipeQuantity: 1, recipeUnit: 'handful' },
      ],
      new Set(['family_c1', 'u1']),
      [],
    );
    expect(items.map((i) => [i.inventory_item_id, i.used, i.just_used])).toEqual([['c1', 40, null]]);
    expect(skipped).toEqual(['Unicorn Dust']);
  });
});

describe('appendUsedRows', () => {
  it('adds what Voice or Photo found and keeps the amount of a product already on the list', () => {
    const current = [{ id: 'a', recipeQuantity: 3 }, { id: 'b', recipeQuantity: 150 }];
    const added = [{ id: 'b', recipeQuantity: 1 }, { id: 'c', recipeQuantity: 2 }];
    expect(appendUsedRows(current, added)).toEqual([{ id: 'a', recipeQuantity: 3 }, { id: 'b', recipeQuantity: 150 }, { id: 'c', recipeQuantity: 2 }]);
    expect(appendUsedRows(current, [])).toEqual(current);
  });
});
