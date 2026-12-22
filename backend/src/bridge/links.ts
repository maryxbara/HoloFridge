/**
 * The link: one client, one trainer, and the scopes the client agreed to.
 *
 * A link is the consent (contract §2.3). It is created here, in Holo, because
 * this is where the client reads what each scope is for and taps agree — and it
 * can be revoked from either side. Nothing about a plan, a summary or a recipe
 * moves without a live row in `trainer_links`.
 */

import { randomBytes } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { forgetTrainerSponsor } from '../utils/trainerSponsor.js';
import { invalidateUserPlan } from '../utils/userTier.js';
import { btLink, btUnlink, logBtFailure } from './bestTrainer.js';
import { CONSENT_VERSION, SCOPES, type Scope, isScope } from './contract.js';

export interface TrainerLink {
  id: string;
  user_id: string;
  trainer_code: string;
  trainer_name: string | null;
  bt_link_id: string | null;
  bt_client_id: string | null;
  holo_user_ref: string;
  consent_version: string;
  scopes_granted: string[];
  scopes_denied: string[];
  linked_at: string;
  revoked_at: string | null;
}

/**
 * The scopes Holo can honestly ask for today.
 *
 * Narrower than the contract's list on purpose. `activity.daily_summary`,
 * `sleep.daily_summary` and `weight.daily` are real scopes that Best Trainer
 * accepts, but Holo has no data behind any of them: there is no movement
 * tracking, no sleep and no weight anywhere in the schema. Offering a toggle that
 * grants a scope nothing will ever be sent under is asking for a consent we do
 * not honour, so the Trainer screen shows them disabled and the server refuses
 * them if a crafted request names one.
 *
 * `nutrition.daily_summary` joined the list with contract 1.1, which made the
 * macros and the meal count nullable: the day's kcal is a figure Holo really has,
 * and it is now sendable without inventing the four it does not.
 *
 * The rest come back with Holo Sport, together with the data. Adding one here is
 * then the whole change on this side.
 */
export const GRANTABLE_SCOPES: readonly Scope[] = [
  'training_plan.write',
  'meal_plan.write',
  'recipe.write',
  'shopping_list.write',
  'nutrition.daily_summary',
  'meal_plan.read',
  'feedback.read',
];

/**
 * Offered only while coach_space is on: the client's own weigh-in, one per day,
 * which the Coach space stores on the server once they share it (off by default).
 */
export const COACH_SCOPES: readonly Scope[] = ['weight.daily', 'training.sets', 'checkin.weekly'];

/**
 * What a scope change may name: what is grantable now, plus coach scopes the
 * link already holds. With coach_space off a held weight grant can still be kept
 * while other switches change, or dropped; it can never be newly granted.
 */
export function changeableScopes(grantable: readonly Scope[], held: readonly string[]): Scope[] {
  const kept = COACH_SCOPES.filter((s) => held.includes(s) && !grantable.includes(s));
  return [...grantable, ...kept];
}

/** The rest of the contract's scopes: known, valid, and not offered yet. */
export const DEFERRED_SCOPES: readonly Scope[] = SCOPES.filter(
  (s) => !GRANTABLE_SCOPES.includes(s),
);

export type ScopeCheck =
  | { ok: true; scopes: Scope[] }
  | { ok: false; reason: 'unknown_scope' | 'not_grantable' | 'empty'; detail: string };

/**
 * Validate what the client asked to grant.
 *
 * A name outside the contract's list fails the whole grant rather than being
 * filtered out: contract §2.3 is explicit that it means the two sides disagree
 * about what is being asked, and quietly granting the subset that parsed would
 * hide that from the one person it matters to.
 *
 * At least one scope, matching Best Trainer's `LinkRequest.scopes.min(1)`. A
 * client who grants nothing has not linked; they have declined.
 */
export function checkScopes(requested: unknown, grantable: readonly Scope[] = GRANTABLE_SCOPES): ScopeCheck {
  if (!Array.isArray(requested)) {
    return { ok: false, reason: 'empty', detail: 'scopes must be an array' };
  }

  const seen = new Set<string>();
  for (const raw of requested) {
    if (typeof raw !== 'string') {
      return { ok: false, reason: 'unknown_scope', detail: 'scopes must be strings' };
    }
    if (!isScope(raw)) {
      return { ok: false, reason: 'unknown_scope', detail: `${raw} is not a scope in this contract` };
    }
    if (!grantable.includes(raw)) {
      return { ok: false, reason: 'not_grantable', detail: `${raw} is not available in this version` };
    }
    seen.add(raw);
  }

  if (seen.size === 0) {
    return { ok: false, reason: 'empty', detail: 'a link needs at least one scope' };
  }
  // Emitted in the contract's own order so two identical grants store identically.
  return { ok: true, scopes: SCOPES.filter((s) => seen.has(s)) };
}

