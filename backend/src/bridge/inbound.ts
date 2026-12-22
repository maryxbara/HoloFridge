/**
 * Applying what arrives from Best Trainer.
 *
 * One entry point, `applyEvent`, shared by the push route and the poller, because
 * both paths carry the same events and `event_id` makes the overlap harmless
 * (contract §6). Everything it does is idempotent: a redelivery finds the offer
 * already stored, changes nothing, sends no second notification, and is
 * acknowledged again.
 *
 * A published plan is an offer. This module stores it and tells the client it
 * arrived. It writes nothing into meal_plans, shopping_list_items or
 * training_plan_days — that is ./materialise.ts, and it runs on Accept.
 */

import { copyInbound } from './attachments.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { sendNotification } from '../services/notificationService.js';
import { type TrainerLink } from './links.js';
import {
  type Event,
  type Scope,
  type CardType,
  isScope,
} from './contract.js';
import {
  authorisingScopesForMessage,
  bumpThreadState,
  ensureThread,
  messagePreview,
} from './threadShared.js';

/** What `applyEvent` decided. A rejection carries the reason the sender must read. */
export type ApplyResult = { applied: true } | { applied: false; reason: string };

const ok: ApplyResult = { applied: true };
const no = (reason: string): ApplyResult => ({ applied: false, reason });

/**
 * The scope that authorises a plan of each envelope type.
 *
 * The scope on the event is what the sender claims; this is what the envelope
 * actually needs. Both have to be granted, so a `meal_plan.write` grant cannot
 * carry a training plan in under a mislabelled scope.
 */
const ENVELOPE_SCOPE: Record<'training' | 'meal', Scope> = {
  training: 'training_plan.write',
  meal: 'meal_plan.write',
};

/**
 * Find the link an event belongs to.
 *
 * Looked up by Best Trainer's `link_id`, which is the only identifier the event
 * carries. A revoked link is found and refused rather than missed: the sender
 * needs `link_revoked` so it stops, and silence would read as a network problem
 * worth retrying.
 */
async function linkFor(linkId: string | null): Promise<
  { found: true; link: TrainerLink } | { found: false; revoked: boolean }
> {
  if (!linkId) return { found: false, revoked: false };

  const { data, error } = await supabase
    .from('trainer_links')
    .select('*')
    .eq('bt_link_id', linkId)
    .order('linked_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    logger.error({ err: error, linkId }, '[bridge] could not resolve inbound link');
    return { found: false, revoked: false };
  }
  if (!data) return { found: false, revoked: false };

  const link = data as TrainerLink;
  if (link.revoked_at) return { found: false, revoked: true };
  return { found: true, link };
}

/**
 * Apply one event.
 *
 * `plan.published` is the only type Best Trainer emits (§8.1). The other six are
 * either ours coming back or not queued on that side yet; they are logged,
 * acknowledged and discarded, which is exactly what the other side does with our
 * echoes. Acknowledging is not agreeing.
 */
const INBOUND_ECHO_TYPES = new Set([
  'plan.accepted',
  'plan.declined',
  'link.created',
  'link.revoked',
  'feedback.created',
  'holo.event',
]);

