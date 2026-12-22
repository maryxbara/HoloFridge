/**
 * The decision behind the Evening Brief's time picker.
 *
 * The two platforms hand back different event streams: Android opens a dialog
 * that owns its own dismissal and reports once, iOS keeps a spinner mounted and
 * reports on every tick. Both can also report no value at all — a dismissed
 * dialog, or the same time the user already had — and neither of those is worth
 * a write. Kept out of the screen so the platform split is checkable without a
 * renderer.
 */

import { Platform } from 'react-native';

export interface BriefTimeChange {
  /** Whether the picker should be taken off screen in response to this event. */
  closePicker: boolean;
  /** The `HH:MM` to persist, or null when this event changes nothing. */
  nextTime: string | null;
}

export function resolveBriefTimeChange(
  event: { type?: string },
  date: Date | undefined,
  currentTime: string,
): BriefTimeChange {
  // Android's dialog closes itself; on iOS the spinner stays until dismissed.
  const closePicker = Platform.OS === 'android';

  if (event?.type === 'dismissed' || !date) return { closePicker, nextTime: null };

  const value = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return { closePicker, nextTime: value === currentTime ? null : value };
}
