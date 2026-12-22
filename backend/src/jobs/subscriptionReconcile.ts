/**
 * Stale subscription reconcile.
 *
 * A row still `active` or `past_due` a day after its period ended means the
 * store's renewal or expiry never reached us — a webhook that was lost, or one
 * we could not attribute to a row. Once a day, up to RECONCILE_BATCH_LIMIT such
 * rows are checked against the store itself and brought in line with its
 * answer: renewed rows get the new period (and the plan of the product being
 * billed), ended ones are expired and the account drops to free.
 *
 * Report-only unless RECONCILE_APPLY=true. Every decision is logged either way,
 * so a report-only run is the dry run of the next applying one.
 */

import { supabase } from '../config/supabase.js';
import { acquireLock } from '../config/redis.js';
import {
  APPLE_SUBSCRIPTION_STATUS,
  getAppleSubscriptionStatus,
  type AppleSubscriptionStatusResult,
} from '../services/appleAppStoreApi.js';
import { getSubscriptionV2, type GoogleSubscriptionV2Result } from '../services/googlePlayApi.js';
import { enforcePastDueEntitlement, expireSubscription, grantEntitlement } from '../services/subscriptionState.js';
import { logger } from '../utils/logger.js';
import { parseStoreProductId } from '../utils/storeProducts.js';
import { UNLIMITED_PLAN_USER_IDS } from '../utils/userTier.js';

export const RECONCILE_BATCH_LIMIT = 50;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface StaleRow {
  id: string;
  user_id: string;
  status: string;
  plan_id: string;
  current_period_end: string;
  store_product_id: string | null;
  store_transaction_id: string | null;
}

export type ReconcileAction = 'renew' | 'past_due' | 'cancelled_in_period' | 'expire' | 'skip';

export interface ReconcileDecision {
  subscriptionId: string;
  userId: string;
  store: 'apple' | 'google' | 'unknown';
  storeState: string | null;
  action: ReconcileAction;
  /** True when this decision drops the account to free. */
  downgradesToFree: boolean;
  reason: string;
  periodEnd?: string | null;
  planId?: string;
  applied: boolean;
}

interface Plan {
  action: ReconcileAction;
  storeState: string | null;
  reason: string;
  downgradesToFree: boolean;
  periodEnd?: string | null;
  planId?: string;
  write?: () => Promise<void>;
}

const APPLE_STATUS_NAMES: Record<number, string> = {
  [APPLE_SUBSCRIPTION_STATUS.ACTIVE]: 'active',
  [APPLE_SUBSCRIPTION_STATUS.EXPIRED]: 'expired',
  [APPLE_SUBSCRIPTION_STATUS.BILLING_RETRY]: 'billing_retry',
  [APPLE_SUBSCRIPTION_STATUS.BILLING_GRACE_PERIOD]: 'billing_grace_period',
  [APPLE_SUBSCRIPTION_STATUS.REVOKED]: 'revoked',
};

/**
 * Which store a row's transaction belongs to. Apple's original transaction ids
 * are numeric; a StoreKit JWS is what the unverified activation path stores,
 * and neither store can look that up.
 */
function storeOf(storeTransactionId: string | null): ReconcileDecision['store'] {
  if (!storeTransactionId) return 'unknown';
  if (/^\d+$/.test(storeTransactionId)) return 'apple';
  if (storeTransactionId.startsWith('eyJ') && storeTransactionId.split('.').length === 3) return 'unknown';
  return 'google';
}

const iso = (ms: number) => new Date(ms).toISOString();

function skip(storeState: string | null, reason: string): Plan {
  return { action: 'skip', storeState, reason, downgradesToFree: false };
}

function expire(row: StaleRow, storeState: string | null, reason: string): Plan {
  return {
    action: 'expire',
    storeState,
    reason,
    downgradesToFree: true,
    write: () => expireSubscription(row, `reconcile:${reason}`),
  };
}