export async function applyEvent(event: Event): Promise<ApplyResult> {
  if (INBOUND_ECHO_TYPES.has(event.event_type)) {
    logger.info(
      { eventType: event.event_type, eventId: event.event_id },
      '[bridge] event acknowledged and discarded',
    );
    return ok;
  }

  if (event.event_type === 'message.created') {
    return applyMessageCreated(event);
  }
  if (event.event_type === 'message.read') {
    return applyMessageRead(event);
  }
  if (event.event_type === 'card.acted') {
    return applyCardActedInbound(event);
  }
  if (event.event_type === 'session.scheduled') {
    return applySessionScheduled(event);
  }

  if (event.event_type !== 'plan.published') {
    logger.info(
      { eventType: event.event_type, eventId: event.event_id },
      '[bridge] event acknowledged and discarded',
    );
    return ok;
  }

  const resolved = await linkFor(event.link_id);
  if (!resolved.found) {
    return no(resolved.revoked ? 'link_revoked' : 'no active link for this link_id');
  }
  const { link } = resolved;

  // Every scope on the event must be one the client granted. A scope we do not
  // recognise fails here too: an unknown name means the two sides disagree.
  for (const claimed of event.scopes) {
    if (!isScope(claimed) || !link.scopes_granted.includes(claimed)) {
      return no(`scope_not_granted: ${claimed}`);
    }
  }

  const envelope = event.payload.envelope;
  const required = ENVELOPE_SCOPE[envelope.type];
  if (!link.scopes_granted.includes(required)) {
    return no(`scope_not_granted: ${required}`);
  }

  // The content hash is stored as it arrived and not recomputed. Verifying it
  // would mean re-serialising by the canonical rules of §1.5 — the envelope's own
  // key order, its numbers as the client typed them — and JSON.parse has already
  // thrown that away, so a hash computed from the parsed object would differ from
  // a correct one and every plan would look tampered with. §1.5 makes verifying
  // optional for exactly this reason.
  const row = {
    user_id: link.user_id,
    trainer_link_id: link.id,
    bt_plan_version_id: event.payload.plan_version_id,
    bt_plan_id: event.payload.plan_id,
    bt_plan_version: event.payload.version,
    envelope,
    content_hash: event.payload.content_hash,
    status: 'pending' as const,
    received_at: new Date().toISOString(),
  };

  // Insert-if-absent, and the returned rows say which it was. On a redelivery
  // nothing comes back, so nothing is overwritten — an offer the client has
  // already accepted or declined must not be reset to pending — and no second
  // notification is sent.
  const { data: inserted, error } = await supabase
    .from('pending_plans')
    .upsert(row, { onConflict: 'user_id,bt_plan_version_id', ignoreDuplicates: true })
    .select('id');

  if (error) {
    logger.error({ err: error, eventId: event.event_id }, '[bridge] could not store pending plan');
    // Not rejected: a rejection tells the sender never to retry, and this is our
    // database having a moment. Left unacknowledged so it is delivered again.
    return no('could not store the offer');
  }

  const isNew = Array.isArray(inserted) && inserted.length > 0;
  if (!isNew) {
    logger.info({ eventId: event.event_id }, '[bridge] plan already stored, acknowledged again');
    return ok;
  }

  await notifyPlanArrived(link, envelope.title, inserted[0].id, envelope.type);
  return ok;
}

/* ── "New plan from your trainer" ────────────────────────────────────────── */

/**
 * The copy, per language.
 *
 * The name is not in it, and cannot be: nothing on the bridge carries the
 * professional's name. `plan.published` has ids and an envelope, no envelope has
 * an author name, and `POST /api/bridge/link` answers `{client_id, link_id}`. So
 * the notification says "your trainer" until Best Trainer adds `display_name` to
 * that response — `withName` is ready for the day it does, and `trainer_links.
 * trainer_name` is where it will be stored.
 *
 * EN and UA are final. The other thirteen are machine-drafted and marked
 * TODO(i18n-review) — they read correctly but have not been checked by a speaker.
 */
