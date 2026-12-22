/**
 * A finished Coach-space training day, sent to the trainer (contract 1.2,
 * `workout.logged` under `training.sets`). Only while the client shares their
 * sets with the trainer (Trainer → Sharing, off by default); otherwise nothing
 * leaves the phone's server row. One event per day; a re-send replaces the day
 * on Best Trainer's side, never adds to it.
 *
 * Only what the scope grants: the exercise, the set, reps, load. No times of
 * day, no notes, no other part of the day.
 */
import { activeLink } from '../bridge/links.js';
import { enqueueEvent } from '../bridge/outbox.js';
import { logger } from '../utils/logger.js';
import type { TrainingDayRow } from './plan.js';
import type { SetRow } from './store.js';

export const TRAINING_SETS_SCOPE = 'training.sets' as const;

/** The event payload for one day, or null when there is nothing honest to send. */
export function workoutPayload(day: TrainingDayRow, sets: SetRow[], doneAt: string, today: string) {
  const items = new Map((day.items ?? []).filter((i) => i.kind === 'exercise').map((i) => [i.id, i]));
  const rows = sets
    .filter((s) => items.has(s.item_id) && (s.reps !== null || s.kg !== null))
    .map((s) => {
      const item = items.get(s.item_id)!;
      return {
        exercise_ref: String(item.ref_id || item.id).slice(0, 64),
        set_index: Math.min(50, s.set_index + 1),
        reps: s.reps === null ? null : Math.max(0, Math.min(500, Math.round(s.reps))),
        seconds: null,
        load_kg: s.kg === null ? null : Math.max(0, Math.min(1000, s.kg)),
        rpe: null,
      };
    })
    .slice(0, 200);
  return {
    day_ref: day.id,
    plan_version_id: null,
    title: (day.title || '').slice(0, 160),
    day_date: day.date ?? today,
    status: 'done' as const,
    finished_at: doneAt,
    sets: rows,
  };
}

export async function sendWorkoutLogged(userId: string, day: TrainingDayRow, sets: SetRow[], doneAt: string, today: string): Promise<boolean> {
  const link = await activeLink(userId);
  if (!link?.bt_link_id || !(link.scopes_granted ?? []).includes(TRAINING_SETS_SCOPE)) return false;
  const eventId = await enqueueEvent({
    eventType: 'workout.logged',
    aggregate: { type: 'client', id: link.bt_client_id ?? link.holo_user_ref, version: 1 },
    linkId: link.bt_link_id,
    scopes: [TRAINING_SETS_SCOPE],
    payload: workoutPayload(day, sets, doneAt, today) as unknown as Record<string, unknown>,
  });
  if (!eventId) logger.warn({ userId, dayId: day.id }, '[coach] workout.logged could not be queued');
  return !!eventId;
}
