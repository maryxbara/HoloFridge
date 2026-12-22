/**
 * Family Shopping Service
 *
 * Deleting another member's shopping list item follows the same Family Plan
 * permission as deleting their product: the actor must be the group owner, or
 * the owner must have enabled `members_can_delete_products` on the shared group
 * (see `familyInventoryService.canModifyOthersProduct`).
 *
 * Mutations run with the Supabase service role because `shopping_list_items`
 * RLS only lets a user delete rows on their own list, so this service is the
 * authoritative enforcement point for shared shopping-list deletions. The owner
 * is notified in their own language, as they are for a deleted product.
 */

import { supabase } from '../config/supabase.js';
import { canModifyOthersProduct, resolveUserName } from './familyInventoryService.js';
import { sendFamilyShoppingDeletionNotification } from './notificationService.js';

export interface FamilyShoppingDeleteResult {
  deletedIds: string[];
  deniedIds: string[];
  notFoundIds: string[];
}

/**
 * Everything needed to put a removed row back on its owner's list. Kept on the
 * notification the owner receives, so the deleted items travel with the message
 * that tells them about the deletion.
 */
export interface RestorableShoppingItem {
  shopping_list_id: string;
  name: string;
  quantity: number;
  unit: string;
  aisle_category: string;
  is_checked: boolean;
  source: string | null;
  emoji: string | null;
  original_quantity: number | null;
  original_unit: string | null;
  recipe_id: string | null;
  recipe_name: string | null;
}

const ITEM_COLUMNS =
  'id, shopping_list_id, name, quantity, unit, aisle_category, is_checked, source, emoji, ' +
  'original_quantity, original_unit, recipe_id, recipe_name';

function toRestorable(item: any): RestorableShoppingItem {
  return {
    shopping_list_id: item.shopping_list_id,
    name: item.name,
    quantity: item.quantity ?? 1,
    unit: item.unit ?? 'pcs',
    aisle_category: item.aisle_category ?? 'other',
    is_checked: item.is_checked ?? false,
    source: item.source ?? null,
    emoji: item.emoji ?? null,
    original_quantity: item.original_quantity ?? null,
    original_unit: item.original_unit ?? null,
    recipe_id: item.recipe_id ?? null,
    recipe_name: item.recipe_name ?? null,
  };
}

/**
 * Delete one or more family members' shopping list items on behalf of
 * `actorId`, checking the permission per item.
 */
export async function deleteFamilyShoppingItems(
  actorId: string,
  ids: string[],
): Promise<FamilyShoppingDeleteResult> {
  const result: FamilyShoppingDeleteResult = { deletedIds: [], deniedIds: [], notFoundIds: [] };

  const validIds = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))];
  if (validIds.length === 0) return result;

  // An item is owned by whoever owns the list it sits on. Reading ownership from
  // the parent list rather than a column on the item keeps this working on
  // databases where the denormalised `shopping_list_items.user_id` was never
  // added — selecting a missing column fails the whole query, which would report
  // every id as "not found" and silently delete nothing.
  const { data: items, error: itemsError } = await supabase
    .from('shopping_list_items')
    .select(ITEM_COLUMNS)
    .in('id', validIds);

  // Never let a failed lookup masquerade as "these items are already gone":
  // the caller removes them from its list when it hears that.
  if (itemsError) throw itemsError;

  const itemMap = new Map((items || []).map((it: any) => [it.id, it]));

  const listIdsToResolve = [
    ...new Set((items || []).map((it: any) => it.shopping_list_id).filter(Boolean)),
  ];
  const listOwners = new Map<string, string>();
  if (listIdsToResolve.length > 0) {
    const { data: lists } = await supabase
      .from('shopping_lists')
      .select('id, user_id')
      .in('id', listIdsToResolve);
    for (const list of lists || []) {
      listOwners.set(list.id, list.user_id);
    }
  }

  // Collect what was removed from each owner so they get a single notification
  // listing every item, instead of one per row. The rows themselves ride along
  // so the owner can put them back from that same notification.
  const deletedByOwner = new Map<
    string,
    { names: string[]; itemIds: string[]; items: RestorableShoppingItem[] }
  >();

  for (const id of validIds) {
    const item = itemMap.get(id);
    if (!item) {
      result.notFoundIds.push(id);
      continue;
    }

    const ownerId: string | null = listOwners.get(item.shopping_list_id) || null;
    if (!ownerId) {
      result.deniedIds.push(id);
      continue;
    }

    const allowed = await canModifyOthersProduct(actorId, ownerId);
    if (!allowed) {
      result.deniedIds.push(id);
      continue;
    }

    const { data: deletedRows, error } = await supabase
      .from('shopping_list_items')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) {
      result.deniedIds.push(id);
      continue;
    }
    // A delete that matched nothing leaves the row on the member's list, so it
    // must not be reported as removed.
    if (!deletedRows || deletedRows.length === 0) {
      result.notFoundIds.push(id);
      continue;
    }

    result.deletedIds.push(id);

    // Only tell the owner when it was someone else who removed their item.
    if (ownerId !== actorId) {
      const entry = deletedByOwner.get(ownerId) || { names: [], itemIds: [], items: [] };
      entry.names.push(item.name);
      entry.itemIds.push(id);
      entry.items.push(toRestorable(item));
      deletedByOwner.set(ownerId, entry);
    }
  }

  if (deletedByOwner.size > 0) {
    const actorName = await resolveUserName(actorId);
    for (const [ownerId, entry] of deletedByOwner) {
      try {
        await sendFamilyShoppingDeletionNotification(
          ownerId,
          actorName,
          entry.names,
          { itemIds: entry.itemIds, restorableItems: entry.items },
        );
      } catch (err) {
        // A lost notification must not turn a completed delete into a failure.
        console.error('[FamilyShoppingService] deletion notification failed:', err);
      }
    }
  }

  return result;
}

