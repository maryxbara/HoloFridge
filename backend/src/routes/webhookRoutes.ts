/**
 * Store webhook routes.
 *
 * /webhooks/apple/asn2  — App Store Server Notifications v2 (Apple).
 *                          Payload: { signedPayload: "<JWS>" }
 * /webhooks/google/rtdn — Real-time Developer Notifications (Google Play),
 *                          delivered via Pub/Sub push subscription.
 *
 * Both endpoints:
 *   - Must remain reachable without auth headers (the stores call them).
 *   - MUST return 2xx quickly so the provider doesn't retry-storm us. The one
 *     exception is an Apple revoke we could not confirm because Apple itself
 *     was unreachable: that answers 503 so Apple delivers it again later.
 *   - Defer all heavy lifting to a worker (we just decode, look up the user,
 *     write to the audit log, and update the subscription state).
 */

import { Router } from 'express';
import {
  APPLE_SUBSCRIPTION_STATUS,
  decodeAppleNotification,
  getAppleSubscriptionStatus,
  getAppleTransaction,
} from '../services/appleAppStoreApi.js';
import { getSubscriptionV2 } from '../services/googlePlayApi.js';
import { recordSubscriptionEvent } from '../services/subscriptionAudit.js';
import {
  enforcePastDueEntitlement,
  expireSubscription,
  findSubscriptionByStoreTransaction,
  grantEntitlement,
  revokeEntitlement,
  type StoreSubscriptionRow,
} from '../services/subscriptionState.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { parseStoreProductId } from '../utils/storeProducts.js';

const router = Router();

/**
 * Apple notification types that end the entitlement *now*.
 *
 * Everything absent from this set leaves access alone, and the omissions are
 * the point:
 *   - DID_CHANGE_RENEWAL_STATUS (auto-renew off) is a cancellation. The user
 *     paid for the current period and keeps it until EXPIRED arrives.
 *   - DID_FAIL_TO_RENEW is a billing retry. It makes the row `past_due`, which
 *     keeps access only while the period runs: through Apple's billing grace
 *     period when there is one, not past the unpaid renewal date otherwise.
 *   - REFUND_DECLINED / REFUND_REVERSED / CONSUMPTION_REQUEST / PRICE_INCREASE
 *     / RENEWAL_EXTENDED / OFFER_REDEEMED / TEST are informational.
 *
 * GRACE_PERIOD_EXPIRED is in the set because Apple's own guidance for it is to
 * turn off access to service or content.
 * https://developer.apple.com/documentation/appstoreservernotifications/notificationtype
 *
 * The notification type alone never revokes: Apple's subscription status has
 * to say the subscription ended (APPLE_ENDED_STATUSES). A REFUND for an earlier
 * renewal arrives while the subscription is active, and must not take away the
 * period the user is paying for now.
 */
const APPLE_REVOKING_TYPES = new Set(['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REFUND', 'REVOKE']);

/**
 * The Apple subscription statuses that confirm each revoking type. After a
 * billing grace period runs out Apple normally keeps retrying the charge, so it
 * reports billing retry (3) rather than expired; for GRACE_PERIOD_EXPIRED that
 * is the confirmation.
 */
const APPLE_ENDED_STATUSES: Record<string, readonly number[]> = {
  EXPIRED: [APPLE_SUBSCRIPTION_STATUS.EXPIRED, APPLE_SUBSCRIPTION_STATUS.REVOKED],
  REFUND: [APPLE_SUBSCRIPTION_STATUS.EXPIRED, APPLE_SUBSCRIPTION_STATUS.REVOKED],
  REVOKE: [APPLE_SUBSCRIPTION_STATUS.EXPIRED, APPLE_SUBSCRIPTION_STATUS.REVOKED],
  GRACE_PERIOD_EXPIRED: [
    APPLE_SUBSCRIPTION_STATUS.EXPIRED,
    APPLE_SUBSCRIPTION_STATUS.BILLING_RETRY,
    APPLE_SUBSCRIPTION_STATUS.REVOKED,
  ],
};

/**
 * RTDN notification types that end the entitlement *now*.
 *
 * Google numbers its subscription notifications; only these two are terminal.
 * Notably excluded: 3 SUBSCRIPTION_CANCELED (auto-renew off, access until
 * expiry) and the informational rest. 5 SUBSCRIPTION_ON_HOLD, 6
 * SUBSCRIPTION_IN_GRACE_PERIOD and 10 SUBSCRIPTION_PAUSED are recoverable and
 * make the row `past_due`, which keeps access only while the period runs.
 * https://developer.android.com/google/play/billing/rtdn-reference
 */
