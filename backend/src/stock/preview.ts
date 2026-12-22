/**
 * Inventory preview for a meal (B4.6, B5.6): which fridge items the meal drew
 * from, how much to take off each in the item's own unit, and whether the fridge
 * has that much. Nothing is written here; the user sees the rows and taps Save.
 *
 * Unit rule (B3, "never cups or pieces to grams without a source"): a decrement
 * is only proposed when the item's unit and the meal item's input line up
 * without guessing. Otherwise the row is returned with `decrement: null` and a
 * `reason` so the sheet can show the item without a number.
 */

import { round2 } from './events.js';

export interface MealItemLike {
  inventory_item_id: string | null;
  name: string;
  grams: number;
  input_amount: number | null;
  input_unit: string;
}

export interface InventoryRowLike {
  id: string;
  user_id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  version: number | null;
}

export interface PreviewRow {
  inventory_item_id: string;
  name: string;
  current: number;
  version: number;
  decrement: number | null;
  unit: string;
  shortfall: number;
  reason?: 'unit';
}

const MASS: Record<string, number> = { g: 1, gram: 1, grams: 1, kg: 1000, г: 1, кг: 1000 };
const VOLUME: Record<string, number> = { ml: 1, l: 1000, мл: 1, л: 1000 };
const PIECE = new Set(['pcs', 'pc', 'piece', 'pieces', 'шт', 'slice', 'slices']);

/** Decrement in the inventory item's unit, or null when it cannot be derived. */
export function decrementFor(item: MealItemLike, unit: string | null): number | null {
  const u = (unit ?? 'pcs').trim().toLowerCase();
  if (u in MASS) return round2(item.grams / MASS[u]);
  if (u in VOLUME) {
    const inUnit = item.input_unit.toLowerCase();
    if (item.input_amount != null && inUnit in VOLUME) return round2((item.input_amount * VOLUME[inUnit]) / VOLUME[u]);
    return null;
  }
  if (PIECE.has(u)) {
    const inUnit = item.input_unit.toLowerCase();
    if (item.input_amount != null && PIECE.has(inUnit)) return round2(item.input_amount);
    return null;
  }
  return null;
}

export function buildPreview(mealItems: MealItemLike[], rows: InventoryRowLike[]): PreviewRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  // One meal may use the same fridge item twice; sum the decrements per item.
  const grouped = new Map<string, { row: InventoryRowLike; decrement: number | null; reasoned: boolean }>();
  for (const mi of mealItems) {
    if (!mi.inventory_item_id) continue;
    const row = byId.get(mi.inventory_item_id);
    if (!row) continue;
    const dec = decrementFor(mi, row.unit);
    const prev = grouped.get(row.id);
    if (!prev) {
      grouped.set(row.id, { row, decrement: dec, reasoned: dec == null });
    } else if (dec == null || prev.decrement == null) {
      grouped.set(row.id, { row, decrement: null, reasoned: true });
    } else {
      grouped.set(row.id, { row, decrement: round2(prev.decrement + dec), reasoned: false });
    }
  }
  return [...grouped.values()].map(({ row, decrement, reasoned }) => {
    const current = Number(row.quantity ?? 0);
    const shortfall = decrement != null && decrement > current ? round2(decrement - current) : 0;
    const out: PreviewRow = {
      inventory_item_id: row.id,
      name: row.name,
      current,
      version: Number(row.version ?? 0),
      decrement,
      unit: row.unit ?? 'pcs',
      shortfall,
    };
    if (reasoned) out.reason = 'unit';
    return out;
  });
}
