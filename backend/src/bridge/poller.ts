/**
 * The safety net.
 *
 * Push first, poll second (contract §6). Best Trainer POSTs a plan the moment it
 * is published, and never polls us (§8.3) — so Holo is the side that has to catch
 * up, and this is how. Both paths carry the same events and `event_id` makes the
 * overlap harmless, so a plan that arrived by push is found here, recognised, and
 * changes nothing.
 *
 * Without this, a delivery that failed all five times would leave the client with
 * no plan and no way to learn there was one: the trainer sees "Delivery failed" on
 * their side, and the client sees nothing at all.
 */

import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { btConfigured, btPoll, logBtFailure } from './bestTrainer.js';
import { applyEvent } from './inbound.js';
import { activeLinks } from './links.js';

export interface PollCounts {
  links: number;
  fetched: number;
  applied: number;
  rejected: number;
}

const ZERO: PollCounts = { links: 0, fetched: 0, applied: 0, rejected: 0 };

/** Where this link's catch-up resumes from. Best Trainer's sequences, not ours. */
async function cursorFor(linkId: string): Promise<number> {
  const { data, error } = await supabase
    .from('bridge_sync_cursors')
    .select('last_sequence')
    .eq('link_id', linkId)
    .maybeSingle();

  if (error) {
    logger.error({ err: error, linkId }, '[bridge] could not read sync cursor');
    // Zero would replay everything the caller is entitled to, which is safe but
    // wasteful; -1 is not an option, so refuse the link this round instead.
    return -1;
  }
  return Number(data?.last_sequence ?? 0);
}

async function saveCursor(linkId: string, sequence: number): Promise<void> {
  const { error } = await supabase
    .from('bridge_sync_cursors')
    .upsert(
      { link_id: linkId, last_sequence: sequence, updated_at: new Date().toISOString() },
      { onConflict: 'link_id' },
    );
  if (error) logger.error({ err: error, linkId }, '[bridge] could not save sync cursor');
}

/**
 * One pass over every active link.
 *
 * Events are applied in `sequence` order and the cursor moves only past the ones
 * that stuck. An event that could not be applied leaves the cursor where it is, so
 * the next pass sees it again — which is the right behaviour for our database
 * having a moment, and harmless for a permanent rejection because applying is
 * idempotent either way.
 */
export async function runBridgePoll(): Promise<PollCounts> {
  if (!btConfigured()) return { ...ZERO };

  const links = await activeLinks();
  const counts: PollCounts = { ...ZERO, links: links.length };

  for (const link of links) {
    if (!link.bt_link_id) continue;

    const since = await cursorFor(link.bt_link_id);
    if (since < 0) continue;

    const page = await btPoll({ linkId: link.bt_link_id, since });
    if (!page.ok) {
      logBtFailure('poll', page);
      continue;
    }

    counts.fetched += page.data.events.length;
    if (page.data.events.length === 0) {
      // `next_since` equals the `since` that was asked for on an empty page, so
      // storing it unconditionally never goes backwards.
      await saveCursor(link.bt_link_id, page.data.nextSince);
      continue;
    }

    // Ascending sequence, and each effect idempotent (§6).
    const ordered = [...page.data.events].sort((a, b) => a.sequence - b.sequence);
    let highest = since;
    for (const event of ordered) {
      const result = await applyEvent(event);
      if (result.applied) {
        counts.applied += 1;
        highest = event.sequence;
        continue;
      }
      counts.rejected += 1;
      logger.warn(
        { eventId: event.event_id, reason: result.reason },
        '[bridge] polled event not applied',
      );
      // Stop at the first one that did not stick rather than skipping past it: the
      // cursor is a single number, and moving it over a gap would lose whatever
      // was in the gap for good.
      break;
    }

    if (highest > since) await saveCursor(link.bt_link_id, highest);
  }

  return counts;
}

/**
 * Drop nonces that can no longer be replayed.
 *
 * A nonce older than twice the signature window is already refused by the
 * timestamp check, so keeping it protects nothing and the table would grow
 * forever (§4.1).
 */
export async function sweepBridgeNonces(): Promise<number> {
  const { data, error } = await supabase.rpc('bridge_sweep_nonces');
  if (error) {
    logger.error({ err: error }, '[bridge] nonce sweep failed');
    return 0;
  }
  return Number(data ?? 0);
}
