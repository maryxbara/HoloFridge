/**
 * Turns the selected rows of a Used Ingredients preview into the body of
 * POST /api/stock/consume. The amount each row shows is brought into the unit
 * the product is stored in (the same conversion the recipe page uses); a row
 * whose amount cannot be expressed in that unit is skipped, never guessed.
 */

import type { ConsumeRow } from '@/kcal/stockApi';
import { findExistingProduct } from '@/store/useInventoryStore';
import type { FamilyAwareInventoryItem } from './familyAwareInventory';
import { isMicroUseProduct } from './microUseProducts';
import { isSharedProductId, toRealProductId } from './productPermissions';
import { resolveUnitSize } from './unitSize';
import { resolveRecipeConsumption } from './usedIngredientsEdit';

export interface ConsumeSourceRow {
  id: string;
  inventoryItem: { name: string; quantity: number; unit: string; unit_size?: number | null; category?: string };
  recipeQuantity?: number;
  recipeUnit?: string;
}

export interface ConsumeBuild {
  items: ConsumeRow[];
  /** Names of rows whose amount could not be read in the product's unit. */
  skipped: string[];
}

/**
 * `inventory` is the fridge as stored (own and shared rows): a row edited in the
 * preview carries the edited amount and unit, and the amount is taken from the
 * product as stored.
 */
export function buildConsumeRows(rows: ConsumeSourceRow[], selected: Set<string>, inventory: FamilyAwareInventoryItem[]): ConsumeBuild {
  const ownItems = inventory.filter((i) => !isSharedProductId(i.id));
  const chosen = rows.filter((r) => selected.has(r.id));
  const chosenRealIds = new Set(chosen.map((r) => toRealProductId(r.id)));
  const byId = new Map<string, ConsumeRow>();
  const skipped: string[] = [];

  for (const row of chosen) {
    const shared = isSharedProductId(row.id);
    const realId = toRealProductId(row.id);
    const live = inventory.find((i) => i.id === row.id);
    const stored = live ?? row.inventoryItem;

    const hasUsed = row.recipeQuantity != null && row.recipeQuantity > 0;
    const consumption = resolveRecipeConsumption({
      recipeQuantity: hasUsed ? row.recipeQuantity : row.inventoryItem.quantity,
      recipeUnit: hasUsed ? row.recipeUnit : row.inventoryItem.unit,
      itemName: stored.name,
      itemUnit: stored.unit,
      availableQuantity: live ? live.quantity : Number.MAX_SAFE_INTEGER,
    });
    const used = round2(consumption.usedQuantity);
    if (!consumption.converted || !(used > 0)) {
      skipped.push(stored.name);
      continue;
    }

    const existing = byId.get(realId);
    if (existing) {
      existing.used = round2(existing.used + used);
      continue;
    }

    let justUsed: ConsumeRow['just_used'] = null;
    if (live && !shared && live.category !== 'just_used') {
      const open = findExistingProduct(
        ownItems.filter((i) => i.id !== live.id),
        live.name,
        'just_used',
        'fridge',
        live.unit,
      );
      if (open && !chosenRealIds.has(open.id)) justUsed = { inventory_item_id: open.id };
    }

    byId.set(realId, {
      inventory_item_id: realId,
      used,
      unit_size: resolveUnitSize({ name: stored.name, unit: stored.unit, quantity: stored.quantity, unit_size: stored.unit_size ?? null }),
      micro_use: isMicroUseProduct(stored.name),
      just_used: justUsed,
    });
  }

  return { items: [...byId.values()], skipped };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
