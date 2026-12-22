/**
 * Meal photo purge (A6 Privacy, B3.3, R-answers Q4: BullMQ job, not pg_cron).
 *
 * Photos are deleted 30 days after `eaten_at` through the Storage API and
 * `meals.photo_path` is set to null. The meal row and its numbers stay. Runs
 * daily; idempotent, so an extra run after a redeploy costs nothing. Uses the
 * shared queue when Redis is there, inline otherwise (same as the other jobs).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { enqueueJob, registerWorker } from './queue.js';

export const MEAL_PHOTO_RETENTION_DAYS = 30;
export const MEAL_PHOTO_PURGE_QUEUE = 'meal-photo-purge';
const BATCH = 200;
const BUCKET = 'meal-photos';

export interface PurgeDeps {
  supabase?: any;
  now?: () => Date;
}

export async function runMealPhotoPurge(deps: PurgeDeps = {}): Promise<{ purged: number; failed: number }> {
  const db = deps.supabase ?? defaultSupabase;
  const cutoff = new Date((deps.now ?? (() => new Date()))().getTime() - MEAL_PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let purged = 0;
  let failed = 0;

  const { data: rows, error } = await db.from('meals').select('id, photo_path').not('photo_path', 'is', null).lt('eaten_at', cutoff).limit(BATCH);
  if (error) {
    logger.warn({ code: error.code }, 'meal photo purge: could not list meals');
    return { purged, failed };
  }
  const list: { id: string; photo_path: string }[] = (rows ?? []).filter((r: any) => typeof r.photo_path === 'string');
  if (list.length === 0) return { purged, failed };

  const { error: rmErr } = await db.storage.from(BUCKET).remove(list.map((r) => r.photo_path));
  if (rmErr) {
    // Storage refused the batch; keep the paths so the next run tries again.
    logger.warn({ count: list.length }, 'meal photo purge: storage remove failed');
    return { purged, failed: list.length };
  }

  const { error: upErr } = await db
    .from('meals')
    .update({ photo_path: null })
    .in(
      'id',
      list.map((r) => r.id),
    );
  if (upErr) {
    logger.warn({ code: upErr.code }, 'meal photo purge: photo_path not cleared');
    failed = list.length;
  } else {
    purged = list.length;
  }
  if (purged > 0) logger.info({ purged, retentionDays: MEAL_PHOTO_RETENTION_DAYS }, 'Purged expired meal photos');
  return { purged, failed };
}

/** Register the worker and schedule a daily run (first one a minute after boot). */
export function scheduleMealPhotoPurge(): void {
  registerWorker(MEAL_PHOTO_PURGE_QUEUE, async () => {
    await runMealPhotoPurge();
  });
  const kick = () => {
    enqueueJob(MEAL_PHOTO_PURGE_QUEUE, {}, { jobId: `purge-${new Date().toISOString().slice(0, 10)}` }).catch((err) => {
      logger.warn({ err: (err as Error)?.name }, 'meal photo purge enqueue failed');
    });
  };
  setTimeout(() => {
    kick();
    setInterval(kick, 24 * 60 * 60 * 1000);
  }, 60_000);
  logger.info({ retentionDays: MEAL_PHOTO_RETENTION_DAYS }, 'Meal photo purge scheduled');
}