function renew(row: StaleRow, storeState: string, productId: string | undefined, expiryMs: number | undefined): Plan {
  const product = parseStoreProductId(productId);
  if (!product || !expiryMs) {
    return skip(storeState, `store says active, but product ${productId ?? 'none'} maps to no plan or has no expiry — no change`);
  }
  const periodEnd = iso(expiryMs);
  return {
    action: 'renew',
    storeState,
    reason: 'store says active',
    downgradesToFree: false,
    periodEnd,
    planId: product.planId,
    write: async () => {
      const { error } = await supabase
        .from('subscriptions')
        .update({
          status: 'active',
          plan_id: product.planId,
          billing_interval: product.billingInterval,
          store_product_id: productId,
          current_period_end: periodEnd,
        })
        .eq('id', row.id);
      if (error) throw error;
      await grantEntitlement(row.user_id, product.planId, 'reconcile:store_active');
    },
  };
}

function pastDue(row: StaleRow, storeState: string, graceEndMs: number | undefined, now: Date): Plan {
  const periodEnd = graceEndMs ? iso(graceEndMs) : row.current_period_end;
  return {
    action: 'past_due',
    storeState,
    reason: graceEndMs ? 'store says renewal unpaid, in grace period' : 'store says renewal unpaid, no grace period',
    downgradesToFree: Date.parse(periodEnd) <= now.getTime(),
    periodEnd,
    write: async () => {
      const { error } = await supabase
        .from('subscriptions')
        .update({ status: 'past_due', ...(graceEndMs ? { current_period_end: periodEnd } : {}) })
        .eq('id', row.id);
      if (error) throw error;
      await enforcePastDueEntitlement(row.user_id, periodEnd, `reconcile:${storeState}`);
    },
  };
}

function decideApple(row: StaleRow, answer: AppleSubscriptionStatusResult, now: Date): Plan {
  if (!answer.ok) {
    return answer.notFound
      ? expire(row, 'not_found', 'Apple has no such subscription')
      : skip(null, `Apple status unavailable (${answer.error ?? 'unknown error'}) — retried next run`);
  }
  const state = APPLE_STATUS_NAMES[answer.status ?? -1] ?? `status_${answer.status}`;
  switch (answer.status) {
    case APPLE_SUBSCRIPTION_STATUS.ACTIVE:
      return renew(row, state, answer.productId, answer.expiryMs);
    case APPLE_SUBSCRIPTION_STATUS.BILLING_GRACE_PERIOD:
      return pastDue(row, state, answer.gracePeriodExpiresMs, now);
    case APPLE_SUBSCRIPTION_STATUS.BILLING_RETRY:
      return pastDue(row, state, undefined, now);
    case APPLE_SUBSCRIPTION_STATUS.EXPIRED:
    case APPLE_SUBSCRIPTION_STATUS.REVOKED:
      return expire(row, state, `Apple says ${state}`);
    default:
      return skip(state, 'Apple status not recognised — no change');
  }
}

function decideGoogle(row: StaleRow, answer: GoogleSubscriptionV2Result, now: Date): Plan {
  if (!answer.ok) {
    return answer.notFound
      ? expire(row, 'not_found', 'Google has no such purchase token')
      : skip(null, `Google state unavailable (${answer.error ?? 'unknown error'}) — retried next run`);
  }
  const state = answer.state ?? 'unknown';
  switch (answer.state) {
    case 'SUBSCRIPTION_STATE_ACTIVE':
      return renew(row, state, answer.productId, answer.expiryMs);
    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD':
      return pastDue(row, state, answer.expiryMs, now);
    case 'SUBSCRIPTION_STATE_ON_HOLD':
    case 'SUBSCRIPTION_STATE_PAUSED':
      return pastDue(row, state, undefined, now);
    case 'SUBSCRIPTION_STATE_CANCELED':
      if (answer.expiryMs && answer.expiryMs > now.getTime()) {
        const periodEnd = iso(answer.expiryMs);
        return {
          action: 'cancelled_in_period',
          storeState: state,
          reason: 'auto-renew off, paid period still running',
          downgradesToFree: false,
          periodEnd,
          write: async () => {
            const { error } = await supabase
              .from('subscriptions')
              .update({ status: 'cancelled', current_period_end: periodEnd })
              .eq('id', row.id);
            if (error) throw error;
          },
        };
      }
      return expire(row, state, 'Google says cancelled and the period has ended');
    case 'SUBSCRIPTION_STATE_EXPIRED':
      return expire(row, state, 'Google says expired');
    default:
      return skip(state, 'Google state not recognised — no change');
  }
}

