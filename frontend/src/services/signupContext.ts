/**
 * Tell the backend where a new account was created: the platform and the
 * device's region (ISO 3166-1 alpha-2, as expo-localization reports it).
 *
 * Sent on sign-in only while the account is new; the server checks the age
 * again and writes each value only into an empty column, so a later login or
 * a second phone never changes what was recorded. A region the device does not
 * report as a two-letter code is left out rather than guessed.
 */

import { Platform } from 'react-native';
import * as Localization from 'expo-localization';
import { apiClient } from './api';

/** Mirrors SIGNUP_CONTEXT_WINDOW_MS on the server. */
const SIGNUP_WINDOW_MS = 24 * 60 * 60 * 1000;

const sent = new Set<string>();

export function deviceRegionCode(): string | null {
  try {
    const code = Localization.getLocales()[0]?.regionCode;
    const upper = typeof code === 'string' ? code.toUpperCase() : '';
    return /^[A-Z]{2}$/.test(upper) ? upper : null;
  } catch {
    return null;
  }
}

export function sendSignupContext(
  user: { id: string; created_at?: string } | null | undefined,
  accessToken: string | undefined,
  now: number = Date.now(),
): void {
  if (!user?.id || !accessToken || sent.has(user.id)) return;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  const createdMs = Date.parse(user.created_at ?? '');
  if (!Number.isFinite(createdMs) || now - createdMs > SIGNUP_WINDOW_MS) return;

  sent.add(user.id);
  const country = deviceRegionCode();
  void apiClient
    .post('/api/users/signup-context', { platform: Platform.OS, ...(country ? { country } : {}) }, accessToken)
    .catch(() => {
      sent.delete(user.id);
    });
}
