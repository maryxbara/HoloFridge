/**
 * Async safety helpers.
 *
 * Every user-triggered async operation must be bounded and must report its
 * failure, otherwise a hung request leaves a spinner spinning or a tap looking
 * dead. These helpers give the whole app one way to do both:
 *
 *   - `withTimeout` bounds any promise that isn't already bounded by the API
 *     client (raw `fetch`, supabase-js queries, which have no timeout of their
 *     own).
 *   - `reportActionError` surfaces the failure through the app's existing
 *     Holo toast so the UI always returns to an interactive state with a
 *     brief, dismissible message.
 */

import { holoToast } from '@/store/useHoloToastStore';
import i18n from '@/i18n';

/** Default bound for a single user-triggered request. */
export const DEFAULT_ACTION_TIMEOUT_MS = 15000;

export class TimeoutError extends Error {
  readonly isTimeout = true;
  constructor(label?: string) {
    super(label ? `Timed out: ${label}` : 'Timed out');
    this.name = 'TimeoutError';
  }
}

export function isTimeoutError(error: unknown): boolean {
  return error instanceof TimeoutError || (error as any)?.isTimeout === true;
}

/**
 * Reject with `TimeoutError` if `promise` has not settled within `ms`.
 *
 * The underlying work is not cancelled (supabase-js exposes no abort handle) —
 * this bounds how long the *UI* waits, which is what keeps the app usable.
 */
export function withTimeout<T>(
  // `PromiseLike` so supabase-js query builders (thenables, not Promises) work.
  promise: PromiseLike<T>,
  ms: number = DEFAULT_ACTION_TIMEOUT_MS,
  label?: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race<T>([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TimeoutError(label)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Run best-effort side work (analytics, history tracking) without ever letting
 * it block or fail the user's action.
 */
export async function runBestEffort(
  work: () => Promise<unknown>,
  ms: number = 5000,
  label?: string,
): Promise<void> {
  try {
    await withTimeout(Promise.resolve().then(work), ms, label);
  } catch {
    // Intentionally ignored — side work must never affect the outcome.
  }
}

/**
 * Bound a `fetch` call with an `AbortController` so the request itself is torn
 * down, not just the wait. For raw `fetch` calls that don't go through
 * `apiClient` (which already does this).
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  ms: number = DEFAULT_ACTION_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if ((error as any)?.name === 'AbortError') throw new TimeoutError(input);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Show a brief, dismissible error for a failed user action. Always prefer this
 * over swallowing the error in a `console.error`, so the user learns the action
 * didn't take effect and can retry.
 */
export function reportActionError(error: unknown, fallbackMessage?: string): void {
  const t = i18n.t.bind(i18n);
  const message = isTimeoutError(error)
    ? t('errors.timeout', 'That took too long. Please check your connection and try again.')
    : fallbackMessage || t('errors.generic', 'Something went wrong. Please try again.');

  if (__DEV__) console.error('[Action failed]', error);
  holoToast.error(message);
}