const PLAN_ARRIVED: Record<string, {
  generic: string;
  withName: (name: string) => string;
  body: (planTitle: string) => string;
}> = {
  en: {
    generic: 'New plan from your trainer',
    withName: (n) => `New plan from ${n}`,
    body: (t) => `${t} — nothing is added until you accept.`,
  },
  ua: {
    generic: 'Новий план від вашого тренера',
    withName: (n) => `Новий план від ${n}`,
    body: (t) => `${t} — нічого не буде додано, доки ви не погодитесь.`,
  },
  // TODO(i18n-review): drafted, not yet checked by a speaker.
  ru: {
    generic: 'Новый план от вашего тренера',
    withName: (n) => `Новый план от ${n}`,
    body: (t) => `${t} — ничего не добавится, пока вы не примете.`,
  },
  pl: {
    generic: 'Nowy plan od Twojego trenera',
    withName: (n) => `Nowy plan od ${n}`,
    body: (t) => `${t} — nic nie zostanie dodane, dopóki nie zaakceptujesz.`,
  },
  de: {
    generic: 'Neuer Plan von deinem Trainer',
    withName: (n) => `Neuer Plan von ${n}`,
    body: (t) => `${t} — es wird nichts hinzugefügt, bis du zustimmst.`,
  },
  fr: {
    generic: 'Nouveau plan de votre coach',
    withName: (n) => `Nouveau plan de ${n}`,
    body: (t) => `${t} — rien ne sera ajouté avant votre acceptation.`,
  },
  es: {
    generic: 'Nuevo plan de tu entrenador',
    withName: (n) => `Nuevo plan de ${n}`,
    body: (t) => `${t}: no se añadirá nada hasta que lo aceptes.`,
  },
  it: {
    generic: 'Nuovo piano dal tuo trainer',
    withName: (n) => `Nuovo piano da ${n}`,
    body: (t) => `${t} — non verrà aggiunto nulla finché non accetti.`,
  },
  lt: {
    generic: 'Naujas planas nuo jūsų trenerio',
    withName: (n) => `Naujas planas nuo ${n}`,
    body: (t) => `${t} — nieko nebus pridėta, kol nepatvirtinsite.`,
  },
  ro: {
    generic: 'Un plan nou de la antrenorul tău',
    withName: (n) => `Un plan nou de la ${n}`,
    body: (t) => `${t} — nu se adaugă nimic până nu accepți.`,
  },
  nl: {
    generic: 'Nieuw plan van je trainer',
    withName: (n) => `Nieuw plan van ${n}`,
    body: (t) => `${t} — er wordt niets toegevoegd totdat je accepteert.`,
  },
  sv: {
    generic: 'Nytt program från din tränare',
    withName: (n) => `Nytt program från ${n}`,
    body: (t) => `${t} — inget läggs till förrän du godkänner.`,
  },
  da: {
    generic: 'Ny plan fra din træner',
    withName: (n) => `Ny plan fra ${n}`,
    body: (t) => `${t} — der tilføjes ikke noget, før du accepterer.`,
  },
  fi: {
    generic: 'Uusi ohjelma valmentajaltasi',
    withName: (n) => `Uusi ohjelma valmentajalta ${n}`,
    body: (t) => `${t} — mitään ei lisätä ennen kuin hyväksyt.`,
  },
  pt: {
    generic: 'Novo plano do seu treinador',
    withName: (n) => `Novo plano de ${n}`,
    body: (t) => `${t} — nada será adicionado até você aceitar.`,
  },
};

/** The client's own language preference, or English. */
export async function recipientLanguage(userId: string): Promise<string> {
  const { data } = await supabase
    .from('user_settings')
    .select('language')
    .eq('user_id', userId)
    .maybeSingle();
  return (data?.language || 'en').toLowerCase();
}

async function notifyPlanArrived(
  link: TrainerLink,
  planTitle: string,
  pendingPlanId: string,
  planType: 'training' | 'meal',
): Promise<void> {
  const lang = await recipientLanguage(link.user_id);
  const copy = PLAN_ARRIVED[lang] ?? PLAN_ARRIVED.en;
  const title = link.trainer_name ? copy.withName(link.trainer_name) : copy.generic;

  try {
    await sendNotification(link.user_id, 'trainer_plan', title, copy.body(planTitle), {
      // The app routes a tap on `type`; `pendingPlanId` is what the detail screen
      // opens with.
      type: 'trainer_plan',
      pendingPlanId,
      planType,
    });
  } catch (err) {
    // The offer is stored, which is the part that matters. A notification that
    // could not be sent must not turn into a rejected event: the sender would
    // stop, and the client would never see a plan that is sitting right there.
    logger.error({ err, userId: link.user_id }, '[bridge] plan stored but notification failed');
  }
}

/* ── Thread events (LEGRAM → Holo) ───────────────────────────────────────── */

