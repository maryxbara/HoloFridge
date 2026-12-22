/**
 * Family Inventory Service
 *
 * Enforces the Family Plan "shared product deletion" permission and keeps the
 * product owner informed. A family member may delete (or fully consume via a
 * recipe) another member's product only when they are the group owner, or when
 * the group owner has enabled `members_can_delete_products` on the shared group.
 *
 * All mutations run with the Supabase service role, so this service is the
 * single authoritative enforcement point for shared-inventory deletions —
 * the frontend UI mirrors the same rule for UX only.
 */

import { supabase } from '../config/supabase.js';
import { sendFamilyDeletionNotification } from './notificationService.js';

export interface FamilyDeleteResult {
  deletedIds: string[];
  deniedIds: string[];
  notFoundIds: string[];
}

const UPDATABLE_FIELDS = ['quantity', 'category', 'location', 'is_open', 'expiration_date'] as const;

/**
 * Resolve a friendly display name for the member performing the action.
 * Exported so a shared shopping-list deletion names them the same way.
 */
export async function resolveUserName(userId: string): Promise<string> {
  const { data } = await supabase
    .from('users')
    .select('full_name, username, email')
    .eq('id', userId)
    .maybeSingle();

  return (
    data?.full_name ||
    data?.username ||
    data?.email?.split('@')[0] ||
    'A family member'
  );
}

/**
 * Determine whether `actorId` may delete / modify a product owned by `ownerId`.
 * Always allowed for the actor's own products. For another member's product the
 * two users must share an accepted family group in which the actor is either the
 * group owner or the group permits member deletions.
 *
 * Exported so shared shopping-list deletions decide with the same rule instead
 * of a second copy of it.
 */
export async function canModifyOthersProduct(actorId: string, ownerId: string): Promise<boolean> {
  if (actorId === ownerId) return true;

  const [{ data: actorGroups }, { data: ownerGroups }] = await Promise.all([
    supabase
      .from('family_members')
      .select('family_group_id, role')
      .eq('user_id', actorId)
      .eq('status', 'accepted'),
    supabase
      .from('family_members')
      .select('family_group_id')
      .eq('user_id', ownerId)
      .eq('status', 'accepted'),
  ]);

  const ownerGroupIds = new Set((ownerGroups || []).map((g: any) => g.family_group_id));
  const sharedGroups = (actorGroups || []).filter((g: any) => ownerGroupIds.has(g.family_group_id));
  if (sharedGroups.length === 0) return false;

  const groupIds = sharedGroups.map((g: any) => g.family_group_id);
  const { data: groups } = await supabase
    .from('family_groups')
    .select('id, created_by, members_can_delete_products')
    .in('id', groupIds);

  for (const g of groups || []) {
    const membership = sharedGroups.find((s: any) => s.family_group_id === g.id);
    const actorIsOwner = g.created_by === actorId || membership?.role === 'owner';
    if (actorIsOwner || g.members_can_delete_products === true) {
      return true;
    }
  }

  return false;
}

/**
 * Delete one or more shared inventory items on behalf of `actorId`, enforcing
 * the family deletion permission per item and notifying each affected owner.
 *
 * `usedForRecipe` only changes what the owner is told: their product went into
 * a meal, it was not thrown away. The removal itself is identical.
 */