/**
 * Holo's opaque reference for a client, and the only thing that identifies them
 * on the Best Trainer side.
 *
 * Deliberately not the `auth.users` uuid. That id is in our logs, our storage
 * paths and our error reports, and handing the same string to a second controller
 * turns every one of those into a cross-product identifier for the same person.
 * A fresh random ref per link costs nothing and keeps the two records joinable
 * only by us.
 */
export const newHoloUserRef = (): string => `holo_u_${randomBytes(12).toString('base64url')}`;

/** The client's live link, or null. Revoked rows stay; only an active one counts. */
export async function activeLink(userId: string): Promise<TrainerLink | null> {
  const { data, error } = await supabase
    .from('trainer_links')
    .select('*')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .maybeSingle();

  if (error) {
    logger.error({ err: error, userId }, '[bridge] could not read trainer link');
    return null;
  }
  return (data as TrainerLink | null) ?? null;
}

/**
 * The live link for the Trainer screen, telling a failed read apart from "no
 * link". activeLink folds both into null, which the app showed as the trainer
 * having disappeared (and offered a new code) whenever the read hiccuped.
 */
export async function readActiveLink(userId: string): Promise<{ ok: true; link: TrainerLink | null } | { ok: false }> {
  const { data, error } = await supabase
    .from('trainer_links')
    .select('*')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) {
    logger.error({ err: error, userId }, '[bridge] could not read trainer link');
    return { ok: false };
  }
  return { ok: true, link: (data as TrainerLink | null) ?? null };
}

/** Every live link, for the jobs that walk them. */
export async function activeLinks(): Promise<TrainerLink[]> {
  const { data, error } = await supabase
    .from('trainer_links')
    .select('*')
    .is('revoked_at', null)
    .not('bt_link_id', 'is', null);

  if (error) {
    logger.error({ err: error }, '[bridge] could not list trainer links');
    return [];
  }
  return (data ?? []) as TrainerLink[];
}

/** Whether a link carries a scope. The one question every emitter asks. */
export const linkGrants = (link: TrainerLink, scope: Scope): boolean =>
  link.scopes_granted.includes(scope);

export type LinkResult =
  | { ok: true; link: TrainerLink }
  | { ok: false; status: number; code: string; detail: string };

/**
 * Link this client to a trainer.
 *
 * Best Trainer is called first and its answer is what gets stored: it owns the
 * trainer code, so it is the only side that can say whether the code is real, and
 * a row written before that answer would be a link to nobody. Idempotent per
 * client — linking again with a different set of scopes replaces the grant rather
 * than adding a second link, which is what the other side does too.
 *
 * No `link.created` event is queued. Contract §8.1: link events have their own
 * routes, and this side's own events coming back are an echo that Best Trainer
 * logs and discards. The call above *is* the notification.
 */
export async function createLink(args: {
  userId: string;
  trainerCode: string;
  scopes: Scope[];
}): Promise<LinkResult> {
  const existing = await activeLink(args.userId);
  // Re-linking keeps the same reference, so the other side recognises the client
  // rather than creating a second one for the same person.
  const holoUserRef = existing?.holo_user_ref ?? newHoloUserRef();

  const denied = SCOPES.filter((s) => !args.scopes.includes(s));

  // Best Trainer labels the client with this name. Without it the desk shows
  // "Holo client" plus a ref fragment.
  const { data: profile } = await supabase
    .from('users')
    .select('full_name')
    .eq('id', args.userId)
    .maybeSingle();
  const rawName = typeof profile?.full_name === 'string' ? profile.full_name.trim() : '';
  // Name only — never an email local-part or address. Empty means LEGRAM uses Client + initials.
  const clientDisplayName =
    rawName && rawName.toLowerCase() !== 'user' && !rawName.includes('@')
      ? rawName.slice(0, 120)
      : null;

  const result = await btLink({
    trainerCode: args.trainerCode,
    holoUserRef,
    scopes: args.scopes,
    consentVersion: CONSENT_VERSION,
    clientDisplayName,
  });

  if (!result.ok) {
    logBtFailure('link', result);
    // A 400 from the other side is almost always an unknown trainer code, which
    // is the client's typo and not an error to apologise for.
    // Best Trainer raises `conflict` (409) for an unknown trainer code.
    if (result.status === 400 || result.status === 409) {
      return { ok: false, status: 404, code: 'unknown_trainer_code', detail: 'No trainer has that code' };
    }
    return { ok: false, status: 502, code: 'trainer_unreachable', detail: 'Could not reach Best Trainer' };
  }

  const row = {
    user_id: args.userId,
    trainer_code: args.trainerCode,
    // The name the link response carried, which the card reads as "New plan
    // from <name>". Null when the other side predates contract 1.1, and then the
    // app says "your trainer" instead.
    trainer_name: result.data.displayName ?? null,
    bt_link_id: result.data.linkId,
    bt_client_id: result.data.clientId,
    holo_user_ref: holoUserRef,
    consent_version: CONSENT_VERSION,
    scopes_granted: args.scopes,
    scopes_denied: denied,
    linked_at: new Date().toISOString(),
    revoked_at: null,
  };

  // One active link per client is a partial unique index, which an upsert cannot
  // target, so an existing row is updated by id and a new one inserted.
  const { data, error } = existing
    ? await supabase.from('trainer_links').update(row).eq('id', existing.id).select('*').single()
    : await supabase.from('trainer_links').insert(row).select('*').single();

  if (error || !data) {
    logger.error({ err: error, userId: args.userId }, '[bridge] link stored on the other side but not here');
    return { ok: false, status: 500, code: 'link_not_stored', detail: 'Could not save the link' };
  }

  forgetTrainerSponsor(args.userId);
  invalidateUserPlan(args.userId);
  return { ok: true, link: data as TrainerLink };
}

