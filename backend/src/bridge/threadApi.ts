/**
 * User-facing trainer thread operations (called from bridgeRoutes).
 */

import { ulid } from 'ulid';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import {
  ClientAction,
  type CardType,
} from './contract.js';
import { activeLink, type TrainerLink } from './links.js';
import { applyCardActionLocally, type CardActionDetail } from './cardActions.js';
import { acceptGoalChallenge } from './goalChallenge.js';
import { prepareOutbound, signBodies } from './attachments.js';
import {
  ensureThread,
  newClientMessageId,
  queueMessageOutbox,
  scopesForCard,
  wireIso,
} from './threadShared.js';

type MessageBody = Record<string, unknown>;

export type ThreadMessageDto = {
  id: string;
  btMessageId: string;
  sender: 'trainer' | 'client' | 'system';
  kind: 'text' | 'card';
  cardType: CardType | null;
  body: MessageBody;
  replyToBtId: string | null;
  clientAction: string | null;
  delivery: 'queued' | 'sent' | 'failed';
  createdAt: string;
  readAt: string | null;
};

export async function getThreadForUser(userId: string): Promise<{
  link: {
    trainerCode: string;
    trainerName: string | null;
    scopesGranted: string[];
    linkedAt: string;
  } | null;
  threadId: string | null;
  btThreadId: string | null;
  unreadCount: number;
  messages: ThreadMessageDto[];
} | null> {
  const link = await activeLink(userId);

  const { data: thread } = link
    ? await supabase
      .from('trainer_threads')
      .select('id, bt_thread_id')
      .eq('trainer_link_id', link.id)
      .is('closed_at', null)
      .maybeSingle()
    : { data: null };

  const { data: state } = await supabase
    .from('trainer_thread_state')
    .select('unread_count')
    .eq('user_id', userId)
    .maybeSingle();

  let messages: ThreadMessageDto[] = [];
  if (thread?.id) {
    const { data, error } = await supabase
      .from('trainer_messages')
      .select('*')
      .eq('thread_id', thread.id)
      .eq('deleted_for_client', false)
      .order('created_at', { ascending: true })
      .limit(200);
    if (error) {
      logger.error({ err: error, userId }, '[bridge] could not list thread messages');
    } else {
      messages = await signBodies((data ?? []).map(rowToDto));
    }
  }

  return {
    link: link
      ? {
          trainerCode: link.trainer_code,
          trainerName: link.trainer_name,
          scopesGranted: link.scopes_granted,
          linkedAt: link.linked_at,
        }
      : null,
    threadId: thread?.id ?? null,
    btThreadId: thread?.bt_thread_id ?? null,
    unreadCount: Number(state?.unread_count ?? 0),
    messages,
  };
}

