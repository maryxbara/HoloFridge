/**
 * Trainer↔client thread helpers shared by inbound delivery and the user API.
 */

import { ulid } from 'ulid';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import {
  type CardType,
  type ClientAction,
  type Scope,
  type Event,
  Event as EventSchema,
} from './contract.js';
import { type TrainerLink } from './links.js';
import { btDeliver, btConfigured, logBtFailure } from './bestTrainer.js';

export const SCOPES_FOR_CARD: Record<CardType, Scope[]> = {
  recipe: ['recipe.write'],
  meal_plan: ['meal_plan.write'],
  shopping_items: ['shopping_list.write'],
  workout_note: [],
  product_advice: [],
  meals_summary: ['nutrition.daily_summary'],
  activity_summary: ['activity.daily_summary'],
  meal_plan_summary: ['meal_plan.read'],
  rescues_summary: ['rescues.summary'],
  // The client's Accept tap is the consent; nothing is written before it.
  macro_goal: [],
};

const SUMMARY_CARDS: CardType[] = [
  'meals_summary',
  'activity_summary',
  'meal_plan_summary',
  'rescues_summary',
];

type MessageBody = {
  text: string | null;
  title: string | null;
};

export function messagePreview(kind: 'text' | 'card', cardType: CardType | null, body: MessageBody): string {
  if (kind === 'text') {
    const text = body.text?.trim();
    if (text) return text.length > 120 ? `${text.slice(0, 117)}…` : text;
    const atts = (body as { attachments?: { kind: string; name: string }[] | null }).attachments;
    if (atts?.length) {
      const pdf = atts.find((a) => a.kind === 'pdf');
      if (pdf && atts.length === 1) return `PDF · ${pdf.name}`;
      return atts.every((a) => a.kind === 'image') ? (atts.length === 1 ? 'Photo' : `${atts.length} photos`) : `${atts.length} files`;
    }
    return 'Message';
  }
  const title = body.title?.trim();
  if (title) return title.length > 120 ? `${title.slice(0, 117)}…` : title;
  if (cardType) return cardType.replace(/_/g, ' ');
  return 'Update from your trainer';
}

export function scopesForCard(cardType: CardType | null): Scope[] {
  if (!cardType) return [];
  return [...SCOPES_FOR_CARD[cardType]];
}

export function authorisingScopesForMessage(
  kind: 'text' | 'card',
  cardType: CardType | null,
  claimed: Scope[],
): Scope[] {
  if (claimed.length > 0) return claimed;
  if (kind === 'text') return [];
  return scopesForCard(cardType);
}

export async function ensureThread(link: TrainerLink, btThreadId: string): Promise<string | null> {
  if (!link.bt_link_id) return null;

  const { data: existing, error: readError } = await supabase
    .from('trainer_threads')
    .select('id')
    .eq('bt_thread_id', btThreadId)
    .maybeSingle();
  if (readError) {
    logger.error({ err: readError, btThreadId }, '[bridge] could not read trainer thread');
    return null;
  }
  if (existing?.id) {
    await supabase
      .from('trainer_threads')
      .update({ closed_at: null })
      .eq('id', existing.id);
    return existing.id as string;
  }

  const { data: inserted, error } = await supabase
    .from('trainer_threads')
    .insert({
      user_id: link.user_id,
      trainer_link_id: link.id,
      bt_thread_id: btThreadId,
      bt_link_id: link.bt_link_id,
    })
    .select('id')
    .single();
  if (error || !inserted) {
    logger.error({ err: error, btThreadId }, '[bridge] could not create trainer thread');
    return null;
  }
  return inserted.id as string;
}