/**
 * Revoke the link, both sides.
 *
 * Holo's row is revoked whether or not Best Trainer answers. A client who taps
 * Disconnect has withdrawn consent, and leaving the link live here because
 * someone else's server was down would keep sending under a consent that no
 * longer exists. Best Trainer stops on its side when the call lands or when it
 * next answers `link_revoked` to something of ours.
 *
 * Revocation is not deletion (§2.3): the row stays, and so does everything
 * already delivered, under each side's own retention rules.
 */
export async function updateLinkScopes(userId: string, scopes: Scope[]): Promise<LinkResult> {
  const link = await activeLink(userId);
  if (!link) {
    return { ok: false, status: 404, code: 'not_linked', detail: 'There is no trainer to update' };
  }

  const { data: profile } = await supabase
    .from('users')
    .select('full_name')
    .eq('id', userId)
    .maybeSingle();
  const rawName = typeof profile?.full_name === 'string' ? profile.full_name.trim() : '';
  const clientDisplayName =
    rawName && rawName.toLowerCase() !== 'user' && !rawName.includes('@')
      ? rawName.slice(0, 120)
      : null;

  const result = await btLink({
    trainerCode: link.trainer_code,
    holoUserRef: link.holo_user_ref,
    scopes,
    consentVersion: CONSENT_VERSION,
    clientDisplayName,
  });
  if (!result.ok) {
    logBtFailure('link.scopes', result);
    if (result.status === 400) {
      return { ok: false, status: 422, code: 'scope_update_failed', detail: 'Could not update scopes. Try reconnecting.' };
    }
    return { ok: false, status: 502, code: 'trainer_unreachable', detail: 'Could not reach Best Trainer' };
  }

  const denied = SCOPES.filter((s) => !scopes.includes(s));
  const { data, error } = await supabase
    .from('trainer_links')
    .update({
      scopes_granted: scopes,
      scopes_denied: denied,
      trainer_name: result.data.displayName ?? link.trainer_name,
    })
    .eq('id', link.id)
    .select('*')
    .single();

  if (error || !data) {
    logger.error({ err: error, userId }, '[bridge] scopes updated remotely but not here');
    return { ok: false, status: 500, code: 'scope_not_stored', detail: 'Could not save updated scopes' };
  }

  return { ok: true, link: data as TrainerLink };
}

export async function revokeLink(userId: string, deleteMessages = false): Promise<LinkResult> {
  const link = await activeLink(userId);
  if (!link) {
    return { ok: false, status: 404, code: 'not_linked', detail: 'There is no trainer to disconnect' };
  }

  const revokedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from('trainer_links')
    .update({ revoked_at: revokedAt })
    .eq('id', link.id)
    .select('*')
    .single();

  if (error || !data) {
    logger.error({ err: error, userId }, '[bridge] could not revoke trainer link');
    return { ok: false, status: 500, code: 'revoke_failed', detail: 'Could not disconnect' };
  }
  forgetTrainerSponsor(userId);
  invalidateUserPlan(userId);

  const { hideSharedCardsOnUnlink, deleteTextsForClient } = await import('./threadShared.js');
  await hideSharedCardsOnUnlink(userId, link.id);
  if (deleteMessages) {
    await deleteTextsForClient(userId, link.id);
  }

  // Drop anything still queued for this link. Contract §2.3: on revocation both
  // sides stop sending immediately and drop pending events.
  if (link.bt_link_id) {
    const { error: dropError } = await supabase
      .from('bridge_outbox')
      .update({ status: 'failed', last_error: 'link revoked' })
      .eq('link_id', link.bt_link_id)
      .eq('status', 'pending');
    if (dropError) {
      logger.warn({ err: dropError, linkId: link.bt_link_id }, '[bridge] could not drop queued events');
    }
    await supabase
      .from('trainer_message_outbox')
      .update({ acked_at: new Date().toISOString(), last_error: 'link revoked' })
      .eq('user_id', userId)
      .is('acked_at', null);
  }

  const result = await btUnlink({ trainerCode: link.trainer_code, holoUserRef: link.holo_user_ref });
  if (!result.ok) {
    // Reported, not surfaced. The consent is withdrawn here, which is the part
    // the client asked for and the part we control.
    logBtFailure('unlink', result);
  }

  return { ok: true, link: data as TrainerLink };
}
