/**
 * Products recognised by Voice, Photo or a logged meal, matched to what is in
 * the fridge, as rows of the Used Ingredients preview. A product that is not
 * in the fridge has nothing to take from and is reported back by name.
 */

import type { UsedIngredientRow } from '@/components/inventory/UsedIngredientsPreview';
import type { AddItemDraft } from '@/store/useScanStore';
import type { FamilyAwareInventoryItem } from './familyAwareInventory';
import { isSameOrVariantProduct } from './productDetection';
import { toRealProductId } from './productPermissions';

export interface UsedIngredientDraft {
  name: string;
  /** Set when the source already knows the fridge row (a logged meal). */
  inventoryItemId?: string;
  /** The amount used, in `unit`. */
  amount: number;
  unit: string;
}

/** What Voice or Multi-Scan recognised, ticked and with an amount. */
export function usedDraftsFromScan(drafts: Pick<AddItemDraft, 'name' | 'quantity_value' | 'unit' | 'selected'>[]): UsedIngredientDraft[] {
  return drafts
    .filter((d) => d.selected !== false && d.name.trim() !== '' && d.quantity_value > 0)
    .map((d) => ({ name: d.name, amount: d.quantity_value, unit: d.unit }));
}

export function matchDraftsToInventory(
  drafts: UsedIngredientDraft[],
  inventory: FamilyAwareInventoryItem[],
): { rows: UsedIngredientRow[]; missing: string[] } {
  const rows: UsedIngredientRow[] = [];
  const missing: string[] = [];

  for (const draft of drafts) {
    if (!(draft.amount > 0)) continue;
    const byId = draft.inventoryItemId ? inventory.find((i) => toRealProductId(i.id) === draft.inventoryItemId) : undefined;
    // A sealed product before its open remainder, own products before a family member's.
    const byName = byId
      ? undefined
      : inventory.find((i) => i.category !== 'just_used' && isSameOrVariantProduct(i.name, draft.name)) ??
        inventory.find((i) => isSameOrVariantProduct(i.name, draft.name));
    const item = byId ?? byName;
    if (!item) {
      missing.push(draft.name);
      continue;
    }

    const existing = rows.find((r) => r.id === item.id);
    if (existing) {
      if (existing.recipeUnit === draft.unit) existing.recipeQuantity = (existing.recipeQuantity ?? 0) + draft.amount;
      continue;
    }
    rows.push({
      id: item.id,
      ingredientName: draft.name,
      inventoryItem: item,
      recipeQuantity: draft.amount,
      recipeUnit: draft.unit,
    });
  }

  return { rows, missing };
}

/** "Add more": rows not on the list yet join it; a product already there keeps its amount. */
export function appendUsedRows<T extends { id: string }>(current: T[], added: T[]): T[] {
  const have = new Set(current.map((r) => r.id));
  return [...current, ...added.filter((r) => !have.has(r.id))];
}
