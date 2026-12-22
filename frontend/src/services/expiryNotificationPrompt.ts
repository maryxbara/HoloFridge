/**
 * The one place notifications are asked for outside Settings.
 *
 * An expiry date is a promise to warn someone before food goes off, so the first
 * one they save is the first moment the permission buys them anything. That is
 * why the request lives here rather than on the launch screen, where it was
 * asked for before the app had done anything that needed it.
 *
 * Saving the item is the context, so there is no message in front of the system
 * dialog and nothing to dismiss. It happens at most once ever: the flag is
 * written before the prompt, so a decline, a crash, or a request that never
 * reached the OS all count as asked. Settings is the way back for anyone who
 * says no.
 */

import { Platform } from 'react-native';

import { STORAGE_KEYS } from '@/config/constants';
import { loadNotifications } from '@/services/expoNotifications';

/**
 * Device storage, reached lazily. `@/utils/storage` imports AsyncStorage at
 * module scope and this module is imported by the inventory store, so importing
 * it eagerly would put the native storage module in that graph — the same reason
 * services/aiConsentGate.ts reaches for it this way.
 */
function deviceStorage() {
  const { getStorage } = require('@/utils/storage');
  return getStorage();
}

/** The user's own preference, read lazily to keep the store graph acyclic. */
function notificationsWanted(): boolean {
  try {
    const { useUserStore } = require('@/store/useUserStore');
    return useUserStore.getState().settings?.notificationsEnabled !== false;
  } catch {
    return false;
  }
}

/**
 * Ask for notification permission, if this is the first expiry date ever saved
 * and there is still something to ask. Never throws, and never blocks the save.
 */
export async function requestNotificationsForFirstExpiry(): Promise<void> {
  if (Platform.OS === 'web') return;

  const storage = deviceStorage();

  try {
    if (await storage.getItem(STORAGE_KEYS.EXPIRY_NOTIFICATION_ASK)) return;
  } catch {
    // An unreadable flag is treated as already asked. A prompt that might be the
    // second one is worse than a reminder the user can still switch on himself.
    return;
  }

  // Someone who turned notifications off has answered this question already.
  if (!notificationsWanted()) return;

  // No module, no prompt — and the once-ever flag stays unset for a runtime
  // that can ask.
  const Notifications = loadNotifications();
  if (!Notifications) return;

  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    // Nothing to gain: already granted, or the OS is finished asking. Neither
    // consumes the one prompt this path is allowed.
    if (status === 'granted' || canAskAgain === false) return;
  } catch {
    return;
  }

  try {
    await storage.setItem(STORAGE_KEYS.EXPIRY_NOTIFICATION_ASK, 'true');
  } catch {
    // Without a durable flag this would ask again on the next save, so don't ask.
    return;
  }

  try {
    await Notifications.requestPermissionsAsync();
  } catch (error) {
    console.warn('[Notifications] Expiry permission request failed:', error);
  }
}