async function applyMessageCreated(event: Extract<Event, { event_type: 'message.created' }>): Promise<ApplyResult> {
  const resolved = await linkFor(event.link_id);
  if (!resolved.found) {
    return no(resolved.revoked ? 'link_revoked' : 'no active link for this link_id');
  }
  const { link } = resolved;

  const payload = event.payload;
  const needed = authorisingScopesForMessage(
    payload.kind,
    payload.card_type,
    event.scopes.filter(isScope),
  );
  for (const scope of needed) {
    if (!link.scopes_granted.includes(scope)) {
      return no(`scope_not_granted: ${scope}`);
    }
  }

  const threadId = await ensureThread(link, payload.thread_id);
  if (!threadId) return no('could not store the message');

  // Dec 2026: the trainer's photos and PDFs are copied into this user's storage
  // on arrival, so they keep opening after LEGRAM's links expire.
  const body = payload.body.attachments?.length
    ? { ...payload.body, attachments: await copyInbound(link.user_id, payload.body.attachments) }
    : payload.body;

  const row = {
    user_id: link.user_id,
    thread_id: threadId,
    bt_message_id: payload.message_id,
    sender: payload.sender,
    kind: payload.kind,
    card_type: payload.card_type,
    body,
    reply_to_bt_id: payload.reply_to_id,
    client_action: payload.client_action,
    delivery: 'sent' as const,
    created_at: payload.created_at,
    delivered_at: payload.created_at,
    read_at: null,
    deleted_for_client: false,
  };

  const { data: inserted, error } = await supabase
    .from('trainer_messages')
    .upsert(row, { onConflict: 'bt_message_id', ignoreDuplicates: true })
    .select('id, sender, kind, card_type, body, created_at');

  if (error) {
    logger.error({ err: error, eventId: event.event_id }, '[bridge] could not store trainer message');
    return no('could not store the message');
  }

  const isNew = Array.isArray(inserted) && inserted.length > 0;
  const stored = isNew ? inserted[0] : null;

  if (payload.sender === 'trainer' && stored) {
    const preview = messagePreview(payload.kind, payload.card_type, payload.body);
    await bumpThreadState({
      userId: link.user_id,
      threadId,
      preview,
      cardType: payload.card_type,
      at: payload.created_at,
      unreadDelta: isNew ? 1 : 0,
    });
    // Push/notify must not hold the signed ack: LEGRAM's tick times out at 10s
    // and would leave message.created pending even though the row is already here.
    if (isNew) {
      void notifyTrainerMessage(link, payload.kind, payload.card_type, payload.body, preview, threadId);
    }
  } else if (payload.sender === 'client' && stored) {
    await supabase
      .from('trainer_messages')
      .update({ delivery: 'sent', delivered_at: payload.created_at })
      .eq('bt_message_id', payload.message_id);
  }

  return ok;
}

async function applyMessageRead(event: Extract<Event, { event_type: 'message.read' }>): Promise<ApplyResult> {
  if (event.payload.reader === 'client') return ok;

  const resolved = await linkFor(event.link_id);
  if (!resolved.found) {
    return no(resolved.revoked ? 'link_revoked' : 'no active link for this link_id');
  }
  const { link } = resolved;

  const { error } = await supabase
    .from('trainer_messages')
    .update({ read_at: event.payload.read_at })
    .eq('user_id', link.user_id)
    .in('bt_message_id', event.payload.message_ids)
    .is('read_at', null);

  if (error) {
    logger.error({ err: error, eventId: event.event_id }, '[bridge] could not apply message.read');
    return no('could not store read state');
  }
  return ok;
}

async function applyCardActedInbound(event: Extract<Event, { event_type: 'card.acted' }>): Promise<ApplyResult> {
  const resolved = await linkFor(event.link_id);
  if (!resolved.found) return ok;

  const { link } = resolved;
  const { error } = await supabase
    .from('trainer_messages')
    .update({ client_action: event.payload.action })
    .eq('user_id', link.user_id)
    .eq('bt_message_id', event.payload.message_id)
    .is('client_action', null);

  if (error) {
    logger.error({ err: error, eventId: event.event_id }, '[bridge] could not apply card.acted echo');
  }
  return ok;
}

const QUIET_FROM = { hour: 21, minute: 30 };
const QUIET_UNTIL = { hour: 8, minute: 0 };

export function localPartsForUser(now: Date, offsetMinutes: number): { hour: number; minute: number; dayKey: string } {
  const shifted = new Date(now.getTime() + offsetMinutes * 60_000);
  return {
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    dayKey: shifted.toISOString().slice(0, 10),
  };
}

export function inQuietHours(parts: { hour: number; minute: number }): boolean {
  const mins = parts.hour * 60 + parts.minute;
  const from = QUIET_FROM.hour * 60 + QUIET_FROM.minute;
  const until = QUIET_UNTIL.hour * 60 + QUIET_UNTIL.minute;
  return mins >= from || mins < until;
}

