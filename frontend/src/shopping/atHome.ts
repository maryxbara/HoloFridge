/**
 * "Already at home" for a shopping-list line: the fridge holds a usable row
 * of the same product. Shared by the Shopping list (the "At home" pill) and
 * the Home header Holo, so both say the same thing about the same line.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { matchesAcrossLanguages } from '@/hooks/useProductTranslation';

/** Both spellings reach the database, so a piece is a piece under either. */
const PIECE_UNITS = new Set(['pieces', 'pcs']);

export const checkInventoryDuplicate = (
  itemName: string,
  inventoryItems: InventoryItem[]
): { hasDuplicate: boolean; existingQty?: number; existingUnit?: string; existingLocation?: string } => {
  if (!itemName || !inventoryItems.length) return { hasDuplicate: false };
  const normalizedName = itemName.toLowerCase().trim();
  const now = new Date();
  // A row keeps the wording of whatever language the app was in when it was
  // created, so the fridge and the list routinely disagree on the name of the
  // same product ("Bananas" against "Банани"). The canonical product key
  // bridges that, the way the rest of the screen already matches names.
  //
  // Unusable rows drop out before a winner is picked: choosing the first hit
  // and only then testing it let an almost-empty duplicate mask a well-stocked
  // one, since rows arrive ordered by use-first score rather than quantity.
  const candidates = inventoryItems.filter((inv) => {
    if (inv.quantity <= 0) return false;
    const lowThreshold = PIECE_UNITS.has(inv.unit) ? 1 : 0.2;
    if (inv.quantity <= lowThreshold) return false;
    if (inv.expiration_date && new Date(inv.expiration_date) < now) return false;
    const invName = (inv.name || '').toLowerCase().trim();
    return invName === normalizedName ||
           invName.includes(normalizedName) ||
           normalizedName.includes(invName) ||
           matchesAcrossLanguages(itemName, inv.name);
  });
  if (!candidates.length) return { hasDuplicate: false };
  const match = candidates.reduce((best, inv) => (inv.quantity > best.quantity ? inv : best));
  return {
    hasDuplicate: true,
    existingQty: match.quantity,
    existingUnit: match.unit,
    existingLocation: match.location,
  };
};
