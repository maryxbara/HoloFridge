/**
 * Rescue mission (Phase 1): what ends within two days, soonest first, one card
 * at a time. Rules only: no server, no AI, every plan.
 *
 * "Worth" is the user's own price × quantity, the same figure Item Detail
 * shows. An item without a price has no worth: never estimated.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import type { ForYouItem } from '@/recipes/rotation';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { isSameOrVariantProduct } from '@/utils/productDetection';
import { isSharedProductId } from '@/utils/productPermissions';

/** Today, tomorrow and the day after: the three labels the card can say. */
export const RESCUE_DAYS = 2;

export type RescueOutcome = 'rescued_cooked' | 'rescued_frozen' | 'used' | 'wasted';

/** Whole local days from today to the date, negative when past; null without a usable date. */
export function daysLeft(date: string | null | undefined, now: Date = new Date()): number | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  const day = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
  if (Number.isNaN(day.getTime())) return null;
  day.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((day.getTime() - today.getTime()) / 86_400_000);
}

/**
 * The mission: own items ending today, tomorrow or the day after, soonest
 * first. Past dates have their own review card; the freezer is already the
 * rescue.
 */
export function rescueItems(items: readonly InventoryItem[], now: Date = new Date()): InventoryItem[] {
  const rows: { item: InventoryItem; days: number }[] = [];
  for (const item of items) {
    if (item.location === 'freezer' || isSharedProductId(item.id) || !(Number(item.quantity) > 0)) continue;
    const days = daysLeft(item.expiration_date, now);
    if (days === null || days < 0 || days > RESCUE_DAYS) continue;
    rows.push({ item, days });
  }
  return rows.sort((a, b) => a.days - b.days || a.item.name.localeCompare(b.item.name)).map((r) => r.item);
}

/** price_per_unit × quantity, two decimals; null when the item has no price. */
export function itemWorth(item: Pick<InventoryItem, 'price_per_unit' | 'quantity'>): number | null {
  const price = Number(item.price_per_unit);
  const quantity = Number(item.quantity);
  if (!(price > 0) || !(quantity > 0)) return null;
  return Math.round(price * quantity * 100) / 100;
}

/**
 * One recipe from the fridge-ranked library already on the device that uses
 * this product and that the fridge mostly covers, fewest things to buy first.
 * Null when none does, and the card shows no idea line.
 */
export function rescueIdea(item: Pick<InventoryItem, 'name'>, recipes: readonly ForYouItem[]): ForYouItem | null {
  const uses = (r: ForYouItem) =>
    (r.ingredient_names ?? []).some((raw) => {
      const name = cleanIngredientName(raw);
      return !!name && isSameOrVariantProduct(item.name, name);
    });
  let best: ForYouItem | null = null;
  for (const r of recipes) {
    if (!(r.total > 0) || r.matched / r.total < 0.5 || !uses(r)) continue;
    if (!best || r.missing.length < best.missing.length) best = r;
  }
  return best;
}
