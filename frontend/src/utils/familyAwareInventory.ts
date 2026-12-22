/**
 * Family-aware inventory reads.
 *
 * When the Family toggle is on, a product owned by another member of the group
 * counts as being in the kitchen. Anything that answers "what do we have?" must
 * therefore read own items *and* the group's shared items — otherwise a recipe
 * can show an ingredient as available while the picker behind it looks empty.
 *
 * This is read scope only. Shared rows keep the `family_` id prefix so the
 * ownership rules in `productPermissions` still apply to any write, and no
 * fetching happens here: the caller passes `useFamilyStore.familyItems`, which
 * `fetchFamilyInventory()` already keeps fresh.
 */
import { normalizeIngredientText } from '@/utils/ingredientSearchText';
import { toSharedProductId } from '@/utils/productPermissions';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { FamilyInventoryItem } from '@/store/useFamilyStore';

/** An inventory row that may belong to another member, with attribution kept. */
export type FamilyAwareInventoryItem = InventoryItem & {
  family_member_name?: string;
  family_member_avatar?: string | null;
  family_group_id?: string;
};

/**
 * Present a shared product in the same shape as the user's own products.
 *
 * The row is spread rather than field-mapped: `fetchFamilyInventory` selects
 * every `inventory_items` column, and the ones this type doesn't name — emoji,
 * unit_size, the per-100g nutrition facts — are what the cook flow logs as the
 * meal's nutrition. Dropping them here would silently zero out a meal cooked
 * from a member's product.
 */
export function toFamilyAwareInventoryItem(
  item: FamilyInventoryItem,
): FamilyAwareInventoryItem {
  return {
    ...(item as unknown as InventoryItem),
    id: toSharedProductId(item.id),
    location: item.location as InventoryItem['location'],
    family_member_name: item.member_name,
    family_member_avatar: item.member_avatar,
    family_group_id: item.family_group_id,
  };
}

/**
 * Own items plus the group's shared items, or just own items when family mode
 * is off or the user has no group. The own array is returned untouched in that
 * case, so a solo user pays nothing for the family-aware path.
 */
export function mergeFamilyAwareInventory(
  ownItems: InventoryItem[],
  familyItems: FamilyInventoryItem[] | null | undefined,
  showFamilyItems: boolean,
): FamilyAwareInventoryItem[] {
  if (!showFamilyItems || !familyItems || familyItems.length === 0) return ownItems;
  return [...ownItems, ...familyItems.map(toFamilyAwareInventoryItem)];
}

/**
 * Narrow inventory candidates by a search query, matching the product name as
 * stored and as translated for the current language (a product added in one
 * language must still be findable when the app runs in another).
 *
 * Both sides go through `normalizeIngredientText`, so diacritics fold: a
 * Lithuanian typing "bulves" reaches "Bulvės" and a Pole typing "losos"
 * reaches "Łosoś" without switching keyboard layouts. Cyrillic folds the same
 * way NFD folds it — "ї" meets "і" and "й" meets "и" — because the stored name
 * and the query pass through the identical function.
 */
export function filterInventoryCandidates<T extends { name: string }>(
  items: T[],
  query: string,
  translateName: (name: string) => string,
): T[] {
  const needle = normalizeIngredientText(query);
  if (!needle) return items;
  return items.filter(
    (item) =>
      normalizeIngredientText(translateName(item.name)).includes(needle) ||
      normalizeIngredientText(item.name).includes(needle),
  );
}