export async function sendThreadText(
  userId: string,
  text: string,
  replyToBtId: string | null = null,
  attachmentsInput: unknown = null,
): Promise<{ ok: true; message: ThreadMessageDto } | { ok: false; status: number; code: string; detail: string }> {
  const trimmed = text.trim();
  const attachments = await prepareOutbound(userId, attachmentsInput);
  if (!Array.isArray(attachments)) return { ok: false, status: 400, code: 'bad_attachment', detail: attachments.error };
  if (!trimmed && attachments.length === 0) return { ok: false, status: 400, code: 'bad_request', detail: 'Text is required' };
  if (trimmed.length > 4000) return { ok: false, status: 400, code: 'bad_request', detail: 'Text is too long' };

  const link = await activeLink(userId);
  if (!link?.bt_link_id) {
    return { ok: false, status: 403, code: 'not_linked', detail: 'There is no trainer to message' };
  }

  const btThreadId = await resolveBtThreadId(link);
  if (!btThreadId) {
    return { ok: false, status: 500, code: 'thread_missing', detail: 'Could not open the thread' };
  }

  const threadId = await ensureThread(link, btThreadId);
  if (!threadId) {
    return { ok: false, status: 500, code: 'thread_missing', detail: 'Could not open the thread' };
  }

  let replyTo: string | null = null;
  if (replyToBtId) {
    const { data: quoted } = await supabase
      .from('trainer_messages')
      .select('bt_message_id')
      .eq('thread_id', threadId)
      .eq('bt_message_id', replyToBtId)
      .maybeSingle();
    replyTo = (quoted?.bt_message_id as string | undefined) ?? null;
  }

  const btMessageId = newClientMessageId();
  const createdAt = new Date().toISOString();
  const body: MessageBody = {
    text: trimmed || null,
    title: null,
    minutes: null,
    protein_g: null,
    kcal: null,
    image_url: null,
    recipe_id: null,
    holo_recipe_id: null,
    plan_id: null,
    days: null,
    meals: null,
    fridge_meals: null,
    items: null,
    meals_logged: null,
    steps: null,
    active_minutes: null,
    workouts: null,
    note: null,
    ...(attachments.length ? { attachments } : {}),
  };

  const { data: inserted, error } = await supabase
    .from('trainer_messages')
    .insert({
      user_id: userId,
      thread_id: threadId,
      bt_message_id: btMessageId,
      sender: 'client',
      kind: 'text',
      card_type: null,
      body,
      reply_to_bt_id: replyTo,
      delivery: 'queued',
      created_at: createdAt,
    })
    .select('*')
    .single();

  if (error || !inserted) {
    logger.error({ err: error, userId }, '[bridge] could not store client message');
    return { ok: false, status: 500, code: 'send_failed', detail: 'Could not send the message' };
  }

  const eventId = ulid();
  const wirePayload = {
    message_id: btMessageId,
    thread_id: btThreadId,
    sender: 'client',
    kind: 'text',
    card_type: null,
    body,
    reply_to_id: replyTo,
    client_action: null,
    created_at: wireIso(createdAt),
  };

  await queueMessageOutbox({
    userId,
    messageId: inserted.id as string,
    eventType: 'message.created',
    wire: {
      event_id: eventId,
      aggregate_type: 'message',
      aggregate_id: btMessageId,
      aggregate_version: 1,
      scopes: [],
    },
    payload: wirePayload,
  });

  return { ok: true, message: (await signBodies([rowToDto(inserted)]))[0]! };
}

