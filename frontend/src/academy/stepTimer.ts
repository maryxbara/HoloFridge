/**
 * Cook step timer (spec 8): counts in the app; when the app leaves the
 * foreground a local notification is set for zero. No server, no AI, and no
 * permission prompt from here: a user who never allowed notifications still
 * sees the timer when coming back.
 */

import { Platform } from 'react-native';
import { loadNotifications } from '@/services/expoNotifications';

/** The channel localNotificationService creates for every Holo local notification. */
const ANDROID_CHANNEL_ID = 'default';

export function secondsLeft(endsAt: number | null, now: number = Date.now()): number {
  return endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Schedules the "timer done" notification; resolves its id, or null when it cannot be set. */
export async function scheduleTimerDone(endsAt: number, title: string, body: string): Promise<string | null> {
  const Notifications = loadNotifications();
  const seconds = secondsLeft(endsAt);
  if (!Notifications || seconds <= 0) return null;
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { holoType: 'academy_timer' }, ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false, ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}) },
    });
  } catch {
    return null;
  }
}

export async function cancelTimerDone(id: string | null): Promise<void> {
  const Notifications = loadNotifications();
  if (!Notifications || !id) return;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}
