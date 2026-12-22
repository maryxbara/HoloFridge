/**
 * Shared navigation ref
 *
 * Exposes the app's root navigation container so imperative navigation is
 * possible from outside React components (global overlays, stores, services).
 * Used by the global product-added confirmation card to drive "View" / "Review".
 */

import { createNavigationContainerRef, StackActions } from '@react-navigation/native';
import type { RootStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

/** Safely navigate from anywhere once the navigator is mounted. */
export function navigate(name: keyof RootStackParamList, params?: any) {
  if (navigationRef.isReady()) {
    // @ts-expect-error - loose params typing for cross-screen navigation
    navigationRef.navigate(name, params);
  }
}

/**
 * Back to `name` from anywhere once the navigator is mounted: pops to it when it
 * is in the stack, otherwise puts it in place of the current screen. Never a
 * second copy, which `navigate` makes of a screen that is not on top (e.g. Main).
 */
export function popTo(name: keyof RootStackParamList, params?: any) {
  if (navigationRef.isReady()) {
    navigationRef.dispatch(StackActions.popTo(name, params));
  }
}

let pendingTap: (() => void) | null = null;

/**
 * Runs `go` once the navigator is mounted and the tabs are in the stack, so a
 * notification tap that launched the app is not lost to the splash and does not
 * skip consent, onboarding or sign-in. Only the latest tap is kept.
 */
export function whenInApp(go: () => void) {
  pendingTap = go;
  flushWhenInApp();
}

/** Delivers a queued tap if the app is ready for it; call on ready and on state change. */
export function flushWhenInApp() {
  if (!pendingTap || !navigationRef.isReady()) return;
  if (!navigationRef.getRootState()?.routes.some((r) => r.name === 'Main')) return;
  const go = pendingTap;
  pendingTap = null;
  go();
}
