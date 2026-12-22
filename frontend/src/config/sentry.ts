/**
 * Sentry Error Monitoring Configuration (Frontend)
 * Initializes Sentry for React Native error tracking
 */

import type React from 'react';
import * as Sentry from '@sentry/react-native';
import { correctDisplaySpanSkew, spanClockSkewSeconds } from './sentryClockSkew';

const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

/**
 * Starts one transaction per screen change, named after the route. Without it
 * the SDK opens no transactions at all, so `tracesSampleRate` and the frame
 * tracking below had nothing to attach to and no trace ever reached Sentry.
 */
const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: true,
});
let sentryStarted = false;

/** Call from NavigationContainer `onReady`; a no-op when Sentry did not start. */
export function registerSentryNavigation(navigationContainerRef: unknown): void {
  if (!sentryStarted) return;
  navigationIntegration.registerNavigationContainer(navigationContainerRef);
}

/**
 * Touch breadcrumbs say which component was tapped, never what it said: a label
 * or a visible text can carry a product name, a kcal figure or a health value.
 */
export function scrubTouchBreadcrumb(crumb: Sentry.Breadcrumb): Sentry.Breadcrumb {
  if (crumb.category !== 'touch') return crumb;
  const path = Array.isArray(crumb.data?.path)
    ? (crumb.data.path as { name?: string; element?: string; file?: string }[]).map(({ name, element, file }) =>
        Object.fromEntries(Object.entries({ name, element, file }).filter(([, v]) => v !== undefined)),
      )
    : [];
  const root = path[0] as { name?: string; file?: string } | undefined;
  const detail = root ? `${root.name ?? 'unknown'}${root.file ? ` (${root.file})` : ''}` : 'unknown';
  return { ...crumb, message: `Touch event within element: ${detail}`, data: { ...crumb.data, path } };
}

/**
 * Sentry.wrap for the app root: the profiler, app-start timing and touch
 * breadcrumbs. Text is not read from tapped components and rage taps (whose
 * breadcrumb is the tapped label) are off, so nothing on screen reaches Sentry.
 */
export function wrapRoot<P extends Record<string, unknown>>(Root: React.ComponentType<P>): React.ComponentType<P> {
  return Sentry.wrap(Root, {
    touchEventBoundaryProps: { extractTextFromChildren: false, enableRageTapDetection: false },
  });
}

/**
 * Initialize Sentry if DSN is provided
 */
export function initSentry(): void {
  if (!SENTRY_DSN) {
    return;
  }

  // Native crash handling is installed by Sentry.init and reports straight from
  // the native layer, so a JS-side beforeSend filter never sees those events —
  // a simulator crash on a dev machine still landed in the issue stream tagged
  // environment:development. Skip the init entirely instead of filtering after.
  if (__DEV__ && process.env.EXPO_PUBLIC_SENTRY_ENABLE_DEV !== 'true') {
    return;
  }

  Sentry.init({
    dsn: SENTRY_DSN,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || (__DEV__ ? 'development' : 'production'),
    // Left undefined on purpose: the SDK then derives the release from the native
    // build (`<bundleId>@<version>+<buildNumber>`) and dist from the build number,
    // which is the same naming the dSYM/source-map upload tags its artifacts with.
    // An explicit value here only helps if it matches that upload exactly.
    release: process.env.EXPO_PUBLIC_SENTRY_RELEASE || undefined,
    
    // Performance monitoring — 20% in prod: enough traces to see a slow screen,
    // still a fifth of the event volume.
    tracesSampleRate: __DEV__ ? 1.0 : 0.2,
    
    // Enable native crash reporting
    enableNative: true,
    enableNativeCrashHandling: true,
    // Reports UI frame timing (slow/frozen frames) on the traces above, which is
    // what tells a real render stall apart from a slow network call.
    enableNativeFramesTracking: true,
    integrations: [navigationIntegration],
    beforeSendTransaction: (event) => correctDisplaySpanSkew(event, spanClockSkewSeconds()),
    beforeBreadcrumb: (crumb) => scrubTouchBreadcrumb(crumb),
    
    // Filter out common non-critical errors
    ignoreErrors: [
      'Network request failed',
      'NetworkError',
      'AbortError',
      'Invalid Refresh Token',
      'Refresh Token Not Found',
      'Unable to resolve data for blob',
    ],
  });
  sentryStarted = true;

  console.log('✅ Sentry initialized for error monitoring');
}

/**
 * Set user context for error tracking
 */
export function setSentryUser(userId: string, email?: string, tier?: string): void {
  if (!SENTRY_DSN) return;
  
  Sentry.setUser({
    id: userId,
    email,
    username: email,
    tier,
  });
}

/**
 * Clear user context
 */
export function clearSentryUser(): void {
  if (!SENTRY_DSN) return;
  Sentry.setUser(null);
}

/**
 * Capture exception manually
 */
export function captureException(error: Error, context?: Record<string, unknown>): void {
  if (!SENTRY_DSN) return;
  
  Sentry.withScope((scope) => {
    if (context) {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value as Record<string, unknown> | null);
      });
    }
    Sentry.captureException(error);
  });
}

/**
 * Capture message manually
 */
export function captureMessage(message: string, level: Sentry.SeverityLevel = 'info', context?: Record<string, unknown>): void {
  if (!SENTRY_DSN) return;
  
  Sentry.withScope((scope) => {
    if (context) {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value as Record<string, unknown> | null);
      });
    }
    Sentry.captureMessage(message, level);
  });
}

/** As captureMessage, without the signed-in user's id and email on the event. */
export function captureAnonymousMessage(message: string, level: Sentry.SeverityLevel = 'info', context?: Record<string, unknown>): void {
  if (!SENTRY_DSN) return;

  Sentry.withScope((scope) => {
    scope.addEventProcessor((event) => {
      delete event.user;
      return event;
    });
    if (context) {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value as Record<string, unknown> | null);
      });
    }
    Sentry.captureMessage(message, level);
  });
}