export async function deleteFamilyInventoryItems(
  actorId: string,
  ids: string[],
  options: { usedForRecipe?: boolean } = {},
): Promise<FamilyDeleteResult> {
  const result: FamilyDeleteResult = { deletedIds: [], deniedIds: [], notFoundIds: [] };

  const validIds = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))];
  if (validIds.length === 0) return result;

  const { data: items } = await supabase
    .from('inventory_items')
    .select(
      'id, user_id, name, category, location, quantity, unit, is_open, expiration_date, ' +
        'price_per_unit, emoji, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g, nutrition_source',
    )
    .in('id', validIds);

  const itemMap = new Map((items || []).map((it: any) => [it.id, it]));

  // Collect the products removed from each owner so we can send a single,
  // consolidated notification per owner instead of one per deleted item.
  const deletedByOwner = new Map<string, { names: string[]; itemIds: string[] }>();
  // Snapshot rows for each affected owner's "recently deleted", so they can
  // restore a product another member removed from their shared inventory.
  const recentlyDeletedRows: Record<string, unknown>[] = [];

  for (const id of validIds) {
    const item = itemMap.get(id);
    if (!item) {
      result.notFoundIds.push(id);
      continue;
    }

    const allowed = await canModifyOthersProduct(actorId, item.user_id);
    if (!allowed) {
      result.deniedIds.push(id);
      continue;
    }

    const { error } = await supabase.from('inventory_items').delete().eq('id', id);
    if (error) {
      result.deniedIds.push(id);
      continue;
    }

    result.deletedIds.push(id);

    // Track for the owner only when someone else removed their product.
    if (item.user_id !== actorId) {
      const entry = deletedByOwner.get(item.user_id) || { names: [], itemIds: [] };
      entry.names.push(item.name);
      entry.itemIds.push(id);
      deletedByOwner.set(item.user_id, entry);

      recentlyDeletedRows.push({
        original_id: item.id,
        user_id: item.user_id,
        name: item.name,
        category: item.category,
        location: item.location,
        quantity: item.quantity ?? 0,
        unit: item.unit ?? 'pcs',
        is_open: item.is_open ?? false,
        expiration_date: item.expiration_date ?? null,
        price_per_unit: item.price_per_unit ?? null,
        emoji: item.emoji ?? null,
        calories_per_100g: item.calories_per_100g ?? null,
        protein_per_100g: item.protein_per_100g ?? null,
        fat_per_100g: item.fat_per_100g ?? null,
        carbs_per_100g: item.carbs_per_100g ?? null,
        nutrition_source: item.nutrition_source ?? null,
      });
    }
  }

  // Add the removed products to each owner's recently deleted (service role,
  // so it bypasses RLS and writes on the owner's behalf).
  if (recentlyDeletedRows.length > 0) {
    const { error: trackErr } = await supabase
      .from('deleted_inventory_items')
      .insert(recentlyDeletedRows);
    if (trackErr) {
      console.error('[FamilyInventoryService] recently-deleted tracking failed:', trackErr);
    }
  }

  // One notification per affected owner, listing every product that was removed.
  if (deletedByOwner.size > 0) {
    const actorName = await resolveUserName(actorId);
    for (const [ownerId, entry] of deletedByOwner) {
      try {
        await sendFamilyDeletionNotification(
          ownerId,
          actorName,
          entry.names,
          { itemIds: entry.itemIds },
          options.usedForRecipe === true,
        );
      } catch (err) {
        console.error('[FamilyInventoryService] deletion notification failed:', err);
      }
    }
  }

  return result;
}

/**
 * Update a shared inventory item (e.g. reduce quantity after cooking) on behalf
 * of `actorId`, enforcing the same permission. Returns `null` when not allowed
 * or the item does not exist.
 */
export async function updateFamilyInventoryItem(
  actorId: string,
  id: string,
  updates: Record<string, unknown>,
): Promise<{ ok: true; data: any } | { ok: false; reason: 'not_found' | 'forbidden' }> {
  const { data: item } = await supabase
    .from('inventory_items')
    .select('id, user_id')
    .eq('id', id)
    .maybeSingle();

  if (!item) return { ok: false, reason: 'not_found' };

  const allowed = await canModifyOthersProduct(actorId, item.user_id);
  if (!allowed) return { ok: false, reason: 'forbidden' };

  const safeUpdates: Record<string, unknown> = {};
  for (const field of UPDATABLE_FIELDS) {
    if (updates[field] !== undefined) safeUpdates[field] = updates[field];
  }

  if (Object.keys(safeUpdates).length === 0) {
    return { ok: true, data: item };
  }

  const { data, error } = await supabase
    .from('inventory_items')
    .update(safeUpdates)
    .eq('id', id)
    .select()
    .single();

  if (error) return { ok: false, reason: 'not_found' };
  return { ok: true, data };
}
