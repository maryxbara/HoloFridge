/**
 * What the Analytics details rows can do (12 Oct), each an existing feature
 * and each after the user's own tap and a confirm:
 *   freeze        → move the same product in the fridge to the freezer
 *   buy less      → a quiet hint on its shopping row (on the device)
 *   remind sooner → expiry reminders one day earlier (the existing setting)
 *   recipe ideas  → the recipe search for that product
 */

import { Alert } from 'react-native';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { getNotificationPermissionStatus, syncLocalNotifications } from '@/services/localNotificationService';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { useAnalyticsPrefs, type ReminderSource, type ReminderTip } from './useAnalyticsPrefs';

export const MAX_REMIND_DAYS = 7;
export const DEFAULT_REMIND_DAYS = 2;

type T = (key: string, opts?: Record<string, unknown>) => string;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The product still in stock and not already frozen, if any. */
export function freezable(name: string, items: readonly InventoryItem[] = useInventoryStore.getState().items): InventoryItem | null {
  return items.find((i) => sameName(i.name, name) && i.location !== 'freezer' && (i.quantity ?? 0) > 0) ?? null;
}

export function confirmFreeze(item: InventoryItem, displayName: string, t: T): void {
  Alert.alert(t('analytics.freeze.title', { name: displayName }), t('analytics.freeze.body'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('analytics.freeze.confirm'),
      onPress: () => {
        useInventoryStore
          .getState()
          .updateItem(item.id, { location: 'freezer' })
          .catch(() => Alert.alert(t('analytics.actionFailed')));
      },
    },
  ]);
}

/**
 * A report's "Remind me at 8:00" switch. On asks the phone for notifications
 * when it has not been asked; a phone that says no leaves the switch off and
 * says why, rather than showing a reminder that will never arrive.
 */
export async function toggleReportReminder(on: boolean, tip: ReminderTip, source: ReminderSource, t: T): Promise<void> {
  const prefs = useAnalyticsPrefs.getState();
  if (on && !useUserStore.getState().settings?.notificationsEnabled) {
    Alert.alert(t('analytics.report.notificationsOff'));
    return;
  }
  prefs.setReminder(on, on ? tip : null, source);
  await syncLocalNotifications({ requestPermission: on }).catch(() => {});
  if (on && (await getNotificationPermissionStatus()) !== 'granted') {
    prefs.setReminder(false, null);
    Alert.alert(t('analytics.report.notificationsOff'));
  }
}

export function confirmBuyLess(names: readonly string[], t: T, onDone?: () => void): void {
  if (!names.length) return;
  Alert.alert(t('analytics.buyLess.title'), t('analytics.buyLess.body'), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('analytics.buyLess.confirm'),
      onPress: () => {
        useAnalyticsPrefs.getState().addBuyLess(names);
        onDone?.();
      },
    },
  ]);
}

export function currentRemindDays(): number {
  return useUserStore.getState().settings?.daysBeforeExpiry ?? DEFAULT_REMIND_DAYS;
}

/** One day earlier, capped; saved like Profile does — kept and re-sent until the server has it. */
export async function remindSooner(): Promise<number | null> {
  const now = currentRemindDays();
  if (now >= MAX_REMIND_DAYS) return null;
  const next = now + 1;
  useUserStore.getState().saveSettings({ daysBeforeExpiry: next });
  return next;
}

export function confirmRemindSooner(t: T): void {
  const now = currentRemindDays();
  if (now >= MAX_REMIND_DAYS) {
    Alert.alert(t('analytics.remind.max', { count: now }));
    return;
  }
  Alert.alert(t('analytics.remind.title'), t('analytics.remind.body', { from: now, count: now + 1 }), [
    { text: t('common.cancel'), style: 'cancel' },
    {
      text: t('analytics.remind.confirm'),
      onPress: () => {
        remindSooner().catch(() => Alert.alert(t('analytics.actionFailed')));
      },
    },
  ]);
}

export function openRecipeIdeas(nav: any, names?: readonly string[]): void {
  if (names && names.length) nav.popTo('Main', { screen: 'Recipes', params: { selectedItems: enrichForRecipeSearch([...names]) } });
  else nav.popTo('Main', { screen: 'Recipes' });
}
