/**
 * The outbound queue and the worker that drains it.
 *
 * Behaviourally identical to Best Trainer's delivery worker, because the contract
 * describes one schedule and both sides keep it: a tick claims up to twenty due
 * rows with SKIP LOCKED, POSTs them as one signed batch, and writes back what
 * happened. A failure counts an attempt and moves the row out — 2, 4, 8, then 16
 * minutes — and the fifth gives up with the reason in `last_error` (§5).
 *
 * What it does not do: build an envelope, decide a scope, or change a plan's
 * state. The envelope is the one the client saw, the scope comes from the link
 * the client granted, and only the client's own tap moves a plan.
 */

import { ulid } from 'ulid';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { btConfigured, btDeliver, logBtFailure } from './bestTrainer.js';
import { Event, MAX_BATCH, type EventType, type Scope } from './contract.js';

/** One tick's worth of rows. Twenty, matching the other side. */
export const OUTBOX_BATCH = 20;

/** What one tick did, so a scheduler log says something. */
export interface TickCounts {
  claimed: number;
  acked: number;
  retried: number;
  failed: number;
}

const ZERO: TickCounts = { claimed: 0, acked: 0, retried: 0, failed: 0 };

interface OutboxRow {
  id: string;
  event_id: string;
  event_type: EventType;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  aggregate_version: number;
  link_id: string | null;
  sequence: number | string;
  scopes: string[];
  payload: Record<string, unknown>;
}

/**
 * Queue one event.
 *
 * `sequence` is left to the database — a dedicated sequence, so two concurrent
 * enqueues cannot be handed the same number — and the ULID is minted here
 * because it is also the idempotency key the receiver dedupes on, and the caller
 * may want to log it.
 *
 * The payload is not validated here against its own schema: `sequence` is unknown
 * until the row exists, so the full event cannot be assembled yet. The worker
 * parses it before it sends, and a shape this side cannot even build is failed
 * permanently there rather than retried unchanged — the same place Best Trainer
 * catches it.
 */
export async function enqueueEvent(args: {
  eventType: EventType;
  aggregate: { type: 'plan' | 'link' | 'feedback' | 'client'; id: string; version?: number };
  linkId: string | null;
  scopes: Scope[];
  payload: Record<string, unknown>;
  occurredAt?: string;
}): Promise<string | null> {
  const eventId = ulid();
  const { error } = await supabase.from('bridge_outbox').insert({
    event_id: eventId,
    event_type: args.eventType,
    occurred_at: args.occurredAt ?? new Date().toISOString(),
    aggregate_type: args.aggregate.type,
    aggregate_id: args.aggregate.id,
    aggregate_version: args.aggregate.version ?? 1,
    link_id: args.linkId,
    scopes: args.scopes,
    payload: args.payload,
  });

  if (error) {
    logger.error({ err: error, eventType: args.eventType }, '[bridge] failed to enqueue event');
    return null;
  }
  return eventId;
}

/** A claimed row as the contract's event shape. Nothing is rebuilt; the payload is stored whole. */
export const wireEvent = (row: OutboxRow) => ({
  event_id: row.event_id,
  event_type: row.event_type,
  occurred_at: row.occurred_at,
  aggregate: { type: row.aggregate_type, id: row.aggregate_id, version: row.aggregate_version },
  link_id: row.link_id,
  // bigint arrives from PostgREST as a number or a string depending on size.
  sequence: Number(row.sequence),
  scopes: row.scopes,
  payload: row.payload,
});

const failRow = async (
  counts: TickCounts,
  id: string,
  why: string,
  permanent = false,
): Promise<void> => {
  const { data, error } = await supabase.rpc('bridge_fail_outbox', {
    p_id: id,
    p_error: why,
    p_permanent: permanent,
  });
  if (error) {
    // The row stays 'sent' and no attempt was counted. Left alone deliberately:
    // inventing a local retry schedule when the database is unreachable would
    // double-deliver once it comes back.
    logger.error({ err: error, id }, '[bridge] could not record a delivery failure');
    return;
  }
  if (data === 'failed') counts.failed += 1;
  else counts.retried += 1;
};

/**
 * One tick. Never throws on a delivery going wrong — that is what `attempts` is
 * for — and returns zeros when there is nothing configured to deliver to.
 */
export async function runBridgeTick(limit: number = OUTBOX_BATCH): Promise<TickCounts> {
  if (!btConfigured()) return { ...ZERO };

  const { data: claimed, error } = await supabase.rpc('bridge_claim_outbox', {
    p_limit: Math.min(limit, MAX_BATCH),
  });
  if (error) {
    logger.error({ err: error }, '[bridge] could not claim outbox rows');
    return { ...ZERO };
  }

  const rows = (claimed ?? []) as OutboxRow[];
  if (rows.length === 0) return { ...ZERO };

  const counts: TickCounts = { ...ZERO, claimed: rows.length };

  // An event this side cannot even shape is a bug here, not a network problem: it
  // is failed permanently rather than retried unchanged.
  const sending: OutboxRow[] = [];
  const events: Event[] = [];
  for (const row of rows) {
    const parsed = Event.safeParse(wireEvent(row));
    if (!parsed.success) {
      const where = parsed.error.issues.map((i) => i.path.join('.') || '(root)').join(', ');
      await failRow(counts, row.id, `schema_invalid: ${where}`, true);
      continue;
    }
    sending.push(row);
    events.push(parsed.data);
  }
  if (sending.length === 0) return counts;

  const result = await btDeliver(events);
  if (!result.ok) {
    logBtFailure('outbox.deliver', result);
    for (const row of sending) await failRow(counts, row.id, result.error, result.permanent);
    return counts;
  }

  // Everything in the batch stuck unless the ack named it. A rejection carries the
  // reason it must not be resent unchanged, so it is permanent.
  const rejected = result.data;
  for (const row of sending) {
    const reason = rejected.get(row.event_id);
    if (reason === undefined) {
      const { error: ackError } = await supabase.rpc('bridge_ack_outbox', { p_id: row.id });
      if (ackError) {
        logger.error({ err: ackError, id: row.id }, '[bridge] delivered but could not mark acked');
        continue;
      }
      counts.acked += 1;
    } else {
      await failRow(counts, row.id, `rejected: ${reason}`, true);
    }
  }

  return counts;
}
