/**
 * Product delete permissions — single source of truth.
 *
 * Every place in the app that offers product deletion must gate on
 * `canDeleteProduct` so the rule behaves identically everywhere:
 *
 *   a) A user can always delete a product they added themselves.
 *   b) When the group's "Allow members to delete shared products" is ON, any
 *      member may delete any shared product.
 *   c) When it is OFF, members may delete only their own products; the group
 *      owner may delete any.
 *
 * The backend (`familyInventoryService.canModifyOthersProduct`) enforces the
 * same rule with the service role and is authoritative. This module exists so
 * the UI agrees with it — never to be the only line of defence. When the group
 * row is not available locally the decision is deliberately deferred to the
 * backend rather than guessed at, so a stale or unreadable group can never
 * block a delete the server would have allowed.
 */

/** Prefix given to another member's product so the UI can tell it apart. */
const SHARED_ID_PREFIX = 'family_';

/** True when this id refers to another family member's shared product. */
export function isSharedProductId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith(SHARED_ID_PREFIX);
}

/** Strip the UI prefix to get the real `inventory_items.id`. */
export function toRealProductId(id: string): string {
  return isSharedProductId(id) ? id.slice(SHARED_ID_PREFIX.length) : id;
}

/** Tag another member's `inventory_items.id` as shared, for the UI. */
export function toSharedProductId(realId: string): string {
  return isSharedProductId(realId) ? realId : `${SHARED_ID_PREFIX}${realId}`;
}

/** The minimum a product must expose for a permission decision. */
export interface DeletableProduct {
  id: string;
  /** Owner of the product — `inventory_items.user_id`. */
  user_id?: string | null;
  /** Group the product is shared through, when it is a shared product. */
  family_group_id?: string | null;
}

/** The minimum a group must expose for a permission decision. */
export interface DeletePermissionGroup {
  id: string;
  created_by: string;
  members_can_delete_products?: boolean;
}

export type DeleteDenyReason = 'members_not_allowed';

export interface DeletePermission {
  allowed: boolean;
  /** Only set when `allowed` is false, to pick the message to show. */
  reason?: DeleteDenyReason;
}

const ALLOWED: DeletePermission = { allowed: true };

/**
 * Decide whether `userId` may delete `product`.
 *
 * `groups` is the caller's family groups (`useFamilyStore.myGroups`).
 */
export function canDeleteProduct(
  product: DeletableProduct | null | undefined,
  userId: string | null | undefined,
  groups: DeletePermissionGroup[] | null | undefined,
): DeletePermission {
  if (!product) return ALLOWED;

  // Own products are always deletable (rule a). Anything without the shared
  // prefix was read with the user's own token under owner-scoped RLS, so it
  // belongs to them by construction; the explicit owner comparison covers
  // shared products the user happens to have added.
  if (!isSharedProductId(product.id)) return ALLOWED;
  if (userId && product.user_id && product.user_id === userId) return ALLOWED;

  // Without an identity or a readable group row there is nothing to decide on.
  // Let the attempt reach the backend, which re-checks and is authoritative.
  if (!userId) return ALLOWED;
  const group = (groups || []).find((g) => g.id === product.family_group_id);
  if (!group) return ALLOWED;

  if (group.created_by === userId) return ALLOWED; // group owner (rule c)
  if (group.members_can_delete_products === true) return ALLOWED; // rule b

  return { allowed: false, reason: 'members_not_allowed' };
}

/**
 * Decide for a batch. Denied products are returned so the caller can report
 * exactly what was blocked instead of failing the whole selection silently.
 */
export function partitionDeletableProducts<T extends DeletableProduct>(
  products: T[],
  userId: string | null | undefined,
  groups: DeletePermissionGroup[] | null | undefined,
): { allowed: T[]; denied: T[] } {
  const allowed: T[] = [];
  const denied: T[] = [];
  for (const product of products) {
    if (canDeleteProduct(product, userId, groups).allowed) allowed.push(product);
    else denied.push(product);
  }
  return { allowed, denied };
}
