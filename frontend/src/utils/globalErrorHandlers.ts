/**
 * Global error safety net.
 *
 * Last line of defence for errors nothing else caught. An uncaught error or a
 * rejected promise with no handler must leave the app usable: the user sees a
 * brief, dismissible message and can carry on, instead of the UI freezing on a
 * spinner or a disabled button.
 *
 * Installed once from `App.tsx`. Existing handlers are chained, never replaced,
 * so Sentry and React Native's own reporting keep working.
 */

import { holoToast } from '@/store/useHoloToastStore';
import { captureException } from '@/config/sentry';
import i18n from '@/i18n';
import { clearStuckLoadingStates } from './clearStuckLoadingStates';

let installed = false;

/** Don't bury the user in toasts when a burst of failures happens at once. */
const TOAST_THROTTLE_MS = 4000;
let lastToastAt = 0;

function notifyRecoverable(error: unknown, context: string): void {
  try {
    captureException(error instanceof Error ? error : new Error(String(error)), {
      globalHandler: context,
    });
  } catch {}

  if (__DEV__) console.error(`[Global ${context}]`, error);

  const now = Date.now();
  if (now - lastToastAt < TOAST_THROTTLE_MS) return;
  lastToastAt = now;

  // Any loading flag left set by the failed operation would otherwise keep its
  // spinner up or its button disabled forever.
  clearStuckLoadingStates();

  try {
    holoToast.error(
      i18n.t('errors.generic', 'Something went wrong. Please try again.'),
    );
  } catch {}
}

export function installGlobalErrorHandlers(): void {
  if (installed) return;
  installed = true;

  // 1. Uncaught JS errors. Fatal errors still crash to RN's own handler; for
  //    non-fatal ones the app stays up and we just tell the user.
  try {
    const errorUtils = (global as any).ErrorUtils;
    if (errorUtils?.setGlobalHandler) {
      const previous = errorUtils.getGlobalHandler?.();
      errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
        notifyRecoverable(error, isFatal ? 'fatal' : 'error');
        if (typeof previous === 'function') previous(error, isFatal);
      });
    }
  } catch (err) {
    if (__DEV__) console.warn('[GlobalErrorHandlers] ErrorUtils unavailable:', err);
  }

  // 2. Unhandled promise rejections — the common case here, since a rejected
  //    promise in an event handler otherwise vanishes without a trace.
  try {
    const target: any = globalThis as any;
    if (typeof target?.addEventListener === 'function') {
      target.addEventListener('unhandledrejection', (event: any) => {
        notifyRecoverable(event?.reason ?? event, 'unhandledrejection');
      });
    }
  } catch (err) {
    if (__DEV__) console.warn('[GlobalErrorHandlers] addEventListener unavailable:', err);
  }

  // 3. Hermes/JSC without `unhandledrejection`: hook the polyfill's tracker.
  try {
    const tracking = require('promise/setimmediate/rejection-tracking');
    tracking.enable({
      allRejections: true,
      onUnhandled: (_id: number, error: unknown) => {
        notifyRecoverable(error, 'unhandledrejection');
      },
      onHandled: () => {},
    });
  } catch {
    // Polyfill not present — handler 2 covers it.
  }
}