export async function bumpThreadState(args: {
  userId: string;
  threadId: string;
  preview: string;
  cardType: string | null;
  at: string;
  unreadDelta: number;
}): Promise<void> {
  const { data: row } = await supabase
    .from('trainer_thread_state')
    .select('unread_count')
    .eq('user_id', args.userId)
    .maybeSingle();

  const unread = Math.max(0, Number(row?.unread_count ?? 0) + args.unreadDelta);
  const { error } = await supabase.from('trainer_thread_state').upsert(
    {
      user_id: args.userId,
      thread_id: args.threadId,
      unread_count: unread,
      last_preview: args.preview,
      last_card_type: args.cardType,
      last_at: args.at,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) logger.error({ err: error, userId: args.userId }, '[bridge] could not update thread state');
}

/** Hide shared summary cards after unlink, matching LEGRAM's thread close rules. */
export async function hideSharedCardsOnUnlink(userId: string, linkRowId: string): Promise<void> {
  const { data: thread } = await supabase
    .from('trainer_threads')
    .select('id')
    .eq('trainer_link_id', linkRowId)
    .maybeSingle();
  if (!thread?.id) return;

  await supabase
    .from('trainer_threads')
    .update({ closed_at: new Date().toISOString() })
    .eq('id', thread.id);

  const { data: messages } = await supabase
    .from('trainer_messages')
    .select('id, kind, card_type, client_action')
    .eq('thread_id', thread.id);

  for (const m of messages ?? []) {
    const cardType = m.card_type as CardType | null;
    const hide =
      (m.kind === 'card' && cardType && SUMMARY_CARDS.includes(cardType))
      || (m.client_action !== null);
    if (!hide) continue;
    await supabase.from('trainer_messages').update({ deleted_for_client: true }).eq('id', m.id);
  }
}

export async function deleteTextsForClient(userId: string, linkRowId: string): Promise<void> {
  const { data: thread } = await supabase
    .from('trainer_threads')
    .select('id')
    .eq('trainer_link_id', linkRowId)
    .maybeSingle();
  if (!thread?.id) return;
  await supabase
    .from('trainer_messages')
    .update({ deleted_for_client: true })
    .eq('thread_id', thread.id)
    .eq('kind', 'text');
}

export interface OutboxWireMeta {
  event_id: string;
  aggregate_type: 'message' | 'thread';
  aggregate_id: string;
  aggregate_version: number;
  scopes: Scope[];
}

export async function queueMessageOutbox(args: {
  userId: string;
  messageId: string;
  eventType: 'message.created' | 'message.read' | 'card.acted';
  wire: OutboxWireMeta;
  payload: Record<string, unknown>;
}): Promise<void> {
  const { error } = await supabase.from('trainer_message_outbox').insert({
    user_id: args.userId,
    message_id: args.messageId,
    event_type: args.eventType,
    payload: { ...args.wire, body: args.payload },
  });
  if (error) logger.error({ err: error, eventType: args.eventType }, '[bridge] could not queue message outbox');
}

async function nextSequences(linkId: string, count: number): Promise<number> {
  const { data } = await supabase
    .from('bridge_outbox')
    .select('sequence')
    .eq('link_id', linkId)
    .order('sequence', { ascending: false })
    .limit(1);
  const base = Number(data?.[0]?.sequence ?? 0);
  return base;
}

const OUTBOX_BATCH = 20;
const BACKOFF_MIN = [2, 4, 8, 16];

export interface MessageTickCounts {
  claimed: number;
  acked: number;
  retried: number;
  failed: number;
}

export async function runMessageOutboxTick(limit: number = OUTBOX_BATCH): Promise<MessageTickCounts> {
  const zero: MessageTickCounts = { claimed: 0, acked: 0, retried: 0, failed: 0 };
  if (!btConfigured()) return zero;

  const now = new Date().toISOString();
  const { data: due, error } = await supabase
    .from('trainer_message_outbox')
    .select('id, user_id, message_id, event_type, payload, attempts')
    .is('acked_at', null)
    .lte('next_attempt', now)
    .order('next_attempt', { ascending: true })
    .limit(limit);
  if (error) {
    logger.error({ err: error }, '[bridge] could not read message outbox');
    return zero;
  }
  const rows = due ?? [];
  if (rows.length === 0) return zero;

  const counts = { ...zero, claimed: rows.length };
  const sequences = new Map<string, number>();

  const events: Event[] = [];
  const sending: Array<{ id: string; eventId: string; messageId: string }> = [];

  for (const row of rows as Array<Record<string, unknown>>) {
    const payload = row.payload as Record<string, unknown>;
    const wire = payload as unknown as OutboxWireMeta & { body?: Record<string, unknown> };
    const messageId = row.message_id as string;
    const { data: msg } = await supabase
      .from('trainer_messages')
      .select('thread_id, trainer_threads ( bt_thread_id, bt_link_id )')
      .eq('id', messageId)
      .maybeSingle();
    const thread = msg?.trainer_threads as unknown as { bt_thread_id: string; bt_link_id: string } | null;
    const linkId = thread?.bt_link_id;
    if (!linkId || !wire.event_id || !wire.body) {
      await markMessageOutboxFailed(row.id as string, 'schema_invalid: incomplete outbox row', true);
      counts.failed += 1;
      continue;
    }

    let seq = sequences.get(linkId);
    if (seq === undefined) {
      seq = await nextSequences(linkId, rows.length);
      sequences.set(linkId, seq);
    }
    seq += 1;
    sequences.set(linkId, seq);

    const event = {
      event_id: wire.event_id,
      event_type: row.event_type,
      occurred_at: new Date().toISOString(),
      aggregate: {
        type: wire.aggregate_type,
        id: wire.aggregate_id,
        version: wire.aggregate_version ?? 1,
      },
      link_id: linkId,
      sequence: seq,
      scopes: wire.scopes ?? [],
      payload: wire.body,
    };
    const parsed = EventSchema.safeParse(event);
    if (!parsed.success) {
      await markMessageOutboxFailed(row.id as string, 'schema_invalid', true);
      counts.failed += 1;
      continue;
    }
    events.push(parsed.data);
    sending.push({ id: row.id as string, eventId: wire.event_id, messageId });
  }

  if (events.length === 0) return counts;

  const result = await btDeliver(events);
  if (!result.ok) {
    logBtFailure('messageOutbox.deliver', result);
    for (const row of sending) {
      const failed = await markMessageOutboxFailed(row.id, result.error, !result.permanent);
      if (failed === 'failed') counts.failed += 1;
      else counts.retried += 1;
    }
    return counts;
  }

  for (const row of sending) {
    const reason = result.data.get(row.eventId);
    if (reason !== undefined) {
      await markMessageOutboxFailed(row.id, `rejected: ${reason}`, true);
      counts.failed += 1;
      continue;
    }
    const { error: ackError } = await supabase
      .from('trainer_message_outbox')
      .update({ acked_at: new Date().toISOString(), last_error: null })
      .eq('id', row.id);
    if (!ackError) {
      counts.acked += 1;
      await supabase
        .from('trainer_messages')
        .update({ delivery: 'sent', delivered_at: new Date().toISOString() })
        .eq('id', row.messageId);
    }
  }

  return counts;
}

async function markMessageOutboxFailed(
  id: string,
  error: string,
  retry: boolean,
): Promise<'failed' | 'retried'> {
  const { data: row, error: readError } = await supabase
    .from('trainer_message_outbox')
    .select('attempts')
    .eq('id', id)
    .single();
  if (readError || !row) return 'failed';

  const attempts = Number(row.attempts ?? 0) + 1;
  const permanent = !retry || attempts >= 5;
  const next = permanent
    ? null
    : new Date(Date.now() + BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)]! * 60_000).toISOString();

  await supabase
    .from('trainer_message_outbox')
    .update({
      attempts,
      last_error: error.slice(0, 400),
      next_attempt: next ?? new Date().toISOString(),
      ...(permanent ? { acked_at: new Date().toISOString() } : {}),
    })
    .eq('id', id);

  if (permanent) {
    const { data: outbox } = await supabase
      .from('trainer_message_outbox')
      .select('message_id')
      .eq('id', id)
      .maybeSingle();
    if (outbox?.message_id) {
      await supabase
        .from('trainer_messages')
        .update({ delivery: 'failed' })
        .eq('id', outbox.message_id);
    }
  }

  return permanent ? 'failed' : 'retried';
}

export function newClientMessageId(): string {
  return ulid().toLowerCase();
}

export function wireIso(at?: string): string {
  const iso = at ?? new Date().toISOString();
  return iso.includes('+') ? iso : iso.replace(/\.\d{3}Z$/, '+00:00');
}

export type { ClientAction };
