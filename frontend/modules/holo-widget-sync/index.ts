/**
 * Holo Widget Sync native module (13 Oct).
 * Reads the shopping ticks and check-in taps the widgets saved in the App Group.
 * @module holo-widget-sync
 */

import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

interface HoloWidgetSyncModule extends NativeModule {
  /** The shopping widget's ticks; they stay until removed. */
  peekPendingToggles(): PendingToggle[];

  /** Drop the ticks the app has handled, named "owner|itemId|timestamp". */
  removePendingToggles(keys: string[]): void;

  /** Check if there are any pending toggles without consuming them. */
  hasPendingToggles(): boolean;

  /** Tonight's check-in taps from the Lock Screen widget; they stay until removed. */
  peekPendingCheckins(): PendingCheckin[];

  /** Drop the taps the app has handled, named "owner|day". */
  removePendingCheckins(keys: string[]): void;
}

/** A check-in tap saved by the Lock Screen widget for the app to sync. */
export interface PendingCheckin {
  /** The evening the tap is for, YYYY-MM-DD. */
  day: string;
  outcome: string;
  /** The account the widget showed when it was tapped. */
  owner: string;
  /** JS epoch (milliseconds since 1970). */
  timestamp: number;
}

/** A toggle action saved by the widget for the app to sync. */
export interface PendingToggle {
  itemId: string;
  listId: string;
  checked: boolean;
  /** The account the widget showed; "" for ticks queued before the widget knew it. */
  owner: string;
  /** JS epoch, whole milliseconds. */
  timestamp: number;
}

// Optional: Expo Go and builds without the widget extension have no such module,
// and a throw while this file loads is reported as a fatal error in dev.
const HoloWidgetSync = requireOptionalNativeModule<HoloWidgetSyncModule>('HoloWidgetSync');

export default HoloWidgetSync;

// Re-export functions for convenience
export const peekPendingToggles = (): PendingToggle[] => HoloWidgetSync?.peekPendingToggles?.() ?? [];
export const removePendingToggles = (keys: string[]): void => HoloWidgetSync?.removePendingToggles?.(keys);
export const hasPendingToggles = (): boolean => HoloWidgetSync?.hasPendingToggles() ?? false;
export const peekPendingCheckins = (): PendingCheckin[] => HoloWidgetSync?.peekPendingCheckins?.() ?? [];
export const removePendingCheckins = (keys: string[]): void => HoloWidgetSync?.removePendingCheckins?.(keys);
