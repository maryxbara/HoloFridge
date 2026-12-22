/**
 * The one place expo-notifications is loaded from.
 *
 * Since SDK 53, importing expo-notifications on Android inside Expo Go throws
 * while the module is still evaluating (its push-token auto-registration runs
 * at import time and Expo Go no longer ships Android remote notifications).
 * A static `import` anywhere in the startup graph therefore takes the whole app
 * down before the first screen renders. Loading it here, on first use and
 * behind a try/catch, turns that into "no notifications in this runtime" —
 * which is also what a development build or a store build never hits.
 *
 * Returns null when the module cannot be loaded. Callers treat null the same
 * way they already treat a thrown call: nothing is scheduled, nothing is asked.
 */

import type * as ExpoNotifications from 'expo-notifications';

export type NotificationsModule = typeof ExpoNotifications;

let loaded: NotificationsModule | null | undefined;

export function loadNotifications(): NotificationsModule | null {
  if (loaded !== undefined) return loaded;
  try {
    loaded = require('expo-notifications') as NotificationsModule;
  } catch (error) {
    loaded = null;
    console.log('[Notifications] expo-notifications unavailable here:', (error as Error).message);
  }
  return loaded;
}