/**
 * Put back the items listed on a `family_shopping_deleted` notification.
 *
 * Only the member the notification belongs to may restore, and only once — the
 * notification is stamped afterwards so a second tap cannot duplicate the rows.
 * Items go back on their original list when the member still owns it, otherwise
 * on their most recent one.
 */
export async function restoreFamilyShoppingItems(
  ownerId: string,
  notificationId: string,
): Promise<{ restoredCount: number; alreadyRestored: boolean; notFound: boolean }> {
  const { data: notification } = await supabase
    .from('notifications')
    .select('id, user_id, type, data')
    .eq('id', notificationId)
    .eq('user_id', ownerId)
    .maybeSingle();

  if (!notification || notification.type !== 'family_shopping_deleted') {
    return { restoredCount: 0, alreadyRestored: false, notFound: true };
  }

  const data = (notification.data || {}) as Record<string, unknown>;
  if (data.restored === true) {
    return { restoredCount: 0, alreadyRestored: true, notFound: false };
  }

  const items = Array.isArray(data.restorableItems)
    ? (data.restorableItems as RestorableShoppingItem[])
    : [];
  if (items.length === 0) {
    return { restoredCount: 0, alreadyRestored: false, notFound: true };
  }

  const { data: ownLists } = await supabase
    .from('shopping_lists')
    .select('id')
    .eq('user_id', ownerId)
    .order('created_at', { ascending: false });

  const ownListIds = new Set((ownLists || []).map((l: any) => l.id));
  let fallbackListId = (ownLists || [])[0]?.id as string | undefined;

  if (!fallbackListId) {
    const { data: created } = await supabase
      .from('shopping_lists')
      .insert({ user_id: ownerId, name: 'Shopping List' })
      .select('id')
      .single();
    fallbackListId = created?.id;
  }
  if (!fallbackListId) return { restoredCount: 0, alreadyRestored: false, notFound: true };

  const rows = items.map((item) => ({
    shopping_list_id: ownListIds.has(item.shopping_list_id)
      ? item.shopping_list_id
      : fallbackListId,
    name: item.name,
    quantity: item.quantity ?? 1,
    unit: item.unit ?? 'pcs',
    aisle_category: item.aisle_category ?? 'other',
    is_checked: item.is_checked ?? false,
    source: item.source ?? null,
    emoji: item.emoji ?? null,
    original_quantity: item.original_quantity ?? null,
    original_unit: item.original_unit ?? null,
    recipe_id: item.recipe_id ?? null,
    recipe_name: item.recipe_name ?? null,
  }));

  const { data: inserted, error: insertError } = await supabase
    .from('shopping_list_items')
    .insert(rows)
    .select('id');
  if (insertError) throw insertError;

  await supabase
    .from('notifications')
    .update({ data: { ...data, restored: true }, read: true })
    .eq('id', notificationId)
    .eq('user_id', ownerId);

  return { restoredCount: inserted?.length || 0, alreadyRestored: false, notFound: false };
}