export async function runSubscriptionReconcile(
  { apply, now = new Date() }: { apply: boolean; now?: Date },
): Promise<ReconcileDecision[]> {
  const cutoff = new Date(now.getTime() - STALE_AFTER_MS).toISOString();
  const { data, error } = await supabase
    .from('subscriptions')
    .select('id, user_id, status, plan_id, current_period_end, store_product_id, store_transaction_id')
    .in('status', ['active', 'past_due'])
    .lt('current_period_end', cutoff)
    .order('current_period_end', { ascending: true })
    .limit(RECONCILE_BATCH_LIMIT);
  if (error) {
    logger.error({ err: error }, 'Subscription reconcile: could not read stale rows');
    return [];
  }

  // Several rows can hold one store transaction; the store is asked once per run.
  const appleAnswers = new Map<string, Promise<AppleSubscriptionStatusResult>>();
  const googleAnswers = new Map<string, Promise<GoogleSubscriptionV2Result>>();

  const decisions: ReconcileDecision[] = [];
  for (const row of (data ?? []) as StaleRow[]) {
    const store = storeOf(row.store_transaction_id);
    let plan: Plan;
    if (UNLIMITED_PLAN_USER_IDS.includes(row.user_id)) {
      plan = skip(null, 'account is on the unlimited allow-list — never downgraded');
    } else if (store === 'apple') {
      const tx = row.store_transaction_id!;
      if (!appleAnswers.has(tx)) appleAnswers.set(tx, getAppleSubscriptionStatus(tx));
      plan = decideApple(row, await appleAnswers.get(tx)!, now);
    } else if (store === 'google') {
      const token = row.store_transaction_id!;
      if (!googleAnswers.has(token)) googleAnswers.set(token, getSubscriptionV2(token));
      plan = decideGoogle(row, await googleAnswers.get(token)!, now);
    } else {
      plan = skip(null, 'no store transaction either store can look up — no change');
    }

    let applied = false;
    if (apply && plan.write) {
      try {
        await plan.write();
        applied = true;
      } catch (err) {
        logger.error({ err, subscriptionId: row.id }, 'Subscription reconcile: write failed — retried next run');
      }
    }

    const decision: ReconcileDecision = {
      subscriptionId: row.id,
      userId: row.user_id,
      store,
      storeState: plan.storeState,
      action: plan.action,
      downgradesToFree: plan.downgradesToFree,
      reason: plan.reason,
      periodEnd: plan.periodEnd,
      planId: plan.planId,
      applied,
    };
    decisions.push(decision);
    logger.info(
      { ...decision, previousStatus: row.status, previousPeriodEnd: row.current_period_end, staleDays: Math.round((now.getTime() - Date.parse(row.current_period_end)) / DAY_MS) },
      apply ? 'Subscription reconcile decision' : 'Subscription reconcile decision (report only — nothing written)',
    );
  }

  const count = (action: ReconcileAction) => decisions.filter((d) => d.action === action).length;
  logger.info(
    {
      apply,
      rows: decisions.length,
      renew: count('renew'),
      pastDue: count('past_due'),
      cancelledInPeriod: count('cancelled_in_period'),
      expire: count('expire'),
      skip: count('skip'),
      downgradesToFree: decisions.filter((d) => d.downgradesToFree).length,
      batchFull: decisions.length === RECONCILE_BATCH_LIMIT,
    },
    'Subscription reconcile finished',
  );
  return decisions;
}

/** Once a day on one instance, starting shortly after boot. Applies only with RECONCILE_APPLY=true. */
export function scheduleSubscriptionReconcile(): void {
  const run = async () => {
    const lockKey = `lock:subscription-reconcile:${new Date().toISOString().slice(0, 10)}`;
    if (!(await acquireLock(lockKey, 23 * 60 * 60))) return;
    await runSubscriptionReconcile({ apply: process.env.RECONCILE_APPLY === 'true' });
  };
  const kick = () => {
    run().catch((err) => logger.error({ err }, 'Subscription reconcile failed'));
  };
  setTimeout(() => {
    kick();
    setInterval(kick, DAY_MS);
  }, 150_000);
  logger.info(
    { apply: process.env.RECONCILE_APPLY === 'true', batchLimit: RECONCILE_BATCH_LIMIT },
    'Subscription reconcile scheduled',
  );
}
