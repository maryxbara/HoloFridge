/**
 * Subscription audit logger
 *
 * Writes every billing event (client-initiated verify, Apple ASN2 webhook,
 * Google RTDN webhook) to `public.subscription_events`. Best-effort: a failure
 * here must never block the request, but every miss is logged loudly.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export type SubscriptionEventSource =
  | 'apple_asn2'
  | 'google_rtdn'
  | 'apple_verify'
  | 'google_verify'
  | 'client_intent';

export interface SubscriptionEventInput {
  userId?: string | null;
  source: SubscriptionEventSource;
  eventType: string;
  productId?: string | null;
  transactionId?: string | null;
  originalTransactionId?: string | null;
  planId?: string | null;
  status?: string | null;
  rawPayload: unknown;
  verified: boolean;
}

export async function recordSubscriptionEvent(input: SubscriptionEventInput): Promise<void> {
  try {
    const { error } = await supabase.from('subscription_events').insert({
      user_id: input.userId ?? null,
      source: input.source,
      event_type: input.eventType,
      product_id: input.productId ?? null,
      transaction_id: input.transactionId ?? null,
      original_transaction_id: input.originalTransactionId ?? null,
      plan_id: input.planId ?? null,
      status: input.status ?? null,
      raw_payload: input.rawPayload ?? {},
      verified: input.verified,
    });
    if (error) {
      logger.error({ err: error, source: input.source, eventType: input.eventType }, 'Failed to record subscription_event');
    }
  } catch (err) {
    logger.error({ err, source: input.source, eventType: input.eventType }, 'Unexpected error recording subscription_event');
  }
}
