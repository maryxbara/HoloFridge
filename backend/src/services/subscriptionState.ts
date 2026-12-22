/**
 * Subscription state writes shared by the store webhooks and the reconcile job.
 *
 * `subscriptions.status` alone is not the entitlement — every gate reads
 * `user_settings.plan_id` — so a store event that changes what the user may use
 * has to write there too. Runs on the service-role key, which the plan-column
 * guard trigger lets through; the same write from a client session would be
 * silently reverted.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { invalidateUserPlan, UNLIMITED_PLAN_USER_IDS, type PlanId } from '../utils/userTier.js';

export interface StoreSubscriptionRow {
  id: string;
  user_id: string;
  current_period_end: string | null;
}

/**
 * The subscriptions row a store transaction (Apple original id, Google purchase
 * token) was activated on. verifyReceipt keeps a transaction to one account,
 * but rows written before that check can share one; the most recently updated
 * row wins, so the transaction stays attributable instead of every event for
 * it being dropped.
 */
export async function findSubscriptionByStoreTransaction(storeTransactionId: string): Promise<StoreSubscriptionRow | null> {
  const { data, count, error } = await supabase
    .from('subscriptions')
    .select('id, user_id, current_period_end', { count: 'exact' })
    .eq('store_transaction_id', storeTransactionId)
    .order('updated_at', { ascending: false })
    .limit(1);
  if (error) {
    logger.error({ err: error }, 'Subscription lookup by store transaction failed');
    return null;
  }
  const row = (data?.[0] as StoreSubscriptionRow | undefined) ?? null;
  if (row && (count ?? 0) > 1) {
    logger.warn(
      { subscriptionId: row.id, matchedRows: count },
      'Store transaction is held by more than one subscription row — using the most recently updated',
    );
  }
  return row;
}

/** Drop the account to the free tier. A comp account on the unlimited allow-list is never dropped. */
export async function revokeEntitlement(userId: string, reason: string): Promise<void> {
  if (UNLIMITED_PLAN_USER_IDS.includes(userId)) {
    logger.info({ userId, reason }, 'Entitlement kept: account is on the unlimited allow-list');
    return;
  }
  const { error } = await supabase
    .from('user_settings')
    .update({ plan_id: 'free' })
    .eq('user_id', userId);
  if (error) {
    logger.error({ err: error, userId, reason }, 'Failed to revoke entitlement — user retains paid plan');
    return;
  }
  invalidateUserPlan(userId);
  logger.warn({ userId, reason }, 'Entitlement revoked: user_settings.plan_id set to free');
}

/**
 * The store says this subscription is over: the row is marked expired and the
 * account drops to free. The EXPIRED webhook and the reconcile job both end a
 * subscription through here.
 */
export async function expireSubscription(row: StoreSubscriptionRow, reason: string): Promise<void> {
  const { error } = await supabase
    .from('subscriptions')
    .update({ status: 'expired' })
    .eq('id', row.id);
  if (error) throw error;
  await revokeEntitlement(row.user_id, reason);
}

/**
 * A `past_due` subscription keeps access only while its period runs. A period
 * we do not know proves nothing either way, so it revokes nothing.
 */
export async function enforcePastDueEntitlement(
  userId: string,
  periodEnd: string | null | undefined,
  reason: string,
): Promise<void> {
  const endMs = periodEnd ? Date.parse(periodEnd) : NaN;
  if (Number.isFinite(endMs) && endMs <= Date.now()) {
    await revokeEntitlement(userId, `${reason}:past_due_period_ended`);
  }
}

/** Set the account's plan to the one the store confirmed it is paying for. */
export async function grantEntitlement(userId: string, planId: PlanId, reason: string): Promise<void> {
  const { error } = await supabase
    .from('user_settings')
    .update({ plan_id: planId })
    .eq('user_id', userId);
  if (error) {
    logger.error({ err: error, userId, planId, reason }, 'Failed to sync plan_id with the store — user_settings left as it was');
    return;
  }
  invalidateUserPlan(userId);
  logger.info({ userId, planId, reason }, 'Entitlement synced: user_settings.plan_id set from the store product');
}
