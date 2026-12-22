/**
 * Holo's rhythm (Phase 4): how often Holo speaks up, above the per-type
 * notification switches, which keep working underneath.
 *
 *   quiet    no notifications at all; Home cards (the evening check-in row
 *            included) stay
 *   balanced every type the user switched on, one a day (the default)
 *   close    balanced, plus an 08:00 note on a day an item ends, which then
 *            takes that day's one notification
 *
 * Stored in `user_settings.notification_prefs.rhythm`; a missing or unknown
 * value reads as balanced. Pure: no store, no i18n.
 */

export type HoloRhythm = 'quiet' | 'balanced' | 'close';
export const HOLO_RHYTHMS: readonly HoloRhythm[] = ['quiet', 'balanced', 'close'];
export const DEFAULT_RHYTHM: HoloRhythm = 'balanced';

export function rhythmOf(prefs: { rhythm?: unknown } | null | undefined): HoloRhythm {
  const value = prefs?.rhythm;
  return HOLO_RHYTHMS.includes(value as HoloRhythm) ? (value as HoloRhythm) : DEFAULT_RHYTHM;
}

/** The evening check-in's default time, as stored. */
export const DEFAULT_CHECKIN_TIME = '19:30';

export interface LocalTime {
  hour: number;
  minute: number;
}

/** Nothing is sent from 21:30 until 08:00. */
export const QUIET_FROM: LocalTime = { hour: 21, minute: 30 };
export const QUIET_UNTIL: LocalTime = { hour: 8, minute: 0 };
/** Where a late-evening time is moved to. */
export const LAST_BEFORE_QUIET: LocalTime = { hour: 21, minute: 29 };
/** Close's note on a day an item ends: the first minute out of quiet hours. */
export const ENDS_TODAY_NOTE_TIME: LocalTime = QUIET_UNTIL;

export function formatLocalTime({ hour, minute }: LocalTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** The i18n key for the Profile Notifications row value; null when the master switch is off. */
export function notificationsRowValueKey(enabled: boolean, prefs: { rhythm?: unknown } | null | undefined): string | null {
  return enabled ? `profile.rhythm.options.${rhythmOf(prefs)}.title` : null;
}
