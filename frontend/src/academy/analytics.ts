/**
 * Academy analytics (spec 17, decision 16): the events only the app sees.
 * Completions, Atlas cards, day 21 and the gift are written by the server,
 * where a replayed completion cannot count twice; academy_answer is never
 * sent, since every answer already lives in academy_answers. Rows go to
 * user_events, whose readers outside the Academy skip academy_*. Fire and
 * forget: analytics never block or fail a screen.
 */

import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { localDate } from './lesson';

export type AcademyClientEvent = 'academy_opened' | 'academy_node_started' | 'academy_video_played' | 'academy_premium_locked_tap';

export function trackAcademy(type: AcademyClientEvent, metadata: Record<string, unknown> = {}): void {
  const userId = useAuthStore.getState().session?.user?.id;
  if (!userId) return;
  try {
    void Promise.resolve(supabase.from('user_events').insert({ user_id: userId, event_type: type, occurred_at: new Date().toISOString(), metadata })).catch(() => undefined);
  } catch {
    // analytics never throw into a screen
  }
}

let openedOn: string | null = null;

/** academy_opened once per account and local day. */
export function trackOpened(now: Date = new Date()): void {
  const userId = useAuthStore.getState().session?.user?.id;
  const key = `${userId}|${localDate(now)}`;
  if (!userId || openedOn === key) return;
  openedOn = key;
  trackAcademy('academy_opened');
}

export function resetOpened(): void {
  openedOn = null;
}