export async function markThreadRead(
  userId: string,
  messageIds?: string[],
): Promise<{ ok: true; marked: number } | { ok: false; status: number; code: string; detail: string }> {
  const link = await activeLink(userId);
  if (!link?.bt_link_id) {
    return { ok: false, status: 403, code: 'not_linked', detail: 'There is no trainer linked' };
  }

  const { data: thread } = await supabase
    .from('trainer_threads')
    .select('id, bt_thread_id')
    .eq('user_id', userId)
    .is('closed_at', null)
    .maybeSingle();
  if (!thread?.bt_thread_id) {
    return { ok: true, marked: 0 };
  }

  let query = supabase
    .from('trainer_messages')
    .select('id, bt_message_id, read_at')
    .eq('thread_id', thread.id)
    .eq('sender', 'trainer')
    .is('read_at', null);
  if (messageIds?.length) {
    query = query.in('bt_message_id', messageIds);
  }
  const { data: unread, error } = await query;
  if (error) {
    logger.error({ err: error, userId }, '[bridge] could not load unread messages');
    return { ok: false, status: 500, code: 'read_failed', detail: 'Could not mark messages read' };
  }
  const ids = (unread ?? []).map((m) => m.bt_message_id as string);
  if (ids.length === 0) {
    await supabase.from('trainer_thread_state').upsert(
      { user_id: userId, unread_count: 0, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
    return { ok: true, marked: 0 };
  }

  const readAt = new Date().toISOString();
  await supabase
    .from('trainer_messages')
    .update({ read_at: readAt })
    .eq('thread_id', thread.id)
    .in('bt_message_id', ids);

  await supabase.from('trainer_thread_state').upsert(
    {
      user_id: userId,
      thread_id: thread.id,
      unread_count: 0,
      updated_at: readAt,
    },
    { onConflict: 'user_id' },
  );

  const anchorId = (unread ?? [])[0]?.id as string;
  const eventId = ulid();
  await queueMessageOutbox({
    userId,
    messageId: anchorId,
    eventType: 'message.read',
    wire: {
      event_id: eventId,
      aggregate_type: 'thread',
      aggregate_id: thread.bt_thread_id,
      aggregate_version: 1,
      scopes: [],
    },
    payload: {
      message_ids: ids,
      reader: 'client',
      read_at: wireIso(readAt),
    },
  });

  return { ok: true, marked: ids.length };
}

/** The card.acted detail on the wire: one day, or every day when a plan went to several. */
export function cardActedWireDetail(detail: CardActionDetail | null) {
  if (detail === null) return null;
  return {
    day: detail.day ?? detail.days?.[0] ?? null,
    meal: detail.meal,
    item_name: detail.itemName ?? (detail.itemNames?.length === 1 ? detail.itemNames[0]!.slice(0, 120) : null),
    ...(detail.days && detail.days.length > 1 ? { days: detail.days.slice(0, 14) } : {}),
  };
}

export async function performCardAction(
  userId: string,
  btMessageId: string,
  action: ClientAction,
  detail: CardActionDetail | null,
): Promise<{ ok: true } | { ok: false; status: number; code: string; detail: string }> {
  const parsed = ClientAction.safeParse(action);
  if (!parsed.success) {
    return { ok: false, status: 400, code: 'bad_request', detail: 'Unknown action' };
  }

  const link = await activeLink(userId);
  if (!link?.bt_link_id) {
    return { ok: false, status: 403, code: 'not_linked', detail: 'There is no trainer linked' };
  }

  const { data: message, error } = await supabase
    .from('trainer_messages')
    .select('*')
    .eq('user_id', userId)
    .eq('bt_message_id', btMessageId)
    .maybeSingle();
  if (error || !message) {
    return { ok: false, status: 404, code: 'not_found', detail: 'That message is not here' };
  }
  if (message.kind !== 'card') {
    return { ok: false, status: 400, code: 'bad_request', detail: 'That message is not a card' };
  }
  if (message.client_action) {
    return { ok: true };
  }

  const body = message.body as Record<string, unknown>;
  const isGoal = message.card_type === 'macro_goal';
  if (isGoal !== (parsed.data === 'accepted_goal') && parsed.data !== 'dismissed') {
    return { ok: false, status: 400, code: 'bad_request', detail: 'That action does not fit this card' };
  }
  try {
    if (parsed.data === 'accepted_goal') {
      // The client's own day (YYYY-MM-DD from the app) is the first day that counts.
      await acceptGoalChallenge(userId, btMessageId, body, link.trainer_name ?? null, detail?.day ?? null);
    } else {
      await applyCardActionLocally(userId, body, message.card_type as string | null, parsed.data, detail);
    }
  } catch (err) {
    logger.error({ err, userId, btMessageId }, '[bridge] card action failed locally');
    return { ok: false, status: 500, code: 'action_failed', detail: 'Could not apply that action' };
  }

  const actedAt = new Date().toISOString();
  await supabase
    .from('trainer_messages')
    .update({ client_action: parsed.data })
    .eq('id', message.id);

  const eventId = ulid();
  await queueMessageOutbox({
    userId,
    messageId: message.id as string,
    eventType: 'card.acted',
    wire: {
      event_id: eventId,
      aggregate_type: 'message',
      aggregate_id: btMessageId,
      aggregate_version: 1,
      scopes: [],
    },
    payload: {
      message_id: btMessageId,
      action: parsed.data,
      detail: cardActedWireDetail(detail),
      acted_at: wireIso(actedAt),
    },
  });

  return { ok: true };
}

async function resolveBtThreadId(link: TrainerLink): Promise<string | null> {
  const { data: thread } = await supabase
    .from('trainer_threads')
    .select('bt_thread_id')
    .eq('trainer_link_id', link.id)
    .maybeSingle();
  if (thread?.bt_thread_id) return thread.bt_thread_id as string;
  // LEGRAM uses the link id as the stable thread key until the first trainer message arrives.
  return link.bt_link_id;
}

function rowToDto(row: Record<string, unknown>): ThreadMessageDto {
  return {
    id: row.id as string,
    btMessageId: row.bt_message_id as string,
    sender: row.sender as ThreadMessageDto['sender'],
    kind: row.kind as ThreadMessageDto['kind'],
    cardType: (row.card_type as CardType | null) ?? null,
    body: row.body as MessageBody,
    replyToBtId: (row.reply_to_bt_id as string | null) ?? null,
    clientAction: (row.client_action as string | null) ?? null,
    delivery: row.delivery as ThreadMessageDto['delivery'],
    createdAt: row.created_at as string,
    readAt: (row.read_at as string | null) ?? null,
  };
}

export { scopesForCard };