const RTDN_SUBSCRIPTION_REVOKED = 12;
const RTDN_SUBSCRIPTION_EXPIRED = 13;
const GOOGLE_REVOKING_TYPES = new Set([RTDN_SUBSCRIPTION_REVOKED, RTDN_SUBSCRIPTION_EXPIRED]);

/**
 * A renewal or resubscribe Apple has confirmed. The product can differ from the
 * one bought (an upgrade, downgrade or crossgrade takes effect at renewal), so
 * plan, interval and product are rewritten from Apple's transaction together
 * with the period, and the plan the gates read follows.
 */
async function applyAppleRenewal(
  row: StoreSubscriptionRow,
  tx: { productId?: string; expiresDate?: number } | null,
  appleActive: boolean,
  reason: string,
): Promise<void> {
  if (!tx?.expiresDate) return;
  const product = parseStoreProductId(tx.productId);
  if (!product) {
    logger.error(
      { subscriptionId: row.id, productId: tx.productId ?? null, reason },
      'Apple ASN2: renewal for a product that maps to no plan — no change applied',
    );
    return;
  }
  const { error } = await supabase
    .from('subscriptions')
    .update({
      status: 'active',
      plan_id: product.planId,
      billing_interval: product.billingInterval,
      store_product_id: tx.productId,
      current_period_end: new Date(tx.expiresDate).toISOString(),
    })
    .eq('id', row.id);
  if (error) throw error;
  if (appleActive) await grantEntitlement(row.user_id, product.planId, reason);
}

/**
 * A renewal charge failed. Whether the subscription is in billing retry or in
 * a grace period, and when that grace period ends, come from Apple's status
 * answer: the notification's own renewal info is unsigned as far as we check,
 * and a forged grace date would hand out access for as long as it says.
 */
async function applyAppleBillingRetry(row: StoreSubscriptionRow, originalTransactionId: string, reason: string): Promise<void> {
  const status = await getAppleSubscriptionStatus(originalTransactionId);
  if (!status.ok) {
    logger.warn(
      { subscriptionId: row.id, error: status.error, reason },
      'Apple ASN2: subscription status unavailable — billing retry not applied',
    );
    return;
  }
  if (status.status === APPLE_SUBSCRIPTION_STATUS.ACTIVE) {
    logger.info({ subscriptionId: row.id, reason }, 'Apple ASN2: subscription already recovered — billing retry not applied');
    return;
  }

  const graceEnd =
    status.status === APPLE_SUBSCRIPTION_STATUS.BILLING_GRACE_PERIOD && status.gracePeriodExpiresMs
      ? new Date(status.gracePeriodExpiresMs).toISOString()
      : null;
  const { error } = await supabase
    .from('subscriptions')
    .update({ status: 'past_due', ...(graceEnd ? { current_period_end: graceEnd } : {}) })
    .eq('id', row.id);
  if (error) throw error;
  await enforcePastDueEntitlement(row.user_id, graceEnd ?? row.current_period_end, reason);
}

/**
 * Records whether the subscription renews at period end, from Apple's status
 * answer rather than the notification's subtype (the payload is not
 * signature-checked). Only the cancellation survey reads it, so a failure is
 * logged and never touches status or access.
 */
async function applyAppleAutoRenew(row: StoreSubscriptionRow, originalTransactionId: string, reason: string): Promise<void> {
  try {
    const status = await getAppleSubscriptionStatus(originalTransactionId);
    if (!status.ok || typeof status.autoRenewStatus !== 'number') {
      logger.warn(
        { subscriptionId: row.id, error: status.error ?? null, reason },
        'Apple ASN2: renewal status unavailable — auto_renew not updated',
      );
      return;
    }
    const { error } = await supabase
      .from('subscriptions')
      .update({ auto_renew: status.autoRenewStatus === 1 })
      .eq('id', row.id);
    if (error) throw error;
  } catch (err) {
    logger.error({ err, subscriptionId: row.id, reason }, 'Apple ASN2: failed to record auto_renew');
  }
}

/**
 * Whether Apple's own status answer confirms that a revoking notification
 * really ended the subscription. `unreachable` means Apple could not be asked,
 * so the caller has Apple deliver the notification again instead of dropping
 * it; every other non-confirmation is final for this delivery.
 */
