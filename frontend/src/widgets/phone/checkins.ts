/**
 * Check-in taps from the Lock Screen widget (mockup 7). The widget never
 * reaches the server, so a tap waits in the App Group. On the next open it is
 * saved through the check-in store (Idempotency-Key `checkin:<day>`; the
 * first answer for an evening stands, wherever it came from) and dropped once
 * the server has that evening. A tap is applied only for the account the
 * widget showed; one left over from another account waits for it, and any tap
 * older than the check-in history is let go.
 */

import { CHECKIN_OUTCOMES, type CheckinOutcome } from '@/checkin/checkin';
import { useCheckinStore } from '@/checkin/useCheckinStore';

export interface PendingCheckinTap {
  day: string;
  outcome: string;
  owner: string;
  timestamp: number;
}

export interface PendingCheckinsIO {
  peek(): PendingCheckinTap[];
  /** Keys are "owner|day". */
  remove(keys: string[]): void;
  /** The days among `days` the server has for the account; null when it could not be asked. */
  stored(userId: string, days: string[]): Promise<Set<string> | null>;
}

/** The check-in history the app reads (useCheckinStore). */
export const PENDING_MAX_AGE_MS = 8 * 86_400_000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function defaultIO(): PendingCheckinsIO {
  const sync = require('../../../modules/holo-widget-sync');
  return {
    peek: () => sync.peekPendingCheckins(),
    remove: (keys) => sync.removePendingCheckins(keys),
    async stored(userId, days) {
      try {
        const { supabase } = require('@/services/supabase');
        const { data, error } = await supabase.from('holo_checkins').select('day').eq('user_id', userId).in('day', days);
        if (error) throw error;
        return new Set(((data ?? []) as { day: string }[]).map((r) => r.day));
      } catch {
        return null;
      }
    },
  };
}

let running: Promise<void> | null = null;

/** Saves the account's waiting taps; a second call while one runs joins it. */
export function syncPendingCheckins(userId: string | null | undefined, io?: PendingCheckinsIO, now: number = Date.now()): Promise<void> {
  if (!userId) return Promise.resolve();
  if (running) return running;
  running = run(userId, io, now).finally(() => {
    running = null;
  });
  return running;
}

async function run(userId: string, io: PendingCheckinsIO | undefined, now: number): Promise<void> {
  let port: PendingCheckinsIO;
  let taps: PendingCheckinTap[];
  try {
    port = io ?? defaultIO();
    taps = port.peek();
  } catch {
    return;
  }
  if (taps.length === 0) return;

  const drop: string[] = [];
  const mine = new Map<string, CheckinOutcome>();
  for (const tap of [...taps].sort((a, b) => a.timestamp - b.timestamp)) {
    const key = `${tap.owner}|${tap.day}`;
    const outcome = tap.outcome as CheckinOutcome;
    if (!DAY.test(tap.day) || !CHECKIN_OUTCOMES.includes(outcome) || now - tap.timestamp > PENDING_MAX_AGE_MS) {
      drop.push(key);
      continue;
    }
    if (tap.owner === userId && !mine.has(tap.day)) mine.set(tap.day, outcome);
  }

  for (const [day, outcome] of mine) await useCheckinStore.getState().record(userId, day, outcome);
  if (mine.size > 0) {
    const stored = await port.stored(userId, [...mine.keys()]);
    for (const day of mine.keys()) if (stored?.has(day)) drop.push(`${userId}|${day}`);
  }
  if (drop.length === 0) return;
  try {
    port.remove(drop);
  } catch {
    /* native module gone mid-run: the taps stay for the next open */
  }
}
