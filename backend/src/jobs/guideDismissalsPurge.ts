/**
 * Guide housekeeping (R-answers Q4: BullMQ, not pg_cron). Dismissals older than
 * 30 days have no effect (the hide window is 7 days) and are deleted; the
 * `page_off:*` markers are kept — they are the user's toggle, not a dismissal.
 * Daily recipe picks older than two days go too.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { enqueueJob, registerWorker } from './queue.js';
import { PAGE_OFF_PREFIX } from '../guide/rules.js';

export const GUIDE_PURGE_QUEUE = 'guide-dismissals-purge';
export const DISMISSAL_RETENTION_DAYS = 30;
export const SUGGESTION_RETENTION_DAYS = 2;

export async function runGuidePurge(deps: { supabase?: any; now?: () => Date } = {}): Promise<{ dismissals: boolean; suggestions: boolean }> {
  const db = deps.supabase ?? defaultSupabase;
  const now = (deps.now ?? (() => new Date()))();
  const dCut = new Date(now.getTime() - DISMISSAL_RETENTION_DAYS * 86400000).toISOString();
  const sCut = new Date(now.getTime() - SUGGESTION_RETENTION_DAYS * 86400000).toISOString().slice(0, 10);

  const { error: dErr } = await db.from('guide_dismissals').delete().lt('dismissed_at', dCut).not('card_type', 'like', `${PAGE_OFF_PREFIX}%`);
  if (dErr) logger.warn({ code: dErr.code }, 'guide dismissals purge failed');
  const { error: sErr } = await db.from('recipe_suggestions_daily').delete().lt('for_date', sCut);
  if (sErr) logger.warn({ code: sErr.code }, 'daily suggestions purge failed');
  return { dismissals: !dErr, suggestions: !sErr };
}

export function scheduleGuidePurge(): void {
  registerWorker(GUIDE_PURGE_QUEUE, async () => {
    await runGuidePurge();
  });
  const kick = () => {
    enqueueJob(GUIDE_PURGE_QUEUE, {}, { jobId: `guide-purge-${new Date().toISOString().slice(0, 10)}` }).catch((err) => {
      logger.warn({ err: (err as Error)?.name }, 'guide purge enqueue failed');
    });
  };
  setTimeout(() => {
    kick();
    setInterval(kick, 24 * 60 * 60 * 1000);
  }, 90_000);
  logger.info('Guide dismissals purge scheduled');
}