async function confirmAppleEnded(
  row: StoreSubscriptionRow,
  originalTransactionId: string,
  notificationType: string,
): Promise<'ended' | 'not_ended' | 'unreachable'> {
  const status = await getAppleSubscriptionStatus(originalTransactionId);
  if (status.ok && status.status != null && APPLE_ENDED_STATUSES[notificationType]?.includes(status.status)) {
    return 'ended';
  }
  if (!status.ok && status.unreachable) {
    logger.warn(
      { subscriptionId: row.id, notificationType, error: status.error },
      'Apple ASN2: subscription status unavailable — revoke not applied, asking Apple to resend',
    );
    return 'unreachable';
  }
  logger.info(
    {
      subscriptionId: row.id,
      notificationType,
      appleStatus: status.status ?? null,
      notFound: status.notFound ?? false,
      error: status.error ?? null,
    },
    status.status === APPLE_SUBSCRIPTION_STATUS.ACTIVE
      ? 'Apple ASN2: Apple reports the subscription active — revoke not applied'
      : 'Apple ASN2: Apple does not report the subscription as ended — revoke not applied',
  );
  return 'not_ended';
}

/**
 * POST /webhooks/apple/asn2
 */
router.post('/apple/asn2', async (req, res) => {
  const signedPayload = (req.body as { signedPayload?: string })?.signedPayload;
  if (!signedPayload || typeof signedPayload !== 'string') {
    return res.status(400).json({ success: false, message: 'Missing signedPayload' });
  }

  const { notification, transaction } = decodeAppleNotification(signedPayload);
  if (!notification) {
    return res.status(400).json({ success: false, message: 'Could not decode notification' });
  }

  // Re-fetch the canonical transaction from Apple to defeat replay attacks
  // and surface the freshest state. Apple recommends this exact pattern.
  //
  // This endpoint is unauthenticated and the JWS signature is not checked, so
  // the decoded payload is an assertion by whoever posted it. Only Apple
  // answering for the transaction id makes it a fact, and only then may any
  // subscription state be written — same rule the RTDN handler below applies
  // via `result.ok`. Without it, a forged DID_RENEW naming someone's original
  // transaction id could push their period end out indefinitely, or a forged
  // EXPIRED could revoke a paying user.
  let canonicalTx = transaction;
  let appleConfirmed = false;
  let appleActive = false;
  if (transaction?.transactionId) {
    const fresh = await getAppleTransaction(transaction.transactionId);
    if (fresh.ok && fresh.transaction) {
      canonicalTx = fresh.transaction;
      appleConfirmed = true;
      appleActive = fresh.isActive;
    }
  }

  // Map original_transaction_id back to a user. We stored this on the
  // subscriptions row at activation time.
  const row = canonicalTx?.originalTransactionId
    ? await findSubscriptionByStoreTransaction(canonicalTx.originalTransactionId)
    : null;
  const userId = row?.user_id ?? null;

  await recordSubscriptionEvent({
    userId,
    source: 'apple_asn2',
    eventType: `${notification.notificationType ?? 'UNKNOWN'}${notification.subtype ? '.' + notification.subtype : ''}`,
    productId: canonicalTx?.productId ?? null,
    transactionId: canonicalTx?.transactionId ?? null,
    originalTransactionId: canonicalTx?.originalTransactionId ?? null,
    rawPayload: { notification, transaction: canonicalTx ?? null },
    verified: appleConfirmed,
  });

  if (!appleConfirmed) {
    logger.warn(
      {
        notificationType: notification.notificationType,
        subtype: notification.subtype,
        transactionId: transaction?.transactionId ?? null,
        terminal: APPLE_REVOKING_TYPES.has(notification.notificationType ?? ''),
      },
      'Apple ASN2: transaction not confirmed by Apple — no subscription state applied',
    );
    // 200 so Apple does not retry-storm us; a genuine terminal event lost to an
    // Apple outage is picked up by the reconcile pass on the next entitlement read.
    return res.status(200).json({ success: true });
  }

  // Apply state changes that matter to entitlement. The full list of
  // notification types is at https://developer.apple.com/documentation/appstoreservernotifications/notificationtype
  let resendLater = false;
  if (row && userId) {
    try {
      switch (notification.notificationType) {
        case 'DID_RENEW':
          await applyAppleRenewal(row, canonicalTx, appleActive, 'apple_asn2:DID_RENEW');
          if (canonicalTx?.originalTransactionId) {
            await applyAppleAutoRenew(row, canonicalTx.originalTransactionId, 'apple_asn2:DID_RENEW');
          }
          break;
        case 'SUBSCRIBED':
          if (notification.subtype === 'RESUBSCRIBE') {
            await applyAppleRenewal(row, canonicalTx, appleActive, 'apple_asn2:SUBSCRIBED.RESUBSCRIBE');
          }
          if (canonicalTx?.originalTransactionId) {
            await applyAppleAutoRenew(row, canonicalTx.originalTransactionId, `apple_asn2:SUBSCRIBED.${notification.subtype ?? ''}`);
          }
          break;
        case 'DID_FAIL_TO_RENEW':
          if (canonicalTx?.originalTransactionId) {
            await applyAppleBillingRetry(row, canonicalTx.originalTransactionId, 'apple_asn2:DID_FAIL_TO_RENEW');
          }
          break;
        case 'DID_CHANGE_RENEWAL_STATUS':
          if (canonicalTx?.expiresDate) {
            await supabase
              .from('subscriptions')
              .update({
                status: 'active',
                current_period_end: new Date(canonicalTx.expiresDate).toISOString(),
              })
              .eq('id', row.id);
          }
          if (canonicalTx?.originalTransactionId) {
            await applyAppleAutoRenew(
              row,
              canonicalTx.originalTransactionId,
              `apple_asn2:DID_CHANGE_RENEWAL_STATUS.${notification.subtype ?? ''}`,
            );
          }
          break;
        case 'EXPIRED':
        case 'GRACE_PERIOD_EXPIRED':
        case 'REFUND':
        case 'REVOKE': {
          if (!canonicalTx?.originalTransactionId) break;
          const type = notification.notificationType;
          const check = await confirmAppleEnded(row, canonicalTx.originalTransactionId, type);
          if (check === 'unreachable') {
            resendLater = true;
            break;
          }
          if (check !== 'ended') break;
          if (type === 'EXPIRED' || type === 'GRACE_PERIOD_EXPIRED') {
            await expireSubscription(row, `apple_asn2:${type}`);
          } else {
            await supabase
              .from('subscriptions')
              .update({ status: 'cancelled' })
              .eq('id', row.id);
            await revokeEntitlement(userId, `apple_asn2:${type}`);
          }
          break;
        }
      }
    } catch (err) {
      logger.error({ err, userId, notification }, 'Failed to apply Apple ASN2 state change');
    }
  } else {
    // Nothing destructive without a matched user: a notification we can't
    // attribute means our own records are wrong, not that someone should lose
    // access. Loud because a terminal event dropped here is revenue leaking.
    logger.error(
      {
        notificationType: notification.notificationType,
        subtype: notification.subtype,
        originalTransactionId: canonicalTx?.originalTransactionId ?? null,
        terminal: APPLE_REVOKING_TYPES.has(notification.notificationType ?? ''),
      },
      'Apple ASN2: no subscriptions row matches this transaction — no entitlement change applied',
    );
  }

  if (resendLater) {
    return res.status(503).json({ success: false, message: 'Apple subscription status unavailable — resend later' });
  }
  return res.status(200).json({ success: true });
});

