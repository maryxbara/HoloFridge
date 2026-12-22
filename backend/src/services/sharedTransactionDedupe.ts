/**
 * Settle store transactions that more than one account holds.
 *
 * Before verifyReceipt checked ownership, a restore could attach one store
 * transaction (Apple original id, Google purchase token) to several accounts,
 * and every later webhook for it is then ambiguous. Per transaction the most
 * recently updated row keeps it — the same row findSubscriptionByStoreTransaction
 * already attributes webhooks to. Every other row is marked expired and its
 * account drops to free through revokeEntitlement, which never touches the
 * unlimited allow-list.
 *
 * An account is not dropped when it is the keeper's own account or still holds
 * another current subscription: its plan comes from that one, not this.
 */

import { supabase } from '../config/supabase.js';
import { revokeEntitlement } from './subscriptionState.js';
import { UNLIMITED_PLAN_USER_IDS } from '../utils/userTier.js';

const PAGE_SIZE = 1000;
export const DEDUPE_REVOKE_REASON = 'dedupe_shared_transaction';

interface SubscriptionRow {
  id: string;
  user_id: string;
  status: string;
  plan_id: string | null;
  store_transaction_id: string | null;
  current_period_end: string | null;
  updated_at: string | null;
  created_at: string | null;
}

export type DedupePlanOutcome =
  | 'to_free'
  | 'kept_allow_list'
  | 'kept_keeper_account'
  | 'kept_other_current_subscription';

export interface DedupeDecision {
  /** Shortened: a Google purchase token is a credential-like string. */
  transaction: string;
  subscriptionId: string;
  userId: string;
  action: 'keep' | 'expire';
  statusBefore: string;
  updatedAt: string | null;
  /** For expired rows: what happens to the account's plan. Null on the kept row. */
  plan: DedupePlanOutcome | null;
  applied: boolean;
}

function shortTransaction(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function newestFirst(a: SubscriptionRow, b: SubscriptionRow): number {
  const key = (r: SubscriptionRow) => `${r.updated_at ?? ''}|${r.created_at ?? ''}|${r.id}`;
  return key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0;
}

async function loadSubscriptions(): Promise<SubscriptionRow[]> {
  const rows: SubscriptionRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('id, user_id, status, plan_id, store_transaction_id, current_period_end, updated_at, created_at')
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as SubscriptionRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export async function runSharedTransactionDedupe(
  { apply, now = new Date() }: { apply: boolean; now?: Date },
): Promise<DedupeDecision[]> {
  const rows = await loadSubscriptions();

  const byTransaction = new Map<string, SubscriptionRow[]>();
  for (const row of rows) {
    if (!row.store_transaction_id) continue;
    const group = byTransaction.get(row.store_transaction_id) ?? [];
    group.push(row);
    byTransaction.set(row.store_transaction_id, group);
  }

  const shared = [...byTransaction.entries()]
    .filter(([, group]) => new Set(group.map((r) => r.user_id)).size > 1)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const expiring = new Set<string>();
  const keeperOf = new Map<string, SubscriptionRow>();
  for (const [transactionId, group] of shared) {
    const [keeper, ...others] = [...group].sort(newestFirst);
    keeperOf.set(transactionId, keeper);
    others.forEach((r) => expiring.add(r.id));
  }

  const holdsOtherCurrent = (userId: string) =>
    rows.some(
      (r) =>
        r.user_id === userId &&
        !expiring.has(r.id) &&
        r.status !== 'expired' &&
        r.current_period_end != null &&
        Date.parse(r.current_period_end) > now.getTime(),
    );

  const decisions: DedupeDecision[] = [];
  const revoked = new Set<string>();
  for (const [transactionId, group] of shared) {
    const keeper = keeperOf.get(transactionId)!;
    for (const row of [...group].sort(newestFirst)) {
      const base = {
        transaction: shortTransaction(transactionId),
        subscriptionId: row.id,
        userId: row.user_id,
        statusBefore: row.status,
        updatedAt: row.updated_at,
      };
      if (row.id === keeper.id) {
        decisions.push({ ...base, action: 'keep', plan: null, applied: false });
        continue;
      }

      const plan: DedupePlanOutcome =
        row.user_id === keeper.user_id
          ? 'kept_keeper_account'
          : UNLIMITED_PLAN_USER_IDS.includes(row.user_id)
            ? 'kept_allow_list'
            : holdsOtherCurrent(row.user_id)
              ? 'kept_other_current_subscription'
              : 'to_free';

      let applied = false;
      if (apply) {
        if (row.status !== 'expired') {
          const { error } = await supabase.from('subscriptions').update({ status: 'expired' }).eq('id', row.id);
          if (error) throw error;
        }
        if (plan === 'to_free' && !revoked.has(row.user_id)) {
          await revokeEntitlement(row.user_id, DEDUPE_REVOKE_REASON);
          revoked.add(row.user_id);
        }
        applied = true;
      }
      decisions.push({ ...base, action: 'expire', plan, applied });
    }
  }
  return decisions;
}