export async function userOffsetMinutes(userId: string): Promise<number> {
  const { data } = await supabase
    .from('user_settings')
    .select('timezone')
    .eq('user_id', userId)
    .maybeSingle();
  const tz = data?.timezone;
  if (typeof tz !== 'string' || !tz.trim()) return 0;
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' });
    const parts = fmt.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    const match = parts.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (!match) return 0;
    const sign = match[1] === '-' ? -1 : 1;
    const hours = Number(match[2] ?? 0);
    const mins = Number(match[3] ?? 0);
    return sign * (hours * 60 + mins);
  } catch {
    return 0;
  }
}

async function trainerNotifiedToday(userId: string, dayKey: string): Promise<boolean> {
  const start = `${dayKey}T00:00:00.000Z`;
  const end = `${dayKey}T23:59:59.999Z`;
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('type', ['trainer_plan', 'trainer_message'])
    .gte('created_at', start)
    .lte('created_at', end);
  if (error) return false;
  return (count ?? 0) > 0;
}

const MESSAGE_ARRIVED: Record<string, {
  generic: string;
  withName: (name: string) => string;
  body: (preview: string) => string;
}> = {
  en: {
    generic: 'New message from your trainer',
    withName: (n) => `New message from ${n}`,
    body: (p) => p,
  },
  ua: {
    generic: 'Нове повідомлення від вашого тренера',
    withName: (n) => `Нове повідомлення від ${n}`,
    body: (p) => p,
  },
};

async function notifyTrainerMessage(
  link: TrainerLink,
  kind: 'text' | 'card',
  cardType: CardType | null,
  body: { text: string | null; title: string | null },
  preview: string,
  threadId: string,
): Promise<void> {
  const lang = await recipientLanguage(link.user_id);
  const copy = MESSAGE_ARRIVED[lang] ?? MESSAGE_ARRIVED.en;
  const title = link.trainer_name ? copy.withName(link.trainer_name) : copy.generic;
  const now = new Date();
  const offset = await userOffsetMinutes(link.user_id);
  const parts = localPartsForUser(now, offset);
  const alreadyToday = await trainerNotifiedToday(link.user_id, parts.dayKey);

  try {
    await supabase.from('notifications').insert({
      user_id: link.user_id,
      type: 'trainer_message',
      title,
      body: copy.body(preview),
      data: {
        type: 'trainer_message',
        threadId,
        kind,
        cardType,
        preview,
      },
    });
  } catch (err) {
    logger.error({ err, userId: link.user_id }, '[bridge] trainer message notification insert failed');
    return;
  }

  if (alreadyToday || inQuietHours(parts)) return;

  const { data: settingsRow } = await supabase
    .from('user_settings')
    .select('notifications_enabled')
    .eq('user_id', link.user_id)
    .single();
  if (!settingsRow?.notifications_enabled) return;

  const { data: tokens } = await supabase
    .from('push_tokens')
    .select('token')
    .eq('user_id', link.user_id);
  if (!tokens?.length) return;

  try {
    const { enqueuePushBatches } = await import('../jobs/pushBatchWorker.js');
    await enqueuePushBatches(
      tokens.map((t) => ({
        to: t.token,
        title,
        body: copy.body(preview),
        data: { type: 'trainer_message', threadId, kind, cardType, preview },
        sound: 'default' as const,
        badge: 1,
      })),
    );
  } catch (err) {
    logger.error({ err, userId: link.user_id }, '[bridge] trainer message push failed');
  }
}

/**
 * session.scheduled (BRIDGE_CONTRACT §2.9, Dec 2026): the trainer booked, moved,
 * finished or cancelled a session. The newest event for a session is the session
 * as it stands. Shown as "Today 07:00" in Coach; never written to the phone's calendar.
 */
async function applySessionScheduled(event: Extract<Event, { event_type: 'session.scheduled' }>): Promise<ApplyResult> {
  const resolved = await linkFor(event.link_id);
  if (!resolved.found) return no(resolved.revoked ? 'link_revoked' : 'no active link for this link_id');
  const s = event.payload.session;
  const { error } = await supabase.from('coach_sessions').upsert({
    user_id: resolved.link.user_id,
    bt_session_id: s.session_id,
    title: s.title.slice(0, 200),
    starts_at: s.starts_at,
    duration_min: s.duration_min,
    status: s.status,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,bt_session_id' });
  if (error) {
    logger.error({ err: error, eventId: event.event_id }, '[bridge] could not store session.scheduled');
    return no('could not store session');
  }
  return ok;
}
