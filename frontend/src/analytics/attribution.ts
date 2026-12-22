/**
 * Ad attribution: starting the Meta SDK, the App Tracking Transparency prompt,
 * and handing Meta's anonymous ID to RevenueCat.
 *
 * The Meta SDK only measures installs and app launches. Trial and subscription
 * events reach Meta from RevenueCat, server-side; logging them here as well
 * would count every one twice.
 *
 * Nothing here may block the app: every failure is swallowed, and a declined
 * or unavailable prompt leaves the app working exactly as before.
 */

import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';

/** The two RevenueCat calls attribution needs; `Purchases` satisfies it. */
export interface RevenueCatAttribution {
  collectDeviceIdentifiers(): unknown;
  setFBAnonymousID(id: string | null): unknown;
}

let revenueCat: RevenueCatAttribution | null = null;
/** Set once the Meta SDK has been started (after privacy consent). */
let metaStarted = false;

/**
 * Starts the Meta SDK. Auto-init is off (app.config.ts) so nothing reaches
 * Meta before the privacy consent screen: call after "Agree and continue", and
 * at launch for users who agreed earlier. Install and Activate App are then
 * logged by the SDK itself.
 */
export function startMeta(): void {
  if (metaStarted) return;
  if (!Constants.expoConfig?.extra?.metaAttribution) return;
  if (Platform.OS === 'web' || (Constants as any).appOwnership === 'expo') return;
  try {
    const { Settings } = require('react-native-fbsdk-next') as typeof import('react-native-fbsdk-next');
    Settings.initializeSDK();
    metaStarted = true;
  } catch {
    return;
  }
  void syncRevenueCatAttribution();
}

function untilActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      sub.remove();
      resolve();
    });
  });
}

/**
 * Shows the ATT prompt if this device has never answered it. iOS shows it at
 * most once per install and ignores the request while the app is not active.
 */
export async function askTrackingOnce(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  try {
    const att = require('expo-tracking-transparency') as typeof import('expo-tracking-transparency');
    const { status } = await att.getTrackingPermissionsAsync();
    if (status !== 'undetermined') return;
    await untilActive();
    await att.requestTrackingPermissionsAsync();
  } catch {
    // No prompt is still a working app.
  }
  await syncRevenueCatAttribution();
}

/**
 * Called once by the RevenueCat setup right after `Purchases.configure`, with
 * the `Purchases` object itself.
 */
export function attachRevenueCat(purchases: RevenueCatAttribution): void {
  revenueCat = purchases;
  void syncRevenueCatAttribution();
}

/**
 * Gives RevenueCat the device identifiers and Meta's anonymous ID, so its
 * server-side events are matched to the ad that brought the user. Waits for
 * RevenueCat, the Meta SDK and, on iOS, an ATT answer; whichever arrives last
 * runs it.
 */
export async function syncRevenueCatAttribution(): Promise<void> {
  if (!revenueCat || !metaStarted) return;
  try {
    if (Platform.OS === 'ios') {
      const att = require('expo-tracking-transparency') as typeof import('expo-tracking-transparency');
      const { status } = await att.getTrackingPermissionsAsync();
      if (status === 'undetermined') return;
    }
    const { AppEventsLogger } = require('react-native-fbsdk-next') as typeof import('react-native-fbsdk-next');
    await revenueCat.collectDeviceIdentifiers();
    const anonymousId = await AppEventsLogger.getAnonymousID();
    if (anonymousId) await revenueCat.setFBAnonymousID(anonymousId);
  } catch {
    // Attribution is best effort; purchases work without it.
  }
}
