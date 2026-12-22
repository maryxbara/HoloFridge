/**
 * Trainer-sponsored Standard.
 *
 * A client linked to a LEGRAM Coach trainer (a live, Best Trainer-confirmed
 * row in `trainer_links`) uses Holo on Standard for as long as that trainer
 * pays for LEGRAM: Best Trainer answers per link (bridge/bestTrainer.ts
 * btSponsor). When the trainer stops paying, the answer turns false and the
 * client is back on Free with the next read. It only ever lifts Free to
 * Standard; the client's own Standard or Premium always wins, so a linked
 * client can buy Premium and keep the trainer.
 *
 * When Best Trainer cannot be reached, the last answer stands; with no answer
 * yet, a link made in the last 30 days counts as sponsored (the first month is
 * the trainer's promise), an older one does not.
 */

import { supabase } from '../config/supabase.js';
import { btSponsor } from '../bridge/bestTrainer.js';
import { logger } from './logger.js';

const LINK_TTL_MS = 2 * 60 * 1000;
const SPONSOR_TTL_MS = 30 * 60 * 1000;
const FIRST_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

type Link = { btLinkId: string; linkedAt: string } | null;
const links = new Map<string, { link: Link; at: number }>();
const answers = new Map<string, { sponsored: boolean; at: number }>();

export function forgetTrainerSponsor(userId: string): void {
  const hit = links.get(userId);
  if (hit?.link) answers.delete(hit.link.btLinkId);
  links.delete(userId);
}

async function liveLink(userId: string): Promise<Link> {
  const hit = links.get(userId);
  if (hit && Date.now() - hit.at < LINK_TTL_MS) return hit.link;
  const { data, error } = await supabase
    .from('trainer_links')
    .select('bt_link_id, linked_at')
    .eq('user_id', userId)
    .is('revoked_at', null)
    .not('bt_link_id', 'is', null)
    .limit(1);
  if (error) throw error;
  const row = Array.isArray(data) ? (data[0] as { bt_link_id: string; linked_at: string } | undefined) : undefined;
  const link: Link = row ? { btLinkId: row.bt_link_id, linkedAt: row.linked_at } : null;
  links.set(userId, { link, at: Date.now() });
  return link;
}

/** True while the user's trainer pays for LEGRAM Coach. Never throws. */
export async function hasTrainerSponsor(userId: string): Promise<boolean> {
  let link: Link;
  try {
    link = await liveLink(userId);
  } catch (err) {
    logger.warn({ err, userId }, 'trainerSponsor: link read failed, no sponsorship applied');
    return false;
  }
  if (!link) return false;

  const cached = answers.get(link.btLinkId);
  if (cached && Date.now() - cached.at < SPONSOR_TTL_MS) return cached.sponsored;

  const res = await btSponsor(link.btLinkId);
  if (res.ok) {
    answers.set(link.btLinkId, { sponsored: res.data.sponsored, at: Date.now() });
    return res.data.sponsored;
  }
  if (res.status === 409) {
    // Best Trainer no longer knows the link: nobody is paying for it.
    answers.set(link.btLinkId, { sponsored: false, at: Date.now() });
    return false;
  }
  logger.warn({ status: res.status, userId }, 'trainerSponsor: Best Trainer did not answer');
  if (cached) return cached.sponsored;
  return Date.now() - Date.parse(link.linkedAt) < FIRST_MONTH_MS;
}
