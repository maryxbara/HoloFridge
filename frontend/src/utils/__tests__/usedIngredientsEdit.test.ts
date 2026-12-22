/**
 * Tests for the "Used Ingredients" preview quantity edit helpers.
 *
 * Reproduces the bug flow: open preview -> edit an ingredient amount -> assert
 * the preview state AND the submitted payload both reflect the new amount/unit.
 */

import {
  applyQuantityEdit,
  normalizeQuantityInput,
  EditableMatchedItem,
} from '../usedIngredientsEdit';

const makeItems = (): EditableMatchedItem[] => [
  {
    id: 'zucchini',
    ingredientName: 'Zucchini',
    recipeQuantity: 150,
    recipeUnit: 'g',
    inventoryItem: { name: 'Zucchini', quantity: 150, unit: 'g' },
  },
  {
    id: 'onion',
    ingredientName: 'Onion',
    recipeQuantity: 2,
    recipeUnit: 'pcs',
    inventoryItem: { name: 'Onion', quantity: 2, unit: 'pcs' },
  },
];

// Mirrors the inventory-deduction selection in RecipeDetailScreen: count units
// consume `recipeQuantity`, everything else consumes `inventoryItem.quantity`.
const countUnits = new Set(['pcs', 'pieces', 'piece']);
const selectedUsedQuantity = (m: EditableMatchedItem): { quantity: number; unit?: string } => {
  const usesCount =
    m.recipeQuantity != null &&
    m.recipeQuantity > 0 &&
    countUnits.has(m.recipeUnit ?? 'pcs') &&
    countUnits.has(m.inventoryItem.unit ?? 'pcs');
  return usesCount
    ? { quantity: m.recipeQuantity!, unit: m.recipeUnit }
    : { quantity: m.inventoryItem.quantity, unit: m.inventoryItem.unit };
};

describe('normalizeQuantityInput', () => {
  it('parses plain integers and decimals', () => {
    expect(normalizeQuantityInput('300')).toBe(300);
    expect(normalizeQuantityInput('12.5')).toBe(12.5);
  });

  it('normalizes comma decimal separators to dots', () => {
    expect(normalizeQuantityInput('12,5')).toBe(12.5);
  });

  it('rejects empty, zero and negative input', () => {
    expect(normalizeQuantityInput('')).toBeNull();
    expect(normalizeQuantityInput('0')).toBeNull();
    expect(normalizeQuantityInput('-5')).toBeNull();
    expect(normalizeQuantityInput('abc')).toBeNull();
  });
});

describe('applyQuantityEdit', () => {
  it('updates the preview state and submitted payload with the new amount/unit', () => {
    const items = makeItems();

    const updated = applyQuantityEdit(items, 0, '300', 'g');
    expect(updated).not.toBeNull();

    const edited = updated![0];
    // Preview binding reads recipeQuantity/recipeUnit.
    expect(edited.recipeQuantity).toBe(300);
    expect(edited.recipeUnit).toBe('g');
    // Submitted/deduction payload reads these fields (non-count units).
    expect(edited.inventoryItem.quantity).toBe(300);
    expect(edited.inventoryItem.unit).toBe('g');
    expect(selectedUsedQuantity(edited)).toEqual({ quantity: 300, unit: 'g' });
  });

  it('returns a new array and item without mutating the original (forces re-render)', () => {
    const items = makeItems();
    const updated = applyQuantityEdit(items, 0, '300', 'g');

    expect(updated).not.toBe(items);
    expect(updated![0]).not.toBe(items[0]);
    // Original left untouched.
    expect(items[0].recipeQuantity).toBe(150);
    expect(items[0].inventoryItem.quantity).toBe(150);
    // Other rows are preserved by reference.
    expect(updated![1]).toBe(items[1]);
  });

  it('supports all units including count units for the submitted payload', () => {
    const items = makeItems();
    const updated = applyQuantityEdit(items, 1, '3', 'pcs');

    const edited = updated![1];
    expect(edited.recipeQuantity).toBe(3);
    expect(edited.recipeUnit).toBe('pcs');
    expect(edited.inventoryItem.quantity).toBe(3);
    expect(selectedUsedQuantity(edited)).toEqual({ quantity: 3, unit: 'pcs' });
  });

  it('normalizes comma decimals when applying', () => {
    const items = makeItems();
    const updated = applyQuantityEdit(items, 0, '1,5', 'kg');
    expect(updated![0].recipeQuantity).toBe(1.5);
    expect(updated![0].inventoryItem.quantity).toBe(1.5);
    expect(updated![0].inventoryItem.unit).toBe('kg');
  });

  it('rejects invalid input and returns null (previous value kept, modal stays open)', () => {
    const items = makeItems();
    expect(applyQuantityEdit(items, 0, '', 'g')).toBeNull();
    expect(applyQuantityEdit(items, 0, '0', 'g')).toBeNull();
    expect(applyQuantityEdit(items, 0, '-2', 'g')).toBeNull();
  });

  it('supports editing the same ingredient twice in a row', () => {
    const items = makeItems();
    const first = applyQuantityEdit(items, 0, '300', 'g');
    const second = applyQuantityEdit(first!, 0, '450', 'ml');

    expect(second![0].recipeQuantity).toBe(450);
    expect(second![0].recipeUnit).toBe('ml');
    expect(second![0].inventoryItem.quantity).toBe(450);
    expect(second![0].inventoryItem.unit).toBe('ml');
  });

  it('supports changing only the unit (same amount, different unit)', () => {
    const items = makeItems();
    const updated = applyQuantityEdit(items, 0, '150', 'kg');
    expect(updated![0].recipeQuantity).toBe(150);
    expect(updated![0].recipeUnit).toBe('kg');
    expect(updated![0].inventoryItem.unit).toBe('kg');
  });
});
