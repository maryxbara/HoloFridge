/**
 * The weekly check-in, answered in Holo's Coach space (contract 1.2,
 * `checkin.created` under `checkin.weekly`). Energy, sleep and stress from 1
 * to 5 and an optional note — the same three questions as the LEGRAM client
 * page — and nothing else: no meals, no fridge, no times. Sent only while the
 * client shares check-ins with the trainer (Trainer → Sharing, off by default).
 */
import { activeLink } from '../bridge/links.js';
import { enqueueEvent } from '../bridge/outbox.js';

export const CHECKIN_SCOPE = 'checkin.weekly' as const;

export interface CheckinBody { week_start: string; energy: number | null; sleep: number | null; stress: number | null; note: string | null }

const score = (v: unknown): number | null | undefined =>
  v === null || v === undefined ? null : Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5 ? (v as number) : undefined;

/** The body as the contract takes it, or null when it is not a check-in. */
export function readCheckin(raw: unknown): CheckinBody | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const week = typeof b.week_start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.week_start) ? b.week_start : null;
  const energy = score(b.energy), sleep = score(b.sleep), stress = score(b.stress);
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) || null : b.note == null ? null : undefined;
  if (!week || energy === undefined || sleep === undefined || stress === undefined || note === undefined) return null;
  if (energy === null && sleep === null && stress === null && note === null) return null;
  return { week_start: week, energy, sleep, stress, note };
}

/** 'sent' | 'not_shared' | 'not_linked' | 'failed' */
export async function sendCheckin(userId: string, body: CheckinBody): Promise<'sent' | 'not_shared' | 'not_linked' | 'failed'> {
  const link = await activeLink(userId);
  if (!link?.bt_link_id) return 'not_linked';
  if (!(link.scopes_granted ?? []).includes(CHECKIN_SCOPE)) return 'not_shared';
  const eventId = await enqueueEvent({
    eventType: 'checkin.created',
    aggregate: { type: 'client', id: link.bt_client_id ?? link.holo_user_ref, version: 1 },
    linkId: link.bt_link_id,
    scopes: [CHECKIN_SCOPE],
    payload: body as unknown as Record<string, unknown>,
  });
  return eventId ? 'sent' : 'failed';
}