/**
 * POST /webhooks/google/rtdn
 *
 * Pub/Sub push delivery wraps the actual RTDN inside an outer envelope:
 *   { message: { data: "<base64-json>", messageId, publishTime } }
 * The base64 decodes to:
 *   {
 *     version, packageName, eventTimeMillis,
 *     subscriptionNotification?: { version, notificationType, purchaseToken, subscriptionId },
 *     testNotification?: { ... }
 *   }
 *
 * We optionally validate a pre-shared `?token=` query parameter so randos
 * can't spam the endpoint.
 */
router.post('/google/rtdn', async (req, res) => {
  const expectedToken = process.env.GOOGLE_RTDN_VERIFY_TOKEN;
  if (expectedToken && req.query.token !== expectedToken) {
    return res.status(401).json({ success: false, message: 'Bad token' });
  }

  const envelope = req.body as { message?: { data?: string } };
  const dataB64 = envelope?.message?.data;
  if (!dataB64) {
    // Pub/Sub still expects 2xx for empty messages otherwise it retries.
    return res.status(200).json({ success: true, message: 'No message' });
  }

  let payload: any;
  try {
    payload = JSON.parse(Buffer.from(dataB64, 'base64').toString('utf8'));
  } catch (err) {
    logger.warn({ err }, 'RTDN payload not JSON');
    return res.status(200).json({ success: true });
  }

  const sub = payload?.subscriptionNotification;
  if (!sub?.purchaseToken || !sub?.subscriptionId) {
    // Could be a one-time-purchase notification, voided purchase, etc. Log and ack.
    await recordSubscriptionEvent({
      userId: null,
      source: 'google_rtdn',
      eventType: payload?.testNotification ? 'test' : 'non_subscription',
      rawPayload: payload,
      verified: false,
    });
    return res.status(200).json({ success: true });
  }

  // Re-query Google for canonical state.
  const result = await getSubscriptionV2(sub.purchaseToken);

  // Map purchaseToken back to a user via subscriptions.store_transaction_id.
  const row = await findSubscriptionByStoreTransaction(sub.purchaseToken);
  const userId = row?.user_id ?? null;

  await recordSubscriptionEvent({
    userId,
    source: 'google_rtdn',
    eventType: String(sub.notificationType ?? 'unknown'),
    productId: sub.subscriptionId,
    transactionId: sub.purchaseToken,
    originalTransactionId: sub.purchaseToken,
    rawPayload: { notification: payload, canonical: result.rawResponse ?? null },
    verified: result.ok,
    status: result.state ?? null,
  });

  if (row && userId && result.ok) {
    try {
      const newStatus = result.state === 'SUBSCRIPTION_STATE_ACTIVE' ? 'active'
        : result.state === 'SUBSCRIPTION_STATE_CANCELED' ? 'cancelled'
        : result.state === 'SUBSCRIPTION_STATE_EXPIRED' ? 'expired'
        : 'past_due';
      // On hold means the renewal was never paid: the period stays where the
      // last paid one ended. In a grace period Google reports the grace end as
      // the expiry. Everything else takes Google's expiry as before.
      const onHold = result.state === 'SUBSCRIPTION_STATE_ON_HOLD';
      const periodEnd = !onHold && result.expiryMs ? new Date(result.expiryMs).toISOString() : undefined;
      // Plan, interval and product come from Google's answer, not the
      // notification: a plan change shows up here as a different product.
      const product = parseStoreProductId(result.productId);
      if (newStatus === 'active' && !product) {
        logger.error(
          { subscriptionId: row.id, productId: result.productId ?? null, notificationType: sub.notificationType },
          'Google RTDN: active subscription for a product that maps to no plan — no change applied',
        );
      } else {
        const { error } = await supabase
          .from('subscriptions')
          .update({
            status: newStatus,
            current_period_end: periodEnd,
            ...(typeof result.autoRenewEnabled === 'boolean' ? { auto_renew: result.autoRenewEnabled } : {}),
            ...(product
              ? { plan_id: product.planId, billing_interval: product.billingInterval, store_product_id: result.productId }
              : {}),
          })
          .eq('id', row.id);
        if (error) throw error;
        if (newStatus === 'active' && product) {
          await grantEntitlement(userId, product.planId, `google_rtdn:${sub.notificationType}`);
        }
        if (newStatus === 'past_due') {
          await enforcePastDueEntitlement(userId, periodEnd ?? row.current_period_end, `google_rtdn:${sub.notificationType}`);
        }
      }

      // Terminal event, but only acted on when the canonical re-query agrees.
      // Pub/Sub push arrives unauthenticated (the `?token=` check is optional),
      // so a notification on its own must never be able to downgrade a paying
      // user — Google has to confirm the subscription is really not active.
      if (GOOGLE_REVOKING_TYPES.has(Number(sub.notificationType)) && !result.isActive) {
        await revokeEntitlement(userId, `google_rtdn:${sub.notificationType}`);
      }
    } catch (err) {
      logger.error({ err, userId, payload }, 'Failed to apply Google RTDN state change');
    }
  } else if (!userId) {
    logger.error(
      {
        notificationType: sub.notificationType,
        subscriptionId: sub.subscriptionId,
        terminal: GOOGLE_REVOKING_TYPES.has(Number(sub.notificationType)),
      },
      'Google RTDN: no subscriptions row matches this purchase token — no entitlement change applied',
    );
  }

  return res.status(200).json({ success: true });
});

export default router;
